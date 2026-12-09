import express from "express";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { createAuthService } from "../domain/auth-service.js";
import { createCourseService } from "../domain/course-service.js";
import { createEnrollmentService } from "../domain/enrollment-service.js";
import { ApiError } from "../domain/errors.js";
import { createNotifier } from "../domain/notifier.js";
import { createAuthenticate, requireRole } from "./auth-middleware.js";
import {
  parseCourse, parseCourseQuery, parseId, parseLogin, parseRegistration, parseStatusChange,
} from "./validation.js";

export function createApp({ db, config, now = () => new Date(), notifier: notifierOverride } = {}) {
  const notifier = notifierOverride ?? createNotifier(db, {
    url: config.notifierUrl,
    timeoutMs: config.notifierTimeoutMs,
    maxAttempts: config.notifierMaxAttempts,
  });
  const auth = createAuthService(db, { tokenTtlHours: config.tokenTtlHours });
  const enrollments = createEnrollmentService(db, { notifier });
  const courses = createCourseService(db, { enrollments, notifier });
  const authenticate = createAuthenticate(auth, now);
  const adminOnly = [authenticate, requireRole("admin")];
  const studentOnly = [authenticate, requireRole("student")];

  const app = express();
  app.disable("x-powered-by");
  app.use((_request, response, next) => {
    response.set("X-Content-Type-Options", "nosniff");
    response.set("Referrer-Policy", "no-referrer");
    next();
  });
  app.use(express.json({ limit: "16kb" }));

  app.get("/health", (_request, response) => response.json({ data: { status: "ok" } }));

  const api = express.Router();
  api.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  api.post("/auth/register", async (request, response) => {
    const result = await auth.register(parseRegistration(request.body), now());
    response.status(201).json({ data: result });
  });
  api.post("/auth/login", async (request, response) => {
    response.status(201).json({ data: await auth.login(parseLogin(request.body), now()) });
  });
  api.post("/auth/logout", authenticate, async (request, response) => {
    await auth.revoke(request.tokenId, now());
    response.status(204).end();
  });
  api.get("/me", authenticate, (request, response) => response.json({ data: request.principal }));

  api.get("/departments", authenticate, async (_request, response) => {
    response.json({ data: await courses.departments() });
  });
  api.get("/courses", authenticate, async (request, response) => {
    const query = parseCourseQuery(request.query);
    const studentId = request.principal.role === "student" ? request.principal.id : null;
    response.json(await courses.list(query, { studentId, now: now() }));
  });
  api.get("/courses/:courseId", authenticate, async (request, response) => {
    const studentId = request.principal.role === "student" ? request.principal.id : null;
    response.json({ data: await courses.get(parseId(request.params.courseId), { studentId, now: now() }) });
  });
  api.post("/courses", ...adminOnly, async (request, response) => {
    const course = await courses.create(parseCourse(request.body, { partial: false }), now());
    response.status(201).location(`/api/courses/${course.id}`).json({ data: course });
  });
  api.patch("/courses/:courseId", ...adminOnly, async (request, response) => {
    const courseId = parseId(request.params.courseId);
    const result = await courses.update(courseId, parseCourse(request.body, { partial: true }), now());
    response.json({ data: result.course, meta: { promotedEnrollmentIds: result.promotedEnrollmentIds } });
  });
  api.get("/courses/:courseId/enrollments", ...adminOnly, async (request, response) => {
    response.json({ data: await enrollments.roster(parseId(request.params.courseId)) });
  });
  api.post("/courses/:courseId/enrollments", ...studentOnly, async (request, response) => {
    const enrollment = await enrollments.enroll({
      studentId: request.principal.id,
      courseId: parseId(request.params.courseId),
      now: now(),
    });
    response.status(201).location(`/api/enrollments/${enrollment.id}`).json({ data: enrollment });
  });

  api.get("/me/enrollments", ...studentOnly, async (request, response) => {
    response.json({ data: await enrollments.listForStudent(request.principal.id) });
  });
  api.patch("/enrollments/:enrollmentId", authenticate, async (request, response) => {
    parseStatusChange(request.body);
    const result = await enrollments.cancel({
      enrollmentId: parseId(request.params.enrollmentId),
      actor: request.principal,
      now: now(),
    });
    response.json({ data: result.enrollment, meta: { promotedEnrollmentIds: result.promotedEnrollmentIds } });
  });

  api.get("/reports/courses", ...adminOnly, async (_request, response) => {
    response.json({ data: await courses.report(now()) });
  });
  api.post("/notifications/retry", ...adminOnly, async (_request, response) => {
    response.json({ data: await notifier.retryFailed() });
  });

  api.use((_request, response) => {
    response.status(404).json({ error: { code: "not_found", message: "Ruta API nu există" } });
  });
  app.use("/api", api);

  const indexFile = join(config.clientDist, "index.html");
  if (existsSync(indexFile)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: "1h" }));
    app.use((request, response, next) => {
      const isNavigation = (request.method === "GET" || request.method === "HEAD")
        && extname(request.path) === "" && request.accepts("html") === "html";
      if (!isNavigation) return next();
      response.sendFile(indexFile);
    });
  }

  app.use((_request, response) => {
    response.status(404).json({ error: { code: "not_found", message: "Resursa nu există" } });
  });

  app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof ApiError) {
      const body = { code: error.code, message: error.message };
      if (error.details) body.details = error.details;
      return response.status(error.status).json({ error: body });
    }
    if (error?.type === "entity.parse.failed") {
      return response.status(400).json({ error: { code: "invalid_json", message: "Corpul cererii nu este JSON valid" } });
    }
    if (error?.type === "entity.too.large") {
      return response.status(413).json({ error: { code: "payload_too_large", message: "Corpul cererii este prea mare" } });
    }
    if (error?.name === "SequelizeValidationError") {
      return response.status(400).json({ error: { code: "validation_failed", message: "Datele încalcă regulile de validare" } });
    }
    console.error("unexpected error:", error?.message);
    return response.status(500).json({ error: { code: "internal_error", message: "Eroare internă a serverului" } });
  });

  app.locals.notifier = notifier;
  return app;
}
