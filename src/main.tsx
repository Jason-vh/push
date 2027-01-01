import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/App";
import { registerServiceWorker } from "@/serviceWorker";
import { startSync } from "@/sync/browser";
import { SyncProvider } from "@/sync/react";
import "./styles.css";

// Reading the stored data takes a few milliseconds, so the first thing on screen is the real thing.
const engine = await startSync();
void registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SyncProvider value={engine}>
      <App />
    </SyncProvider>
  </StrictMode>,
);
