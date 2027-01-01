import { createHash, randomBytes } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { isSecureCookie } from "@/server/config";
import { prisma } from "@/server/db";

const SESSION_COOKIE = "push_session";
const SESSION_DAYS = 60;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(c: Context, userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await prisma.authSession.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });

  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isSecureCookie,
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSession(c: Context) {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await prisma.authSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: isSecureCookie });
}

export async function getCurrentUser(c: Context) {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;

  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date()) {
    if (session) await prisma.authSession.deleteMany({ where: { id: session.id } });
    return null;
  }

  return session.user;
}
