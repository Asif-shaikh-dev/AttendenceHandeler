const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const AttendTeacher = require("../models/AttendTeacher");
const AttendSession = require("../models/AttendSession");
const AttendLog = require("../models/AttendLog");
const ClassTeacher = require("../models/ClassTeacher");
const email = require("../services/emailService");
const { classHistory, lectureRoster } = require("../services/attendance");
const { finalizeLecture } = require("../services/finalize");
const { getRoster, logIds } = require("../services/classList");
const { signToken } = require("../middleware/auth");
const { parseClassKey, sameClass } = require("../utils/classes");
const { LOCK_MS, isLocked, lockTime } = require("../utils/lock");
const { parseLocation } = require("../utils/location");
const { roleView } = require("../utils/roles");
const { dayOf, academicYearOf } = require("../utils/time");
const qr = require("../utils/qr");
const HttpError = require("../utils/httpError");
const v = require("../utils/validate");

const OPEN_MS = 10 * 60 * 1000;
const DUMMY_HASH = bcrypt.hashSync("no such account", 10);

const currentTeacher = async (req) => {
  const teacher = await AttendTeacher.findById(req.user.id);
  if (!teacher) throw new HttpError(401, "Account not found. Please log in again");
  return teacher;
};

const sameSecret = (given, expected) => {
  const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return Boolean(expected) && crypto.timingSafeEqual(hash(given), hash(expected));
};

// The class the request is about. Refused unless this teacher teaches it.
const requireClass = (teacher, raw) => {
  const wanted = { ...parseClassKey(raw), subject: v.text(raw.subject, "Subject", 50) };
  const own = teacher.classes.find((c) => sameClass(c, wanted));
  if (!own) throw new HttpError(403, "You do not teach this class");
  const { subject, department, year, division } = own;
  return { subject, department, year, division };
};

const requireSession = async (req, teacher, select = "") => {
  const session = await AttendSession.findOne({
    _id: v.objectId(req.params.sessionId, "session"), teacherId: teacher.teacherId,
  }).select(select);
  if (!session) throw new HttpError(404, "Lecture not found");
  return session;
};

const refuseLocked = (session) => {
  if (isLocked(session)) throw new HttpError(409, "The time to change this attendance is over");
};
const refuseFinalized = (session) => {
  refuseLocked(session);
  if (session.finalizedAt) throw new HttpError(409, "This attendance is already final");
};

// ---- Account ----

exports.registerTeacher = async (req, res) => {
  // The college gives this code to teachers. It lives only in the server's .env file.
  if (!sameSecret(req.body.registrationCode, process.env.TEACHER_REGISTRATION_CODE)) {
    throw new HttpError(403, "Wrong registration code");
  }
  const data = {
    name: v.text(req.body.name, "Name"),
    email: v.staffEmail(req.body.email),
    subject: v.text(req.body.subject, "Subject", 50),
    teacherId: v.text(req.body.teacherId, "Teacher ID", 50),
    department: v.text(req.body.department, "Department", 30),
    year: v.text(req.body.year, "Year", 10),
  };
  const password = v.newPassword(req.body.password);

  if (await AttendTeacher.exists({ $or: [{ email: data.email }, { teacherId: data.teacherId }] })) {
    throw new HttpError(409, "Email or teacher ID already registered");
  }
  try {
    await AttendTeacher.create({ ...data, password: await bcrypt.hash(password, 10) });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, "Email or teacher ID already registered");
    throw err;
  }
  res.status(201).json({ message: "Teacher created" });
};

exports.loginTeacher = async (req, res) => {
  const address = v.text(req.body.email, "Email", 200);
  if (typeof req.body.password !== "string") throw new HttpError(400, "Password is required");

  const teacher = await AttendTeacher.findOne({ email: { $in: [address.toLowerCase(), address] } }).select("+password");
  const match = await bcrypt.compare(req.body.password, teacher?.password || DUMMY_HASH);
  if (!teacher || !match) throw new HttpError(401, "Wrong email or password");

  const { password, ...safe } = teacher.toObject();
  res.json({ token: signToken(teacher._id, "teacher"), teacher: safe });
};

// ---- Classes, given by the HOD ----

exports.getClasses = async (req, res) => {
  const teacher = await currentTeacher(req);
  const classTeacherOf = await ClassTeacher.find({ teacher: teacher._id }).select("-_id department year division").lean();
  res.json({ classes: teacher.classes, classTeacherOf, roles: (teacher.roles || []).map(roleView) });
};

// ---- Lectures ----

const stateOf = (session) => {
  if (session.finalizedAt || isLocked(session)) return "final";
  return session.isOpen && session.closesAt > new Date() ? "open" : "closed";
};

const view = (session) => session && {
  sessionId: session._id,
  subject: session.subject,
  department: session.department,
  year: session.year,
  division: session.division,
  date: session.date,
  openedAt: session.openedAt,
  state: stateOf(session),
  editable: !isLocked(session),
  editableUntil: lockTime(session),
  remainingMs: stateOf(session) === "open" ? session.closesAt - Date.now() : 0,
  emails: session.finalizedAt ? {
    configured: email.isConfigured(),
    sending: email.isSending(session._id),
    sent: session.absentEmails.sent,
    pending: session.absentEmails.pending?.length || 0,
    noAccount: session.absentEmails.noAccount,
  } : null,
};

// Today's latest lecture of a class that can still change.
const unfinished = (teacher, lectureClass) =>
  AttendSession.findOne({
    teacherId: teacher.teacherId, ...lectureClass, date: dayOf(), finalizedAt: null,
    openedAt: { $gt: new Date(Date.now() - LOCK_MS) },
  }).sort({ openedAt: -1 });

exports.todaySessions = async (req, res) => {
  const teacher = await currentTeacher(req);
  const sessions = await AttendSession.find({
    teacherId: teacher.teacherId, date: dayOf(), openedAt: { $ne: null },
  }).sort({ openedAt: -1 });
  res.json({ sessions: sessions.map(view) });
};

exports.classOverview = async (req, res) => {
  const teacher = await currentTeacher(req);
  const lectureClass = requireClass(teacher, req.query);
  const [session, roster] = await Promise.all([
    unfinished(teacher, lectureClass),
    getRoster(lectureClass, lectureClass.subject),
  ]);
  res.json({
    session: view(session) || null,
    studentCount: roster.length,
    accountCount: roster.filter((s) => s.studentId).length,
  });
};

// Starts a lecture. "live" lets students mark from their phones for 10 minutes.
// "manual" is marked by the teacher, so it needs no location.
// Continues today's unfinished lecture of the class unless newLecture is true.
exports.startSession = async (req, res) => {
  const teacher = await currentTeacher(req);
  const lectureClass = requireClass(teacher, req.body);
  const live = req.body.mode !== "manual";

  const now = new Date();
  const key = { teacherId: teacher.teacherId, ...lectureClass };
  const open = live ? {
    isOpen: true,
    closesAt: new Date(now.getTime() + OPEN_MS),
    teacherLocation: { ...parseLocation(req.body.location), timestamp: now.getTime() },
    qrSecret: qr.newSecret(),
  } : {};

  await AttendSession.updateMany({ ...key, isOpen: true, closesAt: { $lte: now } }, { isOpen: false });
  let session = await AttendSession.findOne({ ...key, isOpen: true });
  if (session) return res.json({ session: view(session) });

  try {
    const last = req.body.newLecture === true ? null : await unfinished(teacher, lectureClass);
    session = last && await AttendSession.findOneAndUpdate(
      { _id: last._id, finalizedAt: null }, { $set: open }, { returnDocument: "after" });
    session ||= await AttendSession.create({
      ...key, ...open, date: dayOf(now), academicYear: academicYearOf(now), openedAt: now,
    });
  } catch (err) {
    if (err.code !== 11000) throw err;
    session = await AttendSession.findOne({ ...key, isOpen: true }); // double tap
    if (!session) throw err; // an old index still exists: run the migration
  }
  res.json({ session: view(session) });
};

exports.stopSession = async (req, res) => {
  const session = await requireSession(req, await currentTeacher(req));
  refuseFinalized(session);
  session.isOpen = false;
  session.closesAt = new Date();
  await session.save();
  res.json({ session: view(session) });
};

exports.sessionQR = async (req, res) => {
  const session = await requireSession(req, await currentTeacher(req), "+qrSecret");
  if (stateOf(session) !== "open") throw new HttpError(410, "Attendance is closed");
  res.json({ sessionId: session._id, code: qr.currentCode(session), remainingMs: session.closesAt - Date.now() });
};

exports.sessionRoster = async (req, res) => {
  const session = await requireSession(req, await currentTeacher(req));
  const students = await lectureRoster(session);
  res.json({
    session: view(session),
    students: students.map(({ rollNo, name, status, method, studentId }) => (
      { rollNo, name, status, method, hasAccount: Boolean(studentId) })),
  });
};

exports.markManual = async (req, res) => {
  const session = await requireSession(req, await currentTeacher(req));
  refuseLocked(session);
  const marks = req.body.marks;
  if (!Array.isArray(marks) || !marks.length || marks.length > 500) throw new HttpError(400, "Nothing to mark");

  const roster = new Map((await getRoster(session, session.subject)).map((s) => [s.rollNo, s]));
  const sessionId = String(session._id);
  const changes = marks.flatMap((mark) => {
    const student = roster.get(v.rollNo(mark?.rollNo));
    if (!student || typeof mark.present !== "boolean") throw new HttpError(400, "This student is not in the class");
    const ids = logIds(student);
    if (!mark.present) return [{ deleteMany: { filter: { sessionId, studentId: { $in: ids } } } }];
    return [{
      updateOne: {
        // Any earlier mark counts, also one made before the student had an account.
        filter: { sessionId, studentId: { $in: ids } },
        update: { $setOnInsert: {
          studentId: ids[0],
          subject: session.subject, division: session.division, year: session.year, teacherId: session.teacherId,
          attendanceMethod: "manual", timestamp: new Date(),
        } },
        upsert: true,
      },
    }];
  });
  await AttendLog.bulkWrite(changes);
  res.json({ message: "Saved" });
};

// Stops marking from phones and emails the absent students. The teacher can still correct marks until the lock time.
exports.finalizeSession = async (req, res) => {
  const found = await requireSession(req, await currentTeacher(req));
  refuseFinalized(found);
  const result = await finalizeLecture(found._id);
  if (!result) throw new HttpError(409, "This attendance is already final");
  res.json({ session: view(result.session), absentCount: result.absentCount });
};

exports.resendEmails = async (req, res) => {
  const session = await requireSession(req, await currentTeacher(req));
  if (!session.finalizedAt) throw new HttpError(409, "Finalize the attendance first");
  if (!email.isConfigured()) throw new HttpError(503, "Email is not set up on the server");
  email.sendAbsentEmails(session._id);
  res.json({ session: view(session) });
};

// ---- History ----

exports.history = async (req, res) => {
  const teacher = await currentTeacher(req);
  const to = req.query.to ? v.day(req.query.to, "end date") : dayOf();
  const from = req.query.from
    ? v.day(req.query.from, "start date")
    : dayOf(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
  res.json(await classHistory({
    teacherId: teacher.teacherId, lectureClass: requireClass(teacher, req.query), from, to,
  }));
};

