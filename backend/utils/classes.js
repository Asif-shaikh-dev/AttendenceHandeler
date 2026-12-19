// Every class the college has. Keep the built-in list in step with frontend/utils/classes.js.
// Departments the super admin adds live in the database and are kept in memory here by services/departments.js.
const HttpError = require("./httpError");
const v = require("./validate");

const LEVELS = {
  senior: { years: ["FY", "SY", "TY"], divisions: ["A", "B"] },
  junior: { years: ["11", "12"], divisions: ["A", "B", "C", "D"] },
  school: { years: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], divisions: ["A", "B", "C", "D"] },
};

const BUILT_IN = {
  BSC_CS: { name: "BSc CS", level: "senior" },
  BCOM: { name: "BCom", level: "senior" },
  BA: { name: "BA", level: "senior" },
  JR_SCIENCE: { name: "Science", level: "junior" },
  JR_COMMERCE: { name: "Commerce", level: "junior" },
  JR_ARTS: { name: "Arts", level: "junior" },
  SCHOOL: { name: "School", level: "school" },
};

let added = {}; // code -> { name, level }, from the database

const setAddedDepartments = (list) => {
  added = Object.fromEntries(list.map((d) => [d.code, { name: d.name, level: d.level }]));
};

const departmentOf = (code) => (Object.hasOwn(BUILT_IN, code) ? BUILT_IN[code] : Object.hasOwn(added, code) ? added[code] : null);
const levelOf = (department) => LEVELS[departmentOf(department)?.level];

const allDepartments = () => [
  ...Object.entries(BUILT_IN).map(([code, d]) => ({ code, ...d, builtIn: true })),
  ...Object.entries(added).map(([code, d]) => ({ code, ...d, builtIn: false })),
].map((d) => ({ ...d, ...LEVELS[d.level] }));

const parseDepartment = (value) => {
  const department = v.text(value, "Department", 30);
  if (!levelOf(department)) throw new HttpError(400, "This department does not exist");
  return department;
};

const parseClassKey = (raw = {}) => {
  const department = parseDepartment(raw.department);
  const year = v.text(raw.year, "Year", 10);
  const division = v.text(raw.division, "Division", 10);
  const level = levelOf(department);
  if (!level.years.includes(year) || !level.divisions.includes(division)) {
    throw new HttpError(400, "This class does not exist");
  }
  return { department, year, division };
};

const sameText = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

const sameClass = (a, b) =>
  ["department", "year", "division"].every((k) => a[k] === b[k]) && sameText(a.subject, b.subject);

module.exports = {
  LEVELS, BUILT_IN, setAddedDepartments, departmentOf, allDepartments,
  parseDepartment, parseClassKey, sameText, sameClass,
};
