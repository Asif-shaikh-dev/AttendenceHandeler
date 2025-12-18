"""
Single Instance Wrapper - Accepts port as command line argument
Usage: python app_instance.py <port>
"""
import sys
import os

if len(sys.argv) < 2:
    print("Usage: python app_instance.py <port>")
    sys.exit(1)

PORT = int(sys.argv[1])

# Set environment variable for this instance
os.environ['FLASK_RUN_PORT'] = str(PORT)

print(f"\n{'='*60}")
print(f"  Starting Face Recognition API on Port {PORT}")
print(f"{'='*60}\n")

# Import and run the main app
# Your existing app.py code goes here, but modify the last section:

# At the end of app.py, replace the if __name__ == '__main__': section with:

if __name__ == '__main__':
    import psutil
    import threading
    
    # Set high priority
    try:
        p = psutil.Process()
        p.nice(psutil.HIGH_PRIORITY_CLASS)
        print(f"✅ Process priority set to HIGH")
    except:
        pass
    
    # Initialize system
    init_thread = threading.Thread(target=initialize, daemon=True)
    init_thread.start()
    init_thread.join()
    
    # Start maintenance
    maint_thread = threading.Thread(target=background_maintenance, daemon=True)
    maint_thread.start()
    
    # Start Flask server
    print(f"🚀 Starting Flask server on 0.0.0.0:{PORT}...")
    app.run(
        debug=False,
        host='0.0.0.0',
        port=PORT,
        threaded=True,
        use_reloader=False,
        processes=1
    )