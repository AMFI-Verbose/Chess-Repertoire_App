import Link from "next/link";
import { redirect } from "next/navigation";

import ClassRoom from "@/components/ClassRoom";
import StudentClass from "@/components/StudentClass";
import { getViewer } from "@/lib/auth";
import { findClassroomByCode, getClassroomView } from "@/lib/classes";
import { lessonById } from "@/lib/learn";

export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function lessonsOf(ids: string[]) {
  return ids
    .map((id) => lessonById(id))
    .filter((lesson): lesson is NonNullable<typeof lesson> => Boolean(lesson))
    .map((lesson) => ({ id: lesson.id, title: lesson.title, minutes: lesson.minutes }));
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return { title: `Class ${code.toUpperCase()} · Learn` };
}

export default async function ClassPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=/classes/${code.toUpperCase()}`);

  const view = await getClassroomView(code, viewer.id);

  if (!view) {
    const exists = await findClassroomByCode(code);
    return (
      <main className="mx-auto w-full max-w-lg px-6 py-16">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">Classes</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {exists ? "You are not in this class yet" : "No class has that code"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          {exists
            ? `Use the join box on the Classes page with the code ${exists.code}.`
            : "Codes are six characters. Check it with your coach — they can also send you the invite link."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/classes"
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[#0b1602] transition hover:opacity-90"
          >
            Classes
          </Link>
          <Link
            href="/learn"
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm transition hover:border-[var(--accent)]"
          >
            Keep learning solo
          </Link>
        </div>
      </main>
    );
  }

  if (view.kind === "coach") {
    return (
      <ClassRoom
        pro={viewer.pro}
        archived={Boolean(view.classroom.archivedAt)}
        classroom={{
          code: view.classroom.code,
          name: view.classroom.name,
          description: view.classroom.description,
          createdLabel: short.format(view.classroom.createdAt),
        }}
        students={view.students.map((student) => ({
          userId: student.userId,
          handle: student.handle,
          emailVerified: student.emailVerified,
          joinedLabel: short.format(student.joinedAt),
          totalDone: student.totalDone,
          lastActiveLabel: student.lastActive
            ? short.format(student.lastActive)
            : "hasn't opened a lesson",
        }))}
        assignments={view.assignments.map((assignment) => ({
          id: assignment.id,
          title: assignment.title,
          note: assignment.note,
          dueLabel: assignment.dueAt ? day.format(assignment.dueAt) : null,
          overdue: Boolean(assignment.dueAt && assignment.dueAt.getTime() < Date.now()),
          lessons: lessonsOf(assignment.lessonIds),
          rows: assignment.students.map((row) => {
            const student = view.students.find((s) => s.userId === row.userId);
            return {
              userId: row.userId,
              handle: student?.handle ?? "?",
              done: row.done.length,
              total: assignment.lessonIds.length,
            };
          }),
        }))}
      />
    );
  }

  return (
    <StudentClass
      archived={Boolean(view.classroom.archivedAt)}
      classroom={{
        code: view.classroom.code,
        name: view.classroom.name,
        description: view.classroom.description,
      }}
      coachHandle={view.coachHandle}
      classmates={view.classmates}
      doneCount={view.doneCount}
      lessonCount={view.lessonCount}
      assignments={view.assignments.map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
        note: assignment.note,
        dueLabel: assignment.dueAt ? day.format(assignment.dueAt) : null,
        overdue: assignment.overdue,
        late: assignment.late,
        complete: assignment.complete,
        lessons: lessonsOf(assignment.lessonIds).map((lesson) => ({
          ...lesson,
          done: assignment.done.includes(lesson.id),
        })),
      }))}
    />
  );
}