const mongoose = require("mongoose");

const logSchema = new mongoose.Schema({
  studentId: String,
  sessionId: String,
  timestamp: { type: Date, default: Date.now },
});

module.exports = mongoose.model("AttendLog", logSchema);
