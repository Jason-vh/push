import { checkForNewRelease } from "@/serviceWorker";
import { SignedOutError, createEngine, type Engine } from "@/sync/engine";
import type { SyncRequest, SyncResponse } from "@/sync/protocol";
import { openStorage } from "@/sync/storage";

const REQUEST_TIMEOUT_MS = 20_000;
const CHECK_INTERVAL_MS = 30_000;

async function send(request: SyncRequest): Promise<SyncResponse> {
  const response = await fetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 401) throw new SignedOutError();
  if (!response.ok) throw new Error(`Sync failed with status ${response.status}`);
  return response.json();
}

async function exclusively(work: () => Promise<void>) {
  if (navigator.locks) await navigator.locks.request("push-sync", work);
  else await work();
}

/** Loads this device's data and keeps it up to date for as long as the app is open. */
export async function startSync(): Promise<Engine> {
  const tabs = new BroadcastChannel("push-sync");
  const engine = createEngine({
    storage: await openStorage(),
    send,
    exclusively,
    announce: () => tabs.postMessage("changed"),
    onOutdated: checkForNewRelease,
  });
  await engine.load();

  const syncIfVisible = () => {
    if (document.visibilityState === "visible") void engine.sync();
  };
  tabs.addEventListener("message", async () => {
    await engine.load();
    // Another tab signed out.
    if (!engine.getState().data) void engine.sync();
  });
  document.addEventListener("visibilitychange", syncIfVisible);
  window.addEventListener("online", syncIfVisible);
  window.setInterval(syncIfVisible, CHECK_INTERVAL_MS);

  void engine.sync();
  // Asks the browser not to clear the data, which may include edits that haven't been sent.
  void navigator.storage?.persist?.();
  return engine;
}
