const mongoose = require("mongoose");

const teacherSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  password: { type: String, required: true, select: false },
  teacherId: { type: String, required: true },
  department: String, // the HOD of this department manages the account
  // Only from the registration form. What the teacher teaches is in `classes`, set by the HOD.
  subject: String,
  year: String,
  classes: [{ _id: false, subject: String, department: String, year: String, division: String }],
  // Duties given by an HOD, for that HOD's department. The list is in utils/roles.js.
  roles: [{ _id: false, role: String, department: String }],
});

teacherSchema.index({ email: 1 }, { unique: true });
teacherSchema.index({ teacherId: 1 }, { unique: true });

module.exports = mongoose.model("AttendTeacher", teacherSchema);
