import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import ReviewSequence, { type ReviewMove } from "@/components/ReviewSequence";
import CopyPgn from "@/components/CopyPgn";
import PublishToCommunity from "@/components/PublishToCommunity";
import { START_FEN, normalizedFen, parsePgnGame, pgnHeader } from "@/lib/chess";
import { opponentLabel } from "@/lib/bots";
import { timeControlLabel, isUntimedTimeControl } from "@/lib/gameOptions";
import { getViewer } from "@/lib/auth";
import { mistakeCountForGame, syncMistakesFromAnalysis } from "@/lib/mistakes";

export const dynamic = "force-dynamic";

export default async function GamePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ply?: string }>;
}) {
  const { id } = await params;
  const { ply } = await searchParams;
  const initialPly = Math.max(0, Math.min(Number.parseInt(ply ?? "0", 10) || 0, 500));

  const [game, viewer] = await Promise.all([
    prisma.game.findUnique({ where: { id } }),
    getViewer(),
  ]);
  if (!game) notFound();

  // Old reviews predate the mistake trainer. Try the reshape once here, then
  // the marker prevents this game from being parsed on every visit.
  if (game.analysis && !game.mistakesSyncedAt) {
    try {
      await syncMistakesFromAnalysis(game.id, game.analysis);
    } catch {
      // The game review itself is unaffected.
    }
  }
  const mistakeCount = await mistakeCountForGame(game.id);

  // Result-only games (a duel resigned before the first move) have no line to
  // replay; render the empty review rather than a 404.
  const parsed = parsePgnGame(game.pgn) ?? (game.plies === 0 ? [] : null);
  if (!parsed) notFound();

  const moves: ReviewMove[] = parsed.map((move, index) => ({
    san: move.san,
    uci: move.uci,
    fen: move.fen,
    ply: index + 1,
  }));

  // Positions that exist in the ECO table are "book": the review labels them
  // that way instead of pretending it knows better than the opening.
  const normFens = moves.map((move) => normalizedFen(move.fen));
  const known =
    normFens.length > 0
      ? await prisma.opening.findMany({
          where: { epd: { in: normFens } },
          select: { epd: true },
        })
      : [];
  const knownEpds = new Set(known.map((row) => row.epd));
  const bookPlies = moves
    .filter((move) => knownEpds.has(normalizedFen(move.fen)))
    .map((move) => move.ply);

  const resultColor =
    game.result === "win" ? "#81b64c" : game.result === "loss" ? "#e0564b" : "#c2a35a";

  return (
    <ReviewSequence
      moves={moves}
      orientation={game.playerColor === "black" ? "black" : "white"}
      title={
        game.kind !== "engine"
          ? `${pgnHeader(game.pgn, "White") || "White"} — ${
              pgnHeader(game.pgn, "Black") || "Black"
            }`
          : `vs ${opponentLabel(game.botId, game.level)}`
      }
      subtitle={`${game.resultText} · ${
        timeControlLabel(game.timeControl)
      } · ${new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(game.createdAt)}`}
      backHref="/games"
      backLabel="All games"
      gameId={game.id}
      bookPlies={bookPlies}
      startFen={game.startFen || START_FEN}
      initialPly={initialPly}
      storedAnalysis={game.analysis}
      storedTree={game.analysisTree}
      extra={
        <div className="flex flex-col gap-2">
          <div
            className="rounded-lg px-3 py-2 text-center text-[11px] font-semibold"
            style={{ background: resultColor, color: "#0b1602" }}
          >
            {game.result.toUpperCase()} · {game.playerColor}
          </div>
          {mistakeCount > 0 && (
            <Link
              href={`/train/mistakes?game=${game.id}`}
              className="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-3 py-2 text-center text-[11px] font-medium text-[var(--text)] transition hover:border-[var(--accent)]"
            >
              Drill the {mistakeCount} mistake{mistakeCount === 1 ? "" : "s"} from this game →
            </Link>
          )}
          {game.externalUrl && (
            <a
              href={game.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-[var(--line)] px-3 py-2 text-center text-[11px] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
            >
              Original game ↗
            </a>
          )}
          <CopyPgn pgn={game.pgn} />
          <PublishToCommunity
            gameId={game.id}
            handle={viewer?.handle ?? null}
            verified={viewer?.emailVerified ?? false}
            defaultTitle={
              game.kind !== "engine"
                ? `${pgnHeader(game.pgn, "White") || "White"} vs ${pgnHeader(game.pgn, "Black") || "Black"}`
                : `${game.playerColor === "white" ? "White" : "Black"} vs ${opponentLabel(
                    game.botId,
                    game.level,
                  )}`
            }
            defaultSubtitle={`${game.resultText || game.result}${
              isUntimedTimeControl(game.timeControl) ? "" : ` · ${game.timeControl}`
            }`}
          />
          <details className="rounded-lg border border-[var(--line)] p-2">
            <summary className="cursor-pointer text-[11px] text-[var(--muted)]">
              Show PGN
            </summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-[var(--muted)]">
              {game.pgn}
            </pre>
          </details>
        </div>
      }
    />
  );
}
