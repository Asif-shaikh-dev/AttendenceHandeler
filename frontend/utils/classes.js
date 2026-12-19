// Every class the college has. The built-in departments match backend/utils/classes.js;
// departments the super admin adds are fetched by loadDepartments() and added to DEPARTMENTS.
import { useEffect, useState } from 'react';
import api from '../config/api';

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

// Fetches the department list from the server. Resolves to true when it changed.
export const loadDepartments = async () => {
  const { data } = await api.get('/departments');
  let changed = false;
  for (const d of data.departments) {
    const known = DEPARTMENTS[d.code];
    if (!known || known.name !== d.name || known.level !== d.level) changed = true;
    DEPARTMENTS[d.code] = { name: d.name, level: d.level, builtIn: d.builtIn };
  }
  for (const code of Object.keys(DEPARTMENTS)) {
    if (!data.departments.some((d) => d.code === code)) {
      delete DEPARTMENTS[code];
      changed = true;
    }
  }
  return changed;
};

// Re-renders the screen once the latest departments have arrived. Returns a number that changes with them.
export const useDepartments = () => {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    loadDepartments().then((changed) => active && changed && setVersion((n) => n + 1)).catch(() => {});
    return () => { active = false; };
  }, []);
  return [version, () => loadDepartments().then(() => setVersion((n) => n + 1))];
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
