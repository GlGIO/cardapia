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

## Arquitetura do worker

O processamento de IA (descrições de pratos, posts de Instagram) roda em fila assíncrona:

1. Uma server action enfileira um `ai_job` no Postgres.
2. O **Vercel Cron** invoca `POST /api/internal/ai-worker` a cada minuto.
3. O handler executa 4 iterações de 15 segundos (dentro do `maxDuration = 300s`), drenando a fila com `FOR UPDATE SKIP LOCKED`.

**Não usamos `pg_cron` nem `pg_net`.** Toda a orquestração está no handler Next.js, autenticado via `CRON_SECRET`. Veja `docs/operations.md` para configuração detalhada.

## Desenvolvimento local

```bash
pnpm install
cp .env.example .env.local
# preencha as variáveis obrigatórias em .env.local
pnpm dev
```

Para rodar o Supabase localmente:

```bash
supabase start
supabase db reset   # aplica todas as migrations
```

## Variáveis de ambiente

Veja `.env.example` para a lista completa. As obrigatórias antes do primeiro deploy:

| Variável | Onde obter |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API |
| `OPENAI_API_KEY` | platform.openai.com |
| `STRIPE_SECRET_KEY` | dashboard.stripe.com |
| `STRIPE_WEBHOOK_SECRET` | gerado ao registrar o endpoint do webhook |
| `RESEND_API_KEY` | resend.com |
| `CRON_SECRET` | gerado localmente (veja abaixo) |
| `INTERNAL_REVALIDATE_SECRET` | gerado localmente (veja abaixo) |
| `NEXT_PUBLIC_APP_BASE_URL` | URL do deploy (ex: `https://cardapio.ai`) |

Para gerar `CRON_SECRET` e `INTERNAL_REVALIDATE_SECRET`:

```bash
openssl rand -hex 32
```

## Documentação operacional

`docs/operations.md` cobre:

- Verificação de domínio Resend (DKIM/SPF)
- Configuração do Vercel Cron e segredos
- Sentry DSN
