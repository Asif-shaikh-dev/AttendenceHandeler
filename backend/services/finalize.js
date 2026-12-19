const AttendSession = require("../models/AttendSession");
const { lectureRoster } = require("./attendance");
const { sendAbsentEmails } = require("./emailService");
const { LOCK_MS } = require("../utils/lock");

const DAY_MS = 24 * 60 * 60 * 1000;

// Closes the lecture for students and emails everyone who was absent.
// Returns null if it was already finalized.
const finalizeLecture = async (sessionId, { automatic = false } = {}) => {
  // Only one request can win this update, so nobody is emailed twice.
  const session = await AttendSession.findOneAndUpdate(
    { _id: sessionId, finalizedAt: null },
    { $set: { finalizedAt: new Date(), isOpen: false } },
    { returnDocument: "after" }
  );
  if (!session) return null;

  const roster = await lectureRoster(session);
  const absent = roster.filter((s) => s.status === "A");
  // Nobody present and nobody finalized it: most likely opened by mistake, so do not email the whole class.
  const skip = automatic && absent.length === roster.length;
  const pending = skip ? [] : absent.filter((s) => s.studentId).map((s) => s.studentId);
  session.absentEmails = { pending, sent: 0, noAccount: skip ? 0 : absent.length - pending.length };
  await session.save();

  sendAbsentEmails(session._id); // continues in the background
  return { session, absentCount: absent.length };
};

// Finalizes lectures the teacher left open when their time to change them ran out.
// Lectures older than a day are skipped, so old data never causes emails.
const finalizeOverdue = async () => {
  try {
    const now = Date.now();
    const overdue = await AttendSession.find({
      finalizedAt: null, openedAt: { $lte: new Date(now - LOCK_MS), $gt: new Date(now - LOCK_MS - DAY_MS) },
    }).select("_id").lean();
    for (const { _id } of overdue) await finalizeLecture(_id, { automatic: true });
  } catch (err) {
    console.error("Automatic finalizing failed:", err.message);
  }
};

module.exports = { finalizeLecture, finalizeOverdue };
