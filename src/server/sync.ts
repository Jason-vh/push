import { Prisma, Team } from "@prisma/client";
import { z } from "zod";
import { announceChange } from "@/server/changes";
import { prisma } from "@/server/db";
import { scheduleInvites } from "@/server/invites/sync";
import { addDays, dateFromKey, keyFromDate, todayKey } from "@/lib/keenDays";
import { winnerFromScore, type MatchInputPayload } from "@/lib/matchInput";
import {
  SNAPSHOT_FORMAT,
  editSchema,
  type Edit,
  type EditResult,
  type Snapshot,
  type SyncResponse,
  type syncRequestSchema,
} from "@/sync/protocol";

type Tx = Prisma.TransactionClient;
type User = { id: string; email: string | null };

/** An edit that can't be applied any more. The person who made it gets to see the message. */
class EditError extends Error {}

const SESSION_GONE = "That session no longer exists.";
const MATCH_GONE = "That match no longer exists.";

// Unique constraint, foreign key and missing record: sending the same edit again won't help.
const PERMANENT_PRISMA_ERRORS = new Set(["P2002", "P2003", "P2025"]);

/**
 * Makes writers of synced data take turns, so each one's checks still hold when it writes. Taking this
 * lock first also keeps the version triggers from deadlocking.
 */
export async function lockSync(tx: Tx) {
  await tx.$queryRaw`SELECT "version" FROM "SyncState" FOR UPDATE`;
}

async function assertDayOpen(tx: Tx, date: string) {
  if (date < todayKey()) throw new EditError("That day has already passed.");
  const session = await tx.gameSession.findFirst({
    where: {
      deletedAt: null,
      playedAt: { gte: dateFromKey(date), lt: dateFromKey(addDays(date, 1)) },
    },
    select: { id: true },
  });
  if (session) throw new EditError("That day is already booked.");
}

async function assertSession(tx: Tx, id: string) {
  const session = await tx.gameSession.findFirst({
    where: { id, deletedAt: null },
    select: { id: true },
  });
  if (!session) throw new EditError(SESSION_GONE);
}

function playersOf(match: {
  teamAPlayer1Id: string;
  teamAPlayer2Id: string;
  teamBPlayer1Id: string;
  teamBPlayer2Id: string;
}) {
  return [match.teamAPlayer1Id, match.teamAPlayer2Id, match.teamBPlayer1Id, match.teamBPlayer2Id];
}

async function matchData(tx: Tx, sessionId: string, match: MatchInputPayload) {
  const playerIds = new Set(playersOf(match));
  if (playerIds.size !== 4) throw new EditError("A match must have four distinct players.");
  const attending = await tx.sessionPlayer.count({
    where: { sessionId, userId: { in: [...playerIds] } },
  });
  if (attending !== playerIds.size) {
    throw new EditError("Someone in that match is no longer part of the session.");
  }
  const winner = winnerFromScore(match.teamAScore, match.teamBScore);
  return { ...match, winnerTeam: winner === "A" ? Team.A : Team.B };
}

/** Makes the change, and returns the session whose calendar invites it affects. */
async function applyEdit(tx: Tx, user: User, edit: Edit): Promise<string | null> {
  switch (edit.type) {
    case "setKeen": {
      await assertDayOpen(tx, edit.date);
      const date = dateFromKey(edit.date);
      if (edit.keen) {
        await tx.availability.upsert({
          where: { userId_date: { userId: user.id, date } },
          create: { userId: user.id, date },
          update: {},
        });
      } else {
        await tx.availability.deleteMany({ where: { userId: user.id, date } });
      }
      return null;
    }

    case "setKeenNote":
      await assertDayOpen(tx, edit.date);
      await tx.availability.updateMany({
        where: { userId: user.id, date: dateFromKey(edit.date) },
        data: { note: edit.note || null },
      });
      return null;

    case "bookSession": {
      await assertDayOpen(tx, edit.date);
      const keen = await tx.availability.findMany({
        where: { date: dateFromKey(edit.date) },
        orderBy: { createdAt: "asc" },
        select: { userId: true },
      });
      const playerIds = new Set([user.id, ...keen.map((availability) => availability.userId)]);
      await tx.gameSession.create({
        data: {
          id: edit.sessionId,
          playedAt: dateFromKey(edit.date),
          venue: edit.venue,
          startTime: edit.startTime,
          durationMinutes: edit.durationMinutes,
          court: edit.court || null,
          createdById: user.id,
          players: { create: [...playerIds].map((userId) => ({ userId })) },
        },
      });
      return edit.sessionId;
    }

    case "updateSession": {
      const { type: _type, sessionId, date, ...details } = edit;
      await assertSession(tx, sessionId);
      await tx.gameSession.update({
        where: { id: sessionId },
        data: {
          ...details,
          ...(date !== undefined ? { playedAt: dateFromKey(date) } : {}),
          ...(details.venue !== undefined ? { venue: details.venue || null } : {}),
          ...(details.court !== undefined ? { court: details.court || null } : {}),
        },
      });
      return sessionId;
    }

    case "setSessionPlayer": {
      const { sessionId, userId } = edit;
      await assertSession(tx, sessionId);
      if (edit.playing) {
        await tx.sessionPlayer.upsert({
          where: { sessionId_userId: { sessionId, userId } },
          create: { sessionId, userId },
          update: {},
        });
        return sessionId;
      }
      const matches = await tx.match.findMany({ where: { sessionId } });
      if (matches.some((match) => playersOf(match).includes(userId))) {
        throw new EditError("You can't remove a player who has already played a match.");
      }
      await tx.sessionPlayer.deleteMany({ where: { sessionId, userId } });
      return sessionId;
    }

    case "deleteSession": {
      await assertSession(tx, edit.sessionId);
      if ((await tx.match.count({ where: { sessionId: edit.sessionId } })) > 0) {
        throw new EditError("Only empty sessions can be deleted.");
      }
      await tx.gameSession.update({
        where: { id: edit.sessionId },
        data: { deletedAt: new Date() },
      });
      return edit.sessionId;
    }

    case "logMatch": {
      await assertSession(tx, edit.sessionId);
      const data = await matchData(tx, edit.sessionId, edit.match);
      const last = await tx.match.aggregate({
        where: { sessionId: edit.sessionId },
        _max: { orderIndex: true },
      });
      await tx.match.create({
        data: {
          ...data,
          id: edit.matchId,
          sessionId: edit.sessionId,
          orderIndex: (last._max.orderIndex ?? 0) + 1,
        },
      });
      return null;
    }

    case "updateMatch": {
      await assertSession(tx, edit.sessionId);
      const data = await matchData(tx, edit.sessionId, edit.match);
      const { count } = await tx.match.updateMany({
        where: { id: edit.matchId, sessionId: edit.sessionId },
        data,
      });
      if (count === 0) throw new EditError(MATCH_GONE);
      return null;
    }

    case "deleteMatch": {
      const { count } = await tx.match.deleteMany({
        where: { id: edit.matchId, sessionId: edit.sessionId },
      });
      if (count === 0) throw new EditError(MATCH_GONE);
      return null;
    }
  }
}

/** Applies an edit once, however often it's sent. Throws only when trying again could help. */
async function applyOnce(user: User, id: string, input: unknown): Promise<EditResult> {
  try {
    const edit = editSchema.parse(input);
    const sessionId = await prisma.$transaction(async (tx) => {
      await lockSync(tx);
      if (await tx.appliedEdit.findUnique({ where: { id } })) return null;
      const affected = await applyEdit(tx, user, edit);
      await tx.appliedEdit.create({ data: { id, userId: user.id } });
      return affected;
    });
    if (sessionId) scheduleInvites([sessionId]);
    return { id, error: null };
  } catch (error) {
    if (error instanceof EditError) return { id, error: error.message };
    if (error instanceof z.ZodError) {
      return { id, error: error.issues[0]?.message ?? "Something about it wasn't valid." };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      PERMANENT_PRISMA_ERRORS.has(error.code)
    ) {
      console.error("Rejected an edit", input, error);
      return { id, error: "Something it refers to has changed." };
    }
    throw error;
  }
}

async function loadSnapshot(userId: string, since: number | null): Promise<Snapshot | null> {
  return prisma.$transaction(
    async (tx) => {
      const { version } = await tx.syncState.findUniqueOrThrow({ where: { id: 1 } });
      if (version === since) return null;

      const me = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, email: true },
      });
      const users = await tx.user.findMany({
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, name: true, active: true },
      });
      const sessions = await tx.gameSession.findMany({
        where: { deletedAt: null },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          playedAt: true,
          createdAt: true,
          venue: true,
          startTime: true,
          durationMinutes: true,
          court: true,
          createdById: true,
          players: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { userId: true } },
        },
      });
      const matches = await tx.match.findMany({
        where: { session: { deletedAt: null } },
        orderBy: { orderIndex: "asc" },
        omit: { createdAt: true, updatedAt: true },
      });
      const availabilities = await tx.availability.findMany({
        where: { date: { gte: dateFromKey(todayKey()) } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { userId: true, date: true, note: true },
      });

      return {
        version,
        me,
        users,
        sessions: sessions.map(({ players, ...session }) => ({
          ...session,
          playedAt: session.playedAt.toISOString(),
          createdAt: session.createdAt.toISOString(),
          playerIds: players.map((player) => player.userId),
        })),
        matches,
        availabilities: availabilities.map((entry) => ({
          ...entry,
          date: keyFromDate(entry.date),
        })),
      };
    },
    // One consistent picture, so the version always matches the data next to it.
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

export async function sync(
  user: User,
  request: Pick<z.infer<typeof syncRequestSchema>, "since" | "edits">,
): Promise<SyncResponse> {
  const results: EditResult[] = [];
  for (const { id, edit } of request.edits) results.push(await applyOnce(user, id, edit));
  if (results.some((result) => result.error === null)) announceChange();
  return {
    format: SNAPSHOT_FORMAT,
    results,
    snapshot: await loadSnapshot(user.id, request.since),
  };
}
