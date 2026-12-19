const express = require("express");
const parseJson = require("../middleware/json");
const { requireAuth } = require("../middleware/auth");
const { loginLimit, registerLimit } = require("../middleware/limits");
const teacher = require("../controllers/teacherController");
const classTeacher = require("../controllers/classTeacherController");
const tools = require("../controllers/teacherToolsController");

const router = express.Router();
const auth = requireAuth("teacher");
router.use(parseJson());

router.post("/register", registerLimit, teacher.registerTeacher);
router.post("/login", loginLimit, teacher.loginTeacher);

router.get("/classes", auth, teacher.getClasses);
router.get("/classes/overview", auth, teacher.classOverview);

router.get("/sessions/today", auth, teacher.todaySessions);
router.post("/sessions/start", auth, teacher.startSession);
router.get("/sessions/:sessionId/qr", auth, teacher.sessionQR);
router.get("/sessions/:sessionId/roster", auth, teacher.sessionRoster);
router.post("/sessions/:sessionId/stop", auth, teacher.stopSession);
router.post("/sessions/:sessionId/manual", auth, teacher.markManual);
router.post("/sessions/:sessionId/finalize", auth, teacher.finalizeSession);
router.post("/sessions/:sessionId/resend-emails", auth, teacher.resendEmails);

router.get("/history", auth, teacher.history);

router.get("/dashboard", auth, tools.dashboard);
router.get("/search", auth, tools.searchStudents);
router.get("/student", auth, tools.studentDetail);

router.get("/students", auth, classTeacher.listStudents);
router.post("/students", auth, classTeacher.addStudent);
router.post("/students/update", auth, classTeacher.updateStudent);
router.post("/students/remove", auth, classTeacher.removeStudent);
router.post("/students/remove-account", auth, classTeacher.removeAccount);
router.post("/students/reset-face", auth, classTeacher.resetFace);

module.exports = router;
