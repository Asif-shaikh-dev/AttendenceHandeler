import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { yearLabel } from './classes';
import { clock } from './format';

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Opens the phone's share window with a printable table: one row per student, one column per lecture.
export const shareSheet = async ({ title, lectureClass, students, history, from, to }) => {
  const lectures = [...history].reverse(); // oldest first
  const marks = lectures.map((l) => new Map(l.students.map((s) => [s.rollNo, s.status])));
  const row = (s) => `
    <tr>
      <td>${escapeHtml(s.rollNo)}</td><td class="name">${escapeHtml(s.name)}</td>
      ${marks.map((m) => `<td class="${m.get(s.rollNo) === 'P' ? 'p' : 'a'}">${m.get(s.rollNo) || 'A'}</td>`).join('')}
      <td>${escapeHtml(s.percentage)}%</td>
    </tr>`;
  const html = `<html><head><meta charset="utf-8" /><style>
      body { font-family: sans-serif; }
      table { width: 100%; border-collapse: collapse; font-size: 10px; }
      th, td { border: 1px solid #000; padding: 4px; text-align: center; }
      tr { page-break-inside: avoid; }
      th { background: #f2f2f2; }
      .name { text-align: left; }
      .p { color: #1b7257; font-weight: bold; }
      .a { color: #bf2329; font-weight: bold; }
    </style></head><body>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(`${lectureClass.subject}, ${yearLabel(lectureClass)}, Division ${lectureClass.division}`)}<br />${from} to ${to}</p>
    <table><thead><tr><th>Roll</th><th>Name</th>
      ${lectures.map((l) => `<th>${l.date}<br />${clock(l.openedAt)}</th>`).join('')}<th>Total</th>
    </tr></thead><tbody>${students.map(row).join('')}</tbody></table></body></html>`;

  const path = `${FileSystem.documentDirectory}attendance.html`;
  await FileSystem.writeAsStringAsync(path, html, { encoding: 'utf8' });
  await Sharing.shareAsync(path, { mimeType: 'text/html', dialogTitle: 'Print or share' });
};
