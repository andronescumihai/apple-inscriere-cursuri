export const EnrollmentStatus = Object.freeze({
  ACTIVE: "active",
  WAITLISTED: "waitlisted",
  CANCELLED: "cancelled",
});

export const OPEN_STATUSES = Object.freeze([EnrollmentStatus.ACTIVE, EnrollmentStatus.WAITLISTED]);

const allowedTransitions = Object.freeze({
  [EnrollmentStatus.WAITLISTED]: Object.freeze([EnrollmentStatus.ACTIVE, EnrollmentStatus.CANCELLED]),
  [EnrollmentStatus.ACTIVE]: Object.freeze([EnrollmentStatus.CANCELLED]),
  [EnrollmentStatus.CANCELLED]: Object.freeze([]),
});

export function canTransition(from, to) {
  const targets = allowedTransitions[from];
  return Array.isArray(targets) && targets.includes(to);
}

export function isWithinWindow(course, now) {
  const time = now.getTime();
  return new Date(course.enrollmentOpensAt).getTime() <= time && time <= new Date(course.enrollmentClosesAt).getTime();
}
