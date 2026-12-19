// Adds or updates a class list from a CSV file with the columns: rollNo,name,subjects
//   12,Asha Khan,"Advanced Java; Information Security"
// Subjects are the student's admission choices, separated by ";". Leave empty for "all subjects".
//
//   node scripts/import-class-list.js list.csv BSC_CS TY A            preview, changes nothing
//   node scripts/import-class-list.js list.csv BSC_CS TY A --apply    save it
const fs = require("fs");
const mongoose = require("mongoose");
const Template = require("../models/TeacherStudentTemplate");
const { parseClassKey } = require("../utils/classes");
const v = require("../utils/validate");

const splitLine = (line) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1]?.replace(/""/g, '"') ?? m[2]).trim());

const parseList = (text) => {
  const rows = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim()).map(splitLine);
  if (rows.length && !/^\d+$/.test(rows[0][0])) rows.shift(); // column headings
  const seen = new Set();
  return rows.map(([roll, name, subjects = ""], i) => {
    const rollNo = v.rollNo(roll);
    if (seen.has(rollNo)) throw new Error(`Roll number ${rollNo} appears twice (line ${i + 1})`);
    seen.add(rollNo);
    return { rollNo, name: v.text(name, `Name for roll ${rollNo}`), subjects: subjects.split(";").map((s) => s.trim()).filter(Boolean) };
  });
};

// Students already on the list but missing from the file are kept.
const importList = async (key, rows, apply) => {
  const current = (await Template.find(key).lean()).flatMap((t) => t.students);
  const merged = new Map(current.map((s) => [Number(s.rollNo), s]));
  const added = rows.filter((r) => !merged.has(r.rollNo)).length;
  for (const row of rows) {
    const old = merged.get(row.rollNo);
    merged.set(row.rollNo, { ...row, subjects: row.subjects.length ? row.subjects : old?.subjects });
  }
  if (apply) await Template.updateOne(key, { $set: { students: [...merged.values()] } }, { upsert: true });
  return { added, updated: rows.length - added };
};

module.exports = { parseList, importList };

if (require.main === module) {
  require("dotenv").config({ quiet: true });
  const [file, department, year, division] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const apply = process.argv.includes("--apply");
  (async () => {
    await mongoose.connect(process.env.MONGO_URI);
    await require("../services/departments").refreshDepartments(); // departments added by the super admin
    const key = parseClassKey({ department, year, division });
    const rows = parseList(fs.readFileSync(file, "utf8"));
    const { added, updated } = await importList(key, rows, apply);
    console.log(`${department} ${year} ${division}: ${apply ? "" : "would have "}${added} added, ${updated} updated`);
    if (!apply) console.log("Preview only. Run again with --apply to save.");
  })()
    .catch((err) => { console.error("Import failed:", err.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
