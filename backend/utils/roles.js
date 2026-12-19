// Duties an HOD can give a teacher in their department. Keep in step with frontend/utils/roles.js.
// `searchDepartment` lets the teacher look up any student of that department, not only their own classes.
const HttpError = require("./httpError");

const ROLES = {
  coordinator: { name: "Attendance coordinator", searchDepartment: true },
  mentor: { name: "Student mentor", searchDepartment: true },
  exam: { name: "Exam cell", searchDepartment: true },
  timetable: { name: "Timetable in-charge" },
  lab: { name: "Lab in-charge" },
  discipline: { name: "Discipline committee" },
  events: { name: "Events and cultural" },
  sports: { name: "Sports in-charge" },
};

const parseRoles = (value) => {
  if (!Array.isArray(value) || value.length > Object.keys(ROLES).length) throw new HttpError(400, "Invalid roles");
  if (value.some((r) => typeof r !== "string" || !Object.hasOwn(ROLES, r))) throw new HttpError(400, "This role does not exist");
  return [...new Set(value)];
};

// Departments in which this teacher may look up any student.
const searchDepartments = (teacher) =>
  [...new Set((teacher.roles || []).filter((r) => ROLES[r.role]?.searchDepartment).map((r) => r.department))];

const roleView = (r) => ({ role: r.role, department: r.department, name: ROLES[r.role]?.name || r.role });

module.exports = { ROLES, parseRoles, searchDepartments, roleView };
