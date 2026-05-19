## Qual a estrutura de URL do cardápio público que o QR code vai apontar — path no domínio principal (cardapio.ai/r/[slug]) ou subdomínio por restaurante ([slug].cardapio.ai)?
_recorded: 2026-05-18T23:15:58Z_

**A:** path no dominio principal

## Qual formato de slug usar na URL pública — slug editável pelo dono (cardapio.ai/r/bar-do-ze) ou ID curto imutável tipo nanoid (cardapio.ai/r/a1b2c3)? O slug editável é melhor pra marketing/SEO, o ID curto evita conflitos e quebra de QR se o dono renomear.
_recorded: 2026-05-18T23:16:24Z_

**A:** Slug editável único por restaurante, validado no cadastro e imutável após gerar o QR code (bloqueia edição depois da primeira impressão).

## Como tratar a unicidade e normalização do slug no cadastro — normalizar para lowercase + remover acentos + permitir apenas [a-z0-9-] com 3–40 chars e checar disponibilidade em tempo real, ou aceitar qualquer string e só validar conflito no submit?
_recorded: 2026-05-18T23:16:59Z_

**A:** Normalizar client+server para lowercase sem acentos, regex ^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$, checagem de disponibilidade via debounce na API (/api/slug/check) e unique constraint no Postgres como garantia final.

## Quando gerar e armazenar o PNG do QR code — no momento do cadastro do slug, salvando o arquivo em Supabase Storage com URL pública estável, ou gerar on-the-fly via rota /api/qr/[slug] toda vez que o dono pedir download?
_recorded: 2026-05-18T23:17:32Z_

**A:** Gerar uma vez no momento em que o slug é confirmado (após primeiro cadastro de prato), salvar PNG 1024x1024 em Supabase Storage no bucket público qrcodes/[restaurant_id].png, e expor URL assinada de longa duração no dashboard para download/impressão.

## Como modelar o 'modo sazonal' no banco — flag boolean is_seasonal + seasonal_price/seasonal_active por prato (toggle global liga/desliga todos os pratos marcados), ou entidade Menu separada (menu padrão vs menu sazonal) com troca atômica do menu ativo do restaurante?
_recorded: 2026-05-18T23:18:11Z_

**A:** Flag por prato: colunas is_seasonal_eligible, seasonal_price, seasonal_name_override e seasonal_description_override em dishes, mais um campo seasonal_mode_active no restaurant. Quando ligado, o cardápio público renderiza preços/textos sazonais nos pratos elegíveis e oculta os não-sazonais; toggle é 1 UPDATE no restaurant.

## Como implementar a fila do gpt-image-2 para respeitar o limite de 5 img/min do Tier 1 — fila persistente no Postgres (tabela image_jobs com status queued/processing/done/failed e worker via cron do Vercel/Supabase Edge consumindo a cada 15s) ou execução inline na request com token bucket em memória/Redis (Upstash) bloqueando até liberar slot?
_recorded: 2026-05-18T23:18:44Z_

**A:** Fila persistente em Postgres: tabela image_jobs(id, restaurant_id, dish_id, status, attempts, error, created_at, started_at, finished_at), enqueue retorna job_id imediatamente, worker Supabase Edge Function disparado por cron a cada 15s processa até 1 job respeitando rate global de 5/min (lock SELECT FOR UPDATE SKIP LOCKED), frontend faz polling em /api/image-jobs/[id] e mostra estado 'na fila / gerando / pronto'.

