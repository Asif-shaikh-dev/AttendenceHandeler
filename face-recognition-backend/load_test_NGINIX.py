#!/usr/bin/env python3
"""
load_test.py - load test + request-distribution viewer for the nginx balancer.

Examples (run from any terminal while nginx + 3 instances are up):

  # light test, just shows how nginx spreads requests
  python load_test.py

  # realistic: heavy liveness check (YOLO) with a real face photo
  python load_test.py --mode liveness --image face.jpg --stages 20,60,150 -c 30
  
  
  python load_test_NGINIX.py --mode liveness --image img2.jpg --stages 20,60,150 -c 30

  only one server:
  python load_test_NGINIX.py --mode liveness --image img1.jpg --stages 20,60,150 -c 30 --url http://localhost:5001

  # realistic full attendance verification
  python load_test.py --mode verify --image face.jpg --student-id <mongoId>

Tip: start the servers with  set RATE_LIMIT_ENABLED=0  so the limiter doesn't
return 429s during the test.

Which instance served a request is read from the X-Instance-Port header
(added by lb_fixes.py), falling back to nginx's X-Upstream header.
"""
import argparse
import base64
import os
import statistics
import sys
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

import requests
from dotenv import load_dotenv
from requests.adapters import HTTPAdapter

load_dotenv()
HEADERS = {"X-Internal-Key": os.environ.get("INTERNAL_KEY", "")}

_local = threading.local()


def get_session():
    if not hasattr(_local, "s"):
        s = requests.Session()
        adapter = HTTPAdapter(pool_connections=2, pool_maxsize=2)
        s.mount("http://", adapter)
        s.mount("https://", adapter)
        _local.s = s
    return _local.s


def instance_of(resp):
    port = resp.headers.get("X-Instance-Port")
    if port:
        return port
    up = resp.headers.get("X-Upstream")          # e.g. "127.0.0.1:5002"
    if up:
        return up.split(",")[-1].strip().rsplit(":", 1)[-1]
    return "unknown"


def build_request(args, image_b64):
    base = args.url.rstrip("/")
    if args.mode == "health":
        return "GET", f"{base}/api/health", None
    if args.mode == "liveness":
        return "POST", f"{base}/api/face/check-liveness", {"imageData": image_b64}
    return "POST", f"{base}/api/face/verify-attendance", {
        "imageData": image_b64, "studentId": args.student_id}


def one_request(idx, args, image_b64):
    method, url, body = build_request(args, image_b64)
    t0 = time.time()
    try:
        r = get_session().request(method, url, json=body, headers=HEADERS, timeout=args.timeout)
        return {"idx": idx, "status": r.status_code, "inst": instance_of(r),
                "t": time.time() - t0, "err": None}
    except Exception as e:
        return {"idx": idx, "status": 0, "inst": "none",
                "t": time.time() - t0, "err": type(e).__name__}


def pct(values, p):
    s = sorted(values)
    return s[min(len(s) - 1, int(len(s) * p / 100))]


def bar(frac, width=34):
    n = int(round(frac * width))
    return "#" * n + "." * (width - n)


def run_stage(n, conc, args, image_b64):
    conc = min(conc, n)
    print(f"\n{'=' * 74}\n  STAGE: {n} requests, {conc} concurrent  "
          f"[mode={args.mode}]\n{'=' * 74}")
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=conc) as ex:
        results = list(ex.map(lambda i: one_request(i, args, image_b64), range(n)))
    total = time.time() - t0

    handled = [r for r in results if 0 < r["status"] < 500 and r["status"] != 429]
    codes = Counter(r["status"] for r in results)
    errs = Counter(r["err"] for r in results if r["err"])

    print(f"\n  Handled : {len(handled)}/{n} ({len(handled) / n * 100:.1f}%)")
    print("  Status  : " + ", ".join(f"{c}x{k}" if k else f"{c}xFAIL"
                                     for k, c in sorted(codes.items())))
    if errs:
        print("  Errors  : " + ", ".join(f"{k}={v}" for k, v in errs.items()))
    if codes.get(429):
        print("  NOTE: 429s = rate limiter. Restart servers with RATE_LIMIT_ENABLED=0.")

    lat = [r["t"] for r in handled]
    if lat:
        print(f"\n  Latency : avg {statistics.mean(lat):.3f}s | median "
              f"{statistics.median(lat):.3f}s | p95 {pct(lat, 95):.3f}s | "
              f"max {max(lat):.3f}s")
    print(f"  Total   : {total:.2f}s  ->  {n / total:.1f} req/s")

    # ---- distribution -------------------------------------------------
    by_inst = defaultdict(list)
    for r in results:
        by_inst[r["inst"]].append(r)
    known = sorted(k for k in by_inst if k not in ("unknown", "none"))
    ideal = 100 / max(len(known), 1)

    print(f"\n  REQUEST DISTRIBUTION  (even split would be {ideal:.1f}% each)")
    print(f"  {'Instance':<12}{'Reqs':>6} {'Share':>7}  {'':<34} {'Avg':>7} {'p95':>7}")
    for k in known + [k for k in ("unknown", "none") if k in by_inst]:
        rs = by_inst[k]
        ts = [r["t"] for r in rs if 0 < r["status"] < 500]
        avg = f"{statistics.mean(ts):.3f}s" if ts else "-"
        p95 = f"{pct(ts, 95):.3f}s" if ts else "-"
        label = f"Port {k}" if k.isdigit() else k
        print(f"  {label:<12}{len(rs):>6} {len(rs) / n * 100:>6.1f}%  "
              f"{bar(len(rs) / n)} {avg:>7} {p95:>7}")

    if "unknown" in by_inst:
        print("\n  'unknown' = no X-Instance-Port / X-Upstream header seen. "
              "Did you apply the app.py edit and replace nginx.conf (+ reload)?")

    if len(known) > 1:
        counts = [len(by_inst[k]) for k in known]
        spread = (max(counts) - min(counts)) / (n / len(known)) * 100
        print(f"  Imbalance: {spread:.1f}% (busiest vs quietest, relative to ideal share)")

    # ---- sequence -----------------------------------------------------
    if known:
        letter = {k: chr(65 + i) for i, k in enumerate(known)}
        seq = "".join(letter.get(r["inst"], "?")
                      for r in sorted(results, key=lambda r: r["idx"])[:80])
        legend = ", ".join(f"{v}=port {k}" for k, v in letter.items())
        print(f"\n  First {len(seq)} requests (in send order): {legend}")
        for i in range(0, len(seq), 40):
            print("    " + seq[i:i + 40])

    return {"n": n, "handled": len(handled), "total": total,
            "avg": statistics.mean(lat) if lat else 0,
            "dist": {k: len(v) for k, v in by_inst.items()}}


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", default="http://localhost",
                    help="nginx entry point (default http://localhost). "
                         "Use http://localhost:5001 to test ONE instance.")
    ap.add_argument("--mode", choices=["health", "liveness", "verify"], default="health")
    ap.add_argument("--image", help="face photo (required for liveness/verify)")
    ap.add_argument("--student-id", help="registered student's Mongo _id (verify mode)")
    ap.add_argument("--stages", default="50,200,500",
                    help="comma list of request counts (default 50,200,500)")
    ap.add_argument("-c", "--concurrency", type=int, default=50)
    ap.add_argument("--timeout", type=int, default=60)
    args = ap.parse_args()

    image_b64 = None
    if args.mode != "health":
        if not args.image:
            sys.exit("--image is required for liveness/verify mode")
        if args.mode == "verify" and not args.student_id:
            sys.exit("--student-id is required for verify mode")
        with open(args.image, "rb") as f:
            image_b64 = "data:image/jpeg;base64," + base64.b64encode(f.read()).decode()

    print(f"\n  Target: {args.url}   Mode: {args.mode}")
    try:
        method, url, body = build_request(args, image_b64)
        r = requests.request(method, url, json=body, headers=HEADERS, timeout=args.timeout)
        print(f"  Preflight: HTTP {r.status_code} from instance {instance_of(r)}")
    except Exception as e:
        sys.exit(f"  Cannot reach {args.url}: {e}\n  Are nginx and the instances running?")

    summary = [run_stage(int(s), args.concurrency, args, image_b64)
               for s in args.stages.split(",")]

    print(f"\n{'=' * 74}\n  SUMMARY\n{'=' * 74}")
    for s in summary:
        d = ", ".join(f"{k}:{v}" for k, v in sorted(s["dist"].items()))
        print(f"  {s['n']:>5} reqs | {s['handled'] / s['n'] * 100:5.1f}% ok | "
              f"{s['n'] / s['total']:7.1f} req/s | avg {s['avg']:.3f}s | {d}")
    print("\n  Compare: run again with --url http://localhost:5001 (single instance).\n")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nInterrupted.")