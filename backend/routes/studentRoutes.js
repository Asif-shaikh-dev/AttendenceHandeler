const express = require("express");
const router = express.Router();
const TemplateModel = require('../models/TeacherStudentTemplate');
const Student = require("../models/AttendStudent");
const Session = require("../models/AttendSession");
const AttendLog = require("../models/AttendLog");

const {
  registerStudent,
  loginStudent,
  scanQR,
  markFaceAttendance
} = require("../controllers/studentController");
const AttendStudent = require("../models/AttendStudent");

router.post("/register", registerStudent);
router.post("/login", loginStudent);
router.post("/scan", scanQR);
router.post('/face-attendance', markFaceAttendance);


router.get('/template', async (req, res) => {
  const { division, year } = req.query;

  try {
    if (!division || !year) {
      return res.status(400).json({ error: 'Division and year are required' });
    }

    const templateDocs = await TemplateModel.find({ division, year });
    // console.log('Fetched template documents:', templateDocs, 'for division:', division, 'year:', year);
    if (!templateDocs.length) {
      return res.status(200).json({ students: [] });
    }
    // console.log('yaha tak aaya');

    const allStudents =  templateDocs?.flatMap(doc => doc.students || []);
    res.json({ students: allStudents });
    // console.log('Fetched template students:', allStudents, 'students for division:', division, 'year:', year);
  } catch (err) {
    console.log('Template fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch template students' });
  }
});

router.get('/:id', async (req, res) => {
  const student = await AttendStudent.findById(req.params.id);
  res.json(student);
});
// GET /students/template?division=A&year=FY

// GET /students/:id/attendance-stats
router.get('/:id/attendance-stats', async (req, res) => {
  try {
    const { id } = req.params;
    const student = await Student.findById(id);
    
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Get all sessions for this student's year/division
    const allSessions = await Session.find({
      year: student.year,
      division: student.division
    }).countDocuments();

    console.log(`\n\nTotal sessions for year ${student.year} division ${student.division}:`, allSessions);

    // Get all attendance logs for this student
    const attendedSessions = await AttendLog.find({
      studentId: id
    }).countDocuments();

  

    console.log(`\n\nTotal attended sessions for student ${id}:`, attendedSessions);

    // Calculate subject-wise attendance
    const subjects = await Session.distinct('subject', {
      year: student.year,
      division: student.division
    });

    console.log('\n\nSubjects for attendance calculation:', subjects);

    const subjectAttendance = await Promise.all(
      subjects.map(async (subject) => {
        const totalClassesForSubject = await Session.countDocuments({
          year: student.year,
          division: student.division,
          subject: subject
        });

        const attendedClassesForSubject = await AttendLog.countDocuments({
          studentId: id,
          subject: subject
        });

        const percentage = totalClassesForSubject > 0 
          ? (attendedClassesForSubject / totalClassesForSubject) * 100 
          : 0;

        return {
          subject,
          totalClasses: totalClassesForSubject,
          attendedClasses: attendedClassesForSubject,
          percentage: percentage.toFixed(1),
          isDefaulter: percentage < 75
        };
      })
    );

    console.log('\n\nSubject-wise attendance:', subjectAttendance);

    const overallPercentage = allSessions > 0 
      ? (attendedSessions / allSessions) * 100 
      : 0;

    // Update student record
    await Student.findByIdAndUpdate(id, {
      attendanceStats: {
        totalClasses: allSessions,
        attendedClasses: attendedSessions,
        attendancePercentage: overallPercentage.toFixed(1)
      },
      subjectAttendance
    });

    console.log(`\n\nOverall attendance percentage for student ${id}:`, overallPercentage.toFixed(1));

    res.json({
      success: true,
      overall: {
        totalClasses: allSessions,
        attendedClasses: attendedSessions,
        percentage: overallPercentage.toFixed(1),
        isDefaulter: overallPercentage < 75
      },
      subjects: subjectAttendance
    });

  } catch (error) {
    console.error('Error calculating attendance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post("/generate", async (req, res) => {
  const {
    teacherId,
    division,
    subject,
    year,
    startDate,
    totalSessions
  } = req.body;

  try {
    const sessions = [];

    for (let i = 0; i < totalSessions; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);

      sessions.push({
        teacherId,
        division,
        subject,
        year,
        date: d.toISOString().split("T")[0],
        qrHash: `dummy_${Date.now()}_${i}`,
        teacherLocation: {
          latitude: 18.5,
          longitude: 73.8,
          accuracy: 5,
          timestamp: Date.now()
        }
      });
    }

    await AttendSession.insertMany(sessions, { ordered: false });

    res.json({ success: true, created: sessions.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
