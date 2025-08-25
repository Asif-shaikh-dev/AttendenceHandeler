const mongoose = require("mongoose");

// const teacherSchema = new mongoose.Schema({
//   email: String,
//   password: String,
//   name: String,
//   subject: String,
//   teacherId: {
//     type: String,
//     default: function () {
//       return this._id.toString();
//     },
//   },
//   year: String,
//   presentyActive: {
//     type: Boolean,
//     default: false,
//   },
//   presentyActivatedAt: {
//     type: Date,
//     default: null,
//   },
// });
const teacherSchema = new mongoose.Schema({
  email: String,
  password: String,
  name: String,
  subject: String,
  teacherId: {
    type: String,
    default: function () {
      return this._id.toString();
    },
  },
  year: String,
  presentyActive: {
    type: Boolean,
    default: false,
  },
  presentyActivatedAt: {
    type: Date,
    default: null,
  },
});





module.exports = mongoose.model("AttendTeacher", teacherSchema);