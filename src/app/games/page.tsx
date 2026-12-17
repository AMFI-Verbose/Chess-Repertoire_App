import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { deleteGame } from "@/app/actions";
import DeleteGameButton from "@/components/DeleteGameButton";
import { botById, opponentLabel } from "@/lib/bots";
import { timeControlLabel } from "@/lib/gameOptions";
import { pgnHeader } from "@/lib/chess";
import { getViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your games · Chess Repertoire" };

const FILTERS = [
  { id: "all", label: "All" },
  { id: "win", label: "Wins" },
  { id: "draw", label: "Draws" },
  { id: "loss", label: "Losses" },
] as const;

const RESULT_STYLE: Record<string, { label: string; color: string; text: string }> = {
  win: { label: "Win", color: "#81b64c", text: "#0b1602" },
  loss: { label: "Loss", color: "#e0564b", text: "#2a0503" },
  draw: { label: "Draw", color: "#c2a35a", text: "#1b1300" },
};

type Analysis = {
  accuracyWhite: number;
  accuracyBlack: number;
  acplWhite: number;
  acplBlack: number;
  ratedWhite?: number;
  ratedBlack?: number;
};

/**
 * The review writes one JSON blob per game: `{version, plies, grades, evals,
 * summary}`. What the list needs is inside `summary` — reading the top level
 * (the pre-summary layout) made every reviewed game still say "not reviewed".
 */
function parseAnalysis(raw: string | null): Analysis | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { summary?: Analysis };
    if (!parsed.summary) return null;
    if (typeof parsed.summary.accuracyWhite !== "number") return null;
    return parsed.summary;
  } catch {
    return null;
  }
}

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string; q?: string }>;
}) {
  const [{ result, q }, viewer] = await Promise.all([searchParams, getViewer()]);
  const filter = FILTERS.some((entry) => entry.id === result) ? result! : "all";
  const needle = (q ?? "").trim().toLowerCase();

  // The personal shelf holds the viewer's own games plus the legacy anonymous
  // games that predate accounts; other accounts' games never appear here. This
  // matches canWriteGame, so a row shown deletable is actually deletable.
  const where = viewer
    ? { OR: [{ userId: viewer.id }, { userId: null }] }
    : { userId: null };
  const games = await prisma.game.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { _count: { select: { mistakes: true } } },
  });

  // Opponents live in two places: the PGN headers of imported/challenge games
  // and the bot table for engine games. Search both so one box covers all.
  const searchText = (game: (typeof games)[number]) =>
    game.kind === "engine"
      ? opponentLabel(game.botId, game.level).toLowerCase()
      : `${pgnHeader(game.pgn, "White")} ${pgnHeader(game.pgn, "Black")}`.toLowerCase();

  const visible = games.filter(
    (game) =>
      (filter === "all" || game.result === filter) &&
      (needle === "" || searchText(game).includes(needle)),
  );

  const wins = games.filter((game) => game.result === "win").length;
  const draws = games.filter((game) => game.result === "draw").length;
  const losses = games.filter((game) => game.result === "loss").length;
  const played = wins + draws + losses;

  const stats = [
    { label: "Games", value: played },
    { label: "Wins", value: wins },
    { label: "Draws", value: draws },
    {
      label: "Win rate",
      value: played === 0 ? "—" : `${Math.round((wins / played) * 100)}%`,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl 2xl:max-w-[1440px] px-6 py-10">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
            games
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Your games</h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--muted)]">
            Every finished game against one of the characters is stored here as a PGN, so it can
            be replayed, graded move by move, and exported.
          </p>
        </div>
        <Link
          href="/import"
          className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs transition hover:border-[var(--accent)]"
        >
          Import a PGN →
        </Link>
      </header>

      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3"
          >
            <p className="text-lg font-semibold tabular-nums">{stat.value}</p>
            <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
              {stat.label}
            </p>
          </div>
        ))}
      </div>

      {games.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-1">
            {FILTERS.map((entry) => (
              <Link
                key={entry.id}
                href={{
                  pathname: "/games",
                  query: {
                    ...(entry.id === "all" ? {} : { result: entry.id }),
                    ...(needle ? { q } : {}),
                  },
                }}
                aria-current={filter === entry.id ? "true" : undefined}
                className={`rounded-md px-2.5 py-1 text-[11px] transition ${
                  filter === entry.id
                    ? "bg-[var(--accent)] text-[#0b1602] font-medium"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {entry.label}
              </Link>
            ))}
          </div>
          <form className="flex items-center gap-2" action="/games">
            {filter !== "all" && <input type="hidden" name="result" value={filter} />}
            <input
              type="search"
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search opponent"
              aria-label="Search games by opponent"
              className="w-40 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-[11px] outline-none transition focus:border-[var(--accent)]"
            />
          </form>
          {(filter !== "all" || needle) && (
            <span className="text-[11px] text-[var(--muted)]">
              {visible.length} of {games.length} ·{" "}
              <Link href="/games" className="underline">
                clear
              </Link>
            </span>
          )}
        </div>
      )}

      {games.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--line)] p-10 text-center">
          <p className="text-sm text-[var(--muted)]">
            No games yet. Hit Play, finish a game (mate, resign or flag), and it
            lands here.
          </p>
          <Link
            href="/play"
            className="mt-4 inline-block rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[#0b1602]"
          >
            Play a character
          </Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--line)] p-10 text-center">
          <p className="text-sm text-[var(--muted)]">
            No games match {needle ? `“${q}”` : "this filter"}.
          </p>
          <Link href="/games" className="mt-4 inline-block text-xs underline">
            Clear the filter
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((game) => {
            const style = RESULT_STYLE[game.result] ?? RESULT_STYLE.draw;
            // Only the account that played a game may delete it; games from
            // before accounts owned them stay open to any signed-in player.
            const canDelete = game.userId
              ? game.userId === viewer?.id
              : Boolean(viewer);
            const analysis = parseAnalysis(game.analysis);
            // Accuracy only exists for moves the engine could actually judge —
            // a game that never left the opening book has nothing to score.
            const yourRated = analysis
              ? game.playerColor === "white"
                ? analysis.ratedWhite
                : analysis.ratedBlack
              : undefined;
            const yourAccuracy =
              analysis && yourRated !== undefined && yourRated > 0
                ? game.playerColor === "white"
                  ? analysis.accuracyWhite
                  : analysis.accuracyBlack
                : null;

            return (
              <li
                key={game.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3"
              >
                {game.kind !== "engine" ? (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--line)] font-mono text-[9px] text-[var(--muted)]">
                    {game.kind === "duel" ? "VS" : "PGN"}
                  </span>
                ) : game.botId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={botById(game.botId).avatar}
                    alt={botById(game.botId).name}
                    className="h-8 w-8 shrink-0 rounded-full object-cover"
                    style={{ boxShadow: `0 0 0 1px ${botById(game.botId).accent}` }}
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--line)] font-mono text-[10px] text-[var(--muted)]">
                    SF
                  </span>
                )}

                <span
                  className="w-12 shrink-0 rounded-md py-1 text-center text-[11px] font-semibold"
                  style={{ background: style.color, color: style.text }}
                >
                  {style.label}
                </span>

                {/* min width, not min-w-0: with several chips to the right the
                    title column used to shrink to one letter per line. */}
                <span className="min-w-[140px] flex-1">
                  <Link
                    href={`/games/${game.id}`}
                    className="block truncate text-sm font-medium hover:text-[var(--accent)]"
                  >
                    {game.kind !== "engine"
                      ? `${pgnHeader(game.pgn, "White") || "White"} — ${
                          pgnHeader(game.pgn, "Black") || "Black"
                        }`
                      : `vs ${opponentLabel(game.botId, game.level)}`}
                  </Link>
                  <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                    {game.playerColor === "white" ? "White" : "Black"} ·{" "}
                    {timeControlLabel(game.timeControl)} ·{" "}
                    {Math.ceil(game.plies / 2)}{" "}
                    {Math.ceil(game.plies / 2) === 1 ? "move" : "moves"} ·{" "}
                    {new Intl.DateTimeFormat("en-GB", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(game.createdAt)}
                  </span>
                </span>

                {game._count.mistakes > 0 && (
                  <Link
                    href={`/train/mistakes?game=${game.id}`}
                    className="rounded-full border border-[#e0564b]/35 bg-[#e0564b]/5 px-2 py-0.5 text-[10.5px] text-[#c64a40] transition hover:border-[#e0564b]"
                  >
                    {game._count.mistakes} mistake{game._count.mistakes === 1 ? "" : "s"}
                  </Link>
                )}

                {yourAccuracy !== null ? (
                  <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px] tabular-nums text-[var(--muted)]">
                    {yourAccuracy.toFixed(1)}% accuracy
                  </span>
                ) : (
                  <span className="whitespace-nowrap rounded-full border border-dashed border-[var(--line)] px-2 py-0.5 text-[10.5px] text-[var(--muted)]">
                    {analysis ? "book only" : "not reviewed"}
                  </span>
                )}

                <Link
                  href={`/games/${game.id}`}
                  className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] transition hover:border-[var(--accent)]"
                >
                  Review →
                </Link>

                {canDelete && (
                  <form action={deleteGame.bind(null, game.id)}>
                  <DeleteGameButton
                    label={
                      game.kind !== "engine"
                        ? `${pgnHeader(game.pgn, "White") || "White"} vs ${
                            pgnHeader(game.pgn, "Black") || "Black"
                          }`
                        : `the game against ${opponentLabel(game.botId, game.level)}`
                    }
                  />
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
