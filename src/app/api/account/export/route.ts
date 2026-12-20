import { NextResponse } from "next/server";

import { getViewer } from "@/lib/auth";
import { getSubscription } from "@/lib/billing";
import { getLearnState } from "@/lib/learnServer";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Everything this account has, as one JSON file. Games carry their PGN, so the
 * download is the actual record rather than a summary of it. Deliberately no
 * password hash, no session tokens and no card data — none of that is useful
 * outside the running app.
 */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const [user, subscription, games, repertoires, studies, sessions, ratings, puzzles, lessons] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: viewer.id },
        select: {
          id: true,
          handle: true,
          email: true,
          emailVerified: true,
          createdAt: true,
        },
      }),
      getSubscription(viewer.id),
      prisma.game.findMany({
        where: { userId: viewer.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          playerColor: true,
          result: true,
          resultText: true,
          botId: true,
          level: true,
          timeControl: true,
          pgn: true,
          plies: true,
          createdAt: true,
        },
      }),
      prisma.repertoire.findMany({
        where: { userId: viewer.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          side: true,
          description: true,
          createdAt: true,
          updatedAt: true,
          nodes: {
            orderBy: [{ ply: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              parentId: true,
              san: true,
              uci: true,
              fen: true,
              ply: true,
              isMain: true,
              comment: true,
            },
          },
        },
      }),
      prisma.study.findMany({
        where: { userId: viewer.id },
        select: { id: true, title: true, subtitle: true, eco: true, pgn: true, createdAt: true },
      }),
      prisma.session.findMany({
        where: { userId: viewer.id },
        select: { userAgent: true, createdAt: true, expiresAt: true },
      }),
      prisma.playerRating.findMany({
        where: { userId: viewer.id },
        select: { category: true, rating: true, peak: true },
      }),
      prisma.puzzleAttempt.count({ where: { userId: viewer.id } }),
      getLearnState(viewer.id),
    ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    app: "Chess Repertoire",
    account: user,
    subscription: subscription
      ? {
          plan: subscription.plan,
          interval: subscription.interval,
          status: subscription.status,
          provider: subscription.provider,
          currentPeriodEnd: subscription.currentPeriodEnd,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        }
      : null,
    learn: lessons,
    ratings,
    puzzleAttempts: puzzles,
    games,
    repertoires,
    studies,
    devices: sessions,
  };

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="chess-repertoire-${viewer.handle}-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}