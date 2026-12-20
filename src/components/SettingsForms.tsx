"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  changeHandle,
  changePassword,
  deleteAccount,
  requestEmailChange,
  signOutOtherDevices,
} from "@/app/settings/actions";
import { resendVerification } from "@/app/auth/actions";

const input =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]";
const label = "text-[11px] uppercase tracking-wider text-[var(--muted)]";
const primary =
  "rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60";
const quiet =
  "rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs transition hover:border-[var(--accent)] disabled:opacity-60";

function Notice({ error, message }: { error: string | null; message: string | null }) {
  if (!error && !message) return null;
  return (
    <p
      className={`rounded-md px-3 py-2 text-xs ${
        error
          ? "border border-red-500/40 bg-red-500/10 text-red-700"
          : "border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--text)]"
      }`}
      role="status"
    >
      {error ?? message}
    </p>
  );
}

/* ------------------------------------------------------------------ handle */

export function HandleForm({ handle }: { handle: string }) {
  const router = useRouter();
  const [value, setValue] = useState(handle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await changeHandle({ handle: value });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setMessage(result.message ?? "Saved.");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <label className="flex flex-col gap-1.5">
        <span className={label}>Public handle</span>
        <div className="flex items-center gap-2">
          <span className="text-sm text-[var(--muted)]">@</span>
          <input
            value={value}
            onChange={(event) => {
              setValue(event.target.value.toLowerCase());
              // A stale "that handle is reserved" next to a different value is
              // worse than no feedback at all.
              setError(null);
              setMessage(null);
            }}
            className={input}
            maxLength={20}
            pattern="[a-z0-9_]{3,20}"
            required
          />
        </div>
      </label>
      <p className="text-[11px] leading-relaxed text-[var(--muted)]">
        Shown on studies, notes and duels. Your profile URL changes with it, so
        links you already shared will stop working.
      </p>
      {!/^[a-z0-9_]{3,20}$/.test(value) && (
        <p className="text-[11px] text-[var(--muted)]">
          3–20 characters: lowercase letters, digits or underscore.
        </p>
      )}
      <Notice error={error} message={message} />
      <div>
        <button type="submit" className={primary} disabled={busy || value === handle}>
          {busy ? "Saving…" : "Save handle"}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------- email */

export function EmailForm({
  email,
  verified,
}: {
  email: string;
  verified: boolean;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    setDevLink(null);
    const result = await requestEmailChange({ email: value });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setMessage(result.message ?? "Confirmation sent.");
    setDevLink(result.devLink ?? null);
  }

  async function resend() {
    if (resending) return;
    setResending(true);
    setError(null);
    setMessage(null);
    const result = await resendVerification();
    setResending(false);
    if (!result.ok) return setError(result.error);
    setMessage(result.message ?? "Sent.");
    setDevLink(result.devLink ?? null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{email}</span>
        {verified ? (
          <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--text)]">
            confirmed
          </span>
        ) : (
          <>
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700">
              unconfirmed
            </span>
            <button type="button" onClick={resend} disabled={resending} className={quiet}>
              {resending ? "Sending…" : "Resend link"}
            </button>
          </>
        )}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className={label}>Move to a new address</span>
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="new@example.com"
              autoComplete="email"
              className={`${input} sm:flex-1`}
              required
            />
            <button type="submit" className={primary} disabled={busy}>
              {busy ? "Sending…" : "Send link"}
            </button>
          </div>
        </label>
      </form>

      {devLink && (
        <a
          href={devLink}
          className="break-all rounded-md border border-[var(--accent)]/50 px-3 py-2 text-[11px] text-[var(--accent)] underline"
        >
          No mail server configured — open the local link
        </a>
      )}
      <Notice error={error} message={message} />
    </div>
  );
}

/* ---------------------------------------------------------------- password */

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await changePassword({ current, next });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setMessage(result.message ?? "Password changed.");
    setCurrent("");
    setNext("");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <label className="flex flex-col gap-1.5">
        <span className={label}>Current password</span>
        <input
          type="password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          autoComplete="current-password"
          className={input}
          required
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>New password</span>
        <input
          type="password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          className={input}
          required
        />
      </label>
      <Notice error={error} message={message} />
      <div>
        <button type="submit" className={primary} disabled={busy}>
          {busy ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- sessions */

export function SessionsBlock({
  sessions,
}: {
  sessions: { id: string; label: string; current: boolean; createdAt: string }[];
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function revokeOthers() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await signOutOtherDevices();
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setMessage(result.message ?? "Done.");
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-[var(--line)] rounded-lg border border-[var(--line)]">
        {sessions.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-xs">{session.label}</span>
              <span className="text-[11px] text-[var(--muted)]">
                signed in {session.createdAt}
              </span>
            </span>
            {session.current && (
              <span className="shrink-0 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10px]">
                this device
              </span>
            )}
          </li>
        ))}
      </ul>
      <Notice error={error} message={message} />
      <div>
        {sessions.length <= 1 ? (
          <p className="text-[11px] text-[var(--muted)]">
            No other devices are signed in.
          </p>
        ) : (
          <button type="button" onClick={revokeOthers} disabled={busy} className={quiet}>
            {busy ? "Signing out…" : "Sign out other devices"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- delete */

export function DeleteAccountForm({ handle }: { handle: string }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await deleteAccount({ password, handle: typed });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    router.push("/");
    router.refresh();
  }

  if (!armed) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[11px] leading-relaxed text-[var(--muted)]">
          Deleting removes your account, duels, repertoires and subscription.
          Studies and finished games stay, with their author blanked: other
          people replied to them.
        </p>
        <div>
          <button
            type="button"
            onClick={() => setArmed(true)}
            className="rounded-lg border border-[#e0564b]/50 px-3.5 py-2 text-xs text-[#c64a40] transition hover:border-[#e0564b]"
          >
            Delete my account…
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <label className="flex flex-col gap-1.5">
        <span className={label}>
          Type <span className="font-mono text-[var(--text)]">{handle}</span> to confirm
        </span>
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={handle}
          className={input}
          required
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>Password</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          className={input}
          required
        />
      </label>
      <Notice error={error} message={null} />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-[#e0564b] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60"
        >
          {busy ? "Deleting…" : "Delete for good"}
        </button>
        <button type="button" onClick={() => setArmed(false)} className={quiet}>
          Keep my account
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ billing */

export function BillingActions({
  pro,
  configured,
  cancelsOn,
  hasBilling,
}: {
  pro: boolean;
  configured: boolean;
  cancelsOn?: string | null;
  /** A Stripe customer exists, so past invoices are still reachable. */
  hasBilling?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function go(kind: "checkout" | "portal", plan?: "monthly" | "yearly") {
    if (busy) return;
    setBusy(kind + (plan ?? ""));
    setError(null);
    try {
      const response = await fetch(`/api/billing/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "checkout" ? { plan } : {}),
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
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {pro ? (
        <>
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            {cancelsOn
              ? `Canceled — Pro stays on until ${cancelsOn}, then the account drops to Free. Turn it back on in the billing portal.`
              : `Pro is active. ${configured ? "Manage the card and invoices in the billing portal." : "This is a local grant, so there is no card on file."}`}
          </p>
          <div className="flex flex-wrap gap-2">
            {configured && (
              <button type="button" onClick={() => go("portal")} className={quiet}>
                {busy === "portal" ? "Opening…" : "Manage billing"}
              </button>
            )}
            <Link href="/pricing" className={quiet}>
              See the plans
            </Link>
            {!configured && (
              <button
                type="button"
                onClick={async () => {
                  if (busy) return;
                  setBusy("cancel");
                  try {
                    await fetch("/api/billing/dev-cancel", { method: "POST" });
                    router.refresh();
                  } finally {
                    setBusy(null);
                  }
                }}
                disabled={busy !== null}
                className={quiet}
                title="Turn the local grant off so the free plan can be tested"
              >
                {busy === "cancel" ? "Ending…" : "End local grant"}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            Every Pro chapter, plus the full lesson library as it grows.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/pricing" className={primary}>
              Upgrade to Pro
            </Link>
            {configured && hasBilling && (
              <button type="button" onClick={() => go("portal")} className={quiet}>
                {busy === "portal" ? "Opening…" : "Billing history"}
              </button>
            )}
          </div>
        </>
      )}
      <Notice error={error} message={null} />
    </div>
  );
}