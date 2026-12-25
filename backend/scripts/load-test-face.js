// Load test for the face recognition servers. Acts like many students sending a photo at once,
// and shows which server answered. Nothing is saved: no attendance is marked and no face is registered.
//
//   node scripts/load-test-face.js                              60 students, 15 at the same time
//   node scripts/load-test-face.js --students 200 --at-once 40
//   node scripts/load-test-face.js --mode match                 face matching instead of the liveness check
//   node scripts/load-test-face.js --photo C:\path\me.jpg       another photo with one clear face
//
// FACE_URL and INTERNAL_KEY come from backend/.env. --url tests another address.
const path = require("path");
const fs = require("fs");
const { parseArgs } = require("util");
const { randomBytes } = require("crypto");
require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });

const SAMPLE = path.join(__dirname, "../../face-recognition-backend/Silent-Face-Anti-Spoofing/images/sample/image_T1.jpg");
const PATHS = { liveness: "/api/face/check-liveness", match: "/api/face/check-duplicate" };

const { values: args } = parseArgs({
  options: {
    students: { type: "string", default: "60" },
    "at-once": { type: "string", default: "15" },
    mode: { type: "string", default: "liveness" },
    photo: { type: "string", default: SAMPLE },
    url: { type: "string", default: process.env.FACE_URL || "http://127.0.0.1:5001" },
  },
});

const stop = (message) => {
  console.error(message);
  process.exit(1);
};
const count = (name, max) => {
  const n = Number(args[name]);
  if (!Number.isInteger(n) || n < 1 || n > max) stop(`--${name} must be a whole number from 1 to ${max}`);
  return n;
};
const students = count("students", 5000);
const atOnce = Math.min(count("at-once", 500), students);
if (!PATHS[args.mode]) stop(`--mode must be one of: ${Object.keys(PATHS).join(", ")}`);
if (!process.env.INTERNAL_KEY) stop("INTERNAL_KEY is missing in backend/.env");
if (!fs.existsSync(args.photo)) stop(`Photo not found: ${args.photo}`);

const base = args.url.replace(/\/+$/, "");
const imageData = fs.readFileSync(args.photo).toString("base64");
const seconds = (ms) => `${(ms / 1000).toFixed(2)}s`;
const average = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
const percentile = (list, p) => [...list].sort((a, b) => a - b)[Math.ceil((list.length * p) / 100) - 1];

const send = async () => {
  const started = performance.now();
  try {
    const response = await fetch(base + PATHS[args.mode], {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-key": process.env.INTERNAL_KEY },
      // A made-up id for each student, because the servers limit how often one student may try.
      body: JSON.stringify({ studentId: randomBytes(12).toString("hex"), imageData }),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await response.text();
    let message = "";
    if (!response.ok) {
      try { message = JSON.parse(text).message; } catch { message = "no details"; }
    }
    return {
      server: response.headers.get("x-instance-port") || "unknown",
      ok: response.ok, problem: message && `${response.status} ${message}`, ms: performance.now() - started,
    };
  } catch (err) {
    return { server: "no answer", ok: false, problem: err.cause?.code || err.name, ms: performance.now() - started };
  }
};

const main = async () => {
  console.log(`\nTesting ${base} (${args.mode}): ${students} students, ${atOnce} at the same time\n`);
  const first = await send(); // also shows a wrong address, key or photo before the real test
  if (!first.ok) stop(`The first request failed: ${first.problem}`);

  const results = [];
  const servers = new Map();
  const line = () => [...servers].sort().map(([name, n]) => `${name}: ${n}`).join("   ");
  const started = performance.now();
  let sent = 0;
  const student = async () => {
    while (sent < students) {
      sent += 1;
      const result = await send();
      results.push(result);
      servers.set(result.server, (servers.get(result.server) || 0) + 1);
      const text = `${results.length}/${students} done   ${line()}`;
      if (process.stdout.isTTY) process.stdout.write(`\r${text.padEnd(78)}`);
      else if (results.length % 20 === 0) console.log(text);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, student));
  const total = performance.now() - started;

  console.log("\n\nServer      Requests   Share   Average   Slowest");
  for (const name of [...servers.keys()].sort()) {
    const times = results.filter((r) => r.server === name).map((r) => r.ms);
    console.log(
      name.padEnd(12) + String(times.length).padEnd(11) + `${Math.round((times.length / students) * 100)}%`.padEnd(8)
      + seconds(average(times)).padEnd(10) + seconds(Math.max(...times)));
  }

  const good = results.filter((r) => r.ok).map((r) => r.ms);
  console.log(`\nSuccessful   ${good.length} of ${students}`);
  if (good.length) {
    console.log(`Speed        ${(good.length / (total / 1000)).toFixed(1)} students per second (${seconds(total)} in all)`);
    console.log(`Waiting time ${seconds(average(good))} on average, 95% waited less than ${seconds(percentile(good, 95))}`);
  }
  const problems = new Map();
  for (const { problem } of results) if (problem) problems.set(problem, (problems.get(problem) || 0) + 1);
  for (const [problem, n] of problems) console.log(`Problem      ${n} x ${problem}`);
  if (good.length < students) process.exitCode = 1;
};

main();
