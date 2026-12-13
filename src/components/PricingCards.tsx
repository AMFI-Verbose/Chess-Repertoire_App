"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { PLANS } from "@/lib/plans";

type PlanId = (typeof PLANS)[number]["id"];

/**
 * Two prices, one plan. The toggle only changes which Checkout Session is
 * opened; the entitlement itself is decided server-side after payment.
 */
export default function PricingCards({
  signedIn,
  pro,
  configured,
}: {
  signedIn: boolean;
  pro: boolean;
  configured: boolean;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId>("yearly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upgrade() {
    if (!signedIn) {
      router.push("/signup");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        setError(data.error ?? "That did not work. Try again.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const selected = PLANS.find((entry) => entry.id === plan)!;
  const perMonth = plan === "yearly" ? (selected.price / 12).toFixed(2) : null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="flex flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6">
        <h2 className="text-sm font-semibold">Free</h2>
        <p className="mt-1 text-[11px] text-[var(--muted)]">Keep playing. Forever.</p>
        <p className="mt-5 text-3xl font-semibold tracking-tight">$0</p>
        <ul className="mt-5 flex flex-1 flex-col gap-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
          <li>▸ Unlimited games against the characters</li>
          <li>▸ Full move-by-move review, accuracy and drills</li>
          <li>▸ The daily puzzle and practice mode</li>
          <li>▸ The first three chapters of the course</li>
          <li>▸ Repertoires, openings and community</li>
        </ul>
        <p className="mt-5 rounded-lg border border-[var(--line)] px-3 py-2 text-center text-xs text-[var(--muted)]">
          {pro ? "You are on Pro" : "Your current plan"}
        </p>
      </section>

      <section className="relative flex flex-col rounded-2xl border border-[var(--accent)] bg-[var(--panel)] p-6">
        <div className="absolute right-5 top-5 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-medium text-white">
          teaches the whole course
        </div>
        <h2 className="text-sm font-semibold">Pro</h2>
        <p className="mt-1 text-[11px] text-[var(--muted)]">Everything above, unlocked.</p>

        <div className="mt-4 flex gap-1 rounded-lg border border-[var(--line)] p-1">
          {PLANS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setPlan(entry.id)}
              aria-pressed={plan === entry.id}
              className={`flex-1 rounded-md px-2 py-1.5 text-[11px] transition ${
                plan === entry.id
                  ? "bg-[var(--accent)] font-medium text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {entry.label}
              {entry.id === "yearly" && (
                <span className={plan === entry.id ? "text-white/80" : "text-[var(--muted)]"}>
                  {" "}
                  · save 33%
                </span>
              )}
            </button>
          ))}
        </div>

        <p className="mt-4 text-3xl font-semibold tracking-tight">
          ${selected.price}
          <span className="ml-1.5 text-xs font-normal text-[var(--muted)]">
            {selected.cadence}
          </span>
        </p>
        {perMonth && (
          <p className="text-[11px] text-[var(--muted)]">${perMonth} a month, billed yearly</p>
        )}

        <ul className="mt-5 flex flex-1 flex-col gap-2 text-[12.5px] leading-relaxed">
          <li>▸ Every chapter of the course, including the ones still being written</li>
          <li>▸ Classes: set work for students, with a roster that fills itself in</li>
          <li>▸ The full lesson library as it grows</li>
          <li>▸ Cancel from Settings in two clicks</li>
          <li className="text-[var(--muted)]">▸ Everything in Free</li>
        </ul>

        {error && (
          <p className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={upgrade}
          disabled={busy || pro}
          className="mt-5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-60"
        >
          {pro ? "You have Pro" : busy ? "Opening checkout…" : `Get Pro — $${selected.price}`}
        </button>

        <p className="mt-2 text-center text-[10.5px] text-[var(--muted)]">
          {configured
            ? "Card handled by Stripe. Nothing is stored here."
            : "Local mode: no Stripe keys, so this grants Pro directly and takes no card."}
        </p>
      </section>
    </div>
  );
}