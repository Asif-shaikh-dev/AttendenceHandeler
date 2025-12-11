"""
Simple Load Test - See the difference load balancing makes
Run this with all 3 servers, then with just 1 server to compare
"""
import requests
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
import statistics

def single_request():
    """Simulate one attendance verification"""
    start = time.time()
    try:
        response = requests.get('http://localhost/api/health', timeout=30)
        elapsed = time.time() - start
        return True, elapsed
    except Exception as e:
        elapsed = time.time() - start
        return False, elapsed

def run_test(num_users, concurrent):
    """Run load test"""
    print(f"\n{'='*70}")
    print(f"  TEST: {num_users} concurrent users")
    print(f"{'='*70}")
    
    results = []
    start = time.time()
    
    with ThreadPoolExecutor(max_workers=concurrent) as executor:
        futures = [executor.submit(single_request) for _ in range(num_users)]
        
        completed = 0
        for future in as_completed(futures):
            success, elapsed = future.result()
            results.append((success, elapsed))
            completed += 1
            print(f"Progress: {completed}/{num_users} ({completed/num_users*100:.0f}%)", end="\r")
    
    total_time = time.time() - start
    
    # Calculate stats
    successes = [r[1] for r in results if r[0]]
    failures = len([r for r in results if not r[0]])
    
    print("\n")
    print(f"✅ Successful: {len(successes)}/{num_users} ({len(successes)/num_users*100:.1f}%)")
    print(f"❌ Failed: {failures}/{num_users} ({failures/num_users*100:.1f}%)")
    
    if successes:
        print(f"\n⏱️  Response Times:")
        print(f"   Average: {statistics.mean(successes):.2f}s")
        print(f"   Median:  {statistics.median(successes):.2f}s")
        print(f"   Min:     {min(successes):.2f}s")
        print(f"   Max:     {max(successes):.2f}s")
    
    print(f"\n📊 Total Duration: {total_time:.2f}s")
    print(f"🚀 Throughput: {num_users/total_time:.1f} requests/second")
    
    return {
        'success_rate': len(successes)/num_users*100,
        'avg_time': statistics.mean(successes) if successes else 0,
        'throughput': num_users/total_time
    }

def main():
    print("\n" + "="*70)
    print("  🚀 LOAD BALANCER PERFORMANCE TEST")
    print("="*70)
    print("\nThis will test your setup with different loads.")
    print("Watch how performance changes!\n")
    
    input("Press Enter to start testing...")
    
    # Test 1: Light load
    print("\n\n🔵 TEST 1: Light Load (50 users)")
    test1 = run_test(50, 25)
    
    input("\n\nPress Enter for Test 2...")
    
    # Test 2: Medium load
    print("\n\n🟡 TEST 2: Medium Load (200 users)")
    test2 = run_test(200, 50)
    
    input("\n\nPress Enter for Test 3...")
    
    # Test 3: Heavy load
    print("\n\n🔴 TEST 3: Heavy Load (500 users)")
    test3 = run_test(500, 100)
    
    # Summary
    print("\n\n" + "="*70)
    print("  📊 SUMMARY")
    print("="*70)
    
    tests = [
        ('50 users (Light)', test1),
        ('200 users (Medium)', test2),
        ('500 users (Heavy)', test3)
    ]
    
    for name, result in tests:
        print(f"\n{name}:")
        print(f"  Success Rate: {result['success_rate']:.1f}%")
        print(f"  Avg Response: {result['avg_time']:.2f}s")
        print(f"  Throughput:   {result['throughput']:.1f} req/s")
    
    print("\n" + "="*70)
    print("\n💡 TIP: Now stop 2 Flask instances and run this again")
    print("   You'll see MUCH worse performance with just 1 server!")
    print("\n" + "="*70 + "\n")

if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print("\n\nTest interrupted!")