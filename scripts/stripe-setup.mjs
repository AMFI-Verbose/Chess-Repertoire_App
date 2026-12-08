#!/usr/bin/env node
/**
 * Create the Stripe products and prices this app expects, then print the env
 * block to paste into .env.
 *
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
 *
 * Safe to run twice: prices are looked up by `lookup_key`, so a second run
 * reports the existing ids instead of piling up duplicates.
 */
import { readFileSync } from "node:fs";

const KEY = process.env.STRIPE_SECRET_KEY;

if (!KEY) {
  console.error(
    "STRIPE_SECRET_KEY is not set.\n" +
      "Grab the test secret key from https://dashboard.stripe.com/test/apikeys and run:\n" +
      "  STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs",
  );
  process.exit(1);
}

const WANTED = [
  {
    lookupKey: "pro_monthly",
    nickname: "Pro — monthly",
    env: "STRIPE_PRICE_MONTHLY",
    amount: 600,
    interval: "month",
  },
  {
    lookupKey: "pro_yearly",
    nickname: "Pro — yearly",
    env: "STRIPE_PRICE_YEARLY",
    amount: 4800,
    interval: "year",
  },
];

async function api(path, body) {
  const response = await fetch(`https://api.stripe.com/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body ? new URLSearchParams(body).toString() : undefined,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`${path}: ${data.error?.message ?? response.status}`);
  }
  return data;
}

async function main() {
  const account = await api("/account");
  console.log(
    `Stripe account: ${account.settings?.dashboard?.display_name ?? account.id}` +
      `${account.livemode ? " (LIVE — real money)" : " (test mode)"}`,
  );

  const products = await api("/products?active=true&limit=100");
  let product = products.data.find((item) => item.name === "Chess Repertoire Pro");
  if (!product) {
    product = await api("/products", {
      name: "Chess Repertoire Pro",
      description: "Every chapter of the course, as it grows.",
    });
    console.log(`Created product ${product.id}`);
  } else {
    console.log(`Using product ${product.id}`);
  }

  const prices = await api(`/prices?active=true&product=${product.id}&limit=100`);
  const lines = [];

  for (const want of WANTED) {
    let price = prices.data.find((item) => item.lookup_key === want.lookupKey);
    if (!price) {
      price = await api("/prices", {
        product: product.id,
        currency: "usd",
        unit_amount: String(want.amount),
        "recurring[interval]": want.interval,
        lookup_key: want.lookupKey,
        nickname: want.nickname,
      });
      console.log(`Created ${want.nickname}: ${price.id}`);
    } else {
      const amount = price.unit_amount === want.amount ? "" : ` — WARNING: $${price.unit_amount / 100}, expected $${want.amount / 100}`;
      console.log(`Using ${want.nickname}: ${price.id}${amount}`);
    }
    lines.push(`${want.env}="${price.id}"`);
  }

  // Only reuse .env keys that are already there, never invent one.
  let envText = "";
  try {
    envText = readFileSync(new URL("../.env", import.meta.url), "utf8");
  } catch {
    envText = "";
  }
  const hasSecret = /^STRIPE_SECRET_KEY=/m.test(envText);

  console.log("\nAdd this to .env:\n");
  console.log(`STRIPE_SECRET_KEY="${KEY.replace(/^(.{12}).*(.{4})$/, "$1…$2")}"`);
  for (const line of lines) console.log(line);
  console.log('STRIPE_WEBHOOK_SECRET="whsec_..."   # from: stripe listen --forward-to localhost:3000/api/billing/webhook');

  if (hasSecret) {
    console.log("\n.env already has a STRIPE_SECRET_KEY — the price lines above are the ones to add.");
  } else {
    console.log("\n.env has no STRIPE_SECRET_KEY yet; the whole block above is new.");
  }
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});