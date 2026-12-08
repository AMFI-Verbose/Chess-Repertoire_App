import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import {
  confirmEmailChange,
  confirmVerification,
  peekResetToken,
} from "@/lib/mail";

export const dynamic = "force-dynamic";

export const metadata = { title: "Confirm your email · Chess Repertoire" };

function Shell({
  eyebrow = "account",
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-md px-6 py-14">
      <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
        {eyebrow}
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
  );
}

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  if (token) {
    // A reset link is a form, not a confirmation: hand it to /reset.
    if (await peekResetToken(token)) redirect(`/reset?token=${token}`);

    const changed = await confirmEmailChange(token);
    if (changed) {
      return (
        <Shell title="Address updated">
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            <span className="text-[var(--accent)]">@{changed.handle}</span> now signs
            in with
            <span className="text-[var(--text)]"> {changed.email}</span>.
          </p>
          <Link
            href="/settings"
            className="mt-6 inline-block rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          >
            Back to settings
          </Link>
        </Shell>
      );
    }

    const confirmed = await confirmVerification(token);
    if (confirmed) {
      return (
        <Shell eyebrow="community" title="Email confirmed">
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            <span className="text-[var(--accent)]">@{confirmed.handle}</span> can now
            publish games and write notes.
          </p>
          <Link
            href="/community"
            className="mt-6 inline-block rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          >
            Go to the community
          </Link>
        </Shell>
      );
    }
  }

  // Unknown, expired, or already used. Name the account if the token is stale
  // but still on record, so the person knows which inbox to check.
  const stale = token
    ? await prisma.emailToken.findUnique({
        where: { token },
        select: { user: { select: { email: true } } },
      })
    : null;

  return (
    <Shell title="This link no longer works">
      <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
        It has expired or was already used
        {stale ? ` for ${stale.user.email}` : ""}. Sign in and ask for a new one —
        confirmation links last 24 hours; address changes and password resets last
        one hour.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          href="/login"
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
        >
          Sign in
        </Link>
        <Link
          href="/forgot"
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm text-[var(--muted)] transition hover:text-[var(--text)]"
        >
          Reset a password
        </Link>
      </div>
    </Shell>
  );
}