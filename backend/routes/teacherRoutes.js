const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const AttendTeacher = require("../models/AttendTeacher");
const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const AttendStudent = require("../models/AttendStudent");
const Template = require("../models/TeacherStudentTemplate");


const {
  loginTeacher,
  generateQR,
} = require("../controllers/teacherController");

// Teacher login
router.post("/login", loginTeacher);

// Generate QR
router.post("/generate-qr", generateQR);

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, subject, teacherId,year } = req.body;

    const existing = await AttendTeacher.findOne({ email });
    if (existing) return res.status(400).json({ message: "Teacher already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const teacher = new AttendTeacher({
      name,
      email,
      password: hashedPassword,
      subject,
      teacherId,
      year
    });

    await teacher.save();
    res.status(201).json({ message: "Teacher created", teacher });
  } catch (err) {
    res.status(500).json({ message: "Error creating teacher" });
  }
});
router.get('/history/:teacherId', async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { division } = req.query;
    // console.log(division,teacherId)
    if (!teacherId) {
      return res.status(400).json({ message: 'Missing teacherId in URL params' });
    }

    // ✅ Step 1: Fetch teacher details
    const teacher = await AttendTeacher.findOne({ teacherId });
    if (!teacher) {
      return res.status(404).json({ message: 'Teacher not found' });
    }

    // ✅ Step 2: Calculate 30-day range
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - 30);

    // ✅ Step 3: Build session query
    const sessionQuery = {
      teacherId,
      date: { $gte: fromDate.toISOString().slice(0, 10) }, // Only past 30 days
      year: teacher.year,
    };
    if (division) sessionQuery.division = division;
    // console.log("session qwery: ",sessionQuery)

    const sessions = await AttendSession.find(sessionQuery).sort({ date: -1 });
    // console.log(sessions)
    // ✅ Step 4: If no sessions found
    if (!sessions.length) {
      return res.json({
        teacher: teacher.name,
        subject: teacher.subject,
        history: [],
        message: 'No sessions found in the last 30 days.',
      });
    }

    const history = [];

    // ✅ Step 5: Loop through sessions and fetch logs
    for (const session of sessions) {
      const logs = await AttendLog.find({ sessionId: session._id });
      const presentIds = logs.map((l) => l.studentId);

      const students = await AttendStudent.find({
        division: session.division,
        year: teacher.year,
      });

      const list = students.map((s) => ({
        name: s.name,
        rollNo: s.rollNo,
        status: presentIds.includes(s._id.toString()) ? 'P' : 'A',
      }));

      history.push({
        sessionId: session._id,
        date: session.date,
        subject: session.subject,
        division: session.division,
        students: list,
        presentCount: list.filter((s) => s.status === 'P').length,
        total: list.length,
      });
    }

    res.json({
      teacher: teacher.name,
      subject: teacher.subject,
      history,
    });

  } catch (err) {
    console.error('📛 History route error:', err);
    res.status(500).json({ message: 'Server error while fetching history' });
  }
});




// POST /teachers/toggle-presenty
router.post('/toggle-presenty', async (req, res) => {
  const { teacherId, active } = req.body;

  try {
    const teacher = await AttendTeacher.findOne({ teacherId });
    if (!teacher) return res.status(404).json({ error: 'Teacher not found' });
    
    console.log(active)
    teacher.presentyActive = active;
    await teacher.save();

    res.json({ success: true, message: `Presenty ${active ? 'activated' : 'deactivated'}` });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /teachers/:teacherId
router.get('/:teacherId', async (req, res) => {
  const teacher = await AttendTeacher.findOne({ teacherId: req.params.teacherId });
  if (!teacher) return res.status(404).json({ error: 'Teacher not found' });
  res.json(teacher);
});

// ✅ GET /teachers/validate-session/:sessionId
router.get('/validate-session/:sessionId', async (req, res) => {
  try {
    const session = await AttendSession.findById(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const teacher = await AttendTeacher.findOne({ teacherId: session.teacherId });
    if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

    res.json({ presentyActive: teacher.presentyActive === true });
  } catch (err) {
    console.error('Validation error:', err);
    res.status(500).json({ error: 'Server error during validation' });
  }
});




// ✅ BACKEND: GET /monitor/:sessionId
// router.get('/monitor/:sessionId', async (req, res) => {
//   try {
//     const { sessionId } = req.params;

//     // Get all logs for this session
//     const logs = await AttendLog.find({ sessionId }).populate('studentId', 'name rollNo division');

//     // Extract present student IDs
//     const presentIds = logs
//       .map(log => log.studentId && log.studentId._id?.toString())
//       .filter(id => !!id);
//     const presentIdSet = new Set(presentIds);

//     // Get the session to identify the division
//     const session = await AttendSession.findById(sessionId);
//     if (!session) return res.status(404).json({ message: 'Session not found' });

//     // Get all students from same division
//     const allStudents = await AttendStudent.find({ division: session.division });

//     // Build response summary
//     const students = allStudents.map(s => ({
//       _id: s._id,
//       name: s.name,
//       rollNo: s.rollNo,
//       present: presentIdSet.has(s._id.toString()),
//     }));

//     const presentCount = students.filter(s => s.present).length;
//     console.log(students)
//     res.json({
//       total: students.length,
//       present: presentCount,
//       students,
//     });
//   } catch (err) {
//     console.error('Attendance summary error:', err);
//     res.status(500).json({ message: 'Server error' });
//   }
// });


// POST /teachers/register-template-student
router.post("/register-template-student", async (req, res) => {
  const { teacherId, year, division, department, name, rollNo } = req.body;

  try {
    const teacher = await AttendTeacher.findOne({ teacherId });
    if (!teacher) return res.status(404).json({ message: "Teacher not found" });

    const template = await Template.findOneAndUpdate(
      { teacherId: teacher._id, year, division, department },
      {
        $addToSet: {
          students: { name, rollNo }
        }
      },
      { upsert: true, new: true }
    );

    res.json({ message: "Student added to template", template });
  } catch (err) {
    console.error("Template registration error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const teacher = await AttendTeacher.findById(req.params.id);
    if (!teacher) return res.status(404).json({ message: "Teacher not found" });
    res.json(teacher);
  } catch (err) {
    res.status(500).json({ message: "Error fetching teacher" });
  }
});





module.exports = router;
