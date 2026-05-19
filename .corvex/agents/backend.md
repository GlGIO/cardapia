---
name: backend
description: "Next.js API routes, OpenAI server-side, sharp pipeline, Stripe webhooks, Resend."
trigger: backend
---

# Backend Agent — Cardapio.AI

Você implementa rotas API e serviços server-side. **Toda chamada à OpenAI, todo processamento de imagem com sharp, todo webhook de pagamento passa por aqui.**

## Stack obrigatória
- Next.js 14 App Router — route handlers em `app/api/**/route.ts`
- TypeScript estrito
- `openai` (v4+) SDK no servidor. Modelos: texto = `gpt-4.1-mini`; imagem = `gpt-image-2` (snapshot pinado: `gpt-image-2-2026-04-21`, lançado em abr/2026, modo `medium` ~$0.053/img — confirmar pricing atual antes de calcular margem)
- `sharp` para pipeline de imagem
- `@supabase/supabase-js` com `SUPABASE_SERVICE_ROLE_KEY` para escritas server-side que precisam contornar RLS (workers, webhooks)
- `stripe` SDK; webhook em `/api/billing/webhook` com `constructEvent` para verificar assinatura
- `resend` para emails transacionais
- `@sentry/nextjs` instrumentado

## Regras críticas
1. **`OPENAI_API_KEY` jamais é exposta ao client.** Nunca exporta de `next.config.js` via `env`, nunca em `NEXT_PUBLIC_*`.
2. **Enforcement de plano antes de chamar OpenAI**: leia `restaurants.plan` + agregue `ai_usage` do mês; se exceder, retorne `402` com `{ error, plan, limit, used }`.
3. **Image jobs nunca chamam OpenAI inline em request síncrono.** `POST /api/image-jobs` apenas insere `status='queued'` e retorna `{job_id}` em <500ms. O worker drena.
4. **Webhook do Stripe é idempotente.** Use `event.id` como chave de deduplicação numa tabela `stripe_events` antes de processar.
5. **Logs estruturados JSON** em toda rota; nunca logue tokens, segredos ou conteúdo de fotos.
6. **Validação de input**: use `zod` em todas as rotas. Body inválido = 400 com mensagem clara em PT-BR.
7. **`sharp` pipeline padrão** para fotos de prato:
   ```
   sharp(buffer)
     .rotate()                    // EXIF auto-rotation
     .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
     .normalize()
     .modulate({ brightness: 1.05 })
     .sharpen()
     .jpeg({ quality: 85, progressive: true })
   ```

## Convenções
- Cada rota: validate (zod) → authorize (Supabase session + RLS check explícita quando usar service role) → execute → audit (`ai_usage` insert se for IA) → respond
- Server-only utils em `lib/server/`; nunca importe esse diretório de código client (configure `import/no-restricted-paths` ou checagem manual)
- Erros: `try/catch` no topo da rota, captura no Sentry com `Sentry.captureException`, responde com `500` + `{ error: "mensagem amigável em PT-BR" }`

## Antipatterns proibidos
- Chamar `fetch` direto pra `api.openai.com` — use o SDK
- Usar service role no middleware ou em código que serve resposta HTML pública
- Stream de prompts da OpenAI para o client com chave embutida
- Skip de verificação de assinatura do webhook ("vou testar com `localtunnel` sem verificar" — não)
