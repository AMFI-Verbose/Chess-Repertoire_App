"use server";

import { revalidatePath } from "next/cache";

import {
  endSession,
  getViewer,
  hashPassword,
  revokeOtherSessions,
  verifyPassword,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmailChangeEmail } from "@/lib/mail";
import { endStripeSubscription } from "@/lib/billing";

export type SettingResult =
  | { ok: true; message?: string; devLink?: string }
  | { ok: false; error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE = /^[a-z0-9_]{3,20}$/;

/**
 * Names that would collide with a route or read as an official account. The
 * check is deliberately small and readable: a list of words, not a policy.
 */
const RESERVED = new Set([
  "admin",
  "administrator",
  "api",
  "app",
  "chess",
  "community",
  "duel",
  "games",
  "help",
  "learn",
  "login",
  "logout",
  "me",
  "mod",
  "moderator",
  "openings",
  "play",
  "player",
  "players",
  "pricing",
  "pro",
  "puzzles",
  "r",
  "reset",
  "root",
  "settings",
  "signup",
  "staff",
  "stockfish",
  "support",
  "system",
  "train",
  "verify",
]);

async function viewerOrFail(): Promise<
  { ok: true; viewer: NonNullable<Awaited<ReturnType<typeof getViewer>>> } | { ok: false; error: string }
> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };
  return { ok: true, viewer };
}

/** Rename the public handle. Old profile links stop working — the UI says so. */
export async function changeHandle(input: { handle: string }): Promise<SettingResult> {
  const guard = await viewerOrFail();
  if (!guard.ok) return guard;
  const { viewer } = guard;

  const handle = input.handle.trim().toLowerCase();
  if (!HANDLE.test(handle)) {
    return { ok: false, error: "Handles are 3–20 characters: letters, digits or underscore." };
  }
  if (RESERVED.has(handle)) return { ok: false, error: "That handle is reserved." };
  if (handle === viewer.handle) return { ok: true, message: "That is already your handle." };

  const taken = await prisma.user.findUnique({ where: { handle }, select: { id: true } });
  if (taken) return { ok: false, error: "That handle is taken." };

  await prisma.user.update({ where: { id: viewer.id }, data: { handle } });
  revalidatePath("/settings");
  revalidatePath(`/player/${viewer.handle}`);
  revalidatePath(`/player/${handle}`);
  return { ok: true, message: `You are @${handle} now.` };
}

/** Change the password. Other devices are signed out, this one is kept. */
export async function changePassword(input: {
  current: string;
  next: string;
}): Promise<SettingResult> {
  const guard = await viewerOrFail();
  if (!guard.ok) return guard;
  const { viewer } = guard;

  const gate = await rateLimit(`password:change:${viewer.id}`, 6, 60 * 60);
  if (!gate.ok) {
    return { ok: false, error: `Too many attempts. Try again in ${gate.retryAfterSeconds}s.` };
  }

  if (input.next.length < 8) return { ok: false, error: "Use at least 8 characters." };
  if (input.current === input.next) {
    return { ok: false, error: "The new password is the same as the old one." };
  }

  const user = await prisma.user.findUnique({
    where: { id: viewer.id },
    select: { passwordHash: true },
  });
  if (!user || !verifyPassword(user.passwordHash, input.current)) {
    return { ok: false, error: "That is not your current password." };
  }

  await prisma.user.update({
    where: { id: viewer.id },
    data: { passwordHash: hashPassword(input.next) },
  });
  const revoked = await revokeOtherSessions(viewer.id);
  return {
    ok: true,
    message:
      revoked > 0
        ? `Password changed. ${revoked} other session${revoked === 1 ? "" : "s"} signed out.`
        : "Password changed.",
  };
}

/** Ask for a move to a new address; nothing changes until the link is opened. */
export async function requestEmailChange(input: { email: string }): Promise<SettingResult> {
  const guard = await viewerOrFail();
  if (!guard.ok) return guard;
  const { viewer } = guard;

  const gate = await rateLimit(`email:change:${viewer.id}`, 4, 60 * 60);
  if (!gate.ok) {
    return { ok: false, error: `Too many attempts. Try again in ${gate.retryAfterSeconds}s.` };
  }

  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "That email address does not look right." };
  if (email === viewer.email) return { ok: false, error: "That is already your address." };

  const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (taken) return { ok: false, error: "That address already has an account." };

  const delivery = await sendEmailChangeEmail(viewer.id, email);
  return {
    ok: true,
    message: delivery.delivered
      ? `Confirmation sent to ${email}. The old address keeps working until you click it.`
      : `No mail server configured — open the local link to confirm ${email}.`,
    devLink: delivery.devLink,
  };
}

/** Sign out everywhere except this browser. */
export async function signOutOtherDevices(): Promise<SettingResult> {
  const guard = await viewerOrFail();
  if (!guard.ok) return guard;

  const revoked = await revokeOtherSessions(guard.viewer.id);
  revalidatePath("/settings");
  return {
    ok: true,
    message:
      revoked === 0
        ? "This was already the only signed-in session."
        : `Signed out ${revoked} other session${revoked === 1 ? "" : "s"}.`,
  };
}

/**
 * Delete the account for good. Both the password and the handle are required,
 * so a stolen cookie alone cannot do it. A game in progress blocks the delete:
 * otherwise the opponent's game would vanish mid-move.
 */
export async function deleteAccount(input: {
  password: string;
  handle: string;
}): Promise<SettingResult> {
  const guard = await viewerOrFail();
  if (!guard.ok) return guard;
  const { viewer } = guard;

  if (input.handle.trim().toLowerCase() !== viewer.handle) {
    return { ok: false, error: "Type your handle exactly to confirm." };
  }

  const user = await prisma.user.findUnique({
    where: { id: viewer.id },
    select: { passwordHash: true },
  });
  if (!user || !verifyPassword(user.passwordHash, input.password)) {
    return { ok: false, error: "That password is not right." };
  }

  const live = await prisma.duel.count({
    where: {
      status: "playing",
      OR: [{ hostId: viewer.id }, { guestId: viewer.id }],
    },
  });
  if (live > 0) {
    return {
      ok: false,
      error:
        "Finish or resign your game in progress first — deleting now would take it away from your opponent.",
    };
  }

  // Stop the card before the account disappears, otherwise Stripe keeps
  // charging a customer whose login no longer exists.
  try {
    await endStripeSubscription(viewer.id);
  } catch (error) {
    console.error("[billing] could not end subscription on delete:", error);
    return {
      ok: false,
      error:
        "Your Pro subscription could not be stopped just now, so nothing was deleted. Cancel it under Manage billing and try again.",
    };
  }

  // Studied content and finished games are detached (their author becomes
  // null) rather than deleted: other people may have replied to it.
  await prisma.user.delete({ where: { id: viewer.id } });
  await endSession();
  revalidatePath("/");
  return { ok: true, message: "Account deleted." };
}