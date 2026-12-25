// Load test for the face recognition servers, from the command line. See services/loadTest.js.
//
//   node scripts/load-test-face.js                              60 students, 15 at the same time
//   node scripts/load-test-face.js --students 200 --at-once 40
//   node scripts/load-test-face.js --mode match                 face matching instead of the liveness check
//   node scripts/load-test-face.js --photo C:\path\me.jpg       another photo with one clear face
//
// FACE_URL and INTERNAL_KEY come from backend/.env. --url tests another address.
const path = require("path");
const { parseArgs } = require("util");
require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });
const { MODES, SAMPLE, runLoadTest } = require("../services/loadTest");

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
if (!MODES.includes(args.mode)) stop(`--mode must be one of: ${MODES.join(", ")}`);
if (!process.env.INTERNAL_KEY) stop("INTERNAL_KEY is missing in backend/.env");

const seconds = (ms) => `${(ms / 1000).toFixed(2)}s`;

const showProgress = ({ done, servers }) => {
  const text = `${done}/${students} done   ${servers.map((s) => `${s.name}: ${s.requests}`).join("   ")}`;
  if (process.stdout.isTTY) process.stdout.write(`\r${text.slice(0, process.stdout.columns - 1)}`);
  else if (done % 20 === 0) console.log(text);
};

const main = async () => {
  console.log(`\nTesting ${args.url} (${args.mode}): ${students} students, ${atOnce} at the same time\n`);
  const result = await runLoadTest({
    students, atOnce, mode: args.mode, photo: args.photo, url: args.url, onProgress: showProgress,
  });

  console.log("\n\nServer      Requests   Share   Average   Slowest");
  for (const s of result.servers) {
    console.log(
      s.name.padEnd(12) + String(s.requests).padEnd(11) + `${Math.round((s.requests / students) * 100)}%`.padEnd(8)
      + seconds(s.averageMs).padEnd(10) + seconds(s.slowestMs));
  }
  console.log(`\nSuccessful   ${result.successful} of ${students}`);
  if (result.successful) {
    console.log(`Speed        ${result.perSecond.toFixed(1)} students per second (${seconds(result.totalMs)} in all)`);
    console.log(`Waiting time ${seconds(result.averageMs)} on average, 95% waited less than ${seconds(result.p95Ms)}`);
  }
  for (const [problem, n] of Object.entries(result.problems)) console.log(`Problem      ${n} x ${problem}`);
  if (result.successful < students) process.exitCode = 1;
};

main().catch((err) => stop(err.message));
