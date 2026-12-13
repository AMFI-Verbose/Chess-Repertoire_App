import { randomInt } from "node:crypto";

import { LESSONS, lessonById } from "@/lib/learn";
import { prisma } from "@/lib/prisma";

/**
 * Classes: a coach sets work, students join with a code.
 *
 * Nothing here stores "done" for an assignment. A lesson is finished or it is
 * not, and `LessonProgress` is already the only place that knows — so an
 * assignment is a *question* ("these lessons, by this date") asked against
 * progress that exists anyway. That is why a student who did the lesson last
 * month shows as done the moment it is assigned, and why there is no second
 * state that can disagree with their Learn page.
 */

/** No I, O, 0 or 1: these codes get read aloud and copied off a whiteboard. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

export function makeJoinCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/O/g, "0")
    .replace(/I/g, "1")
    .slice(0, CODE_LENGTH);
}

export type AssignmentSummary = {
  id: string;
  title: string;
  note: string;
  lessonIds: string[];
  dueAt: Date | null;
  createdAt: Date;
};

export type StudentStatus = {
  userId: string;
  handle: string;
  joinedAt: Date;
  /** Lessons of this assignment finished, by index of `lessonIds`. */
  done: string[];
  /** Total curriculum lessons finished, so a coach sees effort beyond the work set. */
  totalDone: number;
  lastActive: Date | null;
};

export type CoachAssignment = AssignmentSummary & {
  students: { userId: string; done: string[] }[];
  doneCount: number;
  expected: number;
};

export type CoachView = {
  kind: "coach";
  classroom: {
    id: string;
    code: string;
    name: string;
    description: string;
    createdAt: Date;
    archivedAt: Date | null;
  };
  students: StudentStatus[];
  assignments: CoachAssignment[];
};

export type StudentAssignment = AssignmentSummary & {
  done: string[];
  complete: boolean;
  overdue: boolean;
  late: boolean;
};

export type StudentView = {
  kind: "student";
  classroom: {
    id: string;
    code: string;
    name: string;
    description: string;
    archivedAt: Date | null;
  };
  coachHandle: string;
  classmates: number;
  assignments: StudentAssignment[];
  doneCount: number;
  lessonCount: number;
};

export type OpenAssignment = {
  id: string;
  classroomId: string;
  code: string;
  className: string;
  coachHandle: string;
  title: string;
  lessonIds: string[];
  dueAt: Date | null;
  done: number;
  total: number;
  overdue: boolean;
};

/** Valid lesson ids only, de-duplicated and kept in curriculum order. */
export function cleanLessonIds(ids: string[]): string[] {
  const wanted = new Set(ids.filter((id) => lessonById(id)));
  return LESSONS.filter((lesson) => wanted.has(lesson.id)).map((lesson) => lesson.id);
}

export function assignmentTitle(lessonIds: string[]): string {
  const lessons = lessonIds.map((id) => lessonById(id)).filter(Boolean);
  if (lessons.length === 0) return "Assignment";
  if (lessons.length === 1) return lessons[0]!.title;
  return `${lessons[0]!.title} + ${lessons.length - 1} more`;
}

export async function createClassroom(
  coachId: string,
  input: { name: string; description: string },
) {
  // A taken code is astronomically unlikely (32^6), but the unique index is the
  // authority, so retry a few times rather than surfacing a Prisma error.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await prisma.classroom.create({
        data: {
          code: makeJoinCode(),
          name: input.name,
          description: input.description,
          coachId,
        },
      });
    } catch (error) {
      const target = (error as { meta?: { target?: string[] } }).meta?.target;
      if (!Array.isArray(target) || !target.includes("code")) throw error;
    }
  }
  throw new Error("Could not allocate a class code");
}

export async function findClassroomByCode(code: string) {
  return prisma.classroom.findUnique({
    where: { code: normalizeCode(code) },
    select: { id: true, code: true, coachId: true, name: true, archivedAt: true },
  });
}

export async function joinClassroom(
  userId: string,
  code: string,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const classroom = await findClassroomByCode(code);
  if (!classroom) return { ok: false, error: "No class has that code." };
  if (classroom.coachId === userId) return { ok: false, error: "You run this class." };
  if (classroom.archivedAt) return { ok: false, error: "That class is archived." };

  await prisma.classroomMember.upsert({
    where: { classroomId_userId: { classroomId: classroom.id, userId } },
    create: { classroomId: classroom.id, userId },
    update: {},
  });
  return { ok: true, code: classroom.code };
}

export async function leaveClassroom(userId: string, classroomId: string) {
  await prisma.classroomMember.deleteMany({ where: { classroomId, userId } });
}

export async function listMyClasses(userId: string) {
  const coached = await prisma.classroom.findMany({
    where: { coachId: userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      archivedAt: true,
      _count: { select: { members: true, assignments: true } },
    },
  });

  const joined = await prisma.classroomMember.findMany({
    where: { userId },
    orderBy: { joinedAt: "desc" },
    select: {
      joinedAt: true,
      classroom: {
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          archivedAt: true,
          coach: { select: { handle: true } },
          _count: { select: { members: true, assignments: true } },
        },
      },
    },
  });

  return { coached, joined };
}

/**
 * Everything the class page needs, shaped for whoever is asking. A stranger
 * gets null — the page then asks for the code instead of leaking the roster.
 */
export async function getClassroomView(
  code: string,
  viewerId: string,
): Promise<CoachView | StudentView | null> {
  const classroom = await prisma.classroom.findUnique({
    where: { code: normalizeCode(code) },
    include: {
      coach: { select: { id: true, handle: true } },
      members: {
        orderBy: { joinedAt: "asc" },
        select: { userId: true, joinedAt: true, user: { select: { handle: true } } },
      },
      assignments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!classroom) return null;

  const isCoach = classroom.coachId === viewerId;
  const membership = classroom.members.find((row) => row.userId === viewerId);
  if (!isCoach && !membership) return null;

  const allLessonIds = [...new Set(classroom.assignments.flatMap((a) => a.lessonIds))];
  const memberIds = classroom.members.map((row) => row.userId);

  const progress = await prisma.lessonProgress.findMany({
    where: { userId: { in: memberIds }, lessonId: { in: allLessonIds } },
    select: { userId: true, lessonId: true, completedAt: true, openedAt: true },
  });
  const doneByUser = new Map<string, Set<string>>();
  const activeByUser = new Map<string, Date>();
  for (const row of progress) {
    if (row.completedAt) {
      const set = doneByUser.get(row.userId) ?? new Set<string>();
      set.add(row.lessonId);
      doneByUser.set(row.userId, set);
    }
    const last = activeByUser.get(row.userId);
    if (!last || row.openedAt > last) activeByUser.set(row.userId, row.openedAt);
  }

  const base = {
    id: classroom.id,
    code: classroom.code,
    name: classroom.name,
    description: classroom.description,
    archivedAt: classroom.archivedAt,
  };

  if (isCoach) {
    const students: StudentStatus[] = classroom.members.map((row) => ({
      userId: row.userId,
      handle: row.user.handle,
      joinedAt: row.joinedAt,
      done: [...(doneByUser.get(row.userId) ?? [])],
      totalDone: doneByUser.get(row.userId)?.size ?? 0,
      lastActive: activeByUser.get(row.userId) ?? null,
    }));

    const assignments: CoachAssignment[] = classroom.assignments.map((a) => {
      const perStudent = classroom.members.map((row) => {
        const done = (doneByUser.get(row.userId) ?? new Set<string>());
        return { userId: row.userId, done: a.lessonIds.filter((id) => done.has(id)) };
      });
      return {
        id: a.id,
        title: a.title,
        note: a.note,
        lessonIds: a.lessonIds,
        dueAt: a.dueAt,
        createdAt: a.createdAt,
        students: perStudent,
        doneCount: perStudent.reduce((sum, s) => sum + s.done.length, 0),
        expected: a.lessonIds.length * classroom.members.length,
      };
    });

    return {
      kind: "coach",
      classroom: { ...base, createdAt: classroom.createdAt },
      students,
      assignments,
    };
  }

  // Students see their own status and a headcount, never the roster.
  const mine = doneByUser.get(viewerId) ?? new Set<string>();
  const assignments: StudentAssignment[] = classroom.assignments.map((a) => {
    const done = a.lessonIds.filter((id) => mine.has(id));
    const complete = done.length === a.lessonIds.length;
    return {
      id: a.id,
      title: a.title,
      note: a.note,
      lessonIds: a.lessonIds,
      dueAt: a.dueAt,
      createdAt: a.createdAt,
      done,
      complete,
      overdue: !complete && Boolean(a.dueAt && a.dueAt.getTime() < Date.now()),
      late: complete && Boolean(a.dueAt && a.dueAt.getTime() < Date.now()),
    };
  });

  const assigned = new Set(allLessonIds);
  return {
    kind: "student",
    classroom: base,
    coachHandle: classroom.coach.handle,
    classmates: Math.max(classroom.members.length - 1, 0),
    assignments,
    doneCount: [...mine].filter((id) => assigned.has(id)).length,
    lessonCount: allLessonIds.length,
  };
}

/** Open work across every class a student joined — what /learn shows as a strip. */
export async function openAssignments(userId: string, limit = 3): Promise<OpenAssignment[]> {
  // Archived classes stay here on purpose: the work still counts, and the Learn
  // strip should agree with what the class page says.
  const memberships = await prisma.classroomMember.findMany({
    where: { userId },
    select: {
      classroom: {
        select: {
          id: true,
          code: true,
          name: true,
          coach: { select: { handle: true } },
          assignments: { select: { id: true, title: true, lessonIds: true, dueAt: true } },
        },
      },
    },
  });
  if (memberships.length === 0) return [];

  const lessonIds = [
    ...new Set(memberships.flatMap((m) => m.classroom.assignments.flatMap((a) => a.lessonIds))),
  ];
  if (lessonIds.length === 0) return [];

  const rows = await prisma.lessonProgress.findMany({
    where: { userId, lessonId: { in: lessonIds }, completedAt: { not: null } },
    select: { lessonId: true },
  });
  const done = new Set(rows.map((row) => row.lessonId));

  const open: OpenAssignment[] = [];
  for (const { classroom } of memberships) {
    for (const assignment of classroom.assignments) {
      const finished = assignment.lessonIds.filter((id) => done.has(id)).length;
      if (finished === assignment.lessonIds.length) continue;
      open.push({
        id: assignment.id,
        classroomId: classroom.id,
        code: classroom.code,
        className: classroom.name,
        coachHandle: classroom.coach.handle,
        title: assignment.title,
        lessonIds: assignment.lessonIds,
        dueAt: assignment.dueAt,
        done: finished,
        total: assignment.lessonIds.length,
        overdue: Boolean(assignment.dueAt && assignment.dueAt.getTime() < Date.now()),
      });
    }
  }

  // Due dates first, then undated work, newest class first.
  return open
    .sort((a, b) => {
      if (a.dueAt && b.dueAt) return a.dueAt.getTime() - b.dueAt.getTime();
      if (a.dueAt) return -1;
      if (b.dueAt) return 1;
      return 0;
    })
    .slice(0, limit);
}
/**
 * Lessons a class has set for this account. A coach pays for Pro, so work they
 * set opens for their students even in a Pro chapter — otherwise an assignment
 * could be unopenable, which is the one thing classroom software must never do.
 */
export async function lessonsAssignedTo(userId: string): Promise<string[]> {
  const rows = await prisma.assignment.findMany({
    where: { classroom: { members: { some: { userId } } } },
    select: { lessonIds: true },
  });
  return [...new Set(rows.flatMap((row) => row.lessonIds))];
}
