const express = require("express");

// Parses JSON and guarantees that req.body is an object.
module.exports = (limit = "100kb") => [
  express.json({ limit }),
  (req, res, next) => {
    if (!req.body || typeof req.body !== "object") req.body = {};
    next();
  },
];
