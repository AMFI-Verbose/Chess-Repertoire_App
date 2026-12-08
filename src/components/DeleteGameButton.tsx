"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

/**
 * Deleting a game also deletes its review and the drill cards taken from it,
 * so a single misclick is expensive. Two taps: arm, then confirm.
 */
export default function DeleteGameButton({ label }: { label: string }) {
  const [armed, setArmed] = useState(false);
  const { pending } = useFormStatus();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // An armed button that is never confirmed should not stay dangerous.
  useEffect(() => {
    if (!armed) return;
    timer.current = setTimeout(() => setArmed(false), 6000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [armed]);

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        className="rounded-lg px-2 py-1 text-[11px] text-[var(--muted)] transition hover:text-[#e0564b]"
        aria-label={`Delete ${label}`}
      >
        Delete
      </button>
    );
  }

  return (
    <span className="flex items-center gap-1">
      <button
        type="submit"
        disabled={pending}
        autoFocus
        className="rounded-lg bg-[#e0564b] px-2 py-1 text-[11px] font-medium text-white disabled:opacity-60"
      >
        {pending ? "Deleting…" : "Confirm"}
      </button>
      <button
        type="button"
        onClick={() => setArmed(false)}
        className="rounded-lg px-2 py-1 text-[11px] text-[var(--muted)] hover:text-[var(--text)]"
      >
        Cancel
      </button>
    </span>
  );
}