/**
 * Rated puzzle integrity against the real database: one puzzle moves a
 * player's rating at most once per day, so a resubmitted attempt cannot farm
 * Elo, and the rating snapshot chain stays consistent.
 *
 * Run with: npx tsx scripts/check-puzzle-rating.mts
 * Everything it creates is deleted again at the end.
 */
import { prisma } from "../src/lib/prisma";
import {
  getPlayerRating,
  recordPuzzleAttemptForUser,
} from "../src/lib/player-ratings";

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

async function main() {
  const stamp = Date.now();
  const user = await prisma.user.create({
    data: {
      email: `qa-puzzle-${stamp}@local.test`,
      handle: `qapz${stamp}`.slice(0, 20),
      passwordHash: "x",
    },
  });
  const puzzle = await prisma.puzzle.create({
    data: {
      id: `qa-puzzle-${stamp}`,
      fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      solution: "e2e4",
      rating: 2200,
      title: "qa integrity probe",
    },
  });

  try {
    const before = await getPlayerRating(user.id, "puzzle");
    if (!before) throw new Error("puzzle rating row missing");

    const first = await recordPuzzleAttemptForUser({
      userId: user.id,
      puzzleId: puzzle.id,
      puzzleRating: puzzle.rating,
      solved: true,
    });
    check("first solve moves the rating up", first.ratingAfter > first.ratingBefore);

    const rowsAfterFirst = await prisma.puzzleAttempt.count({
      where: { userId: user.id, puzzleId: puzzle.id },
    });
    check("first solve writes one attempt", rowsAfterFirst === 1, String(rowsAfterFirst));

    const replay = await recordPuzzleAttemptForUser({
      userId: user.id,
      puzzleId: puzzle.id,
      puzzleRating: puzzle.rating,
      solved: true,
    });
    check(
      "same-day replay does not move the rating",
      replay.ratingAfter === first.ratingAfter && replay.ratingBefore === first.ratingAfter,
      `${replay.ratingBefore} -> ${replay.ratingAfter}`,
    );

    const rowsAfterReplay = await prisma.puzzleAttempt.count({
      where: { userId: user.id, puzzleId: puzzle.id },
    });
    check("replay writes no second attempt", rowsAfterReplay === 1, String(rowsAfterReplay));

    const after = await getPlayerRating(user.id, "puzzle");
    check("games counter counted one attempt", after?.games === 1, String(after?.games));

    // Backdate the attempt past the window: the puzzle becomes rated again.
    await prisma.puzzleAttempt.updateMany({
      where: { userId: user.id, puzzleId: puzzle.id },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const nextDay = await recordPuzzleAttemptForUser({
      userId: user.id,
      puzzleId: puzzle.id,
      puzzleRating: puzzle.rating,
      solved: true,
    });
    check(
      "after the window the puzzle is rated again",
      nextDay.ratingAfter !== replay.ratingAfter || nextDay.ratingAfter > nextDay.ratingBefore,
      `${nextDay.ratingBefore} -> ${nextDay.ratingAfter}`,
    );
  } finally {
    // Puzzle first: attempts cascade from it. Deleting the user first would
    // SetNull them into the anonymous history.
    await prisma.puzzle.delete({ where: { id: puzzle.id } });
    await prisma.user.delete({ where: { id: user.id } });
    console.log("cleaned up the throwaway account and puzzle");
  }

  if (failures > 0) {
    console.error(`\n${failures} check${failures === 1 ? "" : "s"} failed`);
    process.exit(1);
  }
  console.log("\nall puzzle-rating checks passed");
}

main();
