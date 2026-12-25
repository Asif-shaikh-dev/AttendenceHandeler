"""
lb_fixes.py  -  drop-in fixes for running app.py behind an nginx load balancer.
 
Fixes:
  1. Rate limiter used request.remote_addr (always 127.0.0.1 behind nginx/ngrok),
     so ALL students shared one bucket. Now keyed by studentId, else real client IP
     (X-Forwarded-For). Buckets are also separate per endpoint.
  2. Each instance had its own in-memory face cache, so a face registered on
     instance 1 was invisible to instances 2 and 3 for up to 30 minutes.
     A background thread now pulls new/changed registrations from MongoDB
     every CACHE_SYNC_SECONDS (default 10).
  3. Every response gets X-Instance-Port / X-Instance-PID headers so you can
     SEE which instance served a request (used by load_test.py).
 
Env vars:
  RATE_LIMIT_ENABLED=0     disable rate limiting (use for load tests only)
  CACHE_SYNC_SECONDS=10    how often instances sync new registrations
"""
import os
import time
import threading
import logging
from collections import defaultdict
from datetime import datetime, timedelta
from functools import wraps
 
import numpy as np
from flask import g, request, jsonify
 
logger = logging.getLogger(__name__)
 
RATE_LIMIT_ENABLED = os.environ.get("RATE_LIMIT_ENABLED", "1") != "0"
SYNC_INTERVAL = int(os.environ.get("CACHE_SYNC_SECONDS", "10"))
 
 
# ----------------------------------------------------------------------------
# 1. RATE LIMITER
# ----------------------------------------------------------------------------
def get_client_ip():
    """Real client IP. nginx/ngrok put it first in X-Forwarded-For."""
    xff = request.headers.get("X-Forwarded-For")
    if xff:
        return xff.split(",")[0].strip()
    return request.headers.get("X-Real-IP") or request.remote_addr
 
 
def get_rate_key():
    """Prefer studentId (students on one college WiFi share a public IP)."""
    sid = None
    if request.view_args:
        sid = request.view_args.get("student_id")
    if not sid:
        body = request.get_json(silent=True)
        if isinstance(body, dict):
            sid = body.get("studentId")
    return f"student:{sid}" if sid else f"ip:{get_client_ip()}"
 
 
class RateLimiter:
    def __init__(self):
        self.requests = defaultdict(list)
        self.lock = threading.Lock()
        self._calls = 0
 
    def check(self, key, max_requests, window):
        now = time.time()
        with self.lock:
            self._calls += 1
            if self._calls % 2000 == 0:  # purge idle keys (avoid memory growth)
                dead = [k for k, v in self.requests.items()
                        if not v or now - v[-1] > 600]
                for k in dead:
                    del self.requests[k]
            reqs = self.requests[key]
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
            if RATE_LIMIT_ENABLED:
                key = f"{request.endpoint}|{get_rate_key()}"
                if not rate_limiter.check(key, max_req, window):
                    return jsonify({"success": False,
                                    "message": "Rate limit exceeded"}), 429
            return f(*args, **kwargs)
        return wrapper
    return decorator
 
 
# ----------------------------------------------------------------------------
# 2. CACHE SYNC ACROSS INSTANCES
# ----------------------------------------------------------------------------
def _sync_once(face_cache, collection, since):
    """Apply registrations created/updated after `since`. Returns count."""
    docs = list(collection.find(
        {"registeredAt": {"$gt": since}},
        {"studentId": 1, "faceEncoding": 1, "isActive": 1},
    ))
    if not docs:
        return 0
 
    with face_cache.lock:
        for d in docs:
            sid = d.get("studentId")
            if not sid:
                continue
            if d.get("isActive", True) is False:
                face_cache.memory_cache.pop(sid, None)
                continue
            try:
                enc = np.array(d["faceEncoding"], dtype=np.float32)
                if enc.shape[0] != 128:
                    continue
                face_cache.memory_cache[sid] = enc
            except Exception as e:
                logger.warning(f"Sync: bad encoding for {sid}: {e}")
        face_cache._rebuild_matrix()  # once per batch, not per face
    return len(docs)
 
 
def _sync_loop(face_cache, collection):
    try:
        collection.create_index("registeredAt")
    except Exception as e:
        logger.warning(f"Could not create registeredAt index: {e}")
 
    watermark = None
    while True:
        time.sleep(SYNC_INTERVAL)
        try:
            if face_cache.last_updated is None:
                face_cache.load_from_db()  # the first load failed, try again
                continue
            if watermark is None:
                watermark = datetime.utcnow() - timedelta(seconds=60)
            started = datetime.utcnow()
            n = _sync_once(face_cache, collection,
                           watermark - timedelta(seconds=5))  # small overlap
            watermark = started
            if n:
                logger.info(f"Cache sync: applied {n} change(s) from MongoDB")
        except Exception as e:
            logger.error(f"Cache sync error: {e}")
 
 
# ----------------------------------------------------------------------------
# 3. INSTANCE HEADERS + START SYNC
# ----------------------------------------------------------------------------
def install_lb_support(app, face_cache, face_encodings_collection):
    @app.before_request
    def start_timer():
        g.started = time.time()

    @app.after_request
    def log_request(resp):
        # One line per request, so each server's work can be watched live. Health checks are left out.
        if request.endpoint != "health_check":
            seconds = time.time() - g.get("started", time.time())
            logger.info("%s -> %s in %.2fs", request.endpoint, resp.status_code, seconds)
        return resp

    @app.after_request
    def add_instance_headers(resp):
        port = request.environ.get("SERVER_PORT") or os.environ.get("INSTANCE_PORT", "?")
        resp.headers["X-Instance-Port"] = str(port)
        resp.headers["X-Instance-PID"] = str(os.getpid())
        return resp
 
    threading.Thread(target=_sync_loop,
                     args=(face_cache, face_encodings_collection),
                     daemon=True, name="CacheSync").start()
    logger.info(f"LB support installed (cache sync every {SYNC_INTERVAL}s, "
                f"rate limit {'ON' if RATE_LIMIT_ENABLED else 'OFF'})")
 