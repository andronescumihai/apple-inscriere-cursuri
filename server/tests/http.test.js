import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { api, authed, setup, userWithToken } from "./helpers.js";

test("JSON incorect, corp prea mare și rute API necunoscute au erori stabile", async (t) => {
  const { url, db } = await setup(t);
  const broken = await api(url, "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
  assert.equal(broken.status, 400);
  assert.equal(broken.body.error.code, "invalid_json");
  const huge = await api(url, "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "x".repeat(20000) }) });
  assert.equal(huge.status, 413);
  const { token } = await userWithToken(db, url, { email: "ana@apple.test" });
  const unknown = await api(url, "/api/nimic", authed(token));
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error.code, "not_found");
  const health = await api(url, "/health");
  assert.deepEqual(health.body, { data: { status: "ok" } });
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-powered-by"), null);
});

test("o eroare neașteptată din baza de date devine 500 fără detalii interne", async (t) => {
  const { url, db } = await setup(t);
  const { token } = await userWithToken(db, url, { email: "ana@apple.test" });
  const original = db.Course.findAndCountAll;
  db.Course.findAndCountAll = async () => { throw new Error("SQLITE_IOERR secret path /var/db"); };
  t.after(() => { db.Course.findAndCountAll = original; });
  const response = await api(url, "/api/courses", authed(token));
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { error: { code: "internal_error", message: "Eroare internă a serverului" } });
  db.Course.findAndCountAll = original;
  assert.equal((await api(url, "/api/courses", authed(token))).status, 200);
});

test("în producție serverul livrează SPA-ul doar pentru navigări HTML", async (t) => {
  const dist = await mkdtemp(join(tmpdir(), "apple-dist-"));
  await mkdir(join(dist, "assets"));
  await writeFile(join(dist, "index.html"), "<!doctype html><div id=root></div>");
  await writeFile(join(dist, "assets", "app.js"), "console.log(1)");
  t.after(() => rm(dist, { recursive: true, force: true }));
  const { url } = await setup(t, { config: { clientDist: dist } });
  const html = { headers: { accept: "text/html" } };
  const page = await fetch(`${url}/cursuri/12`, html);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /id=root/);
  assert.equal((await fetch(`${url}/assets/app.js`)).status, 200);
  assert.equal((await fetch(`${url}/assets/lipsa.js`, html)).status, 404);
  assert.equal((await fetch(`${url}/api/lipsa`, html)).status, 404);
  assert.equal((await fetch(`${url}/cursuri/12`, { headers: { accept: "application/json" } })).status, 404);
});
