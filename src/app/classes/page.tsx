import Link from "next/link";

import ClassesHome from "@/components/ClassesHome";
import { getViewer } from "@/lib/auth";
import { listMyClasses } from "@/lib/classes";

export const dynamic = "force-dynamic";

export const metadata = { title: "Classes · Chess Repertoire" };

export default async function ClassesPage() {
  const viewer = await getViewer();

  if (!viewer) {
    return (
      <main className="mx-auto w-full max-w-4xl px-6 py-12">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">Classes</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Teach a class, or join one</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
          A coach picks lessons from Learn and sets them for a class. Students join
          with a six-character code and see the work on their own Learn page. The
          coach watches who has finished what.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/login?next=/classes"
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[#0b1602] transition hover:opacity-90"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm transition hover:border-[var(--accent)]"
          >
            Create an account
          </Link>
        </div>
      </main>
    );
  }

  const { coached, joined } = await listMyClasses(viewer.id);

  return (
    <ClassesHome
      pro={viewer.pro}
      coached={coached.map((room) => ({
        archived: Boolean(room.archivedAt),
        code: room.code,
        name: room.name,
        description: room.description,
        students: room._count.members,
        assignments: room._count.assignments,
      }))}
      joined={joined.map((row) => ({
        archived: Boolean(row.classroom.archivedAt),
        code: row.classroom.code,
        name: row.classroom.name,
        description: row.classroom.description,
        coach: row.classroom.coach.handle,
        students: row.classroom._count.members,
        assignments: row.classroom._count.assignments,
      }))}
    />
  );
}