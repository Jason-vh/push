import { Link } from "wouter";
import { formatDate } from "@/lib/keenDays";

export function SessionRow({
  href,
  date,
  venue,
  results,
  delta,
}: {
  href: string;
  date: string;
  venue: string | null;
  results: { won: number; lost: number; total: number };
  delta: number;
}) {
  return (
    <Link className="session-row" href={href}>
      <div className="session-date">
        <span className="dow">{formatDate(date, { weekday: "short" }).toUpperCase()}</span>
        <span className="day">{formatDate(date, { day: "numeric" })}</span>
      </div>
      <div style={{ minWidth: 0 }}>
        <div className="session-meta-line">
          {results.total} {results.total === 1 ? "game" : "games"}
          {results.won + results.lost > 0 ? (
            <>
              {" · "}
              <span className="w">{results.won}W</span>
              <span className="sep"> · </span>
              <span className="l">{results.lost}L</span>
            </>
          ) : null}
        </div>
        {venue ? <div className="session-venue">{venue}</div> : null}
      </div>
      <DeltaPill value={delta} />
    </Link>
  );
}

export function DeltaPill({ value }: { value: number }) {
  const direction = value > 0 ? "up" : value < 0 ? "down" : "flat";
  const abs = Math.abs(value);
  return (
    <span className={`delta-pill ${direction}`}>
      {direction === "flat" ? (
        <svg width="9" height="9" viewBox="0 0 10 10" fill="currentColor" aria-hidden>
          <rect x="2" y="4.3" width="6" height="1.4" rx="0.7" />
        </svg>
      ) : (
        <svg width="9" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden>
          <path d="M5 1.5L9 6.5H1L5 1.5Z" />
        </svg>
      )}
      {direction === "flat" ? "0" : abs}
    </span>
  );
}
