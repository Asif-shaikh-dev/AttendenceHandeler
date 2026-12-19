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
  isOpen: { type: Boolean, default: false }, // students can mark from their phones
  finalizedAt: { type: Date, default: null }, // students can no longer mark; see utils/lock.js for the teacher
  absentEmails: {
    pending: { type: [String], default: undefined }, // student ids still to be emailed
    sent: { type: Number, default: 0 },
    noAccount: { type: Number, default: 0 },
  },
  qrSecret: { type: String, select: false },
  teacherLocation: {
    latitude: Number,
    longitude: Number,
    accuracy: Number,
    timestamp: Number,
  },
});

// A teacher can have only one open lecture per class and subject.
sessionSchema.index(
  { teacherId: 1, department: 1, year: 1, division: 1, subject: 1 },
  { unique: true, partialFilterExpression: { isOpen: true }, name: "one_open_lecture" }
);
sessionSchema.index({ department: 1, year: 1, division: 1, academicYear: 1 });
sessionSchema.index({ teacherId: 1, date: -1 });

module.exports = mongoose.model("AttendSession", sessionSchema);
