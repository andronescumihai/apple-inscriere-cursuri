import { rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db.js";
import { hashPassword } from "./domain/passwords.js";

export const DEMO_ACCOUNTS = Object.freeze({
  admin: { email: "admin@apple.test", password: "Admin123!", fullName: "Administrator Apple" },
  student: { email: "student@apple.test", password: "Student123!", fullName: "Student Demo" },
});

const SUBJECTS_BY_DEPARTMENT = {
  "Informatică": ["Programare web", "Baze de date", "Inteligență artificială", "Securitate informatică", "Cloud computing", "Grafică pe calculator"],
  "Matematică": ["Algebră liniară aplicată", "Teoria grafurilor", "Criptografie", "Optimizare", "Analiză numerică"],
  "Economie": ["Microeconomie", "Economie comportamentală", "Finanțe personale", "Economia digitală"],
  "Limbi străine": ["Engleză academică", "Germană pentru IT", "Spaniolă", "Comunicare interculturală"],
  "Statistică": ["Statistică aplicată", "Analiză de date", "Vizualizarea datelor", "Sondaje și eșantionare"],
  "Management": ["Antreprenoriat", "Managementul proiectelor", "Leadership", "Marketing online"],
  "Drept": ["Dreptul tehnologiei", "Protecția datelor (GDPR)", "Proprietate intelectuală", "Drept comercial"],
  "Psihologie": ["Psihologia învățării", "Ergonomie cognitivă", "Psihologie organizațională", "Etică digitală"],
};
const DEPARTMENTS = Object.keys(SUBJECTS_BY_DEPARTMENT);
const LEVELS = ["introducere", "aplicații", "proiect", "seminar avansat"];
const FIRST_NAMES = ["Ana", "Mihai", "Ioana", "Andrei", "Maria", "Răzvan", "Elena", "Vlad", "Irina", "Bogdan", "Diana", "Radu"];
const LAST_NAMES = ["Popescu", "Ionescu", "Pop", "Dumitru", "Stan", "Stoica", "Gheorghe", "Matei", "Ciobanu", "Rusu"];

export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 24 * 60 * 60 * 1000;

function buildCourses(count, random, now) {
  const courses = [];
  for (let index = 0; index < count; index += 1) {
    const department = DEPARTMENTS[index % DEPARTMENTS.length];
    const subjects = SUBJECTS_BY_DEPARTMENT[department];
    const subject = subjects[Math.floor(random() * subjects.length)];
    const level = LEVELS[Math.floor(random() * LEVELS.length)];
    const roll = random();
    let opens = new Date(now.getTime() - 7 * DAY);
    let closes = new Date(now.getTime() + 30 * DAY);
    if (roll < 0.1) {
      opens = new Date(now.getTime() - 60 * DAY);
      closes = new Date(now.getTime() - 20 * DAY);
    } else if (roll < 0.15) {
      opens = new Date(now.getTime() + 10 * DAY);
      closes = new Date(now.getTime() + 40 * DAY);
    }
    courses.push({
      code: `${department.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, "X")}${String(100 + index).padStart(3, "0")}`,
      title: `${subject}: ${level}`,
      department,
      description: `Curs opțional de ${subject.toLowerCase()} (${level}) oferit de departamentul ${department}.`,
      credits: 2 + Math.floor(random() * 5),
      capacity: 20 + Math.floor(random() * 101),
      enrollmentOpensAt: opens,
      enrollmentClosesAt: closes,
    });
  }
  return courses;
}

export async function seedDatabase(db, { students = 10000, courses = 300, now = new Date(), seed = 42 } = {}) {
  const random = createRandom(seed);
  const { sequelize, User, Course, Enrollment } = db;
  const admin = await hashPassword(DEMO_ACCOUNTS.admin.password);
  const demo = await hashPassword(DEMO_ACCOUNTS.student.password);
  const shared = await hashPassword(DEMO_ACCOUNTS.student.password, "seed-shared-salt-synthetic-users");

  await sequelize.transaction(async (transaction) => {
    await User.bulkCreate([
      { email: DEMO_ACCOUNTS.admin.email, fullName: DEMO_ACCOUNTS.admin.fullName, role: "admin", ...admin },
      { email: DEMO_ACCOUNTS.student.email, fullName: DEMO_ACCOUNTS.student.fullName, role: "student", ...demo },
    ], { transaction });
    const users = [];
    for (let index = 1; index <= students; index += 1) {
      const name = `${FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(random() * LAST_NAMES.length)]}`;
      users.push({ email: `student${String(index).padStart(5, "0")}@apple.test`, fullName: name, role: "student", ...shared });
    }
    for (let start = 0; start < users.length; start += 1000) {
      await User.bulkCreate(users.slice(start, start + 1000), { transaction });
    }
    await Course.bulkCreate(buildCourses(courses, random, now), { transaction });
  });

  const courseRows = await Course.findAll({ attributes: ["id", "capacity", "enrollmentOpensAt", "enrollmentClosesAt"], raw: true });
  const studentRows = await User.findAll({ attributes: ["id"], where: { role: "student" }, raw: true });
  const activeByCourse = new Map(courseRows.map((course) => [course.id, 0]));
  const rows = [];
  for (const student of studentRows) {
    if (student.id <= 2) continue;
    const picks = Math.floor(random() * 4);
    const chosen = new Set();
    for (let pick = 0; pick < picks; pick += 1) {
      const course = courseRows[Math.floor(random() * courseRows.length)];
      if (chosen.has(course.id) || new Date(course.enrollmentOpensAt) > now) continue;
      chosen.add(course.id);
      const full = activeByCourse.get(course.id) >= course.capacity;
      const status = full ? "waitlisted" : random() < 0.08 ? "cancelled" : "active";
      if (status === "active") activeByCourse.set(course.id, activeByCourse.get(course.id) + 1);
      rows.push({ studentId: student.id, courseId: course.id, status, statusChangedAt: now, createdAt: now });
    }
  }

  await sequelize.transaction(async (transaction) => {
    for (let start = 0; start < rows.length; start += 1000) {
      await Enrollment.bulkCreate(rows.slice(start, start + 1000), { transaction });
    }
    for (const [courseId, active] of activeByCourse) {
      if (active > 0) await Course.update({ activeCount: active }, { where: { id: courseId }, transaction });
    }
  });

  return { students: studentRows.length, courses: courseRows.length, enrollments: rows.length };
}

export async function resetStorage(storage) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) await rm(`${storage}${suffix}`, { force: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  await resetStorage(config.databaseStorage);
  const db = await createDatabase({ storage: config.databaseStorage, optimized: config.dbOptimized });
  const started = Date.now();
  const summary = await seedDatabase(db, {
    students: Number(process.env.SEED_STUDENTS ?? 10000),
    courses: Number(process.env.SEED_COURSES ?? 300),
  });
  await db.close();
  console.log(`Seed gata în ${Date.now() - started} ms:`, summary);
  console.log(`Cont admin: ${DEMO_ACCOUNTS.admin.email} / ${DEMO_ACCOUNTS.admin.password}`);
  console.log(`Cont student: ${DEMO_ACCOUNTS.student.email} / ${DEMO_ACCOUNTS.student.password}`);
}
