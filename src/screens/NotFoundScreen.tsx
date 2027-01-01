import { Link } from "wouter";
import { useSyncState } from "@/sync/react";

export function NotFoundScreen() {
  // It may be newer than this device's data, so wait for an answer from the server first.
  const { checked } = useSyncState();
  if (!checked) return null;
  return (
    <main className="shell">
      <div className="empty">
        There&apos;s nothing here any more. <Link href="/">Back to the dashboard</Link>
      </div>
    </main>
  );
}
