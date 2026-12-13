"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { leaveClass } from "@/app/classes/actions";

type Lesson = { id: string; title: string; minutes: number; done: boolean };

type Assignment = {
  id: string;
  title: string;
  note: string;
  dueLabel: string | null;
  overdue: boolean;
  late: boolean;
  complete: boolean;
  lessons: Lesson[];
};

const primary =
  "rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[#0b1602] transition hover:opacity-90";

function statusOf(assignment: Assignment) {
  if (assignment.complete) {
    return assignment.late
      ? { text: "Done, after the deadline", tone: "muted" as const }
      : { text: "Done", tone: "accent" as const };
  }
  if (assignment.overdue) return { text: "Overdue", tone: "warn" as const };
  if (!assignment.dueLabel) return { text: "No deadline", tone: "muted" as const };
  return { text: `Due ${assignment.dueLabel}`, tone: "plain" as const };
}

export default function StudentClass({
  archived,
  classroom,
  coachHandle,
  classmates,
  doneCount,
  lessonCount,
  assignments,
}: {
  archived: boolean;
  classroom: { code: string; name: string; description: string };
  coachHandle: string;
  classmates: number;
  doneCount: number;
  lessonCount: number;
  assignments: Assignment[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = assignments.filter((assignment) => !assignment.complete).length;
  const pct = lessonCount === 0 ? 0 : Math.round((doneCount / lessonCount) * 100);

  async function onLeave() {
    if (!window.confirm(`Leave ${classroom.name}? Your lesson progress stays on your account.`)) return;
    setBusy(true);
    const result = await leaveClass(classroom.code);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    router.push("/classes");
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-8">
      <header className="mb-6">
        <Link href="/classes" className="text-xs text-[var(--muted)] hover:text-[var(--text)]">
          ← Classes
        </Link>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">{classroom.name}</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Coach <Link href={`/player/${coachHandle}`} className="hover:text-[var(--accent)]">@{coachHandle}</Link>
              {classroom.description ? ` · ${classroom.description}` : ""}
              {classmates > 0 ? ` · ${classmates} other ${classmates === 1 ? "student" : "students"}` : ""}
            </p>
          </div>
          <button
            onClick={onLeave}
            disabled={busy}
            className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px] transition hover:border-[var(--accent)] disabled:opacity-50"
          >
            {busy ? "Leaving…" : "Leave class"}
          </button>
        </div>

        {archived && (
          <p className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--muted)]">
            This class has finished. The work stays here and still counts — your
            coach cannot set anything new.
          </p>
        )}

        {lessonCount > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-[var(--muted)]">
                {doneCount} of {lessonCount} assigned lessons finished
                {open > 0
                  ? ` · ${open} assignment${open === 1 ? "" : "s"} still open`
                  : " · all clear"}
              </span>
              <span className="tabular-nums font-medium">{pct}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--panel-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
        {error && (
          <p className="mt-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11.5px] text-red-700">
            {error}
          </p>
        )}
      </header>

      {assignments.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--line)] px-4 py-10 text-center text-[11.5px] leading-relaxed text-[var(--muted)]">
          Nothing has been set yet. When your coach assigns a lesson it appears here
          and on Learn — check back after class.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {assignments.map((assignment) => {
            const status = statusOf(assignment);
            const next = assignment.lessons.find((lesson) => !lesson.done) ?? assignment.lessons[0];
            const done = assignment.lessons.filter((lesson) => lesson.done).length;
            return (
              <article
                key={assignment.id}
                className={`rounded-xl border bg-[var(--panel)] p-4 ${
                  assignment.complete
                    ? "border-[var(--line)]"
                    : assignment.overdue
                      ? "border-amber-500/50"
                      : "border-[var(--line)]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{assignment.title}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                      <span
                        className={
                          status.tone === "accent"
                            ? "text-[var(--accent)]"
                            : status.tone === "warn"
                              ? "text-amber-600"
                              : ""
                        }
                      >
                        {status.text}
                      </span>
                      {" · "}
                      {done}/{assignment.lessons.length} finished
                      {assignment.note ? ` · ${assignment.note}` : ""}
                    </p>
                  </div>
                  {!assignment.complete && next && (
                    <Link href={`/learn/${next.id}`} className={primary}>
                      {done === 0 ? "Start" : "Continue"} →
                    </Link>
                  )}
                  {assignment.complete && (
                    <span className="rounded-lg border border-[var(--accent)]/40 px-3 py-1.5 text-[11px] text-[var(--accent)]">
                      ✓ finished
                    </span>
                  )}
                </div>

                <ul className="mt-3 flex flex-col gap-1">
                  {assignment.lessons.map((lesson) => (
                    <li key={lesson.id} className="flex items-center gap-2 text-[12px]">
                      <span
                        aria-hidden
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] ${
                          lesson.done
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[#0b1602]"
                            : "border-[var(--line)] text-transparent"
                        }`}
                      >
                        ✓
                      </span>
                      <Link
                        href={`/learn/${lesson.id}`}
                        className={`flex-1 truncate ${
                          lesson.done ? "text-[var(--muted)] line-through decoration-[var(--line)]" : "hover:text-[var(--accent)]"
                        }`}
                      >
                        {lesson.title}
                      </Link>
                      <span className="shrink-0 text-[10.5px] text-[var(--muted)]">{lesson.minutes} min</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}