"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { resetPassword } from "@/app/auth/actions";

const inputClass =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]";

/**
 * Sets a new password from a one-hour token. The server re-checks the token on
 * submit, so an expired link fails here rather than silently reusing it.
 */
export default function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await resetPassword({ token, password });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/login?reset=1");
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[11px] uppercase tracking-wider text-[var(--muted)]">
          New password
        </span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="at least 8 characters"
          autoComplete="new-password"
          minLength={8}
          className={inputClass}
          required
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[11px] uppercase tracking-wider text-[var(--muted)]">
          Repeat it
        </span>
        <input
          type="password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          placeholder="same password"
          autoComplete="new-password"
          minLength={8}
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
        {busy ? "Saving…" : "Set the new password"}
      </button>
      <p className="text-[11px] text-[var(--muted)]">
        Setting it signs out every other device that is still logged in.
      </p>
    </form>
  );
}