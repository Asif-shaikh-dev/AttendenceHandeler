const mongoose = require("mongoose");

const teacherSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  password: { type: String, required: true, select: false },
  subject: { type: String, required: true },
  teacherId: { type: String, required: true },
  department: String, // older accounts get this from scripts/migrate.js
  year: { type: String, required: true },
});

teacherSchema.index({ email: 1 }, { unique: true });
teacherSchema.index({ teacherId: 1 }, { unique: true });

module.exports = mongoose.model("AttendTeacher", teacherSchema);
