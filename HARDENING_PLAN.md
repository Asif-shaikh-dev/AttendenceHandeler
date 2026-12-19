# Hardening plan

## "If someone opens my code on their laptop and changes it, how does the app stay safe?"

**You cannot stop them from changing it. You can make the changed app useless.**

The app on a phone belongs to whoever holds the phone. A React Native APK can always be unpacked, read, modified and rebuilt. So the rule is:

> The app only *asks*. The server *checks and decides*.

Today your app decides and the server believes it. That must be reversed.

### Your example: a modified app that sends the same image every time

| Defence | Effect on the fixed image |
|---|---|
| Hide or obfuscate the code | Slows the attacker, does not stop them |
| One-time challenge from the server | Old requests cannot be replayed |
| Random action ("turn left, then blink") | One fixed photo no longer works |
| Play Integrity / App Attest | Modified apps and most emulators are rejected |
| Rotating QR in the classroom | Harder to do from home |
| Teacher headcount | Catches what technology misses |

Use them together. A determined attacker with a rooted phone, a video deepfake and a friend in class could still succeed sometimes. No app can promise zero fraud.

---

## 1. What can and cannot be protected on the phone

| Cannot be protected on the phone | Can be protected on the server |
|---|---|
| Source code, API addresses, any secret in the app | Who the user is (verified token) |
| "Is this a teacher?" checks | Role on every request |
| GPS values and the phone clock | Server time, session open or closed |
| Camera images | Challenge, liveness and match results |
| Results such as `success: true` | Whether the record is written |

Never put a password, API key or database address in the app.

## 2. Target design

```
Phone --HTTPS--> Node API --(127.0.0.1, internal key)--> Flask face service
                    |
                    +--> MongoDB (the only place that writes attendance)
```

- The phone talks **only** to Node.
- Flask listens on `127.0.0.1`, not `0.0.0.0` (`run_server_waitress.py:28`, `app.py:1443`), and is removed from ngrok.
- Attendance is **one** request. The phone never receives a "verified" result to pass along.

## 3. Login checks on every request

`backend/middleware/auth.js`:

```js
const jwt = require("jsonwebtoken");
const OPTIONS = { algorithms: ["HS256"], issuer: "attendify" };

exports.signAccessToken = (id, role) =>
  jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(id), issuer: "attendify", expiresIn: "15m",
  });

exports.requireAuth = (...roles) => (req, res, next) => {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) return res.status(401).json({ message: "Login required" });

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, OPTIONS);
  } catch {
    return res.status(401).json({ message: "Invalid or expired login" });
  }
  if (!roles.includes(claims.role)) return res.status(403).json({ message: "Not allowed" });

  req.user = { id: claims.sub, role: claims.role };
  next();
};
```

In the app, `frontend/config/api.js`:

```js
import * as SecureStore from "expo-secure-store";

instance.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync("accessToken");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

**Rules**

- Take the student or teacher ID from `req.user.id`, never from the body.
- For teacher routes, also check that the session belongs to that teacher.
- Use random refresh tokens, stored hashed in the database, so a lost phone can be logged out.
- Refuse to start the server if `JWT_SECRET` is missing or shorter than 32 characters.

## 4. Tamper-resistant attendance

### Step A: the teacher opens one session

The server sets `openedAt` and `closesAt` on the session. Phone time is never used.

### Step B: the student asks for a one-time challenge

```js
// models/AttendChallenge.js
const schema = new mongoose.Schema({
  studentId: String,
  sessionId: String,
  actions: [String],
  expiresAt: { type: Date, expires: 0 },   // MongoDB deletes it after expiry
  usedAt: { type: Date, default: null },
});
```

```js
const crypto = require("crypto");
const ACTIONS = ["turn_left", "turn_right", "blink", "smile"];

exports.createChallenge = async (req, res) => {
  const sessionId = String(req.body.sessionId);
  // Expired challenges are auto-deleted, so also rate limit this route per student.
  const tries = await AttendChallenge.countDocuments({ studentId: req.user.id, sessionId });
  if (tries >= 5) return res.status(429).json({ message: "Too many tries. Ask your teacher." });

  const first = crypto.randomInt(ACTIONS.length);
  const second = (first + 1 + crypto.randomInt(ACTIONS.length - 1)) % ACTIONS.length;
  const challenge = await AttendChallenge.create({
    studentId: req.user.id, sessionId,
    actions: [ACTIONS[first], ACTIONS[second]],
    expiresAt: new Date(Date.now() + 45_000),
  });
  res.json({ challengeId: challenge._id, actions: challenge.actions });
};
```

### Step C: one request checks everything, then writes

```js
exports.markFaceAttendance = async (req, res) => {
  const now = new Date();
  const { challengeId, qrCode, frames, location } = req.body;
  const reject = (code, message) => res.status(code).json({ message });

  if (typeof challengeId !== "string" || !Array.isArray(frames) || frames.length < 3 || frames.length > 8)
    return reject(400, "Invalid request");

  // 1. Use the challenge. This is atomic, so a replay always fails.
  const challenge = await AttendChallenge.findOneAndUpdate(
    { _id: challengeId, studentId: req.user.id, usedAt: null,
      expiresAt: mongoose.trusted({ $gt: now }) },
    { usedAt: now });
  if (!challenge) return reject(409, "Challenge expired or already used");

  // 2. Session and student come from the database, not from the request.
  const [student, session] = await Promise.all([
    AttendStudent.findById(req.user.id), AttendSession.findById(challenge.sessionId)]);
  if (!student || !session) return reject(404, "Not found");
  if (!session.openedAt || session.closesAt <= now) return reject(410, "Session closed");
  if (["year", "division", "department"].some((k) => student[k] !== session[k]))
    return reject(403, "Not your class");

  // 3. Classroom QR and location.
  if (!isValidQr(session, qrCode)) return reject(403, "Scan the current QR code");
  const { latitude, longitude, accuracy } = location || {};
  if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy > 100)
    return reject(400, "Accurate location required");
  if (distanceMeters({ latitude, longitude }, session.teacherLocation) > 150)
    return reject(403, "Too far from class");

  // 4. Node itself asks the private face service.
  const reply = await fetch(`${process.env.FACE_URL}/internal/verify`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-key": process.env.INTERNAL_KEY },
    body: JSON.stringify({ studentId: req.user.id, frames, actions: challenge.actions }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!reply.ok) return reject(503, "Face service unavailable");
  const face = await reply.json();
  if (!face.live || !face.match || !face.actionsOk) return reject(403, "Face check failed");

  // 5. Write. The existing unique index blocks duplicates.
  try {
    await AttendLog.create({
      studentId: req.user.id, sessionId: String(session._id), subject: session.subject,
      division: session.division, year: session.year, teacherId: session.teacherId,
      attendanceMethod: "face",
    });
  } catch (e) {
    if (e.code === 11000) return reject(409, "Attendance already marked");
    throw e;
  }
  res.json({ message: "Attendance marked" });
};
```

**Still to be built:** `distanceMeters` (move the function from `teacherRoutes.js:248-261`) and Flask's `/internal/verify`. The Flask route must check that every frame matches the student, that frames differ, and that the requested actions happened. MediaPipe Face Landmarker can detect head turns and blinks.

**Body size:** `express.json()` accepts only 100 KB, which is too small for photos. Register this route's own `express.json({ limit: "3mb" })`, after `requireAuth`, **before** the global parser.

Flask side:

```python
import hmac, os
from functools import wraps

def internal_only(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        sent = request.headers.get("X-Internal-Key", "")
        if not hmac.compare_digest(sent.encode(), os.environ["INTERNAL_KEY"].encode()):
            return jsonify({"message": "Forbidden"}), 403
        return f(*args, **kwargs)
    return wrapper
```

### Step D: rotating classroom QR

The teacher's screen fetches a new code every 10 seconds. The per-session secret stays on the server.

```js
const STEP = 10_000;
const codeAt = (session, step) =>
  crypto.createHmac("sha256", session.qrSecret).update(`${session._id}:${step}`)
        .digest("base64url").slice(0, 16);

const currentQr = (session) => codeAt(session, Math.floor(Date.now() / STEP));

const isValidQr = (session, code) => {
  if (typeof code !== "string") return false;
  const step = Math.floor(Date.now() / STEP);
  return [step, step - 1].some((s) => {
    const a = Buffer.from(codeAt(session, s)), b = Buffer.from(code);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
};
```

A friend can still send a live photo of the QR, so this works only together with the face check. Define `qrSecret` with `select: false`, load it only where needed, and never return it.

### Step E: bind one phone to one student

Do not use a device ID, because it is copyable text. Use a key pair:

1. At first login, the phone creates a key in Android Keystore or iOS Secure Enclave. The private key cannot leave the phone.
2. The server stores the public key for that student.
3. The phone signs each `challengeId`, and the server checks the signature.
4. Changing phone needs teacher approval.

### Step F: check that the app is genuine

- **Android:** Play Integrity API. **iOS:** App Attest.
- Tie the check to the `challengeId` and verify the result **on your server**.
- Require a recognised app and a device that passes integrity.
- **Important for you:** `eas.json` builds an APK for direct installation. Play Integrity recognises apps installed from Google Play, so distribute through Play. An internal testing track is enough.
- Start in "log only" mode. Some honest students have unusual phones.

### Step G: audit records

Save every attempt, accepted or rejected: student, session, time, reason, distance, face score, device key ID. Do not save photos by default. Store a hash of each image and reject exact repeats.

Useful alerts: one device with several students, many failures, a re-enrolled face, or more records than the teacher's headcount.

## 5. Secrets and Git

**Change the secrets first.** Cleaning Git does not make leaked secrets safe.

`.gitignore` at the project root:

```
.env
.env.*
!.env.example
node_modules/
__pycache__/
*.pyc
*.xlsx
face-recognition-backend/*.jpg
frontend/dist/
frontend/.expo/
Nginix/GrockAPI.txt
```

Stop tracking the files. They stay on your disk:

```powershell
git rm -r --cached backend/.env face-recognition-backend/.env Nginix/GrockAPI.txt Nginix/2025-26 backend/node_modules
```

Also untrack the four face photos and the `.pyc` files. Then remove everything from history with `git filter-repo` or BFG and force-push. Make a backup copy first, because this rewrites history. Old clones and forks will still contain the data.

**Rotation:** change secrets when someone leaves, after any leak, and once a year. For the JWT secret, accept the old and new keys together for 15 minutes to avoid logging everyone out.

**Database:** give each service its own user with access only to the database it needs, not an admin user.

## 6. Obfuscation and integrity checks: honest limits

| Measure | Worth doing? | Limit |
|---|---|---|
| Hermes bytecode (default) | Already there | Can be decompiled |
| R8 / ProGuard | Yes, cheap | Covers native Java/Kotlin, not your JavaScript |
| JavaScript obfuscation | Optional | Slows a reader, does not stop them |
| Root, emulator and hook detection | As a warning signal | Can be bypassed |
| Certificate pinning | Later | An expired pin locks out all users |
| Signed Expo updates | Yes, if you use OTA updates | Protects updates only |
| Play Integrity / App Attest | **Yes, the strongest option** | Rare bypasses exist |

Do all the server work first. Obfuscation on top of an open API protects nothing.

## 7. Monitoring and backups

- Structured logs with request ID, user ID, route and status. Never log passwords, tokens, images, face data or full records.
- Alert on login failures, 403 spikes, new teachers and changed faces.
- Daily Atlas backups. **Practise a restore** once per term.
- Run `npm audit` and `pip-audit` on every change.

### Incident checklist

1. Write down the time and what was noticed.
2. Save logs and take a database snapshot before changing anything.
3. Rotate the affected secrets and end all logins.
4. Block the route used, or stop the service.
5. Find which records were read or changed.
6. Restore or correct attendance from backup and teacher registers.
7. Inform the college, and affected students where required.
8. Fix the cause, add a test, and write a short review.

**You are in step 1 of this list now, because of SEC-01.**

## 8. Roadmap

### Fix today

- [ ] Make the GitHub repository private
- [ ] Change the MongoDB password, revoke the Groq key, replace the JWT secret
- [ ] Restrict Atlas network access and review its activity
- [ ] Remove `deleteTestSessions()` (BUG-01)
- [ ] Stop the ngrok tunnel when not testing, and shut down the old Render host if it still runs
- [ ] Back up the database

### This week

- [ ] Login checks on every route (SEC-02, 11)
- [ ] One server-side attendance request (SEC-03, BUG-03)
- [ ] Flask private, reachable only from Node (SEC-05, 08, 19)
- [ ] Admin-only teacher creation (SEC-04)
- [ ] Hide password hashes, validate input, limit logins (SEC-06, 12, 13)
- [ ] Session opening and correct class counts (BUG-04, 06, 07)
- [ ] HTTPS everywhere (SEC-14, BUG-10)
- [ ] Clean Git history

### This month

- [ ] Random live actions and one-time challenges (SEC-07)
- [ ] Rotating QR (BUG-02)
- [ ] Device keys and Play Integrity
- [ ] Student enrolment codes (SEC-09)
- [ ] Departments, roll numbers and unique indexes (BUG-08, 09, 11, 27)
- [ ] Audit log, alerts, consent and deletion rules
- [ ] Automated tests
- [ ] Try to cheat it yourselves: printed photo, screen, saved image, fake GPS, modified app

## 9. A low-cost safety net to start now

Show the teacher a live count and let them compare it with the people in the room. A quick headcount catches proxies that every technical check misses, and it needs no AI.
