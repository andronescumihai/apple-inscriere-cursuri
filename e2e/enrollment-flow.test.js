import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { createDatabase } from "../server/src/db.js";
import { hashPassword } from "../server/src/domain/passwords.js";
import { createApp } from "../server/src/http/app.js";
import { listen } from "../server/src/server.js";

const PASSWORD = "Parola123!";

async function startApp(t) {
  const directory = await mkdtemp(join(tmpdir(), "apple-e2e-"));
  const db = await createDatabase({ storage: join(directory, "e2e.sqlite") });
  const credentials = await hashPassword(PASSWORD, "e2e-salt");
  await db.User.bulkCreate([
    { email: "ana@apple.test", fullName: "Ana Pop", role: "student", ...credentials },
    { email: "ion@apple.test", fullName: "Ion Stan", role: "student", ...credentials },
  ]);
  const now = Date.now();
  const course = await db.Course.create({
    code: "TW101", title: "Tehnologii Web", department: "Informatică", description: "Express, React și SQLite",
    credits: 5, capacity: 1, enrollmentOpensAt: new Date(now - 86400000), enrollmentClosesAt: new Date(now + 86400000),
  });
  const app = createApp({
    db,
    config: { tokenTtlHours: 8, notifierUrl: "http://127.0.0.1:9/off", notifierTimeoutMs: 100, notifierMaxAttempts: 1, clientDist: resolve("client/dist") },
  });
  const server = createServer(app);
  const url = await listen(server);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await app.locals.notifier.idle();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { url, db, course };
}

async function signIn(browser, url, email) {
  const page = await browser.newPage();
  await page.goto(`${url}/autentificare`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Parolă").fill(PASSWORD);
  await page.getByRole("button", { name: "Intră în cont" }).last().click();
  await page.getByRole("heading", { name: "Cursuri opționale" }).waitFor();
  return page;
}

test("E2E: înscriere, listă de așteptare, anulare și promovare automată", async (t) => {
  const { url, db, course } = await startApp(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());

  const ana = await signIn(browser, url, "ana@apple.test");
  await ana.getByRole("link", { name: "Tehnologii Web" }).click();
  await ana.getByRole("button", { name: "Înscrie-te" }).click();
  await ana.getByText("Te-ai înscris la curs.").waitFor();
  assert.equal(await ana.getByRole("img", { name: "1 din 1 locuri ocupate" }).count(), 1);

  const ion = await signIn(browser, url, "ion@apple.test");
  await ion.getByRole("checkbox", { name: "Doar cu înscrieri deschise" }).click();
  await ion.waitForURL(/openOnly=true/);
  await ion.getByRole("link", { name: "Tehnologii Web" }).click();
  await ion.getByRole("button", { name: "Intră pe lista de așteptare" }).click();
  await ion.getByText("Pe lista de așteptare, locul 1").waitFor();

  await ana.getByRole("link", { name: "Înscrierile mele" }).click();
  await ana.getByRole("button", { name: "Anulează" }).click();
  await ana.getByText("Anulat").waitFor();

  await ion.getByRole("link", { name: "Înscrierile mele" }).click();
  await ion.getByText("Înscris", { exact: true }).waitFor();

  const active = await db.Enrollment.findAll({ where: { courseId: course.id, status: "active" }, raw: true });
  assert.equal(active.length, 1);
  assert.equal((await db.User.findByPk(active[0].studentId)).email, "ion@apple.test");

  await ion.goto(`${url}/admin/cursuri`);
  await ion.getByRole("heading", { name: "Cursuri opționale" }).waitFor();
  assert.equal(new URL(ion.url()).pathname, "/cursuri");
});
