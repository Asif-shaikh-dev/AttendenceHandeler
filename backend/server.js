const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());
const studentModel = require("./models/AttendStudent");



app.use("/api/students", require("./routes/studentRoutes"));
app.use("/api/teachers", require("./routes/teacherRoutes"));
app.use("/api/sessions", require("./routes/sessions"));

// app.get("/cleardata", async (req, res) => {
//   try {
//     const result = await studentModel.deleteMany({});
//     res.send(`Student data cleared successfully. Deleted: ${result.deletedCount}`);
//   } catch (err) {
//     console.error("Error clearing student data:", err);
//     res.status(500).send("Failed to clear student data");
//   }
// });
app.get("/", (req, res) => {
  res.send("Hello");
});
const AttendSession = require("./models/AttendSession");


const TEST_TEACHER_ID = "T001"; 
const COUNT = 30;
const START_DATE = "2025-03-01";




  async function generateSessions({
  teacherId,
  division,
  subject,
  year,
  startDate,   // "2025-03-01"
  totalSessions
}) {
  const sessions = [];

  for (let i = 0; i < totalSessions; i++) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + i);

    sessions.push({
      teacherId,
      division,
      subject,
      year,
      date: date.toISOString().split("T")[0], // unique date
      qrHash: `test_${teacherId}_${i}`,

      teacherLocation: {
        latitude: 18.5204,
        longitude: 73.8567,
        accuracy: 10,
        timestamp: Date.now()
      }
    });
  }

  await AttendSession.insertMany(sessions, { ordered: false });
  console.log(`${sessions.length} sessions created`);
}

/**
 * ➖ DELETE ALL TEST SESSIONS (ONE GO)
 */
async function deleteTestSessions() {
  const result = await AttendSession.deleteMany({
    teacherId: TEST_TEACHER_ID
  });

  console.log(`➖ ${result.deletedCount} test sessions deleted`);
}

/**
 * 🔁 COMMENT / UNCOMMENT
 */

// generateSessions({
//   teacherId: TEST_TEACHER_ID,
//   division: "A",
//   subject: "DBMS",
//   year: "SY",
//   startDate: START_DATE,
//   totalSessions: COUNT
// });



// app.use("/api/attendance", require("./routes/attendanceRoutes"));

mongoose.connect(process.env.MONGO_URI)
  .then(async () => {
    console.log("✅ MongoDB Connected Successfully");

    await deleteTestSessions();

    app.listen(5000, () => {
      console.log("Server running on port 5000");
    });
  })
  .catch((err) => {
    console.error("❌ MongoDB Connection Failed:", err);
  });