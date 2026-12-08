import Link from "next/link";

export const metadata = {
  title: "Not found · Chess Repertoire",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-6xl flex-col justify-center px-6 py-10 2xl:max-w-[1440px]">
      <p className="mb-3 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
        404
      </p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        This page isn&rsquo;t on the board.
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--muted)]">
        The link may be stale, or the game, player or study it pointed at has
        been removed. Nothing else is affected.
      </p>
      <div className="mt-8 flex flex-wrap gap-2">
        <Link
          href="/"
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
        >
          Home
        </Link>
        <Link
          href="/play"
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm transition hover:border-[var(--accent)]"
        >
          Play
        </Link>
        <Link
          href="/games"
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm transition hover:border-[var(--accent)]"
        >
          Your games
        </Link>
      </div>
    </main>
  );
}