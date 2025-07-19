const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema({
  teacherId: String,
  division: String,
  subject: String,
  date: String,
  qrHash: String,
  year:String
});

module.exports = mongoose.model("AttendSession", sessionSchema);
