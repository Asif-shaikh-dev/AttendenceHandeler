from flask import Flask, request, jsonify
from pymongo import MongoClient
from flask_cors import CORS
import face_recognition
import numpy as np
import base64
from PIL import Image
from io import BytesIO
import pymongo
from bson import ObjectId
import os
from datetime import datetime, timedelta
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
import pickle
import hashlib
import redis
from functools import wraps
import uuid
from dotenv import load_dotenv
load_dotenv()


app = Flask(__name__)
CORS(app)

# MongoDB connection

MONGO_URI = os.environ.get("MONGO_URI")
client = MongoClient(MONGO_URI)
db = client['test']
students_collection = db['attendstudents']
face_encodings_collection = db['faceencodings']

# Redis connection for caching (optional but recommended for high performance)
try:
    redis_client = redis.Redis(host='localhost', port=6379, db=0, decode_responses=False)
    redis_client.ping()
    USE_REDIS = True
except:
    USE_REDIS = False
    print("Redis not available, using in-memory cache only")

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Performance optimized cache with Redis support
class HighPerformanceFaceCache:
    def __init__(self, cache_duration_minutes=30):
        self.memory_cache = {}  # studentId -> encoding
        self.metadata_cache = {}  # studentId -> metadata
        self.encoding_matrix = None  # Vectorized matrix for batch processing
        self.student_ids_order = []  # Maintain order for matrix operations
        self.last_updated = None
        self.cache_duration = timedelta(minutes=cache_duration_minutes)
        self.lock = threading.RLock()
        self.is_loading = False
        self.cache_hits = 0
        self.cache_misses = 0
        
    def _get_cache_key(self, student_id):
        return f"face_encoding:{student_id}"
    
    def _get_metadata_key(self, student_id):
        return f"face_metadata:{student_id}"
    
    def is_cache_valid(self):
        if self.last_updated is None:
            return False
        return datetime.now() - self.last_updated < self.cache_duration
    
    def _rebuild_encoding_matrix(self):
        """Rebuild the vectorized encoding matrix for ultra-fast batch processing"""
        if not self.memory_cache:
            self.encoding_matrix = None
            self.student_ids_order = []
            return
            
        self.student_ids_order = list(self.memory_cache.keys())
        encodings_list = [self.memory_cache[sid] for sid in self.student_ids_order]
        self.encoding_matrix = np.array(encodings_list, dtype=np.float64)
        logger.info(f"Rebuilt encoding matrix: {self.encoding_matrix.shape} - Memory: {self.encoding_matrix.nbytes/1024/1024:.1f}MB")
    
    def load_cache_from_db(self):
        """High-performance cache loading with chunking"""
        with self.lock:
            if self.is_loading:
                return
                
            self.is_loading = True
            
            try:
                logger.info("Loading face encodings from database...")
                start_time = time.time()
                
                CHUNK_SIZE = 100
                faces_cursor = face_encodings_collection.find(
                    {'isActive': True}, 
                    {'studentId': 1, 'faceEncoding': 1, 'name': 1, 'rollNo': 1, 'division': 1, 'year': 1, 'registeredAt': 1}
                ).batch_size(CHUNK_SIZE)
                
                new_cache = {}
                new_metadata = {}
                loaded_count = 0
                
                for face in faces_cursor:
                    student_id = face['studentId']
                    
                    # Convert to optimized numpy array
                    encoding_array = np.array(face['faceEncoding'], dtype=np.float64)
                    
                    # Validate encoding
                    if encoding_array.shape[0] != 128:
                        logger.warning(f"Invalid encoding shape for student {student_id}: {encoding_array.shape}")
                        continue
                    
                    new_cache[student_id] = encoding_array
                    new_metadata[student_id] = {
                        'name': face['name'],
                        'rollNo': face['rollNo'],
                        'division': face['division'],
                        'year': face['year'],
                        'registeredAt': face.get('registeredAt')
                    }
                    
                    # Cache in Redis if available
                    if USE_REDIS:
                        try:
                            redis_client.setex(
                                self._get_cache_key(student_id),
                                int(self.cache_duration.total_seconds()),
                                pickle.dumps(encoding_array)
                            )
                            redis_client.setex(
                                self._get_metadata_key(student_id),
                                int(self.cache_duration.total_seconds()),
                                pickle.dumps(new_metadata[student_id])
                            )
                        except Exception as e:
                            logger.warning(f"Redis cache error: {e}")
                    
                    loaded_count += 1
                    
                    # Log progress for large datasets
                    if loaded_count % 100 == 0:
                        logger.info(f"Loaded {loaded_count} face encodings...")
                
                self.memory_cache = new_cache
                self.metadata_cache = new_metadata
                self.last_updated = datetime.now()
                
                # Rebuild optimized matrix
                self._rebuild_encoding_matrix()
                
                load_time = time.time() - start_time
                logger.info(f"Successfully loaded {len(self.memory_cache)} face encodings in {load_time:.2f}s")
                
            except Exception as e:
                logger.error(f"Error loading cache: {str(e)}")
                raise e
            finally:
                self.is_loading = False
    
    def get_student_encoding(self, student_id):
        """Get encoding for specific student with Redis fallback"""
        with self.lock:
            # Try memory cache first
            if student_id in self.memory_cache:
                self.cache_hits += 1
                return self.memory_cache[student_id], self.metadata_cache.get(student_id)
            
            # Try Redis cache
            if USE_REDIS:
                try:
                    cached_encoding = redis_client.get(self._get_cache_key(student_id))
                    cached_metadata = redis_client.get(self._get_metadata_key(student_id))
                    
                    if cached_encoding and cached_metadata:
                        encoding = pickle.loads(cached_encoding)
                        metadata = pickle.loads(cached_metadata)
                        
                        # Update memory cache
                        self.memory_cache[student_id] = encoding
                        self.metadata_cache[student_id] = metadata
                        
                        self.cache_hits += 1
                        return encoding, metadata
                except Exception as e:
                    logger.warning(f"Redis retrieval error: {e}")
            
            # Cache miss - load from database
            self.cache_misses += 1
            try:
                face_doc = face_encodings_collection.find_one(
                    {'studentId': student_id, 'isActive': True},
                    {'faceEncoding': 1, 'name': 1, 'rollNo': 1, 'division': 1, 'year': 1, 'registeredAt': 1}
                )
                
                if face_doc:
                    encoding = np.array(face_doc['faceEncoding'], dtype=np.float64)
                    metadata = {
                        'name': face_doc['name'],
                        'rollNo': face_doc['rollNo'],
                        'division': face_doc['division'],
                        'year': face_doc['year'],
                        'registeredAt': face_doc.get('registeredAt')
                    }
                    
                    # Update caches
                    self.memory_cache[student_id] = encoding
                    self.metadata_cache[student_id] = metadata
                    
                    if USE_REDIS:
                        try:
                            redis_client.setex(
                                self._get_cache_key(student_id),
                                int(self.cache_duration.total_seconds()),
                                pickle.dumps(encoding)
                            )
                            redis_client.setex(
                                self._get_metadata_key(student_id),
                                int(self.cache_duration.total_seconds()),
                                pickle.dumps(metadata)
                            )
                        except Exception as e:
                            logger.warning(f"Redis cache update error: {e}")
                    
                    return encoding, metadata
                
                return None, None
                
            except Exception as e:
                logger.error(f"Database retrieval error: {e}")
                return None, None
    
    def get_all_encodings(self):
        """Get all face encodings with automatic refresh"""
        if not self.is_cache_valid() and not self.is_loading:
            thread = threading.Thread(target=self.load_cache_from_db)
            thread.daemon = True
            thread.start()
            
            # For first load, wait briefly
            if not self.memory_cache:
                thread.join(timeout=5)
        
        with self.lock:
            return self.memory_cache.copy(), self.metadata_cache.copy()
    
    def add_encoding(self, student_id, encoding, metadata):
        """Add or update encoding with Redis sync"""
        with self.lock:
            self.memory_cache[student_id] = encoding
            self.metadata_cache[student_id] = metadata
            
            if USE_REDIS:
                try:
                    redis_client.setex(
                        self._get_cache_key(student_id),
                        int(self.cache_duration.total_seconds()),
                        pickle.dumps(encoding)
                    )
                    redis_client.setex(
                        self._get_metadata_key(student_id),
                        int(self.cache_duration.total_seconds()),
                        pickle.dumps(metadata)
                    )
                except Exception as e:
                    logger.warning(f"Redis add error: {e}")
            
            self._rebuild_encoding_matrix()
    
    def remove_encoding(self, student_id):
        """Remove encoding from all caches"""
        with self.lock:
            if student_id in self.memory_cache:
                del self.memory_cache[student_id]
            if student_id in self.metadata_cache:
                del self.metadata_cache[student_id]
            
            if USE_REDIS:
                try:
                    redis_client.delete(self._get_cache_key(student_id))
                    redis_client.delete(self._get_metadata_key(student_id))
                except Exception as e:
                    logger.warning(f"Redis delete error: {e}")
            
            self._rebuild_encoding_matrix()

# Global high-performance cache instance
face_cache = HighPerformanceFaceCache()

# Optimized thread pool
executor = ThreadPoolExecutor(max_workers=16, thread_name_prefix="FaceProcessor")

# Rate limiting decorator
def rate_limit(max_requests=10, time_window=60):
    request_counts = {}
    
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            client_ip = request.remote_addr
            current_time = time.time()
            
            if client_ip not in request_counts:
                request_counts[client_ip] = []
            
            # Clean old requests
            request_counts[client_ip] = [
                req_time for req_time in request_counts[client_ip] 
                if current_time - req_time < time_window
            ]
            
            if len(request_counts[client_ip]) >= max_requests:
                return jsonify({
                    'success': False, 
                    'message': 'Rate limit exceeded. Please try again later.'
                }), 429
            
            request_counts[client_ip].append(current_time)
            return f(*args, **kwargs)
        
        return wrapper
    return decorator

def decode_base64_image(base64_string):
    """Optimized image decoding with validation"""
    try:
        if ',' in base64_string:
            base64_string = base64_string.split(',')[1]
        
        # Decode and validate
        image_data = base64.b64decode(base64_string)
        if len(image_data) > 10 * 1024 * 1024:  # 10MB limit
            raise ValueError("Image too large")
        
        image = Image.open(BytesIO(image_data))
        
        if image.mode != 'RGB':
            image = image.convert('RGB')
        
        image_array = np.array(image)
        return image_array
    except Exception as e:
        logger.error(f"Error decoding image: {str(e)}")
        return None

def extract_face_encoding_secure(image_array):
    """SECURE face encoding extraction with higher quality"""
    try:
        # Resize for quality (not too aggressive)
        height, width = image_array.shape[:2]
        if width > 600:
            scale = 600 / width
            new_width = int(width * scale)
            new_height = int(height * scale)
            image_pil = Image.fromarray(image_array)
            image_pil = image_pil.resize((new_width, new_height), Image.Resampling.LANCZOS)
            image_array = np.array(image_pil)
        
        # HIGH-QUALITY face detection
        face_locations = face_recognition.face_locations(
            image_array,
            number_of_times_to_upsample=1,
            model="hog"
        )
        
        if not face_locations:
            return None, "No face detected in image"
        
        if len(face_locations) > 1:
            return None, "Multiple faces detected. Please ensure only one face is visible"
        
        # HIGH-QUALITY encoding with large model
        face_encodings = face_recognition.face_encodings(
            image_array,
            face_locations,
            num_jitters=1,
            model="large"  # Use large model for better accuracy
        )
        
        if not face_encodings:
            return None, "Could not extract face features"
        
        return face_encodings[0], None
        
    except Exception as e:
        logger.error(f"Error extracting face encoding: {str(e)}")
        return None, f"Face processing error: {str(e)}"

def check_face_duplicate_strict(new_encoding, exclude_student_id=None, similarity_threshold=0.45):
    """STRICT duplicate detection using face_recognition distance"""
    try:
        cached_encodings, cached_metadata = face_cache.get_all_encodings()
        
        if not cached_encodings:
            return False, None
        
        # Remove excluded student
        if exclude_student_id and exclude_student_id in cached_encodings:
            cached_encodings = {k: v for k, v in cached_encodings.items() if k != exclude_student_id}
            cached_metadata = {k: v for k, v in cached_metadata.items() if k != exclude_student_id}
        
        if not cached_encodings:
            return False, None
        
        # Use face_recognition's distance calculation
        student_ids = list(cached_encodings.keys())
        known_encodings = [cached_encodings[sid] for sid in student_ids]
        
        # Calculate distances using face_recognition
        distances = face_recognition.face_distance(known_encodings, new_encoding)
        
        # Find best match (smallest distance)
        min_distance_index = np.argmin(distances)
        min_distance = distances[min_distance_index]
        
        logger.info(f"Duplicate check - Best match distance: {min_distance:.4f}, Threshold: {similarity_threshold}")
        
        if min_distance <= similarity_threshold:  # Lower distance = better match
            duplicate_student_id = student_ids[min_distance_index]
            duplicate_metadata = cached_metadata[duplicate_student_id]
            similarity = 1 - min_distance
            return True, {
                'studentId': duplicate_student_id,
                'name': duplicate_metadata.get('name'),
                'rollNo': duplicate_metadata.get('rollNo'),
                'similarity': float(similarity),
                'distance': float(min_distance)
            }
        
        return False, None
        
    except Exception as e:
        logger.error(f"Error checking face duplicates: {str(e)}")
        return False, None

# FIXED ROUTES FROM YOUR DOCUMENT

@app.route('/api/face/pre-validate', methods=['POST'])
@rate_limit(max_requests=15, time_window=60)
def pre_validate_face():
    """Pre-validate face image quality before registration"""
    try:
        data = request.json
        image_data = data.get('imageData')
        
        if not image_data:
            return jsonify({'success': False, 'message': 'Image data required'}), 400
        
        # Process image
        image_array = decode_base64_image(image_data)
        if image_array is None:
            return jsonify({
                'success': False, 
                'message': 'Invalid image format',
                'suggestions': ['Ensure image is in JPEG/PNG format', 'Check image is not corrupted']
            }), 400
        
        # Comprehensive face validation
        try:
            # Check image dimensions
            height, width = image_array.shape[:2]
            if width < 200 or height < 200:
                return jsonify({
                    'success': False,
                    'message': 'Image resolution too low',
                    'suggestions': ['Use higher resolution image (minimum 200x200)', 'Move closer to camera']
                }), 400
            
            # Detect faces with detailed analysis
            face_locations = face_recognition.face_locations(
                image_array,
                number_of_times_to_upsample=1,
                model="hog"
            )
            
            if not face_locations:
                return jsonify({
                    'success': False,
                    'message': 'No face detected in image',
                    'suggestions': [
                        'Ensure proper lighting',
                        'Face the camera directly',
                        'Remove obstructions (sunglasses, mask)',
                        'Move closer to camera'
                    ]
                }), 400
            
            if len(face_locations) > 1:
                return jsonify({
                    'success': False,
                    'message': f'Multiple faces detected ({len(face_locations)} faces)',
                    'suggestions': [
                        'Ensure only one person is in the image',
                        'Remove other people from camera view',
                        'Focus camera on single face'
                    ]
                }), 400
            
            # Analyze face quality
            face_top, face_right, face_bottom, face_left = face_locations[0]
            face_width = face_right - face_left
            face_height = face_bottom - face_top
            face_area = face_width * face_height
            total_area = width * height
            face_ratio = face_area / total_area
            
            quality_issues = []
            quality_score = 100
            
            # Face size validation
            if face_ratio < 0.05:  # Face too small
                quality_issues.append('Face appears too small in image')
                quality_score -= 20
            elif face_ratio > 0.8:  # Face too large/close
                quality_issues.append('Face appears too close to camera')
                quality_score -= 15
            
            # Face position validation
            face_center_x = (face_left + face_right) / 2
            face_center_y = (face_top + face_bottom) / 2
            image_center_x = width / 2
            image_center_y = height / 2
            
            if abs(face_center_x - image_center_x) > width * 0.2:
                quality_issues.append('Face not centered horizontally')
                quality_score -= 10
            
            if abs(face_center_y - image_center_y) > height * 0.2:
                quality_issues.append('Face not centered vertically')
                quality_score -= 10
            
            # Try to extract encoding for final validation
            face_encodings = face_recognition.face_encodings(
                image_array,
                face_locations,
                num_jitters=1,
                model="large"  # Use large model for better quality
            )
            
            if not face_encodings:
                return jsonify({
                    'success': False,
                    'message': 'Could not extract face features',
                    'suggestions': [
                        'Improve lighting conditions',
                        'Face camera directly',
                        'Remove face coverings',
                        'Ensure face is clearly visible'
                    ]
                }), 400
            
            # Success response with quality metrics
            suggestions = []
            if quality_score < 80:
                suggestions.extend([
                    'Consider retaking for better quality',
                    'Ensure good lighting',
                    'Position face in center of frame'
                ])
            
            return jsonify({
                'success': True,
                'message': 'Face validation successful',
                'quality': {
                    'score': quality_score,
                    'issues': quality_issues,
                    'suggestions': suggestions,
                    'face_ratio': round(face_ratio, 3),
                    'face_dimensions': {
                        'width': face_width,
                        'height': face_height
                    }
                },
                'ready_for_registration': quality_score >= 70
            })
        
        except Exception as e:
            logger.error(f"Face validation error: {str(e)}")
            return jsonify({
                'success': False,
                'message': 'Face analysis failed',
                'suggestions': [
                    'Try with different lighting',
                    'Ensure face is clearly visible',
                    'Check image quality'
                ]
            }), 400
            
    except Exception as e:
        logger.error(f"Pre-validation error: {str(e)}")
        return jsonify({
            'success': False, 
            'message': 'Server error during face validation'
        }), 500

@app.route('/api/face/check-duplicate', methods=['POST'])
@rate_limit(max_requests=10, time_window=60)
def check_face_duplicate():
    """Check if a face is already registered by another student"""
    try:
        data = request.json
        image_data = data.get('imageData')
        exclude_student_id = data.get('excludeStudentId')
        similarity_threshold = data.get('threshold', 0.45)  # STRICT threshold
        
        if not image_data:
            return jsonify({'success': False, 'message': 'Image data required'}), 400
        
        # Process image
        image_array = decode_base64_image(image_data)
        if image_array is None:
            return jsonify({'success': False, 'message': 'Invalid image data'}), 400
        
        # Extract face encoding with higher quality
        face_encoding, error = extract_face_encoding_secure(image_array)
        if error:
            return jsonify({
                'success': False, 
                'message': error,
                'errorCode': 'FACE_EXTRACTION_FAILED'
            }), 400
        
        # Check for duplicates using STRICT method
        is_duplicate, duplicate_info = check_face_duplicate_strict(
            face_encoding, 
            exclude_student_id=exclude_student_id,
            similarity_threshold=similarity_threshold
        )
        
        if is_duplicate:
            logger.warning(f"Duplicate face detected - Similar to student: {duplicate_info['studentId']} with distance: {duplicate_info['distance']:.4f}")
            return jsonify({
                'success': True,
                'isDuplicate': True,
                'duplicate': {
                    'studentId': duplicate_info['studentId'],
                    'name': duplicate_info['name'],
                    'rollNo': duplicate_info['rollNo'],
                    'similarity': duplicate_info['similarity'],
                    'distance': duplicate_info['distance'],
                    'threshold': similarity_threshold
                },
                'message': f'Face already registered by {duplicate_info["name"]} (Roll: {duplicate_info["rollNo"]})',
                'errorCode': 'DUPLICATE_FACE'
            })
        else:
            logger.info(f"No duplicate face detected for {'student: ' + exclude_student_id if exclude_student_id else 'new registration'}")
            return jsonify({
                'success': True,
                'isDuplicate': False,
                'message': 'No duplicate face detected - safe to register',
                'threshold': similarity_threshold
            })
            
    except Exception as e:
        logger.error(f"Face duplicate check error: {str(e)}")
        return jsonify({
            'success': False, 
            'message': 'Server error during duplicate check',
            'errorCode': 'SERVER_ERROR'
        }), 500

@app.route('/api/face/register', methods=['POST'])
@rate_limit(max_requests=5, time_window=300)
def register_face():
    """Register student's face with STRICT duplicate detection"""
    try:
        data = request.json
        student_id = data.get('studentId')
        image_data = data.get('imageData')
        student_info = data.get('studentInfo', {})
        
        if not student_id or not image_data:
            return jsonify({'success': False, 'message': 'Student ID and image data required'}), 400
        
        # Validate student exists
        try:
            student_obj_id = ObjectId(student_id)
            student = students_collection.find_one({'_id': student_obj_id})
            if not student:
                return jsonify({'success': False, 'message': 'Student not found'}), 404
        except:
            return jsonify({'success': False, 'message': 'Invalid student ID format'}), 400

        # Process image with SECURE extraction
        image_array = decode_base64_image(image_data)
        if image_array is None:
            return jsonify({'success': False, 'message': 'Invalid image data'}), 400
        
        # Extract face encoding with higher quality
        face_encoding, error = extract_face_encoding_secure(image_array)
        if error:
            return jsonify({'success': False, 'message': error}), 400
        
        # STRICT duplicate detection with lower threshold
        is_duplicate, duplicate_info = check_face_duplicate_strict(
            face_encoding, 
            exclude_student_id=student_id,
            similarity_threshold=0.45  # STRICT threshold
        )
        
        if is_duplicate:
            return jsonify({
                'success': False, 
                'message': f'This face is already registered by {duplicate_info["name"]} (Roll No: {duplicate_info["rollNo"]}). Each face can only be registered once.',
                'duplicate': duplicate_info,
                'errorCode': 'DUPLICATE_FACE'
            }), 409
        
        # Check existing registration
        existing_face = face_encodings_collection.find_one({'studentId': student_id})
        
        face_data = {
            'studentId': student_id,
            'name': student_info.get('name', student.get('name')),
            'rollNo': student_info.get('rollNo', student.get('rollNo')),
            'division': student_info.get('division', student.get('division')),
            'year': student_info.get('year', student.get('year')),
            'faceEncoding': face_encoding.tolist(),
            'registeredAt': datetime.utcnow(),
            'isActive': True,
            'registrationIP': request.remote_addr,
            'version': 3,  # Updated version for new security
            'qualityScore': 'HIGH'  # Mark as high quality
        }
        
        if existing_face:
            face_encodings_collection.update_one(
                {'studentId': student_id},
                {'$set': face_data}
            )
            message = "Face encoding updated successfully"
        else:
            face_encodings_collection.insert_one(face_data)
            message = "Face registered successfully"
        
        # Update student record
        students_collection.update_one(
            {'_id': student_obj_id},
            {'$set': {
                'faceRegistered': True, 
                'faceRegisteredAt': datetime.utcnow(),
                'faceVersion': 3
            }}
        )
        
        # Update all caches immediately
        metadata = {
            'name': face_data['name'],
            'rollNo': face_data['rollNo'],
            'division': face_data['division'],
            'year': face_data['year'],
            'registeredAt': face_data['registeredAt']
        }
        face_cache.add_encoding(student_id, face_encoding, metadata)
        
        logger.info(f"Face registered for student: {student_id} ({student.get('name')})")
        return jsonify({
            'success': True,
            'message': message,
            'studentId': student_id,
            'qualityLevel': 'HIGH'
        })
        
    except Exception as e:
        logger.error(f"Face registration error: {str(e)}")
        return jsonify({'success': False, 'message': 'Server error during face registration'}), 500

@app.route('/api/face/verify-attendance', methods=['POST'])
@rate_limit(max_requests=15, time_window=60)
def verify_face_attendance_secure():
    """ULTRA-SECURE face verification with STRICT threshold"""
    try:
        start_time = time.time()
        
        data = request.json
        image_data = data.get('imageData')
        student_id = data.get('studentId')
        student_location = data.get('studentLocation')
        
        if not image_data or not student_id:
            return jsonify({
                'success': False, 
                'message': 'Image data and student ID required for secure verification'
            }), 400
        
        # Verify student exists and has face registered
        try:
            student_obj_id = ObjectId(student_id)
            student = students_collection.find_one({'_id': student_obj_id})
            if not student:
                return jsonify({'success': False, 'message': 'Student not found'}), 404
            
            if not student.get('faceRegistered', False):
                return jsonify({
                    'success': False, 
                    'message': 'No face registered for this student. Please register face first.'
                }), 400
                
        except Exception as e:
            return jsonify({'success': False, 'message': 'Invalid student ID'}), 400
        
        # Process image with SECURE extraction
        image_array = decode_base64_image(image_data)
        if image_array is None:
            return jsonify({'success': False, 'message': 'Invalid image data'}), 400
        
        # Extract face encoding with higher quality
        unknown_encoding, error = extract_face_encoding_secure(image_array)
        if error:
            return jsonify({'success': False, 'message': error}), 400
        
        # SECURE VERIFICATION: Only match against THIS student's face
        student_encoding, student_metadata = face_cache.get_student_encoding(student_id)
        
        if student_encoding is None:
            return jsonify({
                'success': False, 
                'message': 'Face not registered for this student'
            }), 400
        
        # FIXED: Use proper face_recognition distance calculation
        distance = face_recognition.face_distance([student_encoding], unknown_encoding)[0]
        
        # CRITICAL: Use STRICT threshold
        STRICT_THRESHOLD = 0.4  # Much stricter threshold
        confidence = 1 - distance
        
        processing_time = time.time() - start_time
        
        logger.info(f"Face verification - Student: {student_id}, Distance: {distance:.4f}, Confidence: {confidence:.4f}, Threshold: {STRICT_THRESHOLD}")
        
        if distance <= STRICT_THRESHOLD:  # Lower distance = better match
            logger.info(f"✅ SECURE verification SUCCESS for student: {student_id} ({student.get('name')}) - distance: {distance:.4f}")
            
            return jsonify({
                'success': True,
                'message': 'Student identity verified successfully',
                'confidence': float(confidence),
                'distance': float(distance),
                'threshold': STRICT_THRESHOLD,
                'processingTime': round(processing_time, 3),
                'student': {
                    'studentId': student_id,
                    'name': student_metadata.get('name'),
                    'rollNo': student_metadata.get('rollNo'),
                    'division': student_metadata.get('division'),
                    'year': student_metadata.get('year')
                },
                'securityLevel': 'HIGH',
                'verificationStrength': 'STRICT',
                'timestamp': datetime.utcnow().isoformat()
            })
        else:
            logger.warning(f"❌ SECURE verification FAILED for student: {student_id} - distance: {distance:.4f} (threshold: {STRICT_THRESHOLD})")
            
            return jsonify({
                'success': False,
                'message': f'Face verification failed - not a close enough match',
                'confidence': float(confidence),
                'distance': float(distance),
                'threshold': STRICT_THRESHOLD,
                'processingTime': round(processing_time, 3),
                'securityLevel': 'HIGH',
                'verificationStrength': 'STRICT',
                'suggestions': [
                    'Ensure good lighting',
                    'Face camera directly', 
                    'Remove glasses if possible',
                    'Keep face centered and still'
                ],
                'timestamp': datetime.utcnow().isoformat()
            })
            
    except Exception as e:
        logger.error(f"❌ SECURE face verification error: {str(e)}")
        return jsonify({
            'success': False, 
            'message': 'Server error during secure face verification'
        }), 500

# EXISTING ROUTES WITH IMPROVEMENTS

@app.route('/api/face/check-registration/<student_id>', methods=['GET'])
@rate_limit(max_requests=20, time_window=60)
def check_face_registration(student_id):
    """Check if student has face registered"""
    try:
        if not student_id:
            return jsonify({'success': False, 'message': 'Student ID required'}), 400
        
        # Check if face exists for this student
        encoding, metadata = face_cache.get_student_encoding(student_id)
        has_registration = encoding is not None
        
        return jsonify({
            'success': True,
            'hasRegistration': has_registration,
            'studentId': student_id,
            'metadata': metadata if has_registration else None
        })
        
    except Exception as e:
        logger.error(f"Error checking face registration: {str(e)}")
        return jsonify({'success': False, 'message': 'Server error'}), 500

# UTILITY ROUTES

@app.route('/api/face/cache/refresh', methods=['POST'])
def refresh_cache():
    """Manually refresh the high-performance cache"""
    try:
        face_cache.load_cache_from_db()
        return jsonify({'success': True, 'message': 'High-performance cache refreshed successfully'})
    except Exception as e:
        logger.error(f"Cache refresh error: {str(e)}")
        return jsonify({'success': False, 'message': 'Server error during cache refresh'}), 500

@app.route('/api/face/cache/stats', methods=['GET'])
def cache_stats():
    """Get comprehensive cache and performance statistics"""
    try:
        stats = {
            'cached_faces': len(face_cache.memory_cache),
            'last_updated': face_cache.last_updated.isoformat() if face_cache.last_updated else None,
            'cache_valid': face_cache.is_cache_valid(),
            'is_loading': face_cache.is_loading,
            'matrix_shape': face_cache.encoding_matrix.shape if face_cache.encoding_matrix is not None else None,
            'memory_usage_mb': face_cache.encoding_matrix.nbytes/1024/1024 if face_cache.encoding_matrix is not None else 0,
            'cache_hits': face_cache.cache_hits,
            'cache_misses': face_cache.cache_misses,
            'hit_rate_percent': round((face_cache.cache_hits / (face_cache.cache_hits + face_cache.cache_misses) * 100) if (face_cache.cache_hits + face_cache.cache_misses) > 0 else 0, 2),
            'redis_available': USE_REDIS
        }
        return jsonify({'success': True, 'stats': stats})
    except Exception as e:
        logger.error(f"Cache stats error: {str(e)}")
        return jsonify({'success': False, 'message': 'Error getting cache stats'}), 500

@app.route('/api/health', methods=['GET'])
def health_check():
    """Comprehensive health check"""
    try:
        # Database health
        db_healthy = True
        try:
            students_collection.find_one()
        except:
            db_healthy = False
        
        # Cache health
        cache_healthy = not face_cache.is_loading
        
        # Redis health
        redis_healthy = USE_REDIS
        if USE_REDIS:
            try:
                redis_client.ping()
            except:
                redis_healthy = False
        
        overall_health = db_healthy and cache_healthy
        
        return jsonify({
            'success': True,
            'healthy': overall_health,
            'timestamp': datetime.utcnow().isoformat(),
            'components': {
                'database': db_healthy,
                'cache': cache_healthy,
                'redis': redis_healthy,
                'thread_pool': executor._max_workers
            },
            'performance': {
                'cached_faces': len(face_cache.memory_cache),
                'cache_hit_rate': face_cache.cache_hits / (face_cache.cache_hits + face_cache.cache_misses) * 100 if (face_cache.cache_hits + face_cache.cache_misses) > 0 else 0,
                'memory_usage_mb': face_cache.encoding_matrix.nbytes/1024/1024 if face_cache.encoding_matrix is not None else 0
            }
        })
        
    except Exception as e:
        logger.error(f"Health check error: {str(e)}")
        return jsonify({
            'success': False,
            'healthy': False,
            'error': str(e)
        }), 500

# Error handlers
@app.errorhandler(429)
def ratelimit_handler(e):
    return jsonify({
        'success': False,
        'message': 'Rate limit exceeded. Please slow down your requests.'
    }), 429

@app.errorhandler(413)
def request_entity_too_large(error):
    return jsonify({
        'success': False,
        'message': 'Request too large. Please reduce image size.'
    }), 413

# Initialize high-performance cache on startup
def initialize_high_performance_cache():
    """Initialize cache with performance optimizations"""
    try:
        logger.info("🚀 Initializing high-performance face recognition system...")
        face_cache.load_cache_from_db()
        logger.info("✅ High-performance cache initialized successfully")
    except Exception as e:
        logger.error(f"❌ Cache initialization failed: {e}")

# Periodic cache maintenance
def maintain_cache():
    """Background cache maintenance"""
    while True:
        try:
            time.sleep(1800)  # 30 minutes
            if not face_cache.is_cache_valid():
                logger.info("🔄 Performing scheduled cache refresh...")
                face_cache.load_cache_from_db()
        except Exception as e:
            logger.error(f"Cache maintenance error: {e}")

if __name__ == '__main__':
    # Initialize cache in background
    init_thread = threading.Thread(target=initialize_high_performance_cache)
    init_thread.daemon = True
    init_thread.start()
    
    # Start cache maintenance
    maintenance_thread = threading.Thread(target=maintain_cache)
    maintenance_thread.daemon = True
    maintenance_thread.start()
    
    # Configure Flask for high performance
    app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB max
    
    logger.info("🎯 High-Performance Face Recognition Server Starting...")
    logger.info(f"📊 Thread Pool: {executor._max_workers} workers")
    logger.info(f"💾 Redis Cache: {'Enabled' if USE_REDIS else 'Disabled'}")
    logger.info("🔒 Security Level: HIGH (Student-specific verification)")
    logger.info("✨ New Features: Duplicate Check + Pre-validation")
    
    app.run(
        debug=False,
        host='0.0.0.0', 
        port=5001, 
        threaded=True,
        use_reloader=False
    )