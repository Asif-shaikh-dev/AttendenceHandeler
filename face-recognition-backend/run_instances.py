"""
Multi-Instance Flask Server Manager
Runs 3 instances of the face recognition API on different ports
"""
import subprocess
import sys
import time
import os
import signal
from dotenv import load_dotenv

load_dotenv()

# Port configuration
PORTS = [
    int(os.getenv('PORT_INSTANCE_1', 5001)),
    int(os.getenv('PORT_INSTANCE_2', 5002)),
    int(os.getenv('PORT_INSTANCE_3', 5003))
]

processes = []

def start_instance(port):
    """Start a Flask instance on specified port"""
    print(f"🚀 Starting instance on port {port}...")
    
    env = os.environ.copy()
    env['FLASK_RUN_PORT'] = str(port)
    
    # Modify app.py to read port from environment
    cmd = [sys.executable, 'app_instance.py', str(port)]
    
    process = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env=env,
        text=True,
        bufsize=1
    )
    
    return process

def stop_all_instances():
    """Stop all running instances"""
    print("\n🛑 Stopping all instances...")
    for i, proc in enumerate(processes):
        if proc and proc.poll() is None:
            print(f"   Stopping instance on port {PORTS[i]}...")
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
    print("✅ All instances stopped")

def signal_handler(sig, frame):
    """Handle Ctrl+C gracefully"""
    print("\n⚠️  Received interrupt signal")
    stop_all_instances()
    sys.exit(0)

def main():
    """Main entry point"""
    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)
    
    print("=" * 60)
    print("  MULTI-INSTANCE FACE RECOGNITION SERVER")
    print("=" * 60)
    print(f"  Instances: {len(PORTS)}")
    print(f"  Ports: {', '.join(map(str, PORTS))}")
    print("=" * 60)
    
    # Start all instances
    for port in PORTS:
        proc = start_instance(port)
        processes.append(proc)
        time.sleep(2)  # Stagger startup
    
    print(f"\n✅ All {len(PORTS)} instances started!")
    print("   NGINX should load balance across these ports")
    print("   Press Ctrl+C to stop all instances\n")
    
    # Monitor instances
    try:
        while True:
            for i, proc in enumerate(processes):
                if proc.poll() is not None:
                    print(f"⚠️  Instance on port {PORTS[i]} crashed! Restarting...")
                    processes[i] = start_instance(PORTS[i])
            time.sleep(5)
    except KeyboardInterrupt:
        stop_all_instances()

if __name__ == '__main__':
    main()