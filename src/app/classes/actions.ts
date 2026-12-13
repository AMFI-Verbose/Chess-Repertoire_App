"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth";
import {
  assignmentTitle,
  cleanLessonIds,
  createClassroom,
  joinClassroom,
  leaveClassroom,
  makeJoinCode,
  normalizeCode,
  notifyAssignment,
  type NotifyResult,
} from "@/lib/classes";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Class writes. Every one re-derives who is asking from the session and then
 * proves the relationship to the class on the server: a coach is whoever the
 * `coachId` says, and a student is whoever has a membership row. Nothing about
 * the caller's role ever arrives from the browser.
 */

export type ClassResult =
  | { ok: true; code?: string; message?: string; notify?: NotifyResult }
  | { ok: false; error: string };

const NAME_MIN = 2;
const NAME_MAX = 60;

function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export async function createClass(input: {
  name: string;
  description?: string;
}): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in to start a class." };
  if (!viewer.pro) {
    return { ok: false, error: "Classes are part of Pro. Upgrade and the form opens." };
  }

  const name = cleanName(input.name);
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    return { ok: false, error: `A class name is ${NAME_MIN}–${NAME_MAX} characters.` };
  }
  const description = (input.description ?? "").trim().slice(0, 280);

  const limit = await rateLimit(`class-create:${viewer.id}`, 10, 3600);
  if (!limit.ok) return { ok: false, error: "That is a lot of classes in an hour. Try later." };

  const classroom = await createClassroom(viewer.id, { name, description });
  revalidatePath("/classes");
  return { ok: true, code: classroom.code, message: `${name} is open. Share the code ${classroom.code}.` };
}

export async function joinClass(rawCode: string): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in to join a class." };

  const code = normalizeCode(rawCode);
  if (code.length !== 6) return { ok: false, error: "A class code is six characters." };

  const limit = await rateLimit(`class-join:${viewer.id}`, 20, 60);
  if (!limit.ok) return { ok: false, error: "Too many attempts. Wait a minute." };

  const result = await joinClassroom(viewer.id, code);
  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/classes");
  revalidatePath(`/classes/${result.code}`);
  return { ok: true, code: result.code, message: "You are in." };
}

export async function leaveClass(code: string): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };

  const classroom = await prisma.classroom.findUnique({
    where: { code: normalizeCode(code) },
    select: { id: true, coachId: true },
  });
  if (!classroom) return { ok: false, error: "No class has that code." };
  if (classroom.coachId === viewer.id) {
    return { ok: false, error: "You run this class, so there is nothing to leave." };
  }

  await leaveClassroom(viewer.id, classroom.id);
  revalidatePath("/classes");
  return { ok: true, message: "You left the class. Your lesson progress stays with you." };
}

export async function updateClass(input: {
  code: string;
  name: string;
  description: string;
}): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };

  const name = cleanName(input.name);
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    return { ok: false, error: `A class name is ${NAME_MIN}–${NAME_MAX} characters.` };
  }

  const { count } = await prisma.classroom.updateMany({
    where: { code: normalizeCode(input.code), coachId: viewer.id },
    data: { name, description: input.description.trim().slice(0, 280) },
  });
  if (count === 0) return { ok: false, error: "That class is not yours." };

  revalidatePath(`/classes/${normalizeCode(input.code)}`);
  return { ok: true, message: "Saved." };
}

/** A new code for the same class — what you do when one leaks. */
export async function rotateCode(code: string): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };

  const classroom = await prisma.classroom.findFirst({
    where: { code: normalizeCode(code), coachId: viewer.id },
    select: { id: true },
  });
  if (!classroom) return { ok: false, error: "That class is not yours." };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const updated = await prisma.classroom.update({
        where: { code: normalizeCode(code) },
        data: { code: makeJoinCode() },
        select: { code: true },
      });
      revalidatePath("/classes");
      return {
        ok: true,
        code: updated.code,
        message: `New code: ${updated.code}. Old links stop working, enrolled students stay.`,
      };
    } catch (error) {
      const target = (error as { meta?: { target?: string[] } }).meta?.target;
      if (!Array.isArray(target) || !target.includes("code")) throw error;
    }
  }
  return { ok: false, error: "Could not allocate a new code. Try again." };
}

export async function removeStudent(input: {
  code: string;
  userId: string;
}): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };

  const classroom = await prisma.classroom.findFirst({
    where: { code: normalizeCode(input.code), coachId: viewer.id },
    select: { id: true },
  });
  if (!classroom) return { ok: false, error: "That class is not yours." };

  await prisma.classroomMember.deleteMany({
    where: { classroomId: classroom.id, userId: input.userId },
  });
  revalidatePath(`/classes/${normalizeCode(input.code)}`);
  return { ok: true, message: "Removed." };
}

export async function assignLessons(input: {
  code: string;
  lessonIds: string[];
  /** "YYYY-MM-DD" from a date input, or empty for no deadline. */
  dueDate?: string;
  note?: string;
}): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };
  if (!viewer.pro) return { ok: false, error: "Setting work is part of Pro." };

  const classroom = await prisma.classroom.findFirst({
    where: { code: normalizeCode(input.code), coachId: viewer.id },
    select: {
      id: true,
      code: true,
      name: true,
      archivedAt: true,
      coach: { select: { handle: true } },
    },
  });
  if (!classroom) return { ok: false, error: "That class is not yours." };
  if (classroom.archivedAt) {
    return { ok: false, error: "This class is archived. Restore it to set more work." };
  }

  const lessonIds = cleanLessonIds(input.lessonIds ?? []);
  if (lessonIds.length === 0) return { ok: false, error: "Pick at least one lesson." };
  if (lessonIds.length > 40) return { ok: false, error: "Forty lessons is one assignment too many." };

  let dueAt: Date | null = null;
  if (input.dueDate) {
    // End of the day in the coach's own timezone is what "due Friday" means.
    const parsed = new Date(`${input.dueDate}T23:59:59`);
    if (Number.isNaN(parsed.getTime())) return { ok: false, error: "That due date is not a date." };
    dueAt = parsed;
  }

  const assignment = await prisma.assignment.create({
    data: {
      classroomId: classroom.id,
      title: assignmentTitle(lessonIds),
      note: (input.note ?? "").trim().slice(0, 280),
      lessonIds,
      dueAt,
      createdById: viewer.id,
    },
  });

  // Mail is a courtesy, never a condition: the assignment is already saved and
  // visible on every student's Learn page before this runs.
  const notify = await notifyAssignment({
    classroomId: classroom.id,
    code: classroom.code,
    className: classroom.name,
    coachHandle: classroom.coach.handle,
    lessonIds,
    title: assignment.title,
    dueAt,
  }).catch((error) => {
    console.error("assignment mail failed:", error);
    return { emailed: 0, unverified: 0, throttled: 0, devLinks: [] } satisfies NotifyResult;
  });

  revalidatePath(`/classes/${normalizeCode(input.code)}`);

  const parts = [
    `Set for ${lessonIds.length} lesson${lessonIds.length === 1 ? "" : "s"} — it is on every student's Learn page now.`,
  ];
  if (notify.emailed > 0) {
    parts.push(`Emailed ${notify.emailed} ${notify.emailed === 1 ? "student" : "students"}.`);
  }
  if (notify.unverified > 0) {
    parts.push(
      `${notify.unverified} ${notify.unverified === 1 ? "student has" : "students have"} an unconfirmed address, so no mail went out.`,
    );
  }
  if (notify.emailed === 0 && notify.unverified === 0 && notify.throttled === 0) {
    parts.push("Nobody has joined this class yet, so no mail went out.");
  }
  if (notify.throttled > 0) {
    parts.push(
      `${notify.throttled} already had an email within the hour, so no second copy.`,
    );
  }
  return { ok: true, message: parts.join(" "), notify };
}

export async function deleteAssignment(input: {
  code: string;
  assignmentId: string;
}): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };

  const assignment = await prisma.assignment.findUnique({
    where: { id: input.assignmentId },
    select: { classroom: { select: { code: true, coachId: true } } },
  });
  if (!assignment || assignment.classroom.coachId !== viewer.id) {
    return { ok: false, error: "That assignment is not yours." };
  }

  await prisma.assignment.delete({ where: { id: input.assignmentId } });
  revalidatePath(`/classes/${normalizeCode(input.code)}`);
  return { ok: true, message: "Assignment removed. Lesson progress is untouched." };
}
/** Archive is how a class ends without losing its history. */
export async function setArchived(input: {
  code: string;
  archived: boolean;
}): Promise<ClassResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Sign in first." };

  const { count } = await prisma.classroom.updateMany({
    where: { code: normalizeCode(input.code), coachId: viewer.id },
    data: { archivedAt: input.archived ? new Date() : null },
  });
  if (count === 0) return { ok: false, error: "That class is not yours." };

  revalidatePath("/classes");
  revalidatePath(`/classes/${normalizeCode(input.code)}`);
  return {
    ok: true,
    message: input.archived
      ? "Archived. Nobody new can join and no more work can be set; everyone keeps what they did."
      : "Restored. Students can join again and you can set work.",
  };
}
