import Link from "next/link";
import { redirect } from "next/navigation";

import {
  BillingActions,
  DeleteAccountForm,
  EmailForm,
  HandleForm,
  PasswordForm,
  SessionsBlock,
} from "@/components/SettingsForms";
import { getViewer, sessionToken } from "@/lib/auth";
import { billingConfigured, getSubscription } from "@/lib/billing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata = { title: "Settings · Chess Repertoire" };

function when(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-0.5 mb-4 text-[11px] leading-relaxed text-[var(--muted)]">{note}</p>
      {children}
    </section>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const { checkout } = await searchParams;

  const [token, subscription, sessions, games, studies] = await Promise.all([
    sessionToken(),
    getSubscription(viewer.id),
    prisma.session.findMany({
      where: { userId: viewer.id },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { id: true, userAgent: true, createdAt: true },
    }),
    prisma.game.count({ where: { userId: viewer.id } }),
    prisma.study.count({ where: { userId: viewer.id } }),
  ]);

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <header className="mb-7">
        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
          account
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Signed in as @{viewer.handle} ·{" "}
          <Link href={`/player/${viewer.handle}`} className="underline">
            public profile
          </Link>
        </p>
      </header>

      {checkout === "success" && (
        <div className="mb-5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-3 text-sm">
          <p className="font-medium">Payment confirmed</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Pro is on. The Pro chapters are unlocked right now — a webhook usually
            lands within seconds, so reload if they still look locked.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-4">
        <Section
          title="Plan"
          note="One plan, two prices. Pro unlocks every chapter of the course as it grows."
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">
              {viewer.pro ? "Pro" : "Free"}
            </span>
            {viewer.pro && subscription?.currentPeriodEnd && (
              <span className="text-[11px] text-[var(--muted)]">
                {subscription.cancelAtPeriodEnd ? "access until" : "renews"}{" "}
                {when(subscription.currentPeriodEnd)} · {subscription.interval}
              </span>
            )}
            {!billingConfigured() && (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-700">
                local billing
              </span>
            )}
          </div>
          <BillingActions
            pro={viewer.pro}
            configured={billingConfigured()}
            cancelsOn={
              viewer.pro && subscription?.cancelAtPeriodEnd && subscription.currentPeriodEnd
                ? when(subscription.currentPeriodEnd)
                : null
            }
            hasBilling={Boolean(subscription?.providerCustomerId)}
          />
        </Section>

        <Section title="Handle" note="Your public name across studies, notes and duels.">
          <HandleForm handle={viewer.handle} />
        </Section>

        <Section
          title="Email"
          note="Used for sign-in, confirmations and password resets."
        >
          <EmailForm email={viewer.email} verified={viewer.emailVerified} />
        </Section>

        <Section title="Password" note="At least eight characters. Signs out other devices.">
          <PasswordForm />
        </Section>

        <Section
          title="Devices"
          note="Sessions last 30 days. Changing your password ends all of them but this one."
        >
          <SessionsBlock
            sessions={sessions.map((session) => ({
              id: session.id,
              label: session.userAgent ?? "Unknown browser",
              current: session.id === token,
              createdAt: when(session.createdAt),
            }))}
          />
        </Section>

        <Section
          title="Your data"
          note="Everything the account holds — games with their PGN, studies, ratings, lesson history, devices — as one JSON file."
        >
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/api/account/export"
              className="rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs transition hover:border-[var(--accent)]"
            >
              Download my data
            </a>
            <span className="text-[11px] text-[var(--muted)]">
              {games} game{games === 1 ? "" : "s"} · {studies} published stud
              {studies === 1 ? "y" : "ies"}
            </span>
          </div>
        </Section>

        <Section
          title="Delete account"
          note="Permanent. Download a copy first — there is no way back to the account afterwards."
        >
          <DeleteAccountForm handle={viewer.handle} />
        </Section>
      </div>
    </main>
  );
}
