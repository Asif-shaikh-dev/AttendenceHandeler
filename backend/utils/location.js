const HttpError = require("./httpError");

const MAX_DISTANCE_METERS = 200;
const MAX_ACCURACY_METERS = 200;

const parseLocation = (raw) => {
  const { latitude, longitude, accuracy, mocked } = raw || {};
  if (
    ![latitude, longitude, accuracy].every(Number.isFinite) ||
    Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0
  ) {
    throw new HttpError(400, "Location is required");
  }
  if (mocked === true) throw new HttpError(403, "Turn off fake GPS and try again");
  if (accuracy > MAX_ACCURACY_METERS) {
    throw new HttpError(400, "Location is not accurate enough. Move near a window and try again");
  }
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

module.exports = { parseLocation, distanceMeters, MAX_DISTANCE_METERS };
