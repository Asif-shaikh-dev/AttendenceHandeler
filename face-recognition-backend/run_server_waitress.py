# ============================================================================
# OPTION 1: Using Waitress (Windows-friendly, recommended)
# ============================================================================

# Install: pip install waitress

# Create: run_server_waitress.py
"""
Production server using Waitress (Windows compatible)
Run multiple instances for load balancing
"""
import sys
import os
from waitress import serve
from app import app, initialize

def run_server(port):
    """Run single server instance with Waitress"""
    print(f"\n{'='*60}")
    print(f"  Starting Waitress Server on Port {port}")
    print(f"{'='*60}\n")
    
    # Initialize app (cache, YOLO, etc.)
    initialize()
    
    print(f"\n🚀 Server ready on http://0.0.0.0:{port}")
    print(f"   Press Ctrl+C to stop\n")
    
    # Waitress configuration for high concurrency
    serve(
        app,
        host='0.0.0.0',
        port=port,
        threads=32,              # 32 threads per server (handles 32 concurrent requests)
        channel_timeout=120,     # 2 minute timeout
        connection_limit=1000,   # Max connections
        cleanup_interval=30,     # Connection cleanup
        asyncore_use_poll=True   # Better performance on Windows
    )

if __name__ == '__main__':
    PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5001
    
    try:
        import psutil
        p = psutil.Process()
        if sys.platform == 'win32':
            p.nice(psutil.HIGH_PRIORITY_CLASS)
    except Exception as e:
        print(f"Warning: Could not set process priority: {e}")
    
    run_server(PORT)


# ============================================================================
# OPTION 2: Using Gunicorn (Linux/Mac only, NOT Windows)
# ============================================================================

# Install: pip install gunicorn

# Run with command:
# gunicorn -c gunicorn_config.py app:app

# Create: gunicorn_config.py
# """
# Gunicorn configuration for production (Linux/Mac only)
# """

# import multiprocessing

# # Server socket
# bind = "0.0.0.0:5001"
# backlog = 2048

# # Worker processes
# workers = multiprocessing.cpu_count() * 2  # Number of worker processes
# worker_class = 'sync'  # or 'gevent' for async
# threads = 8  # Threads per worker
# worker_connections = 1000
# max_requests = 10000  # Restart workers after N requests (prevents memory leaks)
# max_requests_jitter = 100
# timeout = 120
# graceful_timeout = 30
# keepalive = 5

# # Logging
# accesslog = 'logs/access.log'
# errorlog = 'logs/error.log'
# loglevel = 'info'

# # Process naming
# proc_name = 'face_recognition_api'

# # Server mechanics
# daemon = False
# pidfile = None
# umask = 0
# user = None
# group = None
# tmp_upload_dir = None

# # SSL (if needed)
# # keyfile = 'key.pem'
# # certfile = 'cert.pem'


# # ============================================================================
# # OPTION 3: Using uWSGI (Advanced, both Windows and Linux)
# # ============================================================================

# # Install: pip install uwsgi

# # Create: uwsgi.ini
# """
# [uwsgi]
# module = app:app
# master = true
# processes = 4
# threads = 8
# socket = 0.0.0.0:5001
# protocol = http
# vacuum = true
# die-on-term = true
# max-requests = 10000
# buffer-size = 32768
# """

# # Run: uwsgi --ini uwsgi.ini