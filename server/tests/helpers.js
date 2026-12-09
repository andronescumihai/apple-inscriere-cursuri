import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "../src/db.js";
import { hashPassword } from "../src/domain/passwords.js";
import { createApp } from "../src/http/app.js";
import { listen } from "../src/server.js";

export const PASSWORD = "Parola123!";
const DAY = 24 * 60 * 60 * 1000;
let sharedCredentials;
let nextCourseNumber = 1000;

export async function credentials() {
  sharedCredentials ??= await hashPassword(PASSWORD, "test-salt-shared");
  return sharedCredentials;
}

export function testConfig(overrides = {}) {
  return {
    tokenTtlHours: 8,
    notifierUrl: "http://127.0.0.1:9/notifications",
    notifierTimeoutMs: 200,
    notifierMaxAttempts: 2,
    clientDist: join(tmpdir(), "apple-no-client-dist"),
    ...overrides,
  };
}

export async function setup(t, { optimized = true, config = {}, notifier } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "apple-test-"));
  const db = await createDatabase({ storage: join(directory, "test.sqlite"), optimized });
  const clock = { value: new Date("2027-02-01T10:00:00.000Z") };
  const now = () => clock.value;
  const app = createApp({ db, config: testConfig(config), now, notifier });
  const server = createServer(app);
  const url = await listen(server);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await app.locals.notifier.idle();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { db, app, url, clock, now };
}

export async function createUser(db, { email, role = "student", fullName = "Utilizator Test" }) {
  return (await db.User.create({ email, role, fullName, ...await credentials() })).get({ plain: true });
}

export async function createCourse(db, now, overrides = {}) {
  const course = await db.Course.create({
    code: `TW${nextCourseNumber++}`,
    title: "Tehnologii Web",
    department: "Informatică",
    description: "Curs de test",
    credits: 5,
    capacity: 2,
    enrollmentOpensAt: new Date(now().getTime() - DAY),
    enrollmentClosesAt: new Date(now().getTime() + DAY),
    ...overrides,
  });
  return course.get({ plain: true });
}

export async function login(url, email, password = PASSWORD) {
  const response = await fetch(`${url}/api/auth/login`, jsonRequest("POST", { email, password }));
  if (response.status !== 201) throw new Error(`login failed with ${response.status}`);
  return (await response.json()).data.token;
}

export async function userWithToken(db, url, options) {
  const user = await createUser(db, options);
  return { user, token: await login(url, options.email) };
}

export function jsonRequest(method, body, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return { method, headers, body: JSON.stringify(body) };
}

export function authed(token, init = {}) {
  return { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } };
}

export async function api(url, path, init) {
  const response = await fetch(`${url}${path}`, init);
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}

export const days = (count) => count * DAY;
