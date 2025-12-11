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


router.post("/login", loginTeacher);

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
      }) || [];
      
      if (!students.length) {
        console.warn(`⚠️ No students found for division=${session.division}, year=${teacher.year}`);
      }
      
      const list = (students || []).map((s) => ({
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
    console.error('📛 History route error:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
  
});





router.post('/toggle-presenty', async (req, res) => {
  const { teacherId, active } = req.body;

  try {
    const teacher = await AttendTeacher.findOne({ teacherId });
    if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

    // Check if presenty should be auto-deactivated (10 minutes = 600000ms)
    if (teacher.presentyActive && teacher.presentyActivatedAt) {
      const timeDiff = Date.now() - teacher.presentyActivatedAt.getTime();
      if (timeDiff > 600000) { // 10 minutes
        teacher.presentyActive = false;
        teacher.presentyActivatedAt = null;
        await teacher.save();
      }
    }

    // Update presenty status
    teacher.presentyActive = active;
    teacher.presentyActivatedAt = active ? new Date() : null;
    await teacher.save();

    res.json({ 
      success: true, 
      message: `Presenty ${active ? 'activated' : 'deactivated'}`,
      presentyActive: teacher.presentyActive 
    });
  } catch (err) {
    console.error('Toggle presenty error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});


router.get('/presenty-status/:teacherId', async (req, res) => {
  const { teacherId } = req.params;

  try {
    const teacher = await AttendTeacher.findOne({ teacherId });
    if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

    // Check if presenty should be auto-deactivated
    if (teacher.presentyActive && teacher.presentyActivatedAt) {
      const timeDiff = Date.now() - teacher.presentyActivatedAt.getTime();
      if (timeDiff > 600000) { // 10 minutes
        teacher.presentyActive = false;
        teacher.presentyActivatedAt = null;
        await teacher.save();
      }
    }

    res.json({ 
      presentyActive: teacher.presentyActive,
      activatedAt: teacher.presentyActivatedAt 
    });
  } catch (err) {
    console.error('Get presenty status error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});


router.get('/:teacherId', async (req, res) => {
  const teacher = await AttendTeacher.findOne({ teacherId: req.params.teacherId });
  if (!teacher) return res.status(404).json({ error: 'Teacher not found' });
  res.json(teacher);
});


router.get('/validate-session/:sessionId', async (req, res) => {
  try {
    const { studentLat, studentLng } = req.query;
    const { sessionId } = req.params;

    console.log(`🔍 Validating session ${sessionId} with student location: ${studentLat}, ${studentLng}`);


    const session = await AttendSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ 
        error: 'Session not found',
        code: 'SESSION_NOT_FOUND'
      });
    }

    const teacher = await AttendTeacher.findOne({ teacherId: session.teacherId });
    if (!teacher) {
      return res.status(404).json({ 
        error: 'Teacher not found',
        code: 'TEACHER_NOT_FOUND'
      });
    }

    // Auto-deactivate expired presenty sessions
    if (teacher.presentyActive && teacher.presentyActivatedAt) {
      const timeDiff = Date.now() - teacher.presentyActivatedAt.getTime();
      if (timeDiff > 600000) { // 10 minutes
        teacher.presentyActive = false;
        teacher.presentyActivatedAt = null;
        await teacher.save();
      }
    }

    // Check if presenty is still active
    if (!teacher.presentyActive) {
      console.log(`❌ Presenty not active for teacher ${teacher.teacherId}`);
      return res.status(410).json({ 
        error: 'Session expired - teacher presenty not active',
        code: 'SESSION_EXPIRED',
        message: 'Teacher presenty is not active'
      });
    }

    const calculateDistance = (lat1, lon1, lat2, lon2) => {
      const R = 6371e3; // Earth's radius in meters
      const φ1 = lat1 * Math.PI / 180;
      const φ2 = lat2 * Math.PI / 180;
      const Δφ = (lat2 - lat1) * Math.PI / 180;
      const Δλ = (lon2 - lon1) * Math.PI / 180;

      const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

      return R * c; // Distance in meters
    };

    let serverSideDistance = null;
    let withinServerRange = false;
    const MAX_DISTANCE_METERS = 200;

  
    if (studentLat && studentLng && session.teacherLocation) {
      serverSideDistance = calculateDistance(
        parseFloat(studentLat),
        parseFloat(studentLng),
        session.teacherLocation.latitude,
        session.teacherLocation.longitude
      );
      
      withinServerRange = serverSideDistance <= MAX_DISTANCE_METERS;
      
      console.log(`📏 Server-side distance verification: ${Math.round(serverSideDistance)}m, Within range: ${withinServerRange}`);
      
      // Log security event for monitoring
      if (!withinServerRange) {
        console.log(`LOCATION: Student at ${studentLat},${studentLng} is ${Math.round(serverSideDistance)}m from teacher at ${session.teacherLocation.latitude},${session.teacherLocation.longitude}`);
      }
    } else if (studentLat && studentLng && !session.teacherLocation) {
      console.log(`⚠️ WARNING: Student provided location but session has no teacher location stored`);
    }

    // Enhanced response with security metadata
    const response = {
      presentyActive: teacher.presentyActive === true,
      teacherLocation: session.teacherLocation,
      serverSideDistance: serverSideDistance ? Math.round(serverSideDistance) : null,
      withinServerRange,
      maxAllowedDistance: MAX_DISTANCE_METERS,
      // Additional security info
      sessionId: session._id,
      teacherId: session.teacherId,
      validationTimestamp: Date.now(),
      security: {
        locationVerificationEnabled: !!session.teacherLocation,
        distanceCheckPassed: withinServerRange,
        serverValidated: true
      }
    };

    console.log(`✅ Session validation successful for ${sessionId}`);
    res.json(response);

  } catch (err) {
    console.error('❌ Session validation error:', err);
    res.status(500).json({ 
      error: 'Server error during validation',
      code: 'VALIDATION_ERROR',
      message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
    });
  }
});

router.get('/validate-session-again/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;

    if (!sessionId) {
      return res.status(400).json({ 
        error: 'Missing sessionId parameter',
        code: 'MISSING_SESSION_ID'
      });
    }

    const session = await AttendSession.findById(sessionId);
    if (!session) {
      console.log(`❌ Session ${sessionId} not found in validate-session-again`);
      return res.status(404).json({ 
        error: 'Session not found',
        code: 'SESSION_NOT_FOUND'
      });
    }

    const teacher = await AttendTeacher.findOne({ teacherId: session.teacherId });
    if (!teacher) {
      return res.status(404).json({ 
        error: 'Teacher not found',
        code: 'TEACHER_NOT_FOUND'
      });
    }

    // Auto-deactivate expired presenty sessions
    if (teacher.presentyActive && teacher.presentyActivatedAt) {
      const timeDiff = Date.now() - teacher.presentyActivatedAt.getTime();
      if (timeDiff > 600000) { // 10 minutes
        teacher.presentyActive = false;
        teacher.presentyActivatedAt = null;
        await teacher.save();
      }
    }

    res.status(200).json({ 
      presentyActive: teacher.presentyActive === true,
      sessionId: session._id,
      validationTimestamp: Date.now(),
      remainingTime: teacher.presentyActivatedAt ? 
        Math.max(0, 600000 - (Date.now() - teacher.presentyActivatedAt.getTime())) : 0
    });

  } catch (err) {
    console.error('❌ Session re-validation error:', err);
    res.status(500).json({ 
      error: 'Server error during validation',
      code: 'VALIDATION_ERROR'
    });
  }
});

// ✅ NEW SECURITY ROUTE: Log security violations
router.post('/log-security-violation', async (req, res) => {
  try {
    const { 
      studentId, 
      sessionId, 
      violationType, 
      details, 
      studentLocation,
      deviceId 
    } = req.body;

    console.log(`🚨 SECURITY VIOLATION LOGGED:`);
    console.log(`Student: ${studentId}`);
    console.log(`Session: ${sessionId}`);
    console.log(`Violation: ${violationType}`);
    console.log(`Details:`, details);
    console.log(`Location:`, studentLocation);
    console.log(`Device: ${deviceId}`);
    console.log(`Timestamp: ${new Date().toISOString()}`);

    // In a production environment, you might want to:
    // 1. Store these violations in a security log collection
    // 2. Send alerts to administrators
    // 3. Implement rate limiting or temporary bans
    
    res.json({ 
      success: true, 
      message: 'Security violation logged',
      timestamp: Date.now()
    });

  } catch (err) {
    console.error('Error logging security violation:', err);
    res.status(500).json({ 
      error: 'Failed to log security violation' 
    });
  }
});
router.get('/session/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;

    if (!sessionId) {
      return res.status(400).json({
        success: false,
        message: 'Session ID is required'
      });
    }

    // Fetch session data from database
    const session = await AttendSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found'
      });
    }

    // Verify session is still active by checking teacher's presenty status
    const teacher = await AttendTeacher.findOne({ teacherId: session.teacherId });
    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found for this session'
      });
    }

    // Check if presenty should be auto-deactivated (10 minutes = 600000ms)
    if (teacher.presentyActive && teacher.presentyActivatedAt) {
      const timeDiff = Date.now() - teacher.presentyActivatedAt.getTime();
      if (timeDiff > 600000) { // 10 minutes
        teacher.presentyActive = false;
        teacher.presentyActivatedAt = null;
        await teacher.save();
      }
    }

    // If presenty is not active, session is considered expired
    if (!teacher.presentyActive) {
      return res.status(410).json({
        success: false,
        message: 'Session has expired - teacher presenty is not active'
      });
    }

    // Return session data with teacher location for location-based verification
    res.json({
      success: true,
      sessionId: session._id,
      teacherId: session.teacherId,
      division: session.division,
      subject: session.subject,
      year: session.year,
      date: session.date,
      teacherLocation: session.teacherLocation, // This is crucial for location verification
      teacherName: teacher.name,
      locationVerificationEnabled: true,
      maxDistance: 100, // meters
      sessionActive: teacher.presentyActive,
      activatedAt: teacher.presentyActivatedAt,
      // Security metadata
      securitySettings: {
        maxDistance: 100,
        locationRequired: true,
        deviceVerificationEnabled: true,
        serverSideValidation: true
      }
    });

  } catch (error) {
    console.error('Session fetch error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch session details',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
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
