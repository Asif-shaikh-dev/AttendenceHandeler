const AttendStudent = require("../models/AttendStudent");
const Template = require("../models/TeacherStudentTemplate");
const { sameText } = require("../utils/classes");

const takesSubject = (subjects, subject) =>
  !subjects?.length || subjects.some((s) => sameText(s, subject));

// Everyone in a class, by roll number: the official list joined with app accounts.
const getClassList = async ({ department, year, division }) => {
  const key = { department, year, division };
  const [templates, students] = await Promise.all([
    Template.find(key).lean(),
    AttendStudent.find(key).select("name rollNo email").lean(),
  ]);

  const roster = new Map();
  for (const { students: list } of templates) {
    for (const s of list) {
      roster.set(Number(s.rollNo), { rollNo: Number(s.rollNo), name: s.name, listName: s.name, subjects: s.subjects || [] });
    }
  }
  for (const s of students) {
    const rollNo = Number(s.rollNo);
    roster.set(rollNo, { subjects: [], ...roster.get(rollNo), rollNo, name: s.name, studentId: String(s._id), email: s.email });
  }
  return [...roster.values()].sort((a, b) => a.rollNo - b.rollNo);
};

// Everyone in a class who takes the subject.
const getRoster = async (lectureClass, subject) =>
  (await getClassList(lectureClass)).filter((s) => takesSubject(s.subjects, subject));

// The subjects a student chose at admission. An empty list means it was never entered.
const admissionSubjects = async ({ department, year, division, rollNo }) => {
  const templates = await Template.find({ department, year, division }).lean();
  const entry = templates.flatMap((t) => t.students).find((s) => Number(s.rollNo) === Number(rollNo));
  return entry?.subjects || [];
};

// Attendance is stored by account id, or by roll number if the teacher marked someone without an account.
const logIds = ({ studentId, rollNo }) => [studentId, `roll:${Number(rollNo)}`].filter(Boolean);

module.exports = { getClassList, getRoster, admissionSubjects, takesSubject, logIds };
