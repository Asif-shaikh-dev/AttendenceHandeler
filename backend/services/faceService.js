// Only this server talks to the Python face service; the phone never does.
const HttpError = require("../utils/httpError");

const call = async (method, path, body) => {
  let response, data;
  try {
    response = await fetch(`${process.env.FACE_URL || "http://127.0.0.1:5001"}/api/face${path}`, {
      method,
      headers: { "content-type": "application/json", "x-internal-key": process.env.INTERNAL_KEY },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    data = await response.json();
  } catch (err) {
    console.error("Face service unreachable:", err.message);
    throw new HttpError(503, "Face service is unavailable. Please try again");
  }
  if (response.status === 429) throw new HttpError(429, "Too many attempts. Please wait");
  if (response.status >= 500 || response.status === 403) {
    console.error("Face service error:", method, path.split("/")[1], response.status);
    throw new HttpError(503, "Face service is unavailable. Please try again");
  }
  return { ok: response.ok && data.success === true, status: response.status, data };
};

exports.verify = (studentId, imageData) => call("POST", "/verify-attendance", { studentId, imageData });
exports.validate = (studentId, imageData) => call("POST", "/validate", { studentId, imageData });
exports.checkDuplicate = (studentId, imageData) => call("POST", "/check-duplicate", { studentId, imageData });
exports.register = (studentId, imageData) => call("POST", "/register", { studentId, imageData });
exports.isRegistered = async (studentId) =>
  (await call("GET", `/check-registration/${studentId}`)).data.has_registration === true;
exports.remove = (studentId) => call("DELETE", `/registration/${studentId}`);
