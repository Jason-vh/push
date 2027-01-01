import type { ViewerResult } from "@/components/MatchCard";
import { SessionHeader } from "@/components/SessionHeader";
import { SessionMatches, type SessionMatchEntry } from "@/components/SessionMatches";
import { SessionRatings, SessionStandings, YourSession } from "@/components/SessionStats";
import { dateFromKey, formatDate } from "@/lib/keenDays";
import {
  personalSession,
  ratingChange,
  sessionStandings,
  type SessionMatch,
} from "@/lib/sessionStats";
import { useToday } from "@/lib/useToday";
import { NotFoundScreen } from "@/screens/NotFoundScreen";
import { sessionDate } from "@/sync/applyEdit";
import { useData } from "@/sync/react";
import {
  activeUsers,
  matchesBySession,
  ratings,
  usersById,
  venueSuggestions,
} from "@/sync/selectors";

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name);
}

export function SessionScreen({ id }: { id: string }) {
  const data = useData();
  const today = useToday();
  const session = data.sessions.find((candidate) => candidate.id === id);
  if (!session) return <NotFoundScreen />;

  const userId = data.me.id;
  const users = usersById(data);
  const playerFor = (playerId: string) => {
    const player = users.get(playerId);
    return { id: playerId, name: player?.name ?? "Unknown" };
  };
  const matches = matchesBySession(data).get(session.id) ?? [];
  const { stats, byMatch } = ratings(data);

  const sessionMatches: SessionMatch[] = matches.map((match) => ({
    id: match.id,
    winnerTeam: match.winnerTeam,
    teamAScore: match.teamAScore,
    teamBScore: match.teamBScore,
    teamAPlayerIds: [match.teamAPlayer1Id, match.teamAPlayer2Id],
    teamBPlayerIds: [match.teamBPlayer1Id, match.teamBPlayer2Id],
  }));
  const playedIds = new Set(
    sessionMatches.flatMap((match) => [...match.teamAPlayerIds, ...match.teamBPlayerIds]),
  );
  const attendees = session.playerIds.map(playerFor).sort(byName);
  const playersById = new Map(
    [...session.playerIds, ...playedIds].map((playerId) => [playerId, playerFor(playerId)]),
  );
  const isAttending = playersById.has(userId);

  const entries: SessionMatchEntry[] = matches
    .map((match, index) => {
      let viewerResult: ViewerResult = null;
      if (isAttending) {
        const change = ratingChange(byMatch, match.id, userId);
        viewerResult = change ? { played: true, delta: change.delta } : { played: false };
      }
      return {
        gameNumber: index + 1,
        viewerResult,
        match: {
          id: match.id,
          winnerTeam: match.winnerTeam,
          teamAScore: match.teamAScore,
          teamBScore: match.teamBScore,
          teamAPlayer1: playerFor(match.teamAPlayer1Id),
          teamAPlayer2: playerFor(match.teamAPlayer2Id),
          teamBPlayer1: playerFor(match.teamBPlayer1Id),
          teamBPlayer2: playerFor(match.teamBPlayer2Id),
        },
      };
    })
    .reverse();

  const date = sessionDate(session);
  const mine = personalSession(userId, sessionMatches, byMatch);
  const hasMatches = sessionMatches.length > 0;
  const currentRatings = new Map(
    attendees.map((player) => [player.id, stats.get(player.id)?.rating ?? 0]),
  );

  return (
    <main className="shell">
      <SessionHeader
        session={{
          id: session.id,
          date,
          startTime: session.startTime,
          durationMinutes: session.durationMinutes,
          venue: session.venue,
          court: session.court,
          playerIds: attendees.map((player) => player.id),
          hasMatches,
        }}
        title={formatDate(date, { weekday: "short", day: "numeric", month: "short" })}
        whenLabel={whenLabel(date, today)}
        knownUsers={[...activeUsers(data)].sort(byName)}
        lockedUserIds={[...playedIds]}
        venueSuggestions={venueSuggestions(data)}
      />

      {hasMatches ? (
        <>
          {mine ? <YourSession stats={mine} /> : null}
          <SessionStandings
            rows={sessionStandings(
              attendees.map((player) => player.id),
              sessionMatches,
              byMatch,
            )}
            playersById={playersById}
            userId={userId}
          />
        </>
      ) : (
        <>
          <div className="session-art">
            <img src="/kit-strip.webp" alt="" width={720} height={180} />
          </div>
          {attendees.length > 0 ? (
            <SessionRatings players={attendees} ratings={currentRatings} userId={userId} />
          ) : null}
        </>
      )}

      <SessionMatches
        sessionId={session.id}
        attendees={attendees}
        entries={entries}
        userId={userId}
      />
    </main>
  );
}

function whenLabel(date: string, today: string) {
  const days = Math.round(
    (dateFromKey(date).getTime() - dateFromKey(today).getTime()) / 86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1) return `In ${days} days`;
  return null;
}
