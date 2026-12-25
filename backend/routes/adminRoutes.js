const express = require("express");
const parseJson = require("../middleware/json");
const { requireAuth } = require("../middleware/auth");
const { loginLimit } = require("../middleware/limits");
const admin = require("../controllers/adminController");

const router = express.Router();
const superAdmin = requireAuth("superadmin");
const hod = requireAuth("hod");
router.use(parseJson());

router.post("/login", loginLimit, admin.login);

router.get("/hods", superAdmin, admin.listHods);
router.post("/hods", superAdmin, admin.addHod);
router.post("/hods/:id", superAdmin, admin.renameHod);
router.post("/hods/:id/password", superAdmin, admin.setHodPassword);
router.delete("/hods/:id", superAdmin, admin.removeHod);

router.get("/attendance", superAdmin, admin.attendance);
router.get("/load-test", superAdmin, admin.loadTest);
router.post("/load-test", superAdmin, admin.startLoadTest);
router.post("/departments", superAdmin, admin.addDepartment);
router.delete("/departments/:code", superAdmin, admin.removeDepartment);
router.post("/look", superAdmin, admin.setLook);

router.get("/teachers", hod, admin.listTeachers);
router.post("/teachers", hod, admin.addTeacher);
router.post("/teachers/:id/password", hod, admin.setTeacherPassword);
router.delete("/teachers/:id", hod, admin.removeTeacher);
router.post("/teachers/:id/classes", hod, admin.assignClass);
router.post("/teachers/:id/classes/remove", hod, admin.unassignClass);
router.post("/class-teacher", hod, admin.setClassTeacher);
router.get("/lectures", hod, admin.lectures);

module.exports = router;
