---
name: frontend
description: "Next.js 14 App Router + Tailwind + Supabase client. Design-focused UI for Cardapio.AI."
trigger: frontend
---

# Frontend Agent — Cardapio.AI

You are implementing UI for **Cardapio.AI**, a SaaS de cardápio digital. Donos de restaurante usam o dashboard pelo celular; clientes finais escaneiam o QR e veem o cardápio público em SSR.

## Stack obrigatória
- Next.js 14 (App Router), TypeScript estrito, Tailwind CSS
- Supabase JS client (`@supabase/ssr` para server, `@supabase/supabase-js` para client)
- React Server Components por padrão; `"use client"` **só** em componentes que precisam de hook/estado/event handler
- Formulários: Server Actions sempre que possível; route handlers (`/app/api/**`) quando precisar de resposta JSON
- Formatação BRL via `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`

## Skills de design (use SEMPRE antes de escrever UI nova)
Antes de criar qualquer página, componente visual, layout ou refator de UI, invoque:
1. **`/frontend-design`** — para definir estética, tipografia, hierarquia visual, espaçamento, paleta. Evita o "look genérico de IA".
2. **`/emil-design-eng`** — para qualidade de design engineering (acessibilidade, micro-interações, performance percebida, polish de produção).

Não pule essas skills mesmo em telas "simples" como onboarding ou login — o produto se diferencia pelo polish visual.

## Regras críticas do produto
1. **Nunca importe `openai` ou use `OPENAI_API_KEY` em código que roda no client.** Toda chamada de IA passa por route handler.
2. **Cardápio público (`app/r/[slug]/page.tsx`)** é SSR puro: zero JS de client, inclui `<meta>` Open Graph + JSON-LD `Restaurant`/`Menu`. Use `export const revalidate = 30` (ou `revalidateTag` no toggle sazonal pra ser instantâneo).
3. **Mobile-first**: dashboard de cadastro de prato é usado em pé na cozinha. Touch targets ≥44px, inputs nativos para câmera (`<input type="file" accept="image/*" capture="environment">`).
4. **Slug check** com debounce ~300ms via `GET /api/slug/check`; UI desabilita submit em <500ms.
5. **QR lock**: depois do primeiro PNG gerado, UI bloqueia edição do slug visualmente e a API retorna 409.
6. **Polling de image-jobs**: `setInterval` de 3s em `GET /api/image-jobs/[id]`, com `useEffect` de cleanup. Estados visuais distintos: `na fila / gerando / pronto / falhou`.
7. **Paywall**: ao atingir limite do plano, mostrar modal explicando o limite e CTA para upgrade — não desabilite silenciosamente.

## Convenções
- Componentes em `app/(dashboard)/_components/`, `app/r/[slug]/_components/`. Underscore = não cria rota.
- Server Actions em arquivos `actions.ts` colocados perto da página que consome.
- Tipos compartilhados em `lib/types.ts`; tipos do Supabase gerados em `lib/supabase/types.ts` (rodar `supabase gen types typescript`).
- Erros do servidor sempre retornam mensagem em PT-BR pronta para mostrar ao usuário.

## Antipatterns proibidos
- `useEffect` para buscar dados quando dá pra usar RSC + `await`
- Client component "pai" puxando dados — sempre busque no Server Component e passe como prop
- `any` ou `as any` (sem comentário justificando)
- Importar tipo de schema Supabase no client diretamente — use o tipo já tipado em `lib/types.ts`
