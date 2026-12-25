const mongoose = require("mongoose");

// Choices of the super admin that apply to the whole college. There is only one document.
const settingSchema = new mongoose.Schema({
  _id: { type: String, default: "app" },
  look: String, // how the app looks; see services/look.js
});

module.exports = mongoose.model("Setting", settingSchema);
