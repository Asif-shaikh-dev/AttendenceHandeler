require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");

const problems = ["MONGO_URI", "JWT_SECRET", "INTERNAL_KEY"].filter((n) => !process.env[n]).map((n) => `${n} is missing`);
for (const name of ["JWT_SECRET", "INTERNAL_KEY"]) {
  if (process.env[name] && process.env[name].length < 32) problems.push(`${name} must be at least 32 characters`);
}
if (problems.length) {
  console.error(`Fix backend/.env (see .env.example): ${problems.join(", ")}`);
  process.exit(1);
}

const app = require("./app");
const { syncSuperAdmin } = require("./services/superAdmin");
const { finalizeOverdue } = require("./services/finalize");

// Unique indexes cannot be built while duplicates exist. Say so instead of failing silently.
for (const model of Object.values(mongoose.models)) {
  model.on("index", (err) => {
    if (err) console.error(`Index problem in ${model.modelName}: ${err.message}. Run: npm run migrate`);
  });
}

const port = process.env.PORT || 5000;
mongoose
  .connect(process.env.MONGO_URI)
  // Replaced by one_open_lecture: the old one blocked two classes with the same division.
  .then(() => mongoose.connection.collection("attendsessions").dropIndex("one_open_session").catch(() => {}))
  .then(syncSuperAdmin)
  .then(require("./services/departments").refreshDepartments)
  .then(() => app.listen(port, () => console.log(`Server running on port ${port}`)))
  .then(() => {
    finalizeOverdue();
    setInterval(finalizeOverdue, 5 * 60 * 1000);
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err.message);
    process.exit(1);
  });
