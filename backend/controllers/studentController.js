const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const AttendStudent = require("../models/AttendStudent");
const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const TeacherStudentTemplate = require('../models/TeacherStudentTemplate')

const JWT_SECRET = process.env.JWT_SECRET;

// Register Student
exports.registerStudent = async (req, res) => {
  const { name, email, password, department, division, year, rollNo } = req.body;

  try {
    // Step 1: Check if rollNo exists in template
    const template = await TeacherStudentTemplate.findOne({ year, division, department });
    
    if (!template) {
      return res.status(404).json({ message: "Student template not found for given year/division/department" });
    }
    // console.log("Template Found:", template);
    const matchedStudent = template.students.find(
      (student) => student.rollNo === Number(rollNo) 
    );
    console.log("Matched Student:", matchedStudent);
    if (!matchedStudent) {
      return res.status(400).json({ message: "Student does not exist in template app" });
    }

    // Step 2: Check if already registered
    const exists = await AttendStudent.findOne({
      department,
      year,
      $or: [{ email }, { rollNo }]
    });

    if (exists) {
      const reason = exists.email === email ? "Email" : "Roll No";
      return res.status(400).json({ message: `${reason} already registered` });
    }

    // Step 3: Register the student
    const hashed = await bcrypt.hash(password, 10);
    const student = new AttendStudent({ name, email, password: hashed, department, division, year, rollNo });
    await student.save();

    res.status(201).json({ message: "Registered successfully" });

  } catch (err) {
    console.error("Registration Error:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// Login Student
exports.loginStudent = async (req, res) => {
  const { email, password } = req.body;
  try {
    const student = await AttendStudent.findOne({ email });
    if (!student) return res.status(400).json({ message: "Student not found" });

    const match = await bcrypt.compare(password, student.password);
    if (!match) return res.status(401).json({ message: "Invalid password" });

    const token = jwt.sign({ id: student._id }, JWT_SECRET, { expiresIn: "1d" });
    res.json({ token, student });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

// Scan QR and Mark Attendance
exports.scanQR = async (req, res) => {
  const { studentId, qrData } = req.body; // qrData = { sessionId, division, date,year }

  try {
    const student = await AttendStudent.findById(studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });

    // Check division match
    if (student.division !== qrData.division ) {
      return res.status(400).json({ message: "Division mismatch" });
    }else if(student.year!== qrData.year){
      return res.status(400).json({ message: "Year mismatch" });
    }

    // Check cooldown (30 mins)
    const now = new Date();
    if (student.lastScanAt && now - new Date(student.lastScanAt) < 30 * 60 * 1000) {
      return res.status(403).json({ message: "Scan blocked: wait 30 minutes" });
    }

    // const logCount = await AttendLog.countDocuments();
    // if (logCount >= 100) {
    //   const oldestLog = await AttendLog.findOne().sort({ createdAt: 1 }); // Oldest first
    //   if (oldestLog) await oldestLog.deleteOne(); // Delete the oldest
    // }

    // Create attendance log
    const log = new AttendLog({ studentId, sessionId: qrData.sessionId });
    await log.save();

    // Update last scan time
    student.lastScanAt = now;
    await student.save();

    res.json({ message: "Attendance marked successfully" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};
