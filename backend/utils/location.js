const HttpError = require("./httpError");

// Phones are often wrong by some way indoors, so a poor reading is not refused. How far off each
// phone says it may be is added to the allowed distance, up to a limit. The student's limit is
// low, because a student could claim a poor reading on purpose.
const BASE_DISTANCE_METERS = 300;
const MAX_TEACHER_ERROR_METERS = 2000; // Android's "approximate" location is this far off
const MAX_STUDENT_ERROR_METERS = 300;

const parseLocation = (raw) => {
  const { latitude, longitude, accuracy, mocked } = raw || {};
  if (
    ![latitude, longitude, accuracy].every(Number.isFinite) ||
    Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0
  ) {
    throw new HttpError(400, "Location is required");
  }
  if (mocked === true) throw new HttpError(403, "Turn off fake GPS and try again");
  return { latitude, longitude, accuracy };
};

const distanceMeters = (a, b) => {
  const rad = (deg) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) *
      Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371e3 * Math.asin(Math.min(1, Math.sqrt(h)));
};

const allowedDistance = (teacher, student) => Math.round(
  BASE_DISTANCE_METERS
  + Math.min(teacher.accuracy || 0, MAX_TEACHER_ERROR_METERS)
  + Math.min(student.accuracy || 0, MAX_STUDENT_ERROR_METERS));

module.exports = { parseLocation, distanceMeters, allowedDistance };
