// Throw from any handler; app.js turns it into a JSON response.
module.exports = class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
};
