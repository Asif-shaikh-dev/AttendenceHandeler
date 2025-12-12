const AttendTeacher = require("../models/AttendTeacher");
const AttendSession = require("../models/AttendSession");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const AttendLog = require("../models/AttendLog");
const AttendStudent = require("../models/AttendStudent");
//Both for mongodb use in future
exports.loginTeacher = async (req, res) => {
  const { email, password } = req.body;

  try {
    const teacher = await AttendTeacher.findOne({ email });
    if (!teacher) return res.status(404).json({ message: "Teacher not found" });

    const match = await bcrypt.compare(password, teacher.password);
    if (!match) return res.status(401).json({ message: "Wrong password" });

    const token = jwt.sign({ id: teacher._id }, process.env.JWT_SECRET);
    res.json({ token, teacher });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

// exports.generateQR = async (req, res) => {
//   const { teacherId, subject, division,year,teacherLocation } = req.body;
//   // console.log(teacherLocation)
//   const date = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

//   try {
//     let session = await AttendSession.findOne({ teacherId, division, subject, date ,year });

//     if (!session) {
//       const qrHash = `${teacherId}_${subject}_${division}_${date}_${year}`;
//       session = new AttendSession({ teacherId, division, subject, date, qrHash,year,teacherLocation });
//       console.log("Creating new session:", session);
//       await session.save();
//     }

//     res.json({ qrData: session });
//   } catch (err) {
//     res.status(500).json({ message: "QR generation failed" });
//   }
// };

exports.generateQR = async (req, res) => {
  const { teacherId, subject, division, year, teacherLocation } = req.body;
  const date = new Date().toISOString().slice(0, 10);

  try {
    let session = await AttendSession.findOne({
      teacherId,
      division,
      subject,
      date,
      year
    });

    if (!session) {
      const qrHash = `${teacherId}_${subject}_${division}_${date}_${year}`;
      session = new AttendSession({
        teacherId,
        division,
        subject,
        date,
        qrHash,
        year,
        teacherLocation
      });

      try {
        await session.save();
      } catch (err) {
        // Duplicate error caught (race condition)
        if (err.code === 11000) {
          session = await AttendSession.findOne({
            teacherId,
            division,
            subject,
            date,
            year
          });
        } else {
          throw err;
        }
      }
    }

    res.json({ qrData: session });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "QR generation failed" });
  }
};

// exports.getAttendanceHistory = async (req, res) => {
//   const { teacherId, subject, division } = req.query;

//   try {
//     const startDate = new Date();
//     startDate.setDate(startDate.getDate() - 30);

//     const sessions = await AttendSession.find({
//       teacherId,
//       subject,
//       division,
//       date: { $gte: startDate.toISOString().slice(0, 10) }
//     });

//     const history = [];

//     for (const session of sessions) {
//       const logs = await AttendLog.find({ sessionId: session._id }).populate('studentId', 'name rollNo');

//       history.push({
//         date: session.date,
//         subject: session.subject,
//         division: session.division,
//         presentStudents: logs.map(log => ({
//           name: log.studentId.name,
//           rollNo: log.studentId.rollNo
//         }))
//       });
//     }

//     res.json(history);
//   } catch (err) {
//     res.status(500).json({ message: "Failed to fetch history" });
//   }
// };

// Predefined teachers (passwords can be plain or pre-hashed if using bcrypt)
// const teachers = [
//   {
//     id: "1",
//     name: "Prof. A Sharma",
//     email: "asharma@example.com",
//     password: "123456", // plain text
//     subject: "Maths",
//   },
//   {
//     id: "2",
//     name: "Prof. B Khan",
//     email: "bkhan@example.com",
//     password: "abcdef", // plain text
//     subject: "Physics",
//   },
// ];

// exports.loginTeacher = async (req, res) => {
//   const { email, password } = req.body;

//   const teacher = teachers.find(t => t.email === email);
//   if (!teacher) return res.status(404).json({ message: "Teacher not found" });

//   if (teacher.password !== password) {
//     return res.status(401).json({ message: "Wrong password" });
//   }

//   const token = jwt.sign({ id: teacher.id }, process.env.JWT_SECRET || "test_secret");
//   res.json({ token, teacher });
// };

// exports.generateQR = async (req, res) => {
//   const { teacherId, subject, division } = req.body;
//   const date = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

//   // Generate QR-like hash data
//   const qrHash = `${teacherId}_${subject}_${division}_${date}`;

//   // Return QR data (you can customize format)
//   res.json({
//     qrData: {
//       teacherId,
//       subject,
//       division,
//       date,
//       qrHash,
//     }
//   });
// };
