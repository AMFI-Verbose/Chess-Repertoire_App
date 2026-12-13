"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { CHAPTERS, LESSONS, lessonById, totalMinutes } from "@/lib/learn";
import type { LearnState } from "@/lib/learnServer";
import { importLessonProgress } from "@/app/learn/actions";
import {
  loadProgress,
  streakDays,
  totalXp,
  type LearnProgress,
} from "@/lib/learnProgress";

type ClassWork = {
  id: string;
  code: string;
  className: string;
  coachHandle: string;
  title: string;
  done: number;
  total: number;
  overdue: boolean;
  dueLabel: string | null;
  nextLessonId?: string;
};

export default function LearnOverview({
  pro,
  state,
  assignments = [],
  unlockedByClass = [],
}: {
  pro: boolean;
  /** The account's progress, or null for a signed-out visit. */
  state: LearnState | null;
  /** Open work from classes this account joined, due soonest first. */
  assignments?: ClassWork[];
  /** Pro lessons a class set: open for this account even without Pro. */
  unlockedByClass?: string[];
}) {
  const router = useRouter();
  const [local, setLocal] = useState<LearnProgress | null>(null);

  useEffect(() => {
    setLocal(loadProgress());
  }, []);

  // One-time lift of whatever this browser already finished into the account.
  // Idempotent on the server, and it stops as soon as nothing is missing.
  const stateKey = state ? state.completed.join(",") : "";
  useEffect(() => {
    if (!state) return;
    const stored = loadProgress().completed;
    const missing = stored.filter((id) => !state.completed.includes(id));
    if (missing.length === 0) return;
    void importLessonProgress(missing).then((result) => {
      if (result.imported > 0) router.refresh();
    });
    // stateKey is the identity that matters; the object is rebuilt each render.
  }, [stateKey, state, router]);

  const done = useMemo(
    () => state?.completed ?? local?.completed ?? [],
    [state, local],
  );
  const completedCount = LESSONS.filter((lesson) => done.includes(lesson.id)).length;
  const xp = useMemo(() => totalXp(done, LESSONS), [done]);
  const days = state?.days ?? local?.days ?? [];
  const streak = streakDays(days);
  const nextLesson = LESSONS.find((lesson) => !done.includes(lesson.id)) ?? LESSONS[0];
  const recent = state?.recent ?? local?.recent ?? [];

  const minutesLeft = LESSONS.filter((lesson) => !done.includes(lesson.id)).reduce(
    (sum, lesson) => sum + lesson.minutes,
    0,
  );

  return (
    <main className="mx-auto w-full max-w-6xl 2xl:max-w-[1440px] px-6 py-8">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-5">
        <div>
          <Link
            href="/openings"
            className="text-xs text-[var(--muted)] transition-colors hover:text-[var(--text)]"
          >
            ← Opening library
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Learn</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            {LESSONS.length} lessons in {CHAPTERS.length} chapters, {totalMinutes()} minutes of
            chess. Every position is played out on a real board, and the coach
            answers your own moves — wrong ones get an engine check, not a shrug.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          {[
            { label: "Lessons", value: `${completedCount}/${LESSONS.length}` },
            { label: "XP", value: xp.toLocaleString() },
            { label: "Streak", value: `${streak}d` },
            { label: "Left", value: `${minutesLeft}m` },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-2.5"
            >
              <p className="text-lg font-semibold tabular-nums">{item.value}</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                {item.label}
              </p>
            </div>
          ))}
        </div>
      </header>

      {assignments.length > 0 && (
        <section className="mb-6 rounded-xl border border-[var(--accent)]/40 bg-[var(--panel)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] uppercase tracking-wider text-[var(--accent)]">
              Set by your class
            </p>
            <Link href="/classes" className="text-[11px] text-[var(--muted)] hover:text-[var(--text)]">
              All classes →
            </Link>
          </div>
          <ul className="mt-2 flex flex-col gap-1.5">
            {assignments.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                <span
                  className={`shrink-0 rounded-sm px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ${
                    item.overdue
                      ? "bg-amber-500/15 text-amber-700"
                      : "bg-[var(--panel-2)] text-[var(--muted)]"
                  }`}
                >
                  {item.overdue ? "overdue" : item.dueLabel ? "due" : "open"}
                </span>
                <Link
                  href={item.nextLessonId ? `/learn/${item.nextLessonId}` : `/classes/${item.code}`}
                  className="min-w-0 flex-1 truncate font-medium hover:text-[var(--accent)]"
                >
                  {item.title}
                </Link>
                <span className="text-[11px] tabular-nums text-[var(--muted)]">
                  {item.done}/{item.total}
                </span>
                <span className="text-[11px] text-[var(--muted)]">
                  {item.dueLabel ? item.dueLabel : "no deadline"} · @{item.coachHandle}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link
        href={`/learn/${nextLesson.id}`}
        className="group mb-6 flex flex-wrap items-center gap-4 rounded-xl border border-[var(--accent)]/50 bg-[var(--panel)] px-5 py-4 transition hover:border-[var(--accent)]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/bots/marlow.png"
          alt="Coach"
          className="h-11 w-11 shrink-0 rounded-full object-cover"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] uppercase tracking-wider text-[var(--accent)]">
            {completedCount === 0 ? "Start here" : completedCount === LESSONS.length ? "All done — replay" : "Continue"}
          </span>
          <span className="mt-0.5 block font-medium">{nextLesson.title}</span>
          <span className="mt-0.5 block text-xs text-[var(--muted)]">
            {nextLesson.blurb}
          </span>
        </span>
        <span className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[#0b1602] transition group-hover:translate-x-0.5">
          Open lesson →
        </span>
      </Link>

      <section className="mb-8 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">
              Pro chapters {pro ? "unlocked" : "locked"}
            </p>
            <p className="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-[var(--muted)]">
              Chapters 4–5 and the advanced mates are the paid shelf: endgame
              technique, opening plans, and the coach drills that go with them.
              Three chapters are free, so you can judge the teaching before paying.
            </p>
          </div>
          {pro ? (
            <Link
              href="/settings"
              className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs transition hover:border-[var(--accent)]"
            >
              Manage plan
            </Link>
          ) : (
            <Link
              href="/pricing"
              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[#0b1602] transition hover:opacity-90"
            >
              Unlock Pro →
            </Link>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-7">
        {CHAPTERS.map((chapter, chapterIndex) => {
          const chapterDone = chapter.lessons.filter((lesson) => done.includes(lesson.id)).length;
          const percent = Math.round((chapterDone / chapter.lessons.length) * 100);
          const proChapter = chapter.lessons.every((lesson) => lesson.tier === "pro");
          return (
            <section key={chapter.id}>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                    Chapter {chapterIndex + 1}
                    {proChapter && (
                      <span className="ml-2 rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[9px] text-[var(--accent)]">
                        pro
                      </span>
                    )}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold tracking-tight">{chapter.title}</h2>
                  <p className="text-xs text-[var(--muted)]">{chapter.blurb}</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1 w-24 overflow-hidden rounded-full bg-[var(--panel-2)]">
                    <div className="h-full bg-[var(--accent)]" style={{ width: `${percent}%` }} />
                  </div>
                  <span className="font-mono text-[10px] text-[var(--muted)]">
                    {chapterDone}/{chapter.lessons.length}
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {chapter.lessons.map((lesson, lessonIndex) => {
                  const isDone = done.includes(lesson.id);
                  // A lesson a class set stays open: the coach already paid for it.
                  const byClass = lesson.tier === "pro" && !pro && unlockedByClass.includes(lesson.id);
                  const isLocked = lesson.tier === "pro" && !pro && !byClass;
                  const card = (
                    <>
                      <span className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--muted)]">
                        <span>
                          {lessonIndex + 1}. {lesson.minutes} min
                        </span>
                        <span className="flex items-center gap-1.5">
                          {lesson.tier === "pro" && (
                            <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[9px] text-[var(--accent)]">
                              pro
                            </span>
                          )}
                          {byClass && (
                            <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[9px] text-[var(--accent)]">
                              class
                            </span>
                          )}
                          {isDone && <span className="text-[var(--accent)]">✓</span>}
                          {isLocked && <span>🔒</span>}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm font-medium leading-snug">
                        {lesson.title}
                      </span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-[var(--muted)]">
                        {lesson.blurb}
                      </span>
                    </>
                  );

                  return isLocked ? (
                    <Link
                      key={lesson.id}
                      href="/pricing"
                      className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--panel)]/60 px-4 py-3 opacity-80 transition hover:border-[var(--accent)]"
                    >
                      {card}
                    </Link>
                  ) : (
                    <Link
                      key={lesson.id}
                      href={`/learn/${lesson.id}`}
                      className={[
                        "rounded-xl border bg-[var(--panel)] px-4 py-3 transition",
                        isDone
                          ? "border-[var(--accent)]/40 hover:border-[var(--accent)]"
                          : "border-[var(--line)] hover:border-[var(--accent)]",
                      ].join(" ")}
                    >
                      {card}
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {recent.length > 0 && (
        <section className="mt-8 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Recently opened</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[...recent].reverse().slice(0, 5).map((id) => {
              const lesson = lessonById(id);
              if (!lesson) return null;
              return (
                <Link
                  key={id}
                  href={`/learn/${id}`}
                  className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
                >
                  {lesson.title}
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
