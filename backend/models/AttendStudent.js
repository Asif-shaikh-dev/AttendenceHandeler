const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema({
  name: String,
  email: String,
  password: String,
  department: String,
  class: String,
  rollNo: String,
  division: String,
  lastScanAt: Date,
});

module.exports = mongoose.model("AttendStudent", studentSchema);
