/**
 * Billing rules, checked without a network.
 *
 * The webhook is the only place a payment becomes access, so the two things it
 * gets wrong most easily are read here against real Stripe payload shapes:
 * where the period end lives, and how a cancellation is spelled. Signature
 * verification is checked with a locally computed HMAC.
 *
 * Run with `npx tsx scripts/check-billing.mts`. No database rows are created.
 */
import crypto from "node:crypto";

import {
  cancelsAtEnd,
  checkoutSessionParams,
  periodEndOf,
  subscriptionIsActive,
  verifyStripeSignature,
  type StripeSubscription,
} from "../src/lib/billing";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? "  ok" : "FAIL"}  ${label}  ${JSON.stringify(actual)}`);
}

function sub(overrides: Partial<StripeSubscription>): StripeSubscription {
  return { id: "sub_test", status: "active", ...overrides };
}

const JAN_13 = 1799830010; // 2027-01-13T08:46:50Z, the sandbox period end

async function main() {
  console.log("period end");
  check(
    "item-level wins over the old top-level field",
    periodEndOf(sub({ current_period_end: 1, items: { data: [{ current_period_end: JAN_13 }] } })),
    new Date(JAN_13 * 1000),
  );
  check(
    "old top-level field still read",
    periodEndOf(sub({ current_period_end: JAN_13 })),
    new Date(JAN_13 * 1000),
  );
  check("no period anywhere", periodEndOf(sub({})), null);

  console.log("cancellation");
  check("legacy boolean", cancelsAtEnd(sub({ cancel_at_period_end: true })), true);
  check(
    "2025-06 cancel_at timestamp",
    cancelsAtEnd(sub({ cancel_at: JAN_13, canceled_at: 1797152538 })),
    true,
  );
  check("renewing subscription", cancelsAtEnd(sub({})), false);
  check(
    "already ended (status canceled)",
    cancelsAtEnd(sub({ status: "canceled", canceled_at: 1797153173 })),
    false,
  );

  console.log("access");
  const future = new Date(Date.now() + 86_400_000);
  const past = new Date(Date.now() - 86_400_000);
  const row = (status: string, end: Date | null) => ({
    plan: "pro",
    interval: "monthly",
    status,
    provider: "stripe",
    currentPeriodEnd: end,
    cancelAtPeriodEnd: false,
  });
  check("active with time left", subscriptionIsActive(row("active", future)), true);
  check("active, period over", subscriptionIsActive(row("active", past)), false);
  check("canceled", subscriptionIsActive(row("canceled", future)), false);
  check("incomplete checkout", subscriptionIsActive(row("incomplete", null)), false);
  check("trialing", subscriptionIsActive(row("trialing", future)), true);
  check("no row", subscriptionIsActive(null), false);

  console.log("checkout currency");
  const checkout = checkoutSessionParams({
    price: "price_test",
    customerId: "cus_test",
    userId: "user_test",
  });
  check("adaptive pricing disabled", checkout["adaptive_pricing[enabled]"], "false");
  check("presentment currency pinned to usd", checkout.currency, "usd");
  check("subscription mode", checkout.mode, "subscription");

  console.log("signature");
  const secret = "whsec_local_check";
  const body = JSON.stringify({ id: "evt_1", type: "customer.subscription.updated" });
  const sign = (payload: string, t: number) =>
    `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
  const now = Math.floor(Date.now() / 1000);
  check("valid", await verifyStripeSignature(body, sign(body, now), secret), true);
  check("tampered body", await verifyStripeSignature(body + " ", sign(body, now), secret), false);
  check("stale timestamp", await verifyStripeSignature(body, sign(body, now - 900), secret), false);
  check("wrong secret", await verifyStripeSignature(body, sign(body, now), "whsec_other"), false);
  check("no header", await verifyStripeSignature(body, null, secret), false);
  check("no secret configured", await verifyStripeSignature(body, sign(body, now), undefined), false);

  if (failures > 0) {
    console.error(`\n${failures} check${failures === 1 ? "" : "s"} failed`);
    process.exit(1);
  }
  console.log("\nall billing checks passed");
}

main();