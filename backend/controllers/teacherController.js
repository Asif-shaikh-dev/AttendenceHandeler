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
    // if(session){
    //   console.log("Existing session found:", session);
    // }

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
      console.log("Creating new session:", session);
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
    console.log("Returning session:", session);
    res.json({ qrData: session });
    
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "QR generation failed" });
  }
};

