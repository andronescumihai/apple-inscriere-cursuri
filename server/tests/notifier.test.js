import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createNotifier } from "../src/domain/notifier.js";
import { listen } from "../src/server.js";
import { createNotifierSimulator } from "../../tools/notifier-simulator.js";
import { createCourse, createUser, setup } from "./helpers.js";

async function pendingNotification(db, now) {
  const course = await createCourse(db, now, { code: "NT100", title: "Notificări" });
  const user = await createUser(db, { email: "ana@apple.test" });
  const enrollment = await db.Enrollment.create({ studentId: user.id, courseId: course.id, status: "active", statusChangedAt: now() });
  return db.Notification.create({ type: "waitlist_promotion", idempotencyKey: `promotion-${enrollment.id}`, enrollmentId: enrollment.id, userId: user.id });
}

function scriptedFetch(script) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const step = script[Math.min(calls.length - 1, script.length - 1)];
    if (step === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    if (step === "network") throw new Error("ECONNREFUSED");
    return new Response("{}", { status: step });
  };
  return { fetchImpl, calls };
}

const noWait = async () => {};

test("notificarea reîncearcă după 503 și timeout, apoi este marcată trimisă", async (t) => {
  const { db, now } = await setup(t);
  const notification = await pendingNotification(db, now);
  const { fetchImpl, calls } = scriptedFetch([503, "timeout", 202]);
  const notifier = createNotifier(db, { url: "http://simulator.test", timeoutMs: 50, maxAttempts: 3, fetchImpl, sleep: noWait });
  assert.deepEqual(await notifier.dispatch(), { sent: 1, failed: 0 });
  const stored = await db.Notification.findByPk(notification.id, { raw: true });
  assert.deepEqual([stored.status, stored.attempts, stored.lastError], ["sent", 3, null]);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].course, { code: "NT100", title: "Notificări" });
});

test("reîncercările sunt limitate și o eroare permanentă nu se repetă", async (t) => {
  const { db, now } = await setup(t);
  const notification = await pendingNotification(db, now);
  const failing = scriptedFetch(["network"]);
  const notifier = createNotifier(db, { url: "http://simulator.test", timeoutMs: 50, maxAttempts: 3, fetchImpl: failing.fetchImpl, sleep: noWait });
  assert.deepEqual(await notifier.dispatch(), { sent: 0, failed: 1 });
  let stored = await db.Notification.findByPk(notification.id, { raw: true });
  assert.deepEqual([stored.status, stored.attempts, stored.lastError], ["failed", 3, "network_error"]);
  assert.equal(failing.calls.length, 3);

  const rejecting = scriptedFetch([400]);
  const second = createNotifier(db, { url: "http://simulator.test", timeoutMs: 50, maxAttempts: 3, fetchImpl: rejecting.fetchImpl, sleep: noWait });
  assert.deepEqual(await second.retryFailed(), { sent: 0, failed: 1 });
  stored = await db.Notification.findByPk(notification.id, { raw: true });
  assert.deepEqual([stored.status, stored.attempts, stored.lastError], ["failed", 1, "http_400"]);
  assert.equal(rejecting.calls.length, 1);
});

test("simulatorul real tratează cheia de idempotență: retrimiterea nu dublează notificarea", async (t) => {
  const simulator = createNotifierSimulator({ delayMs: 0 });
  const server = createServer(simulator.app);
  const base = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { db, now } = await setup(t);
  const notification = await pendingNotification(db, now);
  const notifier = createNotifier(db, { url: `${base}/notifications`, timeoutMs: 500, maxAttempts: 2, sleep: noWait });
  assert.deepEqual(await notifier.dispatch(), { sent: 1, failed: 0 });
  await db.Notification.update({ status: "pending" }, { where: { id: notification.id } });
  assert.deepEqual(await notifier.dispatch(), { sent: 1, failed: 0 });
  assert.equal(simulator.delivered.size, 1);
  const missingKey = await fetch(`${base}/notifications`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(missingKey.status, 400);
});

test("simulatorul lent produce timeout, iar notificarea ajunge în starea failed", async (t) => {
  const simulator = createNotifierSimulator({ delayMs: 300 });
  const server = createServer(simulator.app);
  const base = await listen(server);
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  const { db, now } = await setup(t);
  const notification = await pendingNotification(db, now);
  const notifier = createNotifier(db, { url: `${base}/notifications`, timeoutMs: 50, maxAttempts: 2, sleep: noWait });
  assert.deepEqual(await notifier.dispatch(), { sent: 0, failed: 1 });
  const stored = await db.Notification.findByPk(notification.id, { raw: true });
  assert.equal(stored.lastError, "timeout");
});

test("simulatorul cu pană de 100% răspunde 503", async (t) => {
  const simulator = createNotifierSimulator({ failRate: 1 });
  const server = createServer(simulator.app);
  const base = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`${base}/notifications`, {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": "k1" }, body: JSON.stringify({ type: "x" }),
  });
  assert.equal(response.status, 503);
  assert.equal(simulator.delivered.size, 0);
});
