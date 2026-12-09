import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { request } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorState, Loading, StatusBadge } from "../components/Feedback.jsx";
import { SeatGrid } from "../components/Seats.jsx";
import { formatDateTime, windowLabel } from "../format.js";
import { useResource } from "../useResource.js";

export default function CourseDetailPage() {
  const { courseId } = useParams();
  const { user } = useAuth();
  const course = useResource(`/courses/${courseId}`);
  const [action, setAction] = useState({ busy: false, error: null, message: null, justJoined: false });

  async function run(work, message, justJoined = false) {
    setAction({ busy: true, error: null, message: null, justJoined: false });
    try {
      await work();
      setAction({ busy: false, error: null, message, justJoined });
      course.reload();
    } catch (error) {
      setAction({ busy: false, error, message: null, justJoined: false });
      course.reload();
    }
  }

  if (course.status === "loading" && !course.data) return <Loading label="Se încarcă detaliile cursului" />;
  if (course.status === "error") return <ErrorState error={course.error} onRetry={course.reload} />;
  const data = course.data.data;
  const mine = data.myEnrollment;

  async function enroll() {
    const payload = await request(`/courses/${data.id}/enrollments`, { method: "POST" });
    return payload.data;
  }

  return (
    <article className="course-detail">
      <Link to="/cursuri" className="back">Înapoi la cursuri</Link>
      <header className="course-detail__header">
        <span className="course-row__code">{data.code}</span>
        <h1>{data.title}</h1>
        <p className="muted">{data.department}, {data.credits} credite</p>
      </header>

      <div className="course-detail__body">
        <section className="course-detail__info">
          <p>{data.description || "Cursul nu are încă o descriere."}</p>
          <dl className="facts">
            <div><dt>Perioada de înscriere</dt><dd>{formatDateTime(data.enrollmentOpensAt)} – {formatDateTime(data.enrollmentClosesAt)}</dd></div>
            <div><dt>Stare</dt><dd>{windowLabel(data)}</dd></div>
            <div><dt>Locuri ocupate</dt><dd>{data.activeCount} din {data.capacity}</dd></div>
            <div><dt>Pe lista de așteptare</dt><dd>{data.waitlistCount}</dd></div>
          </dl>
        </section>

        <section className="course-detail__seats" aria-labelledby="seats-title">
          <h2 id="seats-title">Locuri</h2>
          <SeatGrid capacity={data.capacity} activeCount={data.activeCount} highlightLast={action.justJoined && mine?.status === "active"} />

          {user.role === "student" && (
            <div className="actions">
              {mine && <p>Situația ta: <StatusBadge status={mine.status} position={mine.waitlistPosition} /></p>}
              {!mine && (
                <button
                  type="button"
                  className="button"
                  disabled={action.busy || !data.isOpen}
                  onClick={() => run(enroll, data.seatsLeft > 0 ? "Te-ai înscris la curs." : "Cursul e plin, așa că ai intrat pe lista de așteptare.", true)}
                >
                  {data.seatsLeft > 0 ? "Înscrie-te" : "Intră pe lista de așteptare"}
                </button>
              )}
              {mine && (
                <button
                  type="button"
                  className="button button--danger"
                  disabled={action.busy || !data.isOpen}
                  onClick={() => run(() => request(`/enrollments/${mine.id}`, { method: "PATCH", body: { status: "cancelled" } }), "Înscrierea a fost anulată.")}
                >
                  {mine.status === "active" ? "Renunță la loc" : "Ieși de pe lista de așteptare"}
                </button>
              )}
              {!data.isOpen && <p className="muted">Înscrierile și anulările sunt posibile doar cât timp perioada de înscriere e deschisă.</p>}
            </div>
          )}
          {user.role === "admin" && (
            <div className="actions">
              <Link className="button" to={`/admin/cursuri/${data.id}`}>Editează cursul și vezi lista studenților</Link>
            </div>
          )}
          {action.message && <p className="notice notice--ok" role="status">{action.message}</p>}
          {action.error && <p className="notice notice--error" role="alert">{action.error.message}</p>}
        </section>
      </div>
    </article>
  );
}
