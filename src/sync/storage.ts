import { SNAPSHOT_FORMAT, type QueuedEdit, type Snapshot } from "@/sync/protocol";

export type StoredState = { snapshot: Snapshot | null; edits: QueuedEdit[] };

/** Where a device keeps its copy of the data and the edits it still has to send. */
export type Storage = {
  load: () => Promise<StoredState>;
  addEdit: (edit: QueuedEdit) => Promise<void>;
  /** Drops the edits and, when there's a new one, replaces the snapshot, both or neither. */
  commit: (snapshot: Snapshot | null, settledEditIds: string[]) => Promise<void>;
  clear: () => Promise<void>;
};

export function createMemoryStorage(): Storage {
  let snapshot: Snapshot | null = null;
  let edits: QueuedEdit[] = [];
  return {
    load: async () => ({ snapshot, edits: [...edits] }),
    addEdit: async (edit) => {
      edits.push(edit);
    },
    commit: async (next, settledEditIds) => {
      if (next) snapshot = next;
      edits = edits.filter((edit) => !settledEditIds.includes(edit.id));
    },
    clear: async () => {
      snapshot = null;
      edits = [];
    },
  };
}

const SNAPSHOTS = "snapshots";
const EDITS = "edits";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("push", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SNAPSHOTS);
      // Auto-incremented keys keep the edits in the order they were made, across tabs too.
      request.result
        .createObjectStore(EDITS, { autoIncrement: true })
        .createIndex("id", "id", { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

function createIndexedDbStorage(): Storage {
  // iOS can drop the connection while the app is in the background, so open it again when that happens.
  let connection: Promise<IDBDatabase> | null = null;
  const connect = () => {
    connection ??= openDatabase().then((database) => {
      database.onclose = () => {
        connection = null;
      };
      return database;
    });
    return connection;
  };

  async function inTransaction<T>(
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => () => T,
  ): Promise<T> {
    const attempt = async () => {
      const transaction = (await connect()).transaction([SNAPSHOTS, EDITS], mode);
      const finished = done(transaction);
      const result = work(transaction);
      await finished;
      return result();
    };
    try {
      return await attempt();
    } catch {
      connection = null;
      return attempt();
    }
  }

  return {
    load: () =>
      inTransaction("readonly", (transaction) => {
        const snapshot = transaction.objectStore(SNAPSHOTS).get(SNAPSHOT_FORMAT);
        const edits = transaction.objectStore(EDITS).getAll();
        return () => ({
          snapshot: (snapshot.result as Snapshot | undefined) ?? null,
          edits: edits.result as QueuedEdit[],
        });
      }),
    addEdit: (edit) =>
      inTransaction("readwrite", (transaction) => {
        transaction.objectStore(EDITS).add(edit);
        return () => undefined;
      }),
    commit: (snapshot, settledEditIds) =>
      inTransaction("readwrite", (transaction) => {
        if (snapshot) {
          const snapshots = transaction.objectStore(SNAPSHOTS);
          snapshots.clear();
          snapshots.put(snapshot, SNAPSHOT_FORMAT);
        }
        const edits = transaction.objectStore(EDITS);
        for (const id of settledEditIds) {
          const key = edits.index("id").getKey(id);
          key.onsuccess = () => {
            if (key.result !== undefined) edits.delete(key.result);
          };
        }
        return () => undefined;
      }),
    clear: () =>
      inTransaction("readwrite", (transaction) => {
        transaction.objectStore(SNAPSHOTS).clear();
        transaction.objectStore(EDITS).clear();
        return () => undefined;
      }),
  };
}

/** Falls back to memory where the browser doesn't offer a database; the app then works until it's closed. */
export async function openStorage(): Promise<Storage> {
  try {
    const storage = createIndexedDbStorage();
    await storage.load();
    return storage;
  } catch {
    return createMemoryStorage();
  }
}
