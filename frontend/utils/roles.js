// Duties an HOD can give a teacher. Keep in step with backend/utils/roles.js.
export const ROLES = {
  coordinator: { name: 'Attendance coordinator', text: 'Follows up on defaulters. Can look up any student of the department.', search: true },
  mentor: { name: 'Student mentor', text: 'Guides students. Can look up any student of the department.', search: true },
  exam: { name: 'Exam cell', text: 'Checks who may sit exams. Can look up any student of the department.', search: true },
  timetable: { name: 'Timetable in-charge', text: 'Plans the lecture timetable.' },
  lab: { name: 'Lab in-charge', text: 'Looks after the department lab.' },
  discipline: { name: 'Discipline committee', text: 'Handles conduct and discipline.' },
  events: { name: 'Events and cultural', text: 'Organises events and festivals.' },
  sports: { name: 'Sports in-charge', text: 'Organises sports and teams.' },
};

export const roleName = (role) => ROLES[role]?.name || role;
