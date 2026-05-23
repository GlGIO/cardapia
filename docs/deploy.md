# Deploy — Cardápio.AI

Guia passo a passo para o primeiro deploy em produção. Para rotação de secrets, runbook de incidentes e configurações avançadas, veja [`operations.md`](./operations.md).

---

## Pré-requisitos

Antes de começar, tenha contas e ferramentas prontas:

**Contas:**
- [Supabase](https://supabase.com) (plano Pro recomendado)
- [Vercel](https://vercel.com)
- [Stripe](https://stripe.com) (modo Live)
- [OpenAI](https://platform.openai.com)
- [Resend](https://resend.com)
- [Sentry](https://sentry.io) (opcional, mas recomendado)
- Domínio próprio (ex: `cardapio.ai`) com acesso ao DNS

**Ferramentas locais:**
- `node` 20+
- `pnpm` 9+
- `supabase` CLI — `brew install supabase/tap/supabase`
- `openssl`, `curl`, `git`

---

## Caminho rápido (recomendado)

O projeto inclui um script interativo que conduz cada etapa:

```bash
bash scripts/setup-prod.sh
```

Ele gera os secrets, pergunta valores, mostra o que configurar onde e valida pré-requisitos. Use-o e pule direto para [Smoke test](#7-smoke-test-pós-deploy).

Se preferir fazer manualmente, siga as seções abaixo.

---

## 1. Supabase

1. **Criar projeto** em [supabase.com/dashboard](https://supabase.com/dashboard) → New Project
   - Region: `sa-east-1` (São Paulo)
   - Plan: **Pro** (evita pause automático)
2. **Anotar credenciais** (Project Settings → API):
   - Project Ref
   - URL
   - `anon` key
   - `service_role` key (⚠️ secreta)
3. **Aplicar migrations** (cria schema, buckets `menu-public`/`dishes-originals`/`posts`, RLS, planos):
   ```bash
   supabase link --project-ref <PROJECT_REF>
   supabase db push
   ```
4. **Configurar Auth** → URL Configuration:
   - Site URL: `https://<seu-domínio>`
   - Redirect URLs: `https://<seu-domínio>/auth/callback`
5. **Configurar SMTP** (Authentication → Email → SMTP Settings):
   - Host: `smtp.resend.com` · Port: `465` · User: `resend` · Password: `<RESEND_API_KEY>`
   - Sender: `no-reply@<seu-domínio>`
6. **Copiar templates** de `supabase/auth-templates/*.html` para Authentication → Email Templates.

---

## 2. Stripe

1. **Criar produtos/preços** (modo Live, moeda BRL):
   - Plano **Starter** — assinatura mensal → anote o Price ID (`price_...`)
   - Plano **Pro** — assinatura mensal → anote o Price ID (`price_...`)
2. **Criar webhook** apontando para `https://<seu-domínio>/api/billing/webhook` com os eventos:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`
3. **Anotar** o Signing secret (`whsec_...`) e a Secret key (`sk_live_...`).

---

## 3. Resend

1. **Adicionar domínio** em Resend → Domains → Add Domain → `<seu-domínio>`.
2. **Configurar DNS** no seu provedor com os registros TXT/MX exibidos (DKIM + SPF).
3. **Verificar** — aguarde propagação (até 48h, geralmente < 15 min no Cloudflare) e clique em Verify.
4. **Anotar** a API key (`re_...`).

> ⚠️ Sem verificação de domínio os emails vão para spam. Veja seção Resend em [`operations.md`](./operations.md#resend--verificação-de-domínio-dkimspf) para detalhes.

---

## 4. Gerar secrets internos

```bash
openssl rand -hex 32  # CRON_SECRET
openssl rand -hex 32  # INTERNAL_REVALIDATE_SECRET
```

Execute duas vezes — valores **distintos**. Salve num gerenciador de senhas.

---

## 5. Vercel

1. **Criar projeto** em [vercel.com](https://vercel.com) → New Project → conectar ao repo GitHub.
2. **Domínio:** Settings → Domains → adicionar `<seu-domínio>` e configurar DNS.
3. **Environment Variables** (Settings → Environment Variables) — para Production e Preview:

| Variável | Escopo | Valor |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | todos | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | todos | anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | server | service role key |
| `OPENAI_API_KEY` | server | chave OpenAI |
| `STRIPE_SECRET_KEY` | server | `sk_live_...` |
| `STRIPE_WEBHOOK_SECRET` | server | `whsec_...` |
| `BILLING_STRIPE_PRICE_STARTER` | server | Price ID Starter |
| `BILLING_STRIPE_PRICE_PRO` | server | Price ID Pro |
| `RESEND_API_KEY` | server | `re_...` |
| `SENTRY_DSN` | server | DSN server-side |
| `NEXT_PUBLIC_SENTRY_DSN` | client | DSN client-side |
| `SENTRY_AUTH_TOKEN` | build | token de upload de sourcemaps |
| `SENTRY_ORG` | build | slug da org |
| `SENTRY_PROJECT` | build | nome do projeto |
| `APP_BASE_URL` | server | `https://<seu-domínio>` (sem barra final) |
| `NEXT_PUBLIC_APP_BASE_URL` | todos | igual ao anterior |
| `CRON_SECRET` | server | gerado no passo 4 |
| `INTERNAL_REVALIDATE_SECRET` | server | gerado no passo 4 |
| `ADMIN_EMAILS` | server | lista separada por vírgula |

4. **Cron jobs:** Vercel detecta automaticamente o `vercel.json` (`/api/internal/ai-worker` a cada minuto). Confirme em Settings → Crons após o primeiro deploy.

---

## 6. GitHub Secrets (CI/CD)

Em Settings → Secrets and variables → Actions, adicione:

| Secret | Onde obter |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | supabase.com → Account → Access Tokens |
| `SUPABASE_PROJECT_REF` | Project Settings → General |
| `SENTRY_AUTH_TOKEN` | Sentry → Settings → Auth Tokens |
| `SENTRY_ORG` · `SENTRY_PROJECT` | Sentry |

O workflow `.github/workflows/deploy.yml` aplica migrations e cria a release no Sentry a cada push em `main`. O Vercel detecta o push e faz o build/deploy em paralelo.

---

## 7. Smoke test pós-deploy

Após o primeiro deploy concluir, valide endpoints críticos:

```bash
node scripts/smoke-test.mjs https://<seu-domínio>
```

Depois faça o fluxo manual completo (em ~10 minutos):

1. **Signup** com email novo → confirma email chega
2. **Onboarding** → cria restaurante, adiciona 1 prato, gera QR
3. **Cardápio público** → abre URL pública, escaneia QR no celular
4. **Geração de post** → cria post de Instagram via IA (verifica worker)
5. **Checkout Stripe** → upgrade para Starter (use cartão de teste do Stripe se estiver em modo test, ou cartão real em refund pra modo live)
6. **Webhook** → confirma plano atualizado no banco

---

## 8. Validações de segurança

Antes de liberar para usuários reais:

```bash
pnpm audit:bundle    # garante que SDKs server-only não vazaram pro client
```

E confirme manualmente:

- [ ] `service_role` key **não** aparece em nenhum arquivo `NEXT_PUBLIC_*`
- [ ] Buckets `dishes-originals` e `posts` estão **privados** (Supabase → Storage)
- [ ] Bucket `menu-public` está **público** (necessário para servir QR codes)
- [ ] Webhook Stripe responde 200 nos eventos de teste do dashboard
- [ ] Sentry recebe um erro de teste (force um throw temporário e verifique)

---

## Deploys subsequentes

Tudo automatizado: `git push origin main` dispara

1. `.github/workflows/deploy.yml` — aplica migrations + cria release no Sentry
2. Vercel — build e deploy do app

Sem ação manual necessária.

> Para revert/rollback, runbook de incidentes e rotação de secrets, veja [`operations.md`](./operations.md).
