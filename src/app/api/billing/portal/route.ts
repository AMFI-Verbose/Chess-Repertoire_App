import { NextResponse } from "next/server";

import { getViewer } from "@/lib/auth";
import { APP_URL } from "@/lib/mail";
import { getSubscription, stripeConfigured, stripeRequest } from "@/lib/billing";

export const dynamic = "force-dynamic";

/** Open Stripe's hosted portal: cards, invoices, cancellation. */
export async function POST() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!stripeConfigured()) {
    return NextResponse.json({ error: "Billing is not configured." }, { status: 503 });
  }

  const subscription = await getSubscription(viewer.id);
  const customer = subscription?.providerCustomerId;
  if (!customer) {
    return NextResponse.json({ error: "No billing account yet — subscribe first." }, { status: 400 });
  }

  try {
    const session = await stripeRequest<{ url: string }>("/billing_portal/sessions", {
      customer,
      return_url: `${APP_URL}/settings`,
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[billing] portal failed:", error);
    return NextResponse.json({ error: "Stripe did not accept that. Try again." }, { status: 502 });
  }
}
