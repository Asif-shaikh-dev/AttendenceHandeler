// Student matters of one class. Only the class teacher chosen by the HOD may use these.
const AttendLog = require("../models/AttendLog");
const AttendStudent = require("../models/AttendStudent");
const AttendTeacher = require("../models/AttendTeacher");
const ClassTeacher = require("../models/ClassTeacher");
const Template = require("../models/TeacherStudentTemplate");
const face = require("../services/faceService");
const { getClassList } = require("../services/classList");
const { parseClassKey } = require("../utils/classes");
const HttpError = require("../utils/httpError");
const v = require("../utils/validate");

const requireOwnClass = async (req, raw) => {
  const key = parseClassKey(raw);
  if (!(await ClassTeacher.exists({ ...key, teacher: req.user.id }))) {
    throw new HttpError(403, "Only the class teacher can do this");
  }
  return key;
};

const parseSubjects = (value = []) => {
  if (!Array.isArray(value) || value.length > 20) throw new HttpError(400, "Invalid subjects");
  return [...new Set(value.map((s) => v.text(s, "Subject", 50)))];
};

const findAccount = (key, rollNo) => AttendStudent.findOne({ ...key, rollNo: String(rollNo) });

exports.listStudents = async (req, res) => {
  const key = await requireOwnClass(req, req.query);
  const { department, year, division } = key;
  const [students, teachers] = await Promise.all([
    getClassList(key),
    AttendTeacher.find({ classes: { $elemMatch: key } }).select("classes").lean(),
  ]);
  const taught = teachers.flatMap((t) => t.classes)
    .filter((c) => c.department === department && c.year === year && c.division === division)
    .map((c) => c.subject);
  res.json({
    subjects: [...new Set(taught)].sort(),
    students: students.map(({ rollNo, name, listName, email, subjects }) => (
      { rollNo, name: listName || name, accountName: email ? name : null, email: email || null, onList: Boolean(listName), subjects })),
  });
};

exports.addStudent = async (req, res) => {
  const key = await requireOwnClass(req, req.body);
  const student = {
    name: v.text(req.body.name, "Name"), rollNo: v.rollNo(req.body.rollNo), subjects: parseSubjects(req.body.subjects),
  };
  if (await Template.exists({ ...key, "students.rollNo": student.rollNo })) {
    throw new HttpError(409, "Roll number already on the class list");
  }
  await Template.updateOne(key, { $setOnInsert: key }, { upsert: true });
  const result = await Template.updateOne(
    { ...key, "students.rollNo": { $ne: student.rollNo } },
    { $push: { students: student } }
  );
  if (!result.modifiedCount) throw new HttpError(409, "Roll number already on the class list");
  res.status(201).json({ message: "Student added" });
};

exports.updateStudent = async (req, res) => {
  const key = await requireOwnClass(req, req.body);
  const rollNo = v.rollNo(req.body.rollNo);
  const result = await Template.updateMany(
    { ...key, "students.rollNo": rollNo },
    { $set: { "students.$.name": v.text(req.body.name, "Name"), "students.$.subjects": parseSubjects(req.body.subjects) } }
  );
  if (!result.matchedCount) throw new HttpError(404, "This student is not on the class list");
  res.json({ message: "Student saved" });
};

// Deletes the app account and its face. The roll number can then be registered again.
const deleteAccount = async (student) => {
  const studentId = String(student._id);
  await face.remove(studentId); // first, because a face without an account could never be removed
  await student.deleteOne();
  // Marks made by a teacher belong to the roll number, so they stay. Marks from the phone do not.
  const marks = await AttendLog.find({ studentId, attendanceMethod: "manual" }).select("_id").lean();
  for (const { _id } of marks) {
    await AttendLog.updateOne({ _id }, { studentId: `roll:${Number(student.rollNo)}` })
      .catch((err) => { if (err.code !== 11000) throw err; }); // already marked under the roll number
  }
};

// For a fake registration: the student stays on the class list.
exports.removeAccount = async (req, res) => {
  const key = await requireOwnClass(req, req.body);
  const student = await findAccount(key, v.rollNo(req.body.rollNo));
  if (!student) throw new HttpError(404, "This student has no app account");
  await deleteAccount(student);
  console.log(`Account removed: student ${student._id} by teacher ${req.user.id}`);
  res.json({ message: "App account removed. The roll number can register again" });
};

// For a student who left: the account and the place on the class list.
exports.removeStudent = async (req, res) => {
  const key = await requireOwnClass(req, req.body);
  const rollNo = v.rollNo(req.body.rollNo);
  const student = await findAccount(key, rollNo);
  if (student) await deleteAccount(student);
  await Template.updateMany(key, { $pull: { students: { rollNo } } });
  console.log(`Student removed: ${Object.values(key).join(" ")} roll ${rollNo} by teacher ${req.user.id}`);
  res.json({ message: "Student removed from the class" });
};

// Lets a student register their face again, after the teacher has checked who they are.
exports.resetFace = async (req, res) => {
  const key = await requireOwnClass(req, req.body);
  const student = await findAccount(key, v.rollNo(req.body.rollNo));
  if (!student) throw new HttpError(404, "This student has no app account");
  const result = await face.remove(String(student._id));
  if (!result.ok) throw new HttpError(404, "This student has no registered face");
  console.log(`Face reset: student ${student._id} by teacher ${req.user.id}`);
  res.json({ message: `${student.name} can now register a new face` });
};
