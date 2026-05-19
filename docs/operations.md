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

## Vercel Cron — worker de IA

### Por que Vercel Cron (e não pg_cron / pg_net)

O worker usa **Vercel Cron** em vez de extensões Postgres (`pg_cron` + `pg_net`) por três motivos:

1. `pg_cron` e `pg_net` exigem que a extensão seja habilitada na instância Supabase — adiciona dependência de infra e dificulta testes locais.
2. O handler Next.js (`app/api/internal/ai-worker/route.ts`) já roda no Node.js runtime e tem acesso direto ao SDK OpenAI e ao SDK Sharp, sem necessidade de edge functions extras.
3. A lógica de rate-limit (5 imagens/min, Tier 1 OpenAI) é mais fácil de implementar e testar em TypeScript do que em PL/pgSQL.

**Nenhuma migration cria `cron.schedule` ou usa `pg_net`.** Toda a orquestração está no handler Next.js.

### Configuração

O cron está declarado em `vercel.json`:

```json
{
  "crons": [
    { "path": "/api/internal/ai-worker", "schedule": "* * * * *" }
  ]
}
```

O handler executa 4 iterações de 15 segundos dentro da janela de 5 minutos (`maxDuration = 300`). A autenticação aceita dois formatos:

- **Header automático Vercel:** `x-vercel-cron: 1` (injetado pelo runtime em produção).
- **Header manual (scripts/testes):** `Authorization: Bearer $CRON_SECRET`.

### Gerando e configurando os segredos

Gere um valor aleatório de 32 bytes para cada segredo:

```bash
openssl rand -hex 32
```

Execute o comando **duas vezes** — uma para `CRON_SECRET` e outra para `INTERNAL_REVALIDATE_SECRET`. Use valores distintos.

Configure as variáveis no Vercel:

1. Acesse **Vercel → Project → Settings → Environment Variables**.
2. Adicione cada variável para os ambientes **Production**, **Preview**, e **Development** conforme necessário.

| Variável | Descrição |
|---|---|
| `CRON_SECRET` | Autenticação do endpoint `/api/internal/ai-worker`. Nunca exponha com prefixo `NEXT_PUBLIC_`. |
| `INTERNAL_REVALIDATE_SECRET` | Autenticação do endpoint `/api/internal/revalidate`. Alternativa ao `CRON_SECRET` para scripts externos de revalidação. Se ausente, o endpoint usa `CRON_SECRET` como fallback. |

Para desenvolvimento local, adicione as mesmas variáveis no `.env.local`:

```bash
CRON_SECRET=seu_valor_gerado_aqui
INTERNAL_REVALIDATE_SECRET=outro_valor_gerado_aqui
```

Para invocar o worker manualmente em desenvolvimento:

```bash
curl -X POST http://localhost:3000/api/internal/ai-worker \
  -H "Authorization: Bearer $CRON_SECRET"
```

---

## Sentry

`SENTRY_DSN` (server) and `NEXT_PUBLIC_SENTRY_DSN` (client) must both be set. They can point to the same DSN or separate projects for server/client split. Configure via **Project → Settings → Client Keys** in the Sentry dashboard.
