import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toQuery } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorState, Loading, Pagination, StatusBadge } from "../components/Feedback.jsx";
import { SeatBar } from "../components/Seats.jsx";
import { windowLabel } from "../format.js";
import { useResource } from "../useResource.js";

const SORT_OPTIONS = [
  ["title", "Titlu"],
  ["code", "Cod"],
  ["seatsLeft", "Locuri libere"],
  ["credits", "Credite"],
  ["enrollmentClosesAt", "Termen de înscriere"],
];

export default function CatalogPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get("q") ?? "",
    department: params.get("department") ?? "",
    openOnly: params.get("openOnly") === "true",
    sort: params.get("sort") ?? "title",
    order: params.get("order") ?? "asc",
    page: Number(params.get("page") ?? 1),
  };
  const [search, setSearch] = useState(filters.q);
  useEffect(() => setSearch(filters.q), [filters.q]);

  const courses = useResource(`/courses${toQuery({ ...filters, pageSize: 12 })}`);
  const departments = useResource("/departments");

  function change(next) {
    const merged = { ...filters, page: 1, ...next };
    setParams(toQuery(merged).slice(1));
  }

  return (
    <section>
      <header className="page__header">
        <h1>Cursuri opționale</h1>
        {user.role === "admin" && <Link className="button" to="/admin/cursuri/nou">Adaugă un curs</Link>}
      </header>

      <form className="filters" onSubmit={(event) => { event.preventDefault(); change({ q: search.trim() }); }}>
        <label className="field field--grow">
          Caută după titlu sau cod
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="de exemplu: baze de date" />
        </label>
        <label className="field">
          Departament
          <select value={filters.department} onChange={(event) => change({ department: event.target.value })}>
            <option value="">Toate</option>
            {(departments.data?.data ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          Ordonează după
          <select value={`${filters.sort}:${filters.order}`} onChange={(event) => {
            const [sort, order] = event.target.value.split(":");
            change({ sort, order });
          }}>
            {SORT_OPTIONS.flatMap(([value, label]) => [
              <option key={`${value}:asc`} value={`${value}:asc`}>{label}, crescător</option>,
              <option key={`${value}:desc`} value={`${value}:desc`}>{label}, descrescător</option>,
            ])}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={filters.openOnly} onChange={(event) => change({ openOnly: event.target.checked })} />
          Doar cu înscrieri deschise
        </label>
        <button type="submit" className="button button--quiet">Caută</button>
      </form>

      {courses.status === "loading" && <Loading label="Se încarcă cursurile" />}
      {courses.status === "error" && <ErrorState error={courses.error} onRetry={courses.reload} />}
      {courses.status === "ready" && (
        <>
          <p className="muted result-count">{courses.data.page.total} {courses.data.page.total === 1 ? "curs găsit" : "cursuri găsite"}</p>
          {courses.data.data.length === 0 ? (
            <div className="empty">
              <p>Niciun curs nu se potrivește filtrelor.</p>
              <button type="button" className="button button--quiet" onClick={() => setParams("")}>Șterge filtrele</button>
            </div>
          ) : (
            <ul className="course-list">
              {courses.data.data.map((course) => (
                <li key={course.id} className="course-row">
                  <div className="course-row__main">
                    <span className="course-row__code">{course.code}</span>
                    <Link to={`/cursuri/${course.id}`} className="course-row__title">{course.title}</Link>
                    <span className="muted">{course.department}, {course.credits} credite</span>
                  </div>
                  <div className="course-row__window">
                    <span className={course.isOpen ? "window window--open" : "window"}>{windowLabel(course)}</span>
                    {course.myEnrollment && <StatusBadge status={course.myEnrollment.status} />}
                  </div>
                  <SeatBar capacity={course.capacity} activeCount={course.activeCount} />
                </li>
              ))}
            </ul>
          )}
          <Pagination page={courses.data.page.page} totalPages={courses.data.page.totalPages} onChange={(page) => change({ page })} />
        </>
      )}
    </section>
  );
}
