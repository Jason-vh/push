import { dateFromKey } from "@/lib/keenDays";
import { winnerFromScore, type MatchInputPayload } from "@/lib/matchInput";
import type { Edit, QueuedEdit, Snapshot, SyncSession } from "@/sync/protocol";

/** The day a session is on, as "YYYY-MM-DD". */
export function sessionDate(session: { playedAt: string }) {
  return session.playedAt.slice(0, 10);
}

function updateSession(
  snapshot: Snapshot,
  sessionId: string,
  update: (session: SyncSession) => SyncSession,
): Snapshot {
  return {
    ...snapshot,
    sessions: snapshot.sessions.map((session) =>
      session.id === sessionId ? update(session) : session,
    ),
  };
}

function matchFields(match: MatchInputPayload) {
  return { ...match, winnerTeam: winnerFromScore(match.teamAScore, match.teamBScore) };
}

/**
 * What the data looks like once the server accepts the edit. Applying an edit that's already in the
 * snapshot changes nothing, and neither does one that no longer makes sense: the server will reject it.
 */
export function applyEdit(snapshot: Snapshot, edit: Edit): Snapshot {
  const me = snapshot.me.id;

  switch (edit.type) {
    case "setKeen": {
      const isMine = (entry: { userId: string; date: string }) =>
        entry.userId === me && entry.date === edit.date;
      if (!edit.keen) {
        return {
          ...snapshot,
          availabilities: snapshot.availabilities.filter((entry) => !isMine(entry)),
        };
      }
      if (snapshot.availabilities.some(isMine)) return snapshot;
      return {
        ...snapshot,
        availabilities: [...snapshot.availabilities, { userId: me, date: edit.date, note: null }],
      };
    }

    case "setKeenNote":
      return {
        ...snapshot,
        availabilities: snapshot.availabilities.map((entry) =>
          entry.userId === me && entry.date === edit.date
            ? { ...entry, note: edit.note || null }
            : entry,
        ),
      };

    case "bookSession": {
      const isTaken = snapshot.sessions.some(
        (session) => session.id === edit.sessionId || sessionDate(session) === edit.date,
      );
      if (isTaken) return snapshot;
      const keen = snapshot.availabilities.filter((entry) => entry.date === edit.date);
      return {
        ...snapshot,
        sessions: [
          ...snapshot.sessions,
          {
            id: edit.sessionId,
            playedAt: dateFromKey(edit.date).toISOString(),
            createdAt: new Date().toISOString(),
            venue: edit.venue,
            startTime: edit.startTime,
            durationMinutes: edit.durationMinutes,
            court: edit.court || null,
            createdById: me,
            playerIds: [...new Set([me, ...keen.map((entry) => entry.userId)])],
          },
        ],
      };
    }

    case "updateSession":
      return updateSession(snapshot, edit.sessionId, (session) => ({
        ...session,
        ...(edit.date !== undefined ? { playedAt: dateFromKey(edit.date).toISOString() } : {}),
        ...(edit.venue !== undefined ? { venue: edit.venue || null } : {}),
        ...(edit.startTime !== undefined ? { startTime: edit.startTime } : {}),
        ...(edit.durationMinutes !== undefined ? { durationMinutes: edit.durationMinutes } : {}),
        ...(edit.court !== undefined ? { court: edit.court || null } : {}),
      }));

    case "setSessionPlayer":
      return updateSession(snapshot, edit.sessionId, (session) => {
        if (session.playerIds.includes(edit.userId) === edit.playing) return session;
        return {
          ...session,
          playerIds: edit.playing
            ? [...session.playerIds, edit.userId]
            : session.playerIds.filter((id) => id !== edit.userId),
        };
      });

    case "deleteSession":
      return {
        ...snapshot,
        sessions: snapshot.sessions.filter((session) => session.id !== edit.sessionId),
        matches: snapshot.matches.filter((match) => match.sessionId !== edit.sessionId),
      };

    case "logMatch": {
      if (!snapshot.sessions.some((session) => session.id === edit.sessionId)) return snapshot;
      if (snapshot.matches.some((match) => match.id === edit.matchId)) return snapshot;
      const indexes = snapshot.matches
        .filter((match) => match.sessionId === edit.sessionId)
        .map((match) => match.orderIndex);
      return {
        ...snapshot,
        matches: [
          ...snapshot.matches,
          {
            id: edit.matchId,
            sessionId: edit.sessionId,
            orderIndex: Math.max(0, ...indexes) + 1,
            ...matchFields(edit.match),
          },
        ],
      };
    }

    case "updateMatch":
      return {
        ...snapshot,
        matches: snapshot.matches.map((match) =>
          match.id === edit.matchId ? { ...match, ...matchFields(edit.match) } : match,
        ),
      };

    case "deleteMatch":
      return {
        ...snapshot,
        matches: snapshot.matches.filter((match) => match.id !== edit.matchId),
      };
  }
}

/** What to show: the server's data with the edits it hasn't confirmed yet on top. */
export function applyEdits(snapshot: Snapshot, edits: QueuedEdit[]): Snapshot {
  return edits.reduce((current, { edit }) => applyEdit(current, edit), snapshot);
}
