# Paystack Pro billing (test mode)

VOC-Engine Pro is priced at NGN 3,000 for 30 days (300,000 kobo). Checkout is one-time/manual renewal; no recurring authorization is requested.

## Supabase Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets. Never add them to Vite variables, source control, or chat.

- `PAYSTACK_SECRET_KEY`: Paystack **test** secret key beginning `sk_test_`.
- `PAYSTACK_WEBHOOK_SECRET`: optional but recommended webhook signing secret beginning `whsec_`. If not configured, the webhook accepts the legacy `x-paystack-signature` signed with the test secret key.
- `VOC_APP_ORIGIN`: `https://voc-engine.vercel.app`.

The initializer and verifier explicitly reject keys that do not begin with `sk_test_`, and payment verification also requires Paystack's transaction domain to be `test`. Do not add a live key to this integration.

## Deploy after merging the database migration

Deploy these functions with JWT verification enabled for the first two and disabled only for the Paystack webhook:

- `paystack-initialize` — `verify_jwt: true`
- `paystack-verify` — `verify_jwt: true`
- `paystack-webhook` — `verify_jwt: false` (it authenticates Paystack using the signature on the raw body)

Set the Paystack webhook URL to:

`https://edomhlmngnxhbipnetpu.supabase.co/functions/v1/paystack-webhook`

Subscribe to `charge.success`. The handler verifies the signature, then independently calls Paystack's transaction verification endpoint and checks reference, amount (300000), currency (NGN), status (success), and test domain before activating Pro.

## Test checklist

1. A signed-in test user starts checkout; the amount must be NGN 3,000.
2. A successful Paystack test payment returns to `/?payment=callback&reference=...`; the app calls `paystack-verify` before displaying Pro.
3. Send an invalid signature; webhook must return 401.
4. Verify a wrong amount, wrong currency, live-domain transaction, pending transaction, or unknown reference; no Pro entitlement is granted.
5. Deliver the same valid webhook twice; the second delivery must not extend the entitlement again.
6. Confirm the entitlement expires after 30 days and the server-side generation quota returns to Free.

Do not merge or enable production payments until the test cases pass. The current functions are test-mode-only.
