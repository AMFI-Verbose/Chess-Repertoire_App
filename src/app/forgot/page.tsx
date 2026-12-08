import Link from "next/link";

import ForgotForm from "@/components/ForgotForm";

export const metadata = { title: "Reset a password · Chess Repertoire" };

export default function ForgotPage() {
  return (
    <main className="mx-auto max-w-md px-6 py-14">
      <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
        account
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
        Enter the address on the account and we will send a link that lets you
        set a new one.
      </p>
      <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <ForgotForm />
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-[var(--muted)]">
        Remembered it? <Link href="/login" className="underline">Sign in</Link>.
      </p>
    </main>
  );
}
