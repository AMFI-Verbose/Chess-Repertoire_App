import { prisma } from "@/lib/prisma";
import { lessonById } from "@/lib/learn";

/**
 * Learn progress for a signed-in account.
 *
 * One row per lesson. `completedAt` is written once and never again, so a
 * replayed lesson cannot award XP twice, and the streak is just the distinct
 * UTC dates on which something was finished — no separate day table to drift.
 */

export type LearnState = {
  completed: string[];
  recent: string[];
  days: string[];
};

const EMPTY: LearnState = { completed: [], recent: [], days: [] };

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getLearnState(userId: string): Promise<LearnState> {
  const rows = await prisma.lessonProgress.findMany({
    where: { userId },
    select: { lessonId: true, completedAt: true, openedAt: true },
  });

  const completed = rows
    .filter((row) => row.completedAt)
    .map((row) => row.lessonId);

  const days = [
    ...new Set(
      rows
        .filter((row) => row.completedAt)
        .map((row) => dayKey(row.completedAt as Date)),
    ),
  ].sort();

  const recent = [...rows]
    .sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime())
    .map((row) => row.lessonId)
    .slice(-12);

  return { completed, recent, days };
}

export async function recordLessonOpened(userId: string, lessonId: string) {
  if (!lessonById(lessonId)) return;
  await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId, lessonId } },
    create: { userId, lessonId, openedAt: new Date() },
    update: { openedAt: new Date() },
  });
}

export async function recordLessonCompleted(userId: string, lessonId: string) {
  if (!lessonById(lessonId)) return;
  await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId, lessonId } },
    create: { userId, lessonId, openedAt: new Date(), completedAt: new Date() },
    // A second completion keeps the original date: the streak should not
    // restart because someone rewatched a lesson.
    update: { openedAt: new Date() },
  });
  // Only stamp lessons that have no date yet, so the first finish wins.
  await prisma.lessonProgress.updateMany({
    where: { userId, lessonId, completedAt: null },
    data: { completedAt: new Date() },
  });
}

/** Fold a browser's local history into the account, idempotently. */
export async function importCompletedLessons(userId: string, ids: string[]) {
  const valid = [...new Set(ids)].filter((id) => lessonById(id));
  if (valid.length === 0) return 0;

  const existing = await prisma.lessonProgress.findMany({
    where: { userId, lessonId: { in: valid } },
    select: { lessonId: true, completedAt: true },
  });
  const already = new Set(existing.filter((row) => row.completedAt).map((row) => row.lessonId));
  const missing = valid.filter((id) => !already.has(id));
  if (missing.length === 0) return 0;

  const stamp = new Date();
  for (const lessonId of missing) {
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: { userId, lessonId, openedAt: stamp, completedAt: stamp },
      update: { completedAt: stamp },
    });
  }
  return missing.length;
}

export function learnStateOrEmpty(state: LearnState | null): LearnState {
  return state ?? EMPTY;
}