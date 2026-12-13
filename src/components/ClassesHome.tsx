"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { createClass, joinClass } from "@/app/classes/actions";

const input =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]";
const label = "text-[11px] uppercase tracking-wider text-[var(--muted)]";
const primary =
  "rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[#0b1602] transition hover:opacity-90 disabled:opacity-60";

type CoachCard = {
  archived: boolean;
  code: string;
  name: string;
  description: string;
  students: number;
  assignments: number;
};

type StudentCard = CoachCard & { coach: string };

/** Open classes first, archived ones last, in both lists. */
function byArchived<T extends { archived: boolean }>(rooms: T[]): T[] {
  return [...rooms].sort((a, b) => Number(a.archived) - Number(b.archived));
}

function Notice({ error, message }: { error: string | null; message: string | null }) {
  if (!error && !message) return null;
  return (
    <p
      role="status"
      className={`rounded-md px-3 py-2 text-xs ${
        error
          ? "border border-red-500/40 bg-red-500/10 text-red-700"
          : "border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--text)]"
      }`}
    >
      {error ?? message}
    </p>
  );
}

export default function ClassesHome({
  pro,
  coached,
  joined,
}: {
  pro: boolean;
  coached: CoachCard[];
  joined: StudentCard[];
}) {
  const router = useRouter();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinMessage, setJoinMessage] = useState<string | null>(null);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    const result = await createClass({ name, description });
    setCreating(false);
    if (!result.ok) return setCreateError(result.error);
    setName("");
    setDescription("");
    router.refresh();
    if (result.code) router.push(`/classes/${result.code}`);
  }

  async function onJoin(event: React.FormEvent) {
    event.preventDefault();
    if (joining) return;
    setJoining(true);
    setJoinError(null);
    setJoinMessage(null);
    const result = await joinClass(code);
    setJoining(false);
    if (!result.ok) return setJoinError(result.error);
    setJoinMessage(result.message ?? "You are in.");
    setCode("");
    router.refresh();
    if (result.code) router.push(`/classes/${result.code}`);
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-8">
      <header className="mb-7">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent)]">Classes</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Classes</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          A coach assigns lessons and watches the roster fill in. Students join with
          a code — no extra sign-up, no separate app.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Join — available to everyone, Pro or not. */}
        <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
          <h2 className="text-sm font-medium">Join a class</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--muted)]">
            Your coach gives you six characters. Case and spaces do not matter.
          </p>
          <form onSubmit={onJoin} className="mt-3 flex flex-col gap-2.5">
            <label className="flex flex-col gap-1.5">
              <span className={label}>Class code</span>
              <input
                value={code}
                onChange={(event) => {
                  setCode(
                    event.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 6),
                  );
                  setJoinError(null);
                  setJoinMessage(null);
                }}
                placeholder="K7MQ2P"
                maxLength={6}
                autoComplete="off"
                spellCheck={false}
                className={`${input} font-mono text-base uppercase tracking-[0.3em]`}
                required
              />
            </label>
            <button type="submit" className={primary} disabled={joining || code.length !== 6}>
              {joining ? "Joining…" : "Join"}
            </button>
            <Notice error={joinError} message={joinMessage} />
          </form>
        </section>

        {/* Create — Pro only, and the page says why before the tap, not after. */}
        <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium">Start a class</h2>
            <span className="rounded-sm bg-[var(--accent)]/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              Pro
            </span>
          </div>
          {pro ? (
            <>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--muted)]">
                You get a code to hand out. Assign a chapter in one click; every
                student&rsquo;s progress comes from their own Learn page, so there is
                nothing extra for them to mark.
              </p>
              <form onSubmit={onCreate} className="mt-3 flex flex-col gap-2.5">
                <label className="flex flex-col gap-1.5">
                  <span className={label}>Class name</span>
                  <input
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setCreateError(null);
                    }}
                    placeholder="Thursday beginners"
                    maxLength={60}
                    minLength={2}
                    className={input}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className={label}>Description (optional)</span>
                  <input
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Ages 9–11, one hour a week"
                    maxLength={280}
                    className={input}
                  />
                </label>
                <button type="submit" className={primary} disabled={creating || name.trim().length < 2}>
                  {creating ? "Creating…" : "Create class"}
                </button>
                <Notice error={createError} message={null} />
              </form>
            </>
          ) : (
            <>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--muted)]">
                Running a class is part of Pro: unlimited students, assignments
                against the same lessons you can already see, and a roster that
                fills in by itself. Joining a class is free.
              </p>
              <Link
                href="/pricing"
                className="mt-3 inline-block rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[#0b1602] transition hover:opacity-90"
              >
                See what Pro costs →
              </Link>
            </>
          )}
        </section>
      </div>

      {coached.length > 0 && (
        <section className="mt-9">
          <h2 className="text-sm font-medium">Classes you run</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {byArchived(coached).map((room) => (
              <Link
                key={room.code}
                href={`/classes/${room.code}`}
                className={`group rounded-xl border bg-[var(--panel)] p-4 transition hover:border-[var(--accent)] ${
                  room.archived ? "border-dashed border-[var(--line)] opacity-75" : "border-[var(--line)]"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">
                    {room.name}
                    {room.archived && (
                      <span className="ml-2 rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)] align-middle">
                        archived
                      </span>
                    )}
                  </p>
                  <span className="font-mono text-[11px] tracking-[0.18em] text-[var(--muted)]">
                    {room.code}
                  </span>
                </div>
                {room.description && (
                  <p className="mt-1 line-clamp-2 text-[11.5px] text-[var(--muted)]">
                    {room.description}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-[var(--muted)]">
                  {room.students} {room.students === 1 ? "student" : "students"} ·{" "}
                  {room.assignments} {room.assignments === 1 ? "assignment" : "assignments"}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-9">
        <h2 className="text-sm font-medium">Classes you are in</h2>
        {joined.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-[var(--line)] px-4 py-6 text-center text-[11.5px] text-[var(--muted)]">
            No classes yet. Enter a code above — work your coach sets shows up on
            Learn as soon as you join.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {byArchived(joined).map((room) => (
              <Link
                key={room.code}
                href={`/classes/${room.code}`}
                className={`group rounded-xl border bg-[var(--panel)] p-4 transition hover:border-[var(--accent)] ${
                  room.archived ? "border-dashed border-[var(--line)] opacity-75" : "border-[var(--line)]"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">
                    {room.name}
                    {room.archived && (
                      <span className="ml-2 rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)] align-middle">
                        archived
                      </span>
                    )}
                  </p>
                  <span className="text-[11px] text-[var(--muted)]">@{room.coach}</span>
                </div>
                <p className="mt-2 text-[11px] text-[var(--muted)]">
                  {room.assignments} {room.assignments === 1 ? "assignment" : "assignments"} ·{" "}
                  {room.students} {room.students === 1 ? "member" : "members"}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}