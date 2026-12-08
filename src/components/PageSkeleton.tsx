/**
 * Route-level skeletons. Every page here is DB-backed and dynamic, so the
 * server round trip is short but never instant; a shape that already matches
 * the finished layout stops the screen from jumping when data lands.
 *
 * Deliberately static (no animation): a filled block that never fades in is
 * still readable in a background tab or under reduced motion.
 */
export default function PageSkeleton({
  variant = "list",
  label,
  columns = 3,
}: {
  variant?: "board" | "list" | "profile";
  label?: string;
  columns?: number;
}) {
  const bar = "rounded-md bg-[var(--line)]/55";
  return (
    <main
      className="mx-auto max-w-6xl 2xl:max-w-[1440px] px-6 py-10"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">{label ? `Loading ${label}` : "Loading"}</span>

      <header className="mb-8">
        <div className={`${bar} mb-3 h-2.5 w-20`} />
        <div className={`${bar} h-8 w-56`} />
        <div className={`${bar} mt-3 h-3 w-full max-w-md`} />
      </header>

      {variant === "board" ? <BoardSkeleton /> : null}
      {variant === "profile" ? <ProfileSkeleton /> : null}
      {variant === "list" ? <ListSkeleton columns={columns} /> : null}
    </main>
  );
}

function BoardSkeleton() {
  const bar = "rounded-md bg-[var(--line)]/55";
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div>
        <div className="aspect-square w-full rounded-xl border border-[var(--line)] bg-[var(--panel)]" />
        <div className="mt-4 flex items-center gap-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className={`${bar} h-8 flex-1`} />
          ))}
        </div>
      </div>
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className={`${bar} mb-3 h-2.5 w-24`} />
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className={`${bar} h-6 w-full`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileSkeleton() {
  const bar = "rounded-md bg-[var(--line)]/55";
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4"
          >
            <div className={`${bar} h-2.5 w-14`} />
            <div className={`${bar} mt-3 h-6 w-20`} />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <div className={`${bar} mb-4 h-2.5 w-24`} />
        <div className={`${bar} h-[206px] w-full`} />
      </div>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <div className={`${bar} mb-4 h-2.5 w-28`} />
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className={`${bar} h-8 w-full`} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ListSkeleton({ columns }: { columns: number }) {
  const bar = "rounded-md bg-[var(--line)]/55";
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4"
          >
            <div className={`${bar} h-2.5 w-16`} />
            <div className={`${bar} mt-3 h-6 w-12`} />
          </div>
        ))}
      </div>
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns * 2 }).map((_, index) => (
          <div
            key={index}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4"
          >
            <div className={`${bar} h-3 w-3/4`} />
            <div className={`${bar} mt-3 h-3 w-1/2`} />
            <div className={`${bar} mt-3 h-3 w-2/3`} />
          </div>
        ))}
      </div>
    </div>
  );
}