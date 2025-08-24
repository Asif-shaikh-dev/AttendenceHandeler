const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());
const studentModel = require("./models/AttendStudent");
// Add these before your routes
// app.get("/", (req, res) => {
//   res.send("Backend is live!");
// });

// app.get("/health", (req, res) => {
//   res.status(200).send("OK");
// });

// Routes

app.use("/api/students", require("./routes/studentRoutes"));
app.use("/api/teachers", require("./routes/teacherRoutes"));
app.use("/api/sessions", require("./routes/sessions"));

// app.get("/cleardata", async (req, res) => {
//   try {
//     const result = await studentModel.deleteMany({});
//     res.send(`Student data cleared successfully. Deleted: ${result.deletedCount}`);
//   } catch (err) {
//     console.error("Error clearing student data:", err);
//     res.status(500).send("Failed to clear student data");
//   }
// });

// app.use("/api/attendance", require("./routes/attendanceRoutes"));

mongoose.connect(process.env.MONGO_URI)
  .then(() => app.listen(5000, () => console.log("Server running on port 5000")))
  .catch((err) => console.log(err));
