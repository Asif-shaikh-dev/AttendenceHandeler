const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const base = {
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many attempts. Please wait and try again" },
};

// Students on college Wi-Fi share one IP, so failed logins are counted per account and IP.
exports.loginLimit = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) =>
    `${String(req.body?.email).trim().toLowerCase().slice(0, 200)}|${ipKeyGenerator(req.ip)}`,
});

exports.registerLimit = rateLimit({ ...base, windowMs: 15 * 60 * 1000, limit: 150 });

// Use after requireAuth.
exports.userLimit = (limit) =>
  rateLimit({ ...base, windowMs: 60 * 1000, limit, keyGenerator: (req) => req.user.id });
