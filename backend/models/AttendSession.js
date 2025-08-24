const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema({
  teacherId: String,
  division: String,
  subject: String,
  date: String,
  qrHash: String,
  year:String,
  teacherLocation: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracy: { type: Number },
    timestamp: { type: Number }
  }
});

module.exports = mongoose.model("AttendSession", sessionSchema);
