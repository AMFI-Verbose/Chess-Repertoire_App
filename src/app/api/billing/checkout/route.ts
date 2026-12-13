import { NextResponse } from "next/server";

import { getViewer } from "@/lib/auth";
import {
  CHECKOUT_RETURN,
  billingConfigured,
  devBillingAllowed,
  devGrant,
  priceIdFor,
  stripeRequest,
  isPlanId,
  subscriptionIsActive,
} from "@/lib/billing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Session = { id: string; url: string };

/**
 * Start a subscription. With Stripe configured this is a real Checkout
 * Session; without keys a local install gets a dev grant so the whole paywall
 * (locked lesson, settings state, nav badge) can be walked end to end.
 */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  let plan: unknown;
  try {
    ({ plan } = await request.json());
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const candidate = typeof plan === "string" ? plan : null;
  if (!isPlanId(candidate)) {
    return NextResponse.json({ error: "Pick a plan." }, { status: 400 });
  }
  const chosen = candidate;

  if (!billingConfigured()) {
    if (!devBillingAllowed()) {
      return NextResponse.json(
        { error: "Billing is not configured on this deployment." },
        { status: 503 },
      );
    }
    await devGrant(viewer.id, chosen);
    return NextResponse.json({ url: "/settings?checkout=success" });
  }

  const price = priceIdFor(chosen);
  if (!price) return NextResponse.json({ error: "That price is missing." }, { status: 500 });

  try {
    // One subscription per account. Without this a second tab (or a double
    // click) starts a second Stripe subscription and the card is charged twice.
    const current = await prisma.subscription.findUnique({
      where: { userId: viewer.id },
      select: {
        provider: true,
        status: true,
        currentPeriodEnd: true,
        providerCustomerId: true,
        cancelAtPeriodEnd: true,
      },
    });
    if (current?.provider === "stripe" && subscriptionIsActive(current)) {
      return NextResponse.json(
        {
          error: current.cancelAtPeriodEnd
            ? "Pro is already paid through the end of the period. Turn it back on in Manage billing."
            : "You are already subscribed. Manage the card or the plan in Manage billing.",
        },
        { status: 409 },
      );
    }

    // Reuse the Stripe customer if this account has one; otherwise create it
    // and remember the id on the subscription row.
    let customerId = current?.providerCustomerId ?? null;
    if (!customerId) {
      const customer = await stripeRequest<{ id: string }>("/customers", {
        email: viewer.email,
        "metadata[userId]": viewer.id,
      });
      customerId = customer.id;
      await prisma.subscription.upsert({
        where: { userId: viewer.id },
        create: {
          userId: viewer.id,
          provider: "stripe",
          providerCustomerId: customerId,
          status: "incomplete",
          interval: chosen,
        },
        update: { providerCustomerId: customerId },
      });
    }

    const session = await stripeRequest<Session>("/checkout/sessions", {
      mode: "subscription",
      customer: customerId,
      "line_items[0][price]": price,
      "line_items[0][quantity]": 1,
      "subscription_data[metadata][userId]": viewer.id,
      client_reference_id: viewer.id,
      allow_promotion_codes: "true",
      success_url: CHECKOUT_RETURN.success,
      cancel_url: CHECKOUT_RETURN.cancel,
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[billing] checkout failed:", error);
    return NextResponse.json({ error: "Stripe did not accept that. Try again." }, { status: 502 });
  }
}
