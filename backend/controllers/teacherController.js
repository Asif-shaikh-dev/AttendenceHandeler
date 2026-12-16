const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const AttendTeacher = require("../models/AttendTeacher");
const AttendSession = require("../models/AttendSession");
const AttendStudent = require("../models/AttendStudent");
const Template = require("../models/TeacherStudentTemplate");
const face = require("../services/faceService");
const { teacherHistory } = require("../services/attendance");
const { signToken } = require("../middleware/auth");
const { parseLocation } = require("../utils/location");
const { dayOf, academicYearOf } = require("../utils/time");
const qr = require("../utils/qr");
const HttpError = require("../utils/httpError");
const v = require("../utils/validate");

const OPEN_MS = 10 * 60 * 1000;
const DUMMY_HASH = bcrypt.hashSync("no such account", 10);

const currentTeacher = async (req) => {
  const teacher = await AttendTeacher.findById(req.user.id);
  if (!teacher) throw new HttpError(401, "Account not found. Please log in again");
  if (!teacher.department) {
    throw new HttpError(409, "Your account has no department yet. Ask the administrator to set it");
  }
  return teacher;
};

const sameSecret = (given, expected) => {
  const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return Boolean(expected) && crypto.timingSafeEqual(hash(given), hash(expected));
};

exports.registerTeacher = async (req, res) => {
  // The college gives this code to teachers. It lives only in the server's .env file.
  if (!sameSecret(req.body.registrationCode, process.env.TEACHER_REGISTRATION_CODE)) {
    throw new HttpError(403, "Wrong registration code");
  }
  const data = {
    name: v.text(req.body.name, "Name"),
    email: v.email(req.body.email),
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
  const email = v.text(req.body.email, "Email", 200);
  if (typeof req.body.password !== "string") throw new HttpError(400, "Password is required");

  const teacher = await AttendTeacher.findOne({ email: { $in: [email.toLowerCase(), email] } }).select("+password");
  const match = await bcrypt.compare(req.body.password, teacher?.password || DUMMY_HASH);
  if (!teacher || !match) throw new HttpError(401, "Wrong email or password");

  const { password, ...safe } = teacher.toObject();
  res.json({ token: signToken(teacher._id, "teacher"), teacher: safe });
};

const view = (session) => session && {
  sessionId: session._id,
  subject: session.subject,
  year: session.year,
  division: session.division,
  date: session.date,
  openedAt: session.openedAt,
  remainingMs: session.isOpen ? Math.max(0, session.closesAt - Date.now()) : 0,
};

const latestToday = (teacher, division) =>
  AttendSession.findOne({ teacherId: teacher.teacherId, division, date: dayOf(), openedAt: { $ne: null } })
    .sort({ openedAt: -1 });

exports.currentSession = async (req, res) => {
  const teacher = await currentTeacher(req);
  res.json({ session: view(await latestToday(teacher, v.text(req.query.division, "Division", 10))) || null });
};

// Opens attendance for 10 minutes. Continues today's last lecture unless newLecture is true.
exports.startSession = async (req, res) => {
  const teacher = await currentTeacher(req);
  const division = v.text(req.body.division, "Division", 10);
  const teacherLocation = { ...parseLocation(req.body.location), timestamp: Date.now() };
  const now = new Date();
  const key = { teacherId: teacher.teacherId, division };
  const open = {
    isOpen: true, closesAt: new Date(now.getTime() + OPEN_MS), teacherLocation, qrSecret: qr.newSecret(),
  };

  await AttendSession.updateMany({ ...key, isOpen: true, closesAt: { $lte: now } }, { isOpen: false });

  let session = await AttendSession.findOne({ ...key, isOpen: true });
  if (session) return res.json({ session: view(session) });

  try {
    const last = req.body.newLecture === true ? null : await latestToday(teacher, division);
    session = last
      ? await AttendSession.findByIdAndUpdate(last._id, open, { returnDocument: "after" })
      : await AttendSession.create({
          ...key, ...open,
          department: teacher.department,
          subject: teacher.subject,
          year: teacher.year,
          date: dayOf(now),
          academicYear: academicYearOf(now),
          openedAt: now,
        });
  } catch (err) {
    if (err.code !== 11000) throw err;
    session = await AttendSession.findOne({ ...key, isOpen: true }); // double tap
    if (!session) throw err; // the old daily index still exists: run the migration
  }
  res.json({ session: view(session) });
};

exports.stopSession = async (req, res) => {
  const teacher = await currentTeacher(req);
  const division = v.text(req.body.division, "Division", 10);
  await AttendSession.updateMany(
    { teacherId: teacher.teacherId, division, isOpen: true },
    { isOpen: false, closesAt: new Date() }
  );
  res.json({ message: "Attendance closed" });
};

exports.sessionQR = async (req, res) => {
  const teacher = await currentTeacher(req);
  const session = await AttendSession.findOne({
    _id: v.objectId(req.params.sessionId, "session"), teacherId: teacher.teacherId,
  }).select("+qrSecret");
  if (!session) throw new HttpError(404, "Session not found");
  if (!session.isOpen || session.closesAt <= new Date()) throw new HttpError(410, "Attendance is closed");
  res.json({ sessionId: session._id, code: qr.currentCode(session), remainingMs: session.closesAt - Date.now() });
};

exports.history = async (req, res) => {
  const teacher = await currentTeacher(req);
  const division = v.text(req.query.division, "Division", 10);
  const to = req.query.to ? v.day(req.query.to, "end date") : dayOf();
  const from = req.query.from
    ? v.day(req.query.from, "start date")
    : dayOf(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
  res.json(await teacherHistory({ teacher, division, from, to }));
};

exports.addTemplateStudent = async (req, res) => {
  const teacher = await currentTeacher(req);
  const key = {
    department: teacher.department,
    year: teacher.year,
    division: v.text(req.body.division, "Division", 10),
  };
  const student = { name: v.text(req.body.name, "Name"), rollNo: v.rollNo(req.body.rollNo) };

  if (await Template.exists({ ...key, "students.rollNo": student.rollNo })) {
    throw new HttpError(409, "Roll number already on the class list");
  }
  await Template.updateOne(key, { $setOnInsert: key }, { upsert: true });
  const result = await Template.updateOne(
    { ...key, "students.rollNo": { $ne: student.rollNo } },
    { $push: { students: student } }
  );
  if (!result.modifiedCount) throw new HttpError(409, "Roll number already on the class list");
  res.status(201).json({ message: "Student added to class list" });
};

// Lets a student register their face again, after the teacher has checked who they are.
exports.resetFace = async (req, res) => {
  const teacher = await currentTeacher(req);
  const student = await AttendStudent.findOne({
    department: teacher.department,
    year: teacher.year,
    division: v.text(req.body.division, "Division", 10),
    rollNo: String(v.rollNo(req.body.rollNo)),
  });
  if (!student) throw new HttpError(404, "Student not found in your class");
  const result = await face.remove(String(student._id));
  if (!result.ok) throw new HttpError(404, "This student has no registered face");
  console.log(`Face reset: student ${student._id} by teacher ${teacher._id}`);
  res.json({ message: `${student.name} can now register a new face` });
};
