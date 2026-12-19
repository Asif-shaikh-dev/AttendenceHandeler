// Phones differ in which date formats they support, so the names are written out here.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const two = (n) => String(n).padStart(2, '0');

// Date -> "2026-12-17"
export const dayKey = (date = new Date()) => [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
export const monthKey = (date = new Date()) => dayKey(date).slice(0, 7);
const fromKey = (key) => new Date(`${key}T12:00:00`);

export const monthTitle = (month) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
export const shiftMonth = (month, by) => monthKey(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1));

export const dayTitle = (key) => {
  const d = fromKey(key);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const shortDay = (key) => {
  const d = fromKey(key);
  return `${DAYS[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
};

export const clock = (value) => {
  const d = new Date(value);
  return `${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};

export const countdown = (ms) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${two(seconds % 60)}`;
};

// Weeks of a month, Monday first. Days outside the month are null.
export const monthGrid = (month) => {
  const [year, m] = month.split('-').map(Number);
  const blanks = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const count = new Date(year, m, 0).getDate();
  const cells = [...Array(blanks).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${two(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
};

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((n) => n[0]).join('').toUpperCase();

// What the numbers mean for the student, against the 75% rule.
export const attendanceAdvice = ({ attendedClasses: attended, totalClasses: total }) => {
  if (!total) return 'No lectures have been held yet.';
  const canMiss = Math.floor((attended * 4) / 3 - total);
  if (canMiss > 0) return `You can miss ${plural(canMiss, 'more lecture')} and still have 75%.`;
  if (attended * 4 >= total * 3) return 'You have just enough. Attend the next lecture.';
  return `Attend the next ${plural(3 * total - 4 * attended, 'lecture')} to get back to 75%.`;
};
