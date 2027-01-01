import { randomBytes } from "node:crypto";
import { AuthChallengeType } from "@prisma/client";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { Hono } from "hono";
import { z } from "zod";
import { announceChange } from "@/server/changes";
import { expectedOrigin, rpID, rpName } from "@/server/config";
import { prisma } from "@/server/db";
import { clearSession, createSession } from "@/server/session";

const CHALLENGE_MS = 10 * 60 * 1000;

const nameSchema = z.object({ name: z.string().trim().min(1).max(80) });
const verifySchema = z.object({ challengeId: z.string(), response: z.any() });

export const auth = new Hono();

auth.post("/register/options", async (c) => {
  const { name } = nameSchema.parse(await c.req.json());

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: new Uint8Array(randomBytes(16)),
    userName: name,
    userDisplayName: name,
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "preferred",
    },
  });

  const challenge = await prisma.authChallenge.create({
    data: {
      type: AuthChallengeType.REGISTRATION,
      challenge: options.challenge,
      pendingName: name,
      expiresAt: new Date(Date.now() + CHALLENGE_MS),
    },
  });

  return c.json({ challengeId: challenge.id, options });
});

auth.post("/register/verify", async (c) => {
  const input = verifySchema.parse(await c.req.json());

  const challenge = await prisma.authChallenge.findUnique({ where: { id: input.challengeId } });
  const name = challenge?.pendingName;
  if (
    !challenge ||
    challenge.type !== AuthChallengeType.REGISTRATION ||
    !name ||
    challenge.expiresAt < new Date()
  ) {
    return c.json({ error: "Registration challenge expired." }, 400);
  }

  const verification = await verifyRegistrationResponse({
    response: input.response,
    expectedChallenge: challenge.challenge,
    expectedOrigin,
    expectedRPID: rpID,
  });

  if (!verification.verified || !verification.registrationInfo) {
    return c.json({ error: "Account creation failed." }, 400);
  }

  const { credential } = verification.registrationInfo;

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({ data: { name } });
    await tx.webAuthnCredential.create({
      data: {
        userId: created.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: BigInt(credential.counter),
        transports: JSON.stringify(
          credential.transports ?? input.response.response?.transports ?? [],
        ),
      },
    });
    await tx.authChallenge.delete({ where: { id: challenge.id } });
    return created;
  });

  announceChange();
  await createSession(c, user.id);

  return c.json({ userId: user.id });
});

auth.post("/login/options", async (c) => {
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "preferred",
  });

  const challenge = await prisma.authChallenge.create({
    data: {
      type: AuthChallengeType.AUTHENTICATION,
      challenge: options.challenge,
      expiresAt: new Date(Date.now() + CHALLENGE_MS),
    },
  });

  return c.json({ challengeId: challenge.id, options });
});

auth.post("/login/verify", async (c) => {
  const input = verifySchema.parse(await c.req.json());

  const challenge = await prisma.authChallenge.findUnique({ where: { id: input.challengeId } });
  if (
    !challenge ||
    challenge.type !== AuthChallengeType.AUTHENTICATION ||
    challenge.expiresAt < new Date()
  ) {
    return c.json({ error: "Sign-in challenge expired." }, 400);
  }

  const credential = await prisma.webAuthnCredential.findUnique({
    where: { credentialId: input.response.id },
  });
  if (!credential) {
    return c.json({ error: "This sign-in method does not match the request." }, 400);
  }

  const verification = await verifyAuthenticationResponse({
    response: input.response,
    expectedChallenge: challenge.challenge,
    expectedOrigin,
    expectedRPID: rpID,
    credential: {
      id: credential.credentialId,
      publicKey: new Uint8Array(credential.publicKey),
      counter: Number(credential.counter),
      transports: credential.transports ? JSON.parse(credential.transports) : undefined,
    },
  });

  if (!verification.verified) {
    return c.json({ error: "Sign-in failed." }, 400);
  }

  await prisma.webAuthnCredential.update({
    where: { id: credential.id },
    data: { counter: BigInt(verification.authenticationInfo.newCounter) },
  });

  await prisma.authChallenge.delete({ where: { id: challenge.id } });
  await createSession(c, credential.userId);

  return c.json({ userId: credential.userId });
});

auth.post("/logout", async (c) => {
  await clearSession(c);
  return c.json({ ok: true });
});
