const jwt = require("jsonwebtoken");

const ISSUER = "attendify";

exports.signToken = (id, role) =>
  jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(id),
    issuer: ISSUER,
    expiresIn: "12h",
  });

exports.requireAuth = (...roles) => (req, res, next) => {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Please log in" });
  }

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"], issuer: ISSUER });
  } catch {
    return res.status(401).json({ message: "Login expired. Please log in again" });
  }
  if (!roles.includes(claims.role)) {
    return res.status(403).json({ message: "Not allowed" });
  }

  req.user = { id: claims.sub, role: claims.role };
  next();
};
