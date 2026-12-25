const bcrypt = require("bcryptjs");
const AttendAdmin = require("../models/AttendAdmin");
const AttendSession = require("../models/AttendSession");
const AttendTeacher = require("../models/AttendTeacher");
const ClassTeacher = require("../models/ClassTeacher");
const Department = require("../models/Department");
const AttendStudent = require("../models/AttendStudent");
const Template = require("../models/TeacherStudentTemplate");
const { refreshDepartments } = require("../services/departments");
const { currentLoadTest, startLoadTest } = require("../services/loadTest");
const { LOOKS, saveLook } = require("../services/look");
const { departmentAttendance, lectureCounts } = require("../services/attendance");
const { signToken } = require("../middleware/auth");
const {
  LEVELS, allDepartments, departmentOf, parseClassKey, parseDepartment, sameClass, sameText,
} = require("../utils/classes");
const { academicYearOf, dayOf } = require("../utils/time");
const HttpError = require("../utils/httpError");
const v = require("../utils/validate");

const MAX_CLASSES = 40;
const DUMMY_HASH = bcrypt.hashSync("no such account", 10);

const currentAdmin = async (req) => {
  const admin = await AttendAdmin.findOne({ _id: req.user.id, role: req.user.role });
  if (!admin) throw new HttpError(401, "Account not found. Please log in again");
  return admin;
};

const create = async (Model, data, taken) => {
  try {
    return await Model.create(data);
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, taken);
    throw err;
  }
};

exports.login = async (req, res) => {
  const email = v.text(req.body.email, "Email", 200).toLowerCase();
  if (!["superadmin", "hod"].includes(req.body.role)) throw new HttpError(400, "Choose who you are");
  if (typeof req.body.password !== "string") throw new HttpError(400, "Password is required");

  const admin = await AttendAdmin.findOne({ email, role: req.body.role }).select("+password");
  const match = await bcrypt.compare(req.body.password, admin?.password || DUMMY_HASH);
  if (!admin || !match) throw new HttpError(401, "Wrong email or password");
  res.json({
    token: signToken(admin._id, admin.role),
    user: { name: admin.name, email: admin.email, department: admin.department },
  });
};

// ---- Super admin: HODs ----

const findHod = async (req) => {
  const hod = await AttendAdmin.findOne({ _id: v.objectId(req.params.id, "HOD"), role: "hod" });
  if (!hod) throw new HttpError(404, "HOD not found");
  return hod;
};

exports.listHods = async (req, res) => {
  await currentAdmin(req);
  res.json({ hods: await AttendAdmin.find({ role: "hod" }).sort({ department: 1, name: 1 }).lean() });
};

// Attendance of every department, for the last days or (without `days`) this academic year.
exports.attendance = async (req, res) => {
  await currentAdmin(req);
  const days = Number(req.query.days);
  const when = [7, 30].includes(days)
    ? { date: { $gte: dayOf(new Date(Date.now() - days * 24 * 60 * 60 * 1000)) } }
    : { academicYear: academicYearOf() };
  res.json({ departments: await departmentAttendance(allDepartments().map((d) => d.code), when) });
};

// Load test of the face servers. It runs in the background; the page asks for its progress.
exports.startLoadTest = async (req, res) => {
  await currentAdmin(req);
  const { students, atOnce } = req.body;
  if (!Number.isInteger(students) || students < 1 || students > 500) throw new HttpError(400, "Students must be 1 to 500");
  if (!Number.isInteger(atOnce) || atOnce < 1 || atOnce > Math.min(100, students)) {
    throw new HttpError(400, "At the same time must be 1 to 100, and not more than the students");
  }
  res.status(202).json({ message: "Load test started", test: startLoadTest({ students, atOnce }) });
};

exports.loadTest = async (req, res) => {
  await currentAdmin(req);
  res.json({ test: currentLoadTest() });
};

exports.addHod = async (req, res) => {
  await currentAdmin(req);
  const data = {
    name: v.text(req.body.name, "Name"),
    email: v.staffEmail(req.body.email),
    department: parseDepartment(req.body.department),
    password: await bcrypt.hash(v.newPassword(req.body.password), 10),
    role: "hod",
  };
  await create(AttendAdmin, data, "This email is already an HOD");
  res.status(201).json({ message: "HOD added" });
};

exports.renameHod = async (req, res) => {
  await currentAdmin(req);
  const hod = await findHod(req);
  hod.name = v.text(req.body.name, "Name");
  await hod.save();
  res.json({ message: "Name saved" });
};

exports.setHodPassword = async (req, res) => {
  await currentAdmin(req);
  const hod = await findHod(req);
  hod.password = await bcrypt.hash(v.newPassword(req.body.password), 10);
  await hod.save();
  res.json({ message: "New password saved" });
};

exports.removeHod = async (req, res) => {
  await currentAdmin(req);
  await (await findHod(req)).deleteOne();
  res.json({ message: "HOD removed" });
};

// ---- Super admin: departments ----

// Everyone may read the list: students need it to register.
exports.listDepartments = async (req, res) => res.json({ departments: allDepartments() });

exports.addDepartment = async (req, res) => {
  await currentAdmin(req);
  const name = v.text(req.body.name, "Department name", 40).replace(/\s+/g, " ");
  if (!Object.hasOwn(LEVELS, req.body.level)) throw new HttpError(400, "Choose senior college, junior college or school");
  const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
  if (!code) throw new HttpError(400, "Use letters or numbers in the name");
  if (departmentOf(code) || allDepartments().some((d) => sameText(d.name, name))) {
    throw new HttpError(409, "This department already exists");
  }
  await create(Department, { code, name, level: req.body.level }, "This department already exists");
  await refreshDepartments();
  res.status(201).json({ message: "Department added", code });
};

// Only a department nobody uses yet can go, so no attendance is left without its department.
exports.removeDepartment = async (req, res) => {
  await currentAdmin(req);
  const code = v.text(req.params.code, "Department", 30);
  const department = await Department.findOne({ code });
  if (!department) throw new HttpError(404, "Only departments you added can be removed");
  const used = await Promise.all([
    AttendAdmin.exists({ role: "hod", department: code }),
    AttendTeacher.exists({ "classes.department": code }),
    AttendStudent.exists({ department: code }),
    Template.exists({ department: code }),
    AttendSession.exists({ department: code }),
  ]);
  if (used.some(Boolean)) throw new HttpError(409, "This department has an HOD, classes or students, so it must stay");
  await department.deleteOne();
  await refreshDepartments();
  res.json({ message: "Department removed" });
};

// ---- Super admin: the look of the app ----

exports.setLook = async (req, res) => {
  await currentAdmin(req);
  if (!LOOKS.includes(req.body.look)) throw new HttpError(400, "Choose a look from the list");
  await saveLook(req.body.look);
  res.set("X-App-Look", req.body.look);
  res.json({ message: "The app has a new look for everyone" });
};

// ---- HOD: teachers of the department ----

// Any teacher can be given a class here, because some teach in several departments.
const findTeacher = async (id) => {
  const teacher = await AttendTeacher.findById(v.objectId(id, "teacher"));
  if (!teacher) throw new HttpError(404, "Teacher not found");
  return teacher;
};

// Password and removal belong to the HOD of the teacher's own department.
const findOwnTeacher = async (req) => {
  const hod = await currentAdmin(req);
  const teacher = await findTeacher(req.params.id);
  if (teacher.department !== hod.department) throw new HttpError(403, "This teacher belongs to another department");
  return teacher;
};

const requireOwnDepartment = async (req) => {
  const hod = await currentAdmin(req);
  const key = parseClassKey({ ...req.body, department: hod.department });
  return { hod, key };
};

exports.listTeachers = async (req, res) => {
  const { department } = await currentAdmin(req);
  const [teachers, classTeachers] = await Promise.all([
    AttendTeacher.find().select("name email department classes").sort({ name: 1 }).lean(),
    ClassTeacher.find({ department }).populate("teacher", "name").lean(),
  ]);
  res.json({
    department,
    teachers: teachers.map((t) => ({
      id: t._id, name: t.name, email: t.email, own: t.department === department,
      classes: (t.classes || []).filter((c) => c.department === department),
    })),
    classTeachers: classTeachers.filter((c) => c.teacher)
      .map((c) => ({ year: c.year, division: c.division, teacherId: c.teacher._id, name: c.teacher.name })),
  });
};

exports.addTeacher = async (req, res) => {
  const { department } = await currentAdmin(req);
  const email = v.staffEmail(req.body.email);
  const teacher = await create(AttendTeacher, {
    name: v.text(req.body.name, "Name"),
    email,
    teacherId: email,
    department,
    password: await bcrypt.hash(v.newPassword(req.body.password), 10),
  }, "This teacher already has an account. Find them under All teachers");
  res.status(201).json({ message: "Teacher added", id: teacher._id });
};

exports.setTeacherPassword = async (req, res) => {
  const teacher = await findOwnTeacher(req);
  teacher.password = await bcrypt.hash(v.newPassword(req.body.password), 10);
  await teacher.save();
  res.json({ message: "New password saved" });
};

exports.removeTeacher = async (req, res) => {
  const teacher = await findOwnTeacher(req);
  if (await AttendSession.exists({ teacherId: teacher.teacherId })) {
    throw new HttpError(409, "This teacher has taken lectures, so the account must stay. Remove their classes instead");
  }
  await ClassTeacher.deleteMany({ teacher: teacher._id });
  await teacher.deleteOne();
  res.json({ message: "Teacher removed" });
};

// One value or a list of them, each checked by `parse`.
const listOf = (many, one, parse, max = 10) => {
  const values = many === undefined ? [one] : many;
  if (!Array.isArray(values) || !values.length || values.length > max) throw new HttpError(400, "Choose up to 10");
  return values.map(parse);
};

// Gives one or more subjects in one or more divisions of a year: { subjects: [...], year, divisions: [...] }.
// The older form { subject, year, division } still works.
exports.assignClass = async (req, res) => {
  const { department } = await currentAdmin(req);
  const keys = listOf(req.body.divisions, req.body.division,
    (division) => parseClassKey({ department, year: req.body.year, division }));
  const subjects = listOf(req.body.subjects, req.body.subject, (s) => v.text(s, "Subject", 50))
    .filter((s, i, all) => all.findIndex((x) => sameText(x, s)) === i);
  const teacher = await findTeacher(req.params.id);

  // "java" and "Java" must not become two subjects.
  const others = await AttendTeacher.find({ "classes.department": department }).select("classes").lean();
  const known = others.flatMap((t) => t.classes).filter((c) => c.department === department);
  const spelling = (subject) => known.find((c) => sameText(c.subject, subject))?.subject || subject;

  let added = 0;
  for (const subject of subjects.map(spelling)) {
    for (const key of keys) {
      const lectureClass = { subject, ...key };
      if (!teacher.classes.some((c) => sameClass(c, lectureClass))) {
        teacher.classes.push(lectureClass);
        added += 1;
      }
    }
  }
  if (!added) throw new HttpError(409, "The teacher already has these classes");
  if (teacher.classes.length > MAX_CLASSES) throw new HttpError(400, `A teacher can have up to ${MAX_CLASSES} classes`);
  await teacher.save();
  res.status(201).json({ message: added === 1 ? "Class given" : `${added} classes given`, added });
};

exports.unassignClass = async (req, res) => {
  const { key } = await requireOwnDepartment(req);
  const teacher = await findTeacher(req.params.id);
  const removed = { subject: v.text(req.body.subject, "Subject", 50), ...key };
  teacher.classes = teacher.classes.filter((c) => !sameClass(c, removed));
  await teacher.save();
  res.json({ message: "Class taken away" });
};

// Without a teacherId the class has no class teacher.
exports.setClassTeacher = async (req, res) => {
  const { key } = await requireOwnDepartment(req);
  if (!req.body.teacherId) {
    await ClassTeacher.deleteOne(key);
    return res.json({ message: "Class teacher removed" });
  }
  const teacher = await findTeacher(req.body.teacherId);
  await ClassTeacher.updateOne(key, { $set: { teacher: teacher._id } }, { upsert: true });
  return res.json({ message: `${teacher.name} is now the class teacher` });
};

// How many students came to each lecture of the department. Used for the graphs.
exports.lectures = async (req, res) => {
  const { department } = await currentAdmin(req);
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const sessions = await AttendSession.find({
    department, openedAt: { $ne: null }, date: { $gte: dayOf(new Date(Date.now() - days * 24 * 60 * 60 * 1000)) },
  }).sort({ openedAt: 1 }).lean();
  res.json({ department, lectures: await lectureCounts(sessions) });
};
