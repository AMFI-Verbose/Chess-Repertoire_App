import Link from "next/link";
import { notFound } from "next/navigation";

import LearnPlayer from "@/components/LearnPlayer";
import LessonPreview from "@/components/LessonPreview";
import { getViewer } from "@/lib/auth";
import { lessonsAssignedTo } from "@/lib/classes";
import { chapterOf, lessonById } from "@/lib/learn";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lesson = lessonById(id);
  return { title: lesson ? `${lesson.title} · Learn` : "Learn · Chess Repertoire" };
}

export default async function LessonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lesson = lessonById(id);
  const chapter = chapterOf(id);
  if (!lesson || !chapter) notFound();

  const lessonNumber = chapter.lessons.findIndex((item) => item.id === id) + 1;
  const viewer = await getViewer();
  // Work a class set is always open to that class, even inside a Pro chapter:
  // the coach has already paid for the shelf it came from.
  const assigned = viewer ? await lessonsAssignedTo(viewer.id) : [];
  const fromClass = assigned.includes(lesson.id);

  // The paywall is decided here, on the server, from the subscription row —
  // never from a flag the browser could set.
  if (lesson.tier === "pro" && !viewer?.pro && !fromClass) {
    return (
      <main className="mx-auto w-full max-w-4xl px-6 py-12">
        <Link
          href="/learn"
          className="text-xs text-[var(--muted)] transition-colors hover:text-[var(--text)]"
        >
          ← All lessons
        </Link>

        <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">
              {chapter.title} · lesson {lessonNumber}
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">{lesson.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{lesson.blurb}</p>

            <div className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
              <p className="text-xs font-medium">This lesson is part of Pro</p>
              <ul className="mt-3 flex flex-col gap-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
                <li>▸ {lesson.minutes} minutes, taught move by move on the board</li>
                <li>▸ The closing chapters and the advanced mates</li>
                <li>▸ Every future chapter, added as it is written</li>
                <li>▸ The first three chapters stay free, so nothing is taken away</li>
              </ul>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link
                  href="/pricing"
                  className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[#0b1602] transition hover:opacity-90"
                >
                  See what Pro costs →
                </Link>
                <Link
                  href="/learn"
                  className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm transition hover:border-[var(--accent)]"
                >
                  Keep learning for free
                </Link>
              </div>
              {!viewer && (
                <p className="mt-3 text-[11px] text-[var(--muted)]">
                  Already subscribed?{" "}
                  <Link href={`/login?next=/learn/${lesson.id}`} className="underline">
                    Sign in
                  </Link>{" "}
                  and this page opens.
                </p>
              )}
            </div>
          </div>

          <LessonPreview
            fen={lesson.startFen ?? "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"} caption={`Where "${lesson.title}" starts.`} />
        </div>
      </main>
    );
  }

  return (
    <LearnPlayer
      signedIn={Boolean(viewer)}
      fromClass={fromClass && !viewer?.pro}
      lesson={lesson}
      chapterTitle={chapter.title}
      lessonNumber={lessonNumber}
      lessonTotal={chapter.lessons.length}
    />
  );
}