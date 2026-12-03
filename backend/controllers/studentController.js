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
    deviceId, deviceInfo
  } = req.body;
  try {
    // if (!deviceId || !deviceInfo) {
    //   return res.status(400).json({ message: "Device information required" });
    // }
    
    const template = await TeacherStudentTemplate.findOne({ year, division, department });
    
    if (!template) {
      return res.status(404).json({ message: "Student template not found for given year/division/department" });
    }
    
    const matchedStudent = template.students.find(
      (student) => student.rollNo === Number(rollNo) 
    );
    
    if (!matchedStudent) {
      return res.status(400).json({ message: "RollNo does not exist!" });
    }

    const exists = await AttendStudent.findOne({
      department,
      year,
      $or: [{ email }, { rollNo }]
    });

    if (exists) {
      const reason = exists.email === email ? "Email" : "Roll No";
      return res.status(400).json({ message: `${reason} already registered` });
    }

    // const deviceExists = await AttendStudent.findOne({ deviceId });
    // if (deviceExists) {
    //   return res.status(400).json({ 
    //     message: "This device is already registered with another student account",
    //     deviceInfo: deviceExists.deviceInfo.deviceName || "Unknown Device"
    //   });
    // }

    const hashed = await bcrypt.hash(password, 10);
    const student = new AttendStudent({ 
      name, email, password: hashed, department, division, year, rollNo
      // deviceId,
      // deviceInfo: {
      //   ...deviceInfo,
      //   registeredAt: new Date()
      // }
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

    // if (!deviceId) {
    //   return res.status(400).json({ message: "Device ID required" });
    // }

    // if (student.deviceId !== deviceId) {
    //   console.error(`🚨 SECURITY ALERT: Student ${student.email} tried to login from unauthorized device`);
    //   console.error(`Registered Device: ${student.deviceId}`);
    //   console.error(`Login Attempt Device: ${deviceId}`);
      
    //   return res.status(403).json({ 
    //     message: "Unauthorized device. Please use your registered device.",
    //     registeredDevice: student.deviceInfo?.deviceName || "Unknown"
    //   });
    // }
    
    // if (deviceInfo) {
    //   student.deviceInfo = {
    //     ...student.deviceInfo,
    //     ...deviceInfo,
    //     lastLoginAt: new Date()
    //   };
    //   await student.save();
    // }

    const token = jwt.sign({ id: student._id }, JWT_SECRET, { expiresIn: "1d" });
    res.json({ 
      token, 
      student: {
        ...student.toObject(),
        password: undefined
      }
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

async function recalculateStudentAttendance(studentId) {
  const student = await AttendStudent.findById(studentId);
  if (!student) return;

  const allSessions = await AttendSession.countDocuments({
    year: student.year,
    division: student.division
  });

  const attendedSessions = await AttendLog.countDocuments({
    studentId: studentId
  });

  const subjects = await AttendSession.distinct('subject', {
    year: student.year,
    division: student.division
  });

  const subjectAttendance = await Promise.all(
    subjects.map(async (subject) => {
      const total = await AttendSession.countDocuments({
        year: student.year,
        division: student.division,
        subject: subject
      });

      const attended = await AttendLog.countDocuments({
        studentId: studentId,
        subject: subject
      });

      const percentage = total > 0 ? (attended / total) * 100 : 0;

      return {
        subject,
        totalClasses: total,
        attendedClasses: attended,
        percentage: percentage.toFixed(1),
        isDefaulter: percentage < 75
      };
    })
  );

  const overallPercentage = allSessions > 0 
    ? (attendedSessions / allSessions) * 100 
    : 0;

  await AttendStudent.findByIdAndUpdate(studentId, {
    attendanceStats: {
      totalClasses: allSessions,
      attendedClasses: attendedSessions,
      attendancePercentage: overallPercentage.toFixed(1)
    },
    subjectAttendance
  });
}

// ✅ FIXED: Scan QR and Mark Attendance
exports.scanQR = async (req, res) => {
  const { studentId, qrData, studentLocation, deviceId } = req.body;

  try {
    const student = await AttendStudent.findById(studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });

    // if (!deviceId || student.deviceId !== deviceId) {
    //   console.error(`🚨 SECURITY ALERT: Fake attendance attempt by ${student.email}`);
    //   console.error(`Expected Device: ${student.deviceId}, Got: ${deviceId}`);
      
    //   return res.status(403).json({ 
    //     message: "Unauthorized device detected. Scan blocked.",
    //     action: "SECURITY_VIOLATION"
    //   });
    // }

    // Check division match
    if (student.division !== qrData.division) {
      return res.status(400).json({ message: "Division mismatch" });
    } else if (student.year !== qrData.year) {
      return res.status(400).json({ message: "Year mismatch" });
    }

    // ✅ FIXED: Use qrData consistently
    const log = await new AttendLog({
      studentId: studentId,
      sessionId: qrData.sessionId,
      subject: qrData.subject,        // ✅ Fixed: Use qrData.subject
      division: qrData.division,
      year: qrData.year,
      teacherId: qrData.teacherId,    // ✅ Fixed: Use qrData.teacherId
      attendanceMethod: 'qr',
      studentLocation: studentLocation
    }).save();
    
    console.log('✅ Attendance log created:', log);
    
    // Recalculate attendance stats
    await recalculateStudentAttendance(studentId);

    // Update last scan time
    const now = new Date();
    student.lastScanAt = now;
    await student.save();

    res.json({ message: "Attendance marked successfully" });
  } catch (err) {
    console.error("QR Attendance Error:", err);
  
    // ✅ Duplicate attendance protection
    if (err.code === 11000) {
      return res.status(400).json({
        message: "Attendance already marked for this session"
      });
    }
  
    res.status(500).json({
      message: "Server error",
      error: err.message
    });
  }
  
};

// ✅ FIXED: Mark Attendance via Face Recognition
exports.markFaceAttendance = async (req, res) => {
  const { studentId, sessionData, studentLocation, deviceId } = req.body;

  try {
    const student = await AttendStudent.findById(studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });

    // // Same device security check as scanQR
    // if (!deviceId || student.deviceId !== deviceId) {
    //   console.error(`🚨 SECURITY ALERT: Fake attendance attempt by ${student.email}`);
    //   console.error(`Expected Device: ${student.deviceId}, Got: ${deviceId}`);
      
    //   return res.status(403).json({ 
    //     message: "Unauthorized device detected. Scan blocked.",
    //     action: "SECURITY_VIOLATION"
    //   });
    // }

    // Same validation as scanQR
    if (student.division !== sessionData.division) {
      return res.status(400).json({ message: "Division mismatch" });
    } else if (student.year !== sessionData.year) {
      return res.status(400).json({ message: "Year mismatch" });
    }

    // ✅ FIXED: Use sessionData consistently
    const log = await new AttendLog({
      studentId: studentId,
      sessionId: sessionData.sessionId,
      subject: sessionData.subject,        // ✅ Fixed: Use sessionData.subject
      division: sessionData.division,
      year: sessionData.year,
      teacherId: sessionData.teacherId,    // ✅ Fixed: Use sessionData.teacherId
      attendanceMethod: 'face',            // ✅ Fixed: Changed to 'face'
      studentLocation: studentLocation
    }).save();
    
    console.log('✅ Face attendance log created:', log);
    
    // Recalculate attendance stats
    await recalculateStudentAttendance(studentId);
    
    // Same update as scanQR
    const now = new Date();
    student.lastScanAt = now;
    await student.save();
    
    res.json({ message: "Attendance marked successfully" });
    
  } catch (err) {
    console.error("Face Attendance Error:", err);
  
    // ✅ Duplicate attendance protection
    if (err.code === 11000) {
      return res.status(400).json({
        message: "Attendance already marked for this session"
      });
    }
  
    res.status(500).json({
      message: "Server error",
      error: err.message
    });
  }
  
};