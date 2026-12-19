# Bugs report

Functional bugs only. Security holes are in `SECURITY_AUDIT.md`.

**How each was checked**
- **Tested**: I ran your real code offline with stubbed storage and saw the result.
- **Read**: found by reading the code, not run.

Paths are shortened: `studentController.js` is in `backend/controllers/`, `teacherRoutes.js` in `backend/routes/`, screens in `frontend/screens/`, and `app.py` in `face-recognition-backend/`.

| Severity | Bugs |
|---|---|
| Critical | 01, 02, 03 |
| High | 04 - 14 |
| Medium | 15 - 27 |
| Low | 28 - 36 |

---

## Critical

### BUG-01: Every server start deletes all sessions of teacher "T001"
- **Where:** `backend/server.js:33, 78-84, 107` (Read)
- **Wrong:** `deleteTestSessions()` runs at startup against the configured database. `T001` is a very likely ID for a real teacher. Logs remain but point to deleted sessions, so that history disappears.
- **Reproduce:** Register a teacher with ID `T001`, hold a class, restart the server. The history is empty.
- **Fix:** Delete lines 30-98 and line 107. Put test data in a separate script that uses a separate database.

```js
mongoose.connect(process.env.MONGO_URI)
  .then(() => app.listen(process.env.PORT || 5000, () => console.log("Server running")))
  .catch((err) => { console.error("MongoDB connection failed:", err.message); process.exit(1); });
```

### BUG-02: QR attendance can never succeed
- **Where:** `TeacherQR.js:544-549` and `QRScannerScreen.js:584, 604` (Tested)
- **Wrong:** The teacher's QR contains `{sessionId, division, date, year}`. The scanner requires `_id`, `subject` and `teacherId`. None of them are in the QR.
- **Reproduce:** Scan any teacher QR. The result is always "QR code is missing required data".
- **Quick fix:** read what the QR really contains and take the rest from `sessionData`:

```js
if (!qr.sessionId || !qr.division || !qr.year) { /* invalid QR */ }
if (qr.sessionId !== sessionId) { /* different session */ }
// when posting:
qrData: { sessionId: qr.sessionId, division: qr.division, year: qr.year,
          subject: sessionData.subject, teacherId: sessionData.teacherId }
```

- **Proper fix:** the rotating signed QR in `HARDENING_PLAN.md` section 4.

### BUG-03: Attendance is accepted for sessions that do not exist, so it can exceed 100%
- **Where:** `studentController.js:204-213, 271-280, 130-132, 164-166` (Tested)
- **Wrong:** `sessionId`, `subject` and `teacherId` are stored exactly as sent. The session is never looked up. Percentages then count every log.
- **Reproduce:** I sent three made-up session IDs. All returned 200, and with 2 real sessions the attendance became 150%.
- **Fix:** load the session and copy its values. Ignore the client's:

```js
const session = await AttendSession.findById(sessionId);
if (!session) return res.status(404).json({ message: "Session not found" });
if (session.year !== student.year || session.division !== student.division)
  return res.status(403).json({ message: "Not your class" });
await AttendLog.create({
  studentId: String(student._id), sessionId: String(session._id),
  subject: session.subject, division: session.division, year: session.year,
  teacherId: session.teacherId, attendanceMethod: "face",
});
```

---

## High

### BUG-04: Opening the teacher screen counts as a class, marking everyone absent
- **Where:** `TeacherQR.js:95-101` -> `teacherController.js:41-54`; counted at `studentController.js:125-128` and `studentRoutes.js:63-66` (Read)
- **Wrong:** A session is created as soon as the teacher's screen gets a location, for division A by default. Tapping "Div B" creates another. Attendance need not have been opened.
- **Reproduce:** Log in as a teacher and log out without doing anything. Every division A student's total classes goes up by 1.
- **Fix:** add `openedAt: { type: Date, default: null }` to the session. Set it when the teacher activates presenty. Count only opened sessions everywhere:

```js
AttendSession.countDocuments({ year, division, openedAt: { $ne: null } })
```

### BUG-05: "Add student to template" always fails
- **Where:** `teacherRoutes.js:505-513` (Tested)
- **Wrong:** The filter uses `teacherId`, which is not in the template schema. Mongoose throws `StrictModeError` because `upsert` is on, so the route always returns 500.
- **Second bug behind it:** `$addToSet` never removes duplicates here, because Mongoose gives each student a new `_id`.
- **Fix:** set `{ _id: false }` on the student sub-schema, then:

```js
const key = { year, division, department };
await Template.updateOne(key, { $setOnInsert: key }, { upsert: true });
const r = await Template.updateOne(
  { ...key, "students.rollNo": { $ne: Number(rollNo) } },
  { $push: { students: { name, rollNo: Number(rollNo) } } }
);
if (!r.modifiedCount) return res.status(409).json({ message: "Roll number already in list" });
```

### BUG-06: Opening attendance for one division opens all of that teacher's classes
- **Where:** `AttendTeacher.js:36-43`, `teacherRoutes.js:153-155`, `sessions.js:30-32` (Read)
- **Wrong:** `presentyActive` belongs to the teacher, not the session. Any session created today becomes active.
- **Reproduce:** View Div A, then Div B, then activate. Both divisions can mark attendance.
- **Fix:** store `openedAt` and `closesAt` on the session, and open by `sessionId`.

### BUG-07: Expired classes keep showing as LIVE
- **Where:** `sessions.js:32` (Read)
- **Wrong:** The 10-minute limit is applied only when certain other routes happen to be called. This route ignores it.
- **Fix:** with BUG-06 fixed, query `{ year, division, closesAt: { $gt: new Date() } }`. No cleanup code is needed.

### BUG-08: One roll number can be registered several times
- **Where:** `studentController.js:28-45` (Tested: `"5"`, `"05"`, `" 5"` and `"5.0"` all match the template)
- **Wrong:** The template check converts to a number, but the duplicate check compares text. The teacher's history then shows the student twice, because `TeacherHistoryScreen.js:99-101` compares `"05"` with `"5"`.
- **Fix:**

```js
const roll = Number(rollNo);
if (!Number.isInteger(roll) || roll <= 0) return res.status(400).json({ message: "Invalid roll number" });
// store String(roll), and add to the schema (clean existing duplicates first):
studentSchema.index({ department: 1, year: 1, division: 1, rollNo: 1 }, { unique: true });
```

### BUG-09: Departments are mixed together
- **Where:** `AttendSession.js:3-16` has no department. Used in `sessions.js:21`, `studentRoutes.js:63-66`, `teacherRoutes.js:91-94`, `studentRoutes.js:30` (Read)
- **Reproduce:** Hold an FY-A class for BSC_CS. FY-A BCOM and BA students also see it, and it lowers their percentage.
- **Fix:** add `department` to teacher and session, and include it in every one of these queries.

### BUG-10: A release APK probably cannot reach the server
- **Where:** `frontend/config/api.js:6` (Read; I did not build the APK)
- **Wrong:** The address is plain `http://` on a private network IP. Android release builds block plain HTTP by default, and the IP works only on that one network. It may work in Expo Go, which hides the problem.
- **Fix:** host the API on HTTPS and set it per build: `baseURL: process.env.EXPO_PUBLIC_API_URL`.

### BUG-11: The same email can register twice, then one account cannot log in
- **Where:** `studentController.js:36-40, 78` (Read)
- **Wrong:** Duplicate email is checked only within one department and year. Login uses only the first match.
- **Fix:** lower-case the email, check it globally, and add `studentSchema.index({ email: 1 }, { unique: true })`.

### BUG-12: Only one lecture per subject per day, with the location frozen
- **Where:** `AttendSession.js:18-21`, `teacherController.js:30-41` (Read)
- **Wrong:** A second lecture on the same day reuses the first session. Students get "already marked", and distance is measured from the first room.
- **Fix:** create one session each time the teacher presses Start, with its own location. Replace the unique index with a check that the teacher has no other open session for that class.

### BUG-13: Batch verify crashes whenever it reaches a face comparison
- **Where:** `app.py:1209-1213` (Read)
- **Wrong:** `success` is a NumPy boolean, which Flask cannot convert to JSON.
- **Fix:** `success = bool(dist <= 0.45)`. The app does not use this route, so deleting it is better.

### BUG-14: The liveness check sees a different picture than the face check
- **Where:** `silent_spoof.py:19-32, 68` and `app.py:440, 446` (Read)
- **Wrong:** Liveness crops the image to 4:3. A portrait 3:4 photo loses about 44% of its height. Face matching uses the full image.
- **Effect:** Real students are rejected as "Photo/screen detected" if their face is near the top or bottom. It also creates a bypass (SEC-07).
- **Fix:** find the face once, then use the same face box for both checks. Reject if it falls outside the liveness crop.

---

## Medium

### BUG-15: Dates use UTC, not Indian time
- **Where:** `teacherController.js:27`, `sessions.js:17`, `teacherRoutes.js:66`
- **Wrong:** Between 00:00 and 05:30 IST, sessions get yesterday's date.
- **Fix:** `new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())`

### BUG-16: Teacher history shows the oldest classes, not the newest
- **Where:** `TeacherHistoryScreen.js:437`, sorted at `teacherRoutes.js:72`
- **Wrong:** The list is newest first, but `slice(-6)` takes the last six.
- **Fix:** `history.slice(0, 6)`

### BUG-17: Two different definitions of "defaulter"
- **Where:** `TeacherHistoryScreen.js:235` (2 or more absences) and `studentController.js:159` (below 75%)
- **Wrong:** A student with 90% attendance can be on the teacher's defaulter list.
- **Fix:** calculate it once on the server with the 75% rule and return it to both screens.

### BUG-18: Defaulter list and export cover only 30 days
- **Where:** `teacherRoutes.js:60-66`
- **Fix:** accept a term start and end date. State the range on the export.

### BUG-19: Attendance breaks when a student moves up a year
- **Where:** `studentController.js:125-132`, `studentRoutes.js:63-73`
- **Wrong:** Total classes counts only the current year, but attended counts all years. Percentages can exceed 100%.
- **Fix:** count logs only for the session IDs included in the total. Add an academic year to sessions.

### BUG-20: Student home screen loads forever if the server is down
- **Where:** `SelectClass.js:39-49, 67`
- **Wrong:** `loadStudent` has no error handling, and `loading` stays true while `student` is null.
- **Fix:** wrap it in `try/catch`. In the catch, call `setLoading(false)` and show a retry button.

### BUG-21: "Grant Location Permission" does nothing visible
- **Where:** `QRScannerScreen.js:732`
- **Wrong:** The result is ignored, so the student stays stuck on that screen.
- **Fix:**

```js
onPress={async () => {
  const { status } = await Location.requestForegroundPermissionsAsync();
  setLocationPermission(status === "granted");
  if (status === "granted") getCurrentLocation();
}}
```

### BUG-22: Teacher GPS tracking never stops
- **Where:** `TeacherQR.js:82-84, 353`
- **Wrong:** `clearWatch` does not exist in expo-location, and the cleanup sees the old `null` value. Tracking continues after logout. Each update also requests the QR again (lines 95-101).
- **Fix:** keep the subscription in a `useRef` and call `watchRef.current?.remove()` on cleanup and logout.

### BUG-23: "Session expired" appears as a connection problem
- **Where:** `QRScannerScreen.js:122-164`
- **Wrong:** The server's 410 reply is retried three times. Also, axios names its timeout error `CanceledError`, not `AbortError`.
- **Fix:** check `error.response?.status === 410` first and return to class selection immediately.

### BUG-24: Helpful face error messages never appear
- **Where:** `app.py:832-890, 529-537`; `useFaceRegistration.js:46-59`; `QRScannerScreen.js:447-463`
- **Wrong:** The server sends failures as HTTP 400, which makes axios throw. The code showing suggestions and the score never runs.
- **Fix:** read `error.response.data.suggestions` in the `catch` blocks.

### BUG-25: Registration flips the photo but attendance does not
- **Where:** `useFaceRegistration.js:114-122`, `QRScannerScreen.js:322-326`
- **Wrong:** The stored face and the checked face can be mirror images, which can lower match scores.
- **Fix:** use one shared capture function for both.

### BUG-26: `run_instances.py` can never start the service
- **Where:** `app_instance.py:39, 44, 49`; `run_instances.py:33-40, 86-92`
- **Wrong:** `app_instance.py` uses `initialize` and `app` without importing them. It crashes, and the manager restarts it forever.
- **Fix:** delete both files and use `run_server_waitress.py`.

### BUG-27: Duplicate teachers and faces are possible
- **Where:** `AttendTeacher.js:24-44`, `teacherRoutes.js:25`, `app.py:656-675`
- **Wrong:** `teacherId` is never checked for duplicates, and simultaneous requests can insert twice. Most routes look teachers up by `teacherId`, so two teachers can share data.
- **Fix:** unique indexes on teacher `email`, teacher `teacherId`, and face `studentId`. Use one `update_one(..., upsert=True)` for faces.

---

## Low

| ID | Where | Problem | Fix |
|---|---|---|---|
| BUG-28 | `app.py:392, 407, 413, 431, 435, 474` | Early returns never call `perf_monitor.end`, so "active requests" only grows | Move `end()` into `finally` |
| BUG-29 | `studentController.js:213-236` | If statistics fail after the log is saved, the student sees an error although attendance is marked | Catch statistics errors separately |
| BUG-30 | `teacherRoutes.js:87-95`, `sessions.js:29-30` | One or two database queries per session, with the same student list reloaded each time | Load students once, and logs with `$in` |
| BUG-31 | `app.py:317-319, 422, 448`; `silent_spoof.py:41, 70` | Shared thread pools are unused, new pools are created per request, and one lock serialises liveness. The "500+ concurrent" claim is unproven | Remove the pools and measure |
| BUG-32 | `AuthScreen.js:80-131`, `QRScannerScreen.js:171-182, 637-643` | `blockedUntil` is read but never set, so the cooldown does nothing | Delete it and enforce on the server |
| BUG-33 | `teacherRoutes.js:265, 472, 477` | Allowed distance is 200 m in one place and 100 m in another | One constant |
| BUG-34 | `SelectClass.js:143-145` | Students have no real logout. The token and ID stay on the phone | Clear storage on logout |
| BUG-35 | `teacherRoutes.js:522`, `routes/attendence.js`, `frontend/package.json` | Unreachable route, empty file, and unused packages (vision-camera, geolocation, expo-print and others) | Remove |
| BUG-36 | Repository root, `backend/package.json:8` | 1,960 `node_modules` files are committed, there is no Python `requirements.txt`, and production starts with `nodemon` | Add `.gitignore`, pin versions, use `node server.js` |

## Testing gap

The project has no automated tests. Before changing the attendance logic, add tests for BUG-03, 04, 08 and 19, since those affect a student's recorded percentage.
