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
  resignDuel,
  REVIEW_PREFIX,
} from "../src/lib/duels";

const HOST = process.env.DUEL_HOST ?? "cjp";
const GUEST = process.env.DUEL_GUEST ?? "guest2";
const THIRD = process.env.DUEL_THIRD ?? "guest1";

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
  const third = await prisma.user.findUnique({ where: { handle: THIRD } });
  if (!host || !guest) throw new Error(`Need accounts "${HOST}" and "${GUEST}"`);
  if (!third) throw new Error(`Need a third account "${THIRD}"`);

  const duel = await createDuel({
    hostId: host.id,
    timeControl: "10+0",
    color: "white",
    visibility: "private",
  });
  console.log(`created duel ${duel.code} (${HOST} hosts as white)`);
  const codes: string[] = [duel.code];

  try {
    const accepted = await acceptDuel(duel.code, guest.id);
    check("accept sets status playing", accepted.status === "playing");

    // A signed-in stranger to the game must not be able to resign it.
    let thirdRejected = false;
    try {
      await resignDuel(duel.code, third.id);
    } catch {
      thirdRejected = true;
    }
    check("a non-player cannot resign", thirdRejected);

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

    // A real participant can resign: the guest (black) concedes, white wins.
    const resignDuelRow = await createDuel({
      hostId: host.id,
      timeControl: "10+0",
      color: "white",
      visibility: "private",
    });
    await acceptDuel(resignDuelRow.code, guest.id);
    let thirdRejectedResign = false;
    try {
      await resignDuel(resignDuelRow.code, third.id);
    } catch {
      thirdRejectedResign = true;
    }
    check("a non-player cannot resign the second duel", thirdRejectedResign);

    // Host opens one move so the archived game has a replayable line; then the
    // guest (black) resigns.
    const open = await moveDuel({
      code: resignDuelRow.code,
      userId: host.id,
      from: "e2",
      to: "e4",
    });
    if (!open.ok) throw new Error(`host opening: ${open.error}`);

    await resignDuel(resignDuelRow.code, guest.id);
    const settledResign = await prisma.duel.findUnique({ where: { code: resignDuelRow.code } });
    check("resign finishes the duel", settledResign?.status === "finished");
    check("resign winner is white", settledResign?.winner === "white", settledResign?.winner ?? "");

    const resignHostGame = await prisma.game.findUnique({
      where: { externalId: `${REVIEW_PREFIX}${resignDuelRow.code}:${host.id}` },
    });
    const resignGuestGame = await prisma.game.findUnique({
      where: { externalId: `${REVIEW_PREFIX}${resignDuelRow.code}:${guest.id}` },
    });
    check("resign host archived as winner", resignHostGame?.result === "win", resignHostGame?.result);
    check("resign guest archived as loser", resignGuestGame?.result === "loss", resignGuestGame?.result);

    codes.push(resignDuelRow.code);
  } finally {
    if (process.env.DUEL_KEEP === "1") {
      console.log(`kept duel(s) ${codes.join(", ")} for inspection (DUEL_KEEP=1)`);
      process.exit(failures === 0 ? 0 : 1);
    }
    let removed = 0;
    for (const code of codes) {
      const games = await prisma.game.deleteMany({
        where: { externalId: { startsWith: REVIEW_PREFIX + code + ":" } },
      });
      removed += games.count;
      await prisma.duel.deleteMany({ where: { code } });
    }
    console.log(`cleaned up ${removed} archived game(s) and ${codes.length} duel(s)`);
  }

  console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main();