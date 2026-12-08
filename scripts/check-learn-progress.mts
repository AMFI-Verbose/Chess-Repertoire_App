/**
 * Learn progress, end to end, against the real database.
 *
 * Creates a throwaway account, plays the four things a student can do —
 * open a lesson, finish it, finish it again, import a browser's history —
 * checks the counts, then deletes the account and confirms the rows cascaded.
 * Run with `npx tsx scripts/check-learn-progress.mts`. Nothing of the existing
 * data is touched.
 */
import { PrismaClient } from "@prisma/client";

import { LESSONS } from "../src/lib/learn";
import {
  getLearnState,
  importCompletedLessons,
  recordLessonCompleted,
  recordLessonOpened,
} from "../src/lib/learnServer";

const prisma = new PrismaClient();
const handle = `qa_learn_${Date.now().toString(36)}`;
let failures = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? "  ok" : "FAIL"}  ${label}  ${JSON.stringify(actual)}`);
}

async function main() {
  const user = await prisma.user.create({
    data: {
      email: `${handle}@local.test`,
      handle,
      passwordHash: "x",
    },
  });

  const free = LESSONS.find((lesson) => lesson.tier !== "pro")!;
  const second = LESSONS.filter((lesson) => lesson.tier !== "pro")[1];

  await recordLessonOpened(user.id, free.id);
  let state = await getLearnState(user.id);
  check("opening a lesson does not complete it", state.completed, []);
  check("recent holds the opened lesson", state.recent, [free.id]);

  await recordLessonCompleted(user.id, free.id);
  state = await getLearnState(user.id);
  check("completion is recorded", state.completed, [free.id]);
  check("the day is counted once", state.days.length, 1);

  // A replay must not award a second day or move the date.
  await recordLessonCompleted(user.id, free.id);
  const again = await getLearnState(user.id);
  check("re-completing changes nothing", again.days, state.days);
  check("still one completed lesson", again.completed, [free.id]);

  // An unknown id must be ignored rather than stored as junk.
  await recordLessonCompleted(user.id, "not-a-lesson");
  await recordLessonOpened(user.id, "not-a-lesson");
  const rows = await prisma.lessonProgress.count({ where: { userId: user.id } });
  check("unknown lessons are refused", rows, 1);

  // Browser history folding in, twice, is idempotent.
  const firstImport = await importCompletedLessons(user.id, [second.id, "bogus"]);
  const secondImport = await importCompletedLessons(user.id, [second.id]);
  check("import brings one lesson in", firstImport, 1);
  check("importing again does nothing", secondImport, 0);
  const imported = await getLearnState(user.id);
  check("both lessons are now done", imported.completed.sort(), [free.id, second.id].sort());

  // Deleting the account takes the rows with it.
  await prisma.user.delete({ where: { id: user.id } });
  const left = await prisma.lessonProgress.count({ where: { userId: user.id } });
  check("deleting the account cascades", left, 0);

  console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
  await prisma.$disconnect();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  await prisma.user.deleteMany({ where: { handle } });
  await prisma.$disconnect();
  process.exit(1);
});