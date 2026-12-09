import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { request } from "../api.js";
import { ErrorState, Loading, StatusBadge } from "../components/Feedback.jsx";
import { toInputDateTime } from "../format.js";
import { useResource } from "../useResource.js";

const EMPTY = { code: "", title: "", department: "", description: "", credits: 5, capacity: 30, enrollmentOpensAt: "", enrollmentClosesAt: "" };

function toForm(course) {
  return {
    code: course.code,
    title: course.title,
    department: course.department,
    description: course.description,
    credits: course.credits,
    capacity: course.capacity,
    enrollmentOpensAt: toInputDateTime(course.enrollmentOpensAt),
    enrollmentClosesAt: toInputDateTime(course.enrollmentClosesAt),
  };
}

function toPayload(form) {
  return {
    ...form,
    credits: Number(form.credits),
    capacity: Number(form.capacity),
    enrollmentOpensAt: form.enrollmentOpensAt ? new Date(form.enrollmentOpensAt).toISOString() : "",
    enrollmentClosesAt: form.enrollmentClosesAt ? new Date(form.enrollmentClosesAt).toISOString() : "",
  };
}

function Roster({ courseId, version }) {
  const roster = useResource(`/courses/${courseId}/enrollments`);
  const { reload } = roster;
  useEffect(() => {
    if (version > 0) reload();
  }, [version, reload]);
  if (roster.status === "loading" && !roster.data) return <Loading label="Se încarcă lista studenților" />;
  if (roster.status === "error") return <ErrorState error={roster.error} onRetry={roster.reload} />;
  const items = roster.data.data;
  if (items.length === 0) return <p className="muted">Niciun student înscris sau în așteptare.</p>;
  return (
    <ol className="roster">
      {items.map((item) => (
        <li key={item.id}>
          <span className="roster__who">{item.student.fullName}<span className="muted">{item.student.email}</span></span>
          <StatusBadge status={item.status} position={item.waitlistPosition} />
        </li>
      ))}
    </ol>
  );
}

export default function AdminCourseFormPage() {
  const { courseId } = useParams();
  const editing = Boolean(courseId);
  const navigate = useNavigate();
  const course = useResource(editing ? `/courses/${courseId}` : null);
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState({ busy: false, error: null, message: null });
  const [rosterVersion, setRosterVersion] = useState(0);

  useEffect(() => {
    if (course.data) setForm(toForm(course.data.data));
  }, [course.data]);

  if (editing && course.status === "loading" && !course.data) return <Loading label="Se încarcă cursul" />;
  if (editing && course.status === "error") return <ErrorState error={course.error} onRetry={course.reload} />;

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const fieldError = (field) => (state.error?.details?.field === field ? state.error.message : null);

  async function handleSubmit(event) {
    event.preventDefault();
    setState({ busy: true, error: null, message: null });
    try {
      if (editing) {
        const payload = await request(`/courses/${courseId}`, { method: "PATCH", body: toPayload(form) });
        const promoted = payload.meta.promotedEnrollmentIds.length;
        setState({ busy: false, error: null, message: promoted > 0 ? `Modificări salvate. ${promoted} studenți au primit loc de pe lista de așteptare.` : "Modificări salvate." });
        setRosterVersion((value) => value + 1);
        course.reload();
      } else {
        const payload = await request("/courses", { method: "POST", body: toPayload(form) });
        navigate(`/admin/cursuri/${payload.data.id}`, { replace: true });
      }
    } catch (error) {
      setState({ busy: false, error, message: null });
    }
  }

  const fields = [
    ["code", "Cod (ex. TW101)", "text"],
    ["title", "Titlu", "text"],
    ["department", "Departament", "text"],
    ["credits", "Credite", "number"],
    ["capacity", "Capacitate (locuri)", "number"],
    ["enrollmentOpensAt", "Înscrierile se deschid", "datetime-local"],
    ["enrollmentClosesAt", "Înscrierile se închid", "datetime-local"],
  ];

  return (
    <section>
      <Link to="/admin/cursuri" className="back">Înapoi la administrare</Link>
      <header className="page__header">
        <h1>{editing ? `Editează ${course.data?.data.code ?? "cursul"}` : "Curs nou"}</h1>
      </header>
      <div className="admin-layout">
        <form className="course-form" onSubmit={handleSubmit} noValidate>
          {fields.map(([field, label, type]) => (
            <label key={field} className="field">
              {label}
              <input type={type} value={form[field]} onChange={update(field)} aria-invalid={Boolean(fieldError(field))} min={type === "number" ? 0 : undefined} />
              {fieldError(field) && <small className="field__error">{fieldError(field)}</small>}
            </label>
          ))}
          <label className="field field--wide">
            Descriere
            <textarea rows={4} value={form.description} onChange={update("description")} />
          </label>
          {state.error && !state.error.details && <p className="notice notice--error" role="alert">{state.error.message}</p>}
          {state.message && <p className="notice notice--ok" role="status">{state.message}</p>}
          <button className="button" type="submit" disabled={state.busy}>{editing ? "Salvează modificările" : "Creează cursul"}</button>
        </form>
        {editing && (
          <aside className="roster-panel">
            <h2>Studenți</h2>
            <p className="muted">{course.data.data.activeCount} din {course.data.data.capacity} locuri ocupate, {course.data.data.waitlistCount} în așteptare.</p>
            <Roster courseId={courseId} version={rosterVersion} />
          </aside>
        )}
      </div>
    </section>
  );
}
