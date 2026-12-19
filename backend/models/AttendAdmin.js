const mongoose = require("mongoose");

// The super admin creates HODs. An HOD manages the teachers of one department.
const adminSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ["superadmin", "hod"], required: true },
  department: String, // HOD only
});

adminSchema.index({ email: 1, role: 1 }, { unique: true });

module.exports = mongoose.model("AttendAdmin", adminSchema);
