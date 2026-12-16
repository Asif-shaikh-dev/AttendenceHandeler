const TIME_ZONE = process.env.COLLEGE_TIME_ZONE || "Asia/Kolkata";
const FIRST_MONTH = Number(process.env.ACADEMIC_YEAR_START_MONTH || 6); // June

// YYYY-MM-DD in the college time zone, not UTC.
const dayOf = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);

const academicYearOf = (date = new Date()) => {
  const [year, month] = dayOf(date).split("-").map(Number);
  const start = month >= FIRST_MONTH ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

module.exports = { dayOf, academicYearOf };
