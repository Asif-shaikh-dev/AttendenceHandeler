const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema({
  name: String,
  email: String,
  password: String,
  department: String,
  year: String,
  rollNo: String,
  division: String,
  admissionYear: String, // Add this if not present
  lastScanAt: Date,
  deviceId: {
    type: String,
    required: true,
  },
  deviceInfo: {
    deviceName: String,
    platform: String,
    osVersion: String,
    appVersion: String,
    registeredAt: { type: Date, default: Date.now }
  },
  isDeviceVerified: {
    type: Boolean,
    default: true
  },
  // NEW ATTENDANCE TRACKING FIELDS
  attendanceStats: {
    totalClasses: { type: Number, default: 0 },
    attendedClasses: { type: Number, default: 0 },
    attendancePercentage: { type: Number, default: 0 }
  },
  // Subject-wise attendance tracking
  subjectAttendance: [{
    subject: String,
    totalClasses: { type: Number, default: 0 },
    attendedClasses: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    isDefaulter: { type: Boolean, default: false }
  }]
});

module.exports = mongoose.model("AttendStudent", studentSchema);