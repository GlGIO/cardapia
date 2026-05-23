# Operations Guide — Cardápio.AI

## Deploy

### Fluxo de deploy (automático via GitHub Actions)

Todo push em `main` dispara o workflow `.github/workflows/deploy.yml`:

1. **migrate** — `supabase link` + `supabase db push` aplica migrations pendentes no projeto Supabase de produção.
2. **sentry-release** — builda o app com sourcemaps e cria uma release no Sentry (depende de `migrate`).
3. **Vercel** — detecta o push em `main` automaticamente e faz o deploy (configurado pelo Vercel dashboard, fora do GitHub Actions).

### Primeiro deploy (S30)

Use o script interativo que cobre todos os passos abaixo:

```bash
bash scripts/setup-prod.sh
```

Ou siga manualmente:

#### a) Supabase

1. Crie o projeto em dashboard.supabase.com → New Project.
   - Region: **South America (São Paulo)** `sa-east-1`
   - Plan: **Pro** (evita pause automático)
2. Anote: Project Ref, URL, anon key, service role key.
3. Aplique as migrations (cria schema + buckets + RLS + planos seed):
   ```bash
   supabase link --project-ref <PROJECT_REF>
   supabase db push
   ```
   Os buckets `menu-public` (público), `dishes-originals` e `posts` (privados) são criados automaticamente pela migration inicial.
4. Configure Auth → URL Configuration:
   - Site URL: `https://cardapio.ai`
   - Redirect URLs: `https://cardapio.ai/auth/callback`
5. Configure SMTP (Authentication → Email → SMTP Settings):
   - Host: `smtp.resend.com`, Port: `465`, User: `resend`, Password: `<RESEND_API_KEY>`
   - Sender: `noreply@cardapio.ai`
6. Copie os templates de `supabase/auth-templates/` para Authentication → Email Templates.

#### b) Stripe

1. Crie os produtos/preços em dashboard.stripe.com (modo Live, BRL):
   - Starter: assinatura mensal — anote o Price ID (`price_...`)
   - Pro: assinatura mensal — anote o Price ID (`price_...`)
2. Crie o webhook apontando para `https://cardapio.ai/api/billing/webhook` com os eventos:
   - `checkout.session.completed`, `customer.subscription.{created,updated,deleted}`, `invoice.{paid,payment_failed}`
3. Anote o Signing secret (`whsec_...`).

#### c) Vercel

1. Crie o projeto em vercel.com e conecte ao repositório GitHub.
2. Configure o domínio `cardapio.ai` em Settings → Domains.
3. Configure todas as env vars (veja tabela abaixo) em Settings → Environment Variables.
4. O Vercel detecta push em `main` e faz deploy automaticamente.

#### d) GitHub Secrets

Configure em Settings → Secrets → Actions:

| Secret | Valor |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | supabase.com → Account → Access Tokens |
| `SUPABASE_PROJECT_REF` | ID do projeto Supabase |
| + todos os demais da tabela de env vars abaixo | — |

#### e) Smoke test pós-deploy

```bash
node scripts/smoke-test.mjs https://cardapio.ai
```

Depois, realize o fluxo manual completo: signup → onboarding → prato → QR → cardápio público → post Instagram → checkout Stripe (sandbox).

### Variáveis de ambiente em produção

Configure no **Vercel → Project → Settings → Environment Variables** para os ambientes Production, Preview e Development conforme necessário.

| Variável | Ambiente | Descrição |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | todos | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | todos | chave anon (pública) |
| `SUPABASE_SERVICE_ROLE_KEY` | server | chave service role — **nunca expor no client** |
| `OPENAI_API_KEY` | server | chave da API OpenAI |
| `STRIPE_SECRET_KEY` | server | chave secreta Stripe |
| `STRIPE_WEBHOOK_SECRET` | server | signing secret do webhook Stripe |
| `BILLING_STRIPE_PRICE_STARTER` | server | Price ID do plano Starter |
| `BILLING_STRIPE_PRICE_PRO` | server | Price ID do plano Pro |
| `RESEND_API_KEY` | server | chave da API Resend |
| `SENTRY_DSN` | server | DSN do Sentry (server-side) |
| `NEXT_PUBLIC_SENTRY_DSN` | client | DSN do Sentry (client-side) |
| `SENTRY_AUTH_TOKEN` | build | token para upload de sourcemaps |
| `SENTRY_ORG` | build | slug da organização no Sentry |
| `SENTRY_PROJECT` | build | nome do projeto no Sentry |
| `APP_BASE_URL` | server | URL canônica sem barra final (ex: `https://cardapio.ai`) |
| `NEXT_PUBLIC_APP_BASE_URL` | todos | mesma URL (necessário para o QR code no client) |
| `CRON_SECRET` | server | autenticação do worker de IA |
| `INTERNAL_REVALIDATE_SECRET` | server | autenticação do endpoint de revalidação |
| `ADMIN_EMAILS` | server | lista de e-mails admin separados por vírgula |
| `SUPABASE_PROJECT_REF` | CI/CD | ID do projeto Supabase (usado no workflow de deploy) |

---

## Rotação de secrets

### CRON_SECRET / INTERNAL_REVALIDATE_SECRET

1. Gere um novo valor: `openssl rand -hex 32`
2. Atualize no Vercel (Production + Preview).
3. Aguarde o próximo deploy ou faça um redeploy manual para o novo valor entrar em vigor.
4. O valor antigo deixa de funcionar imediatamente após o deploy — não há janela de transição necessária.

### OPENAI_API_KEY

1. Gere uma nova chave em platform.openai.com → API keys.
2. Atualize no Vercel.
3. Faça redeploy.
4. Revogue a chave antiga no dashboard da OpenAI.

### SUPABASE_SERVICE_ROLE_KEY

1. Gere uma nova chave em Supabase → Project Settings → API → rotate service role key.
2. Atualize no Vercel e em qualquer CI secret.
3. Faça redeploy.

### STRIPE_SECRET_KEY

Não é possível rotacionar chaves Stripe diretamente — é preciso criar uma nova chave restrita e aposentar a antiga no dashboard.

### RESEND_API_KEY

1. Gere uma nova chave em resend.com → API Keys.
2. Atualize no Vercel.
3. Faça redeploy.
4. Delete a chave antiga no Resend.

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

| Variável | Descrição |
|---|---|
| `CRON_SECRET` | Autenticação do endpoint `/api/internal/ai-worker`. Nunca exponha com prefixo `NEXT_PUBLIC_`. |
| `INTERNAL_REVALIDATE_SECRET` | Autenticação do endpoint `/api/internal/revalidate`. Se ausente, o endpoint usa `CRON_SECRET` como fallback. |

Para invocar o worker manualmente em desenvolvimento:

```bash
curl -X POST http://localhost:3000/api/internal/ai-worker \
  -H "Authorization: Bearer $CRON_SECRET"
```

### Monitorando jobs presos

Jobs com `status = 'processing'` há mais de 2 minutos são considerados presos. O worker faz o sweep automaticamente a cada iteração via `worker_sweep_stale()`. Para inspecionar manualmente:

```sql
SELECT id, kind, status, attempts, error, processing_timeout_at
FROM ai_jobs
WHERE status = 'processing'
  AND processing_timeout_at < now();
```

Para recolocar manualmente na fila:

```sql
UPDATE ai_jobs
SET status = 'queued', attempts = attempts + 1
WHERE id = '<job-id>';
```

---

## Resend — verificação de domínio (DKIM/SPF)

Emails são enviados de `no-reply@cardapio.ai` via Resend. Antes de ir para produção, verifique o domínio de envio ou todos os emails cairão em spam.

### Passos

1. Acesse [resend.com](https://resend.com) → **Domains** → **Add Domain** → insira `cardapio.ai`.
2. Adicione os registros DNS exibidos pelo Resend no seu provedor:

   | Type | Name | Value |
   |------|------|-------|
   | TXT | `resend._domainkey.cardapio.ai` | chave DKIM pública (copie do dashboard) |
   | TXT | `cardapio.ai` | `v=spf1 include:amazonses.com ~all` (ou valor fornecido pelo Resend) |
   | MX | `resend-smtp.cardapio.ai` | registro MX do Resend |

3. Aguarde propagação DNS (até 48 horas; geralmente < 15 min no Cloudflare).
4. Clique em **Verify** no Resend. O status deve ser **Verified**.

### Templates de email

| Template | Gatilho | Descrição |
|----------|---------|-----------|
| `welcome` | `POST /api/restaurants/finalize-onboarding` — primeira geração de QR | Parabéns + URL do cardápio + link de download do QR |
| `payment_receipt` | `invoice.paid` (Stripe webhook, valor > 0) | Número da fatura, valor, plano, data |
| `downgrade_notice` | `customer.subscription.deleted` (Stripe webhook) | Explica mudança de plano, link para billing |

Todos os templates estão em `lib/email/resend.ts`.

### Teste local de emails

Use o sender `onboarding@resend.dev` do Resend em desenvolvimento (não exige verificação de domínio). Altere `FROM_EMAIL` em `lib/email/resend.ts` apenas para testes locais; nunca faça commit dessa alteração.

---

## Sentry

Configure as duas variáveis no Vercel:

- `SENTRY_DSN` — DSN para erros server-side (Node.js).
- `NEXT_PUBLIC_SENTRY_DSN` — DSN para erros client-side (browser). Pode apontar para o mesmo projeto ou para um projeto separado.

Obtenha o DSN em **Sentry → Project → Settings → Client Keys**.

Para upload de sourcemaps no deploy, configure também:
- `SENTRY_AUTH_TOKEN` — em Sentry → Settings → Auth Tokens.
- `SENTRY_ORG` — slug da organização.
- `SENTRY_PROJECT` — nome do projeto (ex: `cardapio-ai`).

---

## Runbook de incidentes

### Worker de IA parou de processar jobs

1. Verifique se o Vercel Cron está ativo em **Vercel → Project → Settings → Crons**.
2. Verifique os logs do handler em **Vercel → Functions → /api/internal/ai-worker**.
3. Consulte jobs presos no banco (SQL acima).
4. Se `OPENAI_API_KEY` expirou ou foi revogada, rotacione conforme a seção acima e faça redeploy.

### Emails não chegando

1. Verifique o status do domínio no Resend dashboard.
2. Verifique se `RESEND_API_KEY` é válida.
3. Verifique os logs de envio em **Resend → Logs**.

### Stripe webhook não processando

1. Verifique se o endpoint está configurado em **Stripe → Webhooks** apontando para `https://cardapio.ai/api/billing/webhook`.
2. Verifique se `STRIPE_WEBHOOK_SECRET` está correto (deve ser o signing secret do endpoint específico, não a chave secreta da conta).
3. Verifique os logs do webhook em **Stripe → Webhooks → endpoint → logs**.
4. Eventos duplicados são idempotentes via `stripe_events.stripe_event_id UNIQUE` — não causam problemas.

### Cardápio público não atualiza após mudança

O cache Next.js tem TTL de 30 segundos (fallback). Se após 30s ainda não atualizou:

1. Verifique se `revalidateTag` está sendo chamado na mutação correspondente (veja `lib/cache/revalidate.ts`).
2. Force revalidação manual via:

```bash
curl -X POST https://<domínio>/api/internal/revalidate \
  -H "Authorization: Bearer $INTERNAL_REVALIDATE_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tag": "restaurant:<slug>"}'
```
