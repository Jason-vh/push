import { createContext, useContext, useSyncExternalStore } from "react";
import type { Engine } from "@/sync/engine";
import type { Snapshot } from "@/sync/protocol";

const EngineContext = createContext<Engine | null>(null);

export const SyncProvider = EngineContext.Provider;

export function useEngine() {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error("useEngine needs a SyncProvider");
  return engine;
}

export function useSyncState() {
  const engine = useEngine();
  return useSyncExternalStore(engine.subscribe, engine.getState);
}

/** The data on this device. Only for screens that show once there is some. */
export function useData(): Snapshot {
  const { data } = useSyncState();
  if (!data) throw new Error("There's no data yet");
  return data;
}

/** Makes a change: it shows right away and reaches the server when it can. */
export function useEdit() {
  return useEngine().edit;
}
