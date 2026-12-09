import { useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../api.js";
import { ErrorState, Loading, StatusBadge } from "../components/Feedback.jsx";
import { formatDate, formatDateTime } from "../format.js";
import { useResource } from "../useResource.js";

export default function MyEnrollmentsPage() {
  const enrollments = useResource("/me/enrollments");
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);

  async function cancel(enrollment) {
    setPending(enrollment.id);
    setError(null);
    try {
      await request(`/enrollments/${enrollment.id}`, { method: "PATCH", body: { status: "cancelled" } });
      enrollments.reload();
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(null);
    }
  }

  return (
    <section>
      <header className="page__header">
        <h1>Înscrierile mele</h1>
      </header>
      {error && <p className="notice notice--error" role="alert">{error.message}</p>}
      {enrollments.status === "loading" && !enrollments.data && <Loading label="Se încarcă înscrierile" />}
      {enrollments.status === "error" && <ErrorState error={enrollments.error} onRetry={enrollments.reload} />}
      {enrollments.data && (enrollments.data.data.length === 0 ? (
        <div className="empty">
          <p>Nu ești înscris la niciun curs încă.</p>
          <Link className="button" to="/cursuri?openOnly=true">Vezi cursurile deschise</Link>
        </div>
      ) : (
        <ul className="course-list">
          {enrollments.data.data.map((enrollment) => (
            <li key={enrollment.id} className="course-row">
              <div className="course-row__main">
                <span className="course-row__code">{enrollment.course.code}</span>
                <Link className="course-row__title" to={`/cursuri/${enrollment.course.id}`}>{enrollment.course.title}</Link>
                <span className="muted">Ultima schimbare: {formatDateTime(enrollment.statusChangedAt)}</span>
              </div>
              <div className="course-row__window">
                <StatusBadge status={enrollment.status} position={enrollment.waitlistPosition} />
                {enrollment.status !== "cancelled" && <span className="muted">Anulare posibilă până pe {formatDate(enrollment.course.enrollmentClosesAt)}</span>}
              </div>
              <div>
                {enrollment.status !== "cancelled" && (
                  <button type="button" className="button button--quiet" disabled={pending === enrollment.id} onClick={() => cancel(enrollment)}>
                    {pending === enrollment.id ? "Se anulează…" : "Anulează"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}
