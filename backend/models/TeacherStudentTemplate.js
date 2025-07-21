const mongoose = require("mongoose");

const templateSchema = new mongoose.Schema({
  year: String,
  division: String,
  department: String, // optional, if you track it
  students: [
    {
      name: String,
      rollNo: Number
    }
  ]
});

module.exports = mongoose.model("TeacherStudentTemplate", templateSchema);
