"""
run_server_waitress.py  -  start ONE Flask instance under Waitress.
Usage:  python run_server_waitress.py 5001

Unlike a bare waitress.serve(app), this also runs initialize() (loads the face
cache from MongoDB) and the background maintenance thread, which app.py only
does under `if __name__ == '__main__'`.
"""
import os
import sys
import threading

port = int(sys.argv[1]) if len(sys.argv) > 1 else 5001
threads = int(os.environ.get("WAITRESS_THREADS", "12"))
os.environ["INSTANCE_PORT"] = str(port)

import app as face_app          # noqa: E402  (your app.py)
from waitress import serve      # noqa: E402

if __name__ == "__main__":
    face_app.initialize()       # load face cache before accepting traffic
    threading.Thread(target=face_app.background_maintenance,
                     daemon=True, name="Maintenance").start()

    # Local only: nginx and the Node backend reach it on this computer.
    host = os.environ.get("HOST", "127.0.0.1")
    face_app.logger.info(f"Waitress serving on {host}:{port} ({threads} threads)")
    serve(
        face_app.app,
        host=host,
        port=port,
        threads=threads,
        connection_limit=500,
        channel_timeout=120,
        max_request_body_size=16 * 1024 * 1024,
    )