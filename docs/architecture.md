# Arquitetura — Cardápio.AI

## Visão geral

```
┌──────────────────────────────────────────────────────────────────┐
│  Browser (dono)          Browser (cliente final)                 │
│  /dashboard/*            /r/[slug]                               │
└────────────┬─────────────────────────┬────────────────────────── ┘
             │ HTTPS                   │ HTTPS
┌────────────▼─────────────────────────▼────────────────────────── ┐
│                     Vercel (Next.js 16)                          │
│                                                                  │
│  App Router                                                      │
│  ├── (auth)/          login, signup, magic link, callback        │
│  ├── onboarding/      wizard de criação do restaurante           │
│  ├── (dashboard)/     telas do dono (pratos, categorias, etc.)   │
│  ├── r/[slug]/        cardápio público SSR + JSON-LD             │
│  ├── admin/           painel interno (allowlist por e-mail)      │
│  └── api/             route handlers (REST)                      │
│       ├── dishes/                                                │
│       ├── categories/                                            │
│       ├── restaurants/                                           │
│       ├── ai-jobs/                                               │
│       ├── billing/    checkout, portal, webhook Stripe           │
│       ├── menu-views/                                            │
│       └── internal/   ai-worker (cron), revalidate               │
│                                                                  │
│  Vercel Cron → POST /api/internal/ai-worker  (a cada minuto)     │
└──────┬──────────────────────────────┬─────────────────────────── ┘
       │                              │
┌──────▼──────┐               ┌───────▼──────────────────────────── ┐
│  Supabase   │               │  APIs externas                      │
│             │               │  ├── OpenAI (GPT-4.1 Mini + gpt-   │
│  Auth       │               │  │   image-2) — descrições e posts  │
│  Postgres   │               │  ├── Stripe — checkout e webhooks   │
│  Storage    │               │  ├── Resend — emails transacionais  │
│             │               │  └── Sentry — erros e sourcemaps   │
└─────────────┘               └────────────────────────────────────  ┘
```

---

## Camadas e responsabilidades

### Next.js App Router

Toda a lógica de aplicação vive no processo Node.js do Next.js. Não há edge functions separadas.

- **Server Components** — buscam dados diretamente do Supabase com o cliente SSR (ciente de cookies). Usados nas rotas do dashboard e no cardápio público.
- **Route Handlers** — APIs REST consumidas pelo browser e pelo worker. Autenticação via `createClient()` (RLS) ou `createServiceClient()` (service role, apenas server-only).
- **Server Actions** — mutações simples próximas das páginas (ex.: `createDish`, `togglePublicMenu`).
- **Middleware** — roda na Edge, redireciona rotas não autenticadas e bloqueia `/admin` para não-administradores.

### Supabase

| Recurso | Uso |
|---|---|
| Auth | JWT via `@supabase/ssr`. Sessão mantida em cookies HTTP-only. Magic link + senha. |
| Postgres | Schema único com RLS habilitado em todas as tabelas de dados. |
| Storage | 3 buckets: `menu-public` (público), `dishes-originals` (privado), `posts` (privado). |
| RLS | Isolamento de tenant via `owner_user_id = auth.uid()` em `restaurants` e joins em cascade nas tabelas filhas. |

### Tenancy

O MVP usa um modelo single-tenant simplificado: **1 usuário = 1 restaurante**. O `restaurant.id` (UUID) é a chave de isolamento em todas as tabelas filhas. RLS garante que um usuário autenticado nunca acesse dados de outro restaurante.

---

## Fluxo de cadastro de prato

```
Browser
  1. POST /api/dishes/upload-url   → cria pending_upload, retorna signed URL
  2. PUT <signed-url>              → upload direto para dishes-originals (bypassa Next.js)
  3. POST /api/dishes              → server baixa original via service role,
                                     processa com sharp (rotate→resize→normalize→sharpen),
                                     salva em menu-public/enhanced/[id].jpg,
                                     insere dish, enfileira ai_job kind='description'
```

O cliente não espera a descrição — ela chega de forma assíncrona via polling (`GET /api/dishes/[id]` a cada 3s).

---

## Fluxo de jobs de IA

```
Enfileiramento (POST /api/ai-jobs)
  └── assertAiQuotaAtEnqueue()    verifica limite do plano
  └── INSERT ai_jobs              status = 'queued'

Cron (a cada minuto)
  └── POST /api/internal/ai-worker
       Loop 4× (sleep 15s entre iterações):
         1. worker_sweep_stale()      marca jobs presos como failed/queued
         2. cleanupPendingUploads()   remove uploads expirados
         3. worker_claim_post_image() processa 1 post_image (rate limit: 5/min)
         4. worker_claim_light_jobs() processa até 3 jobs de description/caption

Processamento (por job)
  └── assertAiQuotaAtWorker()     recheck atômico antes de chamar OpenAI
  └── OpenAI API call
  └── sharp (composite SVG + imagem base para post_image)
  └── Storage upload
  └── UPDATE ai_jobs status='done' + result
  └── INSERT ai_usage             contabilização
  └── revalidateRestaurant(slug)  invalida cache SSR do cardápio público
```

A fila usa `FOR UPDATE SKIP LOCKED` para que múltiplas invocações do cron não processem o mesmo job.

---

## Cardápio público SSR

A rota `/r/[slug]` usa `'use cache'` (Next.js 16) com tag `restaurant:{slug}` e `cacheLife({ revalidate: 30, expire: 3600 })`. Isso significa:

- Resposta servida do cache por até 30 segundos.
- Toda mutação relevante (novo prato, modo sazonal, logo) chama `revalidateTag('restaurant:{slug}', 'max')`, invalidando o cache imediatamente.
- Fallback de 30s garante atualização mesmo que `revalidateTag` falhe silenciosamente.

O hit counter (`POST /api/menu-views/[slug]`) é disparado via `<script keepalive>` no HTML, sem bloquear o carregamento da página. Usa `INSERT ... ON CONFLICT DO UPDATE` (upsert diário por restaurante).

---

## Billing

```
Checkout
  Browser → POST /api/billing/checkout
  Server  → Stripe.checkout.session.create (modo subscription, BRL)
  Browser → redirect para Stripe Hosted Checkout

Webhook (eventos Stripe → estado do banco)
  POST /api/billing/webhook
  ├── checkout.session.completed    → upgrade de plano
  ├── customer.subscription.updated → upgrade ou downgrade
  ├── customer.subscription.deleted → downgrade para free
  └── invoice.paid                  → email de recibo

Downgrade
  Atualiza plan='free', limpa stripe_subscription_id.
  NÃO arquiva pratos nem apaga dados — downgrade não-destrutivo.
  Se seasonal_mode_active=true, força para false.
```

Idempotência: cada evento Stripe é registrado em `stripe_events(stripe_event_id UNIQUE)`. Conflito `23505` no insert = evento duplicado = no-op.

---

## Segurança

- **server-only**: todos os módulos com chaves secretas (`lib/server/`, `lib/billing/`, `lib/ai/`, `lib/email/`) têm `import 'server-only'` que causa erro de build se importados em contexto client.
- **Buckets privados**: `dishes-originals` e `posts` são privados. URLs são signed com TTL curto (10 min para upload, 7 dias para visualização).
- **RLS**: todas as tabelas de dados têm RLS ativo. A única exceção é `stripe_events`, acessível apenas via service role.
- **Admin allowlist**: `/admin` é protegido por middleware (Edge) + check server-side. Lista de e-mails via `ADMIN_EMAILS`.
- **Audit CI**: `scripts/audit-client-bundle.mjs` roda em todo PR e falha se encontrar `OPENAI_API_KEY` ou `import openai` no bundle client.

---

## Estrutura de pastas relevante

```
app/
  (auth)/           rotas públicas de autenticação
  (dashboard)/      rotas autenticadas do dono
    _components/    componentes só do dashboard
    actions.ts      server actions próximas das páginas
  r/[slug]/         cardápio público SSR
  admin/            painel interno
  api/              route handlers
lib/
  ai/               openai.ts, composite.ts, post-image-prompt.ts (server-only)
  billing/          plans.ts, quota.ts, stripe.ts (server-only)
  cache/            revalidate.ts — helper revalidateRestaurant()
  email/            resend.ts (server-only)
  supabase/         browser.ts, server.ts, service.ts, middleware.ts
  log.ts            structured JSON logger (server-only)
supabase/
  migrations/       *.sql versionados
  functions/        (não usadas no MVP)
scripts/
  audit-client-bundle.mjs   verificação de segurança no CI
tests/              Vitest (unit + integration)
e2e/                Playwright (fluxos críticos)
```
