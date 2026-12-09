import assert from "node:assert/strict";
import test from "node:test";
import { api, authed, createCourse, credentials, jsonRequest, login, setup } from "./helpers.js";

async function students(db, url, count, prefix) {
  const base = await credentials();
  await db.User.bulkCreate(Array.from({ length: count }, (_, index) => ({
    email: `${prefix}${index}@apple.test`, fullName: `Student ${index}`, role: "student", ...base,
  })));
  return Promise.all(Array.from({ length: count }, (_, index) => login(url, `${prefix}${index}@apple.test`)));
}

async function persistedState(db, courseId) {
  const course = await db.Course.findByPk(courseId, { raw: true });
  const active = await db.Enrollment.count({ where: { courseId, status: "active" } });
  const waitlisted = await db.Enrollment.count({ where: { courseId, status: "waitlisted" } });
  return { capacity: course.capacity, counter: course.activeCount, active, waitlisted };
}

test("CON: 20 de cereri simultane pentru ultimul loc ocupă exact un loc", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 1 });
  const tokens = await students(db, url, 20, "rush");

  const responses = await Promise.all(tokens.map((token) =>
    api(url, `/api/courses/${course.id}/enrollments`, authed(token, { method: "POST" }))));

  assert.deepEqual(responses.map((response) => response.status), Array(20).fill(201));
  const statuses = responses.map((response) => response.body.data.status);
  assert.equal(statuses.filter((status) => status === "active").length, 1);
  assert.equal(statuses.filter((status) => status === "waitlisted").length, 19);
  const positions = responses.map((response) => response.body.data.waitlistPosition).filter((position) => position !== null);
  assert.deepEqual(positions.sort((a, b) => a - b), Array.from({ length: 19 }, (_, index) => index + 1));
  assert.deepEqual(await persistedState(db, course.id), { capacity: 1, counter: 1, active: 1, waitlisted: 19 });
});

test("CON: același student trimite 20 de cereri simultane și primește o singură înscriere", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 5 });
  const [token] = await students(db, url, 1, "double");
  const responses = await Promise.all(Array.from({ length: 20 }, () =>
    api(url, `/api/courses/${course.id}/enrollments`, authed(token, { method: "POST" }))));
  const codes = responses.map((response) => response.status).sort();
  assert.deepEqual(codes, [201, ...Array(19).fill(409)]);
  assert.deepEqual(await persistedState(db, course.id), { capacity: 5, counter: 1, active: 1, waitlisted: 0 });
});

test("CON: anulări și înscrieri amestecate păstrează contorul egal cu rândurile active", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 3 });
  const first = await students(db, url, 6, "early");
  const early = [];
  for (const token of first) {
    early.push((await api(url, `/api/courses/${course.id}/enrollments`, authed(token, { method: "POST" }))).body.data);
  }
  const late = await students(db, url, 10, "late");
  const operations = [
    ...early.slice(0, 3).map((enrollment, index) =>
      api(url, `/api/enrollments/${enrollment.id}`, jsonRequest("PATCH", { status: "cancelled" }, first[index]))),
    ...late.map((token) => api(url, `/api/courses/${course.id}/enrollments`, authed(token, { method: "POST" }))),
  ];
  const responses = await Promise.all(operations);
  assert.ok(responses.every((response) => response.status === 200 || response.status === 201));
  const state = await persistedState(db, course.id);
  assert.equal(state.counter, state.active);
  assert.equal(state.active, 3);
  assert.equal(state.waitlisted, 6 - 3 + 10 - 3);
});
