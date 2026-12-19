// Every class the college has. Keep in step with frontend/utils/classes.js.
const HttpError = require("./httpError");
const v = require("./validate");

const LEVELS = [
  { departments: ["BSC_CS", "BCOM", "BA"], years: ["FY", "SY", "TY"], divisions: ["A", "B"] },
  { departments: ["JR_SCIENCE", "JR_COMMERCE", "JR_ARTS"], years: ["11", "12"], divisions: ["A", "B", "C", "D"] },
  { departments: ["SCHOOL"], years: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], divisions: ["A", "B", "C", "D"] },
];

const levelOf = (department) => LEVELS.find((level) => level.departments.includes(department));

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

module.exports = { parseDepartment, parseClassKey, sameText, sameClass };
