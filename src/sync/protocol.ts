import { z } from "zod";
import { isValidDateKey } from "@/lib/keenDays";
import { matchInputSchema } from "@/lib/matchInput";
import { courtSchema, durationSchema, startTimeSchema } from "@/lib/sessionDetails";

/** Raise this when the shape of a snapshot changes, so devices don't read a stored copy in the old shape. */
export const SNAPSHOT_FORMAT = 1;

export type SyncUser = { id: string; name: string; active: boolean };

export type SyncSession = {
  id: string;
  /** ISO timestamp; its UTC date is the day of the session. */
  playedAt: string;
  createdAt: string;
  venue: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  court: string | null;
  createdById: string;
  /** In the order they joined. */
  playerIds: string[];
};

export type SyncMatch = {
  id: string;
  sessionId: string;
  orderIndex: number;
  teamAPlayer1Id: string;
  teamAPlayer2Id: string;
  teamBPlayer1Id: string;
  teamBPlayer2Id: string;
  teamAScore: number | null;
  teamBScore: number | null;
  winnerTeam: "A" | "B";
};

/** `date` is a calendar day ("YYYY-MM-DD"). */
export type SyncAvailability = { userId: string; date: string; note: string | null };

/** Everything a device needs to show the whole app to one person. */
export type Snapshot = {
  version: number;
  me: { id: string; email: string | null };
  users: SyncUser[];
  sessions: SyncSession[];
  matches: SyncMatch[];
  /** From today on, in the order people said they're keen. */
  availabilities: SyncAvailability[];
};

const dateSchema = z.string().refine(isValidDateKey, "Invalid date.");
const idSchema = z.string().min(1).max(64);
const newIdSchema = z.uuid();
const noteSchema = z.string().trim().max(80).nullable();

/**
 * Edits can wait on a device for weeks and arrive after an update, so a released shape has to keep working:
 * only add edits or optional fields.
 */
export const editSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("setKeen"), date: dateSchema, keen: z.boolean() }),
  z.object({ type: z.literal("setKeenNote"), date: dateSchema, note: noteSchema }),
  z.object({
    type: z.literal("bookSession"),
    sessionId: newIdSchema,
    date: dateSchema,
    venue: z.string().trim().min(1, "Add where you're playing.").max(120),
    startTime: startTimeSchema,
    durationMinutes: durationSchema,
    court: courtSchema,
  }),
  z.object({
    type: z.literal("updateSession"),
    sessionId: idSchema,
    date: dateSchema.optional(),
    venue: z.string().trim().max(120).nullable().optional(),
    startTime: startTimeSchema.optional(),
    durationMinutes: durationSchema.optional(),
    court: courtSchema.optional(),
  }),
  z.object({
    type: z.literal("setSessionPlayer"),
    sessionId: idSchema,
    userId: idSchema,
    playing: z.boolean(),
  }),
  z.object({ type: z.literal("deleteSession"), sessionId: idSchema }),
  z.object({
    type: z.literal("logMatch"),
    sessionId: idSchema,
    matchId: newIdSchema,
    match: matchInputSchema,
  }),
  z.object({
    type: z.literal("updateMatch"),
    sessionId: idSchema,
    matchId: idSchema,
    match: matchInputSchema,
  }),
  z.object({ type: z.literal("deleteMatch"), sessionId: idSchema, matchId: idSchema }),
]);

export type Edit = z.infer<typeof editSchema>;

/** An edit waiting to be sent; the id lets the server recognise one it already applied. */
export type QueuedEdit = { id: string; edit: Edit };

export const MAX_EDITS_PER_REQUEST = 50;

export const syncRequestSchema = z.object({
  /** Who the edits belong to, in case someone else has signed in since. */
  userId: z.string().nullable(),
  /** The version the device has, or null when it has nothing. */
  since: z.number().int().nullable(),
  // Each edit is validated on its own, so a bad one doesn't hold up the rest.
  edits: z.array(z.object({ id: z.uuid(), edit: z.unknown() })).max(MAX_EDITS_PER_REQUEST),
});

export type SyncRequest = {
  userId: string | null;
  since: number | null;
  edits: QueuedEdit[];
};

export type EditResult = { id: string; error: string | null };

export type SyncResponse = {
  format: number;
  results: EditResult[];
  /** Null when the device is up to date. */
  snapshot: Snapshot | null;
};
