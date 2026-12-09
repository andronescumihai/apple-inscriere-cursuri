export function SeatBar({ capacity, activeCount }) {
  const ratio = capacity === 0 ? 1 : activeCount / capacity;
  const seatsLeft = capacity - activeCount;
  const tone = seatsLeft === 0 ? "full" : ratio >= 0.85 ? "tight" : "free";
  return (
    <div className={`seat-bar seat-bar--${tone}`}>
      <div className="seat-bar__track" aria-hidden="true">
        <div className="seat-bar__fill" style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <span className="seat-bar__label">
        {seatsLeft === 0 ? "Niciun loc liber" : `${seatsLeft} ${seatsLeft === 1 ? "loc liber" : "locuri libere"}`}
        <span className="muted"> din {capacity}</span>
      </span>
    </div>
  );
}

export function SeatGrid({ capacity, activeCount, highlightLast = false }) {
  const seats = Array.from({ length: capacity }, (_, index) => index < activeCount);
  return (
    <figure className="seat-grid">
      <div className="seat-grid__seats" role="img" aria-label={`${activeCount} din ${capacity} locuri ocupate`}>
        {seats.map((taken, index) => (
          <span
            key={index}
            className={`seat${taken ? " seat--taken" : ""}${highlightLast && index === activeCount - 1 ? " seat--mine" : ""}`}
          />
        ))}
      </div>
      <figcaption className="seat-grid__legend">
        <span><span className="seat seat--taken" aria-hidden="true" /> ocupat</span>
        <span><span className="seat" aria-hidden="true" /> liber</span>
      </figcaption>
    </figure>
  );
}
