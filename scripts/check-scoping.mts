/**
 * Ownership scoping against the real database: repertoires belong to the
 * account that built them, and mistake-drill cards only come from the games
 * the viewer can see on their own shelf (plus legacy ownerless rows).
 *
 * Run with: npx tsx scripts/check-scoping.mts
 * Everything it creates is deleted again at the end.
 */
import { prisma } from "../src/lib/prisma";
import {
  canPublishGame,
  canSeeOwned,
  canWriteRepertoire,
  visibleOwnerScope,
} from "../src/lib/access";
import {
  mistakeScopeFor,
  mistakeStatsFor,
  nextMistakeFor,
  submitMistakeAttemptFor,
} from "../src/lib/mistakes";

const HOST = process.env.DUEL_HOST ?? "cjp";
const OTHER = process.env.DUEL_GUEST ?? "guest2";
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const PGN = `[Event "Scope check"]\n[White "a"]\n[Black "b"]\n[Result "*"]\n\n1. e4 *`;

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

async function main() {
  const host = await prisma.user.findUnique({ where: { handle: HOST } });
  const other = await prisma.user.findUnique({ where: { handle: OTHER } });
  if (!host || !other) throw new Error(`Need accounts "${HOST}" and "${OTHER}"`);

  console.log("ownership predicates");
  check("owner sees own row", canSeeOwned({ userId: host.id }, host.id));
  check("owner does not see another account's row", !canSeeOwned({ userId: other.id }, host.id));
  check("legacy row is visible to a signed-in viewer", canSeeOwned({ userId: null }, host.id));
  check("legacy row is visible to a visitor", canSeeOwned({ userId: null }, null));
  check("owner writes own repertoire", canWriteRepertoire({ userId: host.id }, host.id));
  check("non-owner cannot write repertoire", !canWriteRepertoire({ userId: other.id }, host.id));
  check("legacy repertoire stays writable", canWriteRepertoire({ userId: null }, host.id));
  check("non-owner cannot publish someone else's game", !canPublishGame({ userId: other.id }, host.id));
  check("owner can publish own game", canPublishGame({ userId: host.id }, host.id));
  check("legacy game can be published", canPublishGame({ userId: null }, host.id));

  const createdRepertoires: string[] = [];
  const createdGames: string[] = [];

  try {
    console.log("repertoire listing scope");
    const makeRepertoire = async (userId: string | null, name: string) => {
      const row = await prisma.repertoire.create({
        data: {
          name,
          side: "white",
          userId,
          nodes: { create: { san: "", uci: "", fen: START_FEN, ply: 0, isMain: true } },
        },
      });
      createdRepertoires.push(row.id);
      return row;
    };
    const hostRep = await makeRepertoire(host.id, "qa-scope host");
    const otherRep = await makeRepertoire(other.id, "qa-scope other");
    const legacyRep = await makeRepertoire(null, "qa-scope legacy");

    const listFor = async (viewerId: string | null) =>
      prisma.repertoire.findMany({
        where: {
          id: { in: [hostRep.id, otherRep.id, legacyRep.id] },
          ...visibleOwnerScope(viewerId),
        },
        select: { id: true },
      });

    const hostList = (await listFor(host.id)).map((row) => row.id).sort();
    const otherList = (await listFor(other.id)).map((row) => row.id).sort();
    const anonList = (await listFor(null)).map((row) => row.id).sort();
    check(
      "host sees own and legacy, not the other account's",
      hostList.length === 2 && hostList.includes(hostRep.id) && hostList.includes(legacyRep.id),
      hostList.join(","),
    );
    check(
      "other sees own and legacy, not the host's",
      otherList.length === 2 && otherList.includes(otherRep.id) && otherList.includes(legacyRep.id),
      otherList.join(","),
    );
    check(
      "a visitor sees only legacy",
      anonList.length === 1 && anonList[0] === legacyRep.id,
      anonList.join(","),
    );

    console.log("mistake drill scope");
    const makeGame = async (userId: string | null, label: string) => {
      const row = await prisma.game.create({
        data: {
          kind: "engine",
          userId,
          playerColor: "white",
          result: "loss",
          resultText: label,
          pgn: PGN,
          fen: START_FEN,
          plies: 1,
        },
      });
      createdGames.push(row.id);
      const mistake = await prisma.mistake.create({
        data: {
          gameId: row.id,
          ply: 1,
          fen: START_FEN,
          solution: "e2e4",
          playedUci: "d2d4",
          playedSan: "d4",
          bestSan: "e4",
          label: "blunder",
          dueAt: new Date(Date.now() - 60_000),
        },
      });
      return { game: row, mistake };
    };
    const hostGame = await makeGame(host.id, "qa-scope host game");
    const otherGame = await makeGame(other.id, "qa-scope other game");
    const legacyGame = await makeGame(null, "qa-scope legacy game");

    const filterGames = async (viewerId: string | null) =>
      prisma.game.findMany({
        where: {
          id: { in: [hostGame.game.id, otherGame.game.id, legacyGame.game.id] },
          ...visibleOwnerScope(viewerId),
        },
        select: { id: true },
      });
    const hostGames = (await filterGames(host.id)).map((row) => row.id).sort();
    check(
      "game scope matches the personal shelf",
      hostGames.length === 2 &&
        hostGames.includes(hostGame.game.id) &&
        hostGames.includes(legacyGame.game.id) &&
        !hostGames.includes(otherGame.game.id),
      hostGames.join(","),
    );

    const otherScopeStats = await mistakeStatsFor(other.id);
    const otherScopedCards = await prisma.mistake.findMany({
      where: {
        id: { in: [hostGame.mistake.id, otherGame.mistake.id, legacyGame.mistake.id] },
        ...mistakeScopeFor(other.id),
      },
      select: { id: true },
    });
    const otherCardIds = otherScopedCards.map((row) => row.id);
    check(
      "other account never sees the host's mistake card",
      !otherCardIds.includes(hostGame.mistake.id) &&
        otherCardIds.includes(otherGame.mistake.id) &&
        otherCardIds.includes(legacyGame.mistake.id),
      otherCardIds.join(","),
    );
    check("other account's stats exclude the host's cards", otherScopeStats.total >= 2, String(otherScopeStats.total));

    const hostScopedForOtherGame = await mistakeStatsFor(host.id, otherGame.game.id);
    check(
      "scoping to another account's game yields nothing",
      hostScopedForOtherGame.total === 0,
      String(hostScopedForOtherGame.total),
    );

    const leakedNext = await nextMistakeFor(other.id, undefined, hostGame.game.id, true);
    check("next card for another account's game is null", leakedNext === null, leakedNext?.id ?? "");

    const hostNextForOther = await nextMistakeFor(host.id, undefined, otherGame.game.id, true);
    check("host cannot pull a card from another account's game", hostNextForOther === null);

    let rejected = false;
    try {
      await submitMistakeAttemptFor(other.id, hostGame.mistake.id, true);
    } catch {
      rejected = true;
    }
    check("answering another account's card is rejected", rejected);
    const untouched = await prisma.mistake.findUnique({ where: { id: hostGame.mistake.id } });
    check("rejected attempt did not change the card", untouched?.attempts === 0, String(untouched?.attempts));

    const ownAttempt = await submitMistakeAttemptFor(host.id, hostGame.mistake.id, true);
    check("owner can answer their own card", ownAttempt.stats.total >= 1, String(ownAttempt.stats.total));
    const answered = await prisma.mistake.findUnique({ where: { id: hostGame.mistake.id } });
    check("owner's attempt is recorded", answered?.attempts === 1, String(answered?.attempts));

    console.log("account deletion");
    const stamp = Date.now();
    const throwaway = await prisma.user.create({
      data: {
        email: `qa-scope-${stamp}@local.test`,
        handle: `qascope${stamp}`.slice(0, 20),
        passwordHash: "s1:00:00",
      },
    });
    const throwawayRep = await makeRepertoire(throwaway.id, "qa-scope throwaway");
    await prisma.user.delete({ where: { id: throwaway.id } });
    const afterDelete = await prisma.repertoire.findUnique({ where: { id: throwawayRep.id } });
    check("deleting an account removes its private repertoires", afterDelete === null);
    if (!afterDelete) createdRepertoires.pop();
  } finally {
    await prisma.game.deleteMany({ where: { id: { in: createdGames } } });
    await prisma.repertoire.deleteMany({ where: { id: { in: createdRepertoires } } });
    console.log(
      `cleaned up ${createdGames.length} game(s) and ${createdRepertoires.length} repertoire(s)`,
    );
  }

  if (failures > 0) {
    console.error(`\n${failures} check${failures === 1 ? "" : "s"} failed`);
    process.exit(1);
  }
  console.log("\nall scoping checks passed");
}

main();
