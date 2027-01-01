import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { BottomSheet } from "@/components/BottomSheet";
import { DurationPicker } from "@/components/DurationPicker";
import { PlayerCheckList } from "@/components/PlayerCheckList";
import { TimeInput } from "@/components/TimeInput";
import { DEFAULT_DURATION } from "@/lib/keenDays";
import type { Edit } from "@/sync/protocol";
import { useEdit } from "@/sync/react";

const DELETE_CONFIRM_MS = 3000;

export type EditableSession = {
  id: string;
  date: string;
  startTime: string | null;
  durationMinutes: number | null;
  venue: string | null;
  court: string | null;
  playerIds: string[];
  hasMatches: boolean;
};

type SessionPatch = Omit<Extract<Edit, { type: "updateSession" }>, "type" | "sessionId">;

export function SessionEditSheet({
  session,
  knownUsers,
  lockedUserIds,
  venueSuggestions,
  open,
  onClose,
}: {
  session: EditableSession;
  knownUsers: Array<{ id: string; name: string }>;
  lockedUserIds: string[];
  venueSuggestions: string[];
  open: boolean;
  onClose: () => void;
}) {
  const edit = useEdit();
  const [date, setDate] = useState(session.date);
  const [startTime, setStartTime] = useState(session.startTime ?? "");
  const [durationMinutes, setDurationMinutes] = useState(
    session.durationMinutes ?? DEFAULT_DURATION,
  );
  const [court, setCourt] = useState(session.court ?? "");
  const [venue, setVenue] = useState(session.venue ?? "");

  const isSuggestion = venueSuggestions.includes(venue);
  const typedVenue = isSuggestion ? "" : venue;

  const save = (patch: SessionPatch) =>
    edit({ type: "updateSession", sessionId: session.id, ...patch });

  function chooseVenue(suggestion: string) {
    const next = venue === suggestion ? "" : suggestion;
    setVenue(next);
    save({ venue: next || null });
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Edit session">
      <div className="session-edit">
        <label className="label">
          Date
          <input
            className="input"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              if (event.target.value) save({ date: event.target.value });
            }}
          />
        </label>

        <div className="form-grid">
          <TimeInput
            label="Start"
            value={startTime}
            onChange={(value) => {
              setStartTime(value);
              if (value) save({ startTime: value, durationMinutes });
            }}
          />
          <label className="label">
            <span>
              Court <span className="keen-optional">optional</span>
            </span>
            <input
              className="input"
              value={court}
              maxLength={40}
              placeholder="Court 4"
              onChange={(event) => setCourt(event.target.value)}
              onBlur={() => {
                if (court.trim() !== (session.court ?? "")) save({ court: court.trim() || null });
              }}
            />
          </label>
        </div>

        <div className="label">
          Length
          <DurationPicker
            value={durationMinutes}
            onChange={(minutes) => {
              setDurationMinutes(minutes);
              save({ durationMinutes: minutes });
            }}
          />
        </div>

        <div className="label">
          Where
          {venueSuggestions.length > 0 ? (
            <div className="keen-choices">
              {venueSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className={`keen-choice${venue === suggestion ? " selected" : ""}`}
                  onClick={() => chooseVenue(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}
          <input
            className="input"
            value={typedVenue}
            maxLength={120}
            placeholder={venueSuggestions.length > 0 ? "Or type another venue" : "Venue name"}
            aria-label="Venue"
            onChange={(event) => setVenue(event.target.value)}
            onBlur={() => {
              if (venue.trim() !== (session.venue ?? "")) save({ venue: venue.trim() || null });
            }}
          />
        </div>

        <div className="label">
          Players
          <PlayerCheckList
            knownUsers={knownUsers}
            value={session.playerIds}
            onToggle={(userId, playing) =>
              edit({ type: "setSessionPlayer", sessionId: session.id, userId, playing })
            }
            lockedUserIds={new Set(lockedUserIds)}
          />
        </div>

        <button type="button" className="btn full" onClick={onClose}>
          Done
        </button>
        {session.hasMatches ? null : <DeleteSessionButton sessionId={session.id} />}
      </div>
    </BottomSheet>
  );
}

function DeleteSessionButton({ sessionId }: { sessionId: string }) {
  const edit = useEdit();
  const [, navigate] = useLocation();
  const [armed, setArmed] = useState(false);
  const disarmTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (disarmTimer.current) window.clearTimeout(disarmTimer.current);
    };
  }, []);

  function onClick() {
    if (!armed) {
      setArmed(true);
      disarmTimer.current = window.setTimeout(() => setArmed(false), DELETE_CONFIRM_MS);
      return;
    }
    if (disarmTimer.current) window.clearTimeout(disarmTimer.current);
    navigate("/", { replace: true });
    edit({ type: "deleteSession", sessionId });
  }

  return (
    <button
      type="button"
      className={`sheet-delete${armed ? " is-confirming" : ""}`}
      onClick={onClick}
    >
      {armed ? "Tap again to delete" : "Delete session"}
    </button>
  );
}
