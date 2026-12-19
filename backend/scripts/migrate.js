// One-time update of old data for the new rules.
//   node scripts/migrate.js                                   preview, changes nothing
//   node scripts/migrate.js --apply                           make the changes
//   node scripts/migrate.js --department=TEACHERID:BSC_CS     set a teacher's department
// Take a database backup before using --apply.
const mongoose = require("mongoose");
const { dayOf, academicYearOf } = require("../utils/time");

const OLD_INDEX = "teacherId_1_division_1_subject_1_date_1_year_1";
const normalRoll = (r) => (/^\s*\d+(\.0+)?\s*$/.test(String(r)) ? String(Number(r)) : String(r));

const groupBy = (rows, keyOf) => {
  const groups = new Map();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) || []), row]);
  return groups;
};

async function migrate(db, { apply = false, departments = {}, log = console.log } = {}) {
  const students = db.collection("attendstudents");
  const teachers = db.collection("attendteachers");
  const sessions = db.collection("attendsessions");
  const logs = db.collection("attendlogs");
  const faces = db.collection("faceencodings");
  const result = { changes: 0, conflicts: [] };

  const update = async (collection, _id, set) => {
    result.changes += 1;
    if (apply) await collection.updateOne({ _id }, { $set: set });
  };
  const conflict = (text) => { result.conflicts.push(text); log(`NEEDS YOU: ${text}`); };
  const reportDuplicates = (rows, label, keyOf) => {
    for (const [key, group] of groupBy(rows, keyOf)) {
      if (group.length > 1) conflict(`${group.length} ${label} share "${key}": ids ${group.map((g) => g._id).join(", ")}`);
    }
  };

  // Students and teachers: one spelling per email and roll number.
  const allStudents = await students.find({}, { projection: { password: 0 } }).toArray();
  for (const s of allStudents) {
    const email = String(s.email).trim().toLowerCase();
    const rollNo = normalRoll(s.rollNo);
    if (email !== s.email || rollNo !== s.rollNo) await update(students, s._id, { email, rollNo });
    Object.assign(s, { email, rollNo });
  }
  reportDuplicates(allStudents, "students", (s) => s.email);
  reportDuplicates(allStudents, "students", (s) => `${s.department} ${s.year} ${s.division} roll ${s.rollNo}`);

  const allTeachers = await teachers.find({}, { projection: { password: 0 } }).toArray();
  for (const t of allTeachers) {
    const email = String(t.email).trim().toLowerCase();
    if (email !== t.email) await update(teachers, t._id, { email });
    t.email = email;
  }
  reportDuplicates(allTeachers, "teachers", (t) => t.email);
  reportDuplicates(allTeachers, "teachers", (t) => t.teacherId);

  // Sessions: work out department and opening time from who attended.
  const departmentOf = new Map(allStudents.map((s) => [String(s._id), s.department]));
  const oldSessions = await sessions.find({ academicYear: { $exists: false } }).toArray();
  const logsBySession = groupBy(await logs.find().toArray(), (l) => String(l.sessionId));
  const seen = new Map(); // teacherId -> departments seen
  const plans = [];
  for (const s of oldSessions) {
    const own = logsBySession.get(String(s._id)) || [];
    const counts = [...groupBy(own.map((l) => departmentOf.get(String(l.studentId))).filter(Boolean), (d) => d)]
      .sort((a, b) => b[1].length - a[1].length);
    const department = counts[0]?.[0] || null;
    if (counts.length > 1) log(`Note: session ${s._id} had several departments, using ${department}`);
    if (department) seen.set(s.teacherId, (seen.get(s.teacherId) || new Set()).add(department));
    const times = own.map((l) => new Date(l.timestamp).getTime()).filter(Number.isFinite);
    // Nobody attended: the old app created these just by opening the screen.
    const openedAt = own.length ? new Date(times.length ? Math.min(...times) : `${s.date}T06:30:00Z`) : null;
    plans.push({ s, department, openedAt });
  }

  for (const t of allTeachers) {
    if (t.department) continue;
    const found = [...(seen.get(t.teacherId) || [])];
    t.department = departments[t.teacherId] || (found.length === 1 ? found[0] : null);
    if (t.department) await update(teachers, t._id, { department: t.department });
    else conflict(`teacher ${t.teacherId} (${t.name}) has no department. Use --department=${t.teacherId}:BSC_CS`);
  }

  // Teachers can only use classes on their own list, so fill it from the lectures they already took.
  const pastSessions = await sessions.find({}).toArray();
  const departmentBySession = new Map(plans.map(({ s, department }) => [String(s._id), department]));
  for (const t of allTeachers) {
    if (t.classes?.length) continue;
    const classes = new Map();
    for (const s of pastSessions.filter((x) => x.teacherId === t.teacherId && x.openedAt !== null)) {
      const department = s.department || departmentBySession.get(String(s._id)) || t.department;
      if (!department || !s.year || !s.division || !s.subject) continue;
      const item = { subject: s.subject, department, year: s.year, division: s.division };
      classes.set(Object.values(item).join("|"), item);
    }
    if (classes.size) await update(teachers, t._id, { classes: [...classes.values()] });
  }

  let empty = 0;
  for (const { s, department, openedAt } of plans) {
    if (!openedAt) empty += 1;
    const day = new Date(`${s.date || dayOf()}T06:30:00Z`);
    await update(sessions, s._id, {
      department: department || allTeachers.find((t) => t.teacherId === s.teacherId)?.department || null,
      academicYear: academicYearOf(day),
      openedAt,
      closesAt: openedAt && new Date(openedAt.getTime() + 10 * 60 * 1000),
      isOpen: false,
    });
  }
  if (empty) log(`${empty} old session(s) had no attendance and will no longer count as classes`);

  const known = new Set((await sessions.find({}, { projection: { _id: 1 } }).toArray()).map((s) => String(s._id)));
  const orphans = [...logsBySession].filter(([id]) => !known.has(id)).reduce((n, [, l]) => n + l.length, 0);
  if (orphans) log(`${orphans} attendance record(s) point to deleted or fake sessions and will not count`);

  reportDuplicates(await faces.find({}, { projection: { studentId: 1 } }).toArray(), "face records", (f) => String(f.studentId));

  if (apply) {
    const names = (await sessions.indexes().catch(() => [])).map((i) => i.name);
    for (const old of [OLD_INDEX, "one_open_session"]) {
      if (names.includes(old)) await sessions.dropIndex(old);
    }
    if (!result.conflicts.some((c) => c.includes("face records"))) {
      await faces.createIndex({ studentId: 1 }, { unique: true });
    }
  }
  log(`${apply ? "Changed" : "Would change"} ${result.changes} record(s). ${result.conflicts.length} item(s) need you.`);
  if (!apply) log("Preview only. Run again with --apply after taking a backup.");
  return result;
}

module.exports = { migrate };

if (require.main === module) {
  require("dotenv").config({ quiet: true });
  const args = process.argv.slice(2);
  const departments = Object.fromEntries(
    args.filter((a) => a.startsWith("--department=")).map((a) => {
      const value = a.slice("--department=".length);
      const i = value.lastIndexOf(":");
      return [value.slice(0, i), value.slice(i + 1)];
    })
  );
  mongoose.connect(process.env.MONGO_URI)
    .then(() => migrate(mongoose.connection.db, { apply: args.includes("--apply"), departments }))
    .catch((err) => { console.error("Migration failed:", err.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
