"""
Quick Diagnostic Script - Find Performance Bottleneck
"""
import requests
import time
import base64
import os
from dotenv import load_dotenv
from concurrent.futures import ThreadPoolExecutor

load_dotenv()
HEADERS = {"X-Internal-Key": os.environ.get("INTERNAL_KEY", "")}
IMAGE_PATH = "2.jpg"
STUDENT_ID = "69380eacf4c8590c6a90dd4f"

def load_image():
    with open(IMAGE_PATH, 'rb') as f:
        data = base64.b64encode(f.read()).decode('utf-8')
    return f"data:image/jpeg;base64,{data}"

def test_server(url, name, image_b64):
    """Test individual server performance"""
    print(f"\n{'='*60}")
    print(f"Testing {name}: {url}")
    print('='*60)
    
    payload = {"imageData": image_b64, "studentId": STUDENT_ID}
    
    # Test 1: Single request
    start = time.time()
    try:
        resp = requests.post(url, json=payload, headers=HEADERS, timeout=30)
        single_time = time.time() - start
        print(f"✅ Single request: {single_time:.2f}s - {resp.status_code}")
    except Exception as e:
        print(f"❌ Single request failed: {e}")
        return False
    
    # Test 2: 10 concurrent requests
    def make_request():
        start = time.time()
        try:
            resp = requests.post(url, json=payload, headers=HEADERS, timeout=30)
            return time.time() - start, resp.status_code
        except Exception as e:
            return None, str(e)
    
    print(f"\nTesting 10 concurrent requests...")
    start = time.time()
    
    with ThreadPoolExecutor(max_workers=10) as executor:
        results = list(executor.map(lambda _: make_request(), range(10)))
    
    total_time = time.time() - start
    successes = [r for r in results if r[0] is not None]
    
    if successes:
        times = [r[0] for r in successes]
        avg = sum(times) / len(times)
        print(f"✅ 10 requests completed in {total_time:.2f}s")
        print(f"   Average: {avg:.2f}s | Min: {min(times):.2f}s | Max: {max(times):.2f}s")
        print(f"   Throughput: {10/total_time:.1f} req/s")
    else:
        print(f"❌ All requests failed")
    
    return True

def check_nginx_distribution(image_b64):
    """Check if NGINX is distributing load"""
    print(f"\n{'='*60}")
    print("Testing NGINX Load Distribution")
    print('='*60)
    
    nginx_url = "http://localhost/api/face/verify-attendance"
    
    print("Sending 30 requests through NGINX...")
    
    def make_request(i):
        start = time.time()
        try:
            resp = requests.post(
                nginx_url,
                json={"imageData": image_b64, "studentId": STUDENT_ID},
                headers=HEADERS,
                timeout=30
            )
            elapsed = time.time() - start
            # Try to get server info from headers
            server = resp.headers.get('X-Upstream-Server', 'unknown')
            return elapsed, resp.status_code, server
        except Exception as e:
            return None, str(e), None
    
    with ThreadPoolExecutor(max_workers=15) as executor:
        results = list(executor.map(make_request, range(30)))
    
    successes = [r for r in results if r[0] is not None]
    
    if successes:
        times = [r[0] for r in successes]
        print(f"\n✅ {len(successes)}/30 successful")
        print(f"   Avg: {sum(times)/len(times):.2f}s | Min: {min(times):.2f}s | Max: {max(times):.2f}s")
        
        # Check time variance (indicator of load balancing)
        import statistics
        if len(times) > 1:
            std_dev = statistics.stdev(times)
            print(f"   Std Dev: {std_dev:.2f}s")
            
            if std_dev > sum(times)/len(times) * 0.5:
                print("   ⚠️  High variance - possible queueing on single server")
            else:
                print("   ✅ Low variance - good distribution")

def main():
    print("\n" + "="*60)
    print("  🔍 PERFORMANCE DIAGNOSTIC TOOL")
    print("="*60)
    
    image_b64 = load_image()
    print(f"✅ Image loaded ({len(image_b64)} bytes)")
    
    # Test each backend server individually
    servers = [
        ("Server 1", "http://localhost:5001/api/face/verify-attendance"),
        ("Server 2", "http://localhost:5002/api/face/verify-attendance"),
        ("Server 3", "http://localhost:5003/api/face/verify-attendance"),
    ]
    
    print("\n" + "="*60)
    print("STEP 1: Testing Individual Servers")
    print("="*60)
    
    healthy_servers = []
    for name, url in servers:
        if test_server(url, name, image_b64):
            healthy_servers.append(name)
        time.sleep(1)
    
    print(f"\n{'='*60}")
    print(f"Healthy servers: {len(healthy_servers)}/3")
    print("="*60)
    
    if len(healthy_servers) < 3:
        print("\n⚠️  NOT ALL SERVERS ARE RUNNING!")
        print("   Make sure all 3 Flask instances are started")
    
    # Test NGINX
    print("\n" + "="*60)
    print("STEP 2: Testing NGINX Load Balancer")
    print("="*60)
    
    check_nginx_distribution(image_b64)
    
    # Final recommendations
    print("\n" + "="*60)
    print("📋 DIAGNOSIS SUMMARY")
    print("="*60)
    
    print("\n🔍 Check these issues:")
    print("  1. Are ALL 3 Flask servers running? Check Task Manager")
    print("  2. Is NGINX configured correctly? Check nginx.conf")
    print("  3. Is YOLO model loaded on all servers? Check Flask logs")
    print("  4. Is MongoDB connection pooling working?")
    print("  5. Are face encodings cached? Check /api/system/status")
    
    print("\n💡 Quick Fixes:")
    print("  1. Restart all Flask servers: .\\start_servers.bat")
    print("  2. Check NGINX logs: logs/error.log")
    print("  3. Test system status: curl http://localhost:5001/api/system/status")
    
    print("\n" + "="*60 + "\n")

if __name__ == '__main__':
    main()