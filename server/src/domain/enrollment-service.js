import { Op, QueryTypes, UniqueConstraintError } from "sequelize";
import { conflict, notFound } from "./errors.js";
import { canTransition, EnrollmentStatus, isWithinWindow, OPEN_STATUSES } from "./enrollment-states.js";

const RESERVE_SEAT_SQL = "UPDATE Courses SET activeCount = activeCount + 1 WHERE id = ? AND activeCount < capacity";
const RELEASE_SEAT_SQL = "UPDATE Courses SET activeCount = activeCount - 1 WHERE id = ? AND activeCount > 0";

function isDuplicateOpenEnrollment(error) {
  return error instanceof UniqueConstraintError && /UNIQUE/i.test(error.parent?.message ?? "");
}

export function toEnrollmentDto(enrollment, extra = {}) {
  return {
    id: enrollment.id,
    courseId: enrollment.courseId,
    studentId: enrollment.studentId,
    status: enrollment.status,
    createdAt: new Date(enrollment.createdAt).toISOString(),
    statusChangedAt: new Date(enrollment.statusChangedAt).toISOString(),
    ...extra,
  };
}

export function createEnrollmentService(db, { notifier } = {}) {
  const { sequelize, Course, Enrollment, Notification, User } = db;

  async function reserveSeat(courseId, transaction) {
    const [, changes] = await sequelize.query(RESERVE_SEAT_SQL, { replacements: [courseId], transaction, type: QueryTypes.UPDATE });
    return changes === 1;
  }

  async function releaseSeat(courseId, transaction) {
    await sequelize.query(RELEASE_SEAT_SQL, { replacements: [courseId], transaction, type: QueryTypes.UPDATE });
  }

  async function waitlistPosition(enrollment, transaction) {
    if (enrollment.status !== EnrollmentStatus.WAITLISTED) return null;
    return Enrollment.count({
      where: { courseId: enrollment.courseId, status: EnrollmentStatus.WAITLISTED, id: { [Op.lte]: enrollment.id } },
      transaction,
    });
  }

  async function promoteWaitlist(courseId, now, transaction) {
    const promoted = [];
    for (;;) {
      const next = await Enrollment.findOne({
        where: { courseId, status: EnrollmentStatus.WAITLISTED },
        order: [["id", "ASC"]],
        transaction,
      });
      if (!next) break;
      if (!(await reserveSeat(courseId, transaction))) break;
      await next.update({ status: EnrollmentStatus.ACTIVE, statusChangedAt: now }, { transaction });
      await Notification.create({
        type: "waitlist_promotion",
        idempotencyKey: `promotion-${next.id}`,
        enrollmentId: next.id,
        userId: next.studentId,
      }, { transaction });
      promoted.push(next.id);
    }
    return promoted;
  }

  function afterWrite(promoted) {
    if (promoted.length > 0 && notifier) notifier.dispatchSoon();
  }

  return {
    promoteWaitlist,

    async enroll({ studentId, courseId, now }) {
      try {
        return await db.serializeWrite(() => sequelize.transaction(async (transaction) => {
          const course = await Course.findByPk(courseId, { transaction });
          if (!course) throw notFound("course_not_found", "Cursul nu există");
          if (!isWithinWindow(course, now)) throw conflict("enrollment_window_closed", "Înscrierile pentru acest curs nu sunt deschise acum");
          const existing = await Enrollment.findOne({
            where: { studentId, courseId, status: { [Op.in]: OPEN_STATUSES } },
            transaction,
          });
          if (existing) throw conflict("already_enrolled", "Ești deja înscris sau pe lista de așteptare la acest curs");
          const status = (await reserveSeat(courseId, transaction)) ? EnrollmentStatus.ACTIVE : EnrollmentStatus.WAITLISTED;
          const enrollment = await Enrollment.create({ studentId, courseId, status, statusChangedAt: now }, { transaction });
          return toEnrollmentDto(enrollment, { waitlistPosition: await waitlistPosition(enrollment, transaction) });
        }));
      } catch (error) {
        if (isDuplicateOpenEnrollment(error)) throw conflict("already_enrolled", "Ești deja înscris sau pe lista de așteptare la acest curs");
        throw error;
      }
    },

    async cancel({ enrollmentId, actor, now }) {
      const result = await db.serializeWrite(() => sequelize.transaction(async (transaction) => {
        const enrollment = await Enrollment.findByPk(enrollmentId, { transaction });
        const visible = enrollment && (actor.role === "admin" || enrollment.studentId === actor.id);
        if (!visible) throw notFound("enrollment_not_found", "Înscrierea nu există");
        if (!canTransition(enrollment.status, EnrollmentStatus.CANCELLED)) {
          throw conflict("invalid_transition", "Înscrierea este deja anulată");
        }
        const course = await Course.findByPk(enrollment.courseId, { transaction });
        if (actor.role !== "admin" && !isWithinWindow(course, now)) {
          throw conflict("enrollment_window_closed", "Anularea nu mai este posibilă după închiderea înscrierilor");
        }
        const wasActive = enrollment.status === EnrollmentStatus.ACTIVE;
        await enrollment.update({ status: EnrollmentStatus.CANCELLED, statusChangedAt: now }, { transaction });
        let promoted = [];
        if (wasActive) {
          await releaseSeat(enrollment.courseId, transaction);
          promoted = await promoteWaitlist(enrollment.courseId, now, transaction);
        }
        return { enrollment: toEnrollmentDto(enrollment, { waitlistPosition: null }), promotedEnrollmentIds: promoted };
      }));
      afterWrite(result.promotedEnrollmentIds);
      return result;
    },

    async listForStudent(studentId) {
      const enrollments = await Enrollment.findAll({
        where: { studentId },
        include: [{ model: Course, as: "course", attributes: ["id", "code", "title", "department", "credits", "enrollmentOpensAt", "enrollmentClosesAt"] }],
        order: [["id", "DESC"]],
      });
      const items = [];
      for (const enrollment of enrollments) {
        items.push(toEnrollmentDto(enrollment, {
          waitlistPosition: await waitlistPosition(enrollment),
          course: enrollment.course.get({ plain: true }),
        }));
      }
      return items;
    },

    async roster(courseId) {
      const course = await Course.findByPk(courseId, { attributes: ["id"] });
      if (!course) throw notFound("course_not_found", "Cursul nu există");
      const enrollments = await Enrollment.findAll({
        where: { courseId, status: { [Op.in]: OPEN_STATUSES } },
        include: [{ model: User, as: "student", attributes: ["id", "fullName", "email"] }],
        order: [["status", "ASC"], ["id", "ASC"]],
      });
      let position = 0;
      return enrollments.map((enrollment) => {
        const isWaitlisted = enrollment.status === EnrollmentStatus.WAITLISTED;
        if (isWaitlisted) position += 1;
        return toEnrollmentDto(enrollment, {
          waitlistPosition: isWaitlisted ? position : null,
          student: enrollment.student.get({ plain: true }),
        });
      });
    },
  };
}
