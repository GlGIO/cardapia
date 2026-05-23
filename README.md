# Cardápio.AI

SaaS de cardápio digital para restaurantes brasileiros. O dono cadastra pratos pelo celular, o sistema gera um QR permanente. O cliente final escaneia e vê o cardápio no navegador, sem instalar nada.

## Stack

- **Next.js 16** (App Router) + TypeScript + Tailwind
- **Supabase** — auth, banco Postgres, storage
- **OpenAI** — geração de descrições, legendas e artes de Instagram
- **Stripe** — planos e assinaturas
- **Resend** — emails transacionais
- **Sentry** — monitoramento de erros
- **Vercel** — deploy + cron jobs

Veja `docs/architecture.md` para a visão geral do sistema e `docs/operations.md` para o runbook operacional.

---

## Setup local

### Pré-requisitos

- Node.js 20+
- pnpm 9+
- [Supabase CLI](https://supabase.com/docs/guides/cli) (`brew install supabase/tap/supabase`)
- Docker (exigido pelo Supabase CLI para rodar localmente)

### 1. Instalar dependências

```bash
pnpm install
```

### 2. Configurar variáveis de ambiente

```bash
cp .env.example .env.local
```

Preencha os valores em `.env.local`. As variáveis marcadas como obrigatórias abaixo bloqueiam o build ou o boot se estiverem ausentes.

| Variável | Obrigatória | Onde obter |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase → Project Settings → API |
| `OPENAI_API_KEY` | ✅ | platform.openai.com |
| `STRIPE_SECRET_KEY` | ✅ | dashboard.stripe.com |
| `STRIPE_WEBHOOK_SECRET` | ✅ | Stripe → Webhooks → endpoint → signing secret |
| `BILLING_STRIPE_PRICE_STARTER` | ✅ | Stripe → Products |
| `BILLING_STRIPE_PRICE_PRO` | ✅ | Stripe → Products |
| `RESEND_API_KEY` | ✅ | resend.com |
| `CRON_SECRET` | ✅ | gere com `openssl rand -hex 32` |
| `INTERNAL_REVALIDATE_SECRET` | ✅ | gere com `openssl rand -hex 32` (valor diferente do anterior) |
| `NEXT_PUBLIC_APP_BASE_URL` | ✅ | `http://localhost:3000` para dev local |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | opcional | sentry.io |
| `ADMIN_EMAILS` | opcional | lista separada por vírgula |

### 3. Iniciar o Supabase local

```bash
supabase start
```

O comando inicia os containers Docker (Postgres, Auth, Storage, etc.) e imprime as URLs e chaves locais. Copie os valores para `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key-do-output>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key-do-output>
```

### 4. Aplicar as migrations

```bash
supabase db reset
```

Isso apaga o banco local, recria o schema e aplica todas as migrations em `supabase/migrations/` em ordem. Use sempre que houver migrations novas ou após um `git pull`.

Para aplicar incrementalmente sem resetar:

```bash
supabase db push
```

### 5. Gerar os tipos TypeScript

```bash
pnpm db:types
```

Isso atualiza `src/types/database.ts` com os tipos gerados a partir do schema local. Rode após qualquer alteração de schema.

### 6. Iniciar o servidor de desenvolvimento

```bash
pnpm dev
```

O app estará disponível em `http://localhost:3000`.

---

## Testes

### Unitários e de integração (Vitest)

```bash
pnpm test
```

Roda todos os testes em `tests/`. Os testes de RLS (`tests/rls/`) são pulados automaticamente se `SUPABASE_TEST_URL` não estiver definido.

Para rodar em modo watch:

```bash
pnpm test --watch
```

Para um arquivo específico:

```bash
pnpm test tests/unit/quota.test.ts
```

### E2E (Playwright)

Os testes E2E exigem o Supabase local rodando e o servidor Next.js disponível.

```bash
# Terminal 1
supabase start
pnpm dev

# Terminal 2
pnpm test:e2e
```

Para rodar um spec específico:

```bash
pnpm test:e2e e2e/01-onboarding.spec.ts
```

Para abrir o relatório HTML após a execução:

```bash
npx playwright show-report
```

Por padrão, o worker de IA não é ativado nos testes E2E (evita chamar OpenAI). Para habilitar o fluxo completo com geração real:

```bash
E2E_ENABLE_AI_WORKER=true pnpm test:e2e
```

### Verificação de tipos e lint

```bash
pnpm type-check
pnpm lint
```

---

## Arquitetura do worker

O processamento de IA (descrições de pratos, posts de Instagram) roda em fila assíncrona:

1. Uma server action enfileira um `ai_job` no Postgres.
2. O **Vercel Cron** invoca `POST /api/internal/ai-worker` a cada minuto.
3. O handler executa 4 iterações de 15 segundos (dentro do `maxDuration = 300s`), drenando a fila com `FOR UPDATE SKIP LOCKED`.

**Não usamos `pg_cron` nem `pg_net`.** Toda a orquestração está no handler Next.js, autenticado via `CRON_SECRET`. Veja `docs/operations.md` para configuração detalhada.

---

## Documentação

- `docs/architecture.md` — visão geral da arquitetura, fluxo de dados e decisões de design
- `docs/operations.md` — deploy, rotação de secrets, Vercel Cron, Resend, Sentry, runbook de incidentes
