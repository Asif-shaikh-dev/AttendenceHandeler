// A teacher's lookups: find a student by roll number or name, see one student's attendance,
// and the summary of all their own classes.
const AttendTeacher = require("../models/AttendTeacher");
const AttendStudent = require("../models/AttendStudent");
const ClassTeacher = require("../models/ClassTeacher");
const Template = require("../models/TeacherStudentTemplate");
const { attendanceReport, classHistory } = require("../services/attendance");
const { getClassList } = require("../services/classList");
const { parseClassKey } = require("../utils/classes");
const { roleView, searchDepartments } = require("../utils/roles");
const { academicYearOf, dayOf } = require("../utils/time");
const HttpError = require("../utils/httpError");
const v = require("../utils/validate");

const MAX_RESULTS = 40;

const currentTeacher = async (req) => {
  const teacher = await AttendTeacher.findById(req.user.id);
  if (!teacher) throw new HttpError(401, "Account not found. Please log in again");
  return teacher;
};

const classKeyOf = ({ department, year, division }) => ({ department, year, division });
const keyText = (c) => [c.department, c.year, c.division].join("|");

// The classes whose students this teacher may look up, and why.
const accessOf = async (teacher) => {
  const classTeacherOf = await ClassTeacher.find({ teacher: teacher._id }).select("-_id department year division").lean();
  const classes = new Map();
  for (const c of teacher.classes) classes.set(keyText(c), { ...classKeyOf(c), reason: "teaches" });
  for (const c of classTeacherOf) classes.set(keyText(c), { ...classKeyOf(c), reason: "classTeacher" });
  return { classes, departments: searchDepartments(teacher), classTeacherOf };
};

const reasonFor = (access, key) =>
  access.classes.get(keyText(key))?.reason || (access.departments.includes(key.department) ? "role" : null);

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /teachers/search?q=12  (a roll number) or ?q=priya  (part of a name)
exports.searchStudents = async (req, res) => {
  const teacher = await currentTeacher(req);
  const q = v.text(req.query.q, "Roll number or name", 60);
  const access = await accessOf(teacher);
  const scope = [
    ...[...access.classes.values()].map(classKeyOf),
    ...access.departments.map((department) => ({ department })),
  ];
  if (!scope.length) return res.json({ results: [], departments: access.departments });

  const roll = /^\d+$/.test(q) ? Number(q) : null;
  const name = roll ? null : new RegExp(escapeRegex(q), "i");
  const [templates, accounts] = await Promise.all([
    Template.find({ $or: scope, ...(roll ? { "students.rollNo": roll } : { "students.name": name }) })
      .select("department year division students").lean(),
    AttendStudent.find({ $or: scope, ...(roll ? { rollNo: String(roll) } : { name }) })
      .select("department year division rollNo").limit(MAX_RESULTS).lean(),
  ]);

  // Every class with a match, then its full list, so account and class-list details agree.
  const matches = new Map();
  const add = (key, rollNo) => {
    if (reasonFor(access, key) && matches.size < MAX_RESULTS) matches.set(`${keyText(key)}|${rollNo}`, { key, rollNo });
  };
  for (const t of templates) {
    for (const s of t.students) {
      if (roll ? Number(s.rollNo) === roll : name.test(s.name)) add(classKeyOf(t), Number(s.rollNo));
    }
  }
  for (const a of accounts) add(classKeyOf(a), Number(a.rollNo));

  const lists = new Map();
  for (const { key } of matches.values()) {
    if (!lists.has(keyText(key))) lists.set(keyText(key), await getClassList(key));
  }
  const results = [...matches.values()].flatMap(({ key, rollNo }) => {
    const s = lists.get(keyText(key)).find((x) => x.rollNo === rollNo);
    return s ? [{
      ...key, rollNo, name: s.listName || s.name, hasAccount: Boolean(s.studentId), onList: Boolean(s.listName),
      reason: reasonFor(access, key),
    }] : [];
  }).sort((a, b) => keyText(a).localeCompare(keyText(b)) || a.rollNo - b.rollNo);

  return res.json({ results, departments: access.departments });
};

// GET /teachers/student?department=BSC_CS&year=TY&division=A&rollNo=12
exports.studentDetail = async (req, res) => {
  const teacher = await currentTeacher(req);
  const key = parseClassKey(req.query);
  const rollNo = v.rollNo(req.query.rollNo);
  const access = await accessOf(teacher);
  const reason = reasonFor(access, key);
  if (!reason) throw new HttpError(403, "You do not teach this class");

  const student = (await getClassList(key)).find((s) => s.rollNo === rollNo);
  if (!student) throw new HttpError(404, "No student with this roll number in this class");

  const mySubjects = [...new Set(teacher.classes
    .filter((c) => c.department === key.department && c.year === key.year && c.division === key.division)
    .map((c) => c.subject))];
  const report = await attendanceReport({ ...key, rollNo, studentId: student.studentId });
  res.json({
    student: {
      ...key, rollNo, name: student.listName || student.name, accountName: student.studentId ? student.name : null,
      email: student.email || null, hasAccount: Boolean(student.studentId), onList: Boolean(student.listName),
      subjects: student.subjects,
    },
    reason,
    mySubjects,
    report,
  });
};

// GET /teachers/dashboard: this academic year's numbers for every class the teacher teaches.
exports.dashboard = async (req, res) => {
  const teacher = await currentTeacher(req);
  const academicYear = academicYearOf();
  const today = dayOf();
  const weekAgo = dayOf(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));

  const classes = [];
  for (const c of teacher.classes) {
    const lectureClass = { subject: c.subject, ...classKeyOf(c) };
    const { history, students, defaulters } = await classHistory({ teacherId: teacher.teacherId, lectureClass, academicYear });
    const marks = history.reduce((n, h) => n + h.total, 0);
    const present = history.reduce((n, h) => n + h.presentCount, 0);
    classes.push({
      ...lectureClass,
      lectures: history.length,
      thisWeek: history.filter((h) => h.date >= weekAgo).length,
      today: history.filter((h) => h.date === today).length,
      lastLecture: history[0]?.date || null,
      studentCount: students.length,
      average: marks ? Math.round((present / marks) * 1000) / 10 : null,
      defaulters: defaulters
        .map(({ name, rollNo, percentage, attendedClasses, totalClasses }) => ({ name, rollNo, percentage, attendedClasses, totalClasses }))
        .sort((a, b) => Number(a.percentage) - Number(b.percentage)),
      present,
      marks,
    });
  }

  const sum = (key) => classes.reduce((n, c) => n + c[key], 0);
  const classTeacherOf = await ClassTeacher.find({ teacher: teacher._id }).select("-_id department year division").lean();
  res.json({
    academicYear,
    roles: (teacher.roles || []).map(roleView),
    classTeacherOf,
    totals: {
      lectures: sum("lectures"),
      thisWeek: sum("thisWeek"),
      today: sum("today"),
      subjects: new Set(classes.map((c) => c.subject.toLowerCase())).size,
      classes: classes.length,
      average: sum("marks") ? Math.round((sum("present") / sum("marks")) * 1000) / 10 : null,
      defaulters: classes.reduce((n, c) => n + c.defaulters.length, 0),
    },
    classes: classes.map(({ present, marks, ...c }) => c),
  });
};
