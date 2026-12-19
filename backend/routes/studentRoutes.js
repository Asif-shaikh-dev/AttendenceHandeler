const express = require("express");
const parseJson = require("../middleware/json");
const { requireAuth } = require("../middleware/auth");
const { loginLimit, registerLimit, userLimit } = require("../middleware/limits");
const student = require("../controllers/studentController");

const router = express.Router();
const auth = requireAuth("student");
const json = parseJson();
// Photos are larger than the normal limit, so they are parsed only after login is checked.
const photo = [auth, userLimit(20), parseJson("5mb")];

router.post("/register", registerLimit, json, student.registerStudent);
router.post("/login", json, loginLimit, student.loginStudent);

router.get("/me", auth, student.getMe);
router.get("/me/attendance-stats", auth, student.getStats);
router.get("/me/calendar", auth, student.getCalendar);
router.get("/me/report", auth, student.getReport);

router.get("/me/face", auth, student.faceStatus);
router.post("/me/face/validate", photo, student.validateFace);
router.post("/me/face", photo, student.registerFace);

router.post("/scan", auth, userLimit(20), json, student.scanQR);
router.post("/face-attendance", photo, student.markFaceAttendance);

module.exports = router;
