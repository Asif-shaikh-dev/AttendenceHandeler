from flask import Flask, request, jsonify
from flask_cors import CORS
from pymongo import MongoClient
from bson import ObjectId
import face_recognition
import numpy as np
import base64
from PIL import Image
from io import BytesIO
import os
from datetime import datetime, timedelta
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from functools import wraps, lru_cache
from dotenv import load_dotenv
import multiprocessing
import cv2
import psutil
import gc
from collections import defaultdict
import signal
import sys

import io

# Fix Windows console encoding for emojis
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')
# Import YOLO detector (instead of CNN)
from AI import YOLOSpoofDetector

load_dotenv()


# This is app.py file


# Initialize YOLO spoof detector
spoof_detector = YOLOSpoofDetector(
    model_path='models/best10000Train.pt',
    confidence_threshold=0.8
)


# ============================================================================
# HIGH-PERFORMANCE CONFIGURATION FOR 500+ CONCURRENT STUDENTS
# ============================================================================
CPU_COUNT = multiprocessing.cpu_count()
OPTIMAL_WORKERS = min(CPU_COUNT * 16, 256)      # Massive parallelism
FACE_WORKERS = min(CPU_COUNT * 8, 128)          # Face processing workers
LIVENESS_WORKERS = min(CPU_COUNT * 4, 64)     

app = Flask(__name__)
CORS(app)

# Flask optimizations
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024
app.config['JSONIFY_PRETTYPRINT_REGULAR'] = False
app.config['JSON_SORT_KEYS'] = False

# ============================================================================
# MONGODB CONNECTION WITH AGGRESSIVE POOLING
# ============================================================================
MONGO_URI = os.environ.get("MONGO_URI")
client = MongoClient(
    MONGO_URI,
    maxPoolSize=500,              # Support 500 concurrent connections
    minPoolSize=50,
    maxIdleTimeMS=45000,
    waitQueueTimeoutMS=3000,
    socketTimeoutMS=20000,
    connectTimeoutMS=20000,
    serverSelectionTimeoutMS=20000,
    retryWrites=True,
    compressors=['zlib'],
    readPreference='primaryPreferred'
)
db = client['test']
students_collection = db['attendstudents']
face_encodings_collection = db['faceencodings']

# ============================================================================
# LOGGING CONFIGURATION
# ============================================================================
import sys

# Create UTF-8 stream handler for console
console_handler = logging.StreamHandler(sys.stdout)
console_handler.setLevel(logging.INFO)
console_formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')
console_handler.setFormatter(console_formatter)

# File handler (already UTF-8 by default)
file_handler = logging.FileHandler('face_attendance.log', mode='a', encoding='utf-8')
file_handler.setLevel(logging.INFO)
file_handler.setFormatter(console_formatter)

logging.basicConfig(
    level=logging.INFO,
    handlers=[console_handler, file_handler]
)

logger = logging.getLogger(__name__)

# ============================================================================
# PERFORMANCE MONITORING
# ============================================================================
class PerformanceMonitor:
    def __init__(self):
        self.request_count = 0
        self.total_time = 0
        self.active_requests = 0
        self.errors = 0
        self.lock = threading.Lock()
        
    def start(self):
        with self.lock:
            self.active_requests += 1
            self.request_count += 1
            
    def end(self, processing_time, success=True):
        with self.lock:
            self.active_requests -= 1
            self.total_time += processing_time
            if not success:
                self.errors += 1
                
    def stats(self):
        with self.lock:
            avg = self.total_time / max(self.request_count, 1)
            return {
                'total_requests': self.request_count,
                'active_requests': self.active_requests,
                'avg_time_seconds': round(avg, 3),
                'error_rate_percent': round(self.errors / max(self.request_count, 1) * 100, 2),
                'requests_per_second': round(self.request_count / max(self.total_time, 1), 2)
            }

perf_monitor = PerformanceMonitor()

# ============================================================================
# ULTRA-HIGH PERFORMANCE FACE CACHE
# ============================================================================
class FaceCache:
    def __init__(self):
        self.memory_cache = {}
        self.metadata_cache = {}
        self.encoding_matrix = None
        self.student_ids = []
        self.last_updated = None
        self.lock = threading.RLock()
        self.is_loading = False
        self.cache_hits = 0
        self.cache_misses = 0
        
    def load_from_db(self):
        """Load all face encodings from database"""
        with self.lock:
            if self.is_loading:
                return
            self.is_loading = True
        
        try:
            start = time.time()
            logger.info("Loading face encodings from database...")
            
            cursor = face_encodings_collection.find(
                {'isActive': True},
                {'studentId': 1, 'faceEncoding': 1, 'name': 1, 'rollNo': 1, 'division': 1, 'year': 1}
            )
            
            faces = list(cursor)
            logger.info(f"Fetched {len(faces)} face records")
            
            # Process in parallel
            def process_chunk(chunk):
                cache = {}
                metadata = {}
                for face in chunk:
                    try:
                        sid = face['studentId']
                        enc = np.array(face['faceEncoding'], dtype=np.float32)
                        if enc.shape[0] == 128:
                            cache[sid] = enc
                            metadata[sid] = {
                                'name': face.get('name'),
                                'rollNo': face.get('rollNo'),
                                'division': face.get('division'),
                                'year': face.get('year')
                            }
                    except Exception as e:
                        logger.warning(f"Error processing face: {e}")
                return cache, metadata
            
            chunk_size = max(1, len(faces) // FACE_WORKERS)
            chunks = [faces[i:i+chunk_size] for i in range(0, len(faces), chunk_size)]
            
            new_cache = {}
            new_metadata = {}
            
            with ThreadPoolExecutor(max_workers=FACE_WORKERS) as executor:
                futures = [executor.submit(process_chunk, chunk) for chunk in chunks]
                for future in as_completed(futures):
                    cache, metadata = future.result()
                    new_cache.update(cache)
                    new_metadata.update(metadata)
            
            # Update cache
            with self.lock:
                self.memory_cache = new_cache
                self.metadata_cache = new_metadata
                self.last_updated = datetime.now()
                self._rebuild_matrix()
            
            elapsed = time.time() - start
            logger.info(f" Loaded {len(self.memory_cache)} encodings in {elapsed:.2f}s")
            
        except Exception as e:
            logger.error(f"Cache loading error: {e}")
        finally:
            self.is_loading = False
    
    def _rebuild_matrix(self):
        """Build numpy matrix for vectorized operations"""
        if not self.memory_cache:
            self.encoding_matrix = None
            self.student_ids = []
            return
        
        self.student_ids = list(self.memory_cache.keys())
        n = len(self.student_ids)
        self.encoding_matrix = np.empty((n, 128), dtype=np.float32)
        
        for i, sid in enumerate(self.student_ids):
            self.encoding_matrix[i] = self.memory_cache[sid]
        
        logger.debug(f"Matrix shape: {self.encoding_matrix.shape}")
    
    def match_face(self, encoding, threshold=0.4):
        """Ultra-fast vectorized face matching"""
        with self.lock:
            if self.encoding_matrix is None or len(self.encoding_matrix) == 0:
                return False, None
            
            try:
                enc32 = encoding.astype(np.float32)
                distances = np.linalg.norm(self.encoding_matrix - enc32, axis=1)
                min_idx = np.argmin(distances)
                min_dist = distances[min_idx]
                
                if min_dist <= threshold:
                    sid = self.student_ids[min_idx]
                    meta = self.metadata_cache[sid]
                    return True, {
                    'studentId': sid,
                    'name': meta.get('name'),
                    'rollNo': meta.get('rollNo'),
                    'distance': float(min_dist),
                    'confidence': float(1 - min_dist),
                    'similarity': float(1 - min_dist),  # ✅ ADD THIS for frontend
                    'metadata': meta
                    }
                return False, None
            except Exception as e:
                logger.error(f"Match error: {e}")
                return False, None
    
    def get_encoding(self, student_id):
        """Get encoding for specific student"""
        with self.lock:
            if student_id in self.memory_cache:
                self.cache_hits += 1
                return self.memory_cache[student_id], self.metadata_cache.get(student_id)
            
            self.cache_misses += 1
            return self._load_from_db(student_id)
    
    def _load_from_db(self, student_id):
        """Load single student from database"""
        try:
            doc = face_encodings_collection.find_one(
                {'studentId': student_id, 'isActive': True},
                {'faceEncoding': 1, 'name': 1, 'rollNo': 1, 'division': 1, 'year': 1}
            )
            
            if doc:
                enc = np.array(doc['faceEncoding'], dtype=np.float32)
                meta = {
                    'name': doc.get('name'),
                    'rollNo': doc.get('rollNo'),
                    'division': doc.get('division'),
                    'year': doc.get('year')
                }
                
                with self.lock:
                    self.memory_cache[student_id] = enc
                    self.metadata_cache[student_id] = meta
                
                return enc, meta
            return None, None
        except Exception as e:
            logger.error(f"DB load error: {e}")
            return None, None
    
    def add_encoding(self, student_id, encoding, metadata):
        """Add/update encoding in cache"""
        with self.lock:
            self.memory_cache[student_id] = encoding.astype(np.float32)
            self.metadata_cache[student_id] = metadata
            self._rebuild_matrix()
    
    def stats(self):
        return {
            'cached_faces': len(self.memory_cache),
            'cache_hits': self.cache_hits,
            'cache_misses': self.cache_misses,
            'hit_rate': round(self.cache_hits / max(self.cache_hits + self.cache_misses, 1) * 100, 2),
            'last_updated': self.last_updated.isoformat() if self.last_updated else None
        }

face_cache = FaceCache()

# ============================================================================
# THREAD POOLS FOR PARALLEL PROCESSING
# ============================================================================
main_executor = ThreadPoolExecutor(max_workers=OPTIMAL_WORKERS, thread_name_prefix="Main")
face_executor = ThreadPoolExecutor(max_workers=FACE_WORKERS, thread_name_prefix="Face")
liveness_executor = ThreadPoolExecutor(max_workers=LIVENESS_WORKERS, thread_name_prefix="Liveness")

# ============================================================================
# RATE LIMITING (MEMORY-BASED, NO REDIS)
# ============================================================================
class RateLimiter:
    def __init__(self):
        self.requests = defaultdict(list)
        self.lock = threading.Lock()
    
    def check(self, client_ip, max_requests, window):
        now = time.time()
        with self.lock:
            reqs = self.requests[client_ip]
            reqs[:] = [t for t in reqs if now - t < window]
            if len(reqs) >= max_requests:
                return False
            reqs.append(now)
            return True

rate_limiter = RateLimiter()

def rate_limit(max_req=50, window=60):
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            ip = request.remote_addr
            if not rate_limiter.check(ip, max_req, window):
                return jsonify({'success': False, 'message': 'Rate limit exceeded'}), 429
            return f(*args, **kwargs)
        return wrapper
    return decorator

# ============================================================================
# IMAGE PROCESSING UTILITIES
# ============================================================================
@lru_cache(maxsize=128)
def get_optimal_size(w, h, max_size=800):
    if w <= max_size and h <= max_size:
        return w, h
    ratio = min(max_size/w, max_size/h)
    return int(w*ratio), int(h*ratio)

def decode_image(base64_string):
    """Decode base64 image to numpy array"""
    try:
        if ',' in base64_string:
            base64_string = base64_string.split(',')[1]
        
        data = base64.b64decode(base64_string)
        if len(data) > 10 * 1024 * 1024:
            return None, "Image too large (max 10MB)"
        
        img = Image.open(BytesIO(data))
        if img.mode != 'RGB':
            img = img.convert('RGB')
        
        w, h = img.size
        opt_w, opt_h = get_optimal_size(w, h)
        if w != opt_w or h != opt_h:
            img = img.resize((opt_w, opt_h), Image.Resampling.LANCZOS)
        
        return np.array(img, dtype=np.uint8), None
    except Exception as e:
        logger.error(f"Image decode error: {e}")
        return None, f"Invalid image: {str(e)}"

def extract_face_encoding(image_array):
    """Extract face encoding from image"""
    try:
        locations = face_recognition.face_locations(
            image_array, 
            number_of_times_to_upsample=0, 
            model="hog"
        )
        
        if not locations:
            return None, "No face detected"
        if len(locations) > 1:
            return None, "Multiple faces detected"
        
        encodings = face_recognition.face_encodings(
            image_array, 
            locations, 
            num_jitters=1,
            model="small"
        )
        
        if not encodings:
            return None, "Could not extract face features"
        
        return encodings[0].astype(np.float32), None
    except Exception as e:
        logger.error(f"Face encoding error: {e}")
        return None, f"Processing error: {str(e)}"

# ============================================================================
# API ROUTES
# ============================================================================

@app.route('/api/face/verify-attendance', methods=['POST'])
@rate_limit(max_req=100, window=60)
def verify_attendance():
    """
    MAIN ENDPOINT: Verify student attendance with liveness check
    Flow: Image → Liveness Check → Face Recognition → Return Result
    """
    start = time.time()
    perf_monitor.start()
    
    # Initialize default values for error handling
    is_real = False
    live_conf = 0.0
    live_class = 'unknown'

    
    
    try:
        data = request.json
        image_data = data.get('imageData')
        student_id = data.get('studentId')
        
        if not image_data or not student_id:
            return jsonify({'success': False, 'message': 'Image and student ID required'}), 400
        
        # Validate student ID
        try:
            ObjectId(student_id)
        except:
            return jsonify({'success': False, 'message': 'Invalid student ID'}), 400
        
        # STEP 1: Decode image (parallel with getting student encoding)
        def decode():
            return decode_image(image_data)
        
        def get_encoding():
            return face_cache.get_encoding(student_id)
        
        with ThreadPoolExecutor(max_workers=2) as executor:
            img_future = executor.submit(decode)
            enc_future = executor.submit(get_encoding)
            
            image_array, img_err = img_future.result()
            student_enc, student_meta = enc_future.result()
        
        if img_err:
            print("this is image error")
            return jsonify({'success': False, 'message': img_err}), 400
        
        if student_enc is None:
            print("this is student enc error")
            return jsonify({'success': False, 'message': 'Face not registered'}), 400
        
        # STEP 2: Liveness Check (in parallel with face encoding extraction)
        def check_liveness():
            try:
                return spoof_detector.check_liveness(image_array)
            except Exception as e:
                logger.error(f"Liveness check error: {e}")
                return False, 0.0, 'error'
        
        def extract_encoding():
            return extract_face_encoding(image_array)
        
        with ThreadPoolExecutor(max_workers=2) as executor:
            live_future = executor.submit(check_liveness)
            face_future = executor.submit(extract_encoding)
            
            is_real, live_conf, live_class = live_future.result()
            unknown_enc, enc_err = face_future.result()
      
        
        # Check liveness first
        if not is_real:
            elapsed = time.time() - start
            perf_monitor.end(elapsed, False)
            return jsonify({
                'success': False,
                'message': 'Liveness check failed - Photo/screen detected',
                'spoof_check': {
                    'is_real': is_real,
                    'confidence': float(live_conf),
                    'confidence_percent': round(float(live_conf) * 100, 2),
                    'class': live_class,
                    'model': 'YOLO'
                },
                'processing_time': round(elapsed, 3)
            }), 400
        
        if enc_err:
            return jsonify({
                'success': False, 
                'message': enc_err,
                'spoof_check': {
                    'is_real': is_real,
                    'confidence': float(live_conf),
                    'confidence_percent': round(float(live_conf) * 100, 2),
                    'class': live_class,
                    'model': 'YOLO'
                }
            }), 400
        
        # STEP 3: Face matching
        distance = float(np.linalg.norm(student_enc - unknown_enc))
        threshold = 0.45
        confidence = float(max(0, 1 - distance))
        success = distance <= threshold
        
        elapsed = time.time() - start
        perf_monitor.end(elapsed, success)
        
        # Prepare spoof_check data for response
        spoof_check_data = {
            'is_real': is_real,
            'confidence': float(live_conf),
            'confidence_percent': round(float(live_conf) * 100, 2),
            'class': live_class,
            'model': 'YOLO',
            'threshold': spoof_detector.confidence_threshold
        }
        logger.info(f"Verify request: studentId={student_id}, imageSize={len(image_data) if image_data else 0}")
        logger.info(f"Liveness result: real={is_real}, conf={live_conf}, class={live_class}")
        logger.info(f"Face match: dist={distance}, threshold={threshold}, success={success}")
        if success:
            return jsonify({
                'success': True,
                'message': 'Attendance verified successfully',
                'confidence': confidence,
                'distance': distance,
                'spoof_check': spoof_check_data,
                'student': {
                    'studentId': student_id,
                    'name': student_meta.get('name'),
                    'rollNo': student_meta.get('rollNo'),
                    'division': student_meta.get('division'),
                    'year': student_meta.get('year')
                },
                'processing_time': round(elapsed, 3)
            })
           
        else:
            return jsonify({
                'success': False,
                'message': 'Face verification failed',
                'confidence': confidence,
                'distance': distance,
                'threshold': threshold,
                'spoof_check': spoof_check_data,  # ✅ NOW INCLUDED IN FAILED RESPONSE
                'processing_time': round(elapsed, 3)
            }), 400  # ✅ Changed to 400 instead of 200
      
            
    except Exception as e:
        elapsed = time.time() - start
        perf_monitor.end(elapsed, False)
        logger.error(f"Verification error: {e}")
        
        # Return error with spoof_check data if available
        error_response = {
            'success': False, 
            'message': 'Server error during verification',
            'error': str(e)
        }
        
        # Include spoof check data if it was captured
        if is_real or live_conf > 0:
            error_response['spoof_check'] = {
                'is_real': is_real,
                'confidence': float(live_conf),
                'confidence_percent': round(float(live_conf) * 100, 2),
                'class': live_class,
                'model': 'YOLO'
            }
        print("❌ EXCEPTION OCCURRED:", e)
        return jsonify(error_response), 500
    
    
@app.route('/api/face/register', methods=['POST'])
@rate_limit(max_req=20, window=300)
def register_face():
    """Register student face with duplicate detection (with debug logs)"""
    start = time.time()
    print("\n========= REGISTER FACE START =========")

    try:
        print("1. Reading request JSON...")
        data = request.json
        print("Raw request data:", data)

        student_id = data.get('studentId')
        image_data = data.get('imageData')
        student_info = data.get('studentInfo', {})

        print(f"Student ID: {student_id}")
        print(f"Student Info: {student_info}")
        print(f"Image data size: {len(image_data) if image_data else 'NO IMAGE'}")

        # Check required fields
        if not student_id or not image_data:
            print("ERROR: Missing studentId or imageData")
            return jsonify({'success': False, 'message': 'Student ID and image required'}), 400

        # Validate student exists
        print("2. Validating student ID...")
        try:
            obj_id = ObjectId(student_id)
            student = students_collection.find_one({'_id': obj_id})
            print("Student fetch result:", student)

            if not student:
                print("ERROR: Student not found")
                return jsonify({'success': False, 'message': 'Student not found'}), 404

        except Exception as e:
            print("ERROR: Invalid student ID:", e)
            return jsonify({'success': False, 'message': 'Invalid student ID'}), 400

        # Decode image
        print("3. Decoding base64 image...")
        image_array, img_err = decode_image(image_data)
        print("Decode result:", "OK" if img_err is None else img_err)

        if img_err:
            return jsonify({'success': False, 'message': img_err}), 400

        print("Image shape:", image_array.shape)

        # Liveness
        print("4. Running liveness detection...")
        is_real, live_conf, live_class = spoof_detector.check_liveness(image_array)
        print(f"Liveness Result: {is_real}, Confidence: {live_conf}, Class: {live_class}")

        if not is_real:
            print("ERROR: Fake/spoof detected")
            return jsonify({
                'success': False,
                'message': 'Cannot register - Photo/screen detected',
                'liveness': {'is_real': False, 'confidence': live_conf, 'class': live_class}
            }), 400

        # Face Encoding
        print("5. Extracting face encoding...")
        face_enc, enc_err = extract_face_encoding(image_array)
        print("Encoding error:", enc_err)

        if enc_err:
            return jsonify({'success': False, 'message': enc_err}), 400

        print("Encoding length:", len(face_enc))

        # Check duplicates
        print("6. Checking for duplicate faces...")
        is_dup, dup_info = face_cache.match_face(face_enc, threshold=0.45)
        print("Duplicate match result:", is_dup, dup_info)

        if is_dup and dup_info['studentId'] != student_id:
            print("ERROR: Duplicate face detected")
            return jsonify({
                'success': False,
                'message': f"Face already registered by {dup_info['name']}",
                'duplicate': dup_info
            }), 409

        # Save to database
        print("7. Saving encoding to database...")

        existing = face_encodings_collection.find_one({'studentId': student_id})
        print("Existing encoding?", bool(existing))

        face_data = {
            'studentId': student_id,
            'name': student_info.get('name', student.get('name')),
            'rollNo': student_info.get('rollNo', student.get('rollNo')),
            'division': student_info.get('division', student.get('division')),
            'year': student_info.get('year', student.get('year')),
            'faceEncoding': face_enc.tolist(),
            'registeredAt': datetime.utcnow(),
            'isActive': True
        }

        if existing:
            face_encodings_collection.update_one({'studentId': student_id}, {'$set': face_data})
            msg = "Face updated successfully"
            print("Updated existing face.")
        else:
            face_encodings_collection.insert_one(face_data)
            msg = "Face registered successfully"
            print("Inserted new face.")

        # Update student record
        print("8. Updating student collection...")
        students_collection.update_one(
            {'_id': obj_id},
            {'$set': {'faceRegistered': True, 'faceRegisteredAt': datetime.utcnow()}}
        )

        # Update cache
        print("9. Updating face cache...")
        metadata = {
            'name': face_data['name'],
            'rollNo': face_data['rollNo'],
            'division': face_data['division'],
            'year': face_data['year']
        }
        face_cache.add_encoding(student_id, face_enc, metadata)

        elapsed = time.time() - start
        print(f"✔ Completed in {elapsed:.3f}s")
        print("========= REGISTER FACE END =========\n")

        return jsonify({
            'success': True,
            'message': msg,
            'studentId': student_id,
            'liveness': {'is_real': is_real, 'confidence': live_conf},
            'processing_time': round(elapsed, 3)
        })

    except Exception as e:
        print("❌ EXCEPTION OCCURRED:", e)
        import traceback
        traceback.print_exc()

        logger.error(f"Registration error: {e}")
        return jsonify({'success': False, 'message': 'Server error'}), 500

@app.route('/api/face/identify', methods=['POST'])
@rate_limit(max_req=50, window=60)
def identify_student():
    """Identify student from face image"""
    start = time.time()
    
    try:
        data = request.json
        image_data = data.get('imageData')
        threshold = data.get('threshold', 0.4)
        
        if not image_data:
            return jsonify({'success': False, 'message': 'Image required'}), 400
        
        # Decode image
        image_array, img_err = decode_image(image_data)
        if img_err:
            return jsonify({'success': False, 'message': img_err}), 400
        
        # Check liveness
        is_real, live_conf, live_class = spoof_detector.check_liveness(image_array)
        if not is_real:
            return jsonify({
                'success': False,
                'message': 'Liveness check failed',
                'liveness': {'is_real': False, 'confidence': live_conf}
            }), 400
        
        # Extract encoding
        unknown_enc, enc_err = extract_face_encoding(image_array)
        if enc_err:
            return jsonify({'success': False, 'message': enc_err}), 400
        
        # Match face
        is_match, match_info = face_cache.match_face(unknown_enc, threshold)
        
        elapsed = time.time() - start
        
        if is_match:
            return jsonify({
                'success': True,
                'identified': True,
                'student': match_info,
                'liveness': {'is_real': is_real, 'confidence': live_conf},
                'processing_time': round(elapsed, 3)
            })
        else:
            return jsonify({
                'success': True,
                'identified': False,
                'message': 'No matching student found',
                'processing_time': round(elapsed, 3)
            })
            
    except Exception as e:
        logger.error(f"Identification error: {e}")
        return jsonify({'success': False, 'message': 'Server error'}), 500

@app.route('/api/face/check-liveness', methods=['POST'])
@rate_limit(max_req=100, window=60)
def check_liveness_only():
    """Check if face is real or fake (standalone liveness check)"""
    try:
        data = request.json
        image_data = data.get('imageData')
        
        if not image_data:
            return jsonify({'success': False, 'message': 'Image required'}), 400
        
        image_array, img_err = decode_image(image_data)
        if img_err:
            return jsonify({'success': False, 'message': img_err}), 400
        
        is_real, confidence, class_name = spoof_detector.check_liveness(image_array)
        
        return jsonify({
            'success': True,
            'is_real': is_real,
            'confidence': confidence,
            'class': class_name,
            'message': 'Real face detected' if is_real else 'Fake face detected (photo/screen)'
        })
        
    except Exception as e:
        logger.error(f"Liveness check error: {e}")
        return jsonify({'success': False, 'message': 'Server error'}), 500

@app.route('/api/face/validate', methods=['POST'])
@rate_limit(max_req=100, window=60)
def validate_face():
    """Pre-validate face image quality with YOLO liveness detection"""
    try:
        print("\n--- validate_face() CALLED ---")

        data = request.json
        image_data = data.get('imageData')

        if not image_data:
            return jsonify({'success': False, 'message': 'Image required'}), 400

        # STEP 1: Decode image
        image_array, img_err = decode_image(image_data)
        print("Image decoded:", "SUCCESS" if image_array is not None else "FAILED")

        if img_err:
            print("ERROR during decode_image():", img_err)
            return jsonify({'success': False, 'message': img_err}), 400

        # STEP 2: Check resolution
        h, w = image_array.shape[:2]
        print(f"Image resolution: width={w}, height={h}")

        if w < 200 or h < 200:
            print("ERROR: Resolution too low")
            return jsonify({
                'success': False,
                'message': 'Image resolution too low',
                'suggestions': ['Use higher resolution camera', 'Move closer to camera'],
                'ready': False
            }), 400

        # STEP 3: YOLO Liveness Detection
        is_real, live_conf, live_class = spoof_detector.check_liveness(image_array)
        print(f"YOLO result: is_real={is_real}, confidence={live_conf:.3f}, class={live_class}")

        if not is_real:
            print("ERROR: Spoof detected by YOLO")
            return jsonify({
                'success': False,
                'message': 'Fake face detected (photo/video/screen)',
                'spoof_check': {
                    'is_real': is_real,
                    'confidence': round(live_conf, 3),
                    'confidence_percent': round(live_conf * 100, 2),
                    'class': live_class,
                    'model': 'YOLO',
                    'threshold': spoof_detector.confidence_threshold
                },
                'suggestions': [
                    'Use live camera feed, not photos',
                    'Ensure you are physically present',
                    'Remove any screens or printed images'
                ],
                'ready': False
            }), 400

        # STEP 4: Face detection (rest of the validation logic)
        print("Running face_recognition.face_locations()...")
        locations = face_recognition.face_locations(image_array, model="hog")
        print("Face locations found:", locations)

        if not locations:
            print("ERROR: No face detected")
            return jsonify({
                'success': False,
                'message': 'No face detected',
                'spoof_check': {
                    'is_real': is_real,
                    'confidence': round(live_conf, 3),
                    'confidence_percent': round(live_conf * 100, 2),
                    'class': live_class,
                    'model': 'YOLO'
                },
                'suggestions': [
                    'Ensure proper lighting',
                    'Face camera directly',
                    'Remove obstructions (mask, glasses, hat)'
                ],
                'ready': False
            }), 400

        if len(locations) > 1:
            print("ERROR: Multiple faces detected:", len(locations))
            return jsonify({
                'success': False,
                'message': f'{len(locations)} faces detected',
                'spoof_check': {
                    'is_real': is_real,
                    'confidence': round(live_conf, 3),
                    'confidence_percent': round(live_conf * 100, 2),
                    'class': live_class,
                    'model': 'YOLO'
                },
                'suggestions': ['Ensure only one person is in frame'],
                'ready': False
            }), 400

        # STEP 5: Face quality scoring (keep existing code)
        top, right, bottom, left = locations[0]
        face_area = (right - left) * (bottom - top)
        total_area = w * h
        face_ratio = face_area / total_area

        print(f"Face area: {face_area}, Total area: {total_area}, Ratio: {face_ratio:.3f}")

        quality_score = 100
        issues = []
        suggestions = []

        # Face size checks
        if face_ratio < 0.05:
            issues.append('Face too small')
            suggestions.append('Move closer to camera')
            quality_score -= 30
        elif face_ratio > 0.8:
            issues.append('Face too close')
            suggestions.append('Move slightly away from camera')
            quality_score -= 20

        # Face position checks
        face_center_x = (left + right) // 2
        face_center_y = (top + bottom) // 2
        img_center_x = w // 2
        img_center_y = h // 2
        
        x_offset = abs(face_center_x - img_center_x) / w
        y_offset = abs(face_center_y - img_center_y) / h

        if x_offset > 0.3:
            issues.append('Face not centered horizontally')
            suggestions.append('Center your face in the frame')
            quality_score -= 10
        
        if y_offset > 0.3:
            issues.append('Face not centered vertically')
            suggestions.append('Adjust camera height to eye level')
            quality_score -= 10

        # Brightness check
        face_region = image_array[top:bottom, left:right]
        avg_brightness = np.mean(face_region)
        
        if avg_brightness < 80:
            issues.append('Image too dark')
            suggestions.append('Improve lighting conditions')
            quality_score -= 15
        elif avg_brightness > 200:
            issues.append('Image too bright')
            suggestions.append('Reduce direct light or glare')
            quality_score -= 10

        print("Final quality score:", quality_score)

        # Determine if ready (must pass YOLO + quality checks)
        is_ready = (quality_score >= 70 and is_real)

        response = {
            'success': True,
            'message': '✅ Validation successful' if is_ready else '⚠️ Please address issues',
            'ready': is_ready,
            'quality_score': quality_score,
            'spoof_check': {
                'is_real': is_real,
                'confidence': round(live_conf, 3),
                'confidence_percent': round(live_conf * 100, 2),
                'class': live_class,
                'model': 'YOLO',
                'threshold': spoof_detector.confidence_threshold
            },
            'face_detection': {
                'detected': True,
                'count': len(locations),
                'face_ratio': round(face_ratio, 3),
                'position': {
                    'x_offset': round(x_offset, 3),
                    'y_offset': round(y_offset, 3),
                    'centered': x_offset < 0.3 and y_offset < 0.3
                },
                'brightness': round(avg_brightness, 1)
            },
            'issues': issues,
            'suggestions': suggestions if not is_ready else []
        }

        print("Response:", response)
        return jsonify(response)

    except Exception as e:
        print("EXCEPTION:", str(e))
        logger.error(f"Validation error: {e}")
        return jsonify({
            'success': False,
            'message': 'Validation error occurred',
            'ready': False
        }), 500



@app.route('/api/face/check-duplicate', methods=['POST'])
@rate_limit(max_req=30, window=60)
def check_duplicate():
    """Check if face is already registered"""
    try:
        data = request.json
        image_data = data.get('imageData')
        exclude_id = data.get('excludeStudentId')
        threshold = data.get('threshold', 0.45)
        
        if not image_data:
            return jsonify({'success': False, 'message': 'Image required'}), 400
        
        image_array, img_err = decode_image(image_data)
        if img_err:
            return jsonify({'success': False, 'message': img_err}), 400
        
        face_enc, enc_err = extract_face_encoding(image_array)
        if enc_err:
            return jsonify({'success': False, 'message': enc_err}), 400
        
        is_dup, dup_info = face_cache.match_face(face_enc, threshold)
        
        if is_dup and dup_info['studentId'] != exclude_id:
            return jsonify({
                'success': True,
                'is_duplicate': True,
                'duplicate': dup_info,
                'message': f"Face already registered by {dup_info['name']}"
            })
        else:
            return jsonify({
                'success': True,
                'is_duplicate': False,
                'message': 'No duplicate found - safe to register'
            })
            
    except Exception as e:
        logger.error(f"Duplicate check error: {e}")
        return jsonify({'success': False, 'message': 'Server error'}), 500
    

@app.route('/api/face/check-registration/<student_id>', methods=['GET'])
@rate_limit(max_req=100, window=60)
def check_registration(student_id):
    """Check if student has face registered in MongoDB"""
    try:
        print(f"\n--- check_registration() CALLED for student_id: {student_id} ---")
        
        # Validate student ID format
        try:
            obj_id = ObjectId(student_id)
            print(f"Valid ObjectId: {obj_id}")
        except Exception as e:
            print(f"ERROR: Invalid student ID format - {e}")
            return jsonify({
                'success': False,
                'message': 'Invalid student ID format',
                'has_registration': False
            }), 400
        
        # STEP 1: Check if student exists in students collection
        student = students_collection.find_one(
            {'_id': obj_id},
            {'name': 1, 'rollNo': 1, 'division': 1, 'year': 1, 'faceRegistered': 1, 'faceRegisteredAt': 1}
        )
        
        if not student:
            print(f"ERROR: Student not found in database")
            return jsonify({
                'success': False,
                'message': 'Student not found',
                'has_registration': False
            }), 404
        
        print(f"Student found: {student.get('name')} ({student.get('rollNo')})")
        
        # STEP 2: Check face_encodings collection for actual face data
        face_record = face_encodings_collection.find_one(
            {'studentId': student_id, 'isActive': True},
            {
                'faceEncoding': 1,
                'name': 1,
                'rollNo': 1,
                'division': 1,
                'year': 1,
                'registeredAt': 1,
                'isActive': 1
            }
        )
        
        has_face = face_record is not None
        print(f"Face record found in DB: {has_face}")
        
        # STEP 3: Verify face encoding is valid
        if has_face:
            try:
                encoding = np.array(face_record.get('faceEncoding', []))
                if encoding.shape[0] != 128:
                    print(f"ERROR: Invalid face encoding length: {encoding.shape[0]}")
                    has_face = False
                else:
                    print(f"✅ Valid face encoding found (128 dimensions)")
            except Exception as e:
                print(f"ERROR: Face encoding validation failed - {e}")
                has_face = False
        
        # STEP 4: Check cache status (optional info)
        cache_enc, cache_meta = face_cache.get_encoding(student_id)
        in_cache = cache_enc is not None
        print(f"Face in cache: {in_cache}")
        
        # STEP 5: Prepare response
        response = {
            'success': True,
            'has_registration': has_face,
            'student_id': student_id,
            'student_info': {
                'name': student.get('name'),
                'rollNo': student.get('rollNo'),
                'division': student.get('division'),
                'year': student.get('year'),
                'faceRegistered': student.get('faceRegistered', False)
            }
        }
        
        if has_face:
            response['face_data'] = {
                'registered_at': face_record.get('registeredAt').isoformat() if face_record.get('registeredAt') else None,
                'is_active': face_record.get('isActive', False),
                'in_cache': in_cache,
                'name': face_record.get('name'),
                'rollNo': face_record.get('rollNo')
            }
            response['message'] = 'Face registration found'
            print(f"✅ Face registration confirmed for {student.get('name')}")
        else:
            response['message'] = 'No face registration found'
            print(f"⚠️ No face registration for {student.get('name')}")
        
        # STEP 6: Sync student record if mismatch detected
        if has_face and not student.get('faceRegistered'):
            print("⚠️ Mismatch detected: Face exists but student.faceRegistered=False. Syncing...")
            students_collection.update_one(
                {'_id': obj_id},
                {'$set': {
                    'faceRegistered': True,
                    'faceRegisteredAt': face_record.get('registeredAt', datetime.utcnow())
                }}
            )
            print("✅ Student record synced")
        
        elif not has_face and student.get('faceRegistered'):
            print("⚠️ Mismatch detected: No face but student.faceRegistered=True. Syncing...")
            students_collection.update_one(
                {'_id': obj_id},
                {'$set': {'faceRegistered': False}, '$unset': {'faceRegisteredAt': ''}}
            )
            print("✅ Student record synced")
        
        print(f"Response: {response}")
        return jsonify(response)
        
    except Exception as e:
        print(f"EXCEPTION in check_registration: {str(e)}")
        logger.error(f"Check registration error: {e}")
        return jsonify({
            'success': False,
            'message': 'Server error while checking registration',
            'has_registration': False
        }), 500
    

@app.route('/api/face/batch-verify', methods=['POST'])
@rate_limit(max_req=10, window=60)
def batch_verify():
    """Batch verification for multiple students"""
    start = time.time()
    
    try:
        data = request.json
        requests_data = data.get('requests', [])
        
        if not requests_data or len(requests_data) > 50:
            return jsonify({
                'success': False,
                'message': 'Invalid batch size (1-50 requests)'
            }), 400
        
        def process_one(req):
            try:
                sid = req.get('studentId')
                img_data = req.get('imageData')
                
                if not sid or not img_data:
                    return {'studentId': sid, 'success': False, 'message': 'Missing data'}
                
                img_arr, img_err = decode_image(img_data)
                if img_err:
                    return {'studentId': sid, 'success': False, 'message': img_err}
                
                is_real, live_conf, _ = spoof_detector.check_liveness(img_arr)
                if not is_real:
                    return {'studentId': sid, 'success': False, 'message': 'Liveness check failed'}
                
                stu_enc, stu_meta = face_cache.get_encoding(sid)
                if stu_enc is None:
                    return {'studentId': sid, 'success': False, 'message': 'Not registered'}
                
                unk_enc, enc_err = extract_face_encoding(img_arr)
                if enc_err:
                    return {'studentId': sid, 'success': False, 'message': enc_err}
                
                dist = np.linalg.norm(stu_enc - unk_enc)
                conf = max(0, 1 - dist)
                success = dist <= 0.45
                
                return {
                    'studentId': sid,
                    'success': success,
                    'confidence': float(conf),
                    'distance': float(dist),
                    'student': stu_meta if success else None
                }
            except Exception as e:
                return {'studentId': req.get('studentId'), 'success': False, 'message': str(e)}
        
        with ThreadPoolExecutor(max_workers=min(len(requests_data), FACE_WORKERS)) as executor:
            results = list(executor.map(process_one, requests_data))
        
        elapsed = time.time() - start
        success_count = sum(1 for r in results if r['success'])
        
        return jsonify({
            'success': True,
            'results': results,
            'summary': {
                'total': len(requests_data),
                'successful': success_count,
                'failed': len(requests_data) - success_count,
                'processing_time': round(elapsed, 3)
            }
        })
        
    except Exception as e:
        logger.error(f"Batch verify error: {e}")
        return jsonify({'success': False, 'message': 'Server error'}), 500

@app.route('/api/system/status', methods=['GET'])
def system_status():
    """Get system performance metrics"""
    try:
        cache_stats = face_cache.stats()
        perf_stats = perf_monitor.stats()
        
        memory = psutil.virtual_memory()
        cpu = psutil.cpu_percent(interval=0.1)
        
        return jsonify({
            'success': True,
            'timestamp': datetime.utcnow().isoformat(),
            'cache': cache_stats,
            'performance': perf_stats,
            'system': {
                'cpu_percent': cpu,
                'memory_percent': memory.percent,
                'memory_available_gb': round(memory.available / (1024**3), 2),
                'active_threads': threading.active_count(),
                'workers': {
                    'main': OPTIMAL_WORKERS,
                    'face': FACE_WORKERS,
                    'liveness': LIVENESS_WORKERS
                }
            },
            'spoof_detection': spoof_detector.get_status()
        })
    except Exception as e:
        logger.error(f"Status error: {e}")
        return jsonify({'success': False, 'message': 'Error getting status'}), 500


@app.route('/api/cache/refresh', methods=['POST'])
def refresh_cache():
    """Manually refresh face cache"""
    try:
        if face_cache.is_loading:
            return jsonify({'success': False, 'message': 'Cache already loading'}), 400
        
        thread = threading.Thread(target=face_cache.load_from_db, daemon=True)
        thread.start()
        
        return jsonify({'success': True, 'message': 'Cache refresh started'})
    except Exception as e:
        logger.error(f"Cache refresh error: {e}")
        return jsonify({'success': False, 'message': 'Error refreshing cache'}), 500

@app.route('/api/health', methods=['GET'])
def health_check():
    """Simple health check"""
    try:
        # Test MongoDB
        students_collection.find_one()
        
        return jsonify({
            'success': True,
            'healthy': True,
            'database': 'connected',
            'cache_loaded': len(face_cache.memory_cache) > 0,
            'liveness_enabled': spoof_detector.enabled
        })
    except Exception as e:
        logger.error(f"Health check failed: {e}")
        return jsonify({
            'success': False,
            'healthy': False,
            'error': str(e)
        }), 500

# ============================================================================
# ERROR HANDLERS
# ============================================================================
@app.errorhandler(429)
def ratelimit_error(e):
    return jsonify({'success': False, 'message': 'Rate limit exceeded'}), 429

@app.errorhandler(413)
def payload_too_large(e):
    return jsonify({'success': False, 'message': 'Request too large'}), 413

@app.errorhandler(500)
def internal_error(e):
    logger.error(f"Internal error: {e}")
    return jsonify({'success': False, 'message': 'Internal server error'}), 500

# ============================================================================
# GRACEFUL SHUTDOWN
def shutdown_handler(sig, frame):
    logger.info('Shutting down gracefully...')
    
    try:
        # 1. Stop accepting new requests
        logger.info('Shutting down thread pools...')
        main_executor.shutdown(wait=False)  # Don't wait, faster shutdown
        face_executor.shutdown(wait=False)
        liveness_executor.shutdown(wait=False)
        
        # 2. Close MongoDB connections cleanly
        logger.info('Closing MongoDB connections...')
        client.close()
        
        logger.info('Shutdown complete!')
    except Exception as e:
        logger.error(f'Error during shutdown: {e}')
    finally:
        sys.exit(0)
signal.signal(signal.SIGINT, shutdown_handler)
signal.signal(signal.SIGTERM, shutdown_handler)




def initialize():
    """Initialize cache and system"""
    try:
        logger.info("="*60)
        logger.info(" ULTRA-HIGH PERFORMANCE FACE ATTENDANCE SYSTEM")
        logger.info("="*60)
        logger.info(f" CPU Cores: {CPU_COUNT}")
        logger.info(f" Main Workers: {OPTIMAL_WORKERS}")
        logger.info(f" Face Workers: {FACE_WORKERS}")
        logger.info(f" Liveness Workers: {LIVENESS_WORKERS}")
        logger.info(f" Target: 500+ concurrent students")
        logger.info("="*60)
        
        # YOLO status
        if spoof_detector.enabled:
            logger.info(" YOLO Spoof Detection: ENABLED")
            logger.info(f"   Model: {spoof_detector.model_path}")
            logger.info(f"   Threshold: {spoof_detector.confidence_threshold}")
        else:
            logger.warning(" YOLO Spoof Detection: DISABLED")

        logger.info("Loading face cache from database...")
        face_cache.load_from_db()
        
        gc.collect()
        logger.info("="*60)
        logger.info(" System initialized successfully!")
        logger.info(f" Loaded {len(face_cache.memory_cache)} face encodings")
        logger.info(" Ready to handle 500+ concurrent requests!")
        logger.info("="*60)
        
    except Exception as e:
        logger.error(f" Initialization failed: {e}")

def background_maintenance():
    """Background cache refresh"""
    while True:
        try:
            time.sleep(1800)  # 30 minutes
            
            if not face_cache.is_loading:
                logger.info(" Scheduled cache refresh...")
                face_cache.load_from_db()
            
            if psutil.virtual_memory().percent > 80:
                logger.info(" Running garbage collection...")
                gc.collect()
                
        except Exception as e:
            logger.error(f"Maintenance error: {e}")

# ============================================================================
# MAIN ENTRY POINT
# ============================================================================
if __name__ == '__main__':
    import sys
    
    # Get port from command line argument (for multi-instance support)
    PORT = 5001  # Default port
    if len(sys.argv) > 1:
        try:
            PORT = int(sys.argv[1])
            print(f"✅ Using port from command line: {PORT}")
        except ValueError:
            print(f"⚠️  Invalid port argument, using default: {PORT}")
    
    # Set high priority (Windows)
    try:
        p = psutil.Process()
        if sys.platform == 'win32':
            p.nice(psutil.HIGH_PRIORITY_CLASS)
            logger.info(f"✅ Process priority set to HIGH")
    except Exception as e:
        logger.warning(f"Could not set process priority: {e}")
    
    # Initialize system
    logger.info(f"\n{'='*60}")
    logger.info(f"  INITIALIZING INSTANCE ON PORT {PORT}")
    logger.info(f"{'='*60}")
    
    init_thread = threading.Thread(target=initialize, daemon=True)
    init_thread.start()
    init_thread.join()  # Wait for initialization
    
    # Start maintenance
    maint_thread = threading.Thread(target=background_maintenance, daemon=True)
    maint_thread.start()
    
    # Start Flask server
    logger.info(f"🚀 Starting Flask server on 0.0.0.0:{PORT}...")
    logger.info(f"{'='*60}\n")
    
    app.run(
        debug=False,
        host='0.0.0.0',
        port=PORT,
        threaded=True,
        use_reloader=False,
        processes=1
    )