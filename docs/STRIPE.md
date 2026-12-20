# Setting up Stripe

The app is built so that billing is either fully configured or clearly absent.
With no keys it runs in **local mode**: `/pricing` grants Pro directly with no
card, and Settings shows a `local billing` badge so nobody mistakes it for a
paid deployment. Nothing here has to be done to keep developing.

Everything below is test mode. No real money moves until you swap `sk_test_…`
for `sk_live_…` at the very end.

---

## 1. Two prices, one product

Get the test secret key from <https://dashboard.stripe.com/test/apikeys>
(developers → API keys → *Secret key*), then:

```bash
cd /Users/chujiepeng/Doubao/chats/2026-11-18/new-chat
STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
```

The script creates (or finds, by `lookup_key`) one product, *Chess Repertoire
Pro*, with two recurring prices:

| lookup key | price | interval |
| --- | --- | --- |
| `pro_monthly` | $6.00 | month |
| `pro_yearly` | $48.00 | year |

and prints the four env lines to paste into `.env`. Running it twice is safe —
it reports the existing ids instead of duplicating them.

## 2. The three keys the app needs

`.env` (never committed):

```bash
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_PRICE_MONTHLY="price_..."
STRIPE_PRICE_YEARLY="price_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
```

`billingConfigured()` turns on only when the first three are present, so a
half-finished setup stays in local mode rather than breaking checkout.

## 3. Webhooks — this is what actually grants access

The webhook is the only writer of a paid subscription. `/api/billing/checkout`
creates the session; the browser returning to `/settings` proves nothing.

**Locally**, the Stripe CLI forwards events and prints the signing secret.
That secret is temporary: it changes every time `stripe listen` restarts, so a
copied value goes stale silently (webhooks start answering 400). Use the helper
script, which starts the listener, writes the fresh `whsec_…` into `.env` and
restarts the app:

```bash
stripe login                      # one browser approval, once
sh scripts/stripe-listen.sh       # start listener, update .env, restart npm start
```

The listener runs in the background (log: `/tmp/stripe-listen.log`), and the
app restarts on port 3000. Run the script again after a reboot or whenever
the listener stops. You can also do the three steps by hand with
`npm run stripe:listen` → copy `whsec_…` into `.env` → restart `npm start`.

Then pay with the test card
`4242 4242 4242 4242`, any future expiry, any CVC. The walk through should be:

1. `/pricing` → *Get Pro* → Stripe's page
2. card accepted → back at `/settings?checkout=success`
3. within a second or two the Plan section says **Pro** and the nav shows `pro`
4. `/learn` → the Pro chapters open

**In production**, add the endpoint in the dashboard
(developers → webhooks → *Add endpoint*): `https://your-domain/api/billing/webhook`
with the events

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

then copy *that* endpoint's signing secret into `STRIPE_WEBHOOK_SECRET`. The
secret is per endpoint — the CLI's `whsec_…` will not verify dashboard events.

The handler rejects anything without a valid signature (400) and returns 500 on
a database failure, which is what makes Stripe retry. It is idempotent: the
same event twice writes the same row.

## 4. What the customer sees afterwards

- `/settings` → *Manage billing* opens Stripe's hosted portal: card, invoices,
  cancellation. No card data is stored in this database, ever.
- Cancelling sets `cancelAtPeriodEnd`; access runs to `currentPeriodEnd` and
  then `userIsPro()` returns false on its own — no cron job involved.

## 5. Going live

1. Activate the account in Stripe (business details, bank account).
2. Repeat step 1 with the live key, then paste the `price_…` ids in production.
3. Add the live webhook endpoint (step 3) and its own secret.
4. Remove `ALLOW_DEV_BILLING` from production, or set it to `0`.

`ALLOW_DEV_BILLING=1` on a production build lets anyone grant themselves Pro
from `/pricing` with no card. It exists for demos and staging, and the local
grant button says so plainly (`End local grant` in Settings).

## One API-version detail

`current_period_end` moved off the subscription object onto its items. The
webhook reads both shapes, so a renewal date written before or after that change
is the same value; a handler that only reads `subscription.current_period_end`
silently stores a null date on current API versions.

## Checking it without a browser

```bash
# unsigned: must be rejected
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  -H 'stripe-signature: t=1,v1=deadbeef' -d '{"type":"x"}' \
  localhost:3000/api/billing/webhook        # → 400

# what the app thinks the account is
psql "$DATABASE_URL" -c 'select "userId",status,interval,"currentPeriodEnd" from "Subscription";'
```