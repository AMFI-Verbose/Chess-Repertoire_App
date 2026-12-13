"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth";
import { lessonsAssignedTo } from "@/lib/classes";
import { lessonById } from "@/lib/learn";
import {
  importCompletedLessons,
  recordLessonCompleted,
  recordLessonOpened,
} from "@/lib/learnServer";

/**
 * Progress writes. Signed-out visitors keep their lessons on the device, so
 * every one of these is a quiet no-op for them rather than an error.
 */

export async function openLesson(lessonId: string): Promise<{ ok: boolean }> {
  const viewer = await getViewer();
  if (!viewer || !lessonById(lessonId)) return { ok: false };
  await recordLessonOpened(viewer.id, lessonId);
  return { ok: true };
}

export async function completeLessonForAccount(lessonId: string): Promise<{ ok: boolean }> {
  const viewer = await getViewer();
  const lesson = lessonById(lessonId);
  if (!viewer || !lesson) return { ok: false };
  // A Pro chapter cannot be completed through a direct call either — unless a
  // class set it, which is the same rule the lesson page applies.
  if (lesson.tier === "pro" && !viewer.pro) {
    const assigned = await lessonsAssignedTo(viewer.id);
    if (!assigned.includes(lesson.id)) return { ok: false };
  }

  await recordLessonCompleted(viewer.id, lessonId);
  revalidatePath("/learn");
  return { ok: true };
}

export async function importLessonProgress(ids: string[]): Promise<{ imported: number }> {
  const viewer = await getViewer();
  if (!viewer) return { imported: 0 };
  const imported = await importCompletedLessons(viewer.id, ids.slice(0, 200));
  if (imported > 0) revalidatePath("/learn");
  return { imported };
}