const express = require("express");
const parseJson = require("../middleware/json");
const { requireAuth } = require("../middleware/auth");
const { loginLimit, registerLimit } = require("../middleware/limits");
const teacher = require("../controllers/teacherController");

const router = express.Router();
const auth = requireAuth("teacher");
router.use(parseJson());

router.post("/register", registerLimit, teacher.registerTeacher);
router.post("/login", loginLimit, teacher.loginTeacher);

router.get("/sessions/current", auth, teacher.currentSession);
router.post("/sessions/start", auth, teacher.startSession);
router.post("/sessions/stop", auth, teacher.stopSession);
router.get("/sessions/:sessionId/qr", auth, teacher.sessionQR);

router.get("/history", auth, teacher.history);
router.post("/template-students", auth, teacher.addTemplateStudent);
router.post("/reset-face", auth, teacher.resetFace);

module.exports = router;
