---
dag:
    S01: []
    S02:
        - S01
    S03:
        - S01
    S04:
        - S02
        - S03
    S05:
        - S04
    S06:
        - S04
    S07:
        - S05
        - S06
    S08:
        - S05
    S09:
        - S05
    S10:
        - S07
    S11:
        - S07
        - S09
    S12:
        - S07
        - S11
    S13:
        - S11
    S14:
        - S07
    S15:
        - S04
        - S05
    S16:
        - S15
        - S11
    S17:
        - S15
        - S16
    S18:
        - S15
        - S16
    S19:
        - S15
        - S16
    S20:
        - S17
        - S18
    S21:
        - S04
    S22:
        - S20
        - S21
    S23:
        - S20
        - S22
    S24:
        - S22
    S25:
        - S12
        - S13
    S26:
        - S07
        - S11
        - S20
    S27:
        - S07
        - S20
    S28:
        - S04
    S29:
        - S07
        - S15
        - S20
        - S22
        - S24
        - S25
    S30:
        - S29
---

## S01 — Bootstrap do projeto Next.js 14 + Tailwind + TS 🔄 RUNNING

```yaml
type: general
```

### O que fazer
- Inicializar projeto Next.js 14 App Router + TypeScript + Tailwind, gerenciador pnpm.
- Configurar ESLint, Prettier, `tsconfig` estrito (`strict: true`, `noUncheckedIndexedAccess`).
- Estrutura base de pastas: `app/`, `app/api/`, `lib/`, `components/`, `supabase/migrations/`, `public/fonts/`, `tests/`, `e2e/`, `docs/`, `scripts/`.
- Commitar fontes Inter (Bold/SemiBold) WOFF2/TTF em `public/fonts/`.
- `vercel.json` com `crons: [{ path: '/api/internal/ai-worker', schedule: '* * * * *' }]`.
- `.env.example` com TODAS as variáveis obrigatórias: `OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `SENTRY_DSN`, `APP_BASE_URL`, `CRON_SECRET`, `INTERNAL_REVALIDATE_SECRET`, `ADMIN_EMAILS`.

---

## S02 — Schema Postgres + RLS + buckets Storage ⬜ PENDING

```yaml
type: database
depends_on: [S01]
```

### O que fazer
- Migrations SQL versionadas em `supabase/migrations/`:
  - `restaurants(id, owner_user_id UNIQUE, name, slug citext UNIQUE, logo_url, seasonal_mode_active default false, qr_locked default false, qr_png_url, plan default 'free', stripe_customer_id, stripe_subscription_id, current_period_end, created_at, updated_at)`.
  - `categories(id, restaurant_id fk, name, position, created_at)` com `unique(restaurant_id, position)`.
  - `dishes(id, restaurant_id fk, category_id fk nullable ON DELETE SET NULL, name, ingredients text, description, price_cents, photo_url, photo_enhanced_url, is_seasonal_eligible default false, seasonal_price_cents, seasonal_name_override, seasonal_description_override, position, archived default false, created_at, updated_at)`.
  - `ai_jobs(id, restaurant_id fk, dish_id fk nullable, kind check in ('description','caption','post_image'), status check in ('queued','processing','done','failed'), priority smallint default 0, attempts int default 0, error, result_url, result_text, captions jsonb, parent_job_id uuid nullable, started_at, processing_timeout_at, finished_at, created_at)`.
  - Índice parcial `CREATE INDEX ON ai_jobs(started_at) WHERE status IN ('processing','done')`; índice em `(kind, status, priority DESC, created_at ASC)`.
  - `ai_usage(id, restaurant_id fk, kind text, tokens int, cost_cents int, created_at)`.
  - `menu_views(id bigserial, restaurant_id fk, day date, hits int default 0, unique(restaurant_id, day))`.
  - `pending_uploads(dish_id uuid pk, restaurant_id fk, kind text in ('dish_photo','logo'), upload_path text, expires_at timestamptz)`.
  - `plans(code text pk, stripe_price_id, monthly_brl_cents int, dish_limit int, ai_limit_monthly int, seasonal_enabled bool, queue_priority smallint)` + seed Free/Starter/Pro.
  - `stripe_events(id text pk, processed_at timestamptz default now())`.
- View `public_menu` expondo subset seguro de `restaurants` (id, name, slug, logo_url, seasonal_mode_active) para anon.
- RLS habilitada em todas as tabelas de domínio:
  - `restaurants`: `owner_user_id = auth.uid()` para CRUD do dono; policy anon SELECT via view.
  - Tabelas filhas (dishes, categories, ai_jobs, ai_usage, menu_views, pending_uploads): join em `restaurants` por `owner_user_id = auth.uid()`.
  - `dishes` policy anon SELECT filtrando `archived = false` (para SSR).
- Buckets Storage:
  - `menu-public` PÚBLICO (paths `enhanced/`, `logos/`, `qrcodes/`).
  - `dishes-originals` PRIVADO.
  - `posts` PRIVADO.
  - Path-based policies: leitura privada por `owner_user_id` do restaurante dono do recurso.

---

## S03 — Integração Supabase (clients SSR + types + middleware) ⬜ PENDING

```yaml
type: backend
depends_on: [S01]
```

### O que fazer
- Instalar `@supabase/ssr` e `@supabase/supabase-js`.
- Factories em `lib/supabase/`: `server.ts` (createServerClient com cookies HTTP-only), `browser.ts`, `middleware.ts`, `service.ts` (service_role, server-only).
- Geração de tipos: script `pnpm db:types` → `src/types/database.ts` via `supabase gen types typescript`.
- `middleware.ts` raiz: refresh do token; redireciona não-autenticados de `/dashboard/*` para `/login`; redireciona autenticados sem restaurante de `/dashboard/*` para `/onboarding`.
- `POST /api/auth/signout` chamando `supabase.auth.signOut()`.

---

## S04 — Auth (login/signup/magic link) + Resend SMTP ⬜ PENDING

```yaml
type: frontend
depends_on: [S02, S03]
```

### O que fazer
- Páginas `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx`, `app/(auth)/recovery/page.tsx`, `app/(auth)/callback/route.ts`.
- Suporte a email/senha e magic link.
- Configurar Supabase Auth para usar Resend como SMTP customizado (host `smtp.resend.com:465`, user `resend`, senha `RESEND_API_KEY`).
- Templates auth (confirm signup, magic link, password recovery) com branding Cardapio.AI documentados em `supabase/auth-templates/*.html`.

---

## S05 — Onboarding: restaurante + slug check + logo opcional ⬜ PENDING

```yaml
type: backend
depends_on: [S04]
```

### O que fazer
- `app/onboarding/page.tsx` em passos: nome → slug → (logo opcional) → primeiro prato → finalize.
- `GET /api/slug/check?slug=...`: regex `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$`, retorna `{available: boolean}`; debounce 300ms no front.
- `POST /api/restaurants`: cria row vinculada ao `auth.uid()`, valida slug regex + unicidade (citext), retorna 409 se duplicado. UNIQUE owner_user_id garante 1:1.
- `POST /api/restaurants/logo/upload-url`: gera signed upload URL para `menu-public/logos/[restaurant_id].png` (PNG/JPG/SVG ≤2MB).
- `POST /api/restaurants/logo`: baixa upload via service_role, processa com sharp (PNG quadrado 512x512 preservando alpha), grava `logo_url`, deleta `pending_uploads`.
- `PATCH /api/restaurants`: bloqueia alteração de slug se `qr_locked=true` (409); permite atualizar nome/logo.
- Normalização client+server: lowercase, remover acentos (NFD + strip combining), trocar espaços por `-`.

---

## S06 — Plans/quota helpers + enforcement ⬜ PENDING

```yaml
type: backend
depends_on: [S04]
```

### O que fazer
- `lib/billing/plans.ts`: leitura da tabela `plans`, helpers `getPlan(restaurant)`, `getLimits(planCode)`.
- `lib/billing/quota.ts`:
  - `assertDishLimit(restaurantId)`: count `archived=false` vs `dish_limit`; retorna 402 se estourado.
  - `assertAiQuotaAtEnqueue(restaurantId, plan)`: dupla checagem `count(ai_usage WHERE Free=lifetime OR mensal UTC) + count(ai_jobs WHERE status IN ('queued','processing') AND created_at >= janela do plano)`; 402 se `(usados + em-voo) ≥ limite`.
  - `assertAiQuotaAtWorker(restaurantId, plan)`: recheck atômico antes da chamada OpenAI; marca job `failed` com `error='quota_exceeded'` sem incrementar attempts nem gravar `ai_usage`.
  - `assertSeasonalEnabled(plan)`.
- Janela Free = lifetime (`true`), Starter/Pro = `created_at >= date_trunc('month', now() at time zone 'UTC')`.
- `lib/log.ts`: logger JSON estruturado (request_id, route, user_id, restaurant_id).

---

## S07 — Categorias + CRUD de pratos (upload direto + sharp) ⬜ PENDING

```yaml
type: backend
depends_on: [S05, S06]
```

### O que fazer
- `POST /api/categories`, `PATCH /api/categories/[id]`, `DELETE /api/categories/[id]`: CRUD por restaurante, reordenação por `position` (`unique(restaurant_id, position)` atômico).
- `POST /api/dishes/upload-url`: valida auth + `assertDishLimit` + `assertAiQuotaAtEnqueue` (para a descrição que será enfileirada); cria row em `pending_uploads(dish_id, kind='dish_photo', expires_at=now()+10min)`; retorna `{ dish_id, signed_url, token }` apontando para `dishes-originals/originals/[dish_id].jpg`.
- `POST /api/dishes`: recebe `{ dish_id, name, ingredients, price_cents, category_id, position }`; baixa original via service_role; valida (jpeg/png ≤10MB, lado maior ≤6000px via `sharp.metadata()`, 422 se exceder); pipeline sharp (auto-rotate EXIF, normalize, +brilho/contraste leve, sharpen, resize máx 2048 lado maior, JPEG q85) → `menu-public/enhanced/[dish_id].jpg`; cria row em `dishes` com `description=null` e `photo_enhanced_url`; enfileira `ai_job` kind='description'; deleta row de `pending_uploads`. Alvo <5s.
- `PATCH /api/dishes/[id]`: edita nome/ingredientes/preço/categoria/posição/overrides sazonais/`archived`. Regenerar descrição = enfileirar novo `ai_job` (consome 1 slot via enqueue checks).
- Após cada mutação visível, chama `revalidateTag(\`restaurant:${slug}\`)`.
- Validação sazonal: se `is_seasonal_eligible=true`, `seasonal_price_cents` é obrigatório.

---

## S08 — Finalize onboarding: gera QR + qr_locked ⬜ PENDING

```yaml
type: backend
depends_on: [S05]
```

### O que fazer
- Tela `app/onboarding/finalize/page.tsx`: revisa cardápio (com 'gerando descrição…' se aplicável) + botão 'Confirmar slug e gerar QR'.
- `POST /api/restaurants/finalize-onboarding`:
  - Valida ≥1 prato não-arquivado.
  - Lib `qrcode` gera PNG 1024x1024 apontando para `${APP_BASE_URL}/r/[slug]`.
  - Upload em `menu-public/qrcodes/[restaurant_id].png`.
  - UPDATE atômico: `qr_png_url = ..., qr_locked = true`.
  - Idempotente: se já `qr_locked`, retorna 200 com URL existente.
- Dashboard expõe URL pública estável do QR para download/impressão.

---

## S09 — Toggle modo sazonal ⬜ PENDING

```yaml
type: backend
depends_on: [S05]
```

### O que fazer
- `PATCH /api/restaurants` aceita `{ seasonal_mode_active: boolean }`; gate via `assertSeasonalEnabled(plan)` — Free recebe 402.
- 1 UPDATE no Postgres; chama `revalidateTag(\`restaurant:${slug}\`)` após commit.
- Componente toggle no dashboard com feedback instantâneo.

---

## S10 — Dashboard dono: pratos, categorias, sazonal, logo, QR ⬜ PENDING

```yaml
type: frontend
depends_on: [S07]
```

### O que fazer
- `app/dashboard/page.tsx`: lista de pratos com foto melhorada, status descrição, ações (editar, arquivar, regenerar descrição, gerar post).
- `app/dashboard/dishes/[id]/page.tsx`: form com nome/ingredientes/preço/categoria/overrides sazonais.
- `app/dashboard/categories/page.tsx`: CRUD + drag-and-drop opcional para `position`.
- `app/dashboard/settings/page.tsx`: nome do restaurante, troca de logo, toggle sazonal, QR para download.
- `app/dashboard/archived/page.tsx`: pratos arquivados + ação 'Desarquivar'.
- Banner persistente quando count > limite do plano (após downgrade).
- Polling 3s em `GET /api/dishes/[id]` para descrição assíncrona.
- Mobile-first: input file com `capture="environment"` para foto.

---

## S11 — Worker Vercel Cron: loop 4×15s + sweep + 2 passagens ⬜ PENDING

```yaml
type: worker
depends_on: [S07, S09]
```

### O que fazer
- `app/api/internal/ai-worker/route.ts` com `export const runtime='nodejs'`, `export const maxDuration = 300`.
- Autenticação: header `Authorization: Bearer ${CRON_SECRET}` ou `x-vercel-cron` presente (Vercel injeta); 401 caso contrário.
- Loop interno: 4 iterações com sleep 15s entre cada. Em cada iteração:
  1. **Sweep travados**: `UPDATE ai_jobs SET status='queued', attempts=attempts+1, error='timeout' WHERE status='processing' AND processing_timeout_at < now()`; se `attempts >= 3`, marca `failed`.
  2. **Cleanup pending_uploads**: `DELETE FROM pending_uploads WHERE expires_at < now() RETURNING upload_path`; remove objetos órfãos do Storage via service_role.
  3. **Passagem 1 — post_image**: dentro de transação, `SELECT count(*) FROM ai_jobs WHERE kind='post_image' AND started_at >= now() - interval '60 seconds' AND status IN ('processing','done')`; se `<5`, `SELECT ... FOR UPDATE SKIP LOCKED WHERE kind='post_image' AND status='queued' ORDER BY priority DESC, created_at ASC LIMIT 1`; UPDATE para `processing` + `started_at=now()` + `processing_timeout_at = now() + interval '120 seconds'`. Processa fora da transação.
  4. **Passagem 2 — leves**: `SELECT ... FOR UPDATE SKIP LOCKED WHERE kind IN ('description','caption') AND status='queued' ORDER BY priority DESC, created_at ASC LIMIT 3`; processa sequencialmente.
- Por job: chama `assertAiQuotaAtWorker`; chama OpenAI (GPT-4.1 Mini para texto, gpt-image-2 para post); em sucesso persiste resultado + INSERT em `ai_usage`; em falha incrementa `attempts` e volta a `queued` até 3, depois `failed`; chama `revalidateTag` se afeta cardápio (descrição preenchida, post_image done).
- Sentry captura erros por iteração sem matar o loop.

---

## S12 — Pipeline gpt-image-2 + composite SVG/sharp ⬜ PENDING

```yaml
type: worker
depends_on: [S07, S11]
```

### O que fazer
- `lib/ai/openai.ts`: client server-only (import 'server-only').
- `lib/ai/post-image-prompt.ts`: template fixo — `'Professional food photography of {nome}, {ingredientes opcionais}, soft natural lighting, shallow depth of field, top-down or 45° angle, on a neutral textured surface (light wood or matte ceramic), warm color palette, no text, no logos, no people, 1:1 square composition with the dish centered, generous negative space at the bottom third for text overlay'`.
- `lib/ai/composite.ts`:
  - Gera SVG dinâmico com `<style>@font-face{...}</style>` referenciando Inter Bold/SemiBold em `public/fonts/`.
  - Faixa horizontal preta 60% opacity, 22% da altura na parte inferior.
  - Nome em Inter Bold 64px branco + preço (via `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`) em Inter SemiBold 48px branco, drop-shadow leve.
  - Logo (ou texto fallback do nome do restaurante) em círculo branco 15% da largura no canto superior direito, padding 4%.
  - `sharp(baseImage).resize(1080, 1080).composite([...]).toFormat('png')`.
- gpt-image-2 modo `medium`, 1024x1024 → upscale 1080x1080.
- Output em `posts/[dish_id]/[job_id].png` (bucket privado).
- `GET /api/ai-jobs/[id]`: retorna `{ status, result_url (signed 7d), captions, sibling: { status, ... } }` via join em `parent_job_id`.

---

## S13 — Enfileiramento de jobs (descrição/post duplo) ⬜ PENDING

```yaml
type: backend
depends_on: [S11]
```

### O que fazer
- `POST /api/ai-jobs`: body `{ kind: 'description' | 'post_for_dish' | 'caption_only' | 'post_image_only', dish_id }`.
  - `'post_for_dish'` enfileira DOIS jobs irmãos vinculados por `parent_job_id`: um `kind='post_image'` (sujeito ao rate 5/min) e um `kind='caption'`. Cada um consome 1 slot de quota no enqueue (dupla checagem).
  - `'description'` (regeneração) e `'caption_only'`/`'post_image_only'` enfileiram 1 job (1 slot).
  - `priority` populado a partir de `restaurants.plan` (Pro=10, demais=0).
  - Retorna `{ job_id }` em <500ms SEM chamar OpenAI inline.
- UI no dashboard: botão 'Gerar post' + polling em `GET /api/ai-jobs/[id]` a cada 3s, copy-to-clipboard das 2 legendas, download do PNG via URL assinada.
- Estados renderizados: `na fila / gerando / pronto / falhou`.

---

## S14 — Revalidate interno (worker → Next) ⬜ PENDING

```yaml
type: backend
depends_on: [S07]
```

### O que fazer
- `POST /api/internal/revalidate`: valida header `x-internal-secret` contra `INTERNAL_REVALIDATE_SECRET` (pode ser unificado com `CRON_SECRET`); body `{ tag: string }`; chama `revalidateTag(tag)`; retorna 204.
- `lib/cache/revalidate.ts`: helper `revalidateRestaurant(slug)` que dentro do runtime Next chama `revalidateTag` direto, e fora (worker chamando externamente, se necessário) usa fetch fire-and-forget com o secret. Como worker agora roda em Node runtime do Next, pode chamar `revalidateTag` diretamente — manter a rota interna para agentes externos (scripts admin).

---

## S15 — Cardápio público SSR `/r/[slug]` + JSON-LD + hit counter ⬜ PENDING

```yaml
type: frontend
depends_on: [S04, S05]
```

### O que fazer
- `app/r/[slug]/page.tsx`: usa `unstable_cache(async (slug) => fetchMenu(slug), ['public-menu', slug], { tags: [\`restaurant:${slug}\`], revalidate: 30 })`.
- Consulta via anon key na view `public_menu` + dishes (filtro `archived=false`; se `seasonal_mode_active`, filtro `is_seasonal_eligible=true` aplicando overrides — fallback para campos padrão se override null para nome/descrição).
- Agrupa pratos por categoria ordenada por `categories.position`; pratos sem categoria em seção 'Outros' no final.
- Renderiza nome, logo, lista (foto melhorada, descrição, preço BRL via `Intl.NumberFormat`).
- Meta tags Open Graph + JSON-LD `Restaurant` + `Menu` com `hasMenuSection` por categoria.
- Script fire-and-forget no fim do HTML: `<script>fetch('/api/r/[slug]/hit', { method: 'POST', keepalive: true })</script>`.
- `POST /api/r/[slug]/hit`: `INSERT INTO menu_views (restaurant_id, day, hits) VALUES (?, current_date, 1) ON CONFLICT (restaurant_id, day) DO UPDATE SET hits = menu_views.hits + 1`. Sem cookies, sem PII.

---

## S16 — Stripe checkout + customer portal ⬜ PENDING

```yaml
type: backend
depends_on: [S15, S11]
```

### O que fazer
- `lib/billing/stripe.ts`: client Stripe Node SDK + helpers `createCheckoutSession`, `createPortalSession`. Sem interface de abstração — implementação direta. Pagar.me/segundo provedor fica fora do MVP (ver Out of Scope da spec).
- Price IDs em `BILLING_STRIPE_PRICE_STARTER` e `BILLING_STRIPE_PRICE_PRO` (env vars); fallback documentado em `.env.example`.
- `POST /api/billing/checkout`: lê `priceId` do body (validado por zod contra a allowlist das env vars); cria `stripe_customer_id` lazy na primeira ida ao checkout (grava em `restaurants`); cria checkout session em BRL (`currency: 'brl'`, `mode: 'subscription'`); retorna `{ url }`.
- `POST /api/billing/portal`: cria portal session do Stripe para o `stripe_customer_id` do restaurante autenticado; retorna `{ url }`.
- UI `app/dashboard/billing/page.tsx`: mostra plano atual (lê de `restaurants.plan`), botões 'Upgrade para Starter/Pro' e 'Gerenciar assinatura'. Mensagens em PT-BR.

---

## S17 — Stripe webhook (eventos + idempotência + downgrade não-destrutivo) ⬜ PENDING

```yaml
type: backend
depends_on: [S15, S16]
```

### O que fazer
- `POST /api/billing/webhook`:
  - Lê o header `stripe-signature` e verifica a assinatura via `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)`. Rota usa o body raw (importante: configurar Next.js para não parsear JSON nessa rota — Route Handler com `await req.text()`).
  - Idempotência: `INSERT INTO stripe_events (id) VALUES ($eventId) ON CONFLICT (id) DO NOTHING RETURNING id`; se nada retornou, skip.
  - Eventos:
    - `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` com `status IN ('active','trialing')` → setar `plan` correspondente; gravar `stripe_subscription_id`, `current_period_end`. Sem trial no MVP.
    - `customer.subscription.deleted` ou `status IN ('canceled','unpaid')` → `plan='free'`; aplicar downgrade não-destrutivo:
      - NÃO deletar/arquivar pratos.
      - Se novo plano não inclui sazonal e `seasonal_mode_active=true`, forçar `seasonal_mode_active=false` no mesmo UPDATE.
      - Enviar email de aviso via Resend.
    - `invoice.payment_failed` → NÃO rebaixar (deixa dunning do Stripe).
    - `invoice.paid` → enviar recibo via Resend; garantir `plan` no tier correto (idempotente).
- Banner persistente 'Plano excedido: X/Y pratos' no dashboard.
- `POST /api/dishes` rejeita criação se `count(archived=false) >= dish_limit` com 402.

---

## S18 — Emails Resend (boas-vindas, recibo, downgrade) ⬜ PENDING

```yaml
type: backend
depends_on: [S15, S16]
```

### O que fazer
- `lib/email/resend.ts`: client + helper `sendEmail({to, template, vars})`.
- Templates server-side: `welcome` (após primeiro acesso pós-onboarding), `payment_receipt` (no `invoice.paid` — número da fatura, valor, plano, data), `downgrade_notice` (após `subscription.deleted` — explicação do que mudou).
- Verificar domínio no Resend (DKIM/SPF) — instruções em `docs/operations.md`.

---

## S19 — Sentry client+server ⬜ PENDING

```yaml
type: backend
depends_on: [S15, S16]
```

### O que fazer
- Instalar `@sentry/nextjs`; configurar `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`.
- Instrumentar worker (`app/api/internal/ai-worker`) com `Sentry.captureException` por iteração sem matar o loop.
- Release tags via `SENTRY_AUTH_TOKEN` no deploy Vercel (sourcemaps upload).

---

## S20 — Admin `/admin` (allowlist) ⬜ PENDING

```yaml
type: frontend
depends_on: [S17, S18]
```

### O que fazer
- `app/admin/page.tsx` + sub-rotas protegidas por allowlist de emails em env `ADMIN_EMAILS` (split por vírgula).
- `lib/admin/allowlist.ts`: helper `assertAdmin(user)`; rotas/páginas não-admin retornam 403.
- Telas:
  - Lista de `ai_jobs` (filtros por status/kind, ações: re-enqueue, marcar failed).
  - `ai_usage` agregado por restaurante (mês atual + total lifetime para Free).
  - `menu_views` (top restaurantes por hits).

---

## S21 — Docs operacionais (Vercel Cron, secrets, sem pg_cron) ⬜ PENDING

```yaml
type: general
depends_on: [S04]
```

### O que fazer
- Documentar em `README.md` e `docs/operations.md` que worker roda em Vercel Cron (decisão substitui pg_cron/pg_net).
- Confirmar que nenhuma migration cria `cron.schedule` ou usa `pg_net`.
- Documentar geração de `CRON_SECRET` e `INTERNAL_REVALIDATE_SECRET`, e como configurar como env vars no Vercel.

---

## S22 — Testes Vitest: handlers, worker, RLS, quota ⬜ PENDING

```yaml
type: review
depends_on: [S20, S21]
```

### O que fazer
- Setup Vitest + MSW (mocks de OpenAI/Resend) + Supabase local (`supabase start`) + Stripe CLI para webhook events.
- Unit/integration:
  - Handlers `app/api/**` (slug check, dishes upload+create, ai-jobs enqueue, restaurants finalize, billing webhook idempotente).
  - Worker: sweep timeout, recheck quota no worker, rate window 5/60s (carga simulada com 20 jobs), 2 passagens, retry até 3.
  - RLS: dois JWTs distintos confirmando isolamento de leitura E escrita.
  - Quota: Free lifetime, Starter/Pro reset mensal UTC, falhas não contam, downgrade não-retroativo.
  - Idempotência do webhook (replay do mesmo `stripe_event_id`).
- Fixtures determinísticas para datas (freeze `now()`).

---

## S23 — E2E Playwright (fluxos críticos) ⬜ PENDING

```yaml
type: review
depends_on: [S20, S22]
```

### O que fazer
- Cenários:
  1. Signup → onboarding (nome → slug → primeiro prato → finalize) → QR gerado → SSR `/r/[slug]` contém pratos + JSON-LD.
  2. Toggle sazonal: ativa no dashboard → SSR reflete em <1s (revalidate via tag).
  3. Geração de post: enqueue → polling mostra estados → URLs/legendas prontas → copy + download.
  4. Free na 4ª geração de IA recebe 402.
  5. Downgrade Pro→Free com 80 pratos: cardápio preserva todos, `POST /api/dishes` bloqueado com 402, banner aparece.
  6. RLS: dois usuários, cada um só vê o próprio dashboard.

---

## S24 — GitHub Actions CI ⬜ PENDING

```yaml
type: general
depends_on: [S22]
```

### O que fazer
- `.github/workflows/ci.yml` (PR): lint, typecheck, `supabase start`, `supabase db push`, vitest, playwright, build, audit-client-bundle.
- `.github/workflows/deploy.yml` (main): aplica migrations em prod via `supabase db push` + cria Sentry release.

---

## S25 — Hardening de segurança (chaves OpenAI server-only) ⬜ PENDING

```yaml
type: review
depends_on: [S12, S13]
```

### O que fazer
- `scripts/audit-client-bundle.ts`: falha se `OPENAI_API_KEY` ou import de `openai` aparece em código que possa ir ao bundle client (i.e., qualquer coisa em `app/**` que não esteja sob `app/api/` e que não tenha `'use server'`).
- Marcar `lib/ai/**`, `lib/supabase/service.ts`, `lib/billing/stripe.ts` com `import 'server-only'`.
- Auditar policies de buckets: `dishes-originals` e `posts` privados; URLs assinadas só geradas via service_role no servidor.
- CI step que roda o audit em todo PR.

---

## S26 — Revalidate em todas as mutações que afetam SSR ⬜ PENDING

```yaml
type: review
depends_on: [S07, S11, S20]
```

### O que fazer
- Auditar e adicionar `revalidateTag(\`restaurant:${slug}\`)` em:
  - `POST/PATCH /api/dishes`, `PATCH /api/dishes/[id]` (incluindo archive).
  - `PATCH /api/restaurants` (incluindo `seasonal_mode_active`).
  - `POST /api/restaurants/logo`.
  - `POST/PATCH/DELETE /api/categories/*`.
  - Worker ao preencher `description` e ao completar `post_image` (apenas o que afeta cardápio público — post_image afeta só dashboard, então skip).
- Fallback `revalidate=30` no SSR cobre falhas silenciosas.

---

## S27 — Dashboard: hit counter (30 dias) ⬜ PENDING

```yaml
type: frontend
depends_on: [S07, S20]
```

### O que fazer
- `app/dashboard/analytics/page.tsx`: gráfico simples (linha/barra) de `menu_views` últimos 30 dias.
- `GET /api/menu-views` autenticado (RLS garante isolamento), retorna agregação dos últimos 30 dias do restaurante do user.

---

## S28 — README + docs operacionais ⬜ PENDING

```yaml
type: general
depends_on: [S04]
```

### O que fazer
- `README.md` com setup local (Supabase CLI, env vars, migrations, dev server, testes, E2E).
- `docs/architecture.md` (alto nível: Next.js, Supabase, Vercel Cron, fluxo de jobs).
- `docs/operations.md` (cron, secrets, deploy, rotação de chaves).

---

## S29 — Validação final dos Validation Criteria do spec ⬜ PENDING

```yaml
type: review
depends_on: [S07, S15, S20, S22, S24, S25]
```

### O que fazer
- Executar manualmente cada item da seção "Validation Criteria" do spec, anexando evidência:
  - Audit grep `OPENAI_API_KEY` em código client = 0.
  - Slug check <500ms; regex aplicada client+server.
  - Unique constraint citext bloqueia duplicata via service_role.
  - QR gerado após finalize; slug imutável (409 em PATCH).
  - QR escaneado abre `/r/[slug]`; URL não muda após updates.
  - Foto enhanced distinta + descrição PT-BR preenchida.
  - Toggle sazonal = 1 UPDATE + SSR reflete ≤30s (e <1s via tag).
  - `POST /api/ai-jobs` retorna `{job_id}` em <500ms sem chamar OpenAI.
  - Worker rate 5/min nunca excedido + retry 3x.
  - `GET /api/ai-jobs/[id]` retorna captions (2 itens) quando done.
  - Polling renderiza `na fila / gerando / pronto / falhou`.
  - Jobs falhos = `failed` com `error` após 3 tentativas.
  - SSR HTML contém nome/pratos/preços + JSON-LD.
  - Free bloqueia 4ª geração com 402; upgrade via webhook atualiza `plan`.
  - RLS isolamento entre dois usuários.
  - Sentry recebe erro de teste em rota API e worker.
  - Resend entrega boas-vindas e recibo de pagamento.

---

## S30 — Deploy Vercel + Supabase produção ⬜ PENDING

```yaml
type: general
depends_on: [S29]
```

### O que fazer
- Provisionar projeto Supabase prod; aplicar migrations via `supabase db push`.
- Criar buckets prod (`menu-public` público, `dishes-originals` privado, `posts` privado).
- Configurar domínio `cardapio.ai` no Vercel.
- Configurar env vars no Vercel: `OPENAI_API_KEY`, `SUPABASE_*`, `STRIPE_*` (Stripe Brasil, BRL), `RESEND_API_KEY`, `SENTRY_DSN`, `APP_BASE_URL=https://cardapio.ai`, `CRON_SECRET`, `INTERNAL_REVALIDATE_SECRET`, `ADMIN_EMAILS`.
- Configurar webhook Stripe apontando para `https://cardapio.ai/api/billing/webhook/stripe`.
- Configurar SMTP Resend no Supabase Auth.
- Verificar cron job ativo a cada 1 min no painel Vercel.
- Smoke test end-to-end em produção (signup → onboarding → QR → SSR → post → checkout sandbox).
