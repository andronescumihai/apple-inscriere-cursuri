const dateFormat = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFormat = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const formatDate = (value) => dateFormat.format(new Date(value));
export const formatDateTime = (value) => dateTimeFormat.format(new Date(value));

export function windowLabel(course, now = new Date()) {
  if (course.isOpen) return `Înscrieri deschise până pe ${formatDate(course.enrollmentClosesAt)}`;
  if (new Date(course.enrollmentOpensAt) > now) return `Înscrierile se deschid pe ${formatDate(course.enrollmentOpensAt)}`;
  return `Înscrieri închise din ${formatDate(course.enrollmentClosesAt)}`;
}

export const STATUS_LABELS = {
  active: "Înscris",
  waitlisted: "Pe lista de așteptare",
  cancelled: "Anulat",
};

export function toInputDateTime(value) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
