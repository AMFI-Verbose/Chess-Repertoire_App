import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";

/**
 * Transactional email.
 *
 * Three transports, in order: Resend (one HTTPS call, ideal on Vercel), SMTP
 * (nodemailer, ideal self-hosted), or a development fallback that returns the
 * link to the caller and logs it. The fallback is explicit, not silent: the UI
 * shows the link so a local install still works with no mail server.
 */

export const APP_URL =
  process.env.APP_URL?.replace(/\/$/, "") ||
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  "http://localhost:3000";

const FROM = process.env.MAIL_FROM || "Chess Repertoire <no-reply@localhost>";

export type Delivery = { delivered: boolean; devLink?: string };
export type TokenKind = "verify" | "reset" | "email";

const HOUR = 60 * 60 * 1000;

async function sendMail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  if (process.env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
    return true;
  }

  if (process.env.SMTP_HOST) {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth:
        process.env.SMTP_USER && process.env.SMTP_PASS
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
    });
    await transport.sendMail({
      from: FROM,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return true;
  }

  return false;
}

/** One dark, plain-HTML shell for every message, so they all look alike. */
function layout(title: string, lead: string, anchor: string, link: string) {
  return `
    <div style="font-family:system-ui,sans-serif;background:#12100e;padding:32px;color:#e9e5de">
      <h2 style="margin:0 0 12px">${title}</h2>
      <p style="color:#a8a29e;margin:0 0 20px">${lead}</p>
      <a href="${link}" style="display:inline-block;background:#9bc700;color:#04231d;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:600">${anchor}</a>
      <p style="color:#78716c;font-size:12px;margin-top:20px;word-break:break-all">${link}</p>
    </div>`;
}

/** Create a token, invalidating older ones of the same kind for that user. */
async function issueToken(
  userId: string,
  kind: TokenKind,
  email: string | null,
  ttlMs: number,
): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await prisma.emailToken.deleteMany({ where: { userId, kind } });
  await prisma.emailToken.create({
    data: { token, userId, kind, email, expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

async function deliver(
  to: string,
  subject: string,
  text: string,
  html: string,
  devLabel: string,
  link: string,
): Promise<Delivery> {
  try {
    const delivered = await sendMail({ to, subject, text, html });
    if (delivered) return { delivered: true };
  } catch (error) {
    console.error(`${devLabel} email failed:`, error);
  }
  // No transport configured (or the provider failed). Honest development mode:
  // hand the link back and log it, instead of pretending it was sent.
  console.log(`[${devLabel}] ${to}: ${link}`);
  return { delivered: false, devLink: link };
}

/* ------------------------------------------------------------------- verify */

export async function sendVerificationEmail(
  userId: string,
  email: string,
): Promise<Delivery> {
  const token = await issueToken(userId, "verify", null, 24 * HOUR);
  const link = `${APP_URL}/verify?token=${token}`;
  return deliver(
    email,
    "Confirm your chess community account",
    [
      "One click and your account is confirmed:",
      link,
      "",
      "The link expires in 24 hours. If you did not sign up, ignore this email.",
    ].join("\n"),
    layout(
      "Confirm your account",
      "Publishing games and writing notes needs a confirmed address.",
      "Confirm email",
      link,
    ),
    "verification",
    link,
  );
}

/** Mark the address confirmed. Returns null for unknown or expired tokens. */
export async function confirmVerification(token: string) {
  const row = await prisma.emailToken.findUnique({
    where: { token },
    include: { user: { select: { id: true, handle: true } } },
  });
  if (!row || row.kind !== "verify") return null;
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.emailToken.deleteMany({ where: { id: row.id } });
    return null;
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: row.userId }, data: { emailVerified: true } }),
    prisma.emailToken.deleteMany({ where: { userId: row.userId, kind: "verify" } }),
  ]);

  // A short "what now" note. Failure here must never fail the confirmation:
  // the address is already verified at this point.
  if (row.email) {
    void sendWelcomeEmail(row.email, row.user.handle).catch((error) =>
      console.error("welcome email failed:", error),
    );
  }

  return { handle: row.user.handle };
}

/** Sent once, after the address is confirmed. Three pointers, no sales pitch. */
export async function sendWelcomeEmail(email: string, handle: string): Promise<Delivery> {
  const link = `${APP_URL}`;
  const subject = `You are in, @${handle}`;
  const text = [
    `Hi @${handle},`,
    "",
    "Your address is confirmed, so your studies and notes can be published now.",
    "",
    `Open your repertoires: ${APP_URL}/`,
    `Learn the course: ${APP_URL}/learn`,
    `Play a character: ${APP_URL}/play`,
    "",
    "Settings holds your handle, password and devices: " + APP_URL + "/settings",
  ].join("\n");
  return deliver(email, subject, text, layout(subject, "Three places to start.", "Open the board", link), "welcome", link);
}

/* -------------------------------------------------------------------- reset */

export async function sendPasswordResetEmail(
  userId: string,
  email: string,
): Promise<Delivery> {
  const token = await issueToken(userId, "reset", null, HOUR);
  const link = `${APP_URL}/reset?token=${token}`;
  return deliver(
    email,
    "Reset your password",
    [
      "Someone asked to reset the password for this account.",
      link,
      "",
      "The link expires in one hour and can only be used once.",
      "If it was not you, ignore this email — nothing has changed.",
    ].join("\n"),
    layout(
      "Reset your password",
      "This link expires in one hour and works once. Ignore it if you did not ask.",
      "Choose a new password",
      link,
    ),
    "reset",
    link,
  );
}

/** Validate a reset token without consuming it, so the form can render. */
export async function peekResetToken(token: string) {
  const row = await prisma.emailToken.findUnique({
    where: { token },
    select: { kind: true, expiresAt: true, userId: true },
  });
  if (!row || row.kind !== "reset") return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;
  return { userId: row.userId };
}

/** Spend the token and store the new hash in one transaction. */
export async function consumeResetToken(
  token: string,
  passwordHash: string,
): Promise<boolean> {
  const row = await prisma.emailToken.findUnique({ where: { token } });
  if (!row || row.kind !== "reset" || row.expiresAt.getTime() <= Date.now()) return false;

  await prisma.$transaction([
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
    prisma.emailToken.deleteMany({ where: { userId: row.userId, kind: "reset" } }),
    // A password reset ends every session: whoever had the old password (or a
    // stolen cookie) is signed out.
    prisma.session.deleteMany({ where: { userId: row.userId } }),
  ]);
  return true;
}

/* ------------------------------------------------------------- email change */

export async function sendEmailChangeEmail(
  userId: string,
  newEmail: string,
): Promise<Delivery> {
  const token = await issueToken(userId, "email", newEmail, HOUR);
  const link = `${APP_URL}/verify?token=${token}`;
  return deliver(
    newEmail,
    "Confirm your new address",
    [
      "Confirm this address to use it for your account:",
      link,
      "",
      "The link expires in one hour. Your current address stays active until then.",
    ].join("\n"),
    layout(
      "Confirm your new address",
      "Until you click, your account keeps the address it has now.",
      "Confirm address",
      link,
    ),
    "email-change",
    link,
  );
}

/**
 * Swap the address. The unique constraint decides the race: two people
 * confirming the same address at once means one of them gets the error.
 */
export async function confirmEmailChange(token: string) {
  const row = await prisma.emailToken.findUnique({ where: { token } });
  if (!row || row.kind !== "email" || !row.email) return null;
  if (row.expiresAt.getTime() <= Date.now()) {
    await prisma.emailToken.deleteMany({ where: { id: row.id } });
    return null;
  }

  const taken = await prisma.user.findFirst({
    where: { email: row.email, NOT: { id: row.userId } },
    select: { id: true },
  });
  if (taken) {
    await prisma.emailToken.deleteMany({ where: { id: row.id } });
    return null;
  }

  const updated = await prisma.user.update({
    where: { id: row.userId },
    data: { email: row.email, emailVerified: true },
    select: { handle: true, email: true },
  });
  await prisma.emailToken.deleteMany({ where: { userId: row.userId, kind: "email" } });
  return updated;
}
/* -------------------------------------------------------------- class work */

/**
 * "Your coach set you something." Deliberately plain: what, by when, one link
 * to the class and one per lesson. No dashboard noise, no streak guilt.
 */
export async function sendAssignmentEmail(input: {
  to: string;
  studentHandle: string;
  coachHandle: string;
  className: string;
  code: string;
  title: string;
  lessons: { id: string; title: string; minutes: number }[];
  dueLabel: string | null;
}): Promise<Delivery> {
  const classLink = `${APP_URL}/classes/${input.code}`;
  const minutes = input.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const subject = `@${input.coachHandle} set work for ${input.className}`;

  const text = [
    `Hi @${input.studentHandle},`,
    "",
    `@${input.coachHandle} added an assignment to ${input.className}:`,
    input.lessons.map((lesson) => `  · ${lesson.title} (${lesson.minutes} min)`).join("\n"),
    "",
    input.dueLabel ? `Due ${input.dueLabel}. About ${minutes} minutes of work.` : `About ${minutes} minutes of work. No deadline.`,
    "",
    "Open it: " + classLink,
    "Straight to the first lesson: " + `${APP_URL}/learn/${input.lessons[0].id}`,
    "",
    "Finished lessons already count, so anything you have done before is ticked.",
  ].join("\n");

  const html = `
    <div style="font-family:system-ui,sans-serif;background:#12100e;padding:32px;color:#e9e5de;max-width:520px">
      <p style="color:#9bc700;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;margin:0 0 6px">${input.className}</p>
      <h2 style="margin:0 0 12px">${input.title}</h2>
      <p style="color:#a8a29e;margin:0 0 16px">
        @${input.coachHandle} set ${input.lessons.length} lesson${input.lessons.length === 1 ? "" : "s"} for your class${input.dueLabel ? `, due ${input.dueLabel}` : ""}.
      </p>
      <ul style="color:#e9e5de;padding-left:18px;margin:0 0 20px;line-height:1.7">
        ${input.lessons
          .map(
            (lesson) =>
              `<li><a href="${APP_URL}/learn/${lesson.id}" style="color:#e9e5de">${lesson.title}</a> <span style="color:#78716c">· ${lesson.minutes} min</span></li>`,
          )
          .join("")}
      </ul>
      <a href="${classLink}" style="display:inline-block;background:#9bc700;color:#04231d;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:600">Open the class</a>
      <p style="color:#78716c;font-size:12px;margin-top:20px">Anything you finished before still counts.</p>
    </div>`;

  return deliver(input.to, subject, text, html, "assignment", classLink);
}
