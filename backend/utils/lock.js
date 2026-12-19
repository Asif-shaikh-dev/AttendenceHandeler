// A teacher may correct a lecture for a few hours after it started. Then it is fixed for good.
const LOCK_MS = Number(process.env.ATTENDANCE_LOCK_HOURS || 5) * 60 * 60 * 1000;

const lockTime = (session) => new Date(session.openedAt.getTime() + LOCK_MS);
const isLocked = (session) => lockTime(session) <= new Date();

module.exports = { LOCK_MS, lockTime, isLocked };
