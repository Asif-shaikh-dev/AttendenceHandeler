const mongoose = require("mongoose");

const logSchema = new mongoose.Schema({
  studentId: { type: String, required: true }, // or "roll:12" for a student without an account
  sessionId: { type: String, required: true },
  subject: String,
  division: String,
  year: String,
  teacherId: String,
  attendanceMethod: { type: String, enum: ["qr", "face", "manual"], required: true },
  studentLocation: { latitude: Number, longitude: Number, accuracy: Number },
  distanceMeters: Number,
  timestamp: { type: Date, default: Date.now },
});

logSchema.index({ studentId: 1, sessionId: 1 }, { unique: true });
logSchema.index({ sessionId: 1 });

module.exports = mongoose.model("AttendLog", logSchema);
