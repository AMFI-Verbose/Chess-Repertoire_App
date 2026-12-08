/**
 * Plan copy and prices. Kept separate from `billing.ts` on purpose: the pricing
 * page is a client component and billing.ts touches Prisma, nodemailer and the
 * Stripe secret, none of which belong in the browser bundle.
 */

export const PLANS = [
  {
    id: "monthly" as const,
    label: "Monthly",
    price: 6,
    cadence: "per month",
    note: "Cancel any time",
  },
  {
    id: "yearly" as const,
    label: "Yearly",
    price: 48,
    cadence: "per year",
    note: "Two months free",
  },
];

export type PlanId = (typeof PLANS)[number]["id"];

/** Free limits, quoted in the UI so the comparison is concrete. */
export const FREE_LIMITS = {
  lessons: "the first three chapters",
  puzzles: "the daily puzzle and practice mode",
  games: "unlimited engine games and reviews",
};

export function isPlanId(value: string | undefined | null): value is PlanId {
  return value === "monthly" || value === "yearly";
}
