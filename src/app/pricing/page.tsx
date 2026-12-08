import Link from "next/link";

import PricingCards from "@/components/PricingCards";
import { getViewer } from "@/lib/auth";
import { billingConfigured } from "@/lib/billing";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Pricing · Chess Repertoire",
  description:
    "Free forever for engine games and reviews. Pro unlocks every chapter of the course.",
};

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const [{ checkout }, viewer] = await Promise.all([searchParams, getViewer()]);

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-12">
      <header className="mb-8 max-w-xl">
        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
          pricing
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          The games are free. The course is Pro.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          Playing, reviewing and drilling against the characters costs nothing and
          has no limit. Pro is for the part that takes weeks: the guided course,
          chapter by chapter, with the board answering your own moves.
        </p>
      </header>

      {checkout === "cancelled" && (
        <p className="mb-5 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-xs text-[var(--muted)]">
          Checkout was cancelled — nothing was charged.
        </p>
      )}

      <PricingCards
        signedIn={Boolean(viewer)}
        pro={Boolean(viewer?.pro)}
        configured={billingConfigured()}
      />

      <section className="mt-8 grid gap-4 text-[12px] leading-relaxed text-[var(--muted)] sm:grid-cols-2">
        <div>
          <p className="mb-1 font-medium text-[var(--text)]">Why not charge for games?</p>
          <p>
            A paywall in front of the board punishes the habit you want. The
            engine games, the review and the drill deck stay free, which is also
            what makes the free plan a real evaluation rather than a teaser.
          </p>
        </div>
        <div>
          <p className="mb-1 font-medium text-[var(--text)]">Cancelling</p>
          <p>
            Cancel from <Link href="/settings" className="underline">Settings</Link> at
            any point. Access runs to the end of the period you paid for, then the
            account drops back to Free with everything intact.
          </p>
        </div>
      </section>
    </main>
  );
}
