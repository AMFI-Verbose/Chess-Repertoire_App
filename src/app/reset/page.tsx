import Link from "next/link";

import ResetForm from "@/components/ResetForm";
import { peekResetToken } from "@/lib/mail";

export const dynamic = "force-dynamic";

export const metadata = { title: "Choose a new password · Chess Repertoire" };

export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const valid = token ? await peekResetToken(token) : null;

  return (
    <main className="mx-auto max-w-md px-6 py-14">
      <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
        account
      </p>
      {valid && token ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            This link is good for one use. Anyone signed in elsewhere will be
            signed out when you save.
          </p>
          <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <ResetForm token={token} />
          </div>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">This reset link expired</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            Reset links last an hour and can only be used once. Ask for a fresh one
            and it will arrive in a moment.
          </p>
          <Link
            href="/forgot"
            className="mt-6 inline-block rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          >
            Send another link
          </Link>
        </>
      )}
    </main>
  );
}
