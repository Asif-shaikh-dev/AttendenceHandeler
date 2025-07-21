const express = require("express");
const router = express.Router();
const TemplateModel = require('../models/TeacherStudentTemplate');

const {
  registerStudent,
  loginStudent,
  scanQR,
} = require("../controllers/studentController");
const AttendStudent = require("../models/AttendStudent");

router.post("/register", registerStudent);
router.post("/login", loginStudent);
router.post("/scan", scanQR);
router.get('/template', async (req, res) => {
  const { division, year } = req.query;

  try {
    if (!division || !year) {
      return res.status(400).json({ error: 'Division and year are required' });
    }

    const templateDocs = await TemplateModel.find({ division, year });

    if (!templateDocs.length) {
      return res.status(500).json({ students: [] });
    }

    const allStudents = templateDocs.flatMap(doc => doc.students || []);
    res.json({ students: allStudents });

  } catch (err) {
    console.error('Template fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch template students' });
  }
});

router.get('/:id', async (req, res) => {
  const student = await AttendStudent.findById(req.params.id);
  res.json(student);
});
// GET /students/template?division=A&year=FY




module.exports = router;
