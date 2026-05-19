# Convenções — Cardapio.AI

## Estrutura de pastas
```
app/
  (dashboard)/          # rotas autenticadas do dono
    _components/        # componentes só do dashboard
    actions.ts          # server actions próximas das páginas
  r/[slug]/             # cardápio público SSR
    _components/
  api/                  # route handlers (server only)
    dishes/
    image-jobs/
    billing/
    slug/check/
lib/
  server/               # NUNCA importar de código client
    openai.ts
    sharp.ts
    supabase-admin.ts   # service role client
  supabase/
    client.ts           # browser client
    server.ts           # server component client (cookies-aware)
    types.ts            # gerado: supabase gen types typescript
  types.ts              # tipos compartilhados (DTOs, view models)
supabase/
  migrations/           # *.sql versionados
  functions/            # edge functions (se for o caminho do worker)
```

## Naming
- Arquivos: `kebab-case.ts` / `kebab-case.tsx`
- Componentes React: `PascalCase` exportados por default em arquivos de tela; nomeados em arquivos de utilidades
- Server actions: `verbNoun` (e.g., `createDish`, `togglePublicMenu`)
- Route handlers exportam `GET`, `POST`, `PATCH`, `DELETE` (App Router padrão)
- Variáveis de schema Supabase: `snake_case` (Postgres convention)
- DTOs no front: `camelCase`; faça mapping na borda (`lib/types.ts`)

## Env vars obrigatórias
Server-only (NUNCA `NEXT_PUBLIC_`):
- `OPENAI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `RESEND_API_KEY`
- `SENTRY_DSN` (server)

Públicas (`NEXT_PUBLIC_`):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_BASE_URL`
- `NEXT_PUBLIC_SENTRY_DSN` (separado do server)

## URLs canônicas
- Cardápio público: `${NEXT_PUBLIC_APP_BASE_URL}/r/[slug]` (sempre HTTPS em prod)
- QR code aponta para essa URL exata e nunca muda após `qr_locked=true`
- Dashboard: `/dashboard/*`
- Onboarding: `/onboarding/*`

## Formatação
- BRL: `new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)`
- Datas: `Intl.DateTimeFormat('pt-BR')`, fuso `America/Sao_Paulo`
- Preços guardados em centavos (`int`) no banco — nunca `decimal`/`float`

## Erros pro usuário
Toda mensagem de erro que chega na UI:
- Em **português**
- Sem nomes técnicos (não fale "RLS", "constraint", "401")
- Acionável quando possível ("Esse slug já está em uso, escolha outro" > "Erro 409")
- Codes HTTP corretos: 400 (input), 401 (não autenticado), 403 (sem permissão), 402 (limite de plano), 404 (não existe), 409 (conflito), 500 (erro nosso)

## Git / commits
- Branch por tarefa: `task/S01-descricao-curta`
- Commits em PT-BR ou EN, mas consistentes dentro da branch
- Auto-commit do corvex está ativo (`execution.auto_commit: true`)

## Testes (quando aplicável)
- Vitest pra unit/integration
- Playwright pra E2E crítico (onboarding, cadastro de prato, geração de QR, fluxo de billing)
- RLS testada com **dois usuários reais** num script, não com mock
