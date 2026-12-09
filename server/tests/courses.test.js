import assert from "node:assert/strict";
import test from "node:test";
import { api, authed, createCourse, days, jsonRequest, setup, userWithToken } from "./helpers.js";

const validCourse = {
  code: "TW200",
  title: "Aplicații web",
  department: "Informatică",
  description: "Express și React",
  credits: 5,
  capacity: 3,
  enrollmentOpensAt: "2027-01-25T00:00:00.000Z",
  enrollmentClosesAt: "2027-02-20T00:00:00.000Z",
};

test("listarea filtrează, sortează și paginează cursurile", async (t) => {
  const { url, db, now } = await setup(t);
  const { token } = await userWithToken(db, url, { email: "ana@apple.test" });
  await createCourse(db, now, { code: "TW1", title: "Zoologie digitală", department: "Biologie", capacity: 10 });
  await createCourse(db, now, { code: "TW2", title: "Algoritmi", department: "Informatică", capacity: 5 });
  await createCourse(db, now, { code: "TW3", title: "Baze de date", department: "Informatică", capacity: 50 });
  await createCourse(db, now, {
    code: "TW4", title: "Curs închis", department: "Informatică", capacity: 7,
    enrollmentOpensAt: new Date(now().getTime() - days(10)), enrollmentClosesAt: new Date(now().getTime() - days(1)),
  });

  const firstPage = await api(url, "/api/courses?sort=title&pageSize=2", authed(token));
  assert.equal(firstPage.status, 200);
  assert.deepEqual(firstPage.body.data.map((course) => course.code), ["TW2", "TW3"]);
  assert.deepEqual(firstPage.body.page, { page: 1, pageSize: 2, total: 4, totalPages: 2 });

  const secondPage = await api(url, "/api/courses?sort=title&pageSize=2&page=2", authed(token));
  assert.deepEqual(secondPage.body.data.map((course) => course.code), ["TW4", "TW1"]);

  const filtered = await api(url, "/api/courses?department=Inform%C3%A1tic%C4%83&openOnly=true", authed(token));
  assert.deepEqual(filtered.body.data, []);
  const open = await api(url, `/api/courses?department=${encodeURIComponent("Informatică")}&openOnly=true&sort=seatsLeft&order=desc`, authed(token));
  assert.deepEqual(open.body.data.map((course) => [course.code, course.seatsLeft, course.isOpen]), [["TW3", 50, true], ["TW2", 5, true]]);

  const search = await api(url, "/api/courses?q=baze", authed(token));
  assert.deepEqual(search.body.data.map((course) => course.code), ["TW3"]);

  const invalid = await api(url, "/api/courses?pageSize=500", authed(token));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, "invalid_query");

  const departments = await api(url, "/api/departments", authed(token));
  assert.deepEqual(departments.body.data, ["Biologie", "Informatică"]);
});

test("studentul nu poate folosi operațiile administratorului", async (t) => {
  const { url, db, now } = await setup(t);
  const { token } = await userWithToken(db, url, { email: "ana@apple.test" });
  const course = await createCourse(db, now);
  const attempts = [
    ["/api/courses", jsonRequest("POST", validCourse, token)],
    [`/api/courses/${course.id}`, jsonRequest("PATCH", { capacity: 100 }, token)],
    [`/api/courses/${course.id}/enrollments`, authed(token)],
    ["/api/reports/courses", authed(token)],
    ["/api/notifications/retry", authed(token, { method: "POST" })],
  ];
  for (const [path, init] of attempts) {
    const response = await api(url, path, init);
    assert.equal(response.status, 403, path);
    assert.equal(response.body.error.code, "forbidden");
  }
  assert.equal((await api(url, "/api/courses", jsonRequest("POST", validCourse))).status, 401);
  assert.equal((await db.Course.findByPk(course.id)).capacity, 2);
  assert.equal(await db.Course.count(), 1);
});

test("administratorul creează și modifică un curs cu validare pe server", async (t) => {
  const { url, db } = await setup(t);
  const { token } = await userWithToken(db, url, { email: "admin@apple.test", role: "admin" });

  const created = await api(url, "/api/courses", jsonRequest("POST", validCourse, token));
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("location"), `/api/courses/${created.body.data.id}`);
  assert.equal(created.body.data.seatsLeft, 3);

  const duplicate = await api(url, "/api/courses", jsonRequest("POST", validCourse, token));
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, "course_code_taken");

  const backwards = await api(url, "/api/courses", jsonRequest("POST", { ...validCourse, code: "TW201", enrollmentClosesAt: "2027-01-01T00:00:00.000Z" }, token));
  assert.equal(backwards.status, 400);
  assert.equal(backwards.body.error.details.field, "enrollmentClosesAt");

  const missing = await api(url, "/api/courses", jsonRequest("POST", { title: "Doar titlu" }, token));
  assert.equal(missing.status, 400);

  const patched = await api(url, `/api/courses/${created.body.data.id}`, jsonRequest("PATCH", { title: "Aplicații web moderne", capacity: 10 }, token));
  assert.equal(patched.status, 200);
  assert.equal(patched.body.data.title, "Aplicații web moderne");
  assert.equal(patched.body.data.capacity, 10);

  const badWindow = await api(url, `/api/courses/${created.body.data.id}`, jsonRequest("PATCH", { enrollmentOpensAt: "2027-03-01T00:00:00.000Z" }, token));
  assert.equal(badWindow.status, 400);
  const absent = await api(url, "/api/courses/9999", jsonRequest("PATCH", { capacity: 4 }, token));
  assert.equal(absent.status, 404);
  const badId = await api(url, "/api/courses/abc", authed(token));
  assert.equal(badId.status, 400);
});

test("detaliul cursului arată locurile libere, lista de așteptare și poziția mea", async (t) => {
  const { url, db, now } = await setup(t);
  const course = await createCourse(db, now, { capacity: 1 });
  const ana = await userWithToken(db, url, { email: "ana@apple.test" });
  const ion = await userWithToken(db, url, { email: "ion@apple.test" });
  await api(url, `/api/courses/${course.id}/enrollments`, authed(ana.token, { method: "POST" }));
  await api(url, `/api/courses/${course.id}/enrollments`, authed(ion.token, { method: "POST" }));
  const detail = await api(url, `/api/courses/${course.id}`, authed(ion.token));
  assert.equal(detail.body.data.seatsLeft, 0);
  assert.equal(detail.body.data.waitlistCount, 1);
  assert.equal(detail.body.data.myEnrollment.status, "waitlisted");
  assert.equal(detail.body.data.myEnrollment.waitlistPosition, 1);
  assert.equal((await api(url, "/api/courses/999", authed(ion.token))).status, 404);
});

test("raportul de administrare numără locurile, așteptarea și gradul de ocupare", async (t) => {
  const { url, db, now } = await setup(t);
  const admin = await userWithToken(db, url, { email: "admin@apple.test", role: "admin" });
  const course = await createCourse(db, now, { code: "TW10", capacity: 2 });
  await createCourse(db, now, { code: "TW11", capacity: 0 });
  for (const email of ["a@apple.test", "b@apple.test", "c@apple.test"]) {
    const { token } = await userWithToken(db, url, { email });
    await api(url, `/api/courses/${course.id}/enrollments`, authed(token, { method: "POST" }));
  }
  const report = await api(url, "/api/reports/courses", authed(admin.token));
  assert.equal(report.status, 200);
  assert.deepEqual(report.body.data.totals, { courses: 2, capacity: 2, active: 2, waitlisted: 1, cancelled: 0 });
  assert.deepEqual(report.body.data.courses.map((row) => [row.code, row.active, row.waitlisted, row.fillRate]), [["TW10", 2, 1, 100], ["TW11", 0, 0, 0]]);
});
