import assert from "node:assert/strict";
import test from "node:test";
import { canTransition, isWithinWindow } from "../src/domain/enrollment-states.js";
import { parseCourse, parseCourseQuery, parseId, parseRegistration } from "../src/http/validation.js";
import { createRandom } from "../src/seed.js";

test("mașina de stări permite doar tranzițiile din regulile de business", () => {
  const expected = [
    ["waitlisted", "active", true],
    ["waitlisted", "cancelled", true],
    ["active", "cancelled", true],
    ["active", "waitlisted", false],
    ["cancelled", "active", false],
    ["cancelled", "waitlisted", false],
    ["cancelled", "cancelled", false],
    ["unknown", "active", false],
    ["toString", "active", false],
  ];
  for (const [from, to, allowed] of expected) {
    assert.equal(canTransition(from, to), allowed, `${from} -> ${to}`);
  }
});

test("fereastra de înscriere include ambele capete și exclude restul", () => {
  const course = { enrollmentOpensAt: "2027-01-10T00:00:00.000Z", enrollmentClosesAt: "2027-01-20T00:00:00.000Z" };
  assert.equal(isWithinWindow(course, new Date("2027-01-09T23:59:59.999Z")), false);
  assert.equal(isWithinWindow(course, new Date("2027-01-10T00:00:00.000Z")), true);
  assert.equal(isWithinWindow(course, new Date("2027-01-20T00:00:00.000Z")), true);
  assert.equal(isWithinWindow(course, new Date("2027-01-20T00:00:00.001Z")), false);
});

test("query-ul de cursuri primește valori implicite și le normalizează", () => {
  assert.deepEqual(parseCourseQuery({}), {
    q: "", department: "", openOnly: false, sort: "title", order: "asc", page: 1, pageSize: 12,
  });
  assert.deepEqual(parseCourseQuery({ q: " web ", department: "Drept", openOnly: "true", sort: "seatsLeft", order: "desc", page: "3", pageSize: "50" }), {
    q: "web", department: "Drept", openOnly: true, sort: "seatsLeft", order: "desc", page: 3, pageSize: 50,
  });
});

test("query-ul de cursuri respinge parametri necunoscuți, repetați sau în afara intervalului", () => {
  const invalid = [
    { foo: "1" }, { page: "0" }, { page: "-1" }, { page: "1.5" }, { pageSize: "51" }, { pageSize: "" },
    { sort: "password" }, { order: "up" }, { openOnly: "yes" }, { page: ["1", "2"] }, { q: "x".repeat(81) },
  ];
  for (const query of invalid) {
    assert.throws(() => parseCourseQuery(query), (error) => error.code === "invalid_query", JSON.stringify(query));
  }
});

test("validarea cursului cere câmpurile, curăță textul și respinge câmpuri în plus", () => {
  const course = parseCourse({
    code: " tw101 ", title: "  Web  ", department: "Informatică", credits: 5, capacity: 30,
    enrollmentOpensAt: "2027-01-01T00:00:00Z", enrollmentClosesAt: "2027-01-10T00:00:00Z",
  }, { partial: false });
  assert.equal(course.code, "TW101");
  assert.equal(course.title, "Web");
  assert.equal(course.enrollmentOpensAt.toISOString(), "2027-01-01T00:00:00.000Z");
  for (const [body, partial, field] of [
    [{ title: "Web" }, false, "code"],
    [{ code: "101TW" }, true, "code"],
    [{ capacity: -1 }, true, "capacity"],
    [{ capacity: 2.5 }, true, "capacity"],
    [{ title: "  " }, true, "title"],
    [{ enrollmentOpensAt: "nu e dată" }, true, "enrollmentOpensAt"],
  ]) {
    assert.throws(() => parseCourse(body, { partial }), (error) => error.details?.field === field, JSON.stringify(body));
  }
  assert.throws(() => parseCourse({ activeCount: 0 }, { partial: true }), /Câmpuri necunoscute: activeCount/);
  assert.throws(() => parseCourse({}, { partial: true }), /cel puțin un câmp/);
});

test("înregistrarea normalizează emailul și refuză rolul trimis de client", () => {
  assert.deepEqual(parseRegistration({ email: " Ana@Apple.TEST ", fullName: "Ana Pop", password: "parolalunga" }), {
    email: "ana@apple.test", fullName: "Ana Pop", password: "parolalunga",
  });
  assert.throws(() => parseRegistration({ email: "ana@apple.test", fullName: "Ana Pop", password: "parolalunga", role: "admin" }), /role/);
  assert.throws(() => parseRegistration({ email: "nu-e-email", fullName: "Ana Pop", password: "parolalunga" }), /email/);
  assert.throws(() => parseRegistration({ email: "ana@apple.test", fullName: "Ana Pop", password: "scurta" }), /8 caractere/);
});

test("identificatorii din URL acceptă doar întregi pozitivi", () => {
  assert.equal(parseId("42"), 42);
  for (const value of ["0", "-1", "1.0", "abc", "01", "12345678901"]) {
    assert.throws(() => parseId(value), (error) => error.code === "invalid_id", value);
  }
});

test("generatorul pentru seed este determinist", () => {
  const first = createRandom(42);
  const second = createRandom(42);
  const values = [first(), first(), first()];
  assert.deepEqual([second(), second(), second()], values);
  assert.ok(values.every((value) => value >= 0 && value < 1));
  assert.notEqual(createRandom(43)(), values[0]);
});

test("configurația citește variabilele de mediu și păstrează valorile implicite", async () => {
  const { loadConfig } = await import("../src/config.js");
  const defaults = loadConfig({});
  assert.equal(defaults.port, 3000);
  assert.equal(defaults.dbOptimized, true);
  assert.equal(defaults.notifierMaxAttempts, 3);
  const custom = loadConfig({ PORT: "8080", DB_OPTIMIZED: "false", DATABASE_STORAGE: "/tmp/x.sqlite", NOTIFIER_TIMEOUT_MS: "900" });
  assert.equal(custom.port, 8080);
  assert.equal(custom.dbOptimized, false);
  assert.equal(custom.databaseStorage, "/tmp/x.sqlite");
  assert.equal(custom.notifierTimeoutMs, 900);
  assert.equal(loadConfig({ DB_OPTIMIZED: "1" }).dbOptimized, true);
});
