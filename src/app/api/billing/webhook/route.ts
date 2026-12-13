import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import {
  cancelsAtEnd,
  periodEndOf,
  syncSubscription,
  verifyStripeSignature,
  type StripeSubscription,
} from "@/lib/billing";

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

/**
 * Which account does this subscription belong to? Metadata is authoritative,
 * then the stored subscription id. The customer is only a fallback for a row
 * that has no subscription id yet: matching on the customer alone would let a
 * second subscription on the same customer overwrite the first one.
 */
async function findUserIdFor(subscription: StripeSubscription): Promise<string | undefined> {
  const byId = await prisma.subscription.findFirst({
    where: { providerSubscriptionId: subscription.id },
    select: { userId: true },
  });
  if (byId) return byId.userId;
  if (!subscription.customer) return undefined;
  const byCustomer = await prisma.subscription.findFirst({
    where: { providerCustomerId: subscription.customer, providerSubscriptionId: null },
    select: { userId: true },
  });
  return byCustomer?.userId;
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
        (await findUserIdFor(subscription));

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