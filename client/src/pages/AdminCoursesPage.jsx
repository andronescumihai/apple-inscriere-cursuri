import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../api.js";
import { ErrorState, Loading } from "../components/Feedback.jsx";
import { SeatBar } from "../components/Seats.jsx";
import { useResource } from "../useResource.js";

export default function AdminCoursesPage() {
  const report = useResource("/reports/courses");
  const [filter, setFilter] = useState("");
  const [retry, setRetry] = useState({ busy: false, result: null, error: null });

  const rows = useMemo(() => {
    const all = report.data?.data.courses ?? [];
    const needle = filter.trim().toLowerCase();
    return needle ? all.filter((row) => `${row.code} ${row.title} ${row.department}`.toLowerCase().includes(needle)) : all;
  }, [report.data, filter]);

  async function retryNotifications() {
    setRetry({ busy: true, result: null, error: null });
    try {
      const payload = await request("/notifications/retry", { method: "POST" });
      setRetry({ busy: false, result: payload.data, error: null });
      report.reload();
    } catch (error) {
      setRetry({ busy: false, result: null, error });
    }
  }

  if (report.status === "loading" && !report.data) return <Loading label="Se încarcă raportul" />;
  if (report.status === "error") return <ErrorState error={report.error} onRetry={report.reload} />;
  const { totals, notifications } = report.data.data;

  return (
    <section>
      <header className="page__header">
        <h1>Administrare cursuri</h1>
        <Link className="button" to="/admin/cursuri/nou">Adaugă un curs</Link>
      </header>

      <dl className="totals">
        <div><dt>Cursuri</dt><dd>{totals.courses}</dd></div>
        <div><dt>Locuri ocupate</dt><dd>{totals.active} din {totals.capacity}</dd></div>
        <div><dt>Pe liste de așteptare</dt><dd>{totals.waitlisted}</dd></div>
        <div><dt>Anulări</dt><dd>{totals.cancelled}</dd></div>
        <div>
          <dt>Notificări</dt>
          <dd>{notifications.sent ?? 0} trimise, {notifications.failed ?? 0} eșuate</dd>
          {(notifications.failed ?? 0) > 0 && (
            <button type="button" className="button button--quiet" disabled={retry.busy} onClick={retryNotifications}>Retrimite notificările eșuate</button>
          )}
        </div>
      </dl>
      {retry.result && <p className="notice notice--ok" role="status">Retrimitere terminată: {retry.result.sent} trimise, {retry.result.failed} eșuate.</p>}
      {retry.error && <p className="notice notice--error" role="alert">{retry.error.message}</p>}

      <label className="field">
        Filtrează raportul
        <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="cod, titlu sau departament" />
      </label>

      <div className="table-wrap">
        <table className="report">
          <thead>
            <tr><th scope="col">Curs</th><th scope="col">Ocupare</th><th scope="col">Așteptare</th><th scope="col">Anulări</th><th scope="col">Înscrieri</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link to={`/admin/cursuri/${row.id}`}><strong>{row.code}</strong> {row.title}</Link>
                  <div className="muted">{row.department}</div>
                </td>
                <td><SeatBar capacity={row.capacity} activeCount={row.active} /></td>
                <td>{row.waitlisted}</td>
                <td>{row.cancelled}</td>
                <td>{row.isOpen ? "deschise" : "închise"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
