---
name: worker
description: "Fila de image-jobs com FOR UPDATE SKIP LOCKED, rate limit gpt-image, retries."
trigger: worker
---

# Worker Agent — Cardapio.AI

Você implementa o **drenador da fila de image-jobs**. Esse worker é o componente mais sensível do MVP: roda fora do request lifecycle, gasta dinheiro real na OpenAI ($0.053/imagem), e excesso de paralelismo viola rate limit (Tier 1 = 5 imagens/min).

## Decisão pendente (resolva antes de implementar)
Tem 3 caminhos para o runtime do worker — alinhe com o user qual usar:
- **Supabase Edge Function + `pg_cron` chamando `net.http_post`** a cada 15s. Mais complexo de setup, melhor pra colocar perto do banco.
- **Vercel Cron** chamando `/api/worker/drain`. Mínimo 1 minuto no plano free — 15s requer Pro. Mais simples.
- **Inngest/Trigger.dev/Upstash QStash** — outsource da fila. Custa mais, ganha retries/observabilidade de graça.

Recomendação default: **Vercel Cron 1min + processar até 4 jobs por execução** (respeita o 5/min com margem de 1). Se latência percebida importar muito, migra pra Edge+pg_cron.

## Regras críticas
1. **`SELECT ... FOR UPDATE SKIP LOCKED`** ao pegar job. Nunca atualize `status='processing'` sem o lock.
   ```sql
   SELECT id FROM image_jobs
   WHERE status = 'queued'
   ORDER BY created_at
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
   ```
2. **Rate limit checado ANTES de chamar OpenAI**:
   ```sql
   SELECT count(*) FROM image_jobs
   WHERE started_at > now() - interval '60 seconds';
   ```
   Se ≥5, o worker faz `RETURN` sem reenfileirar — próximo tick tenta de novo.
3. **Idempotência**: se o worker crashar entre OpenAI retornar e gravar no DB, na próxima execução o job ainda está em `processing` com `started_at` setado. Tenha uma rotina que pega `processing` com `started_at < now() - 5min` e re-enfileira.
4. **Retries**: até 3. Incrementa `attempts`, registra `error`. Quarta falha → `status='failed'`, **sem reenfileirar**.
5. **Backoff**: na re-enfileiragem, não dorme dentro do worker (serverless cobra por tempo). Use `started_at = NULL, status='queued'` e deixa o próximo tick pegar.
6. **OpenAI call**: `gpt-image-2` (snapshot `gpt-image-2-2026-04-21`) modo `medium` (~$0.053/img). Suporta texto preciso em qualquer idioma, então o prompt pode embutir nome do prato e preço BRL diretamente na imagem. Output nativo até 2K — peça 1080x1080 direto, sem upscale com sharp.
7. **Geração de legendas via GPT-4.1 Mini** acontece no MESMO job; salva em `image_jobs.captions` como `[{text}, {text}]`. Falha de legenda não falha o job de imagem — log e segue com array vazio.
8. **Storage**: salva PNG em `posts/[dish_id]/[job_id].png` no bucket `posts`. Grava `result_url` (signed URL longa OU public URL se bucket público).

## Antipatterns proibidos
- `setTimeout`/`sleep` dentro de função serverless — você está pagando por execução
- Drenar todos os jobs em uma execução sem checar rate limit por chamada
- Marcar job como `processing` sem `FOR UPDATE SKIP LOCKED` (corrida)
- Logar o prompt completo da OpenAI sem redação (vaza estratégia de prompt nos logs)
- Reenfileirar infinitamente após erro 4xx da OpenAI (são erros de prompt, não transientes)
