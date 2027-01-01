import { emptyDay, type KeenDay } from "@/lib/keenDays";
import { computeRatings, type RatingsResult } from "@/lib/ratings";
import { sessionDate } from "@/sync/applyEdit";
import type { Snapshot, SyncMatch, SyncSession, SyncUser } from "@/sync/protocol";

export const REGULAR_SESSIONS = 3;
export const REGULAR_WINDOW_MONTHS = 6;
const VENUE_SUGGESTION_COUNT = 2;

/** Snapshots never change in place, so what's worked out from one holds for as long as it's around. */
function perSnapshot<T>(compute: (data: Snapshot) => T) {
  const cache = new WeakMap<Snapshot, T>();
  return (data: Snapshot) => {
    let value = cache.get(data);
    if (value === undefined) {
      value = compute(data);
      cache.set(data, value);
    }
    return value;
  };
}

function byTime(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export const usersById = perSnapshot(
  (data): Map<string, SyncUser> => new Map(data.users.map((user) => [user.id, user])),
);

export const activeUsers = perSnapshot((data) => data.users.filter((user) => user.active));

/** Each session's matches in the order they were played. */
export const matchesBySession = perSnapshot((data) => {
  const bySession = new Map<string, SyncMatch[]>();
  for (const match of data.matches) {
    const matches = bySession.get(match.sessionId);
    if (matches) matches.push(match);
    else bySession.set(match.sessionId, [match]);
  }
  for (const matches of bySession.values()) matches.sort((a, b) => a.orderIndex - b.orderIndex);
  return bySession;
});

/** Every match in the order ratings are worked out in. */
export const orderedMatches = perSnapshot((data) => {
  const sessions = new Map(data.sessions.map((session) => [session.id, session]));
  return data.matches
    .filter((match) => sessions.has(match.sessionId))
    .map((match) => ({ match, session: sessions.get(match.sessionId)! }))
    .sort(
      (a, b) =>
        byTime(a.session.playedAt, b.session.playedAt) ||
        a.match.orderIndex - b.match.orderIndex ||
        byTime(a.session.createdAt, b.session.createdAt),
    )
    .map(({ match }) => match);
});

export const ratings = perSnapshot((data): RatingsResult => computeRatings(orderedMatches(data)));

/**
 * Ids of players who play often enough to show on the leaderboard and in stats. It's about how often rather
 * than how recently, so regulars stay through a break and one-off guests never show up.
 */
export function regularPlayerIds(data: Snapshot, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - REGULAR_WINDOW_MONTHS);
  const since = cutoff.toISOString();

  const sessionCounts = new Map<string, number>();
  for (const session of data.sessions) {
    if (session.playedAt < since) continue;
    const matches = matchesBySession(data).get(session.id) ?? [];
    const playerIds = new Set(
      matches.flatMap((match) => [
        match.teamAPlayer1Id,
        match.teamAPlayer2Id,
        match.teamBPlayer1Id,
        match.teamBPlayer2Id,
      ]),
    );
    for (const id of playerIds) sessionCounts.set(id, (sessionCounts.get(id) ?? 0) + 1);
  }
  return new Set(
    [...sessionCounts].filter(([, count]) => count >= REGULAR_SESSIONS).map(([id]) => id),
  );
}

/** Newest first. */
export const sessionsByDate = perSnapshot((data): SyncSession[] =>
  [...data.sessions].sort(
    (a, b) => byTime(b.playedAt, a.playedAt) || byTime(b.createdAt, a.createdAt),
  ),
);

export function keenDays(data: Snapshot, fromDate: string): KeenDay[] {
  const nameOf = (userId: string) => usersById(data).get(userId)?.name ?? "Unknown";
  const days = new Map<string, KeenDay>();
  const dayFor = (date: string) => {
    let day = days.get(date);
    if (!day) {
      day = emptyDay(date);
      days.set(date, day);
    }
    return day;
  };

  for (const { userId, date, note } of data.availabilities) {
    if (date >= fromDate) dayFor(date).keen.push({ userId, name: nameOf(userId), note });
  }
  for (const session of data.sessions) {
    const date = sessionDate(session);
    if (date < fromDate) continue;
    dayFor(date).session ??= {
      id: session.id,
      venue: session.venue,
      startTime: session.startTime,
      durationMinutes: session.durationMinutes,
      court: session.court,
      createdById: session.createdById,
      createdByName: nameOf(session.createdById),
      players: session.playerIds.map((userId) => ({ userId, name: nameOf(userId) })),
    };
  }
  return [...days.values()];
}

/** The most used venues, under the name last used for each. */
export const venueSuggestions = perSnapshot((data) => {
  const venues = new Map<string, { name: string; count: number; lastUsed: string }>();
  for (const session of data.sessions) {
    const name = session.venue?.trim();
    if (!name) continue;
    const key = name.toLowerCase().replace(/\s+/g, " ");
    const existing = venues.get(key);
    if (!existing) {
      venues.set(key, { name, count: 1, lastUsed: session.playedAt });
      continue;
    }
    existing.count += 1;
    if (session.playedAt > existing.lastUsed) {
      existing.name = name;
      existing.lastUsed = session.playedAt;
    }
  }

  return [...venues.values()]
    .sort((a, b) => b.count - a.count || byTime(b.lastUsed, a.lastUsed))
    .slice(0, VENUE_SUGGESTION_COUNT)
    .map((venue) => venue.name);
});
