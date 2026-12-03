const mongoose = require("mongoose");

const logSchema = new mongoose.Schema({
  studentId: String,
  sessionId: String,
  subject: String, // ADD THIS
  division: String, // ADD THIS
  year: String, // ADD THIS
  teacherId: String, // ADD THIS
  attendanceMethod: { // ADD THIS
    type: String,
    enum: ['qr', 'face'],
    default: 'qr'
  },
  studentLocation: { // ADD THIS
    latitude: Number,
    longitude: Number,
    timestamp: Number
  },
  timestamp: { type: Date, default: Date.now },
});

// // Add compound index for efficient queries
// logSchema.index(
//   { studentId: 1, sessionId: 1 },
//   { unique: true }
// );
// logSchema.index({ sessionId: 1 });
// logSchema.index({ studentId: 1 });

logSchema.index({ studentId: 1, sessionId: 1 }, { unique: true });
logSchema.index({ studentId: 1, subject: 1 });
logSchema.index({ sessionId: 1 });

 

module.exports = mongoose.model("AttendLog", logSchema);