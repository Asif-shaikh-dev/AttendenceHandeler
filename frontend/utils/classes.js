// Every class the college has. Keep in step with backend/utils/classes.js.
export const DEPARTMENTS = {
  BSC_CS: { name: 'BSc CS', level: 'senior' },
  BCOM: { name: 'BCom', level: 'senior' },
  BA: { name: 'BA', level: 'senior' },
  JR_SCIENCE: { name: 'Science', level: 'junior' },
  JR_COMMERCE: { name: 'Commerce', level: 'junior' },
  JR_ARTS: { name: 'Arts', level: 'junior' },
  SCHOOL: { name: 'School', level: 'school' },
};

export const LEVELS = {
  senior: { name: 'Senior college', years: ['FY', 'SY', 'TY'], divisions: ['A', 'B'], yearWord: 'Year' },
  junior: { name: 'Junior college', years: ['11', '12'], divisions: ['A', 'B', 'C', 'D'], yearWord: 'Standard' },
  school: {
    name: 'School', years: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
    divisions: ['A', 'B', 'C', 'D'], yearWord: 'Standard',
  },
};

export const departmentsOf = (level) => Object.keys(DEPARTMENTS).filter((d) => DEPARTMENTS[d].level === level);
export const levelOf = (department) => LEVELS[DEPARTMENTS[department]?.level || 'senior'];

const ordinal = (n) => n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n] || 'th');

// "TY BSc CS", "11th Science", "Standard 7"
export const yearLabel = ({ department, year }) => {
  const { name = department, level } = DEPARTMENTS[department] || {};
  if (level === 'school') return `Standard ${year}`;
  return `${level === 'junior' ? ordinal(Number(year)) : year} ${name}`;
};

const text = (value) => String(value).trim().toLowerCase();
export const sameClass = (a, b) =>
  a.department === b.department && a.year === b.year && a.division === b.division && text(a.subject) === text(b.subject);

// Only the fields the server needs.
export const classParams = ({ subject, department, year, division }) => ({ subject, department, year, division });
