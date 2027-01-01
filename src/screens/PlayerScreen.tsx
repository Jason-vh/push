import { Link } from "wouter";
import { Avatar } from "@/components/Avatar";
import { CalloutRow, shortName } from "@/components/CalloutRow";
import { RatingSparkline } from "@/components/RatingSparkline";
import { SessionRow } from "@/components/SessionRow";
import { displayRating } from "@/lib/elo";
import { dateFromKey } from "@/lib/keenDays";
import {
  bestTeammate,
  currentStreak,
  opponentRecords,
  partnerRecords,
  playerResults,
  rankPlayers,
  ratingHistory,
  statsFor,
  summarizeSession,
  toughestOpponent,
  type PairRecord,
} from "@/lib/ratings";
import { useToday } from "@/lib/useToday";
import { NotFoundScreen } from "@/screens/NotFoundScreen";
import { sessionDate } from "@/sync/applyEdit";
import { useData } from "@/sync/react";
import {
  REGULAR_SESSIONS,
  REGULAR_WINDOW_MONTHS,
  activeUsers,
  matchesBySession,
  orderedMatches,
  ratings,
  regularPlayerIds,
  sessionsByDate,
  usersById as usersByIdOf,
} from "@/sync/selectors";

const PAIRS_SHOWN = 3;
const FORM_LENGTH = 10;
const SESSIONS_SHOWN = 5;

export function PlayerScreen({ id }: { id: string }) {
  const data = useData();
  const today = useToday();
  const usersById = usersByIdOf(data);
  const player = usersById.get(id);
  if (!player) return <NotFoundScreen />;

  const isMe = player.id === data.me.id;
  const matches = orderedMatches(data);
  const sessionMatches = matchesBySession(data);
  const regulars = regularPlayerIds(data);
  const { stats, byMatch } = ratings(data);
  const attended = sessionsByDate(data).filter(
    (session) => sessionDate(session) <= today && session.playerIds.includes(player.id),
  );
  const sessions = attended.slice(0, SESSIONS_SHOWN);
  const sessionCount = attended.length;
  const lastPlayedOn = sessions[0] ? sessionDate(sessions[0]) : null;

  const playerStats = statsFor(stats, player.id);
  const isRegular = regulars.has(player.id);
  const rank = isRegular
    ? (rankPlayers(
        activeUsers(data).filter((user) => regulars.has(user.id)),
        stats,
      ).find((entry) => entry.id === player.id)?.rank ?? null)
    : null;

  const results = playerResults(matches, player.id);
  const history = ratingHistory(matches, byMatch, player.id);
  const streak = currentStreak(results);
  const played = playerStats.wins + playerStats.losses;
  const winRate = played === 0 ? 0 : Math.round((playerStats.wins * 100) / played);

  const teammate = bestTeammate(matches, player.id, regulars);
  const opponent = toughestOpponent(matches, player.id, regulars);
  const partners = partnerRecords(matches, player.id, regulars).slice(0, PAIRS_SHOWN);
  const opponents = opponentRecords(matches, player.id, regulars).slice(0, PAIRS_SHOWN);

  return (
    <main className="shell">
      <header className="profile-head">
        <Avatar name={player.name} size={54} />
        <div style={{ minWidth: 0 }}>
          <h1 className="profile-name">{player.name}</h1>
          <div className="profile-sub">
            {playedSummary({ isMe, name: player.name, played, sessionCount, lastPlayedOn })}
          </div>
        </div>
      </header>

      <div className="rating-hero" style={{ marginBottom: 14 }}>
        <div className="hero-body">
          <div className="hero-label">{isMe ? "YOUR RATING" : "RATING"}</div>
          <div className="hero-rating">{displayRating(playerStats.rating)}</div>
        </div>
        <div className="hero-rank">{rank ? `Rank #${rank}` : "Unranked"}</div>
      </div>

      {isRegular ? null : (
        <p className="profile-note">
          {isMe ? "You" : "They"}&apos;ll show on the leaderboard after playing {REGULAR_SESSIONS}{" "}
          sessions within {REGULAR_WINDOW_MONTHS} months.
        </p>
      )}

      <div className="stat-grid">
        <StatTile label="Won" value={String(playerStats.wins)} tone="positive" />
        <StatTile label="Lost" value={String(playerStats.losses)} tone="negative" />
        <StatTile label="Win rate" value={`${winRate}%`} />
        <StatTile
          label="Streak"
          value={streak === 0 ? "–" : `${streak > 0 ? "W" : "L"}${Math.abs(streak)}`}
          tone={streak > 0 ? "positive" : streak < 0 ? "negative" : undefined}
        />
      </div>

      <section className="card-panel">
        <div className="panel-head">
          <h2>Rating over time</h2>
          <span className="panel-note">
            {played === 0 ? "No matches yet" : `${played} matches`}
          </span>
        </div>
        <RatingSparkline values={history} label={`${player.name}'s rating over time`} />
        {results.length > 0 ? (
          <div className="form-row">
            <span className="form-label">FORM</span>
            <span className="form-pips">
              {results.slice(-FORM_LENGTH).map((won, index) => (
                <span key={index} className={`form-pip ${won ? "win" : "loss"}`} />
              ))}
            </span>
          </div>
        ) : null}
      </section>

      {teammate || opponent ? (
        <div className="callout-card" style={{ marginTop: 14 }}>
          {teammate ? (
            <CalloutRow
              title="Best teammate"
              record={teammate}
              name={usersById.get(teammate.otherUserId)?.name ?? null}
              tone="positive"
              href={`/players/${teammate.otherUserId}`}
            />
          ) : null}
          {teammate && opponent ? <div className="callout-sep" /> : null}
          {opponent ? (
            <CalloutRow
              title="Toughest opponent"
              record={opponent}
              name={usersById.get(opponent.otherUserId)?.name ?? null}
              tone="negative"
              href={`/players/${opponent.otherUserId}`}
            />
          ) : null}
        </div>
      ) : null}

      {partners.length > 0 ? (
        <PairPanel title="Plays best with" records={partners} usersById={usersById} />
      ) : null}
      {opponents.length > 0 ? (
        <PairPanel title="Beats most often" records={opponents} usersById={usersById} />
      ) : null}

      <section style={{ marginTop: 22 }}>
        <div className="section-head">
          <h2>Recent sessions</h2>
        </div>
        {sessions.length === 0 ? (
          <div className="empty">No sessions yet.</div>
        ) : (
          <div className="session-list">
            {sessions.map((session) => {
              const summary = summarizeSession(
                sessionMatches.get(session.id) ?? [],
                byMatch,
                player.id,
              );
              return (
                <SessionRow
                  key={session.id}
                  href={`/sessions/${session.id}`}
                  date={sessionDate(session)}
                  venue={session.venue}
                  results={summary}
                  delta={summary.delta}
                />
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

function countOf(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function playedSummary({
  isMe,
  name,
  played,
  sessionCount,
  lastPlayedOn,
}: {
  isMe: boolean;
  name: string;
  played: number;
  sessionCount: number;
  lastPlayedOn: string | null;
}) {
  const firstName = name.trim().split(/\s+/)[0];
  if (played === 0 && sessionCount === 0) {
    return isMe ? "You haven't played yet" : `${firstName} hasn't played yet`;
  }
  const subject = isMe ? "You've" : `${firstName} has`;
  const summary = `${subject} played ${countOf(played, "match", "matches")} over ${countOf(sessionCount, "session", "sessions")}`;
  if (!lastPlayedOn) return summary;
  return `${summary}, last playing ${formatDate(lastPlayedOn)}`;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    dateFromKey(date),
  );
}

function StatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative";
}) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className={`stat-value${tone ? ` ${tone}` : ""}`}>{value}</div>
    </div>
  );
}

function PairPanel({
  title,
  records,
  usersById,
}: {
  title: string;
  records: PairRecord[];
  usersById: Map<string, { id: string; name: string }>;
}) {
  return (
    <section className="card-panel">
      <div className="panel-head">
        <h2>{title}</h2>
      </div>
      {records.map((record) => {
        const other = usersById.get(record.otherUserId);
        return (
          <Link
            className="pair-row"
            key={record.otherUserId}
            href={`/players/${record.otherUserId}`}
          >
            <Avatar name={other?.name ?? "?"} size={28} />
            <div style={{ minWidth: 0 }}>
              <div className="pair-name">{other ? shortName(other.name) : "Unknown"}</div>
              <div className="lb-wl">
                <span className="w">{record.wins}W</span>
                <span className="sep"> · </span>
                <span className="l">{record.losses}L</span>
              </div>
            </div>
            <div className="pair-rate">{record.winRate}%</div>
          </Link>
        );
      })}
    </section>
  );
}
