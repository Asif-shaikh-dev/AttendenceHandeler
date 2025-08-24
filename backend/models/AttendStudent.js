const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema({
  name: String,
  email: String,
  password: String,
  department: String,
  year: String,
  rollNo: String,
  division: String,
  lastScanAt: Date,
  // 🔐 NEW SECURITY FIELDS
  deviceId: {
    type: String,
    required: true,
    unique: true
  },
  deviceInfo: {
    deviceName: String,
    platform: String, // e.g., Android, iOS
    osVersion: String,
    appVersion: String,
    registeredAt: { type: Date, default: Date.now }
  },
  isDeviceVerified: {
    type: Boolean,
    default: true
  }
});

module.exports = mongoose.model("AttendStudent", studentSchema);