"""
Real Face Recognition Load Test
Tests actual /api/face/verify-attendance endpoint with real image
"""
import requests
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
import statistics
import base64
import os
from dotenv import load_dotenv

load_dotenv()

# ============================================================================
# CONFIGURATION
# ============================================================================
IMAGE_PATH = "2.jpg"  # Your test image
STUDENT_ID = "69380eacf4c8590c6a90dd4f"  # Replace with actual MongoDB student ID
API_URL = "http://localhost/api/face/verify-attendance"

def load_image_as_base64(image_path):
    """Load image and convert to base64"""
    try:
        with open(image_path, 'rb') as f:
            image_data = f.read()
        base64_data = base64.b64encode(image_data).decode('utf-8')
        return f"data:image/jpeg;base64,{base64_data}"
    except Exception as e:
        print(f"❌ Error loading image: {e}")
        return None

def single_verification_request(image_base64, student_id):
    """Simulate one real face verification"""
    start = time.time()
    try:
        payload = {
            "imageData": image_base64,
            "studentId": student_id
        }
        
        response = requests.post(
            API_URL,
            json=payload,
            headers={'X-Internal-Key': os.environ.get('INTERNAL_KEY', '')},
            timeout=30
        )
        
        elapsed = time.time() - start
        
        # Parse response
        result = response.json()
        success = result.get('success', False)
        
        return {
            'success': success,
            'time': elapsed,
            'status_code': response.status_code,
            'message': result.get('message', 'No message'),
            'confidence': result.get('confidence'),
            'liveness': result.get('spoof_check', {}).get('is_real'),
            'processing_time': result.get('processing_time')
        }
    except Exception as e:
        elapsed = time.time() - start
        return {
            'success': False,
            'time': elapsed,
            'status_code': 0,
            'message': str(e),
            'error': str(e)
        }

def run_test(num_users, concurrent_workers, image_base64, student_id):
    """Run load test with real face recognition"""
    print(f"\n{'='*70}")
    print(f"  🧪 REAL FACE RECOGNITION TEST: {num_users} concurrent users")
    print(f"{'='*70}")
    print(f"  Image: {IMAGE_PATH}")
    print(f"  Student ID: {student_id}")
    print(f"  Endpoint: {API_URL}")
    print(f"{'='*70}\n")
    
    results = []
    start_time = time.time()
    
    # Run concurrent requests
    with ThreadPoolExecutor(max_workers=concurrent_workers) as executor:
        futures = [
            executor.submit(single_verification_request, image_base64, student_id) 
            for _ in range(num_users)
        ]
        
        completed = 0
        for future in as_completed(futures):
            result = future.result()
            results.append(result)
            completed += 1
            
            # Progress indicator
            status = "✅" if result['success'] else "❌"
            print(f"{status} Request {completed}/{num_users}: "
                  f"{result['time']:.2f}s - {result['message'][:50]}", 
                  end="\r" if completed < num_users else "\n")
    
    total_time = time.time() - start_time
    
    # Analyze results
    successes = [r for r in results if r['success']]
    failures = [r for r in results if not r['success']]
    
    # Calculate statistics
    if successes:
        times = [r['time'] for r in successes]
        avg_time = statistics.mean(times)
        median_time = statistics.median(times)
        min_time = min(times)
        max_time = max(times)
        
        # Confidence scores
        confidences = [r['confidence'] for r in successes if r['confidence']]
        avg_confidence = statistics.mean(confidences) if confidences else 0
        
        # Liveness
        liveness_pass = sum(1 for r in successes if r.get('liveness'))
    else:
        avg_time = median_time = min_time = max_time = 0
        avg_confidence = 0
        liveness_pass = 0
    
    # Print results
    print(f"\n{'='*70}")
    print("📊 RESULTS")
    print("="*70)
    print(f"Total Requests:    {num_users}")
    print(f"✅ Successful:     {len(successes)} ({len(successes)/num_users*100:.1f}%)")
    print(f"❌ Failed:         {len(failures)} ({len(failures)/num_users*100:.1f}%)")
    
    if successes:
        print(f"\n⏱️  Response Times:")
        print(f"  Average:         {avg_time:.2f}s")
        print(f"  Median:          {median_time:.2f}s")
        print(f"  Fastest:         {min_time:.2f}s")
        print(f"  Slowest:         {max_time:.2f}s")
        
        print(f"\n🎯 Face Recognition:")
        print(f"  Avg Confidence:  {avg_confidence*100:.1f}%")
        print(f"  Liveness Passed: {liveness_pass}/{len(successes)}")
    
    print(f"\n📈 Performance:")
    print(f"  Total Duration:  {total_time:.2f}s")
    print(f"  Throughput:      {num_users/total_time:.1f} requests/second")
    
    # Failure analysis
    if failures:
        print(f"\n❌ Failure Breakdown:")
        failure_reasons = {}
        for f in failures:
            reason = f.get('message', 'Unknown')[:50]
            failure_reasons[reason] = failure_reasons.get(reason, 0) + 1
        
        for reason, count in failure_reasons.items():
            print(f"  {count}x: {reason}")
    
    print("="*70)
    
    return {
        'success_rate': len(successes)/num_users*100,
        'avg_time': avg_time,
        'median_time': median_time,
        'throughput': num_users/total_time,
        'avg_confidence': avg_confidence,
        'liveness_pass_rate': liveness_pass/len(successes)*100 if successes else 0
    }

def test_single_request_first(image_base64, student_id):
    """Test a single request first to ensure setup is correct"""
    print("\n" + "="*70)
    print("  🔍 TESTING SINGLE REQUEST FIRST")
    print("="*70)
    print("\nMaking sure your setup works before load testing...\n")
    
    result = single_verification_request(image_base64, student_id)
    
    print(f"Status:      {'✅ SUCCESS' if result['success'] else '❌ FAILED'}")
    print(f"Time:        {result['time']:.2f}s")
    print(f"Message:     {result['message']}")
    print(f"Status Code: {result['status_code']}")
    
    if result['success']:
        print(f"Confidence:  {result.get('confidence', 0)*100:.1f}%")
        print(f"Liveness:    {'✅ Real' if result.get('liveness') else '❌ Fake'}")
        print(f"\n✅ Single request successful! Ready for load testing.\n")
        return True
    else:
        print(f"\n❌ Single request failed! Fix this before load testing.")
        print(f"Error: {result.get('error', 'Unknown error')}\n")
        return False

def main():
    print("\n" + "="*70)
    print("  🚀 REAL FACE RECOGNITION LOAD TEST")
    print("="*70)
    print("\nThis tests actual face verification with your image!")
    print(f"Image: {IMAGE_PATH}")
    print(f"Student ID: {STUDENT_ID}\n")
    
    # Check configuration
    if STUDENT_ID == "YOUR_STUDENT_ID_HERE":
        print("❌ ERROR: Please set STUDENT_ID in the script!")
        print("   Open the script and replace 'YOUR_STUDENT_ID_HERE' with actual ID")
        return
    
    # Load image
    print("📸 Loading image...")
    image_base64 = load_image_as_base64(IMAGE_PATH)
    if not image_base64:
        print("❌ Failed to load image!")
        return
    
    print(f"✅ Image loaded ({len(image_base64)} bytes)")
    
    # Test single request first
    if not test_single_request_first(image_base64, STUDENT_ID):
        print("\n⚠️  Fix the error above before proceeding with load test.")
        return
    
    input("Press Enter to start load testing...")
    
    # Test 1: Light load
    print("\n\n🔵 TEST 1: Light Load (10 users)")
    print("This simulates 10 students verifying attendance at once")
    test1 = run_test(10, 10, image_base64, STUDENT_ID)
    
    input("\n\nPress Enter for Test 2...")
    
    # Test 2: Medium load
    print("\n\n🟡 TEST 2: Medium Load (50 users)")
    print("This simulates 50 students verifying attendance at once")
    test2 = run_test(50, 25, image_base64, STUDENT_ID)
    
    input("\n\nPress Enter for Test 3...")
    
    # Test 3: Heavy load
    print("\n\n🔴 TEST 3: Heavy Load (100 users)")
    print("This simulates 100 students verifying attendance at once")
    test3 = run_test(100, 50, image_base64, STUDENT_ID)
    
    # Final summary
    print("\n\n" + "="*70)
    print("  📊 COMPREHENSIVE SUMMARY")
    print("="*70)
    
    tests = [
        ('10 users (Light)', test1),
        ('50 users (Medium)', test2),
        ('100 users (Heavy)', test3)
    ]
    
    for name, result in tests:
        print(f"\n{name}:")
        print(f"  Success Rate:    {result['success_rate']:.1f}%")
        print(f"  Avg Response:    {result['avg_time']:.2f}s")
        print(f"  Median Response: {result['median_time']:.2f}s")
        print(f"  Throughput:      {result['throughput']:.1f} req/s")
        print(f"  Avg Confidence:  {result['avg_confidence']*100:.1f}%")
        print(f"  Liveness Pass:   {result['liveness_pass_rate']:.1f}%")
    
    print("\n" + "="*70)
    print("\n💡 NEXT STEP: Test with 1 server")
    print("   1. Stop 2 Flask instances (keep only port 5001)")
    print("   2. Update nginx.conf to only use 127.0.0.1:5001")
    print("   3. Run this test again to see the difference!")
    print("\n" + "="*70 + "\n")

if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print("\n\nTest interrupted!")