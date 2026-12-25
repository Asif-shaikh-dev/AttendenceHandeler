const express = require("express");
const HttpError = require("./utils/httpError");

const app = express();
app.disable("x-powered-by");
// Set TRUST_PROXY to the number of proxies in front (for example 1 on Render).
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY));

app.get("/", (req, res) => res.send("OK"));
app.use("/api", require("./services/look").sendLook);
app.use("/api", require("./services/departments").ensureDepartments);
app.get("/api/departments", require("./controllers/adminController").listDepartments);
app.use("/api/students", require("./routes/studentRoutes"));
app.use("/api/teachers", require("./routes/teacherRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use("/api/sessions", require("./routes/sessions"));

app.use((req, res) => res.status(404).json({ message: "Not found" }));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ ...err.extra, message: err.message });

  const status = err.status || 500;
  if (status >= 500) console.error(req.method, req.path, err);
  const message = { 400: "Invalid request", 413: "Photo is too large" }[status] || "Server error";
  res.status(status).json({ message });
});

module.exports = app;
