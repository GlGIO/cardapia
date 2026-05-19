# Operations Guide — Cardápio.AI

## Resend — domain verification (DKIM/SPF)

Emails are sent from `no-reply@cardapio.ai` via Resend. Before going to production, verify the sending domain or all emails will land in spam.

### Steps

1. Log in to [resend.com](https://resend.com) and go to **Domains**.
2. Click **Add Domain** and enter `cardapio.ai`.
3. Resend will display DNS records to add. Add all of them to your DNS provider:

   | Type | Name | Value |
   |------|------|-------|
   | TXT | `resend._domainkey.cardapio.ai` | (DKIM public key — copy from Resend dashboard) |
   | TXT | `cardapio.ai` | `v=spf1 include:amazonses.com ~all` (or use Resend's provided value) |
   | MX | `resend-smtp.cardapio.ai` | Resend MX record (copy from dashboard) |

4. Wait for DNS propagation (up to 48 hours; usually under 15 minutes on Cloudflare).
5. Click **Verify** in the Resend dashboard. Status must turn **Verified** before sending.

### Environment variable

Set the following in Vercel (and `.env.local` for local dev):

```
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxx
```

Never use `NEXT_PUBLIC_` prefix — this key is server-only.

### Testing emails locally

Use the Resend test mode by pointing to their sandbox address, or use Resend's built-in `onboarding@resend.dev` sender while in development (no domain verification required). Change `FROM_EMAIL` in `lib/email/resend.ts` only for local tests; never commit that change.

### Templates

| Template | Trigger | Description |
|----------|---------|-------------|
| `welcome` | `POST /api/restaurants/finalize-onboarding` — first time QR is generated | Congratulations + menu URL + QR download link |
| `payment_receipt` | `invoice.paid` Stripe webhook (amount > 0) | Invoice number, amount, plan, date |
| `downgrade_notice` | `customer.subscription.deleted` Stripe webhook | Explains plan change, links to billing page |

All templates are defined in `lib/email/resend.ts`.

---

## Vercel Cron

The AI worker runs at `POST /api/internal/ai-worker`, scheduled via `vercel.json`:

```json
{ "path": "/api/internal/ai-worker", "schedule": "* * * * *" }
```

The handler loops 4 × 15s to drain the queue within the 5-minute invocation window (`maxDuration = 300`). Authenticate with `Authorization: Bearer $CRON_SECRET` or the `x-vercel-cron` header injected by Vercel automatically.

Set `CRON_SECRET` in Vercel environment variables (random 32-char string).

---

## Sentry

`SENTRY_DSN` (server) and `NEXT_PUBLIC_SENTRY_DSN` (client) must both be set. They can point to the same DSN or separate projects for server/client split. Configure via **Project → Settings → Client Keys** in the Sentry dashboard.
