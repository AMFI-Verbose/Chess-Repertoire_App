import { prisma } from "@/lib/prisma";
import { APP_URL } from "@/lib/mail";
import type { PlanId } from "@/lib/plans";

/**
 * Billing.
 *
 * The only thing the rest of the app asks is "is this account Pro", and the
 * answer lives in one row: `Subscription`. With Stripe keys configured that row
 * is written by the webhook; without them a local install can still walk the
 * whole flow through a dev grant, so the paywall is testable end to end.
 */

export { PLANS, FREE_LIMITS, isPlanId } from "@/lib/plans";
export type { PlanId } from "@/lib/plans";

/** Stripe is on only when all three pieces are present. */
export function billingConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_PRICE_MONTHLY &&
      process.env.STRIPE_PRICE_YEARLY,
  );
}

/**
 * Local grants are how the paywall is exercised without Stripe. They are
 * refused in production unless explicitly allowed, so a misconfigured deploy
 * cannot hand out Pro.
 */
export function devBillingAllowed(): boolean {
  if (billingConfigured()) return false;
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DEV_BILLING === "1";
}

export function priceIdFor(plan: PlanId): string | null {
  return plan === "monthly"
    ? process.env.STRIPE_PRICE_MONTHLY ?? null
    : process.env.STRIPE_PRICE_YEARLY ?? null;
}

/** The only two columns access depends on. */
type SubscriptionState = {
  status: string;
  currentPeriodEnd: Date | null;
};

/** Active, and not past its paid period. A canceled plan keeps access to the end. */
export function subscriptionIsActive(sub: SubscriptionState | null | undefined): boolean {
  if (!sub) return false;
  if (sub.status !== "active" && sub.status !== "trialing") return false;
  if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() <= Date.now()) return false;
  return true;
}

export async function getSubscription(userId: string) {
  return prisma.subscription.findUnique({ where: { userId } });
}

export async function userIsPro(userId: string): Promise<boolean> {
  const sub = await getSubscription(userId);
  return subscriptionIsActive(sub);
}

/** Grant (or extend) Pro locally. Used by the dev checkout. */
export async function devGrant(userId: string, plan: PlanId) {
  if (!devBillingAllowed()) throw new Error("Dev billing is disabled.");
  const periodEnd = new Date(
    Date.now() + (plan === "yearly" ? 365 : 30) * 24 * 60 * 60 * 1000,
  );
  return prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan: "pro",
      interval: plan,
      status: "active",
      provider: "dev",
      currentPeriodEnd: periodEnd,
    },
    update: {
      interval: plan,
      status: "active",
      provider: "dev",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: periodEnd,
    },
  });
}

export async function cancelDevGrant(userId: string) {
  await prisma.subscription.deleteMany({ where: { userId, provider: "dev" } });
}

/**
 * The pieces of a Stripe subscription this app reads. Field names are Stripe's
 * snake_case, because the object arrives straight from the webhook payload.
 */
export type StripeSubscription = {
  id: string;
  status: string;
  /** Below the 2025-06-30 baseline; newer payloads only fill `cancel_at`. */
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  canceled_at?: number | null;
  current_period_end?: number;
  customer?: string;
  metadata?: { userId?: string };
  items?: {
    data?: {
      /** 2025-03-31 moved the period from the subscription onto each item. */
      current_period_end?: number;
      price?: { id?: string };
    }[];
  };
};

/** When the paid period runs out: item first, then the older top-level field. */
export function periodEndOf(subscription: StripeSubscription): Date | null {
  const seconds =
    subscription.items?.data?.[0]?.current_period_end ??
    subscription.current_period_end;
  return seconds ? new Date(seconds * 1000) : null;
}

/**
 * Will this subscription stop at the end of the paid period? Both shapes are
 * read: older payloads set the boolean, newer ones only set `cancel_at`.
 */
export function cancelsAtEnd(subscription: StripeSubscription): boolean {
  if (subscription.cancel_at_period_end) return true;
  if (typeof subscription.cancel_at === "number") return true;
  // `canceled_at` also covers an immediate cancel, which arrives as `deleted`
  // and carries the "canceled" status.
  return (
    typeof subscription.canceled_at === "number" &&
    subscription.status !== "canceled"
  );
}

/**
 * The single writer for subscription rows. Amounts, cards and invoices never
 * reach this table: only the state the app acts on.
 */
export async function syncSubscription(input: {
  userId: string;
  status: string;
  interval?: string;
  provider?: string;
  providerCustomerId?: string | null;
  providerSubscriptionId?: string | null;
  currentPeriodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
}) {
  const createData = {
    plan: "pro",
    status: input.status,
    interval: input.interval ?? "monthly",
    provider: input.provider ?? "stripe",
    providerCustomerId: input.providerCustomerId ?? null,
    providerSubscriptionId: input.providerSubscriptionId ?? null,
    currentPeriodEnd: input.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
  };
  const updateData = {
    plan: "pro",
    status: input.status,
    provider: input.provider ?? "stripe",
    ...(input.interval !== undefined ? { interval: input.interval } : {}),
    ...(input.providerCustomerId !== undefined ? { providerCustomerId: input.providerCustomerId } : {}),
    ...(input.providerSubscriptionId !== undefined ? { providerSubscriptionId: input.providerSubscriptionId } : {}),
    ...(input.currentPeriodEnd !== undefined ? { currentPeriodEnd: input.currentPeriodEnd } : {}),
    ...(input.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: input.cancelAtPeriodEnd } : {}),
  };
  return prisma.subscription.upsert({
    where: { userId: input.userId },
    create: { userId: input.userId, ...createData },
    update: updateData,
  });
}

/* ------------------------------------------------------------------- Stripe */

const STRIPE_API = "https://api.stripe.com/v1";

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * Minimal form-encoded client. The Stripe SDK is a large dependency for four
 * endpoints, and every call here is a single POST with flat parameters.
 */
export async function stripeRequest<T>(
  path: string,
  params: Record<string, string | number | undefined>,
): Promise<T> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) body.append(key, String(value));
  }
  const response = await fetch(`${STRIPE_API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
      // Stripe rejects retried idempotency keys that are reused with a
      // different body, so a fresh key per call is correct here.
      "Idempotency-Key": crypto.randomUUID(),
    },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const json = await response.json();
  if (!response.ok) {
    throw new Error(`Stripe ${path} ${response.status}: ${JSON.stringify(json)}`);
  }
  return json as T;
}

/**
 * Parameters for a subscription Checkout Session. Adaptive pricing is turned
 * off and the currency pinned to USD so the amount charged matches the USD
 * price advertised on /pricing (Stripe otherwise converts it to local currency).
 */
export function checkoutSessionParams(input: {
  price: string;
  customerId: string;
  userId: string;
}): Record<string, string> {
  return {
    mode: "subscription",
    customer: input.customerId,
    currency: "usd",
    "adaptive_pricing[enabled]": "false",
    "line_items[0][price]": input.price,
    "line_items[0][quantity]": "1",
    "subscription_data[metadata][userId]": input.userId,
    client_reference_id: input.userId,
    allow_promotion_codes: "true",
    success_url: CHECKOUT_RETURN.success,
    cancel_url: CHECKOUT_RETURN.cancel,
  };
}

export const CHECKOUT_RETURN = {
  success: `${APP_URL}/settings?checkout=success`,
  cancel: `${APP_URL}/pricing?checkout=cancelled`,
};

/**
 * Stop a real subscription now. Used when the account goes away: deleting the
 * row without this would leave Stripe charging a card for an account that no
 * longer exists. Throws if Stripe refuses, so the caller can stop the delete.
 */
export async function endStripeSubscription(userId: string): Promise<void> {
  if (!billingConfigured()) return;
  const row = await prisma.subscription.findUnique({
    where: { userId },
    select: { provider: true, status: true, providerSubscriptionId: true },
  });
  if (!row || row.provider !== "stripe" || !row.providerSubscriptionId) return;
  if (row.status === "canceled") return;

  const response = await fetch(
    `${STRIPE_API}/subscriptions/${row.providerSubscriptionId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (response.ok) return;
  // A subscription Stripe has already dropped is the outcome we wanted.
  if (response.status === 404) return;
  const detail = await response.text();
  throw new Error(`Stripe cancel ${response.status}: ${detail.slice(0, 200)}`);
}

/** Verify Stripe's `t=…,v1=…` header against the raw body. */
export async function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string | undefined,
): Promise<boolean> {
  if (!header || !secret) return false;
  let timestamp = 0;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [rawKey, rawValue] = part.split("=");
    const key = rawKey?.trim();
    const value = rawValue?.trim();
    if (key === "t" && value) timestamp = Number(value);
    if (key === "v1" && value) signatures.push(value);
  }
  if (!Number.isFinite(timestamp) || timestamp <= 0 || signatures.length === 0) return false;
  // Five minutes of tolerance, as Stripe recommends.
  if (Math.abs(Date.now() / 1000 - timestamp) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  const expected = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  // Constant-time-ish comparison across all v1 signatures (supports Stripe secret rotation).
  let matched = false;
  for (const signature of signatures) {
    if (expected.length !== signature.length) continue;
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) {
      diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    }
    if (diff === 0) matched = true;
  }
  return matched;
}