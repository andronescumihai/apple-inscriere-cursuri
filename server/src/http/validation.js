import { badRequest } from "../domain/errors.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_PATTERN = /^[A-Z]{2,6}[0-9]{2,4}$/;

export function requirePlainObject(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw badRequest("validation_failed", "Corpul cererii trebuie să fie un obiect JSON");
  }
  return body;
}

function rejectUnknownFields(body, allowed) {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw badRequest("validation_failed", `Câmpuri necunoscute: ${unknown.join(", ")}`);
  }
}

function fail(field, message) {
  throw badRequest("validation_failed", message, { field });
}

function readText(body, field, { min = 1, max }) {
  const value = body[field];
  if (typeof value !== "string") fail(field, `Câmpul ${field} trebuie să fie text`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) fail(field, `Câmpul ${field} trebuie să aibă între ${min} și ${max} caractere`);
  return trimmed;
}

function readInteger(body, field, { min, max }) {
  const value = body[field];
  if (!Number.isInteger(value) || value < min || value > max) fail(field, `Câmpul ${field} trebuie să fie un întreg între ${min} și ${max}`);
  return value;
}

function readDate(body, field) {
  const value = body[field];
  const date = typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) fail(field, `Câmpul ${field} trebuie să fie o dată ISO`);
  return date;
}

function readEmail(body) {
  const email = readText(body, "email", { max: 254 }).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) fail("email", "Adresa de email nu este validă");
  return email;
}

export function parseLogin(rawBody) {
  const body = requirePlainObject(rawBody);
  rejectUnknownFields(body, ["email", "password"]);
  const email = readEmail(body);
  if (typeof body.password !== "string" || body.password.length === 0 || body.password.length > 200) {
    fail("password", "Parola este obligatorie");
  }
  return { email, password: body.password };
}

export function parseRegistration(rawBody) {
  const body = requirePlainObject(rawBody);
  rejectUnknownFields(body, ["email", "fullName", "password"]);
  const email = readEmail(body);
  const fullName = readText(body, "fullName", { min: 3, max: 120 });
  if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 200) {
    fail("password", "Parola trebuie să aibă cel puțin 8 caractere");
  }
  return { email, fullName, password: body.password };
}

const COURSE_FIELDS = ["code", "title", "department", "description", "credits", "capacity", "enrollmentOpensAt", "enrollmentClosesAt"];

const courseReaders = {
  code(body) {
    const code = readText(body, "code", { min: 4, max: 10 }).toUpperCase();
    if (!CODE_PATTERN.test(code)) fail("code", "Codul trebuie să arate ca TW101 (litere urmate de cifre)");
    return code;
  },
  title: (body) => readText(body, "title", { min: 3, max: 160 }),
  department: (body) => readText(body, "department", { min: 2, max: 80 }),
  description: (body) => readText(body, "description", { min: 0, max: 2000 }),
  credits: (body) => readInteger(body, "credits", { min: 1, max: 10 }),
  capacity: (body) => readInteger(body, "capacity", { min: 0, max: 1000 }),
  enrollmentOpensAt: (body) => readDate(body, "enrollmentOpensAt"),
  enrollmentClosesAt: (body) => readDate(body, "enrollmentClosesAt"),
};

export function parseCourse(rawBody, { partial }) {
  const body = requirePlainObject(rawBody);
  rejectUnknownFields(body, COURSE_FIELDS);
  const values = {};
  for (const field of COURSE_FIELDS) {
    if (field in body) values[field] = courseReaders[field](body);
    else if (!partial && field !== "description") fail(field, `Câmpul ${field} este obligatoriu`);
  }
  if (partial && Object.keys(values).length === 0) {
    throw badRequest("validation_failed", "Trimite cel puțin un câmp de modificat");
  }
  return values;
}

export function parseStatusChange(rawBody) {
  const body = requirePlainObject(rawBody);
  rejectUnknownFields(body, ["status"]);
  if (body.status !== "cancelled") fail("status", "Singura modificare permisă este status = cancelled");
  return body.status;
}

const SORT_FIELDS = ["title", "code", "credits", "seatsLeft", "enrollmentClosesAt"];

function readQueryInteger(query, field, { fallback, min, max }) {
  const value = query[field];
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[0-9]{1,6}$/.test(value)) throw badRequest("invalid_query", `Parametrul ${field} este invalid`);
  const number = Number(value);
  if (number < min || number > max) throw badRequest("invalid_query", `Parametrul ${field} trebuie să fie între ${min} și ${max}`);
  return number;
}

export function parseCourseQuery(query) {
  const allowed = ["q", "department", "openOnly", "sort", "order", "page", "pageSize"];
  for (const [key, value] of Object.entries(query)) {
    if (!allowed.includes(key)) throw badRequest("invalid_query", `Parametru necunoscut: ${key}`);
    if (typeof value !== "string") throw badRequest("invalid_query", `Parametrul ${key} este repetat sau invalid`);
  }
  const q = query.q?.trim() ?? "";
  if (q.length > 80) throw badRequest("invalid_query", "Căutarea poate avea cel mult 80 de caractere");
  const department = query.department?.trim() ?? "";
  if (query.openOnly !== undefined && query.openOnly !== "true" && query.openOnly !== "false") {
    throw badRequest("invalid_query", "openOnly trebuie să fie true sau false");
  }
  const sort = query.sort ?? "title";
  if (!SORT_FIELDS.includes(sort)) throw badRequest("invalid_query", `Sortarea trebuie să fie una dintre: ${SORT_FIELDS.join(", ")}`);
  const order = query.order ?? "asc";
  if (order !== "asc" && order !== "desc") throw badRequest("invalid_query", "order trebuie să fie asc sau desc");
  return {
    q,
    department,
    openOnly: query.openOnly === "true",
    sort,
    order,
    page: readQueryInteger(query, "page", { fallback: 1, min: 1, max: 100000 }),
    pageSize: readQueryInteger(query, "pageSize", { fallback: 12, min: 1, max: 50 }),
  };
}

export function parseId(value) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,9}$/.test(value)) {
    throw badRequest("invalid_id", "Identificator invalid");
  }
  return Number(value);
}
