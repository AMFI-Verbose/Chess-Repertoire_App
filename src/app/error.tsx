"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Route-level error boundary. Renders inside the root layout, so the nav stays
 * usable; the retry re-runs the segment's server render without a reload.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);

  const digest = error.digest;

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-6xl flex-col justify-center px-6 py-10 2xl:max-w-[1440px]">
      <p className="mb-3 text-[11px] uppercase tracking-[0.2em] text-[#e0564b]">
        something broke
      </p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        This view failed to load.
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--muted)]">
        The rest of the app is fine — your games, repertoires and reviews are
        stored server-side and were not touched. Retrying re-runs this page.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm transition hover:border-[var(--accent)]"
        >
          Home
        </Link>
      </div>

      {digest ? (
        <p className="mt-6 font-mono text-[11px] text-[var(--muted)]">
          reference {digest}
        </p>
      ) : null}
    </main>
  );
}