const express = require("express");
const router = express.Router();

const {
  registerStudent,
  loginStudent,
  scanQR,
} = require("../controllers/studentController");
const AttendStudent = require("../models/AttendStudent");

router.post("/register", registerStudent);
router.post("/login", loginStudent);
router.post("/scan", scanQR);
router.get('/:id', async (req, res) => {
  const student = await AttendStudent.findById(req.params.id);
  res.json(student);
});

module.exports = router;
