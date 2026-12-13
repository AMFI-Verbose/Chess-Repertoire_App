import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { syncSubscription, verifyStripeSignature } from "@/lib/billing";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook. This is the only place a real payment turns into access, so
 * it verifies the signature against the raw body before reading anything.
 *
 * Handled events:
 *   checkout.session.completed            first payment, subscription is live
 *   customer.subscription.created|updated renewals, plan changes, cancellations
 *   customer.subscription.deleted         the subscription is over
 *
 * Everything else is acknowledged with 200 so Stripe stops retrying.
 */

type StripeSubscription = {
  id: string;
  status: string;
  /**
   * Older API versions put the period on the subscription; 2025-03-31 and later
   * moved it onto each item. Both shapes are read, so an account created before
   * or after that change shows the same renewal date.
   */
  current_period_end?: number;
  /**
   * Older API versions flag a cancel-at-period-end with this boolean; the
   * 2025-06-30 baseline dropped it in favour of a `cancel_at` timestamp, so
   * both are read or a portal cancellation looks like a renewal.
   */
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  canceled_at?: number | null;
  customer?: string;
  metadata?: { userId?: string };
  items?: {
    data?: {
      current_period_end?: number;
      price?: { id?: string };
    }[];
  };
};

function periodEndOf(subscription: StripeSubscription): Date | null {
  const seconds =
    subscription.items?.data?.[0]?.current_period_end ??
    subscription.current_period_end;
  return seconds ? new Date(seconds * 1000) : null;
}

/** Will this subscription stop at the end of the paid period? */
function cancelsAtEnd(subscription: StripeSubscription): boolean {
  if (subscription.cancel_at_period_end) return true;
  if (typeof subscription.cancel_at === "number") return true;
  // `canceled_at` is also set by an immediate cancel, which arrives as
  // `deleted` and keeps "canceled" as its status.
  return (
    typeof subscription.canceled_at === "number" &&
    subscription.status !== "canceled"
  );
}

type StripeCheckoutSession = {
  client_reference_id?: string | null;
  subscription?: string | null;
  customer?: string | null;
  payment_status?: string | null;
  metadata?: { userId?: string };
};

function intervalForPriceId(priceId: string | undefined): string {
  if (!priceId) return "monthly";
  return priceId === process.env.STRIPE_PRICE_YEARLY ? "yearly" : "monthly";
}

export async function POST(request: Request) {
  const payload = await request.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");

  if (!(await verifyStripeSignature(payload, signature, secret))) {
    return NextResponse.json({ error: "Bad signature." }, { status: 400 });
  }

  let event: { id?: string; type?: string; data?: { object?: unknown } };
  try {
    event = JSON.parse(payload);
  } catch {
    return NextResponse.json({ error: "Bad JSON." }, { status: 400 });
  }

  const type = event.type ?? "";
  const object = event.data?.object as StripeSubscription & StripeCheckoutSession;

  try {
    if (type === "checkout.session.completed") {
      const userId = object.client_reference_id ?? object.metadata?.userId;
      const paid =
        !object.payment_status ||
        object.payment_status === "paid" ||
        object.payment_status === "no_payment_required";
      if (userId && paid) {
        await syncSubscription({
          userId,
          status: "active",
          provider: "stripe",
          ...(object.customer ? { providerCustomerId: object.customer } : {}),
          ...(object.subscription ? { providerSubscriptionId: object.subscription } : {}),
        });
      }
    }

    if (
      type === "customer.subscription.created" ||
      type === "customer.subscription.updated" ||
      type === "customer.subscription.deleted"
    ) {
      const subscription = object as StripeSubscription;
      const userId =
        subscription.metadata?.userId ??
        (
          await prisma.subscription.findFirst({
            where: {
              OR: [
                { providerSubscriptionId: subscription.id },
                ...(subscription.customer ? [{ providerCustomerId: subscription.customer }] : []),
              ],
            },
            select: { userId: true },
          })
        )?.userId;

      if (userId) {
        const ended = type === "customer.subscription.deleted";
        const periodEnd = periodEndOf(subscription);
        await syncSubscription({
          userId,
          // A deleted subscription keeps "canceled" so Settings can still show
          // when access stopped; active-ness is decided by status and period.
          status: ended ? "canceled" : subscription.status,
          interval: intervalForPriceId(subscription.items?.data?.[0]?.price?.id),
          provider: "stripe",
          providerCustomerId: subscription.customer ?? null,
          providerSubscriptionId: subscription.id,
          // Leaving this out keeps the stored date: a renewal event that only
          // carries a new price should not blank the renewal date.
          ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
          cancelAtPeriodEnd: cancelsAtEnd(subscription),
        });
      }
    }
  } catch (error) {
    // A 500 makes Stripe retry, which is what we want if the database blinked.
    console.error("[billing] webhook failed:", type, error);
    return NextResponse.json({ error: "Handler failed." }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}