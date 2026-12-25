// The look of the app, chosen by the super admin for everyone. Its name goes out with every
// answer in the X-App-Look header, so each phone changes the next time it talks to the server.
// Kept in memory like the departments, and read again every minute in case another server changed it.
const Setting = require("../models/Setting");

// The same names as in frontend/theme/themes.js.
const LOOKS = [
  "classic", "crisp", "fresh", "warm", "soft", "night", "nord", "forest", "retro", "dracula", "tokyo", "wave",
];
const FRESH_MS = 60 * 1000;
let look = LOOKS[0];
let loadedAt = 0;

const refreshLook = async () => {
  const saved = (await Setting.findById("app").lean())?.look;
  look = LOOKS.includes(saved) ? saved : LOOKS[0];
};

const saveLook = async (next) => {
  await Setting.updateOne({ _id: "app" }, { $set: { look: next } }, { upsert: true });
  look = next;
  loadedAt = Date.now();
};

// Express middleware. The look is never a reason to refuse a request, so errors are only written down.
const sendLook = async (req, res, next) => {
  if (Date.now() - loadedAt > FRESH_MS) {
    const first = !loadedAt;
    loadedAt = Date.now();
    const loading = refreshLook().catch((err) => console.error("Look refresh failed:", err.message));
    if (first) await loading;
  }
  res.set("X-App-Look", look);
  next();
};

module.exports = { LOOKS, saveLook, sendLook };
