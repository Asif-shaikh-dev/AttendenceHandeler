const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const AttendStudent = require("../models/AttendStudent");
const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const TeacherStudentTemplate = require('../models/TeacherStudentTemplate')
const crypto = require('crypto');
const JWT_SECRET = process.env.JWT_SECRET;

// Register Student
exports.registerStudent = async (req, res) => {
  const { 
    name, email, password, department, division, year, rollNo,
    deviceId, deviceInfo // NEW: Device information
  } = req.body;
  try {
    if (!deviceId || !deviceInfo) {
      return res.status(400).json({ message: "Device information required" });
    }
    // Step 1: Check if rollNo exists in template
    const template = await TeacherStudentTemplate.findOne({ year, division, department });
    
    if (!template) {
      return res.status(404).json({ message: "Student template not found for given year/division/department" });
    }
    // console.log("Template Found:", template);
    const matchedStudent = template.students.find(
      (student) => student.rollNo === Number(rollNo) 
    );
    // console.log("Matched Student:", matchedStudent);
    if (!matchedStudent) {
      return res.status(400).json({ message: "RollNo does not exist!" });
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

     // 🔐 Step 3: Check if device is already registered
     const deviceExists = await AttendStudent.findOne({ deviceId });
     if (deviceExists) {
       return res.status(400).json({ 
         message: "This device is already registered with another student account",
         deviceInfo: deviceExists.deviceInfo.deviceName || "Unknown Device"
       });
     }
 

    // Step 3: Register the student
    const hashed = await bcrypt.hash(password, 10);
    const student = new AttendStudent({ 
      name, email, password: hashed, department, division, year, rollNo,
      deviceId,
      deviceInfo: {
        ...deviceInfo,
        registeredAt: new Date()
      }
    });
    await student.save();

    res.status(201).json({ message: "Registered successfully" });

  } catch (err) {
    console.error("Registration Error:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// Login Student
exports.loginStudent = async (req, res) => {
  const { email, password, deviceId, deviceInfo } = req.body;
  try {
    const student = await AttendStudent.findOne({ email });
    if (!student) return res.status(400).json({ message: "Student not found" });

    const match = await bcrypt.compare(password, student.password);
    if (!match) return res.status(401).json({ message: "Invalid password" });

     // 🔐 Device Verification
     if (!deviceId) {
      return res.status(400).json({ message: "Device ID required" });
    }

    if (student.deviceId !== deviceId) {
      // Log security violation
      console.error(`🚨 SECURITY ALERT: Student ${student.email} tried to login from unauthorized device`);
      console.error(`Registered Device: ${student.deviceId}`);
      console.error(`Login Attempt Device: ${deviceId}`);
      
      return res.status(403).json({ 
        message: "Unauthorized device. Please use your registered device.",
        registeredDevice: student.deviceInfo?.deviceName || "Unknown"
      });
    }
    if (deviceInfo) {
      student.deviceInfo = {
        ...student.deviceInfo,
        ...deviceInfo,
        lastLoginAt: new Date()
      };
      await student.save();
    }


    const token = jwt.sign({ id: student._id }, JWT_SECRET, { expiresIn: "1d" });
    res.json({ 
      token, 
      student: {
        ...student.toObject(),
        password: undefined // Don't send password
      }
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

// Scan QR and Mark Attendance
exports.scanQR = async (req, res) => {
  const { studentId, qrData, studentLocation, deviceId } = req.body;

  try {
    const student = await AttendStudent.findById(studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });

    if (!deviceId || student.deviceId !== deviceId) {
      console.error(`🚨 SECURITY ALERT: Fake attendance attempt by ${student.email}`);
      console.error(`Expected Device: ${student.deviceId}, Got: ${deviceId}`);
      
      return res.status(403).json({ 
        message: "Unauthorized device detected. Scan blocked.",
        action: "SECURITY_VIOLATION"
      });
    }




    // Check division match
    if (student.division !== qrData.division ) {
      return res.status(400).json({ message: "Division mismatch" });
    }else if(student.year!== qrData.year){
      return res.status(400).json({ message: "Year mismatch" });
    }

    // Check cooldown (30 mins)
    const now = new Date();
    // if (student.lastScanAt && now - new Date(student.lastScanAt) < 30 * 60 * 1000) {
    //   return res.status(403).json({ message: "Scan blocked: wait 30 minutes" });
    // }

    // const logCount = await AttendLog.countDocuments();
    // if (logCount >= 100) {
    //   const oldestLog = await AttendLog.findOne().sort({ createdAt: 1 }); // Oldest first
    //   if (oldestLog) await oldestLog.deleteOne(); // Delete the oldest
    // }

    // Create attendance log
    const log = new AttendLog({ 
      studentId, 
      sessionId: qrData.sessionId ,
      deviceId, // Track which device was used
      location: studentLocation, // Store GPS coordinates
      securityHash: crypto.createHash('sha256')
        .update(`${studentId}-${deviceId}-${Date.now()}`)
        .digest('hex')
    });
    await log.save();

    // Update last scan time
    student.lastScanAt = now;
    await student.save();

    res.json({ message: "Attendance marked successfully" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};


// Add this route to your student controller - exactly like scanQR but for face verification

// Mark Attendance via Face Recognition (same logic as scanQR)
exports.markFaceAttendance = async (req, res) => {
  const { studentId, sessionData, studentLocation, deviceId } = req.body;

  try {
    const student = await AttendStudent.findById(studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });
    // console.log('clara0',studentId, sessionData, studentLocation, deviceId)
    // Same device security check as scanQR
    if (!deviceId || student.deviceId !== deviceId) {
      console.error(`🚨 SECURITY ALERT: Fake attendance attempt by ${student.email}`);
      console.error(`Expected Device: ${student.deviceId}, Got: ${deviceId}`);
      
      return res.status(403).json({ 
        message: "Unauthorized device detected. Scan blocked.",
        action: "SECURITY_VIOLATION"
      });
    }

    // Same validation as scanQR
    if (student.division !== sessionData.division) {
      return res.status(400).json({ message: "Division mismatch" });
    } else if (student.year !== sessionData.year) {
      return res.status(400).json({ message: "Year mismatch" });
    }

    // // Same cooldown check (30 mins)
    const now = new Date();
    // if (student.lastScanAt && now - new Date(student.lastScanAt) < 30 * 60 * 1000) {
    //   return res.status(403).json({ message: "Scan blocked: wait 30 minutes" });
    // }
    // console.log('chalra1')
    
    // Create exact same attendance log as scanQR
    const log = new AttendLog({ 
      studentId, 
      sessionId: sessionData.sessionId,
      deviceId,
      location: studentLocation,
      securityHash: crypto.createHash('sha256')
      .update(`${studentId}-${deviceId}-${Date.now()}`)
      .digest('hex')
    });
    await log.save();
    // console.log('chalra2')
    
    // Same update as scanQR
    student.lastScanAt = now;
    await student.save();
    // console.log('chalra3')
    
    res.json({ message: "Attendance marked successfully" });
    
    // console.log('chalra4')
  } catch (err) {
    console.error("Face Attendance Error:", err);
    res.status(500).json({ message: "Server error" });
  }
};