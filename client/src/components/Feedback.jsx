import { STATUS_LABELS } from "../format.js";

export function Loading({ label = "Se încarcă" }) {
  return (
    <p className="loading" role="status">
      <span className="loading__dot" aria-hidden="true" />
      {label}…
    </p>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="notice notice--error" role="alert">
      <p>{error.message}</p>
      {onRetry && <button type="button" className="button button--quiet" onClick={onRetry}>Reîncearcă</button>}
    </div>
  );
}

export function StatusBadge({ status, position }) {
  return (
    <span className={`badge badge--${status}`}>
      {STATUS_LABELS[status] ?? status}
      {status === "waitlisted" && position ? `, locul ${position}` : ""}
    </span>
  );
}

export function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagini">
      <button type="button" className="button button--quiet" disabled={page <= 1} onClick={() => onChange(page - 1)}>Înapoi</button>
      <span>Pagina {page} din {totalPages}</span>
      <button type="button" className="button button--quiet" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Înainte</button>
    </nav>
  );
}
