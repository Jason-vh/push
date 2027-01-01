import { randomUUID } from "node:crypto";
import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/server/db";
import { addDays, dateFromKey, todayKey } from "@/lib/keenDays";
import { sync } from "@/server/sync";
import { applyEdits } from "@/sync/applyEdit";
import type { Edit, Snapshot } from "@/sync/protocol";

const DAY = addDays(todayKey(), 3);
const SCORE = { teamAScore: 6, teamBScore: 3 };

let users: Array<{ id: string; email: string | null }>;

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE "User", "GameSession" CASCADE`;
  users = [];
  for (const name of ["Ann", "Bo", "Cy", "Di", "Ed"]) {
    users.push(await prisma.user.create({ data: { name, email: `${name}@example.com` } }));
  }
});

async function send(user: { id: string; email: string | null }, ...edits: Edit[]) {
  const { results } = await sync(user, {
    since: null,
    edits: edits.map((edit) => ({ id: randomUUID(), edit })),
  });
  return results.map((result) => result.error);
}

async function snapshotFor(user: { id: string; email: string | null }) {
  return (await sync(user, { since: null, edits: [] })).snapshot!;
}

function booking(sessionId: string, date = DAY): Edit {
  return {
    type: "bookSession",
    sessionId,
    date,
    venue: "Padel City",
    startTime: "19:30",
    durationMinutes: 90,
    court: null,
  };
}

function matchOf(players: Array<{ id: string }>, score = SCORE) {
  const [a, b, c, d] = players.map((player) => player.id);
  return { teamAPlayer1Id: a, teamAPlayer2Id: b, teamBPlayer1Id: c, teamBPlayer2Id: d, ...score };
}

async function bookedForFour() {
  const sessionId = randomUUID();
  for (const user of users.slice(0, 4)) {
    await send(user, { type: "setKeen", date: DAY, keen: true });
  }
  expect(await send(users[0], booking(sessionId))).toEqual([null]);
  return sessionId;
}

function withoutTimes({ version: _version, sessions, ...rest }: Snapshot) {
  return { ...rest, sessions: sessions.map(({ createdAt: _createdAt, ...session }) => session) };
}

test("a device shows the same result as the server for every kind of edit", async () => {
  const [ann, bo, cy, di, ed] = users;
  for (const user of [bo, cy, di]) await send(user, { type: "setKeen", date: DAY, keen: true });
  const before = await snapshotFor(ann);

  const sessionId = randomUUID();
  const [first, second] = [randomUUID(), randomUUID()];
  const edits: Edit[] = [
    { type: "setKeen", date: addDays(DAY, 1), keen: true },
    { type: "setKeenNote", date: addDays(DAY, 1), note: "after 19:00" },
    { type: "setKeen", date: addDays(DAY, 2), keen: true },
    { type: "setKeen", date: addDays(DAY, 2), keen: false },
    booking(sessionId),
    { type: "updateSession", sessionId, court: "4", startTime: "20:00", date: addDays(DAY, 5) },
    { type: "setSessionPlayer", sessionId, userId: ed.id, playing: true },
    { type: "logMatch", sessionId, matchId: first, match: matchOf([ann, bo, cy, di]) },
    { type: "logMatch", sessionId, matchId: second, match: matchOf([ann, cy, bo, di]) },
    {
      type: "updateMatch",
      sessionId,
      matchId: first,
      match: matchOf([ann, bo, cy, di], { teamAScore: 2, teamBScore: 6 }),
    },
    { type: "deleteMatch", sessionId, matchId: second },
    { type: "setSessionPlayer", sessionId, userId: ed.id, playing: false },
    booking(randomUUID(), addDays(DAY, 9)),
  ];
  const queue = edits.map((edit) => ({ id: randomUUID(), edit }));

  const { results, snapshot } = await sync(ann, { since: before.version, edits: queue });

  expect(results.map((result) => result.error)).toEqual(edits.map(() => null));
  expect(withoutTimes(applyEdits(before, queue))).toEqual(withoutTimes(snapshot!));
  // A device can get a snapshot that already includes edits it still has in its queue.
  expect(withoutTimes(applyEdits(snapshot!, [queue[4], queue[8 - 1], queue[11]]))).toEqual(
    withoutTimes(snapshot!),
  );
});

test("sending an edit again changes nothing", async () => {
  const sessionId = await bookedForFour();
  const edit = {
    id: randomUUID(),
    edit: { type: "logMatch", sessionId, matchId: randomUUID(), match: matchOf(users) },
  };
  const first = await sync(users[0], { since: null, edits: [edit] });
  const again = await sync(users[0], { since: first.snapshot!.version, edits: [edit] });
  expect(again).toEqual({ ...again, results: [{ id: edit.id, error: null }], snapshot: null });
  expect(await prisma.match.count()).toBe(1);
});

test("only sends a snapshot when something changed, whoever changed it", async () => {
  const { version } = await snapshotFor(users[0]);
  expect((await sync(users[0], { since: version, edits: [] })).snapshot).toBeNull();
  await prisma.$executeRaw`UPDATE "User" SET "name" = 'Anna' WHERE "id" = ${users[0].id}`;
  const { snapshot } = await sync(users[1], { since: version, edits: [] });
  expect(snapshot!.users.find((user) => user.id === users[0].id)!.name).toBe("Anna");
});

test("keeps other people's emails private", async () => {
  const snapshot = await snapshotFor(users[0]);
  expect(snapshot.me.email).toBe("Ann@example.com");
  expect(JSON.stringify(snapshot)).not.toContain("Bo@example.com");
});

test("when two people book a day at once, one of them gets an error", async () => {
  const errors = await Promise.all([
    send(users[0], booking(randomUUID())),
    send(users[1], booking(randomUUID())),
  ]);
  expect(errors.flat().sort()).toEqual(["That day is already booked.", null].sort());
  expect(await prisma.gameSession.count()).toBe(1);
});

test("rejects edits that no longer make sense, and applies the others", async () => {
  const sessionId = await bookedForFour();
  const match = matchOf(users);
  const matchId = randomUUID();
  expect(
    await send(
      users[0],
      { type: "setKeen", date: DAY, keen: false },
      { type: "setKeen", date: addDays(todayKey(), -1), keen: true },
      { type: "logMatch", sessionId, matchId, match },
      { type: "logMatch", sessionId, matchId: randomUUID(), match: matchOf(users.slice(1)) },
      { type: "setSessionPlayer", sessionId, userId: users[1].id, playing: false },
      { type: "setSessionPlayer", sessionId, userId: "nobody", playing: true },
      { type: "deleteSession", sessionId },
      { type: "deleteMatch", sessionId, matchId },
      { type: "updateMatch", sessionId, matchId, match },
      { type: "deleteSession", sessionId },
      { type: "logMatch", sessionId, matchId: randomUUID(), match },
      { type: "deleteEverything" } as unknown as Edit,
    ),
  ).toEqual([
    "That day is already booked.",
    "That day has already passed.",
    null,
    "Someone in that match is no longer part of the session.",
    "You can't remove a player who has already played a match.",
    "Something it refers to has changed.",
    "Only empty sessions can be deleted.",
    null,
    "That match no longer exists.",
    null,
    "That session no longer exists.",
    expect.any(String),
  ]);
});

test("leaves past availability out of the snapshot", async () => {
  await prisma.availability.create({
    data: { userId: users[0].id, date: dateFromKey(addDays(todayKey(), -1)) },
  });
  expect((await snapshotFor(users[0])).availabilities).toEqual([]);
});
