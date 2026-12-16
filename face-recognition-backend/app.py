"""Private face service. Only the Node backend may call it (see INTERNAL_KEY)."""
import base64
import hmac
import io
import logging
import os
import sys
import threading
import time
from datetime import datetime

import face_recognition
import numpy as np
import psutil
from bson import ObjectId
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from PIL import Image, ImageOps
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError
from werkzeug.exceptions import HTTPException

from lb_fixes import install_lb_support, rate_limit

# Windows consoles cannot print some characters without this
if sys.platform == "win32":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8")

load_dotenv()
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger(__name__)

INTERNAL_KEY = os.environ.get("INTERNAL_KEY", "")
if len(INTERNAL_KEY) < 32:
    sys.exit("INTERNAL_KEY (32+ characters, same value as backend/.env) is missing. See .env.example")

MATCH_THRESHOLD = 0.45          # lower is stricter
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
MAX_IMAGE_SIDE = 800


# ---------------------------------------------------------------- liveness
def load_spoof_detector():
    """SPOOF_MODEL picks the model: minifasnet (default) or yolo."""
    name = os.environ.get("SPOOF_MODEL", "minifasnet").strip().lower()
    if name == "minifasnet":
        from silent_spoof import SilentSpoofDetector
        return SilentSpoofDetector(threshold=0.80)
    if name == "yolo":
        from AI import YOLOSpoofDetector
        return YOLOSpoofDetector(
            model_path=os.environ.get("YOLO_MODEL_PATH", "models/best12kTrain.pt"),
            confidence_threshold=float(os.environ.get("YOLO_CONFIDENCE_THRESHOLD", "0.7")),
        )
    sys.exit(f"SPOOF_MODEL must be minifasnet or yolo, not {name!r}")


spoof_detector = load_spoof_detector()
if not spoof_detector.enabled:
    sys.exit("The liveness model did not load. Refusing to start without it.")


# ---------------------------------------------------------------- app and database
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024

client = MongoClient(
    os.environ.get("MONGO_URI"),
    maxPoolSize=50,
    waitQueueTimeoutMS=3000,
    socketTimeoutMS=20000,
    connectTimeoutMS=20000,
    serverSelectionTimeoutMS=20000,
)
db = client["test"]
students_collection = db["attendstudents"]
face_encodings_collection = db["faceencodings"]


class ApiError(Exception):
    """A problem the student can fix. The message is shown in the app."""

    def __init__(self, message, status=400, **extra):
        super().__init__(message)
        self.status = status
        self.body = {"success": False, "message": message, **extra}


@app.errorhandler(ApiError)
def handle_api_error(error):
    return jsonify(error.body), error.status


@app.errorhandler(HTTPException)
def handle_http_error(error):
    return jsonify({"success": False, "message": error.name}), error.code


@app.errorhandler(Exception)
def handle_unexpected_error(error):
    logger.exception("Unexpected error in %s", request.endpoint)
    return jsonify({"success": False, "message": "Server error"}), 500


@app.before_request
def require_internal_key():
    if request.endpoint == "health_check":
        return None
    given = request.headers.get("X-Internal-Key", "").encode()
    if not hmac.compare_digest(given, INTERNAL_KEY.encode()):
        return jsonify({"success": False, "message": "Forbidden"}), 403
    return None


class PerformanceMonitor:
    def __init__(self):
        self.lock = threading.Lock()
        self.count = self.errors = self.active = 0
        self.total_time = 0.0

    def start(self):
        with self.lock:
            self.count += 1
            self.active += 1

    def end(self, seconds, success):
        with self.lock:
            self.active -= 1
            self.total_time += seconds
            self.errors += 0 if success else 1

    def stats(self):
        with self.lock:
            return {
                "total_requests": self.count,
                "active_requests": self.active,
                "avg_time_seconds": round(self.total_time / max(self.count, 1), 3),
                "error_rate_percent": round(self.errors / max(self.count, 1) * 100, 2),
            }


perf_monitor = PerformanceMonitor()


# ---------------------------------------------------------------- face cache
class FaceCache:
    """Registered face encodings, kept in memory. lb_fixes.py syncs changes between instances."""

    def __init__(self):
        self.memory_cache = {}
        self.encoding_matrix = None
        self.student_ids = []
        self.last_updated = None
        self.is_loading = False
        self.lock = threading.RLock()

    def load_from_db(self):
        with self.lock:
            if self.is_loading:
                return
            self.is_loading = True
        try:
            faces = {}
            for face in face_encodings_collection.find(
                {"isActive": True}, {"studentId": 1, "faceEncoding": 1}
            ):
                encoding = np.array(face.get("faceEncoding", []), dtype=np.float32)
                if encoding.shape == (128,):
                    faces[face["studentId"]] = encoding
            with self.lock:
                self.memory_cache = faces
                self._rebuild_matrix()
                self.last_updated = datetime.utcnow()
            logger.info("Loaded %d face encodings", len(faces))
        except Exception:
            logger.exception("Could not load faces from the database")
        finally:
            self.is_loading = False

    def _rebuild_matrix(self):
        self.student_ids = list(self.memory_cache)
        self.encoding_matrix = np.stack(list(self.memory_cache.values())) if self.memory_cache else None

    def is_registered_to_other(self, encoding, student_id):
        """True if this face already belongs to a different student."""
        with self.lock:
            if self.encoding_matrix is None:
                return False
            distances = np.linalg.norm(self.encoding_matrix - encoding, axis=1)
            return any(
                distance <= MATCH_THRESHOLD and owner != student_id
                for owner, distance in zip(self.student_ids, distances)
            )

    def get_encoding(self, student_id):
        with self.lock:
            if student_id in self.memory_cache:
                return self.memory_cache[student_id]
        face = face_encodings_collection.find_one(
            {"studentId": student_id, "isActive": True}, {"faceEncoding": 1}
        )
        encoding = np.array((face or {}).get("faceEncoding", []), dtype=np.float32)
        if encoding.shape != (128,):
            return None
        self.add_encoding(student_id, encoding)
        return encoding

    def add_encoding(self, student_id, encoding):
        with self.lock:
            self.memory_cache[student_id] = encoding
            self._rebuild_matrix()

    def remove(self, student_id):
        with self.lock:
            self.memory_cache.pop(student_id, None)
            self._rebuild_matrix()


face_cache = FaceCache()
install_lb_support(app, face_cache, face_encodings_collection)


# ---------------------------------------------------------------- image steps
def read_body():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("Invalid request")
    return body


def valid_student_id(value):
    if not isinstance(value, str) or not ObjectId.is_valid(value):
        raise ApiError("Invalid student ID")
    return value


def decode_image(value):
    """Base64 photo -> upright RGB array, at most 800 px on the long side."""
    if not isinstance(value, str) or not value:
        raise ApiError("Image required")
    try:
        data = base64.b64decode(value.split(",", 1)[-1])
        if len(data) > MAX_IMAGE_BYTES:
            raise ApiError("Image too large")
        image = Image.open(io.BytesIO(data))
        # Checked before decoding, so a tiny file cannot expand into gigabytes.
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise ApiError("Image too large")
        image = ImageOps.exif_transpose(image).convert("RGB")
    except ApiError:
        raise
    except Exception:
        raise ApiError("Invalid image")
    image.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), Image.Resampling.LANCZOS)
    return np.array(image, dtype=np.uint8)


def find_single_face(image):
    """Returns (top, right, bottom, left) of the only face."""
    faces = face_recognition.face_locations(image, number_of_times_to_upsample=0, model="hog")
    if not faces:
        raise ApiError("No face detected", suggestions=[
            "Ensure proper lighting", "Face camera directly", "Remove mask or hat"])
    if len(faces) > 1:
        raise ApiError("Multiple faces detected", suggestions=["Ensure only one person is in frame"])
    return faces[0]


def require_live(image, face_box):
    """Checks the same face that is used for recognition, not another one in the picture."""
    is_real, confidence, label = spoof_detector.check_liveness(image, face_box)
    logger.info("Liveness: real=%s confidence=%.3f label=%s", is_real, confidence, label)
    if label == "error":
        raise RuntimeError("Liveness model failed")
    if not is_real:
        raise ApiError(
            "Liveness check failed - Photo/screen detected",
            spoof_check={"is_real": False, "confidence": round(float(confidence), 3), "class": label},
            suggestions=["Use the live camera", "Improve the lighting", "Look straight at the camera"],
        )
    return round(float(confidence), 3)


def encode_face(image, face_box):
    return face_recognition.face_encodings(image, [face_box], num_jitters=1, model="small")[0].astype(np.float32)


# ---------------------------------------------------------------- routes
@app.route("/api/face/verify-attendance", methods=["POST"])
@rate_limit(max_req=30, window=60)
def verify_attendance():
    start = time.time()
    success = False
    perf_monitor.start()
    try:
        body = read_body()
        student_id = valid_student_id(body.get("studentId"))
        registered = face_cache.get_encoding(student_id)
        if registered is None:
            raise ApiError("Face not registered")

        image = decode_image(body.get("imageData"))
        face_box = find_single_face(image)
        confidence = require_live(image, face_box)

        distance = float(np.linalg.norm(registered - encode_face(image, face_box)))
        success = distance <= MATCH_THRESHOLD
        logger.info("Verify %s: distance=%.3f success=%s", student_id, distance, success)
        if not success:
            raise ApiError("Face does not match the registered student",
                           spoof_check={"is_real": True, "confidence": confidence})
        return jsonify({
            "success": True,
            "message": "Face verified",
            "confidence": round(1 - distance, 3),
            "spoof_check": {"is_real": True, "confidence": confidence},
            "processing_time": round(time.time() - start, 3),
        })
    finally:
        perf_monitor.end(time.time() - start, success)


@app.route("/api/face/register", methods=["POST"])
@rate_limit(max_req=20, window=300)
def register_face():
    body = read_body()
    student_id = valid_student_id(body.get("studentId"))
    student = students_collection.find_one(
        {"_id": ObjectId(student_id)}, {"name": 1, "rollNo": 1, "division": 1, "year": 1})
    if not student:
        raise ApiError("Student not found", 404)

    already = "Face already registered. Ask your teacher to reset it"
    if face_encodings_collection.find_one({"studentId": student_id, "isActive": True}, {"_id": 1}):
        raise ApiError(already, 409)

    image = decode_image(body.get("imageData"))
    face_box = find_single_face(image)
    require_live(image, face_box)
    encoding = encode_face(image, face_box)
    if face_cache.is_registered_to_other(encoding, student_id):
        raise ApiError("This face is already registered to another student", 409)

    try:
        face_encodings_collection.update_one(
            {"studentId": student_id, "isActive": {"$ne": True}},
            {"$set": {
                "name": student.get("name"),
                "rollNo": student.get("rollNo"),
                "division": student.get("division"),
                "year": student.get("year"),
                "faceEncoding": encoding.tolist(),
                "registeredAt": datetime.utcnow(),
                "isActive": True,
            }},
            upsert=True,
        )
    except DuplicateKeyError:
        raise ApiError(already, 409)
    face_cache.add_encoding(student_id, encoding)
    logger.info("Registered face for %s", student_id)
    return jsonify({"success": True, "message": "Face registered successfully"})


@app.route("/api/face/registration/<student_id>", methods=["DELETE"])
def delete_registration(student_id):
    """Teacher reset: removes the stored face so the student can register again."""
    valid_student_id(student_id)
    result = face_encodings_collection.update_many(
        {"studentId": student_id, "isActive": True},
        # registeredAt is what the other instances watch for changes
        {"$set": {"isActive": False, "registeredAt": datetime.utcnow()}, "$unset": {"faceEncoding": ""}},
    )
    face_cache.remove(student_id)
    if not result.matched_count:
        raise ApiError("Face not registered", 404)
    return jsonify({"success": True, "message": "Face registration removed"})


@app.route("/api/face/check-liveness", methods=["POST"])
@rate_limit(max_req=100, window=60)
def check_liveness_only():
    """Used by the load test and check_images.py."""
    image = decode_image(read_body().get("imageData"))
    is_real, confidence, label = spoof_detector.check_liveness(image, find_single_face(image))
    return jsonify({"success": True, "is_real": is_real, "confidence": float(confidence), "class": label})


@app.route("/api/face/validate", methods=["POST"])
@rate_limit(max_req=60, window=60)
def validate_face():
    """Checks photo quality before registration."""
    image = decode_image(read_body().get("imageData"))
    height, width = image.shape[:2]
    if width < 200 or height < 200:
        raise ApiError("Image resolution too low", suggestions=["Use a better camera", "Move closer"])

    face_box = find_single_face(image)
    require_live(image, face_box)

    top, right, bottom, left = face_box
    score, issues, suggestions = 100, [], []

    def issue(points, problem, advice):
        nonlocal score
        score -= points
        issues.append(problem)
        suggestions.append(advice)

    ratio = (right - left) * (bottom - top) / (width * height)
    if ratio < 0.05:
        issue(30, "Face too small", "Move closer to camera")
    elif ratio > 0.8:
        issue(20, "Face too close", "Move slightly away from camera")
    if abs((left + right) / 2 - width / 2) / width > 0.3:
        issue(10, "Face not centered horizontally", "Center your face in the frame")
    if abs((top + bottom) / 2 - height / 2) / height > 0.3:
        issue(10, "Face not centered vertically", "Adjust camera height to eye level")

    # HOG boxes can reach outside the photo, and a negative index would select nothing.
    brightness = float(image[max(top, 0):bottom, max(left, 0):right].mean())
    if brightness < 80:
        issue(15, "Image too dark", "Improve lighting conditions")
    elif brightness > 200:
        issue(10, "Image too bright", "Reduce direct light or glare")

    ready = score >= 70
    return jsonify({
        "success": True,
        "ready": ready,
        "message": "Photo is good" if ready else "Please fix the issues",
        "quality_score": score,
        "issues": issues,
        "suggestions": suggestions,
    })


@app.route("/api/face/check-duplicate", methods=["POST"])
@rate_limit(max_req=60, window=60)
def check_duplicate():
    body = read_body()
    student_id = valid_student_id(body.get("studentId"))
    image = decode_image(body.get("imageData"))
    encoding = encode_face(image, find_single_face(image))
    return jsonify({"success": True, "is_duplicate": face_cache.is_registered_to_other(encoding, student_id)})


@app.route("/api/face/check-registration/<student_id>", methods=["GET"])
@rate_limit(max_req=100, window=60)
def check_registration(student_id):
    valid_student_id(student_id)
    face = face_encodings_collection.find_one(
        {"studentId": student_id, "isActive": True, "faceEncoding": {"$size": 128}}, {"_id": 1})
    return jsonify({"success": True, "has_registration": face is not None})


@app.route("/api/system/status", methods=["GET"])
def system_status():
    memory = psutil.virtual_memory()
    return jsonify({
        "success": True,
        "cached_faces": len(face_cache.memory_cache),
        "performance": perf_monitor.stats(),
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "memory_percent": memory.percent,
        "active_threads": threading.active_count(),
        "spoof_detection": spoof_detector.get_status(),
    })


@app.route("/api/cache/refresh", methods=["POST"])
def refresh_cache():
    threading.Thread(target=face_cache.load_from_db, daemon=True).start()
    return jsonify({"success": True, "message": "Cache refresh started"})


@app.route("/api/health", methods=["GET"])
def health_check():
    try:
        client.admin.command("ping")
    except Exception as error:
        logger.error("Health check failed: %s", error)
        return jsonify({"success": False, "healthy": False}), 503
    return jsonify({"success": True, "healthy": True, "liveness_enabled": spoof_detector.enabled})


# ---------------------------------------------------------------- startup
def initialize():
    logger.info("Liveness model: %s", spoof_detector.get_status())
    face_cache.load_from_db()


def background_maintenance():
    while True:
        time.sleep(1800)
        face_cache.load_from_db()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5001
    initialize()
    threading.Thread(target=background_maintenance, daemon=True).start()
    # For real use, start it with run_server_waitress.py or start_servers.bat.
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=port, threaded=True, use_reloader=False)
