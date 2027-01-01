import { applyEdits } from "@/sync/applyEdit";
import {
  MAX_EDITS_PER_REQUEST,
  SNAPSHOT_FORMAT,
  type Edit,
  type EditResult,
  type QueuedEdit,
  type Snapshot,
  type SyncRequest,
  type SyncResponse,
} from "@/sync/protocol";
import type { Storage } from "@/sync/storage";

const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;

export class SignedOutError extends Error {}

export type FailedEdit = { edit: Edit; reason: string };

export type SyncState = {
  /** The data with unsent edits applied, or null when this device has none. */
  data: Snapshot | null;
  signedOut: boolean;
  /** Whether the server has been asked since the app opened, successfully or not. */
  checked: boolean;
  /** Edits the server rejected and the person hasn't been told about yet. */
  failures: FailedEdit[];
};

type Options = {
  storage: Storage;
  send: (request: SyncRequest) => Promise<SyncResponse>;
  /** Lets one tab at a time talk to the server. */
  exclusively?: (work: () => Promise<void>) => Promise<void>;
  /** Tells other tabs that the stored data changed. */
  announce?: () => void;
  /** The server speaks a newer format than this version of the app. */
  onOutdated?: () => void;
};

/** What an edit brings into being; nothing that refers to it can succeed if the edit fails. */
function createdBy(edit: Edit) {
  if (edit.type === "bookSession") return edit.sessionId;
  if (edit.type === "logMatch") return edit.matchId;
  return null;
}

function refersTo(edit: Edit, ids: Set<string>) {
  return (
    ("sessionId" in edit && ids.has(edit.sessionId)) || ("matchId" in edit && ids.has(edit.matchId))
  );
}

/** Works out which edits are finished with and what to tell the person about the ones that failed. */
export function settle(queue: QueuedEdit[], results: EditResult[]) {
  const errors = new Map(results.map((result) => [result.id, result.error]));
  const neverCreated = new Set<string>();
  const settledIds: string[] = [];
  const failures: FailedEdit[] = [];

  for (const { id, edit } of queue) {
    if (refersTo(edit, neverCreated)) {
      settledIds.push(id);
      continue;
    }
    const reason = errors.get(id);
    if (reason === undefined) continue;
    settledIds.push(id);
    if (reason === null) continue;
    failures.push({ edit, reason });
    const created = createdBy(edit);
    if (created) neverCreated.add(created);
  }
  return { settledIds, failures };
}

export function createEngine({
  storage,
  send,
  exclusively = (work) => work(),
  announce = () => {},
  onOutdated = () => {},
}: Options) {
  const listeners = new Set<() => void>();
  let state: SyncState = { data: null, signedOut: false, checked: false, failures: [] };
  let snapshot: Snapshot | null = null;
  let edits: QueuedEdit[] = [];
  /** Edits on screen that haven't reached storage yet. */
  let unstored: QueuedEdit[] = [];
  let running: Promise<boolean> | null = null;
  let again = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = FIRST_RETRY_MS;

  function update(change: Partial<SyncState>) {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  }

  function refreshData() {
    update({ data: snapshot ? applyEdits(snapshot, edits) : null });
  }

  /** Picks up what storage holds, including what other tabs put there. */
  async function load() {
    const stored = await storage.load();
    const storedIds = new Set(stored.edits.map((edit) => edit.id));
    const queue = [...stored.edits, ...unstored.filter((edit) => !storedIds.has(edit.id))];
    const isSame =
      snapshot?.version === stored.snapshot?.version &&
      snapshot?.me.id === stored.snapshot?.me.id &&
      queue.length === edits.length &&
      queue.every((edit, index) => edit.id === edits[index].id);
    if (isSame) return;
    snapshot = stored.snapshot;
    edits = queue;
    refreshData();
  }

  async function exchange() {
    await load();
    const batch = edits.slice(0, MAX_EDITS_PER_REQUEST);
    const response = await send({
      userId: snapshot?.me.id ?? null,
      since: snapshot?.version ?? null,
      edits: batch,
    });
    if (response.format !== SNAPSHOT_FORMAT) {
      onOutdated();
      throw new Error("This version of the app is out of date");
    }

    // Edits made during the request are in the queue too, and may depend on one that just failed.
    const { settledIds, failures } = settle(edits, response.results);
    unstored = unstored.filter((edit) => !settledIds.includes(edit.id));
    await storage.commit(response.snapshot, settledIds);
    if (failures.length > 0) update({ failures: [...state.failures, ...failures] });
    await load();
    if (response.snapshot || settledIds.length > 0) announce();
    if (edits.length > 0) again = true;
  }

  async function run() {
    clearTimeout(retryTimer);
    again = false;
    try {
      await exclusively(exchange);
      retryDelay = FIRST_RETRY_MS;
      update({ signedOut: false, checked: true });
      return true;
    } catch (error) {
      if (error instanceof SignedOutError) {
        update({ signedOut: true, checked: true });
        return false;
      }
      if (!state.checked) update({ checked: true });
      retryTimer = setTimeout(() => void sync(), retryDelay);
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
      return false;
    }
  }

  /** Sends waiting edits and fetches what's new. Resolves to whether that worked. */
  function sync(): Promise<boolean> {
    again = true;
    running ??= (async () => {
      let succeeded = false;
      // Asked for again in the meantime, so what just happened may be out of date, even if it failed.
      while (again) succeeded = await run();
      running = null;
      return succeeded;
    })();
    return running;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    load,
    sync,

    /** Shows the change right away, and sends it as soon as that's possible. */
    edit(edit: Edit) {
      const queued = { id: crypto.randomUUID(), edit };
      edits = [...edits, queued];
      unstored = [...unstored, queued];
      refreshData();
      return storage.addEdit(queued).then(
        () => {
          unstored = unstored.filter(({ id }) => id !== queued.id);
          announce();
          void sync();
        },
        // Out of space, say: it stays in memory and is still sent.
        () => void sync(),
      );
    },

    dismissFailures() {
      update({ failures: [] });
    },

    /** Forgets everything unless it belongs to this person. */
    async switchTo(userId: string | null) {
      await load();
      if (userId !== null && snapshot?.me.id === userId) return;
      unstored = [];
      await storage.clear();
      await load();
      announce();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
