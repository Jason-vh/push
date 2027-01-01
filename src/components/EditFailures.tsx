import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { formatDate } from "@/lib/keenDays";
import { sessionDate } from "@/sync/applyEdit";
import type { FailedEdit } from "@/sync/engine";
import type { Edit, Snapshot } from "@/sync/protocol";
import { useData, useEngine, useSyncState } from "@/sync/react";

/** Tells people about changes that couldn't be saved, whatever screen they're on by then. */
export function EditFailures() {
  const engine = useEngine();
  const data = useData();
  const { failures } = useSyncState();
  const [shown, setShown] = useState<string[]>([]);

  // Keeps the text in place while the sheet slides away.
  useEffect(() => {
    if (failures.length > 0) setShown(messagesFor(failures, data));
  }, [failures, data]);

  return (
    <BottomSheet
      open={failures.length > 0}
      onClose={engine.dismissFailures}
      title="That didn't work"
    >
      <div className="edit-failures">
        {shown.map((message) => (
          <div key={message} className="error" role="alert">
            {message}
          </div>
        ))}
        <button type="button" className="btn full" onClick={engine.dismissFailures}>
          OK
        </button>
      </div>
    </BottomSheet>
  );
}

function messagesFor(failures: FailedEdit[], data: Snapshot) {
  // Several edits to the same thing tend to fail for the same reason.
  return [...new Set(failures.map(({ edit, reason }) => `${describe(edit, data)} ${reason}`))];
}

function dayName(date: string) {
  return formatDate(date, { weekday: "short", day: "numeric", month: "short" });
}

function describe(edit: Edit, data: Snapshot) {
  switch (edit.type) {
    case "setKeen":
    case "setKeenNote":
      return `Your change for ${dayName(edit.date)} wasn't saved.`;
    case "bookSession":
      return `Your booking for ${dayName(edit.date)} wasn't saved.`;
    case "logMatch":
      return `Your ${edit.match.teamAScore}–${edit.match.teamBScore} match wasn't saved.`;
    case "updateMatch":
      return "Your change to a match wasn't saved.";
    case "deleteMatch":
      return "The match wasn't deleted.";
    case "updateSession":
    case "setSessionPlayer":
    case "deleteSession": {
      const session = data.sessions.find(({ id }) => id === edit.sessionId);
      const name = session ? `the session on ${dayName(sessionDate(session))}` : "a session";
      return `Your change to ${name} wasn't saved.`;
    }
  }
}
