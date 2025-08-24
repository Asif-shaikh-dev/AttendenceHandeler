const express = require("express");
const router = express.Router();
const AttendSession = require("../models/AttendSession");
const AttendTeacher = require("../models/AttendTeacher");

// ✅ GET /sessions/active
router.get("/active", async (req, res) => {
   
  try {
    const { year, division, department } = req.query;
    if (!year || !division || !department) {
        console.log('year and division are required', year, division)
      return res.status(400).json({ message: "year and division are required" });
    }

    // Get today’s date in YYYY-MM-DD
    const today = new Date().toISOString().slice(0, 10);

    // Find sessions for today
    // console.log('Fetching active sessions for today', today, 'year', year, 'division', division, 'department', department)
    const sessions = await AttendSession.find({ year:year, division:division, date: today });
    if (!sessions.length) {
        console.log('No sessions found for today', today, 'year', year, 'division', division)
      return res.json([]); // No classes today
    }
    // console.log('sessions found', sessions)
    const results = [];

    for (const session of sessions) {
      const teacher = await AttendTeacher.findOne({ teacherId: session.teacherId });
      
      if (teacher && teacher.presentyActive) {
        results.push({
          sessionId: session._id,
          teacherName: teacher.name,
          subject: session.subject,
          year: session.year,
          division: session.division,
          department: department, // from student side
          date: session.date
        });
      }
    //   console.log('teacher', teacher, 'session', session, 'results', results)
    }
    // console.log('results', results)
    res.json(results);
  } catch (err) {
    console.error("Error fetching active sessions:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
