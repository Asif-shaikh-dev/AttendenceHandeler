const bcrypt = require("bcryptjs");
const AttendStudent = require("../models/AttendStudent");
const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const Template = require("../models/TeacherStudentTemplate");
const face = require("../services/faceService");
const { studentStats } = require("../services/attendance");
const { signToken } = require("../middleware/auth");
const { parseLocation, distanceMeters, MAX_DISTANCE_METERS } = require("../utils/location");
const { isValidCode } = require("../utils/qr");
const HttpError = require("../utils/httpError");
const v = require("../utils/validate");

const DUMMY_HASH = bcrypt.hashSync("no such account", 10);

const currentStudent = async (req) => {
  const student = await AttendStudent.findById(req.user.id);
  if (!student) throw new HttpError(401, "Account not found. Please log in again");
  return student;
};

exports.registerStudent = async (req, res) => {
  const name = v.text(req.body.name, "Name");
  const email = v.email(req.body.email);
  const password = v.newPassword(req.body.password);
  const roll = v.rollNo(req.body.rollNo);
  const classKey = {
    department: v.text(req.body.department, "Department", 30),
    year: v.text(req.body.year, "Year", 10),
    division: v.text(req.body.division, "Division", 10),
  };

  const templates = await Template.find(classKey).lean();
  if (!templates.length) throw new HttpError(404, "No class list found for this year, division and department");
  if (!templates.some((t) => t.students.some((s) => s.rollNo === roll))) {
    throw new HttpError(400, "Roll number is not on the class list");
  }

  const rollNo = String(roll);
  if (await AttendStudent.exists({ email })) throw new HttpError(409, "Email already registered");
  if (await AttendStudent.exists({ ...classKey, rollNo })) {
    throw new HttpError(409, "Roll number already registered. Contact your teacher if this was not you");
  }

  try {
    await AttendStudent.create({ ...classKey, name, email, rollNo, password: await bcrypt.hash(password, 10) });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, "Email or roll number already registered");
    throw err;
  }
  res.status(201).json({ message: "Registered successfully" });
};

exports.loginStudent = async (req, res) => {
  const email = v.text(req.body.email, "Email", 200);
  if (typeof req.body.password !== "string") throw new HttpError(400, "Password is required");

  // Older accounts may have been saved with capital letters.
  const student = await AttendStudent.findOne({ email: { $in: [email.toLowerCase(), email] } }).select("+password");
  const match = await bcrypt.compare(req.body.password, student?.password || DUMMY_HASH);
  if (!student || !match) throw new HttpError(401, "Wrong email or password");

  const { password, ...safe } = student.toObject();
  res.json({ token: signToken(student._id, "student"), student: safe });
};

exports.getMe = async (req, res) => res.json(await currentStudent(req));

exports.getStats = async (req, res) =>
  res.json({ success: true, ...(await studentStats(await currentStudent(req))) });

// ---- Face registration ----

exports.faceStatus = async (req, res) =>
  res.json({ registered: await face.isRegistered(req.user.id) });

exports.validateFace = async (req, res) => {
  const image = v.image(req.body.imageData);
  const quality = await face.validate(req.user.id, image);
  if (!quality.ok) {
    throw new HttpError(422, quality.data.message || "Photo is not usable", {
      suggestions: quality.data.suggestions || [],
    });
  }
  const duplicate = await face.checkDuplicate(req.user.id, image);
  if (!duplicate.ok) throw new HttpError(422, duplicate.data.message || "Photo is not usable");
  if (duplicate.data.is_duplicate) {
    throw new HttpError(409, "This face is already registered to another student");
  }
  const { ready, quality_score, issues, suggestions } = quality.data;
  res.json({ ready, quality_score, issues, suggestions });
};

exports.registerFace = async (req, res) => {
  const student = await currentStudent(req);
  const result = await face.register(String(student._id), v.image(req.body.imageData));
  if (!result.ok) {
    throw new HttpError(result.status === 409 ? 409 : 422, result.data.message || "Face registration failed");
  }
  res.status(201).json({ message: "Face registered successfully" });
};

// ---- Marking attendance ----

// Every rule is checked here, from database values. Nothing the phone claims is trusted.
const checkAttendanceRules = async (req) => {
  const sessionId = v.objectId(req.body.sessionId, "session");
  const location = parseLocation(req.body.location);
  const [student, session] = await Promise.all([
    currentStudent(req),
    AttendSession.findById(sessionId).select("+qrSecret"),
  ]);

  if (!session) throw new HttpError(404, "Session not found");
  if (["department", "year", "division"].some((k) => session[k] !== student[k])) {
    throw new HttpError(403, "This session is not for your class");
  }
  if (!session.isOpen || session.closesAt <= new Date()) {
    throw new HttpError(410, "Attendance is closed for this session");
  }
  const distance = Math.round(distanceMeters(location, session.teacherLocation));
  if (distance > MAX_DISTANCE_METERS) {
    throw new HttpError(403, `You are ${distance}m away. Move within ${MAX_DISTANCE_METERS}m of the teacher`);
  }
  if (await AttendLog.exists({ studentId: String(student._id), sessionId })) {
    throw new HttpError(409, "Attendance already marked for this session");
  }
  return { student, session, location, distance };
};

const saveAttendance = async ({ student, session, location, distance }, attendanceMethod, res) => {
  try {
    await AttendLog.create({
      studentId: String(student._id),
      sessionId: String(session._id),
      subject: session.subject,
      division: session.division,
      year: session.year,
      teacherId: session.teacherId,
      attendanceMethod,
      studentLocation: location,
      distanceMeters: distance,
    });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, "Attendance already marked for this session");
    throw err;
  }
  // Attendance is already saved, so a failure here must not look like a failed scan.
  AttendStudent.updateOne({ _id: student._id }, { lastScanAt: new Date() })
    .catch((err) => console.error("lastScanAt update failed:", err.message));
  res.json({ message: "Attendance marked successfully", subject: session.subject, name: student.name });
};

exports.scanQR = async (req, res) => {
  const context = await checkAttendanceRules(req);
  if (!isValidCode(context.session, req.body.code)) {
    throw new HttpError(403, "QR code has expired. Scan the code on the teacher's screen again");
  }
  await saveAttendance(context, "qr", res);
};

exports.markFaceAttendance = async (req, res) => {
  const image = v.image(req.body.imageData);
  const context = await checkAttendanceRules(req);
  const result = await face.verify(String(context.student._id), image);
  if (!result.ok) throw new HttpError(422, result.data.message || "Face verification failed");
  await saveAttendance(context, "face", res);
};
