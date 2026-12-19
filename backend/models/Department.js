const mongoose = require("mongoose");

// A department the super admin added. The college's first departments are built in (utils/classes.js).
// `level` decides the years and divisions: senior (FY-TY, A-B), junior (11-12, A-D) or school (1-10, A-D).
const departmentSchema = new mongoose.Schema({
  code: { type: String, required: true },
  name: { type: String, required: true },
  level: { type: String, enum: ["senior", "junior", "school"], required: true },
});

departmentSchema.index({ code: 1 }, { unique: true });

module.exports = mongoose.model("Department", departmentSchema);
