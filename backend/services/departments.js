// Keeps the departments the super admin added in memory, so every class check can stay quick.
// They are read again after each change here, and every minute in case another server changed them.
const Department = require("../models/Department");
const { setAddedDepartments } = require("../utils/classes");

const FRESH_MS = 60 * 1000;
let loadedAt = 0;
let loading = null;

const refreshDepartments = async () => {
  const list = await Department.find().select("code name level").lean();
  setAddedDepartments(list);
  loadedAt = Date.now();
};

// Express middleware: the first request waits for the list; later ones refresh it in the background.
const ensureDepartments = async (req, res, next) => {
  if (Date.now() - loadedAt > FRESH_MS) {
    loading ||= refreshDepartments().finally(() => { loading = null; });
    if (!loadedAt) await loading;
    else loading.catch((err) => console.error("Department refresh failed:", err.message));
  }
  next();
};

module.exports = { refreshDepartments, ensureDepartments };
