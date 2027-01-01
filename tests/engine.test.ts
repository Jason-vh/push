import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { applyEdits } from "@/sync/applyEdit";
import { SignedOutError, createEngine, settle } from "@/sync/engine";
import type { Edit, Snapshot, SyncRequest, SyncResponse } from "@/sync/protocol";
import { SNAPSHOT_FORMAT } from "@/sync/protocol";
import { createMemoryStorage } from "@/sync/storage";

const DAY = "2030-05-01";
const KEEN: Edit = { type: "setKeen", date: DAY, keen: true };
const BOOK: Edit = {
  type: "bookSession",
  sessionId: "s1",
  date: DAY,
  venue: "Padel City",
  startTime: "19:30",
  durationMinutes: 90,
  court: null,
};

const EMPTY: Snapshot = {
  version: 1,
  me: { id: "ann", email: null },
  users: [],
  sessions: [],
  matches: [],
  availabilities: [],
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Applies edits like the real server, unless told to be unreachable or to reject some. */
function createServer() {
  const server = {
    snapshot: EMPTY,
    online: true,
    loseResponses: false,
    reject: new Map<Edit["type"], string>(),
    applied: new Set<string>(),
    async send({ since, edits }: SyncRequest): Promise<SyncResponse> {
      if (!server.online) throw new TypeError("Failed to fetch");
      const results = edits.map((queued) => {
        const error = server.reject.get(queued.edit.type) ?? null;
        if (error === null && !server.applied.has(queued.id)) {
          server.applied.add(queued.id);
          server.snapshot = {
            ...applyEdits(server.snapshot, [queued]),
            version: server.snapshot.version + 1,
          };
        }
        return { id: queued.id, error };
      });
      if (server.loseResponses) throw new TypeError("Failed to fetch");
      const isNew = since !== server.snapshot.version;
      return { format: SNAPSHOT_FORMAT, results, snapshot: isNew ? server.snapshot : null };
    },
  };
  return server;
}

async function start(server = createServer(), storage = createMemoryStorage()) {
  const engine = createEngine({ storage, send: server.send });
  await engine.load();
  await engine.sync();
  return { engine, server, storage };
}

test("shows edits at once, keeps them across restarts and sends them when back online", async () => {
  const { engine, server, storage } = await start();
  server.online = false;

  const stored = engine.edit(KEEN);
  expect(engine.getState().data!.availabilities).toHaveLength(1);
  await stored;
  await engine.sync();

  const reopened = await start(server, storage);
  expect(reopened.engine.getState().data!.availabilities).toHaveLength(1);
  expect(server.snapshot.availabilities).toHaveLength(0);

  server.online = true;
  await vi.advanceTimersByTimeAsync(2_000);
  expect(server.snapshot.availabilities).toHaveLength(1);
  expect((await storage.load()).edits).toEqual([]);
});

test("applies an edit once when the response got lost", async () => {
  const { engine, server, storage } = await start();
  server.loseResponses = true;
  await engine.edit(KEEN);
  await engine.sync();
  server.loseResponses = false;
  await engine.sync();
  expect(server.snapshot.version).toBe(2);
  expect((await storage.load()).edits).toEqual([]);
});

test("undoes a rejected edit along with what depended on it, and says why once", async () => {
  const { engine, server } = await start();
  server.online = false;
  await engine.edit(BOOK);
  await engine.edit({ type: "updateSession", sessionId: "s1", court: "4" });
  expect(engine.getState().data!.sessions[0].court).toBe("4");

  server.online = true;
  server.reject.set("bookSession", "That day is already booked.");
  server.reject.set("updateSession", "That session no longer exists.");
  await engine.sync();
  expect(engine.getState().data!.sessions).toEqual([]);
  expect(engine.getState().failures).toEqual([
    { edit: BOOK, reason: "That day is already booked." },
  ]);
});

test("drops a dependent edit made while the failing one was being sent", () => {
  const queue = [
    { id: "1", edit: BOOK },
    { id: "2", edit: { type: "deleteSession", sessionId: "s1" } as Edit },
    { id: "3", edit: KEEN },
  ];
  expect(settle(queue, [{ id: "1", error: "No" }]).settledIds).toEqual(["1", "2"]);
});

test("an edit made during a request stays on screen and is sent after it", async () => {
  const { engine, server } = await start();
  const first = engine.sync();
  void engine.edit(KEEN);
  await first;
  expect(engine.getState().data!.availabilities).toHaveLength(1);
  await engine.sync();
  expect(server.snapshot.availabilities).toHaveLength(1);
});

test("keeps unsent edits when the session expired, but not for someone else", async () => {
  const storage = createMemoryStorage();
  await start(createServer(), storage);
  const engine = createEngine({
    storage,
    send: async () => {
      throw new SignedOutError();
    },
  });
  await engine.load();
  await engine.edit(KEEN);
  await engine.sync();
  expect(engine.getState().signedOut).toBe(true);

  await engine.switchTo("ann");
  expect((await storage.load()).edits).toHaveLength(1);
  await engine.switchTo("bo");
  expect(await storage.load()).toEqual({ snapshot: null, edits: [] });
});
