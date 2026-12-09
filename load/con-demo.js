import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../server/src/config.js";
import { createDatabase } from "../server/src/db.js";
import { hashPassword } from "../server/src/domain/passwords.js";
import { createApp } from "../server/src/http/app.js";
import { listen } from "../server/src/server.js";

const REQUESTS = Number(process.env.CON_REQUESTS ?? 20);
const CAPACITY = Number(process.env.CON_CAPACITY ?? 1);
const PASSWORD = "Concurenta123!";

const directory = await mkdtemp(join(tmpdir(), "apple-con-"));
const db = await createDatabase({ storage: join(directory, "con.sqlite") });
const app = createApp({ db, config: { ...loadConfig(), notifierUrl: "http://127.0.0.1:9/off" } });
const server = createServer(app);
const url = await listen(server);

try {
  const now = Date.now();
  const course = await db.Course.create({
    code: "CON101", title: "Ultimul loc", department: "Demo", credits: 5, capacity: CAPACITY,
    enrollmentOpensAt: new Date(now - 3600_000), enrollmentClosesAt: new Date(now + 3600_000),
  });
  const shared = await hashPassword(PASSWORD, "con-demo-salt");
  await db.User.bulkCreate(Array.from({ length: REQUESTS }, (_, index) => ({
    email: `con${index}@apple.test`, fullName: `Student ${index}`, role: "student", ...shared,
  })));
  const tokens = await Promise.all(Array.from({ length: REQUESTS }, async (_, index) => {
    const response = await fetch(`${url}/api/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `con${index}@apple.test`, password: PASSWORD }),
    });
    return (await response.json()).data.token;
  }));

  console.log(`Trimit ${REQUESTS} cereri simultane pentru un curs cu ${CAPACITY} loc(uri)...`);
  const started = performance.now();
  const results = await Promise.all(tokens.map(async (token, index) => {
    const sent = performance.now();
    const response = await fetch(`${url}/api/courses/${course.id}/enrollments`, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    return { student: `con${index}`, http: response.status, status: body.data?.status ?? body.error?.code, waitlistPosition: body.data?.waitlistPosition ?? "", ms: Math.round(performance.now() - sent) };
  }));
  const elapsed = Math.round(performance.now() - started);
  console.table(results);

  const stored = await db.Course.findByPk(course.id, { raw: true });
  const active = await db.Enrollment.count({ where: { courseId: course.id, status: "active" } });
  const waitlisted = await db.Enrollment.count({ where: { courseId: course.id, status: "waitlisted" } });
  const ok = active === CAPACITY && stored.activeCount === CAPACITY && active + waitlisted === REQUESTS;
  console.log(`Durată totală: ${elapsed} ms`);
  console.log(`Verificare în baza de date: capacitate=${stored.capacity}, contor=${stored.activeCount}, rânduri active=${active}, pe listă=${waitlisted}`);
  console.log(ok ? "REZULTAT: OK, nicio supraalocare." : "REZULTAT: EȘEC, invariantul a fost încălcat!");
  process.exitCode = ok ? 0 : 1;
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  await rm(directory, { recursive: true, force: true });
}
