const HttpError = require("./httpError");

// Accepting only real strings also blocks MongoDB operators such as {"$ne": null}.
exports.text = (value, label, max = 100) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, `${label} is required`);
  }
  return value.trim();
};

exports.email = (value) => {
  const email = exports.text(value, "Email", 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Invalid email");
  return email;
};

// firstname.lastname@mce.com. A number is allowed for two people with the same name.
exports.staffEmail = (value) => {
  const email = exports.email(value);
  if (!/^[a-z]+\.[a-z]+\d*@mce\.com$/.test(email)) {
    throw new HttpError(400, "Use the college email: firstname.lastname@mce.com");
  }
  return email;
};

exports.newPassword = (value) => {
  if (typeof value !== "string" || value.length < 8 || Buffer.byteLength(value) > 72) {
    throw new HttpError(400, "Password must be 8 to 72 characters");
  }
  return value;
};

// "5", "05" and " 5" are the same roll number.
exports.rollNo = (value) => {
  const valid = typeof value === "number" || (typeof value === "string" && /^\s*\d+\s*$/.test(value));
  const roll = valid ? Number(value) : NaN;
  if (!Number.isSafeInteger(roll) || roll <= 0) throw new HttpError(400, "Invalid roll number");
  return roll;
};

exports.objectId = (value, label) => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return value;
};

exports.image = (value) => {
  if (typeof value !== "string" || value.length < 100) throw new HttpError(400, "Photo is required");
  return value;
};

exports.day = (value, label) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return value;
};
