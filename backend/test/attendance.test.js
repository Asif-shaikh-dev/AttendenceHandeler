const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "t".repeat(40);
process.env.INTERNAL_KEY = "k".repeat(40);
process.env.TEACHER_REGISTRATION_CODE = "staff-code";

const app = require("../app");
const { migrate } = require("../scripts/migrate");
const { dayOf, academicYearOf } = require("../utils/time");
const { distanceMeters } = require("../utils/location");
const Student = require("../models/AttendStudent");
const Teacher = require("../models/AttendTeacher");
const Session = require("../models/AttendSession");
const Log = require("../models/AttendLog");
const Template = require("../models/TeacherStudentTemplate");
const Admin = require("../models/AttendAdmin");
const ClassTeacher = require("../models/ClassTeacher");
const { finalizeOverdue } = require("../services/finalize");
const { syncSuperAdmin } = require("../services/superAdmin");
const emailService = require("../services/emailService");
const { parseList, importList } = require("../scripts/import-class-list");

const HERE = { latitude: 18.52, longitude: 73.85, accuracy: 10 };
const PHOTO = "x".repeat(200_000); // bigger than Express's default limit
let mongo, server, faceServer, url, hash;
let face = { status: 200, body: { success: true } };
let faceCalls = [];

const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
const api = async (method, path, token, body) => {
  const res = await fetch(`${url}/api${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri("test"));
  faceServer = http.createServer((req, res) => {
    faceCalls.push({ url: req.url, key: req.headers["x-internal-key"] });
    req.resume().on("end", () => {
      res.writeHead(face.status, { "content-type": "application/json" });
      res.end(JSON.stringify(face.body));
    });
  });
  process.env.FACE_URL = await listen(faceServer);
  server = http.createServer(app);
  url = await listen(server);
  hash = await bcrypt.hash("password1", 4);
});
after(async () => {
  server.close(); faceServer.close();
  await mongoose.disconnect(); await mongo.stop();
});

let teacher, student;
const DBMS = { subject: "DBMS", department: "BSC_CS", year: "FY", division: "A" };
const ENGLISH = { subject: "English", department: "JR_SCIENCE", year: "11", division: "C" };
const q = (o) => new URLSearchParams(o).toString();
beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  for (const m of [Student, Teacher, Session, Log, Template, Admin, ClassTeacher]) await m.createIndexes();
  face = { status: 200, body: { success: true } };
  faceCalls = [];
  await Template.create({ department: "BSC_CS", year: "FY", division: "A", students: [1, 5, 6].map((r) => ({ name: `S${r}`, rollNo: r })) });
  await Teacher.create({ name: "T", email: "t@x.in", password: hash, subject: "DBMS", teacherId: "T001", department: "BSC_CS", year: "FY", classes: [DBMS, ENGLISH] });
  await Student.create({ name: "Asha", email: "a@x.in", password: hash, department: "BSC_CS", year: "FY", division: "A", rollNo: "5" });
  teacher = (await api("POST", "/teachers/login", null, { email: "t@x.in", password: "password1" })).body.token;
  student = (await api("POST", "/students/login", null, { email: "A@x.in", password: "password1" })).body.token;
});

const start = async (extra) =>
  (await api("POST", "/teachers/sessions/start", teacher, { ...DBMS, location: HERE, ...extra })).body.session;
const stop = (id) => api("POST", `/teachers/sessions/${id}/stop`, teacher);
const mark = (sessionId, extra) =>
  api("POST", "/students/face-attendance", student, { sessionId, imageData: PHOTO, location: HERE, ...extra });

test("every private route needs the right login", async () => {
  for (const [m, p] of [["GET", "/students/me"], ["POST", "/students/scan"], ["POST", "/students/face-attendance"],
    ["GET", "/teachers/history"], ["POST", "/teachers/sessions/start"], ["GET", "/sessions/active"]]) {
    assert.equal((await api(m, p)).status, 401, p);
  }
  assert.equal((await api("POST", "/teachers/sessions/start", student, {})).status, 403);
  const forged = jwt.sign({ role: "teacher" }, "wrong", { subject: "x", issuer: "attendify" });
  assert.equal((await api("GET", "/teachers/history", forged)).status, 401);
});

test("face attendance works once, and the server asks the face service", async () => {
  const s = await start();
  assert.equal((await mark(s.sessionId)).status, 200);
  assert.deepEqual(faceCalls, [{ url: "/api/face/verify-attendance", key: "k".repeat(40) }]);
  assert.equal((await mark(s.sessionId)).status, 409);
  assert.equal(await Log.countDocuments(), 1);
});

test("a failed or unavailable face check writes nothing", async () => {
  const s = await start();
  face = { status: 400, body: { success: false, message: "Photo/screen detected" } };
  const r = await mark(s.sessionId);
  assert.deepEqual([r.status, r.body.message], [422, "Photo/screen detected"]);
  face = { status: 500, body: {} };
  assert.equal((await mark(s.sessionId)).status, 503);
  assert.equal(await Log.countDocuments(), 0);
});

test("a poor location reading is accepted, and widens the allowed distance only up to a limit", async () => {
  const at = (metres, accuracy) => ({ location: { ...HERE, latitude: HERE.latitude + metres / 111195, accuracy } });
  let s = await start();
  assert.equal((await mark(s.sessionId, at(450, 10))).status, 403); // 300 + 10 + 10 allowed
  assert.equal((await mark(s.sessionId, at(900, 50000))).status, 403); // a claimed error counts for 300 at most
  assert.equal((await mark(s.sessionId, at(450, 200))).status, 200);
  await stop(s.sessionId);

  s = await start({ newLecture: true, location: { ...HERE, accuracy: 1500 } }); // the teacher is never refused
  assert.equal((await mark(s.sessionId, at(3000, 10))).status, 403);
  assert.equal((await mark(s.sessionId, at(1500, 10))).status, 200);
});

test("fake sessions, distance, missing location and closed sessions are refused", async () => {
  const s = await start();
  assert.equal((await mark("made-up")).status, 400);
  assert.equal((await mark("a".repeat(24))).status, 404);
  assert.equal((await mark(s.sessionId, { location: undefined })).status, 400);
  assert.equal((await mark(s.sessionId, { location: { ...HERE, mocked: true } })).status, 403);
  assert.equal((await mark(s.sessionId, { location: { ...HERE, latitude: 18.53 } })).status, 403);
  await Session.updateOne({}, { closesAt: new Date(Date.now() - 1) });
  assert.equal((await mark(s.sessionId)).status, 410);
  assert.deepEqual((await api("GET", "/sessions/active", student)).body, []);
  assert.equal(await Log.countDocuments(), 0);
});

test("other departments and divisions are kept apart", async () => {
  await Student.create({ name: "B", email: "b@x.in", password: hash, department: "BCOM", year: "FY", division: "A", rollNo: "5" });
  const other = (await api("POST", "/students/login", null, { email: "b@x.in", password: "password1" })).body.token;
  const s = await start();
  assert.deepEqual((await api("GET", "/sessions/active", other)).body, []);
  assert.equal((await api("POST", "/students/face-attendance", other, { sessionId: s.sessionId, imageData: PHOTO, location: HERE })).status, 403);
  assert.equal((await api("GET", "/students/me/attendance-stats", other)).body.overall.totalClasses, 0);
});

test("QR attendance works with the current code only", async () => {
  const s = await start();
  const { body } = await api("GET", `/teachers/sessions/${s.sessionId}/qr`, teacher);
  const scan = (code) => api("POST", "/students/scan", student, { sessionId: s.sessionId, code, location: HERE });
  assert.equal((await scan("wrong")).status, 403);
  assert.equal((await scan({ $ne: null })).status, 403);
  assert.equal((await scan(body.code)).status, 200);
  assert.equal((await api("GET", "/sessions/active", student)).body[0].qrSecret, undefined);
});

test("only opened lectures count, and reopening is not a second lecture", async () => {
  await api("GET", `/teachers/classes/overview?${q(DBMS)}`, teacher);
  assert.equal(await Session.countDocuments(), 0);
  const first = await start();
  await mark(first.sessionId);
  await stop(first.sessionId);
  assert.equal((await start()).sessionId, first.sessionId);
  await stop(first.sessionId);
  const second = await start({ newLecture: true });
  assert.notEqual(second.sessionId, first.sessionId);
  const total = async () => (await api("GET", "/students/me/attendance-stats", student)).body.overall.totalClasses;
  assert.equal(await total(), 1); // still open, so nobody is absent yet
  await stop(second.sessionId);
  const { overall } = (await api("GET", "/students/me/attendance-stats", student)).body;
  assert.deepEqual([overall.attendedClasses, overall.totalClasses, overall.percentage], [1, 2, "50.0"]);
});

test("a double tap opens one lecture", async () => {
  const ids = (await Promise.all([1, 2, 3, 4].map(() => start({ newLecture: true })))).map((s) => s.sessionId);
  assert.equal(new Set(ids).size, 1);
  assert.equal(await Session.countDocuments(), 1);
});

test("last year's lectures do not change this year's percentage", async () => {
  const old = await Session.create({ teacherId: "T001", department: "BSC_CS", year: "FY", division: "A", subject: "DBMS",
    academicYear: "2001-02", openedAt: new Date(0), teacherLocation: HERE });
  const me = await Student.findOne();
  await Log.create({ studentId: String(me._id), sessionId: String(old._id), attendanceMethod: "qr" });
  const { overall } = (await api("GET", "/students/me/attendance-stats", student)).body;
  assert.deepEqual([overall.totalClasses, overall.attendedClasses, overall.isDefaulter], [0, 0, false]);
});

test("history is newest first, has the full class, and uses the 75% rule", async () => {
  await mark((await start()).sessionId);
  const { body } = await api("GET", `/teachers/history?${q(DBMS)}`, teacher);
  assert.deepEqual(body.history[0].students.map((s) => [s.rollNo, s.status]), [[1, "A"], [5, "P"], [6, "A"]]);
  assert.deepEqual(body.defaulters.map((d) => d.rollNo), [1, 6]);
  assert.equal((await api("GET", `/teachers/history?${q(DBMS)}&from=bad`, teacher)).status, 400);
});

test("registration treats 5 and 05 as one roll number and email as unique", async () => {
  const reg = (o) => api("POST", "/students/register", null, { name: "N", email: "n@x.in", password: "password1",
    department: "BSC_CS", year: "FY", division: "A", rollNo: "6", ...o });
  assert.equal((await reg({ rollNo: "05" })).status, 409);
  assert.equal((await reg({ email: "A@X.in" })).status, 409);
  assert.equal((await reg({ rollNo: "99" })).status, 400);
  assert.equal((await reg({ password: "short" })).status, 400);
  assert.equal((await reg({ rollNo: "06" })).status, 201);
  assert.equal((await Student.findOne({ email: "n@x.in" })).rollNo, "6");
});

test("teachers need the registration code and a college email", async () => {
  const reg = (registrationCode, email = "uma.shah@mce.com") => api("POST", "/teachers/register", null, { registrationCode, name: "U", email,
    password: "password1", subject: "C", teacherId: "T002", department: "BSC_CS", year: "FY" });
  assert.equal((await reg("nope")).status, 403);
  assert.equal((await reg(undefined)).status, 403);
  for (const bad of ["uma@mce.com", "uma.shah@gmail.com", "uma.shah@mce.com.evil.in"]) {
    assert.equal((await reg("staff-code", bad)).status, 400, bad);
  }
  assert.equal((await reg("staff-code", "Uma.Shah@mce.com")).status, 201);
});

test("no password hash leaves the server and login resists injection", async () => {
  const login = await api("POST", "/students/login", null, { email: "a@x.in", password: "password1" });
  const me = await api("GET", "/students/me", student);
  assert.ok(!JSON.stringify([login.body, me.body]).includes("$2"));
  assert.equal((await api("POST", "/students/login", null, { email: { $ne: null }, password: "password1" })).status, 400);
  const wrong = await api("POST", "/students/login", null, { email: "a@x.in", password: "bad" });
  const unknown = await api("POST", "/students/login", null, { email: "zz@x.in", password: "bad" });
  assert.deepEqual(wrong, unknown);
  assert.equal((await api("POST", "/students/login")).status, 400);
});

test("dates use Indian time", () => {
  const d = new Date("2026-05-31T19:00:00Z"); // 00:30 on 1 June in India
  assert.deepEqual([dayOf(d), academicYearOf(d), academicYearOf(new Date("2026-05-31T10:00:00Z"))], ["2026-06-01", "2026-27", "2025-26"]);
  const metres = distanceMeters(HERE, { ...HERE, latitude: 18.521 });
  assert.ok(metres > 110 && metres < 112);
});

test("migration previews safely, then repairs old data", async () => {
  const db = mongoose.connection.db;
  for (const c of ["attendstudents", "attendteachers", "attendsessions"]) await db.collection(c).drop();
  const sid = (await db.collection("attendstudents").insertOne({ email: "Old@X.in", rollNo: "05", department: "BSC_CS", year: "FY", division: "A" })).insertedId;
  await db.collection("attendteachers").insertMany([{ teacherId: "T1", email: "t1@x.in" }, { teacherId: "T2", email: "t2@x.in" }]);
  await db.collection("attendsessions").createIndex({ teacherId: 1, division: 1, subject: 1, date: 1, year: 1 }, { unique: true });
  const made = await db.collection("attendsessions").insertMany([
    { teacherId: "T1", division: "A", subject: "X", date: "2026-03-01", year: "FY" },
    { teacherId: "T1", division: "A", subject: "X", date: "2026-03-02", year: "FY" }]);
  await db.collection("attendlogs").insertOne({ studentId: String(sid), sessionId: String(made.insertedIds[0]), timestamp: new Date("2026-03-01T05:00:00Z") });

  const log = () => {};
  const preview = await migrate(db, { log });
  assert.equal(preview.conflicts.length, 1); // T2 has no department
  assert.equal((await db.collection("attendstudents").findOne()).rollNo, "05");

  const done = await migrate(db, { apply: true, departments: { T2: "BCOM" }, log });
  assert.equal(done.conflicts.length, 0);
  const s = await db.collection("attendstudents").findOne();
  assert.deepEqual([s.email, s.rollNo], ["old@x.in", "5"]);
  const [held, unused] = await db.collection("attendsessions").find().sort({ date: 1 }).toArray();
  assert.deepEqual([held.department, held.academicYear, held.openedAt.toISOString()], ["BSC_CS", "2025-26", "2026-03-01T05:00:00.000Z"]);
  assert.equal(unused.openedAt, null);
  assert.equal((await db.collection("attendteachers").findOne({ teacherId: "T2" })).department, "BCOM");
  assert.deepEqual((await db.collection("attendteachers").findOne({ teacherId: "T1" })).classes,
    [{ subject: "X", department: "BSC_CS", year: "FY", division: "A" }]);
  assert.ok(!(await db.collection("attendsessions").indexes()).some((i) => i.name.includes("subject")));
  assert.equal((await migrate(db, { log })).changes, 0);
});

// ---- Classes, manual attendance, finalizing and emails ----

const roster = async (id) => (await api("GET", `/teachers/sessions/${id}/roster`, teacher)).body.students;
const manual = (id, marks) => api("POST", `/teachers/sessions/${id}/manual`, teacher, { marks });
const finalize = (id, token = teacher) => api("POST", `/teachers/sessions/${id}/finalize`, token);
const until = async (check) => {
  for (let i = 0; i < 100; i += 1) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail("timed out");
};
const withMail = async (sendMail, run) => {
  const names = { SMTP_HOST: "x", SMTP_USER: "x", SMTP_PASS: "x", SENDER_EMAIL: "college@x.in" };
  Object.assign(process.env, names);
  emailService.useTransporter({ sendMail });
  try { await run(); } finally {
    for (const n of Object.keys(names)) delete process.env[n];
    emailService.useTransporter(null);
  }
};

test("a teacher can only open classes they teach", async () => {
  const wrong = { ...DBMS, division: "B" };
  assert.equal((await api("POST", "/teachers/sessions/start", teacher, { ...wrong, location: HERE })).status, 403);
  assert.equal((await api("GET", `/teachers/classes/overview?${q(wrong)}`, teacher)).status, 403);
  assert.equal((await api("GET", `/teachers/history?${q(wrong)}`, teacher)).status, 403);
  assert.equal(await Session.countDocuments(), 0);
  assert.equal((await api("POST", "/teachers/classes", teacher, wrong)).status, 404); // only the HOD gives classes
});

test("two classes with the same division can be open together", async () => {
  await Teacher.updateOne({ teacherId: "T001" }, { $push: { classes: { ...DBMS, year: "SY" } } });
  const a = await start();
  const b = await start({ year: "SY" });
  assert.notEqual(a.sessionId, b.sessionId);
  assert.equal((await api("GET", "/teachers/sessions/today", teacher)).body.sessions.length, 2);
});

test("another teacher cannot touch my lecture", async () => {
  await Teacher.create({ name: "O", email: "o@x.in", password: hash, subject: "C", teacherId: "T9", year: "FY", classes: [DBMS] });
  const other = (await api("POST", "/teachers/login", null, { email: "o@x.in", password: "password1" })).body.token;
  const s = await start();
  for (const [m, p] of [["GET", "roster"], ["GET", "qr"], ["POST", "stop"], ["POST", "finalize"], ["POST", "manual"]]) {
    assert.equal((await api(m, `/teachers/sessions/${s.sessionId}/${p}`, other)).status, 404, p);
  }
});

test("a teacher can mark any class by hand, without a location", async () => {
  const senior = await api("POST", "/teachers/sessions/start", teacher, { ...DBMS, mode: "manual" });
  assert.equal(senior.status, 200);
  await manual(senior.body.session.sessionId, [{ rollNo: 5, present: true }]);
  assert.equal((await api("GET", "/students/me/attendance-stats", student)).body.overall.attendedClasses, 1);
  await Log.deleteMany({});

  await Template.create({ department: "JR_SCIENCE", year: "11", division: "C", students: [{ name: "X", rollNo: 1 }, { name: "Y", rollNo: 2 }] });
  const { session } = (await api("POST", "/teachers/sessions/start", teacher, { ...ENGLISH, mode: "manual" })).body;
  assert.equal(session.state, "closed"); // phones cannot mark
  assert.equal((await manual(session.sessionId, [{ rollNo: 99, present: true }])).status, 400);
  await manual(session.sessionId, [{ rollNo: 1, present: true }, { rollNo: 2, present: true }]);
  await manual(session.sessionId, [{ rollNo: 1, present: true }, { rollNo: 2, present: false }]);
  assert.deepEqual((await roster(session.sessionId)).map((s) => [s.rollNo, s.status]), [[1, "P"], [2, "A"]]);
  assert.equal(await Log.countDocuments(), 1);
});

test("a student marked by hand before registering keeps that attendance", async () => {
  await Template.create({ department: "JR_SCIENCE", year: "11", division: "C", students: [{ name: "X", rollNo: 1 }] });
  const { session } = (await api("POST", "/teachers/sessions/start", teacher, { ...ENGLISH, mode: "manual" })).body;
  await manual(session.sessionId, [{ rollNo: 1, present: true }]);
  await Student.create({ name: "X", email: "x@x.in", password: hash, department: "JR_SCIENCE", year: "11", division: "C", rollNo: "1" });
  const token = (await api("POST", "/students/login", null, { email: "x@x.in", password: "password1" })).body.token;
  assert.equal((await api("GET", "/students/me/attendance-stats", token)).body.overall.attendedClasses, 1);
  assert.equal((await roster(session.sessionId))[0].status, "P");
});

test("finalizing locks the lecture and emails each absent student once", async () => {
  await Student.create({ name: "<b>Ravi</b>", email: "r@x.in", password: hash, department: "BSC_CS", year: "FY", division: "A", rollNo: "6" });
  const sent = [];
  await withMail(async (m) => { sent.push(m); }, async () => {
    const s = await start();
    await mark(s.sessionId);
    const results = await Promise.all([finalize(s.sessionId), finalize(s.sessionId)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(results.find((r) => r.status === 200).body.absentCount, 2); // rolls 1 and 6
    await until(async () => (await Session.findOne()).absentEmails.sent === 1);
    assert.deepEqual(sent.map((m) => m.to), ["r@x.in"]); // roll 5 was present, roll 1 has no account
    assert.ok(!sent[0].html.includes("<b>Ravi"));
    assert.equal((await Session.findOne()).absentEmails.noAccount, 1);

    assert.equal((await mark(s.sessionId)).status, 410);
    assert.equal((await stop(s.sessionId)).status, 409);
    assert.notEqual((await start()).sessionId, s.sessionId); // the next one is a new lecture
  });
});

test("failed emails stay pending and can be sent again", async () => {
  let broken = true;
  const sent = [];
  await withMail(async (m) => { if (broken) throw new Error("smtp down"); sent.push(m.to); }, async () => {
    const s = await start();
    await finalize(s.sessionId);
    await until(() => !emailService.isSending(s.sessionId));
    assert.equal((await Session.findOne()).absentEmails.pending.length, 1);
    broken = false;
    await api("POST", `/teachers/sessions/${s.sessionId}/resend-emails`, teacher);
    await until(() => sent.length === 1);
    await until(() => !emailService.isSending(s.sessionId));
    await api("POST", `/teachers/sessions/${s.sessionId}/resend-emails`, teacher);
    await until(() => !emailService.isSending(s.sessionId));
    assert.deepEqual(sent, ["a@x.in"]);
  });
});

test("students only see and attend the subjects they chose", async () => {
  await Template.updateOne({ year: "FY", "students.rollNo": 5 }, { $set: { "students.$.subjects": ["Maths"] } });
  const s = await start();
  assert.deepEqual((await api("GET", "/sessions/active", student)).body, []);
  assert.equal((await mark(s.sessionId)).status, 403);
  assert.deepEqual((await roster(s.sessionId)).map((r) => r.rollNo), [1, 6]);
  await stop(s.sessionId);
  assert.equal((await api("GET", "/students/me/attendance-stats", student)).body.overall.totalClasses, 0);
  const me = (await api("GET", "/students/me", student)).body;
  assert.deepEqual([me.subjects, me.subjectsFromAdmission], [[{ name: "Maths", teacher: "" }], true]);
});

test("the calendar shows each lecture of the month", async () => {
  const s = await start();
  const month = dayOf().slice(0, 7);
  const day = async () => (await api("GET", `/students/me/calendar?month=${month}`, student)).body.days[dayOf()];
  assert.deepEqual((await day()).map((l) => l.status), ["open"]);
  await mark(s.sessionId);
  assert.deepEqual((await day()).map((l) => [l.subject, l.teacherName, l.status]), [["DBMS", "T", "present"]]);
  await stop(s.sessionId);
  await stop((await start({ newLecture: true })).sessionId);
  assert.deepEqual((await day()).map((l) => l.status), ["present", "absent"]);
  assert.equal((await api("GET", "/students/me/calendar?month=2026-13", student)).status, 400);
});

test("a class list import keeps earlier students and their subjects", async () => {
  const key = { department: "BSC_CS", year: "FY", division: "A" };
  const rows = parseList('rollNo,name,subjects\n5,"Khan, Asha","Java; Security"\n7,New Student,\n');
  assert.deepEqual(await importList(key, rows, false), { added: 1, updated: 1 });
  assert.equal((await Template.findOne(key)).students.length, 3);
  await importList(key, rows, true);
  await importList(key, parseList("5,Asha Khan,"), true);
  const { students } = await Template.findOne(key).lean();
  assert.deepEqual(students.map((s) => s.rollNo), [1, 5, 6, 7]);
  assert.deepEqual([students[1].name, students[1].subjects], ["Asha Khan", ["Java", "Security"]]);
  assert.throws(() => parseList("5,A,\n05,B,"));
});

// ---- Changing attendance later ----

const hoursAgo = (h) => new Date(Date.now() - h * 60 * 60 * 1000);

test("final attendance can be corrected for 5 hours, then it is fixed", async () => {
  const s = await start();
  await finalize(s.sessionId);
  assert.equal((await manual(s.sessionId, [{ rollNo: 5, present: true }])).status, 200);
  assert.equal((await roster(s.sessionId)).find((r) => r.rollNo === 5).status, "P");

  await Session.updateOne({}, { openedAt: hoursAgo(5.1) });
  assert.equal((await manual(s.sessionId, [{ rollNo: 5, present: false }])).status, 409);
  const { session } = (await api("GET", `/teachers/sessions/${s.sessionId}/roster`, teacher)).body;
  assert.deepEqual([session.state, session.editable], ["final", false]);
});

test("forgotten lectures finalize themselves; empty and old ones send no email", async () => {
  await Student.create({ name: "Ravi", email: "r@x.in", password: hash, department: "BSC_CS", year: "FY", division: "A", rollNo: "6" });
  const sent = [];
  await withMail(async (m) => { sent.push(m.to); }, async () => {
    const attended = await start();
    await mark(attended.sessionId);
    await Session.updateOne({ _id: attended.sessionId }, { openedAt: hoursAgo(6), isOpen: false });
    const empty = await start();
    await Session.updateOne({ _id: empty.sessionId }, { openedAt: hoursAgo(6), isOpen: false });
    const old = await start();
    await Session.updateOne({ _id: old.sessionId }, { openedAt: hoursAgo(50), isOpen: false });
    const recent = await start();

    await finalizeOverdue();
    await until(async () => (await Session.findById(attended.sessionId)).absentEmails.sent === 1);
    assert.deepEqual(sent, ["r@x.in"]);
    const isFinal = async (x) => Boolean((await Session.findById(x.sessionId)).finalizedAt);
    assert.deepEqual([await isFinal(empty), await isFinal(old), await isFinal(recent)], [true, false, false]);
  });
});

test("a student corrected before the email goes out is not emailed", async () => {
  const s = await start();
  await finalize(s.sessionId); // email is not set up yet, so it waits
  await manual(s.sessionId, [{ rollNo: 5, present: true }]);
  const sent = [];
  await withMail(async (m) => { sent.push(m.to); }, async () => {
    await api("POST", `/teachers/sessions/${s.sessionId}/resend-emails`, teacher);
    await until(() => !emailService.isSending(s.sessionId));
    assert.deepEqual([sent, (await Session.findOne()).absentEmails.pending.length], [[], 0]);
  });
});

// ---- Super admin, HOD and class teacher ----

const login = async (email, password, role) => (await api("POST", "/admin/login", null, { email, password, role })).body.token;
const makeHod = async () => {
  Object.assign(process.env, { SUPER_ADMIN_EMAIL: "Boss@x.in", SUPER_ADMIN_PASSWORD: "boss-pass-1" });
  await syncSuperAdmin();
  await syncSuperAdmin();
  const boss = await login("boss@x.in", "boss-pass-1", "superadmin");
  const added = await api("POST", "/admin/hods", boss, { name: "H", email: "h.od@mce.com", password: "hod-pass-1", department: "BSC_CS" });
  assert.equal(added.status, 201);
  return { boss, hod: await login("h.od@mce.com", "hod-pass-1", "hod") };
};

test("each admin login only does its own work", async () => {
  const { boss, hod } = await makeHod();
  assert.equal(await Admin.countDocuments({ role: "superadmin" }), 1);
  assert.equal(await login("h.od@mce.com", "hod-pass-1", "superadmin"), undefined);
  for (const [m, p, ok] of [["GET", "/admin/hods", boss], ["GET", "/admin/teachers", hod], ["GET", "/admin/lectures", hod]]) {
    assert.equal((await api(m, p)).status, 401, p);
    for (const token of [boss, hod, teacher, student]) {
      assert.equal((await api(m, p, token)).status, token === ok ? 200 : 403, p);
    }
  }
  const { hods } = (await api("GET", "/admin/hods", boss)).body;
  assert.ok(!JSON.stringify(hods).includes("$2"));
  await api("DELETE", `/admin/hods/${hods[0]._id}`, boss);
  assert.equal((await api("GET", "/admin/teachers", hod)).status, 401); // removed HODs are locked out at once
});

test("an HOD adds a teacher and gives classes in the own department only", async () => {
  const { hod } = await makeHod();
  const { id } = (await api("POST", "/admin/teachers", hod, { name: "New", email: "new.one@mce.com", password: "teach-pass-1" })).body;
  const give = (o) => api("POST", `/admin/teachers/${id}/classes`, hod, { subject: "dbms", year: "SY", division: "B", ...o });
  assert.equal((await give({ department: "BCOM" })).status, 201); // the department sent is ignored
  assert.equal((await give()).status, 409);
  assert.equal((await give({ year: "11" })).status, 400);

  const token = (await api("POST", "/teachers/login", null, { email: "new.one@mce.com", password: "teach-pass-1" })).body.token;
  const mine = { subject: "DBMS", department: "BSC_CS", year: "SY", division: "B" };
  assert.deepEqual((await api("GET", "/teachers/classes", token)).body.classes, [mine]);
  assert.equal((await api("POST", "/teachers/sessions/start", token, { ...mine, mode: "manual" })).status, 200);
  assert.equal((await api("DELETE", `/admin/teachers/${id}`, hod)).status, 409); // has taken a lecture
  await api("POST", `/admin/teachers/${id}/classes/remove`, hod, mine);
  assert.deepEqual((await api("GET", "/teachers/classes", token)).body.classes, []);

  const other = await Teacher.create({ name: "O", email: "o@x.in", password: hash, teacherId: "T9", department: "BCOM" });
  assert.equal((await api("POST", `/admin/teachers/${other._id}/password`, hod, { password: "new-pass-12" })).status, 403);
});

test("only the class teacher manages students", async () => {
  const { hod } = await makeHod();
  const key = { department: "BSC_CS", year: "FY", division: "A" };
  const add = (rollNo) => api("POST", "/teachers/students", teacher, { ...key, name: "New", rollNo, subjects: ["DBMS"] });
  assert.equal((await add(7)).status, 403);
  const { _id } = await Teacher.findOne({ teacherId: "T001" });
  await api("POST", "/admin/class-teacher", hod, { year: "FY", division: "A", teacherId: String(_id) });
  assert.deepEqual((await api("GET", "/teachers/classes", teacher)).body.classTeacherOf, [key]);
  assert.deepEqual([(await add(7)).status, (await add("07")).status], [201, 409]);

  await api("POST", "/teachers/students/update", teacher, { ...key, rollNo: 7, name: "Newer", subjects: [] });
  const list = async () => (await api("GET", `/teachers/students?${q(key)}`, teacher)).body.students;
  assert.deepEqual((await list()).map((s) => [s.rollNo, s.name, s.accountName]),
    [[1, "S1", null], [5, "S5", "Asha"], [6, "S6", null], [7, "Newer", null]]);

  const s = await start();
  await manual(s.sessionId, [{ rollNo: 5, present: true }]);
  assert.equal((await api("POST", "/teachers/students/remove-account", teacher, { ...key, rollNo: 5 })).status, 200);
  assert.equal((await api("GET", "/students/me", student)).status, 401);
  assert.equal((await roster(s.sessionId)).find((r) => r.rollNo === 5).status, "P"); // the teacher's mark stays
  await api("POST", "/teachers/students/remove", teacher, { ...key, rollNo: 5 });
  assert.deepEqual((await list()).map((x) => x.rollNo), [1, 6, 7]);
});

test("the HOD graph counts present students per lecture", async () => {
  const { hod } = await makeHod();
  await mark((await start()).sessionId);
  const { lectures } = (await api("GET", "/admin/lectures?days=7", hod)).body;
  assert.deepEqual(lectures.map((l) => [l.subject, l.teacherName, l.present, l.total]), [["DBMS", "T", 1, 3]]);
});

test("the student report lists each absence, with streaks and day counts", async () => {
  const first = await start();
  await mark(first.sessionId);
  await stop(first.sessionId);
  const second = await start({ newLecture: true });
  await stop(second.sessionId);

  const { status, body } = await api("GET", "/students/me/report", student);
  assert.equal(status, 200);
  assert.deepEqual([body.overall.attendedClasses, body.overall.totalClasses, body.absentCount], [1, 2, 1]);
  assert.deepEqual(body.absences.map((a) => [a.subject, a.teacherName]), [["DBMS", "T"]]);
  assert.deepEqual(body.streaks, { current: 0, best: 1, worstAbsentRun: 1 });
  assert.deepEqual([body.days.fullyAbsent, body.days.partlyAbsent], [[], 1]);
  assert.equal(body.subjects[0].absent, 1);
  assert.equal(body.months.length, 1);
  assert.equal((await api("GET", "/students/me/report", teacher)).status, 403);
});

test("a teacher finds students by roll number or name in their own classes only", async () => {
  const search = async (token, text) => (await api("GET", `/teachers/search?${q({ q: text })}`, token)).body;
  const byRoll = await search(teacher, "5");
  assert.deepEqual(byRoll.results.map((r) => [r.department, r.year, r.division, r.rollNo, r.name, r.hasAccount, r.reason]),
    [["BSC_CS", "FY", "A", 5, "S5", true, "teaches"]]);
  assert.deepEqual((await search(teacher, "s6")).results.map((r) => r.rollNo), [6]);
  assert.deepEqual((await search(teacher, ".*")).results, []); // no regular expressions from the user
  assert.equal((await api("GET", "/teachers/search", teacher)).status, 400);

  await mark((await start()).sessionId);
  const detail = await api("GET", `/teachers/student?${q({ department: "BSC_CS", year: "FY", division: "A", rollNo: 5 })}`, teacher);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.mySubjects, ["DBMS"]);
  assert.equal(detail.body.student.email, "a@x.in");
  const noAccount = await api("GET", `/teachers/student?${q({ department: "BSC_CS", year: "FY", division: "A", rollNo: 6 })}`, teacher);
  assert.deepEqual([noAccount.status, noAccount.body.student.hasAccount], [200, false]);
  assert.equal((await api("GET", `/teachers/student?${q({ department: "BCOM", year: "FY", division: "A", rollNo: 5 })}`, teacher)).status, 403);
  assert.equal((await api("GET", `/teachers/student?${q({ department: "BSC_CS", year: "FY", division: "A", rollNo: 99 })}`, teacher)).status, 404);
});

test("an HOD types several subjects and gives them in several divisions at once", async () => {
  const { hod } = await makeHod();
  const { id } = (await api("POST", "/admin/teachers", hod, { name: "New", email: "new.one@mce.com", password: "teach-pass-1" })).body;
  const token = (await api("POST", "/teachers/login", null, { email: "new.one@mce.com", password: "teach-pass-1" })).body.token;
  assert.deepEqual((await api("GET", "/teachers/search?q=5", token)).body.results, []); // no classes, nobody to find

  const give = (body) => api("POST", `/admin/teachers/${id}/classes`, hod, body);
  const many = await give({ subjects: ["Java", "python", "java"], year: "SY", divisions: ["A", "B"] });
  assert.deepEqual([many.status, many.body.added], [201, 4]);
  assert.equal((await give({ subjects: ["Java"], year: "SY", divisions: ["A"] })).status, 409);
  assert.equal((await give({ subjects: [], year: "SY", divisions: ["A"] })).status, 400);
  assert.equal((await api("GET", "/teachers/classes", token)).body.classes.length, 4);
  assert.equal((await api("POST", `/admin/teachers/${id}/roles`, hod, { roles: ["lab"] })).status, 404); // no extra roles
});

test("the super admin adds departments and renames HODs", async () => {
  const { boss, hod } = await makeHod();
  const add = (body, token = boss) => api("POST", "/admin/departments", token, body);
  assert.equal((await add({ name: "BSc IT", level: "senior" }, hod)).status, 403);
  assert.equal((await add({ name: "BSc IT", level: "college" })).status, 400);
  const added = await add({ name: "BSc IT", level: "senior" });
  assert.deepEqual([added.status, added.body.code], [201, "BSC_IT"]);
  assert.equal((await add({ name: "bsc it", level: "junior" })).status, 409);
  assert.equal((await add({ name: "bsc cs", level: "senior" })).status, 409); // a built-in one

  const listed = (await api("GET", "/departments")).body.departments.find((d) => d.code === "BSC_IT");
  assert.deepEqual([listed.name, listed.builtIn, listed.years], ["BSc IT", false, ["FY", "SY", "TY"]]);

  // The new department works like the built-in ones.
  const itHod = await api("POST", "/admin/hods", boss, { name: "I", email: "i.t@mce.com", password: "hod-pass-1", department: "BSC_IT" });
  assert.equal(itHod.status, 201);
  assert.equal((await api("DELETE", "/admin/departments/BSC_IT", boss)).status, 409); // it has an HOD
  assert.equal((await api("DELETE", "/admin/departments/BSC_CS", boss)).status, 404); // built in

  const { hods } = (await api("GET", "/admin/hods", boss)).body;
  const it = hods.find((h) => h.department === "BSC_IT");
  assert.equal((await api("POST", `/admin/hods/${it._id}`, boss, { name: "" })).status, 400);
  assert.equal((await api("POST", `/admin/hods/${it._id}`, hod, { name: "X" })).status, 403);
  assert.equal((await api("POST", `/admin/hods/${it._id}`, boss, { name: "Irfan T" })).status, 200);
  assert.equal((await Admin.findById(it._id)).name, "Irfan T");
  assert.equal((await api("DELETE", `/admin/hods/${it._id}`, boss)).status, 200);
  assert.equal((await api("DELETE", "/admin/departments/BSC_IT", boss)).status, 200);
  assert.equal((await api("POST", "/admin/hods", boss, { name: "I", email: "i.t@mce.com", password: "hod-pass-1", department: "BSC_IT" })).status, 400);
});

test("the super admin sees the attendance of each department", async () => {
  const { boss, hod } = await makeHod();
  const get = async (query = "") => {
    const { departments } = (await api("GET", `/admin/attendance${query}`, boss)).body;
    return departments.find((d) => d.department === "BSC_CS");
  };
  for (const token of [hod, teacher, student]) assert.equal((await api("GET", "/admin/attendance", token)).status, 403);
  assert.equal((await api("GET", "/admin/attendance")).status, 401);

  const first = await start();
  await mark(first.sessionId);
  assert.deepEqual([(await get()).percentage, (await get()).lectures], [null, 0]); // still open
  await stop(first.sessionId);

  // Asha was the only one of three students who came.
  const cs = await get();
  assert.deepEqual([cs.percentage, cs.lectures, cs.students, cs.below], ["33.3", 1, 3, 2]);
  assert.deepEqual(cs.classes, [{ year: "FY", division: "A", percentage: "33.3", lectures: 1, students: 3, below: 2 }]);

  // A student who did not choose the subject is not counted, and roll-number marks are.
  await Template.updateOne({ department: "BSC_CS", "students.rollNo": 6 }, { $set: { "students.$.subjects": ["Java"] } });
  await Log.create({ studentId: "roll:1", sessionId: String(first.sessionId), attendanceMethod: "manual" });
  assert.deepEqual([(await get()).percentage, (await get()).students, (await get()).below], ["100.0", 2, 0]);

  // An older lecture counts for the year it was held in, not for the last days.
  await Session.create({ ...DBMS, teacherId: "T001", date: "2001-07-01", academicYear: academicYearOf(), openedAt: new Date(0), closesAt: new Date(0) });
  await Session.create({ ...DBMS, teacherId: "T001", date: "2001-07-01", academicYear: "2001-02", openedAt: new Date(0), closesAt: new Date(0) });
  assert.deepEqual([(await get()).percentage, (await get()).lectures], ["50.0", 2]);
  assert.deepEqual([(await get("?days=7")).percentage, (await get("?days=7")).lectures], ["100.0", 1]);

  const { departments } = (await api("GET", "/admin/attendance", boss)).body;
  assert.deepEqual(departments.find((d) => d.department === "BCOM"), { department: "BCOM", percentage: null, lectures: 0, students: 0, below: 0, classes: [] });
});

test("the super admin runs a load test on the face servers", async () => {
  const { boss, hod } = await makeHod();
  const start = (body, token = boss) => api("POST", "/admin/load-test", token, body);
  const finished = async () => {
    for (let i = 0; i < 100; i++) {
      const { test } = (await api("GET", "/admin/load-test", boss)).body;
      if (!test.running) return test;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the load test did not finish");
  };
  assert.equal((await start({ students: 5, atOnce: 2 }, hod)).status, 403);
  assert.equal((await api("GET", "/admin/load-test", teacher)).status, 403);
  for (const body of [{}, { students: 501, atOnce: 1 }, { students: 5, atOnce: 6 }, { students: "5", atOnce: 1 }, { students: 200, atOnce: 101 }]) {
    assert.equal((await start(body)).status, 400);
  }
  assert.equal(faceCalls.length, 0);

  assert.equal((await start({ students: 40, atOnce: 4 })).status, 202);
  assert.equal((await start({ students: 5, atOnce: 1 })).status, 409); // one at a time
  const { result, error } = await finished();
  assert.deepEqual([error, result.done, result.successful, result.servers.map((s) => s.requests)], ["", 40, 40, [40]]);
  assert.ok(faceCalls.length === 41 && faceCalls.every((c) => c.url === "/api/face/check-liveness")); // one to check first
  assert.equal(await Log.countDocuments(), 0);

  face = { status: 403, body: { message: "Forbidden" } };
  await start({ students: 5, atOnce: 1 });
  const failed = await finished();
  assert.deepEqual([failed.result, failed.error], [null, "The face servers did not accept the test: 403 Forbidden"]);
});

test("the server and the app know the same looks", () => {
  const themes = require("fs").readFileSync(require("path").join(__dirname, "../../frontend/theme/themes.js"), "utf8");
  const names = [...themes.slice(themes.indexOf("export const LOOKS")).matchAll(/^  (\w+): look\(/gm)].map((m) => m[1]);
  assert.deepEqual(names, require("../services/look").LOOKS);
});

test("the super admin changes the look of the app for everyone", async () => {
  const { boss, hod } = await makeHod();
  const shown = async () => (await fetch(`${url}/api/departments`)).headers.get("x-app-look"); // no login needed
  assert.equal(await shown(), "classic");
  assert.equal((await api("POST", "/admin/look", hod, { look: "night" })).status, 403);
  assert.equal((await api("POST", "/admin/look", teacher, { look: "night" })).status, 403);
  assert.equal((await api("POST", "/admin/look", boss, { look: "sparkly" })).status, 400);
  assert.equal((await api("POST", "/admin/look", boss, { look: { $ne: "" } })).status, 400);
  assert.equal(await shown(), "classic");
  assert.equal((await api("POST", "/admin/look", boss, { look: "night" })).status, 200);
  assert.equal(await shown(), "night");
  assert.equal((await mongoose.connection.collection("settings").findOne({ _id: "app" })).look, "night");
  await api("POST", "/admin/look", boss, { look: "classic" });
});

test("the teacher dashboard sums up the year for each class", async () => {
  const s = await start();
  await mark(s.sessionId);
  await stop(s.sessionId);
  const { status, body } = await api("GET", "/teachers/dashboard", teacher);
  assert.equal(status, 200);
  assert.deepEqual([body.totals.lectures, body.totals.today, body.totals.classes, body.totals.subjects], [1, 1, 2, 2]);
  const dbms = body.classes.find((c) => c.subject === "DBMS");
  assert.deepEqual([dbms.lectures, dbms.studentCount, dbms.defaulters.map((d) => d.rollNo)], [1, 3, [1, 6]]);
  assert.equal(body.classes.find((c) => c.subject === "English").average, null);
});
