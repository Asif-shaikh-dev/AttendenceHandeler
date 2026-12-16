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
beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  for (const m of [Student, Teacher, Session, Log, Template]) await m.createIndexes();
  face = { status: 200, body: { success: true } };
  faceCalls = [];
  await Template.create({ department: "BSC_CS", year: "FY", division: "A", students: [1, 5, 6].map((r) => ({ name: `S${r}`, rollNo: r })) });
  await Teacher.create({ name: "T", email: "t@x.in", password: hash, subject: "DBMS", teacherId: "T001", department: "BSC_CS", year: "FY" });
  await Student.create({ name: "Asha", email: "a@x.in", password: hash, department: "BSC_CS", year: "FY", division: "A", rollNo: "5" });
  teacher = (await api("POST", "/teachers/login", null, { email: "t@x.in", password: "password1" })).body.token;
  student = (await api("POST", "/students/login", null, { email: "A@x.in", password: "password1" })).body.token;
});

const start = async (extra) =>
  (await api("POST", "/teachers/sessions/start", teacher, { division: "A", location: HERE, ...extra })).body.session;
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
  assert.equal((await api("GET", "/teachers/sessions/current?division=B", teacher)).body.session, null);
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
  await api("GET", "/teachers/sessions/current?division=A", teacher);
  assert.equal(await Session.countDocuments(), 0);
  const first = await start();
  await mark(first.sessionId);
  await api("POST", "/teachers/sessions/stop", teacher, { division: "A" });
  assert.equal((await start()).sessionId, first.sessionId);
  await api("POST", "/teachers/sessions/stop", teacher, { division: "A" });
  assert.notEqual((await start({ newLecture: true })).sessionId, first.sessionId);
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
  const { body } = await api("GET", "/teachers/history?division=A", teacher);
  assert.deepEqual(body.history[0].students.map((s) => [s.rollNo, s.status]), [[1, "A"], [5, "P"], [6, "A"]]);
  assert.deepEqual(body.defaulters.map((d) => d.rollNo), [1, 6]);
  assert.equal((await api("GET", "/teachers/history?division=A&from=bad", teacher)).status, 400);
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

test("teachers need the registration code; the class list accepts each roll once", async () => {
  const reg = (registrationCode) => api("POST", "/teachers/register", null, { registrationCode, name: "U", email: "u@x.in",
    password: "password1", subject: "C", teacherId: "T002", department: "BSC_CS", year: "FY" });
  assert.equal((await reg("nope")).status, 403);
  assert.equal((await reg(undefined)).status, 403);
  assert.equal((await reg("staff-code")).status, 201);
  const add = (rollNo) => api("POST", "/teachers/template-students", teacher, { division: "A", name: "New", rollNo });
  assert.deepEqual([(await add(7)).status, (await add("07")).status], [201, 409]);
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
  assert.ok(!(await db.collection("attendsessions").indexes()).some((i) => i.name.includes("subject")));
  assert.equal((await migrate(db, { log })).changes, 0);
});
