import { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { auth } from "@/server/auth";
import { announceChange, onChange } from "@/server/changes";
import { prisma } from "@/server/db";
import { schedulePlayerInvites } from "@/server/invites/sync";
import { getCurrentUser } from "@/server/session";
import { lockSync, sync } from "@/server/sync";
import { syncRequestSchema } from "@/sync/protocol";

const KEEP_ALIVE_MS = 25_000;

const profileSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((value) => value || null)
    .pipe(z.email("That doesn't look like an email address.").max(254).nullable()),
});

export const app = new Hono().basePath("/api");

app.onError((error, c) => {
  if (error instanceof z.ZodError || error instanceof SyntaxError) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : null;
    return c.json({ error: message ?? "Invalid request." }, 400);
  }
  console.error(`${c.req.method} ${c.req.path} failed`, error);
  return c.json({ error: "Something went wrong" }, 500);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.route("/auth", auth);

app.post("/sync", async (c) => {
  const user = await getCurrentUser(c);
  const request = syncRequestSchema.parse(await c.req.json());
  // The cookie is shared between tabs, so someone else may have signed in since the edits were made.
  if (!user || (request.userId !== null && request.userId !== user.id)) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  return c.json(await sync(user, request));
});

/** Says when something changed; devices then fetch it with a sync. */
app.get("/changes", async (c) => {
  const user = await getCurrentUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  return streamSSE(c, async (stream) => {
    const send = (event: string) => void stream.writeSSE({ event, data: "" });
    const stopListening = onChange(() => send("change"));
    // Proxies close a connection that stays quiet.
    const keepAlive = setInterval(() => send("ping"), KEEP_ALIVE_MS);
    await new Promise<void>((resolve) => stream.onAbort(resolve));
    clearInterval(keepAlive);
    stopListening();
  });
});

app.patch("/profile", async (c) => {
  const user = await getCurrentUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const { email } = profileSchema.parse(await c.req.json());
  if (email !== user.email) {
    try {
      await prisma.$transaction(async (tx) => {
        await lockSync(tx);
        await tx.user.update({ where: { id: user.id }, data: { email } });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return c.json({ error: "Another player already uses that email." }, 400);
      }
      throw error;
    }
    announceChange();
    await schedulePlayerInvites(user.id);
  }
  return c.json({ email });
});
