const mongoose = require("mongoose");

// The official class list. Students may only register with a roll number found here.
const templateSchema = new mongoose.Schema({
  year: String,
  division: String,
  department: String,
  students: [{
    _id: false,
    name: String,
    rollNo: Number,
    subjects: { type: [String], default: undefined }, // chosen at admission; empty means all subjects
  }],
});

module.exports = mongoose.model("TeacherStudentTemplate", templateSchema);
