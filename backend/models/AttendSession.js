const mongoose = require("mongoose");

// One document per lecture. It is created only when the teacher opens attendance.
const sessionSchema = new mongoose.Schema({
  teacherId: String,
  department: String,
  division: String,
  subject: String,
  year: String,
  date: String, // YYYY-MM-DD in the college time zone
  academicYear: String, // e.g. "2026-27"
  openedAt: { type: Date, default: null },
  closesAt: { type: Date, default: null },
  isOpen: { type: Boolean, default: false },
  qrSecret: { type: String, select: false },
  teacherLocation: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracy: Number,
    timestamp: Number,
  },
});

// A teacher can have only one open lecture per division.
sessionSchema.index(
  { teacherId: 1, division: 1 },
  { unique: true, partialFilterExpression: { isOpen: true }, name: "one_open_session" }
);
sessionSchema.index({ department: 1, year: 1, division: 1, academicYear: 1 });
sessionSchema.index({ teacherId: 1, date: -1 });

module.exports = mongoose.model("AttendSession", sessionSchema);
