import autocannon from "autocannon";
import { execFile, spawn } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { cpus, totalmem, platform, release } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { createDatabase } from "../server/src/db.js";
import { DEMO_ACCOUNTS, resetStorage, seedDatabase } from "../server/src/seed.js";
import { renderChart } from "./chart.js";

const run = promisify(execFile);
const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")));
const DURATION = Number(args.duration ?? 15);
const LEVELS = (args.levels ?? "10,50,100").split(",").map(Number);
const SATURATION = (args.saturation ?? "200,400").split(",").map(Number);
const VARIANTS = (args.variants ?? "baseline,optimized").split(",");
const USERS = Number(args.users ?? 100);
const OUT = resolve(args.out ?? "load/results");
const WORK = resolve("data/load");
const PORT = 3900;

const BASELINE_DROPS = [
  "DROP INDEX IF EXISTS courses_department_title",
  "DROP INDEX IF EXISTS courses_title",
  "DROP INDEX IF EXISTS enrollments_course_status",
  "DROP INDEX IF EXISTS enrollments_student_status",
  "DROP INDEX IF EXISTS tokens_user",
  "PRAGMA journal_mode = DELETE",
];

async function prepareDatabases() {
  await mkdir(WORK, { recursive: true });
  const optimized = join(WORK, "optimized.sqlite");
  const baseline = join(WORK, "baseline.sqlite");
  await resetStorage(optimized);
  await resetStorage(baseline);
  const db = await createDatabase({ storage: optimized, optimized: true });
  const summary = await seedDatabase(db, { now: new Date() });
  await db.sequelize.query("PRAGMA wal_checkpoint(TRUNCATE)");
  await db.close();
  await copyFile(optimized, baseline);
  const copy = await createDatabase({ storage: baseline, optimized: false });
  for (const statement of BASELINE_DROPS) await copy.sequelize.query(statement);
  await copy.close();
  return { summary, files: { optimized, baseline } };
}

async function startServer(variant, storage) {
  const child = spawn(process.execPath, ["server/src/server.js"], {
    env: { ...process.env, PORT: String(PORT), DATABASE_STORAGE: storage, DB_OPTIMIZED: String(variant === "optimized"), NOTIFIER_URL: "http://127.0.0.1:9/off", TOKEN_TTL_HOURS: "24" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolveStart, reject) => {
    child.stdout.on("data", (chunk) => { if (String(chunk).includes("rulează")) resolveStart(); });
    child.once("exit", (code) => reject(new Error(`server exited with ${code}`)));
  });
  return child;
}

async function login(email, password) {
  const response = await fetch(`http://127.0.0.1:${PORT}/api/auth/login`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  if (response.status !== 201) throw new Error(`login ${email} -> ${response.status}`);
  return (await response.json()).data.token;
}

async function sampleProcess(pid) {
  try {
    const { stdout } = await run("ps", ["-o", "%cpu=,rss=", "-p", String(pid)], { env: { ...process.env, LC_ALL: "C" } });
    const [cpu, rss] = stdout.trim().replace(/,/g, ".").split(/\s+/).map(Number);
    if (!Number.isFinite(cpu) || !Number.isFinite(rss)) return null;
    return { cpu, rssMb: Math.round(rss / 1024) };
  } catch {
    return null;
  }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

function buildWorkload(tokens, courseIds, departments, random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const sorts = ["title", "code", "seatsLeft", "credits", "enrollmentClosesAt"];
  return () => {
    const token = pick(tokens);
    const headers = { authorization: `Bearer ${token}` };
    const roll = random();
    if (roll < 0.6) {
      const params = new URLSearchParams({ sort: pick(sorts), order: random() < 0.5 ? "asc" : "desc", page: String(1 + Math.floor(random() * 5)), pageSize: "12" });
      if (random() < 0.4) params.set("department", pick(departments));
      if (random() < 0.3) params.set("openOnly", "true");
      if (random() < 0.15) params.set("q", pick(["web", "date", "drept", "statistică", "management"]));
      return { kind: "list", method: "GET", path: `/api/courses?${params}`, headers };
    }
    if (roll < 0.8) return { kind: "detail", method: "GET", path: `/api/courses/${pick(courseIds)}`, headers };
    if (roll < 0.95) return { kind: "mine", method: "GET", path: "/api/me/enrollments", headers };
    return { kind: "enroll", method: "POST", path: `/api/courses/${pick(courseIds)}/enrollments`, headers };
  };
}

async function runLevel(connections, nextRequest, pid) {
  const latencies = { all: [], list: [] };
  const statuses = {};
  let errors = 0;
  const samples = [];
  const sampler = setInterval(async () => { const sample = await sampleProcess(pid); if (sample) samples.push(sample); }, 1000);
  const instance = autocannon({
    url: `http://127.0.0.1:${PORT}`,
    connections,
    duration: DURATION,
    requests: [{
      setupRequest(request, context) {
        const next = nextRequest();
        context.kind = next.kind;
        context.startedAt = performance.now();
        return { ...request, method: next.method, path: next.path, headers: next.headers };
      },
      onResponse(status, _body, context) {
        statuses[status] = (statuses[status] ?? 0) + 1;
        if (status >= 500) errors += 1;
        const elapsed = performance.now() - context.startedAt;
        latencies.all.push(elapsed);
        if (context.kind === "list") latencies.list.push(elapsed);
      },
    }],
  });
  const result = await instance;
  clearInterval(sampler);
  const all = latencies.all.sort((a, b) => a - b);
  const list = latencies.list.sort((a, b) => a - b);
  const total = result.requests.total;
  return {
    connections,
    requests: total,
    throughput: Math.round(total / DURATION),
    p50: Math.round(percentile(all, 50)),
    p95: Math.round(percentile(all, 95)),
    p99: Math.round(percentile(all, 99)),
    listP95: Math.round(percentile(list, 95)),
    errors: errors + result.errors + result.timeouts,
    errorRate: total === 0 ? 0 : Math.round(((errors + result.errors + result.timeouts) / total) * 10000) / 100,
    statuses,
    cpuAvg: samples.length ? Math.round(samples.reduce((sum, s) => sum + s.cpu, 0) / samples.length) : null,
    rssMaxMb: samples.length ? Math.max(...samples.map((s) => s.rssMb)) : null,
  };
}

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

async function runVariant(variant, storage) {
  const server = await startServer(variant, storage);
  try {
    const tokens = [];
    for (let index = 1; index <= USERS; index += 1) {
      tokens.push(await login(`student${String(index).padStart(5, "0")}@apple.test`, DEMO_ACCOUNTS.student.password));
    }
    const catalog = await (await fetch(`http://127.0.0.1:${PORT}/api/courses?pageSize=50`, { headers: { authorization: `Bearer ${tokens[0]}` } })).json();
    const departments = await (await fetch(`http://127.0.0.1:${PORT}/api/departments`, { headers: { authorization: `Bearer ${tokens[0]}` } })).json();
    const courseIds = Array.from({ length: catalog.page.total }, (_, index) => index + 1);
    const nextRequest = buildWorkload(tokens, courseIds, departments.data, seededRandom(7));
    const levels = [];
    for (const connections of [...LEVELS, ...SATURATION]) {
      process.stdout.write(`  ${variant}: ${connections} conexiuni... `);
      const result = await runLevel(connections, nextRequest, server.pid);
      levels.push({ ...result, phase: LEVELS.includes(connections) ? "nivel" : "saturare" });
      console.log(`${result.throughput} req/s, p50 ${result.p50} ms, p95 ${result.p95} ms, erori ${result.errorRate}%`);
    }
    return levels;
  } finally {
    server.kill("SIGTERM");
    await new Promise((done) => server.once("exit", done));
  }
}

const environment = {
  date: new Date().toISOString(),
  node: process.version,
  platform: `${platform()} ${release()}`,
  cpu: `${cpus()[0]?.model ?? "necunoscut"} x${cpus().length}`,
  memoryGb: Math.round(totalmem() / 1024 ** 3),
  durationSeconds: DURATION,
  users: USERS,
};
console.log("Mediu:", environment);
console.log("Pregătesc bazele de date (seed 10.000 studenți)...");
const { summary, files } = await prepareDatabases();
console.log("Seed:", summary);
const results = {};
for (const variant of VARIANTS) results[variant] = await runVariant(variant, files[variant]);

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, "results.json"), JSON.stringify({ environment, seed: summary, results }, null, 2));
const rows = [];
for (const [variant, levels] of Object.entries(results)) {
  for (const level of levels) {
    rows.push(`| ${variant} | ${level.phase} | ${level.connections} | ${level.throughput} | ${level.p50} | ${level.p95} | ${level.p99} | ${level.listP95} | ${level.errorRate}% | ${level.cpuAvg ?? "-"} | ${level.rssMaxMb ?? "-"} |`);
  }
}
const table = [
  "| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU mediu (%) | RSS max (MB) |",
  "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...rows,
].join("\n");
await writeFile(join(OUT, "summary.md"), `# Rezultate test de încărcare\n\nMediu: ${JSON.stringify(environment)}\n\n${table}\n`);
await writeFile(join(OUT, "chart.svg"), renderChart(results));
console.log(`\n${table}\n\nRezultate salvate în ${OUT}`);
