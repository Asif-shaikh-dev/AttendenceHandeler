const mongoose = require("mongoose");

const teacherSchema = new mongoose.Schema({
  email: String,
  password: String,
  name: String,
  subject: String,
  teacherId: String,
});

module.exports = mongoose.model("AttendTeacher", teacherSchema);
