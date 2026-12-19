const bcrypt = require("bcryptjs");
const AttendAdmin = require("../models/AttendAdmin");

// The super admin login comes from SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in .env.
// To change the password, change it there and restart the server.
const syncSuperAdmin = async () => {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  if (!email || !password) return;
  if (password.length < 8) {
    console.error("SUPER_ADMIN_PASSWORD must be at least 8 characters. The super admin was not saved");
    return;
  }
  const admin = await AttendAdmin.findOne({ email, role: "superadmin" }).select("+password");
  if (admin && (await bcrypt.compare(password, admin.password))) return;
  await AttendAdmin.updateOne(
    { email, role: "superadmin" },
    { $set: { name: "Super Admin", password: await bcrypt.hash(password, 10) } },
    { upsert: true }
  );
  console.log("Super admin login saved");
};

module.exports = { syncSuperAdmin };
