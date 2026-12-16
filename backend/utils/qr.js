const crypto = require("crypto");

const STEP_MS = 15_000;

const codeAt = (session, step) =>
  crypto.createHmac("sha256", session.qrSecret)
    .update(`${session._id}:${step}`).digest("base64url").slice(0, 16);

const stepNow = () => Math.floor(Date.now() / STEP_MS);

exports.newSecret = () => crypto.randomBytes(32).toString("hex");
exports.currentCode = (session) => codeAt(session, stepNow());

// The previous code stays valid so a slow scan or network still works.
exports.isValidCode = (session, code) => {
  if (typeof code !== "string" || !session.qrSecret) return false;
  const given = Buffer.from(code);
  return [stepNow(), stepNow() - 1].some((step) => {
    const expected = Buffer.from(codeAt(session, step));
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  });
};
