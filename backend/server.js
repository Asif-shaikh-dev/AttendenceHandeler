const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());
const studentModel = require("./models/AttendStudent");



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
app.get("/", (req, res) => {
  res.send("Hello");
});


// app.use("/api/attendance", require("./routes/attendanceRoutes"));

mongoose.connect(process.env.MONGO_URI)
  .then(async() => {
    app.listen(5000, () => console.log("Server running on port 5000"))

    })
  .catch((err) => console.log(err));
