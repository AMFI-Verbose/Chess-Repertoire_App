import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";

import { prisma } from "@/lib/prisma";

/**
 * Sessions are random tokens stored server-side; the cookie only carries the
 * token. Passwords are scrypt-hashed with a per-user salt — no plaintext and
 * no reversible encoding anywhere.
 */

const COOKIE = "session";
const DAY = 24 * 60 * 60 * 1000;

export type Viewer = {
  id: string;
  handle: string;
  email: string;
  emailVerified: boolean;
  /** Resolved from the Subscription row, so the paywall never guesses. */
  pro: boolean;
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password.normalize("NFKC"), salt, 64).toString("hex");
  return `s1:${salt}:${derived}`;
}

export function verifyPassword(stored: string, password: string): boolean {
  const [version, salt, hash] = stored.split(":");
  if (version !== "s1" || !salt || !hash) return false;
  const derived = scryptSync(password.normalize("NFKC"), salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

/** A short, human-readable device label: "Chrome on macOS". */
export async function deviceLabel(): Promise<string | null> {
  const store = await headers();
  const ua = store.get("user-agent") ?? "";
  if (!ua) return null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl\//.test(ua)
              ? "curl"
              : "Browser";
  const os = /Mac OS X/.test(ua)
    ? "macOS"
    : /Windows/.test(ua)
      ? "Windows"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Create the session row and set the cookie. */
export async function startSession(userId: string): Promise<void> {
  const id = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + 30 * DAY);
  const userAgent = await deviceLabel();
  await prisma.session.create({ data: { id, userId, expiresAt, userAgent } });

  const jar = await cookies();
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** The raw session token from the cookie, if any. */
export async function sessionToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(COOKIE)?.value ?? null;
}

/** Sign out every other device, keeping the current one. */
export async function revokeOtherSessions(userId: string): Promise<number> {
  const current = await sessionToken();
  const result = await prisma.session.deleteMany({
    where: { userId, NOT: { id: current ?? "" } },
  });
  return result.count;
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { id: token } });
  }
  jar.delete(COOKIE);
}

/** The signed-in user, or null. Safe to call from any server component. */
export async function getViewer(): Promise<Viewer | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { id: token },
    include: {
      user: {
        select: {
          id: true,
          handle: true,
          email: true,
          emailVerified: true,
          subscription: {
            select: { status: true, currentPeriodEnd: true },
          },
        },
      },
    },
  });
  if (!session) return null;

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }

  const { subscription, ...user } = session.user;
  const active =
    subscription != null &&
    (subscription.status === "active" || subscription.status === "trialing") &&
    (subscription.currentPeriodEnd === null ||
      subscription.currentPeriodEnd.getTime() > Date.now());

  return { ...user, pro: active };
}
