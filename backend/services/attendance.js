const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const AttendTeacher = require("../models/AttendTeacher");
const { getClassList, getRoster, admissionSubjects, takesSubject, logIds } = require("./classList");
const { sameText } = require("../utils/classes");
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

// A student as the attendance functions need them. Someone on the class list without an
// app account has no studentId; their marks are kept under the roll number.
const personOf = (student) => ({
  department: student.department, year: student.year, division: student.division,
  rollNo: student.rollNo, studentId: String(student._id),
});

const teacherNames = async (sessions) => {
  const ids = [...new Set(sessions.map((s) => s.teacherId))];
  const teachers = await AttendTeacher.find({ teacherId: { $in: ids } }).select("teacherId name").lean();
  return new Map(teachers.map((t) => [t.teacherId, t.name]));
};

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
    studentId: { $in: logIds(student) },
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
  const lectures = (await studentLectures(personOf(student), { academicYear: academicYearOf() }))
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
  const lectures = await studentLectures(personOf(student), { date: { $gte: `${month}-01`, $lte: `${month}-31` } });
  const names = await teacherNames(lectures.map((l) => l.session));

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

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekdayOf = (day) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday is 0

// Everything about one student's attendance this academic year: when they were absent,
// in which subjects, on which weekdays, month by month, and their streaks.
// `onlySubjects` limits it to some subjects (for example those a teacher teaches).
exports.attendanceReport = async (person, { onlySubjects } = {}) => {
  const academicYear = academicYearOf();
  let lectures = await studentLectures(person, { academicYear });
  if (onlySubjects) lectures = lectures.filter((l) => onlySubjects.some((s) => sameText(s, l.session.subject)));
  const names = await teacherNames(lectures.map((l) => l.session));
  const item = ({ session, status, method }) => ({
    sessionId: session._id, date: session.date, openedAt: session.openedAt, subject: session.subject,
    teacherName: names.get(session.teacherId) || "", status, method: method || null,
  });

  const decided = lectures.filter((l) => l.status !== "open"); // oldest first
  const present = decided.filter((l) => l.status === "present").length;

  const subjects = new Map();
  const months = new Map();
  const weekdays = WEEKDAYS.map((day) => ({ day, absent: 0, total: 0 }));
  const days = new Map();
  for (const { session, status } of decided) {
    const absent = status === "absent";
    const subject = subjects.get(session.subject) || { attended: 0, total: 0, lastAbsent: null };
    subject.total += 1;
    if (absent) subject.lastAbsent = session.date;
    else subject.attended += 1;
    subjects.set(session.subject, subject);

    const month = months.get(session.date.slice(0, 7)) || { attended: 0, total: 0 };
    month.total += 1;
    if (!absent) month.attended += 1;
    months.set(session.date.slice(0, 7), month);

    const weekday = weekdays[weekdayOf(session.date)];
    weekday.total += 1;
    if (absent) weekday.absent += 1;

    const day = days.get(session.date) || { absent: 0, total: 0 };
    day.total += 1;
    if (absent) day.absent += 1;
    days.set(session.date, day);
  }

  // Streaks count lectures in the order they were held.
  let best = 0;
  let run = 0;
  let worstAbsentRun = 0;
  let absentRun = 0;
  for (const { status } of decided) {
    if (status === "present") {
      run += 1;
      absentRun = 0;
    } else {
      run = 0;
      absentRun += 1;
    }
    best = Math.max(best, run);
    worstAbsentRun = Math.max(worstAbsentRun, absentRun);
  }
  const current = run; // present in a row, up to the latest lecture

  const absences = decided.filter((l) => l.status === "absent").map(item).reverse(); // newest first
  const dayList = [...days];
  return {
    academicYear,
    overall: summary(present, decided.length),
    absentCount: decided.length - present,
    subjects: [...subjects]
      .map(([subject, r]) => ({ subject, ...summary(r.attended, r.total), absent: r.total - r.attended, lastAbsent: r.lastAbsent }))
      .sort((a, b) => Number(a.percentage) - Number(b.percentage)),
    months: [...months].map(([month, r]) => ({ month, ...summary(r.attended, r.total) })),
    weekdays,
    days: {
      fullyAbsent: dayList.filter(([, d]) => d.absent === d.total).map(([day]) => day).reverse(),
      partlyAbsent: dayList.filter(([, d]) => d.absent > 0 && d.absent < d.total).length,
      fullyPresent: dayList.filter(([, d]) => d.absent === 0).length,
    },
    streaks: { current, best, worstAbsentRun },
    lastAbsent: absences[0] || null,
    absences,
    recent: decided.slice(-10).map(item).reverse(),
  };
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

// One class over many lectures: every mark that was possible, and each student's own result.
const classAttendance = async (sessions) => {
  const { department, year, division } = sessions[0];
  const [students, logs] = await Promise.all([
    getClassList({ department, year, division }),
    AttendLog.find({ sessionId: { $in: sessions.map((s) => String(s._id)) } }).select("sessionId studentId").lean(),
  ]);
  const marks = new Set(logs.map((l) => `${l.sessionId}|${l.studentId}`));
  const results = students.map((student) => {
    const mine = sessions.filter((s) => takesSubject(student.subjects, s.subject));
    const ids = logIds(student);
    const attended = mine.filter((s) => ids.some((id) => marks.has(`${s._id}|${id}`))).length;
    return { attended, total: mine.length };
  }).filter((r) => r.total > 0);
  return {
    year, division, lectures: sessions.length, students: results.length,
    attended: results.reduce((n, r) => n + r.attended, 0),
    possible: results.reduce((n, r) => n + r.total, 0),
    below: results.filter((r) => summary(r.attended, r.total).isDefaulter).length,
  };
};

// Attendance of whole departments, with a row for each class. Lectures still open are left out,
// because students can still mark them.
exports.departmentAttendance = async (departments, when) => {
  const sessions = (await AttendSession.find({ department: { $in: departments }, openedAt: { $ne: null }, ...when })
    .select("department year division subject isOpen closesAt").lean()).filter((s) => !isLive(s));
  const classes = new Map(departments.map((d) => [d, new Map()]));
  for (const s of sessions) {
    const own = classes.get(s.department);
    const key = `${s.year}|${s.division}`;
    if (!own.has(key)) own.set(key, []);
    own.get(key).push(s);
  }
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const percentageOf = (rows) => {
    const possible = sum(rows, "possible");
    return possible ? summary(sum(rows, "attended"), possible).percentage : null; // null: nothing to count
  };
  return Promise.all(departments.map(async (department) => {
    const rows = [];
    // One class at a time, so a full year of marks is never in memory at once.
    for (const list of classes.get(department).values()) rows.push(await classAttendance(list));
    return {
      department,
      percentage: percentageOf(rows),
      lectures: sum(rows, "lectures"), students: sum(rows, "students"), below: sum(rows, "below"),
      classes: rows
        .map((r) => ({
          year: r.year, division: r.division, percentage: percentageOf([r]),
          lectures: r.lectures, students: r.students, below: r.below,
        }))
        .sort((a, b) => Number(a.percentage ?? 101) - Number(b.percentage ?? 101)), // lowest first
    };
  }));
};

// Lectures between two days, or of a whole academic year when `academicYear` is given.
exports.classHistory = async ({ teacherId, lectureClass, from, to, academicYear }) => {
  const when = academicYear ? { academicYear } : { date: { $gte: from, $lte: to } };
  const [sessions, roster] = await Promise.all([
    AttendSession.find({ teacherId, ...lectureClass, openedAt: { $ne: null }, ...when })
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

exports.personOf = personOf;
exports.REQUIRED_PERCENT = REQUIRED_PERCENT;
