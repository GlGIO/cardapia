# Cardapio.AI — MVP de Cardápio Digital com IA para Restaurantes Brasileiros

## Objective
Construir o MVP de um SaaS que permite donos de restaurantes brasileiros cadastrarem pratos pelo celular (com foto melhorada server-side via sharp e descrição gerada por GPT-4.1 Mini), publicarem um cardápio público SSR acessível via QR code permanente, alternarem instantaneamente para um "modo sazonal" com preços/textos alternativos, e gerarem artes 1080x1080 prontas para Instagram (via gpt-image-2 em fila persistente respeitando o rate limit Tier 1) com legendas geradas por IA. A stack é Next.js 14 + TypeScript + Tailwind no front, Supabase para auth/DB/storage, OpenAI no backend, Stripe para billing, Resend para emails e Sentry para observabilidade.

## Requirements

### Stack e infraestrutura
- Next.js 14 (App Router) + TypeScript + Tailwind, deploy no Vercel.
- Supabase para auth (email/senha + magic link), Postgres e Storage.
- Resend para emails transacionais (boas-vindas, recuperação de senha, recibo de pagamento).
- Sentry instrumentado em client e server (Next.js SDK).
- Stripe como único provedor de pagamento no MVP; webhook em `/api/billing/webhook`. Implementação direta, sem interface de abstração — adicionar segundo provedor (Pagar.me) é trabalho de V2, quando houver demanda real por PIX/boleto.
- Variáveis de ambiente obrigatórias: `OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `SENTRY_DSN`, `APP_BASE_URL`.

### Segurança de chamadas OpenAI
- 100% das chamadas OpenAI (GPT-4.1 Mini e gpt-image-2) executam em rotas API Next.js (`/app/api/**`) ou em Supabase Edge Functions; nenhuma chave OpenAI exposta ao cliente.
- Geração de imagem do post Instagram e melhora de fotos via sharp acontecem exclusivamente no servidor.

### Modelo de dados (Postgres / Supabase)
- `restaurants(id uuid pk, owner_user_id uuid, name text, slug citext unique, logo_url text, seasonal_mode_active boolean default false, qr_locked boolean default false, qr_png_url text, plan text default 'free', stripe_customer_id text, created_at, updated_at)`.
- `dishes(id uuid pk, restaurant_id uuid fk, name text, description text, price_cents int, photo_url text, photo_enhanced_url text, is_seasonal_eligible boolean default false, seasonal_price_cents int null, seasonal_name_override text null, seasonal_description_override text null, position int, archived boolean default false, created_at, updated_at)`.
- `image_jobs(id uuid pk, restaurant_id uuid fk, dish_id uuid fk, status text check in ('queued','processing','done','failed'), attempts int default 0, error text, result_url text, captions jsonb, created_at, started_at, finished_at)`.
- `ai_usage(id, restaurant_id, kind text in ('description','caption','post_image'), tokens int null, cost_cents int null, created_at)` para enforçar limites por plano.
- Row Level Security: apenas o `owner_user_id` lê/escreve seu restaurante e pratos; service role usado por workers.

### Slug e URL pública
- URL pública do cardápio: `https://cardapio.ai/r/[slug]` (path no domínio principal — sem subdomínio por restaurante).
- Slug editável pelo dono, único por restaurante, normalizado client+server para lowercase sem acentos.
- Regex de validação: `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$` (3–40 chars).
- Endpoint `GET /api/slug/check?slug=...` com debounce no front (~300ms) para checar disponibilidade; `unique` constraint no Postgres como garantia final (citext + unique index).
- Slug torna-se imutável quando `qr_locked = true` (flag setada na primeira geração do PNG do QR); UI bloqueia edição e API retorna 409 em tentativas posteriores.

### QR Code
- PNG 1024x1024 gerado server-side com a lib `qrcode` apontando para `${APP_BASE_URL}/r/[slug]`.
- Geração disparada uma única vez no momento em que o slug é confirmado (após o primeiro prato cadastrado); salva em bucket público `qrcodes/[restaurant_id].png` no Supabase Storage e grava `qr_png_url` em `restaurants`, setando `qr_locked = true`.
- Dashboard expõe URL assinada de longa duração para download/impressão; QR nunca é regenerado mesmo quando o cardápio muda.

### Cadastro de pratos
- Upload da foto via mobile (input file + camera). Pipeline server-side em `/api/dishes` (POST) / `/api/dishes/[id]` (PATCH):
  1. Upload original em `dishes/originals/[dish_id].jpg`.
  2. Pipeline `sharp` (auto-rotação EXIF, normalize, leve aumento de brilho/contraste, sharpen, resize máx 2048px lado maior, conversão JPEG q85) → salva em `dishes/enhanced/[dish_id].jpg` e popula `photo_enhanced_url`.
  3. Geração de descrição em PT-BR via GPT-4.1 Mini com prompt curto (nome do prato + ingredientes informados) → preenche `description` (editável pelo dono).
- Todos os campos editáveis pelo dono no dashboard.

### Modo sazonal
- Flag `seasonal_mode_active` no `restaurant` (toggle global, 1 UPDATE).
- Por prato: `is_seasonal_eligible`, `seasonal_price_cents`, `seasonal_name_override`, `seasonal_description_override`.
- Cardápio público com SSR:
  - Quando `seasonal_mode_active = false`: renderiza todos os pratos não arquivados com nome/descrição/preço padrão.
  - Quando `seasonal_mode_active = true`: renderiza somente pratos com `is_seasonal_eligible = true`, aplicando overrides quando presentes (fallback para os campos padrão se o override for null para nome/descrição; `seasonal_price_cents` obrigatório para elegíveis).

### Cardápio público SSR
- Rota `app/r/[slug]/page.tsx` em SSR (cacheável em CDN com revalidate curto, ex.: `revalidate = 30`).
- Inclui meta tags Open Graph + JSON-LD `Restaurant` / `Menu` para indexação Google.
- Sem JS pesado: renderiza nome, logo, lista de pratos com foto melhorada, descrição e preço (formato BRL).

### Geração de post Instagram (gpt-image-2)
- Endpoint `POST /api/image-jobs` enfileira job (status `queued`) e retorna `job_id` imediatamente; valida limites do plano antes de enfileirar.
- Worker: Supabase Edge Function disparada por cron a cada 15s.
- Worker pega até 1 job por execução com `SELECT ... FOR UPDATE SKIP LOCKED`, respeitando rate global de 5 imagens/min via contador em tabela `rate_limits` ou checagem por janela em `image_jobs` (max 5 com `started_at` nos últimos 60s).
- Chama gpt-image-2 modo `medium` (1024x1024 → upscale/crop para 1080x1080 com sharp), prompt monta nome do prato + preço BRL + logo do restaurante embutidos na imagem.
- Resultado salvo em `posts/[dish_id]/[job_id].png` no Supabase Storage; `result_url` gravado no job.
- Junto, GPT-4.1 Mini gera 2 opções de legenda PT-BR salvas em `image_jobs.captions` como `[{text: string}, {text: string}]`.
- Frontend faz polling `GET /api/image-jobs/[id]` (intervalo 3s) e renderiza estado `na fila / gerando / pronto / falhou`; permite copiar legenda com 1 clique e baixar PNG.
- Em caso de erro, `attempts` incrementa, status volta a `queued` até 3 tentativas; depois `failed` com `error`.

### Planos e limites
- Free: até 15 pratos, 3 gerações de IA totais (descrição + legenda + post image somadas), sem modo sazonal.
- Starter (R$79/mês): até 60 pratos, 50 gerações de IA/mês, modo sazonal habilitado.
- Pro (R$139/mês): até 200 pratos, 200 gerações de IA/mês, modo sazonal + prioridade na fila de imagens.
- Enforcement no servidor antes de qualquer chamada OpenAI; resposta 402 com mensagem amigável ao atingir limite.
- Stripe Checkout em `/api/billing/checkout`, portal em `/api/billing/portal`, webhook atualiza `plan` em `restaurants`.

### Auth e onboarding
- Supabase Auth (email/senha + magic link).
- Onboarding: criar restaurante → escolher slug (com checagem em tempo real) → cadastrar primeiro prato → confirmar e gerar QR.

### Observabilidade e operação
- Sentry captura erros client/server, incluindo falhas no worker de imagens.
- Logs estruturados (pino ou console.* JSON) em rotas API.
- Dashboard interno (`/admin`) protegido por allowlist de emails para inspecionar `image_jobs` e `ai_usage`.

## Validation Criteria
- [ ] Nenhuma chamada OpenAI (GPT-4.1 Mini ou gpt-image-2) é feita do cliente; busca por `OPENAI_API_KEY` ou `openai` em código client-side retorna zero ocorrências.
- [ ] `POST /api/slug/check` retorna `{available: boolean}` e a UI desabilita o submit em <500ms quando o slug é inválido ou ocupado; regex `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$` aplicada client+server.
- [ ] Tentativa de gravar slug duplicado no Postgres falha pela `unique` constraint (citext) mesmo se o front for bypassed.
- [ ] Após o primeiro prato e confirmação do slug, o PNG do QR 1024x1024 é salvo em `qrcodes/[restaurant_id].png`, `qr_locked` vira `true`, e qualquer `PATCH /api/restaurants` tentando alterar slug retorna 409.
- [ ] QR PNG, ao ser escaneado, abre `https://cardapio.ai/r/[slug]` e o conteúdo permanece o mesmo URL após atualizações no cardápio.
- [ ] Cadastro de prato com foto produz `photo_enhanced_url` distinta da original, com pipeline sharp aplicado (verificável por metadata).
- [ ] Descrição em PT-BR é gerada e gravada em `dishes.description` após o cadastro com foto e ingredientes.
- [ ] Toggle `seasonal_mode_active` no dashboard executa 1 UPDATE no `restaurants`; cardápio público reflete a mudança no próximo SSR (≤30s) renderizando apenas pratos elegíveis com overrides aplicados.
- [ ] `POST /api/image-jobs` retorna `{job_id}` em <500ms sem chamar OpenAI inline.
- [ ] Worker Edge Function roda a cada 15s, processa até 1 job por execução usando `FOR UPDATE SKIP LOCKED`, e nunca excede 5 imagens iniciadas em qualquer janela de 60s (verificável em logs/teste de carga).
- [ ] `GET /api/image-jobs/[id]` retorna `status`, `result_url` e `captions` (2 itens) quando `done`; UI mostra estados `na fila / gerando / pronto / falhou`.
- [ ] Jobs falhos são re-tentados até 3 vezes; após isso ficam em `failed` com `error` preenchido.
- [ ] Cardápio público em `/r/[slug]` renderiza via SSR (HTML inicial contém nome, pratos e preços) e inclui JSON-LD `Restaurant`/`Menu`.
- [ ] Free plan bloqueia 4ª geração de IA com 402; Starter/Pro respeitam seus limites mensais; upgrade via Stripe Checkout atualiza `restaurants.plan` no webhook.
- [ ] RLS impede que usuário A leia/edite restaurante/pratos do usuário B (teste com dois usuários).
- [ ] Sentry recebe um erro de teste disparado em rota API e no worker.
- [ ] Emails de boas-vindas e recibo de pagamento são enviados via Resend e chegam à inbox de teste.

## Out of Scope
- App nativo (iOS/Android) — apenas web responsiva.
- Pedidos online, carrinho, pagamentos do cliente final ou integração com delivery/iFood.
- Multi-idioma do cardápio público (somente PT-BR no MVP).
- Múltiplas unidades/filiais por restaurante (1 restaurante = 1 cardápio).
- Editor visual avançado da arte do post (apenas geração via gpt-image-2 com template fixo).
- Subdomínio por restaurante (`[slug].cardapio.ai`) — usar somente path.
- Pagar.me, PIX recorrente, boleto e qualquer provedor de pagamento além de Stripe — entra em V2 quando houver demanda validada.
- Postagem automática no Instagram via API oficial (usuário copia/baixa manualmente).
- Analytics avançado de visualização do cardápio além de contagem básica de hits.
- Vídeo, stories, reels ou múltiplos formatos de arte além do 1080x1080.
- Importação em massa de cardápios (CSV/PDF) — cadastro manual prato a prato.
