import { Link } from "wouter";
import { Avatar } from "@/components/Avatar";
import { CalloutRow } from "@/components/CalloutRow";
import { SessionRow } from "@/components/SessionRow";
import { UpcomingGames } from "@/components/UpcomingGames";
import { displayRating } from "@/lib/elo";
import {
  bestTeammate,
  rankPlayers,
  statsFor,
  summarizeSession,
  toughestOpponent,
} from "@/lib/ratings";
import { useToday } from "@/lib/useToday";
import { sessionDate } from "@/sync/applyEdit";
import { useData } from "@/sync/react";
import {
  activeUsers,
  matchesBySession,
  orderedMatches,
  ratings,
  regularPlayerIds,
  sessionsByDate,
  usersById,
} from "@/sync/selectors";

const UPCOMING_GAMES_SHOWN = 3;
const SESSIONS_SHOWN = 5;

export function HomeScreen() {
  const data = useData();
  const today = useToday();
  const userId = data.me.id;
  const users = usersById(data);
  const matches = orderedMatches(data);
  const sessionMatches = matchesBySession(data);
  const regulars = regularPlayerIds(data);
  const { stats, byMatch } = ratings(data);

  // Today's session moves from upcoming to history once a match is logged.
  const isHistory = (session: (typeof data.sessions)[number]) =>
    sessionDate(session) < today || sessionMatches.has(session.id);
  const recentSessions = sessionsByDate(data).filter(isHistory).slice(0, SESSIONS_SHOWN);
  const upcomingGames = data.sessions
    .filter((session) => !isHistory(session) && session.playerIds.includes(userId))
    .sort(
      (a, b) =>
        a.playedAt.localeCompare(b.playedAt) ||
        // Sessions without a time come last.
        (a.startTime ?? "~").localeCompare(b.startTime ?? "~"),
    )
    .slice(0, UPCOMING_GAMES_SHOWN);

  // Only regulars are on the board; you always stay on your own.
  const ranked = activeUsers(data).filter((user) => regulars.has(user.id) || user.id === userId);
  const leaderboard = rankPlayers(ranked, stats).map((entry) => ({
    ...entry,
    isMe: entry.id === userId,
  }));

  const currentStats = statsFor(stats, userId);
  const currentRank = leaderboard.find((entry) => entry.isMe)?.rank ?? null;

  const teammate = bestTeammate(matches, userId, regulars);
  const opponent = toughestOpponent(matches, userId, regulars);

  return (
    <main className="shell">
      <RatingHero rating={currentStats.rating} rank={currentRank} />

      <Leaderboard entries={leaderboard} />

      {teammate || opponent ? (
        <div className="callout-card" style={{ marginTop: 14 }}>
          {teammate ? (
            <CalloutRow
              title="Best teammate"
              record={teammate}
              name={users.get(teammate.otherUserId)?.name ?? null}
              tone="positive"
              href={`/players/${teammate.otherUserId}`}
            />
          ) : null}
          {teammate && opponent ? <div className="callout-sep" /> : null}
          {opponent ? (
            <CalloutRow
              title="Toughest opponent"
              record={opponent}
              name={users.get(opponent.otherUserId)?.name ?? null}
              tone="negative"
              href={`/players/${opponent.otherUserId}`}
            />
          ) : null}
        </div>
      ) : null}

      <UpcomingGames
        games={upcomingGames.map((game) => ({
          ...game,
          date: sessionDate(game),
          players: game.playerIds.flatMap((id) => users.get(id) ?? []),
        }))}
      />

      <section style={{ marginTop: 22 }}>
        <div className="section-head">
          <h2>History</h2>
        </div>

        {recentSessions.length === 0 ? (
          <div className="empty">No sessions played yet. Book one from the calendar.</div>
        ) : (
          <div className="session-list">
            {recentSessions.map((session) => {
              const summary = summarizeSession(
                sessionMatches.get(session.id) ?? [],
                byMatch,
                userId,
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

function RatingHero({ rating, rank }: { rating: number; rank: number | null }) {
  return (
    <div className="rating-hero" style={{ marginBottom: 14 }}>
      <svg className="ball-seam" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="ballPanel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6c8845" />
            <stop offset="100%" stopColor="#5a7338" />
          </linearGradient>
        </defs>
        <path d="M250,0 C220,30 220,90 250,120 L400,120 L400,0 Z" fill="url(#ballPanel)" />
      </svg>
      <div className="hero-body">
        <div className="hero-label">YOUR RATING</div>
        <div className="hero-rating">{displayRating(rating)}</div>
      </div>
      <div className="hero-rank">{rank ? `Rank #${rank}` : "Unranked"}</div>
    </div>
  );
}

type LeaderboardEntry = {
  id: string;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  isMe: boolean;
  rank: number;
};

function Leaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <div className="leaderboard">
      <h2>Leaderboard</h2>
      {entries.length === 0 ? (
        <div className="empty" style={{ marginBottom: 12 }}>
          No players yet. Create a session.
        </div>
      ) : null}
      {entries.map((entry, index) => (
        <Link className="lb-row" key={entry.id} href={`/players/${entry.id}`}>
          <div className="lb-rank">
            {index > 0 && entries[index - 1].rank === entry.rank ? "" : entry.rank}
          </div>
          <Avatar name={entry.name} size={28} />
          <div style={{ minWidth: 0 }}>
            <div className="lb-name">{entry.isMe ? "You" : entry.name}</div>
            <div className="lb-wl">
              <span className="w">{entry.wins}W</span>
              <span className="sep"> · </span>
              <span className="l">{entry.losses}L</span>
            </div>
          </div>
          <div className="lb-rating">{displayRating(entry.rating)}</div>
        </Link>
      ))}
    </div>
  );
}
