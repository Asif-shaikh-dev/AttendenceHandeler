# Security audit

**Verdict: this app currently provides no real protection against fake attendance.** An attacker does not need a fake image, a modified app, or even an account. One web request marks anyone present.

> Keep this file out of GitHub while the repository is public. Secret values are deliberately not repeated here.

**Method.** I read the code and tested key claims offline against your real Node routes with stubbed storage. I did not attack your live servers, use the leaked credentials, or run the Python service. Each finding is marked **Tested** or **Read**.

| Severity | Findings |
|---|---|
| Critical | 01 - 06 |
| High | 07 - 14 |
| Medium | 15 - 22 |
| Low | 23 - 25 |

---

## Critical

### SEC-01: Database password, JWT secret and student data are public on GitHub
- **Where:** On public branch `main`: `backend/.env:1-2`, `face-recognition-backend/.env:1`, `Nginix/GrockAPI.txt:1`, `Nginix/2025-26/*.xlsx`, and `img1.jpg`, `img2.jpg`, `2.jpg`, `7.jpg`
- **Status:** Tested. The repository and `backend/.env` open without login. The local files match the pushed ones. The database address has been in history since July 2025.
- **Attack:**
  1. Open the repository and copy `MONGO_URI`.
  2. Connect with any MongoDB client, if the Atlas network rules allow that address. I did not test this.
  3. Read, change or delete students, attendance and face data.
- **Impact:** Full database control, bypassing both APIs. Use of your Groq account. Real students' names exposed.
- **Fix, in this order:**
  1. Make the repository private.
  2. Change the Atlas password, and delete the old database user.
  3. Revoke the Groq key.
  4. Create a new JWT secret: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`
  5. Restrict Atlas Network Access to your servers' addresses.
  6. Check Atlas for unknown users, connections and changes.
  7. Remove the files from Git and clean the history (`HARDENING_PLAN.md`, section 5).

Making the repository private does not undo the leak. Assume the secrets are already copied.

### SEC-02: No endpoint checks who is calling
- **Where:** All of `backend/routes/*.js` and `app.py`. `jwt.verify` does not appear anywhere in the backend. The app never sends its token (`frontend/config/api.js:4-7`).
- **Status:** Tested
- **Attack:** Call any URL directly. Login is only a screen in the app.
- **Impact:** Anyone can read all records, open attendance for any teacher, or create teachers.
- **Fix:** `HARDENING_PLAN.md` section 3. Then take identity from the token, never from the body:

```js
router.post("/face-attendance", requireAuth("student"), markFaceAttendance);
// in the controller:
const studentId = req.user.id;   // not req.body.studentId
```

### SEC-03: Attendance can be marked without a face, location or login
- **Where:** `studentController.js:179-213` (`/scan`) and `:245-280` (`/face-attendance`)
- **Status:** Tested. The real route replied "Attendance marked successfully" with no token, photo or location.
- **Attack:**
  1. Get the session ID from `GET /sessions/active`, which is public.
  2. Send `POST /students/face-attendance` with a student ID, the matching year and division, and any session ID.
  3. Repeat for every friend, from home.
- **Impact:** The face check, anti-spoofing, GPS check and 10-minute window are all optional.
- **Fix:** One server request must do everything: verify token, session, time, location and face, then write the record. Code is in `HARDENING_PLAN.md` section 4.

### SEC-04: Anyone can become a teacher
- **Where:** `teacherRoutes.js:21-43`; `TeacherLogin.js:30`
- **Status:** Read
- **Attack:** Send `POST /teachers/register`. The only "protection" is a fixed username and password inside the app code. It is readable in the APK and on GitHub, and the server does not check it at all.
- **Impact:** A fake teacher can also reuse an existing `teacherId` and share that teacher's data (BUG-27).
- **Fix:** delete the hidden login. Protect the route with `requireAuth("admin")` and create the first admin with a server-side script.

### SEC-05: Anyone can replace any student's registered face
- **Where:** `app.py:565-694`
- **Status:** Read
- **Attack:**
  1. Send `POST /api/face/register` with the victim's `studentId` and your own selfie.
  2. The server overwrites the stored face (line 671).
  3. Your face now passes as the victim. The victim fails.
- **Impact:** Permanent proxy attendance that looks valid. It also lets an attacker lock students out.
- **Fix:** allow only self-enrolment, once, through Node. Re-enrolment needs teacher approval and an audit record. Ignore `studentInfo` from the client (lines 661-664) and use the database values.

### SEC-06: Password hashes and personal data are sent to anyone
- **Where:** `studentRoutes.js:46-49`, `teacherRoutes.js:39, 197-201`, `teacherController.js:19`
- **Status:** Tested for students, read for teachers
- **Attack:** `GET /students/<id>` returns the whole record, including the bcrypt hash. Weak passwords can then be cracked offline. Teacher login also saves the teacher's hash on the phone (`TeacherLogin.js:38`).
- **Fix:** hide it by default and add the authorization check from SEC-02:

```js
password: { type: String, required: true, select: false }
// only at login:
AttendStudent.findOne({ email }).select("+password")
```

---

## High

### SEC-07: A fixed image can pass the face check (your question)
- **Where:** `app.py:387-490`, `silent_spoof.py:64-87`
- **Status:** Read. I could not run the model here.
- **Attack:**
  1. Take one good selfie of the student.
  2. Send that file to `/api/face/verify-attendance` every day, from a script or a modified app.
- **Why it can work:** The model looks for signs of a **re-photographed** screen or print. A real selfie file sent directly has no such signs. Nothing checks when or where the photo was taken, or whether it was used before. Your own `real_face_load_test.py:15-16, 30-44` sends the same saved JPEG repeatedly, which is this exact method.
- **Second route:** Liveness sees a cropped image but matching sees the full one (BUG-14). A real person in the middle and a victim's photo near the edge might pass both. This is plausible but untested.
- **Fix:** one-time challenges, random live actions, app attestation and replay detection. See `HARDENING_PLAN.md` section 4. This reduces the risk but cannot remove it.

### SEC-08: Face search reveals who a person is
- **Where:** `app.py:725, 752, 1002, 1015-1023, 643-651`
- **Status:** Read
- **Attack:** Send any face photo to `/api/face/check-duplicate` with `"threshold": 100`. The closest student is always returned with name, roll number and **studentId**.
- **Impact:** Biometric lookup of students from any photo. It also supplies the IDs needed for SEC-03 and SEC-05.
- **Fix:** remove `/identify`. Fix the threshold on the server. Return only `{ is_duplicate: true }`.

### SEC-09: A student can claim someone else's roll number
- **Where:** `studentController.js:22-45`
- **Status:** Read
- **Attack:** Register first with a victim's roll number and your own email. The name is not compared with the class list, and the email is not verified. The real student then sees "Roll No already registered".
- **Fix:** give each student a one-time enrolment code, or have the teacher approve accounts. Verify the email.

### SEC-10: The location check is easy to defeat
- **Where:** `teacherRoutes.js:268-303`, `QRScannerScreen.js:525`, `studentController.js:212, 279`
- **Status:** Read
- **Attack, any of these works:**
  - Skip it, since it does not affect the attendance write.
  - Leave out the coordinates. Distance becomes `null`, which the app accepts.
  - Read the teacher's exact GPS from the response (line 291) and send it back as your own.
  - Use a fake GPS app. `location.mocked` is never checked.
- **Fix:** check distance inside the attendance request, reject missing or inaccurate coordinates, and never return the teacher's location. Treat GPS as a supporting signal only.

### SEC-11: Weak tokens
- **Where:** `teacherController.js:18`, `studentController.js:108`, `backend/.env:2`
- **Status:** Read
- **Wrong:** Teacher tokens never expire. Tokens contain no role, so a student token would look like a teacher token. The secret is short, placeholder-style and public.
- **Note:** This has no effect today only because tokens are never checked. Fix it together with SEC-02, or the new login checks can be forged.
- **Fix:** a new secret, a `role` claim, 15-minute access tokens, and refresh tokens that can be revoked.

### SEC-12: NoSQL operator injection
- **Where:** `teacherRoutes.js:136-139`, `teacherController.js:12`, `studentController.js:78`
- **Status:** Tested. `{"$ne": null}` and `{"$regex": "^a"}` pass through Mongoose unchanged.
- **Attack:**
  - `POST /teachers/toggle-presenty` with `{"teacherId": {"$ne": null}, "active": true}` opens attendance for a teacher without knowing the ID.
  - Login with `{"email": {"$regex": "^a"}}` reveals registered emails letter by letter, because "not found" and "wrong password" are different replies.
- **Fix:** validate every body, and turn on the global protection:

```js
mongoose.set("sanitizeFilter", true);
if (typeof email !== "string" || typeof password !== "string")
  return res.status(400).json({ message: "Invalid input" });
```

With `sanitizeFilter` on, wrap your own operators built from trusted values in `mongoose.trusted()`.

### SEC-13: Passwords can be guessed without limit
- **Where:** `backend/server.js` (no limiter); `lb_fixes.py:39-56`
- **Status:** Read
- **Wrong:** Node has no rate limit. Flask's limit uses the `studentId` and `X-Forwarded-For` sent by the caller, so changing either resets it. An attacker can also use up a victim's limit to block them. Each of the three instances counts separately.
- **Fix:** `express-rate-limit` on login by account and IP, with a shared store such as Redis. Give the same reply for unknown email and wrong password. In nginx, overwrite the header: `proxy_set_header X-Forwarded-For $remote_addr;`. If ngrok is in front, use only the address from that trusted hop.

### SEC-14: Passwords may travel unencrypted
- **Where:** `frontend/config/api.js:6`
- **Status:** Read
- **Attack:** Someone on the same Wi-Fi can read logins sent over `http://`.
- **Fix:** HTTPS only. Use a proper domain instead of a development tunnel for face images.

---

## Medium

| ID | Where | Problem and attack | Fix |
|---|---|---|---|
| SEC-15 | `app.py:582, 595, 1069, 1154` | Logs names and full student records, **including password hashes** | Log only an ID and the result |
| SEC-16 | `teacherController.js:26-51`, `TeacherHistoryScreen.js:171-176` | Anyone can create a session for any teacher with HTML in `subject`. It runs when that teacher opens the exported HTML file | Take the subject from the teacher record. Escape all values in the HTML |
| SEC-17 | `teacherRoutes.js:126`, `studentController.js:236-239`, `app.py:549, 1309` | Error details and stack traces are returned. Express also returned a stack trace for a bad ID (Tested) | Generic error handler, `NODE_ENV=production` |
| SEC-18 | `app.py:60, 332-354` | A small file can expand into a huge image and use up memory. Large bodies are parsed before any login | Set `Image.MAX_IMAGE_PIXELS = 12_000_000` and treat the warning as an error. Reduce the body limit to 3 MB |
| SEC-19 | `app.py:1242-1310` | `/system/status` and `/cache/refresh` are public. Repeated refreshes load the database | Bind to 127.0.0.1 and block in nginx |
| SEC-20 | `faceencodings`, `app.py:659-668` | Face data has no recorded consent, deletion or retention rule. Face images also pass through a third-party tunnel | Get written consent, delete on leaving, limit database access. Ask your college about its data protection duties |
| SEC-21 | `studentController.js:47-63, 84-106, 186-194` | Device binding is commented out. The device ID was only text sent by the client, so it was copyable anyway | Key-based device binding (`HARDENING_PLAN.md` section 4) |
| SEC-22 | Dependencies | See below | `npm audit fix`, then test |

### SEC-22 details: `npm audit` results

| Project | Critical | High | Moderate | Low |
|---|---|---|---|---|
| backend | 3 | 4 | 4 | 0 |
| frontend (without dev packages) | 3 | 25 | 31 | 1 |

These counts overstate the practical risk. For example, `proxy-addr` matters only if you enable Express `trust proxy`, and most frontend items are build tools. Update these backend packages first:

- `mongodb` / `mongoose`: a timeout can expose another user's database reply (GHSA-77w5-j825-v4qm)
- `body-parser`, `qs`, `path-to-regexp`: denial of service
- `jws`: signature checking flaw (GHSA-869p-cjfg-cm3x). Update it **before** you start verifying tokens

Python packages could not be audited, because their versions are not recorded.

---

## Low

| ID | Where | Problem | Fix |
|---|---|---|---|
| SEC-23 | `AuthScreen.js:132-133`, `TeacherLogin.js:37-38` | Tokens are kept in unencrypted storage | `expo-secure-store` |
| SEC-24 | `server.js:8`, `app.py:57` | Any website can call the APIs | Remove CORS. Native apps do not need it |
| SEC-25 | `app.json:42-46`, `teacherRoutes.js:375-404` | Unneeded microphone permission. Security violations are only printed, not saved | Remove the permission. Save events to an audit collection |

## Checked and not a problem

- **Password storage:** bcrypt with cost 10 is acceptable.
- **CSRF:** not applicable, because no cookies are used.
- **SQL and command injection:** no SQL, and no user input reaches a shell.
- **Liveness errors:** the new detector fails safely and returns "not real" (`silent_spoof.py:100-104`). The old `AI.py:75-77, 129-134` did the opposite, so do not go back to it.
- **Password reset:** does not exist, so it is a missing feature, not a hole.

## Top 10 most dangerous issues

1. **SEC-01** Database password and secrets are public on GitHub
2. **SEC-03** Attendance can be marked without a face, location or login
3. **SEC-02** No endpoint checks who is calling
4. **SEC-05** Anyone can replace a student's face
5. **SEC-04** Anyone can become a teacher
6. **SEC-06** Password hashes are sent to anyone
7. **BUG-01** Each restart deletes teacher T001's sessions
8. **SEC-08** Any photo reveals a student's identity and ID
9. **SEC-07** A saved image can pass the face check
10. **SEC-12** Operator injection opens attendance and reveals emails
