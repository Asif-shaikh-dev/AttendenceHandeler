const express = require("express");
const { requireAuth } = require("../middleware/auth");
const AttendSession = require("../models/AttendSession");
const AttendStudent = require("../models/AttendStudent");
const AttendTeacher = require("../models/AttendTeacher");
const { admissionSubjects, takesSubject } = require("../services/classList");
const HttpError = require("../utils/httpError");

const router = express.Router();

// Open sessions for the logged-in student's own class.
router.get("/active", requireAuth("student"), async (req, res) => {
  const student = await AttendStudent.findById(req.user.id);
  if (!student) throw new HttpError(401, "Account not found. Please log in again");

  const found = await AttendSession.find({
    department: student.department,
    year: student.year,
    division: student.division,
    isOpen: true,
    closesAt: { $gt: new Date() },
  }).lean();
  const subjects = await admissionSubjects(student);
  const sessions = found.filter((s) => takesSubject(subjects, s.subject));
  const teachers = await AttendTeacher.find({ teacherId: { $in: sessions.map((s) => s.teacherId) } })
    .select("teacherId name").lean();
  const names = new Map(teachers.map((t) => [t.teacherId, t.name]));

  res.json(sessions.map((s) => ({
    sessionId: s._id,
    teacherName: names.get(s.teacherId) || "",
    subject: s.subject,
    date: s.date,
    remainingMs: Math.max(0, s.closesAt - Date.now()),
  })));
});

module.exports = router;
