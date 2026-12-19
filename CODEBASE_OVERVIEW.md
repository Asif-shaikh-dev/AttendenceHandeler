# Codebase overview

Reviewed 2026-12-17 on branch `testOtherAi`, including uncommitted changes. No code was changed.

> These reports describe working attacks. Do not push them to GitHub while the repository is public.

## 1. What the app does

"Attendify" is a college attendance app.

- A **teacher** logs in, picks a division, and presses "Set Presenty Active". This opens attendance for 10 minutes.
- A **student** logs in, picks the active class, and marks attendance by taking a selfie or scanning the teacher's QR code.
- A Python service checks that the selfie is a live person and matches the student's registered face.
- The teacher sees history, defaulters, and an export.

## 2. Tech stack

| Part | Technology (installed version) |
|---|---|
| Mobile app | Expo 54.0.10, React Native 0.81.4, React 19.1.0, expo-camera 17.0.8, expo-location 19.0.7, axios 1.12.2, AsyncStorage 2.2.0 |
| Main API | Node.js, Express 5.1.0, Mongoose 8.16.3 (mongodb 6.17.0), jsonwebtoken 9.0.2, bcryptjs 3.0.2, cors 2.8.5 |
| Face API | Python 3.10 (from the `.pyc` names), Flask, face_recognition (dlib), OpenCV, PyTorch, Waitress, pymongo |
| Anti-spoofing | MiniFASNet, from `Silent-Face-Anti-Spoofing` (uncommitted). It replaces the YOLO detector in `AI.py` |
| Database | MongoDB Atlas, database `test`, shared by both APIs |
| Serving | nginx in front of three Waitress instances (5001-5003), exposed through an ngrok domain |

The Python service has no `requirements.txt`, so its exact versions are unknown.

## 3. Folder structure

| Path | Purpose |
|---|---|
| `backend/server.js` | Starts Express on port 5000. Also deletes "test" sessions on every start (BUG-01) |
| `backend/controllers/studentController.js` | Student register, login, QR attendance, face attendance, statistics |
| `backend/controllers/teacherController.js` | Teacher login, session/QR creation |
| `backend/routes/studentRoutes.js` | Student routes, template lookup, attendance stats |
| `backend/routes/teacherRoutes.js` | Teacher register, history, presenty toggle, session validation |
| `backend/routes/sessions.js` | Active sessions list |
| `backend/routes/attendence.js` | Empty file |
| `backend/models/*.js` | Five Mongoose schemas |
| `face-recognition-backend/app.py` | Face API: register, verify, identify, validate, duplicates |
| `face-recognition-backend/silent_spoof.py` | Wrapper around the anti-spoofing models |
| `face-recognition-backend/lb_fixes.py` | Rate limiter and face-cache sync between instances |
| `face-recognition-backend/AI.py` | Old YOLO spoof detector, no longer imported |
| `face-recognition-backend/run_server_waitress.py`, `start_servers.bat` | The working way to start the face API |
| `face-recognition-backend/app_instance.py`, `run_instances.py` | Broken older launcher (BUG-26) |
| `face-recognition-backend/*load_test*.py`, `diag_script.py`, `getId.py`, `check_images.py` | Developer test scripts |
| `frontend/config/api.js`, `pyapi.js` | Hard-coded addresses of the two APIs |
| `frontend/navigation/AppNavigator.js` | All screens, with no login guard |
| `frontend/screens/AuthScreen.js` | Student login and registration |
| `frontend/screens/SelectClass.js` | Active classes and the student's statistics |
| `frontend/screens/QRScannerScreen.js` | Marks attendance by face or QR |
| `frontend/screens/FaceDetection.js`, `hooks/`, `components/face/`, `services/` | Face registration |
| `frontend/screens/TeacherLogin.js`, `RegisterTeacher.js` | Teacher login and hidden registration |
| `frontend/screens/TeacherQR.js` | QR display and presenty switch |
| `frontend/screens/TeacherHistoryScreen.js` | History, defaulters, export |
| `Nginix/` | Student name spreadsheets, an API key, notes, a PDF, an unrelated project. No nginx config |

## 4. Architecture and data flow

```
 Phone app ----- HTTP ------> Node API (5000) ------> MongoDB Atlas
     |                                                    ^
     +--- ngrok --> nginx --> Flask x3 (5001-5003) -------+
```

**Login.** `POST /students/login` returns a JWT, which the app stores. The app never sends it again, and neither API ever checks one.

**Face attendance** (`QRScannerScreen.js:343-432`):

1. App -> Node: `GET /teachers/validate-session/:id` with GPS. Node returns whether the student is in range.
2. App -> Flask: `POST /face/verify-attendance` with the photo. Flask returns success or failure **to the app**.
3. App -> Node: `POST /students/face-attendance`. Node writes the record.

**This is the core design flaw.** Steps 1 and 2 only advise the app. Step 3 does not know whether they happened, and the two servers never talk to each other. Anyone can send step 3 alone.

**QR attendance.** The design is the same, ending in `POST /students/scan`. It currently fails every time (BUG-02).

**Reports.** `GET /teachers/history/:teacherId` returns 30 days of sessions. The app merges in the class template, marks missing students absent, and calculates defaulters on the phone.

## 5. Database schema

| Collection (model) | Main fields | Indexes |
|---|---|---|
| `attendstudents` | name, email, password (bcrypt), department, year, division, rollNo, deviceId (unused), attendanceStats, subjectAttendance, faceRegistered (written by Flask) | None |
| `attendteachers` | name, email, password (bcrypt), subject, teacherId, year, presentyActive, presentyActivatedAt | None |
| `attendsessions` | teacherId, division, subject, date (string), year, qrHash, teacherLocation | Unique: teacher + division + subject + date + year |
| `attendlogs` | studentId, sessionId, subject, division, year, teacherId, attendanceMethod, studentLocation, timestamp | Unique: studentId + sessionId |
| `teacherstudenttemplates` | year, division, department, students[{name, rollNo}] | None |
| `faceencodings` (Flask only) | studentId, name, rollNo, division, year, faceEncoding (128 numbers), registeredAt, isActive | registeredAt |

On the phone, AsyncStorage (unencrypted) holds `token`, `studentId`, `deviceId`, `teacherToken`, `teacherInfo` and `teacherLocation`.

## 6. User roles

| Role | Intended abilities | Actual enforcement |
|---|---|---|
| Student | Register, enrol a face, mark attendance, see own stats | None |
| Teacher | Open attendance, see history, export | None |
| Admin | Does not exist | - |

Roles exist only as screens in the app. On the servers, every caller can do everything.

## 7. API endpoints

**None of these 31 endpoints (20 Node, 11 Flask) requires authentication.** The last column shows what each should require.

### Node API (`/api`)

| Method and path | Does | Should require |
|---|---|---|
| POST `/students/register` | Create a student | Enrolment code |
| POST `/students/login` | Login | Public, rate limited |
| POST `/students/scan` | Write QR attendance | Student, self |
| POST `/students/face-attendance` | Write face attendance | Student, self |
| GET `/students/template` | Class name list | Teacher |
| GET `/students/:id` | Full record **with password hash** | Self or teacher |
| GET `/students/:id/attendance-stats` | Stats (also writes them) | Self or teacher |
| POST `/teachers/register` | Create a teacher | Admin |
| POST `/teachers/login` | Login, **returns password hash** | Public, rate limited |
| POST `/teachers/generate-qr` | Create a session | Teacher, self |
| POST `/teachers/toggle-presenty` | Open or close attendance | Teacher, self |
| GET `/teachers/presenty-status/:teacherId` | Status | Teacher, self |
| GET `/teachers/history/:teacherId` | Attendance history | Teacher, self |
| GET `/teachers/:teacherId` | Full record **with password hash** | Teacher, self |
| GET `/teachers/validate-session/:sessionId` | Distance check, reveals teacher GPS | Student |
| GET `/teachers/validate-session-again/:sessionId` | Is it still active | Student |
| GET `/teachers/session/:sessionId` | Session details and teacher GPS | Student |
| POST `/teachers/log-security-violation` | Prints to console only | Student |
| POST `/teachers/register-template-student` | Add to class list (always fails, BUG-05) | Teacher |
| GET `/sessions/active` | Open sessions | Student |

`GET /teachers/:id` (`teacherRoutes.js:522`) is unreachable because line 197 matches first, so it is not counted.

### Flask API (`/api`)

| Method and path | Does | Should require |
|---|---|---|
| POST `/face/verify-attendance` | Liveness and 1:1 match | Node only |
| POST `/face/register` | Save or **overwrite** a face | Node only |
| POST `/face/identify` | Who is this face? | Remove |
| POST `/face/check-duplicate` | Same, with a caller-chosen threshold | Node only |
| POST `/face/check-liveness`, `/face/validate` | Image checks | Node only |
| GET `/face/check-registration/:id` | Name, roll no, face status | Node only |

Flask also exposes `/face/batch-verify`, `/system/status`, `/cache/refresh` and `/health`. These are operational endpoints that should never be public.

## 8. Third-party services, keys and config

| Item | Location | Note |
|---|---|---|
| MongoDB Atlas | `MONGO_URI` in both `.env` files | Password is public on GitHub |
| JWT secret | `backend/.env` | Public, short, placeholder-style |
| Groq API key | `Nginix/GrockAPI.txt` | Public. Not used by this app |
| ngrok | `frontend/config/pyapi.js:3` | Public tunnel to the face API |
| Render | `frontend/config/api.js:5` | Old host, commented out. May still be running |
| Expo / EAS | `frontend/app.json` | Over-the-air updates are configured |

No `.gitignore` exists at the root or in either backend folder.

## 9. Unclear points and assumptions

- The nginx config is not in the repo, so I could not check it.
- I did not connect to your database or any live service. Real data, Atlas network rules and database permissions are unchecked.
- I assumed the app is used in India (IST), based on the coordinates in `server.js:63-64`.
- `QRScannerScreen.js` was reviewed except its style sheet. Vendored third-party model code was only read where your code calls it.
- The unrelated `studyconnect` project and the PDF in `Nginix/` were not audited.
- Python is not installed on this machine, so Flask findings come from reading the code, not running it.
