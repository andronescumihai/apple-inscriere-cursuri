import { fn, col, literal, Op, UniqueConstraintError } from "sequelize";
import { badRequest, conflict, notFound } from "./errors.js";
import { EnrollmentStatus, isWithinWindow, OPEN_STATUSES } from "./enrollment-states.js";

const SORT_COLUMNS = {
  title: ["title"],
  code: ["code"],
  credits: ["credits"],
  enrollmentClosesAt: ["enrollmentClosesAt"],
  seatsLeft: [literal("capacity - activeCount")],
};

const LIST_ATTRIBUTES = ["id", "code", "title", "department", "description", "credits", "capacity", "activeCount", "enrollmentOpensAt", "enrollmentClosesAt"];

export function toCourseDto(course, now, myEnrollment = null) {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    department: course.department,
    description: course.description,
    credits: course.credits,
    capacity: course.capacity,
    activeCount: course.activeCount,
    seatsLeft: course.capacity - course.activeCount,
    enrollmentOpensAt: new Date(course.enrollmentOpensAt).toISOString(),
    enrollmentClosesAt: new Date(course.enrollmentClosesAt).toISOString(),
    isOpen: isWithinWindow(course, now),
    myEnrollment,
  };
}

export function createCourseService(db, { enrollments, notifier } = {}) {
  const { sequelize, Course, Enrollment, Notification } = db;

  async function myOpenEnrollments(studentId, courseIds) {
    if (!studentId || courseIds.length === 0) return new Map();
    const rows = await Enrollment.findAll({
      attributes: ["id", "courseId", "status"],
      where: { studentId, courseId: { [Op.in]: courseIds }, status: { [Op.in]: OPEN_STATUSES } },
      raw: true,
    });
    return new Map(rows.map((row) => [row.courseId, { id: row.id, status: row.status }]));
  }

  return {
    async list(query, { studentId, now }) {
      const where = {};
      if (query.q) {
        where[Op.or] = [{ title: { [Op.like]: `%${query.q}%` } }, { code: { [Op.like]: `%${query.q}%` } }];
      }
      if (query.department) where.department = query.department;
      if (query.openOnly) {
        where.enrollmentOpensAt = { [Op.lte]: now };
        where.enrollmentClosesAt = { [Op.gte]: now };
      }
      const direction = query.order === "desc" ? "DESC" : "ASC";
      const { count, rows } = await Course.findAndCountAll({
        attributes: LIST_ATTRIBUTES,
        where,
        order: [[...SORT_COLUMNS[query.sort], direction], ["id", "ASC"]],
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        raw: true,
      });
      const mine = await myOpenEnrollments(studentId, rows.map((row) => row.id));
      return {
        data: rows.map((row) => toCourseDto(row, now, mine.get(row.id) ?? null)),
        page: { page: query.page, pageSize: query.pageSize, total: count, totalPages: Math.max(1, Math.ceil(count / query.pageSize)) },
      };
    },

    async departments() {
      const rows = await Course.findAll({ attributes: [[fn("DISTINCT", col("department")), "department"]], order: [["department", "ASC"]], raw: true });
      return rows.map((row) => row.department);
    },

    async get(courseId, { studentId, now }) {
      const course = await Course.findByPk(courseId, { attributes: LIST_ATTRIBUTES, raw: true });
      if (!course) throw notFound("course_not_found", "Cursul nu există");
      const waitlisted = await Enrollment.count({ where: { courseId, status: EnrollmentStatus.WAITLISTED } });
      const mine = (await myOpenEnrollments(studentId, [courseId])).get(courseId) ?? null;
      if (mine && mine.status === EnrollmentStatus.WAITLISTED) {
        mine.waitlistPosition = await Enrollment.count({ where: { courseId, status: EnrollmentStatus.WAITLISTED, id: { [Op.lte]: mine.id } } });
      }
      return { ...toCourseDto(course, now, mine), waitlistCount: waitlisted };
    },

    async create(values, now) {
      if (values.enrollmentClosesAt <= values.enrollmentOpensAt) {
        throw badRequest("validation_failed", "Închiderea înscrierilor trebuie să fie după deschidere", { field: "enrollmentClosesAt" });
      }
      try {
        const course = await db.serializeWrite(() => Course.create({ description: "", ...values }));
        return toCourseDto(course.get({ plain: true }), now);
      } catch (error) {
        if (error instanceof UniqueConstraintError) throw conflict("course_code_taken", "Există deja un curs cu acest cod");
        throw error;
      }
    },

    async update(courseId, changes, now) {
      const result = await db.serializeWrite(() => sequelize.transaction(async (transaction) => {
        const course = await Course.findByPk(courseId, { transaction });
        if (!course) throw notFound("course_not_found", "Cursul nu există");
        const opensAt = changes.enrollmentOpensAt ?? course.enrollmentOpensAt;
        const closesAt = changes.enrollmentClosesAt ?? course.enrollmentClosesAt;
        if (new Date(closesAt) <= new Date(opensAt)) {
          throw badRequest("validation_failed", "Închiderea înscrierilor trebuie să fie după deschidere", { field: "enrollmentClosesAt" });
        }
        if (changes.capacity !== undefined && changes.capacity < course.activeCount) {
          throw conflict("capacity_below_active", `Capacitatea nu poate fi mai mică decât cei ${course.activeCount} studenți înscriși`);
        }
        const grew = changes.capacity !== undefined && changes.capacity > course.capacity;
        await course.update(changes, { transaction });
        const promoted = grew ? await enrollments.promoteWaitlist(course.id, now, transaction) : [];
        await course.reload({ transaction });
        return { course: toCourseDto(course.get({ plain: true }), now), promotedEnrollmentIds: promoted };
      })).catch((error) => {
        if (error instanceof UniqueConstraintError) throw conflict("course_code_taken", "Există deja un curs cu acest cod");
        throw error;
      });
      if (result.promotedEnrollmentIds.length > 0 && notifier) notifier.dispatchSoon();
      return result;
    },

    async report(now) {
      const courses = await Course.findAll({ attributes: LIST_ATTRIBUTES, raw: true });
      const counts = await Enrollment.findAll({
        attributes: ["courseId", "status", [fn("COUNT", col("id")), "count"]],
        group: ["courseId", "status"],
        raw: true,
      });
      const byCourse = new Map();
      for (const row of counts) {
        const entry = byCourse.get(row.courseId) ?? { active: 0, waitlisted: 0, cancelled: 0 };
        entry[row.status] = Number(row.count);
        byCourse.set(row.courseId, entry);
      }
      const rows = courses.map((course) => {
        const entry = byCourse.get(course.id) ?? { active: 0, waitlisted: 0, cancelled: 0 };
        return {
          id: course.id,
          code: course.code,
          title: course.title,
          department: course.department,
          capacity: course.capacity,
          active: entry.active,
          waitlisted: entry.waitlisted,
          cancelled: entry.cancelled,
          fillRate: course.capacity === 0 ? 0 : Math.round((entry.active / course.capacity) * 1000) / 10,
          isOpen: isWithinWindow(course, now),
        };
      }).sort((a, b) => b.fillRate - a.fillRate || a.code.localeCompare(b.code));
      const notifications = await Notification.findAll({ attributes: ["status", [fn("COUNT", col("id")), "count"]], group: ["status"], raw: true });
      const totals = rows.reduce((sum, row) => ({
        courses: sum.courses + 1,
        capacity: sum.capacity + row.capacity,
        active: sum.active + row.active,
        waitlisted: sum.waitlisted + row.waitlisted,
        cancelled: sum.cancelled + row.cancelled,
      }), { courses: 0, capacity: 0, active: 0, waitlisted: 0, cancelled: 0 });
      return {
        totals,
        notifications: Object.fromEntries(notifications.map((row) => [row.status, Number(row.count)])),
        courses: rows,
      };
    },
  };
}
