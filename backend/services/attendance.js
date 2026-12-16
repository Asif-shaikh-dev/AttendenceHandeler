const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const AttendStudent = require("../models/AttendStudent");
const Template = require("../models/TeacherStudentTemplate");
const { academicYearOf } = require("../utils/time");

const REQUIRED_PERCENT = 75;

const summary = (attended, total) => {
  const percentage = total > 0 ? (attended / total) * 100 : 0;
  return {
    totalClasses: total,
    attendedClasses: attended,
    percentage: percentage.toFixed(1),
    isDefaulter: total > 0 && percentage < REQUIRED_PERCENT,
  };
};

// Counts only lectures really held for this class in the current academic year.
exports.studentStats = async (student) => {
  const sessions = await AttendSession.find({
    department: student.department,
    year: student.year,
    division: student.division,
    academicYear: academicYearOf(),
    openedAt: { $ne: null },
  }).select("subject").lean();

  const logs = await AttendLog.find({
    studentId: String(student._id),
    sessionId: { $in: sessions.map((s) => String(s._id)) },
  }).select("sessionId").lean();
  const attended = new Set(logs.map((l) => l.sessionId));

  const bySubject = new Map();
  for (const s of sessions) {
    const row = bySubject.get(s.subject) || { total: 0, attended: 0 };
    row.total += 1;
    if (attended.has(String(s._id))) row.attended += 1;
    bySubject.set(s.subject, row);
  }

  return {
    overall: summary(attended.size, sessions.length),
    subjects: [...bySubject].map(([subject, r]) => ({ subject, ...summary(r.attended, r.total) })),
  };
};

exports.teacherHistory = async ({ teacher, division, from, to }) => {
  const classKey = { department: teacher.department, year: teacher.year, division };
  const [sessions, students, templates] = await Promise.all([
    AttendSession.find({
      ...classKey, teacherId: teacher.teacherId, openedAt: { $ne: null }, date: { $gte: from, $lte: to },
    }).sort({ openedAt: -1 }).lean(),
    AttendStudent.find(classKey).select("name rollNo").lean(),
    Template.find(classKey).lean(),
  ]);

  const logs = await AttendLog.find({ sessionId: { $in: sessions.map((s) => String(s._id)) } })
    .select("sessionId studentId").lean();
  const present = new Map();
  for (const l of logs) {
    if (!present.has(l.sessionId)) present.set(l.sessionId, new Set());
    present.get(l.sessionId).add(l.studentId);
  }

  // Registered students, plus those on the class list who never registered.
  const roster = new Map();
  for (const t of templates) {
    for (const s of t.students) roster.set(Number(s.rollNo), { name: s.name, rollNo: Number(s.rollNo) });
  }
  for (const s of students) {
    roster.set(Number(s.rollNo), { name: s.name, rollNo: Number(s.rollNo), id: String(s._id) });
  }
  const list = [...roster.values()].sort((a, b) => a.rollNo - b.rollNo);

  const history = sessions.map((session) => {
    const ids = present.get(String(session._id)) || new Set();
    const rows = list.map((s) => ({
      name: s.name, rollNo: s.rollNo, status: s.id && ids.has(s.id) ? "P" : "A",
    }));
    return {
      sessionId: session._id,
      date: session.date,
      openedAt: session.openedAt,
      subject: session.subject,
      division: session.division,
      students: rows,
      presentCount: rows.filter((r) => r.status === "P").length,
      total: rows.length,
    };
  });

  const defaulters = list
    .map((s, i) => ({
      name: s.name, rollNo: s.rollNo,
      ...summary(history.filter((h) => h.students[i].status === "P").length, history.length),
    }))
    .filter((s) => s.isDefaulter);

  return { teacher: teacher.name, subject: teacher.subject, from, to, history, defaulters };
};
