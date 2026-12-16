const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  password: { type: String, required: true, select: false },
  department: { type: String, required: true },
  year: { type: String, required: true },
  division: { type: String, required: true },
  rollNo: { type: String, required: true },
  admissionYear: String,
  lastScanAt: Date,
});

studentSchema.index({ email: 1 }, { unique: true });
studentSchema.index({ department: 1, year: 1, division: 1, rollNo: 1 }, { unique: true });

module.exports = mongoose.model("AttendStudent", studentSchema);
