import LearnOverview from "@/components/LearnOverview";
import { getViewer } from "@/lib/auth";
import { lessonsAssignedTo, openAssignments } from "@/lib/classes";
import { getLearnState } from "@/lib/learnServer";

export const dynamic = "force-dynamic";

export const metadata = { title: "Learn · Chess Repertoire" };

const dueDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

export default async function LearnPage() {
  const viewer = await getViewer();
  const [state, assigned, unlocked] = await Promise.all([
    viewer ? getLearnState(viewer.id) : Promise.resolve(null),
    viewer ? openAssignments(viewer.id, 3) : Promise.resolve([]),
    viewer ? lessonsAssignedTo(viewer.id) : Promise.resolve([]),
  ]);

  return (
    <LearnOverview
      pro={Boolean(viewer?.pro)}
      state={state}
      unlockedByClass={unlocked}
      assignments={assigned.map((item) => ({
        id: item.id,
        code: item.code,
        className: item.className,
        coachHandle: item.coachHandle,
        title: item.title,
        done: item.done,
        total: item.total,
        overdue: item.overdue,
        dueLabel: item.dueAt ? dueDay.format(item.dueAt) : null,
        nextLessonId: item.lessonIds.find((id) => !state?.completed.includes(id)) ?? item.lessonIds[0],
      }))}
    />
  );
}
