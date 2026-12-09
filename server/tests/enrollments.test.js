import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { listen } from "../src/server.js";
import { createNotifierSimulator } from "../../tools/notifier-simulator.js";
import { api, authed, createCourse, days, jsonRequest, setup, userWithToken } from "./helpers.js";

async function startSimulator(t, options) {
  const simulator = createNotifierSimulator(options);
  const server = createServer(simulator.app);
  const url = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { ...simulator, url: `${url}/notifications` };
}

const enroll = (url, courseId, token) => api(url, `/api/courses/${courseId}/enrollments`, authed(token, { method: "POST" }));
const cancel = (url, enrollmentId, token) => api(url, `/api/enrollments/${enrollmentId}`, jsonRequest("PATCH", { status: "cancelled" }, token));

test("înscrierea ocupă un loc, iar când cursul e plin studentul intră pe lista de așteptare", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 1 });
  const ana = await userWithToken(db, url, { email: "ana@apple.test" });
  const ion = await userWithToken(db, url, { email: "ion@apple.test" });

  const first = await enroll(url, course.id, ana.token);
  assert.equal(first.status, 201);
  assert.equal(first.body.data.status, "active");
  assert.equal(first.headers.get("location"), `/api/enrollments/${first.body.data.id}`);

  const second = await enroll(url, course.id, ion.token);
  assert.equal(second.status, 201);
  assert.equal(second.body.data.status, "waitlisted");
  assert.equal(second.body.data.waitlistPosition, 1);
  assert.equal((await db.Course.findByPk(course.id)).activeCount, 1);

  const mine = await api(url, "/api/me/enrollments", authed(ion.token));
  assert.deepEqual(mine.body.data.map((item) => [item.course.code, item.status, item.waitlistPosition]), [[course.code, "waitlisted", 1]]);
});

test("același student nu poate avea două înscrieri deschise la același curs", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 5 });
  const ana = await userWithToken(db, url, { email: "ana@apple.test" });
  assert.equal((await enroll(url, course.id, ana.token)).status, 201);
  const again = await enroll(url, course.id, ana.token);
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, "already_enrolled");
  assert.equal(await db.Enrollment.count(), 1);
});

test("operațiile studentului în afara ferestrei de înscriere sunt respinse", async (t) => {
  const { url, db, now, clock } = await setup(t, { config: { tokenTtlHours: 24 * 30 } });
  const future = await createCourse(db, now, {
    enrollmentOpensAt: new Date(now().getTime() + days(1)), enrollmentClosesAt: new Date(now().getTime() + days(5)),
  });
  const current = await createCourse(db, now);
  const ana = await userWithToken(db, url, { email: "ana@apple.test" });

  const early = await enroll(url, future.id, ana.token);
  assert.equal(early.status, 409);
  assert.equal(early.body.error.code, "enrollment_window_closed");

  const ok = await enroll(url, current.id, ana.token);
  clock.value = new Date(clock.value.getTime() + days(2));
  const late = await cancel(url, ok.body.data.id, ana.token);
  assert.equal(late.status, 409);
  assert.equal(late.body.error.code, "enrollment_window_closed");
  assert.equal((await db.Enrollment.findByPk(ok.body.data.id)).status, "active");
  assert.equal((await enroll(url, 999, ana.token)).status, 404);
});

test("anularea unui loc activ îl promovează pe primul de pe listă și trimite notificarea", async (t) => {
  const simulator = await startSimulator(t);
  const { url, db, now, app } = await setup(t, { config: { notifierUrl: simulator.url } });
  const course = await createCourse(db, now, { capacity: 1 });
  const ana = await userWithToken(db, url, { email: "ana@apple.test" });
  const ion = await userWithToken(db, url, { email: "ion@apple.test" });
  const eva = await userWithToken(db, url, { email: "eva@apple.test" });
  const anaEnrollment = (await enroll(url, course.id, ana.token)).body.data;
  const ionEnrollment = (await enroll(url, course.id, ion.token)).body.data;
  const evaEnrollment = (await enroll(url, course.id, eva.token)).body.data;

  const cancelled = await cancel(url, anaEnrollment.id, ana.token);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.status, "cancelled");
  assert.deepEqual(cancelled.body.meta.promotedEnrollmentIds, [ionEnrollment.id]);
  assert.equal((await db.Enrollment.findByPk(ionEnrollment.id)).status, "active");
  assert.equal((await db.Enrollment.findByPk(evaEnrollment.id)).status, "waitlisted");
  assert.equal((await db.Course.findByPk(course.id)).activeCount, 1);

  await app.locals.notifier.idle();
  const notification = await db.Notification.findOne({ raw: true });
  assert.equal(notification.status, "sent");
  assert.equal(notification.idempotencyKey, `promotion-${ionEnrollment.id}`);
  assert.deepEqual([...simulator.delivered.keys()], [`promotion-${ionEnrollment.id}`]);
  assert.equal(simulator.delivered.get(`promotion-${ionEnrollment.id}`).course.code, course.code);

  const evaPosition = await api(url, "/api/me/enrollments", authed(eva.token));
  assert.equal(evaPosition.body.data[0].waitlistPosition, 1);
});

test("anularea respectă proprietarul și tranzițiile permise", async (t) => {
  const { url, db, now, clock } = await setup(t, { config: { tokenTtlHours: 24 * 30 } });
  const course = await createCourse(db, now, { capacity: 1 });
  const ana = await userWithToken(db, url, { email: "ana@apple.test" });
  const ion = await userWithToken(db, url, { email: "ion@apple.test" });
  const admin = await userWithToken(db, url, { email: "admin@apple.test", role: "admin" });
  const ionEnrollment = (await enroll(url, course.id, ion.token)).body.data;
  const anaWaiting = (await enroll(url, course.id, ana.token)).body.data;

  const foreign = await cancel(url, ionEnrollment.id, ana.token);
  assert.equal(foreign.status, 404);
  assert.equal((await db.Enrollment.findByPk(ionEnrollment.id)).status, "active");

  const waitingCancelled = await cancel(url, anaWaiting.id, ana.token);
  assert.equal(waitingCancelled.status, 200);
  assert.deepEqual(waitingCancelled.body.meta.promotedEnrollmentIds, []);
  const twice = await cancel(url, anaWaiting.id, ana.token);
  assert.equal(twice.status, 409);
  assert.equal(twice.body.error.code, "invalid_transition");

  const reactivate = await api(url, `/api/enrollments/${anaWaiting.id}`, jsonRequest("PATCH", { status: "active" }, ana.token));
  assert.equal(reactivate.status, 400);

  clock.value = new Date(clock.value.getTime() + days(3));
  const byAdmin = await cancel(url, ionEnrollment.id, admin.token);
  assert.equal(byAdmin.status, 200);
  assert.equal((await db.Course.findByPk(course.id)).activeCount, 0);

  const roster = await api(url, `/api/courses/${course.id}/enrollments`, authed(admin.token));
  assert.deepEqual(roster.body.data, []);
  assert.equal((await api(url, "/api/me/enrollments", authed(admin.token))).status, 403);
  assert.equal((await enroll(url, course.id, admin.token)).status, 403);
});

test("mărirea capacității promovează lista de așteptare, micșorarea sub ocupare e refuzată", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 1 });
  const admin = await userWithToken(db, url, { email: "admin@apple.test", role: "admin" });
  const tokens = [];
  for (const email of ["a@apple.test", "b@apple.test", "c@apple.test"]) {
    const { token } = await userWithToken(db, url, { email });
    tokens.push(token);
    await enroll(url, course.id, token);
  }
  const shrink = await api(url, `/api/courses/${course.id}`, jsonRequest("PATCH", { capacity: 0 }, admin.token));
  assert.equal(shrink.status, 409);
  assert.equal(shrink.body.error.code, "capacity_below_active");

  const grow = await api(url, `/api/courses/${course.id}`, jsonRequest("PATCH", { capacity: 2 }, admin.token));
  assert.equal(grow.status, 200);
  assert.equal(grow.body.data.activeCount, 2);
  assert.equal(grow.body.meta.promotedEnrollmentIds.length, 1);

  const roster = await api(url, `/api/courses/${course.id}/enrollments`, authed(admin.token));
  assert.deepEqual(roster.body.data.map((item) => [item.student.email, item.status, item.waitlistPosition]), [
    ["a@apple.test", "active", null],
    ["b@apple.test", "active", null],
    ["c@apple.test", "waitlisted", 1],
  ]);
});

const violates = (code) => (error) => (error.parent?.message ?? error.message).includes(code);

test("baza de date refuză scrieri care încalcă invariantele, chiar ocolind serviciul", async (t) => {
  const { db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 1 });
  const [a, b] = await Promise.all([
    db.User.create({ email: "a@apple.test", fullName: "A A", role: "student", passwordSalt: "s", passwordHash: "h" }),
    db.User.create({ email: "b@apple.test", fullName: "B B", role: "student", passwordSalt: "s", passwordHash: "h" }),
  ]);
  await db.Enrollment.create({ studentId: a.id, courseId: course.id, status: "active", statusChangedAt: now() });
  await assert.rejects(
    db.Enrollment.create({ studentId: b.id, courseId: course.id, status: "active", statusChangedAt: now() }),
    violates("capacity_invariant_violated"),
  );
  await assert.rejects(
    db.Enrollment.create({ studentId: a.id, courseId: course.id, status: "waitlisted", statusChangedAt: now() }),
    violates("UNIQUE constraint failed"),
  );
  await assert.rejects(db.sequelize.query(`UPDATE Courses SET activeCount = 2 WHERE id = ${course.id}`), violates("capacity_invariant_violated"));
  await assert.rejects(db.sequelize.query(`UPDATE Courses SET activeCount = -1 WHERE id = ${course.id}`), violates("capacity_invariant_violated"));
  await assert.rejects(createCourse(db, now, { enrollmentClosesAt: new Date(now().getTime() - days(5)) }), violates("course_invalid"));
  const waiting = await db.Enrollment.create({ studentId: b.id, courseId: course.id, status: "waitlisted", statusChangedAt: now() });
  await assert.rejects(waiting.update({ status: "active" }), violates("capacity_invariant_violated"));
});
