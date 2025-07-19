const mongoose = require("mongoose");

const teacherSchema = new mongoose.Schema({
  email: String,
  password: String,
  name: String,
  subject: String,
  teacherId: String,
  year:String,
  presentyActive: {
    type: Boolean,
    default: false,
  },
});

module.exports = mongoose.model("AttendTeacher", teacherSchema);
