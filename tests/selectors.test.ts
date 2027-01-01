import { expect, test } from "vitest";
import type { Snapshot } from "@/sync/protocol";
import { regularPlayerIds } from "@/sync/selectors";

const NOW = new Date("2027-01-01T12:00:00Z");

/** One session per entry, with a match between its first four players. */
function snapshotOf(sessions: Array<{ date: string; players: string[] }>): Snapshot {
  return {
    version: 1,
    me: { id: "ann", email: null },
    users: [],
    sessions: sessions.map(({ date, players }, index) => ({
      id: `s${index}`,
      playedAt: `${date}T00:00:00.000Z`,
      createdAt: `${date}T00:00:00.000Z`,
      venue: null,
      startTime: null,
      durationMinutes: null,
      court: null,
      createdById: "ann",
      playerIds: players,
    })),
    matches: sessions.map(({ players }, index) => ({
      id: `m${index}`,
      sessionId: `s${index}`,
      orderIndex: 1,
      teamAPlayer1Id: players[0],
      teamAPlayer2Id: players[1],
      teamBPlayer1Id: players[2],
      teamBPlayer2Id: players[3],
      teamAScore: 6,
      teamBScore: 3,
      winnerTeam: "A" as const,
    })),
    availabilities: [],
  };
}

test("regulars stay through a break, and guests and lapsed players don't show", () => {
  const data = snapshotOf([
    { date: "2026-03-01", players: ["ann", "bo", "cy", "lapsed"] },
    { date: "2026-06-20", players: ["ann", "bo", "cy", "lapsed"] },
    { date: "2026-08-01", players: ["ann", "bo", "cy", "lapsed"] },
    { date: "2026-09-01", players: ["ann", "bo", "cy", "guest"] },
    { date: "2026-10-01", players: ["ann", "bo", "cy", "di", "watcher"] },
    { date: "2026-12-30", players: ["di", "bo", "guest", "other", "watcher"] },
    { date: "2026-12-31", players: ["di", "bo", "other", "another", "watcher"] },
  ]);
  expect(regularPlayerIds(data, NOW)).toEqual(new Set(["ann", "bo", "cy", "di"]));
});
