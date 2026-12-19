const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const AttendTeacher = require("../models/AttendTeacher");
const { getRoster, admissionSubjects, takesSubject, logIds } = require("./classList");
const { academicYearOf } = require("../utils/time");
const { isLocked } = require("../utils/lock");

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

const isLive = (session) => session.isOpen && session.closesAt > new Date();

// The lectures of one student with "present", "absent" or "open" (still time to mark).
const studentLectures = async (student, filter) => {
  const [sessions, subjects] = await Promise.all([
    AttendSession.find({
      department: student.department, year: student.year, division: student.division,
      openedAt: { $ne: null }, ...filter,
    }).sort({ openedAt: 1 }).lean(),
    admissionSubjects(student),
  ]);
  const mine = sessions.filter((s) => takesSubject(subjects, s.subject));

  const logs = await AttendLog.find({
    studentId: { $in: logIds({ studentId: String(student._id), rollNo: student.rollNo }) },
    sessionId: { $in: mine.map((s) => String(s._id)) },
  }).select("sessionId attendanceMethod").lean();
  const marked = new Map(logs.map((l) => [l.sessionId, l.attendanceMethod]));

  return mine.map((session) => {
    const method = marked.get(String(session._id));
    return { session, method, status: method ? "present" : isLive(session) ? "open" : "absent" };
  });
};

// Counts only lectures really held for this class in the current academic year.
exports.studentStats = async (student) => {
  const lectures = (await studentLectures(student, { academicYear: academicYearOf() }))
    .filter((l) => l.status !== "open");
  const bySubject = new Map();
  for (const { session, status } of lectures) {
    const row = bySubject.get(session.subject) || { total: 0, attended: 0 };
    row.total += 1;
    if (status === "present") row.attended += 1;
    bySubject.set(session.subject, row);
  }
  return {
    overall: summary(lectures.filter((l) => l.status === "present").length, lectures.length),
    subjects: [...bySubject].map(([subject, r]) => ({ subject, ...summary(r.attended, r.total) })),
  };
};

// One month ("2026-12") of lectures grouped by day.
exports.studentCalendar = async (student, month) => {
  const lectures = await studentLectures(student, { date: { $gte: `${month}-01`, $lte: `${month}-31` } });
  const teachers = await AttendTeacher.find({ teacherId: { $in: lectures.map((l) => l.session.teacherId) } })
    .select("teacherId name").lean();
  const names = new Map(teachers.map((t) => [t.teacherId, t.name]));

  const days = {};
  for (const { session, status, method } of lectures) {
    (days[session.date] ||= []).push({
      sessionId: session._id, subject: session.subject, openedAt: session.openedAt,
      teacherName: names.get(session.teacherId) || "", status, method,
    });
  }
  const counted = lectures.filter((l) => l.status !== "open");
  return { month, days, ...summary(counted.filter((l) => l.status === "present").length, counted.length) };
};

// The class list of one lecture with P or A for everyone.
const rosterWithStatus = (roster, logs) => {
  const marked = new Map(logs.map((l) => [l.studentId, l.attendanceMethod]));
  return roster.map((s) => {
    const method = logIds(s).map((id) => marked.get(id)).find(Boolean);
    return { ...s, status: method ? "P" : "A", method };
  });
};

exports.lectureRoster = async (session) => {
  const [roster, logs] = await Promise.all([
    getRoster(session, session.subject),
    AttendLog.find({ sessionId: String(session._id) }).select("studentId attendanceMethod").lean(),
  ]);
  return rosterWithStatus(roster, logs);
};

// Present and expected students for many lectures at once.
exports.lectureCounts = async (sessions) => {
  const keyOf = (s) => [s.department, s.year, s.division, s.subject].join("|");
  const rosters = new Map();
  for (const s of sessions) {
    if (!rosters.has(keyOf(s))) rosters.set(keyOf(s), await getRoster(s, s.subject));
  }
  const [logs, teachers] = await Promise.all([
    AttendLog.find({ sessionId: { $in: sessions.map((s) => String(s._id)) } }).select("sessionId studentId attendanceMethod").lean(),
    AttendTeacher.find({ teacherId: { $in: sessions.map((s) => s.teacherId) } }).select("teacherId name").lean(),
  ]);
  const bySession = new Map(sessions.map((s) => [String(s._id), []]));
  for (const l of logs) bySession.get(l.sessionId).push(l);
  const names = new Map(teachers.map((t) => [t.teacherId, t.name]));

  return sessions.map((s) => {
    const students = rosterWithStatus(rosters.get(keyOf(s)), bySession.get(String(s._id)));
    return {
      sessionId: s._id, subject: s.subject, year: s.year, division: s.division, date: s.date, openedAt: s.openedAt,
      teacherName: names.get(s.teacherId) || "",
      present: students.filter((x) => x.status === "P").length, total: students.length,
    };
  });
};

exports.classHistory = async ({ teacherId, lectureClass, from, to }) => {
  const [sessions, roster] = await Promise.all([
    AttendSession.find({ teacherId, ...lectureClass, openedAt: { $ne: null }, date: { $gte: from, $lte: to } })
      .sort({ openedAt: -1 }).lean(),
    getRoster(lectureClass, lectureClass.subject),
  ]);
  const logs = await AttendLog.find({ sessionId: { $in: sessions.map((s) => String(s._id)) } })
    .select("sessionId studentId attendanceMethod").lean();
  const logsBySession = new Map(sessions.map((s) => [String(s._id), []]));
  for (const l of logs) logsBySession.get(l.sessionId).push(l);

  const history = sessions.map((session) => {
    const students = rosterWithStatus(roster, logsBySession.get(String(session._id)))
      .map(({ name, rollNo, status }) => ({ name, rollNo, status }));
    return {
      sessionId: session._id, date: session.date, openedAt: session.openedAt,
      finalized: Boolean(session.finalizedAt) || isLocked(session), students,
      presentCount: students.filter((s) => s.status === "P").length, total: students.length,
    };
  });

  const students = roster.map((s, i) => ({
    name: s.name, rollNo: s.rollNo, hasAccount: Boolean(s.studentId),
    ...summary(history.filter((h) => h.students[i].status === "P").length, history.length),
  }));
  return { from, to, history, students, defaulters: students.filter((s) => s.isDefaulter) };
};
