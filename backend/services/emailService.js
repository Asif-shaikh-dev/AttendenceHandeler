// Emails students who were absent, after the teacher finalizes the lecture.
const nodemailer = require("nodemailer");
const AttendLog = require("../models/AttendLog");
const AttendSession = require("../models/AttendSession");
const AttendStudent = require("../models/AttendStudent");
const AttendTeacher = require("../models/AttendTeacher");

let transporter;
const getTransporter = () => {
  transporter ||= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    pool: true,
    maxConnections: 3,
  });
  return transporter;
};

const isConfigured = () => ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SENDER_EMAIL"].every((n) => process.env[n]);

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const when = (date) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: process.env.COLLEGE_TIME_ZONE || "Asia/Kolkata",
    weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit",
  }).format(date);

const absentEmail = ({ student, session, teacherName }) => {
  const row = (label, value) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#5B6478">${label}</td><td style="padding:6px 0;font-weight:600">${escapeHtml(value)}</td></tr>`;
  return {
    subject: `Absent: ${session.subject}, ${session.date}`,
    text: `Hello ${student.name},\n\nYou were marked absent for ${session.subject} on ${when(session.openedAt)} (teacher: ${teacherName}).\n\nIf you were in class, speak to your teacher.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#14213D">
      <h2 style="margin:0 0 16px">You were marked absent</h2>
      <p>Hello ${escapeHtml(student.name)},</p>
      <table style="border-collapse:collapse;margin:16px 0">
        ${row("Subject", session.subject)}${row("Lecture", when(session.openedAt))}${row("Teacher", teacherName)}
        ${row("Roll number", student.rollNo)}
      </table>
      <p>If you were in class, speak to your teacher.</p>
      <p style="color:#5B6478;font-size:13px">This email was sent automatically by Attendify.</p></div>`,
  };
};

const running = new Set(); // lectures being emailed now

// Sends to everyone still pending. Safe to call again after a failure.
const sendAbsentEmails = async (sessionId) => {
  const id = String(sessionId);
  if (!isConfigured() || running.has(id)) return;
  running.add(id);
  try {
    const waiting = (await AttendSession.findById(id).lean()).absentEmails?.pending || [];
    // The teacher may have corrected a mark since then.
    const corrected = await AttendLog.distinct("studentId", { sessionId: id, studentId: { $in: waiting } });
    const session = await AttendSession.findByIdAndUpdate(
      id, { $pull: { "absentEmails.pending": { $in: corrected } } }, { returnDocument: "after" }).lean();
    const [students, teacher] = await Promise.all([
      AttendStudent.find({ _id: { $in: session.absentEmails?.pending || [] } }).select("name email rollNo").lean(),
      AttendTeacher.findOne({ teacherId: session.teacherId }).select("name").lean(),
    ]);
    for (const student of students) {
      try {
        await getTransporter().sendMail({
          from: process.env.SENDER_EMAIL,
          to: student.email,
          ...absentEmail({ student, session, teacherName: teacher?.name || "" }),
        });
        await AttendSession.updateOne({ _id: id }, {
          $pull: { "absentEmails.pending": String(student._id) },
          $inc: { "absentEmails.sent": 1 },
        });
      } catch (err) {
        console.error(`Absent email failed for student ${student._id}:`, err.code || err.message);
      }
    }
  } catch (err) {
    console.error("Absent emails stopped:", err.message);
  } finally {
    running.delete(id);
  }
};

module.exports = {
  sendAbsentEmails,
  isConfigured,
  isSending: (sessionId) => running.has(String(sessionId)),
  useTransporter: (fake) => { transporter = fake; }, // for tests
};
