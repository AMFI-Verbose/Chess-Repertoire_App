"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  assignLessons,
  deleteAssignment,
  removeStudent,
  rotateCode,
  setArchived,
  updateClass,
} from "@/app/classes/actions";
import { CHAPTERS } from "@/lib/learn";

const input =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]";
const label = "text-[11px] uppercase tracking-wider text-[var(--muted)]";
const primary =
  "rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[#0b1602] transition hover:opacity-90 disabled:opacity-60";
const quiet =
  "rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px] transition hover:border-[var(--accent)] disabled:opacity-50";

type Student = {
  userId: string;
  handle: string;
  emailVerified: boolean;
  joinedLabel: string;
  totalDone: number;
  lastActiveLabel: string;
};

type LessonRef = { id: string; title: string; minutes: number };

type Assignment = {
  id: string;
  title: string;
  note: string;
  dueLabel: string | null;
  overdue: boolean;
  lessons: LessonRef[];
  rows: { userId: string; handle: string; done: number; total: number }[];
};

function Notice({ error, message }: { error: string | null; message: string | null }) {
  if (!error && !message) return null;
  return (
    <p
      role="status"
      className={`rounded-md px-3 py-2 text-[11.5px] ${
        error
          ? "border border-red-500/40 bg-red-500/10 text-red-700"
          : "border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--text)]"
      }`}
    >
      {error ?? message}
    </p>
  );
}

function Bar({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--panel-2)]">
        <span
          className="block h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: pct === 100 ? "var(--accent)" : "color-mix(in srgb, var(--accent) 55%, transparent)",
          }}
        />
      </span>
      <span className="tabular-nums text-[11px] text-[var(--muted)]">
        {done}/{total}
      </span>
    </span>
  );
}

export default function ClassRoom({
  pro,
  archived,
  classroom,
  students,
  assignments,
}: {
  pro: boolean;
  archived: boolean;
  classroom: { code: string; name: string; description: string; createdLabel: string };
  students: Student[];
  assignments: Assignment[];
}) {
  const router = useRouter();

  const [copied, setCopied] = useState<string | null>(null);
  // Read-only: rotating the code navigates to the new URL instead of patching
  // this page under itself.
  const code = classroom.code;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(classroom.name);
  const [description, setDescription] = useState(classroom.description);

  const [chapterId, setChapterId] = useState(CHAPTERS[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [composing, setComposing] = useState(false);
  const [devLinks, setDevLinks] = useState<string[]>([]);

  const chapter = useMemo(
    () => CHAPTERS.find((item) => item.id === chapterId) ?? CHAPTERS[0],
    [chapterId],
  );
  const pickedSet = useMemo(() => new Set(picked), [picked]);

  function flash(next: { ok: boolean; message?: string; error?: string }) {
    if (next.ok) {
      setMessage(next.message ?? "Saved.");
      setError(null);
    } else {
      setError(next.error ?? "That did not work.");
      setMessage(null);
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((value) => (value === key ? null : value)), 1600);
    } catch {
      setError(`Copying is blocked in this browser. Select this by hand: ${text}`);
    }
  }

  async function onRename(event: React.FormEvent) {
    event.preventDefault();
    setBusy("rename");
    const result = await updateClass({ code, name, description });
    setBusy(null);
    flash(result);
    if (result.ok) {
      setEditing(false);
      router.refresh();
    }
  }

  async function onArchive() {
    const question = archived
      ? "Restore this class? Students can join again and you can set work."
      : "Archive this class? Nobody new can join and no more work can be set. Everyone keeps their progress, and you can restore it later.";
    if (!window.confirm(question)) return;
    setBusy("archive");
    const result = await setArchived({ code, archived: !archived });
    setBusy(null);
    flash(result);
    if (result.ok) router.refresh();
  }

  async function onRotate() {
    if (
      !window.confirm(
        "Replace the code? Everyone already in the class stays in, but any invite link with the old code stops working.",
      )
    )
      return;
    setBusy("rotate");
    const result = await rotateCode(code);
    setBusy(null);
    flash(result);
    if (result.ok && result.code) {
      // A hard navigation, not router.replace: the action already asked the
      // router to re-render this route, and this page's URL is now a code that
      // no longer exists — for a frame it would read "No class has that code".
      window.location.replace(`/classes/${result.code}`);
    }
  }

  async function onAssign(event: React.FormEvent) {
    event.preventDefault();
    if (picked.length === 0) return setError("Pick at least one lesson.");
    setComposing(true);
    setError(null);
    setMessage(null);
    const result = await assignLessons({ code, lessonIds: picked, dueDate, note });
    setComposing(false);
    flash(result);
    setDevLinks(result.ok ? (result.notify?.devLinks ?? []) : []);
    if (result.ok) {
      setPicked([]);
      setNote("");
      setDueDate("");
      router.refresh();
    }
  }

  async function onDelete(assignmentId: string, title: string) {
    if (!window.confirm(`Remove "${title}"? Lesson progress stays with each student.`)) return;
    setBusy(assignmentId);
    const result = await deleteAssignment({ code, assignmentId });
    setBusy(null);
    flash(result);
    if (result.ok) router.refresh();
  }

  async function onRemoveStudent(userId: string, handle: string) {
    if (!window.confirm(`Remove @${handle} from this class?`)) return;
    setBusy(userId);
    const result = await removeStudent({ code, userId });
    setBusy(null);
    flash(result);
    if (result.ok) router.refresh();
  }

  function toggleLesson(id: string) {
    setPicked((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setError(null);
    setMessage(null);
  }

  return (
    <main className="mx-auto w-full max-w-6xl 2xl:max-w-[1440px] px-6 py-8">
      <header className="mb-6">
        <Link href="/classes" className="text-xs text-[var(--muted)] hover:text-[var(--text)]">
          ← Classes
        </Link>
        {editing ? (
          <form onSubmit={onRename} className="mt-2 max-w-xl rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
            <div className="flex flex-col gap-2.5">
              <label className="flex flex-col gap-1.5">
                <span className={label}>Class name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  minLength={2}
                  className={input}
                  required
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={label}>Description</span>
                <input
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={280}
                  className={input}
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={primary} disabled={busy === "rename"}>
                  {busy === "rename" ? "Saving…" : "Save"}
                </button>
                <button type="button" className={quiet} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">{classroom.name}</h1>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
                {classroom.description || `Opened ${classroom.createdLabel}. Add a line about who it is for.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => copy(`${window.location.origin}/classes/${code}`, "link")}
                className={quiet}
                type="button"
                title="Full link — paste it in the group chat"
              >
                {copied === "link" ? "Link copied" : "Copy invite link"}
              </button>
              <button onClick={() => setEditing(true)} className={quiet} type="button">
                Edit details
              </button>
              <button onClick={onArchive} className={quiet} type="button" disabled={busy === "archive"}>
                {busy === "archive" ? "…" : archived ? "Restore class" : "Archive class"}
              </button>
            </div>
          </div>
        )}
        {archived && (
          <p className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--muted)]">
            Archived. The class is closed to new students and no more work can be
            set — everything already assigned stays readable, and every student
            keeps what they finished.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copy(code, "code")}
            className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 transition hover:border-[var(--accent)]"
            title="Copy the code"
          >
            <span className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Code</span>
            <span className="font-mono text-sm tracking-[0.22em]">{code}</span>
            <span className="text-[10px] text-[var(--accent)]">{copied === "code" ? "copied" : "copy"}</span>
          </button>
          <button onClick={onRotate} className={quiet} type="button" disabled={busy === "rotate"}>
            {busy === "rotate" ? "Replacing…" : "Replace code"}
          </button>
          <span className="text-[11px] text-[var(--muted)]">
            {students.length} {students.length === 1 ? "student" : "students"}
          </span>
        </div>
        {(error || message) && (
          <div className="mt-3 max-w-2xl">
            <Notice error={error} message={message} />
            {devLinks.length > 0 && (
              <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-[11px] leading-relaxed text-[var(--muted)]">
                <p className="font-medium text-[var(--text)]">
                  No mail server is configured, so nothing was delivered. These are the
                  messages that would have gone out:
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {devLinks.slice(0, 3).map((link) => (
                    <li key={link} className="break-all font-mono text-[10.5px]">
                      {link}
                    </li>
                  ))}
                </ul>
                {devLinks.length > 3 && <p>…and {devLinks.length - 3} more.</p>}
                <p className="mt-1">
                  Set <span className="font-mono">RESEND_API_KEY</span> or{" "}
                  <span className="font-mono">SMTP_HOST</span> to really send.
                </p>
              </div>
            )}
          </div>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6">
          {/* Composer — hidden when archived: the banner already says why. */}
          {!archived && (
          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-medium">Set work</h2>
              <span className="text-[11px] text-[var(--muted)]">
                {picked.length === 0
                  ? "No lessons picked"
                  : `${picked.length} lesson${picked.length === 1 ? "" : "s"} · ${CHAPTERS.flatMap((c) => c.lessons)
                      .filter((lesson) => pickedSet.has(lesson.id))
                      .reduce((sum, lesson) => sum + lesson.minutes, 0)} min`}
              </span>
            </div>
            {!pro ? (
              <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--muted)]">
                Your Pro plan has ended, so new work cannot be set. The class and
                everything already assigned still works.{" "}
                <Link href="/pricing" className="underline">
                  Renew
                </Link>
                .
              </p>
            ) : (
              <form onSubmit={onAssign} className="mt-3 flex flex-col gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex min-w-[200px] flex-col gap-1.5">
                    <span className={label}>Chapter</span>
                    <select
                      value={chapterId}
                      onChange={(event) => setChapterId(event.target.value)}
                      className={input}
                    >
                      {CHAPTERS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title} ({item.lessons.length})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className={quiet}
                    onClick={() =>
                      setPicked((current) => [
                        ...new Set([...current, ...(chapter?.lessons.map((lesson) => lesson.id) ?? [])]),
                      ])
                    }
                  >
                    Add whole chapter
                  </button>
                  {picked.length > 0 && (
                    <button type="button" className={quiet} onClick={() => setPicked([])}>
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {(chapter?.lessons ?? []).map((lesson) => (
                    <label
                      key={lesson.id}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-[12px] transition ${
                        pickedSet.has(lesson.id)
                          ? "border-[var(--accent)] bg-[var(--accent)]/10"
                          : "border-[var(--line)] hover:border-[var(--accent)]/60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={pickedSet.has(lesson.id)}
                        onChange={() => toggleLesson(lesson.id)}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="block font-medium">{lesson.title}</span>
                        <span className="block text-[10.5px] text-[var(--muted)]">
                          {lesson.minutes} min · {lesson.tier === "pro" ? "Pro" : "Free"}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>Due (optional)</span>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(event) => setDueDate(event.target.value)}
                      className={input}
                    />
                  </label>
                  <label className="flex min-w-[220px] flex-1 flex-col gap-1.5">
                    <span className={label}>Note to the class</span>
                    <input
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Play every line twice before Thursday"
                      maxLength={280}
                      className={input}
                    />
                  </label>
                  <button type="submit" className={primary} disabled={composing || picked.length === 0}>
                    {composing ? "Setting…" : `Assign ${picked.length || ""}`.trim()}
                  </button>
                </div>
              </form>
            )}
          </section>
          )}

          {/* Assignments */}
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">
              Assignments{" "}
              <span className="text-[11px] font-normal text-[var(--muted)]">
                newest first
              </span>
            </h2>

            {assignments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center text-[11.5px] text-[var(--muted)]">
                Nothing set yet. Pick a chapter above — the whole class sees it on
                their Learn page within a second.
              </p>
            ) : (
              assignments.map((assignment) => {
                const doneTotal = assignment.rows.reduce((sum, row) => sum + row.done, 0);
                const expected = assignment.rows.length * assignment.lessons.length;
                return (
                  <article
                    key={assignment.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{assignment.title}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                          {assignment.dueLabel ? (
                            <span className={assignment.overdue ? "text-amber-600" : ""}>
                              due {assignment.dueLabel}
                            </span>
                          ) : (
                            "no deadline"
                          )}
                          {" · "}
                          {assignment.lessons.length}{" "}
                          {assignment.lessons.length === 1 ? "lesson" : "lessons"}
                          {assignment.note ? ` · ${assignment.note}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Bar done={doneTotal} total={expected} />
                        <button
                          type="button"
                          onClick={() => onDelete(assignment.id, assignment.title)}
                          disabled={busy === assignment.id}
                          className="text-[11px] text-[var(--muted)] transition hover:text-red-600"
                        >
                          {busy === assignment.id ? "…" : "Remove"}
                        </button>
                      </div>
                    </div>

                    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
                      {assignment.lessons.map((lesson) => (
                        <li key={lesson.id}>
                          <Link
                            href={`/learn/${lesson.id}`}
                            className="underline decoration-[var(--line)] underline-offset-2 hover:text-[var(--text)]"
                          >
                            {lesson.title}
                          </Link>
                        </li>
                      ))}
                    </ul>

                    {assignment.rows.length > 0 && (
                      <div className="mt-3 grid gap-x-5 gap-y-1.5 sm:grid-cols-2">
                        {assignment.rows.map((row) => (
                          <div
                            key={row.userId}
                            className="flex items-center justify-between gap-2 text-[11.5px]"
                          >
                            <Link
                              href={`/player/${row.handle}`}
                              className="truncate text-[var(--text)] hover:text-[var(--accent)]"
                            >
                              @{row.handle}
                            </Link>
                            <Bar done={row.done} total={row.total} />
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        </div>

        {/* Roster */}
        <aside className="flex flex-col gap-3">
          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-sm font-medium">Roster</h2>
            {students.length === 0 ? (
              <div className="mt-3 rounded-lg border border-dashed border-[var(--line)] px-3 py-5 text-center text-[11px] leading-relaxed text-[var(--muted)]">
                {archived ? (
                  "Nobody joined before the class was archived. Restore it to take students."
                ) : (
                  <>
                    Nobody yet. Send the code{" "}
                    <span className="font-mono tracking-[0.15em] text-[var(--text)]">{code}</span> —
                    joining takes one field.
                  </>
                )}
              </div>
            ) : (
              <ul className="mt-3 flex flex-col divide-y divide-[var(--line)]">
                {students.map((student) => (
                  <li key={student.userId} className="flex items-start justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <Link
                        href={`/player/${student.handle}`}
                        className="block truncate text-[12.5px] font-medium hover:text-[var(--accent)]"
                      >
                        @{student.handle}
                      </Link>
                      <p className="text-[10.5px] text-[var(--muted)]">
                        {student.totalDone} lesson{student.totalDone === 1 ? "" : "s"} ·{" "}
                        {student.lastActiveLabel === "hasn't opened a lesson"
                          ? student.lastActiveLabel
                          : `active ${student.lastActiveLabel}`}
                        {!student.emailVerified && (
                          <span
                            className="ml-1 text-amber-600"
                            title="Address not confirmed, so assignment mail cannot reach them."
                          >
                            · email unconfirmed
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-[var(--muted)]">
                        joined {student.joinedLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveStudent(student.userId, student.handle)}
                      disabled={busy === student.userId}
                      className="shrink-0 text-[10.5px] text-[var(--muted)] transition hover:text-red-600"
                      title="Remove from class"
                    >
                      {busy === student.userId ? "…" : "Remove"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-[12.5px] font-medium">How joining works</h2>
            <ol className="mt-2 flex flex-col gap-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
              <li>1. They open Classes and paste the code, or you send the invite link.</li>
              <li>2. Everything you set appears on their Learn page, due date included.</li>
              <li>3. Finishing a lesson is the same act as in solo Learn — there is nothing to mark twice.</li>
            </ol>
          </section>
        </aside>
      </div>
    </main>
  );
}