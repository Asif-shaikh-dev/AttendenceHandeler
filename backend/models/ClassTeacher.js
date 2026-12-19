const mongoose = require("mongoose");

// The one teacher who manages the students of a class. Chosen by the HOD.
const classTeacherSchema = new mongoose.Schema({
  department: { type: String, required: true },
  year: { type: String, required: true },
  division: { type: String, required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: "AttendTeacher", required: true },
});

classTeacherSchema.index({ department: 1, year: 1, division: 1 }, { unique: true });
classTeacherSchema.index({ teacher: 1 });

module.exports = mongoose.model("ClassTeacher", classTeacherSchema);
