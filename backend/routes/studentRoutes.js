const express = require("express");
const router = express.Router();
const TemplateModel = require('../models/TeacherStudentTemplate');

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




module.exports = router;
