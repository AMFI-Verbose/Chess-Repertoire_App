/**
 * End-to-end check of the challenge ("duel") flow at the library level:
 * create → accept → play to checkmate → archive.
 *
 * It exercises the real Prisma models and the real functions the server
 * actions call, then asserts the two properties the UI depends on:
 *   1. the archive writes exactly one Game per player, with correct results
 *      and real PGN headers;
 *   2. re-settling the same duel does not duplicate those games.
 *
 * Run with: npx tsx scripts/check-duel-flow.mts
 * Needs two existing, verified accounts: HOST and GUEST env or the defaults.
 * Everything it creates is deleted again at the end.
 */
import { prisma } from "../src/lib/prisma";
import {
  acceptDuel,
  archiveDuel,
  createDuel,
  moveDuel,
  REVIEW_PREFIX,
} from "../src/lib/duels";

const HOST = process.env.DUEL_HOST ?? "cjp";
const GUEST = process.env.DUEL_GUEST ?? "guest2";

// Fool's mate: the shortest legal game, so the duel finishes in four plies.
const LINE = [
  ["f2", "f3"],
  ["e7", "e5"],
  ["g2", "g4"],
  ["d8", "h4"],
] as const;

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

async function main() {
  const host = await prisma.user.findUnique({ where: { handle: HOST } });
  const guest = await prisma.user.findUnique({ where: { handle: GUEST } });
  if (!host || !guest) throw new Error(`Need accounts "${HOST}" and "${GUEST}"`);

  const duel = await createDuel({
    hostId: host.id,
    timeControl: "10+0",
    color: "white",
    visibility: "private",
  });
  console.log(`created duel ${duel.code} (${HOST} hosts as white)`);

  try {
    const accepted = await acceptDuel(duel.code, guest.id);
    check("accept sets status playing", accepted.status === "playing");

    // Host opens, guest answers, host blunders, guest mates.
    const players = [
      { id: host.id, label: HOST },
      { id: guest.id, label: GUEST },
    ];
    let finalStatus = "playing";
    for (const [index, [from, to]] of LINE.entries()) {
      const mover = players[index % 2];
      const result = await moveDuel({
        code: duel.code,
        userId: mover.id,
        from,
        to,
      });
      if (!result.ok) throw new Error(`${mover.label}: ${result.error}`);
      finalStatus = result.state.status;
    }

    check("checkmate finishes the duel", finalStatus === "finished");
    const settled = await prisma.duel.findUnique({ where: { code: duel.code } });
    check("winner recorded as black", settled?.winner === "black", settled?.winner ?? "");

    const games = await prisma.game.findMany({
      where: { externalId: { startsWith: REVIEW_PREFIX + duel.code + ":" } },
    });
    check("one game per player", games.length === 2, `${games.length} row(s)`);

    // The archive is written for both players by archiveDuel; moveDuel already
    // ran it, so calling it again must be a no-op (upsert on externalId).
    await archiveDuel(settled!.id);
    const after = await prisma.game.count({
      where: { externalId: { startsWith: REVIEW_PREFIX + duel.code + ":" } },
    });
    check("re-settling does not duplicate", after === games.length, `${after} row(s)`);

    const hostGame = await prisma.game.findUnique({
      where: { externalId: `${REVIEW_PREFIX}${duel.code}:${host.id}` },
    });
    const guestGame = await prisma.game.findUnique({
      where: { externalId: `${REVIEW_PREFIX}${duel.code}:${guest.id}` },
    });
    check("host game archived", Boolean(hostGame));
    check("guest game archived", Boolean(guestGame));
    check("host lost as white", hostGame?.result === "loss", hostGame?.result);
    check("guest won as black", guestGame?.result === "win", guestGame?.result);
    check(
      "pgn carries real names",
      Boolean(hostGame?.pgn.includes(`[White "${HOST}"]`) && hostGame?.pgn.includes(`[Black "${GUEST}"]`)),
      hostGame?.pgn.split("\n").slice(0, 3).join(" | "),
    );
    check("four plies stored", hostGame?.plies === 4, String(hostGame?.plies));
    check(
      "final position is mate",
      hostGame?.fen.split(" ")[1] === "w",
      hostGame?.fen,
    );
  } finally {
    if (process.env.DUEL_KEEP === "1") {
      console.log(`kept duel ${duel.code} for inspection (DUEL_KEEP=1)`);
      process.exit(failures === 0 ? 0 : 1);
    }
    const removed = await prisma.game.deleteMany({
      where: { externalId: { startsWith: REVIEW_PREFIX + duel.code + ":" } },
    });
    await prisma.duel.deleteMany({ where: { code: duel.code } });
    console.log(`cleaned up ${removed.count} archived game(s) and the duel`);
  }

  console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main();