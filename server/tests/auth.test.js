import assert from "node:assert/strict";
import test from "node:test";
import { api, authed, createUser, jsonRequest, PASSWORD, setup } from "./helpers.js";

test("înregistrarea creează un student, emite token și nu acceptă emailuri duplicate", async (t) => {
  const { url, db } = await setup(t);
  const body = { email: "nou@apple.test", fullName: "Student Nou", password: "parola-lunga" };
  const created = await api(url, "/api/auth/register", jsonRequest("POST", body));
  assert.equal(created.status, 201);
  assert.equal(created.body.data.user.role, "student");
  assert.match(created.body.data.token, /^[A-Za-z0-9_-]{43}$/);
  const me = await api(url, "/api/me", authed(created.body.data.token));
  assert.deepEqual(me.body.data, { id: created.body.data.user.id, email: "nou@apple.test", fullName: "Student Nou", role: "student" });
  const stored = await db.User.findOne({ where: { email: "nou@apple.test" }, raw: true });
  assert.notEqual(stored.passwordHash, "parola-lunga");
  assert.equal(JSON.stringify(me.body).includes("password"), false);
  const duplicate = await api(url, "/api/auth/register", jsonRequest("POST", { ...body, email: "NOU@apple.test" }));
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, "email_taken");
});

test("login-ul dă același răspuns pentru parolă greșită și cont inexistent", async (t) => {
  const { url, db } = await setup(t);
  await createUser(db, { email: "ana@apple.test" });
  const wrong = await api(url, "/api/auth/login", jsonRequest("POST", { email: "ana@apple.test", password: "gresit" }));
  const absent = await api(url, "/api/auth/login", jsonRequest("POST", { email: "nimeni@apple.test", password: "gresit" }));
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, absent.body);
  assert.equal(await db.Token.count(), 0);
  const ok = await api(url, "/api/auth/login", jsonRequest("POST", { email: " ANA@apple.test ", password: PASSWORD }));
  assert.equal(ok.status, 201);
  assert.equal(ok.headers.get("cache-control"), "no-store");
});

test("tokenul lipsă, greșit, expirat sau revocat primește 401", async (t) => {
  const { url, db, clock } = await setup(t);
  await createUser(db, { email: "ana@apple.test" });
  const login = await api(url, "/api/auth/login", jsonRequest("POST", { email: "ana@apple.test", password: PASSWORD }));
  const token = login.body.data.token;
  const stored = await db.Token.findOne({ raw: true });
  assert.notEqual(stored.tokenHash, token);

  for (const header of [undefined, "", "Basic abc", `Bearer ${token} extra`, `Bearer ${"a".repeat(43)}`]) {
    const response = await api(url, "/api/me", header === undefined ? {} : { headers: { authorization: header } });
    assert.equal(response.status, 401, String(header));
    assert.equal(response.headers.get("www-authenticate"), "Bearer");
  }
  assert.equal((await api(url, "/api/me", authed(token))).status, 200);
  clock.value = new Date(clock.value.getTime() + 8 * 60 * 60 * 1000);
  assert.equal((await api(url, "/api/me", authed(token))).status, 401);
  clock.value = new Date("2027-02-01T10:00:00.000Z");
  assert.equal((await api(url, "/api/auth/logout", authed(token, { method: "POST" }))).status, 204);
  assert.equal((await api(url, "/api/me", authed(token))).status, 401);
});

test("intrările invalide la autentificare primesc 400 cu câmpul vinovat", async (t) => {
  const { url } = await setup(t);
  const missing = await api(url, "/api/auth/login", jsonRequest("POST", { email: "ana@apple.test" }));
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error.details.field, "password");
  const array = await api(url, "/api/auth/login", jsonRequest("POST", []));
  assert.equal(array.body.error.code, "validation_failed");
  const role = await api(url, "/api/auth/register", jsonRequest("POST", { email: "x@apple.test", fullName: "Xyz Abc", password: "parola-lunga", role: "admin" }));
  assert.equal(role.status, 400);
});
