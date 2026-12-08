"use client";

import { useState } from "react";
import Link from "next/link";

import { requestPasswordReset } from "@/app/auth/actions";

const inputClass =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]";

/**
 * Always the same answer, whatever the address: whether an account exists is
 * not something this form is willing to reveal.
 */
export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ devLink?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await requestPasswordReset({ email });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSent({ devLink: result.devLink });
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium text-[var(--accent)]">Check your inbox</p>
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          If an account uses that address, a reset link is on its way. It expires
          in one hour and works once.
        </p>
        {sent.devLink && (
          <a
            href={sent.devLink}
            className="break-all rounded-md border border-[var(--accent)]/50 px-3 py-2 text-xs text-[var(--accent)] underline"
          >
            No mail server configured — open your reset link (local mode)
          </a>
        )}
        <Link
          href="/login"
          className="text-xs text-[var(--muted)] underline hover:text-[var(--text)]"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[11px] uppercase tracking-wider text-[var(--muted)]">
          Account email
        </span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          className={inputClass}
          required
        />
      </label>
      {error && (
        <p className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-60"
      >
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <p className="text-[11px] text-[var(--muted)]">
        Handles cannot be reset — use the address the account was created with.
      </p>
    </form>
  );
}