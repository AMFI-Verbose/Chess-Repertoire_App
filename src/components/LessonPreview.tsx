"use client";

import { Chessboard } from "react-chessboard";

import { DARK_SQUARE, LIGHT_SQUARE } from "@/lib/boardTheme";

/**
 * The paid lesson's starting position, shown but not playable. It is the real
 * FEN from the lesson, so what is behind the paywall is visibly the lesson
 * itself rather than a screenshot.
 */
export default function LessonPreview({ fen, caption }: { fen: string; caption: string }) {
  return (
    <figure className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="relative">
        <div className="pointer-events-none select-none opacity-70" aria-hidden>
          <Chessboard
            options={{
              id: "locked-preview",
              position: fen,
              allowDragging: false,
              lightSquareStyle: LIGHT_SQUARE,
              darkSquareStyle: DARK_SQUARE,
            }}
          />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/20 to-transparent" />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--line)] bg-[var(--panel)]/95 px-3 py-1 text-[11px] font-medium">
          🔒 Pro
        </span>
      </div>
      <figcaption className="border-t border-[var(--line)] px-3 py-2 text-[10.5px] leading-relaxed text-[var(--muted)]">
        {caption}
      </figcaption>
    </figure>
  );
}