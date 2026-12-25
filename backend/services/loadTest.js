// Load test for the face recognition servers. Acts like many students sending a photo at once and
// notes which server answered. Nothing is saved: no attendance is marked and no face is registered.
// Used by the super admin's page and by scripts/load-test-face.js.
const fs = require("fs");
const path = require("path");
const { randomBytes } = require("crypto");
const HttpError = require("../utils/httpError");

// backend/img.jpg is a real person's photo, so git ignores it. Without it, the sample photo is used.
const OWN_PHOTO = path.join(__dirname, "../img.jpg");
const SAMPLE = fs.existsSync(OWN_PHOTO)
  ? OWN_PHOTO
  : path.join(__dirname, "../../face-recognition-backend/Silent-Face-Anti-Spoofing/images/sample/image_T1.jpg");
const PATHS = { liveness: "/api/face/check-liveness", match: "/api/face/check-duplicate" };
const TIMEOUT_MS = 30_000; // the same as real attendance (faceService.js)

const average = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;

const send = async (url, imageData) => {
  const started = performance.now();
  const took = () => performance.now() - started;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-key": process.env.INTERNAL_KEY },
      // A made-up id for each student, because the servers limit how often one student may try.
      body: JSON.stringify({ studentId: randomBytes(12).toString("hex"), imageData }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    let problem = null;
    if (!response.ok) {
      try { problem = `${response.status} ${JSON.parse(text).message}`; } catch { problem = String(response.status); }
    }
    return { server: response.headers.get("x-instance-port") || "unknown", problem, ms: took() };
  } catch (err) {
    return { server: "no answer", problem: err.cause?.code || err.name, ms: took() };
  }
};

const summarize = (results, totalMs) => {
  const groups = new Map();
  for (const r of results) groups.set(r.server, [...(groups.get(r.server) || []), r.ms]);
  const good = results.filter((r) => !r.problem).map((r) => r.ms).sort((a, b) => a - b);
  const problems = {};
  for (const { problem } of results) if (problem) problems[problem] = (problems[problem] || 0) + 1;
  return {
    done: results.length,
    successful: good.length,
    servers: [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, times]) => ({
      name, requests: times.length, averageMs: average(times), slowestMs: Math.max(...times),
    })),
    perSecond: totalMs ? good.length / (totalMs / 1000) : 0,
    averageMs: good.length ? average(good) : null,
    p95Ms: good.length ? good[Math.ceil(good.length * 0.95) - 1] : null,
    slowestMs: good.length ? good[good.length - 1] : null,
    totalMs,
    problems,
  };
};

// Runs one test and returns its summary. `onProgress` gets the summary so far after each answer.
const runLoadTest = async ({ students, atOnce, mode = "liveness", photo = SAMPLE, url = process.env.FACE_URL || "http://127.0.0.1:5001", onProgress }) => {
  if (!fs.existsSync(photo)) throw new HttpError(503, `Test photo not found: ${path.basename(photo)}`);
  const imageData = fs.readFileSync(photo).toString("base64");
  const target = url.replace(/\/+$/, "") + PATHS[mode];

  // One request first, so a wrong address, key or photo is noticed at once.
  const { problem } = await send(target, imageData);
  if (problem) throw new HttpError(503, `The face servers did not accept the test: ${problem}`);

  const results = [];
  const started = performance.now();
  let sent = 0;
  const student = async () => {
    while (sent < students) {
      sent += 1;
      results.push(await send(target, imageData));
      onProgress?.(summarize(results, performance.now() - started));
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, students) }, student));
  return summarize(results, performance.now() - started);
};

// ---- The super admin's page: one test at a time, kept in memory ----

let current = null; // { running, students, atOnce, error, result }

const startLoadTest = ({ students, atOnce }) => {
  if (current?.running) throw new HttpError(409, "A load test is already running");
  const test = { running: true, students, atOnce, error: "", result: null };
  current = test;
  runLoadTest({ students, atOnce, onProgress: (result) => { test.result = result; } })
    .then((result) => { test.result = result; })
    .catch((err) => {
      console.error("Load test failed:", err.message);
      test.error = err instanceof HttpError ? err.message : "The load test stopped. Please try again";
    })
    .finally(() => { test.running = false; });
  return test;
};

module.exports = { MODES: Object.keys(PATHS), SAMPLE, runLoadTest, startLoadTest, currentLoadTest: () => current };
