import base64, os, requests
from dotenv import load_dotenv

load_dotenv()
HEADERS = {"X-Internal-Key": os.environ["INTERNAL_KEY"]}

for name in ["img1.jpg", "img2.jpg"]:
    b64 = "data:image/jpeg;base64," + base64.b64encode(open(name, "rb").read()).decode()
    r = requests.post("http://localhost/api/face/check-liveness", json={"imageData": b64}, headers=HEADERS)
    j = r.json()
    print(name, "->", "REAL" if j.get("is_real") else "FAKE", "| confidence:", j.get("confidence"), "| class:", j.get("class"))