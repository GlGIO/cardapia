# Cardapio.AI — Contexto do produto

**O que é:** SaaS de cardápio digital para restaurantes brasileiros. Dono cadastra pratos com foto pelo celular, sistema gera QR permanente. Cliente final escaneia → vê cardápio web (sem instalar nada). Dono pode gerar arte 1080x1080 pronta pra Instagram via IA.

**Quem usa:**
- **Dono do restaurante** — dashboard mobile-first. Cadastra na cozinha, em pé, com a mão suja. Não é tech-savvy. Usa principalmente WhatsApp e Instagram. Espera "funcionar como app".
- **Cliente final** — escaneia QR na mesa. Quer ver o cardápio rápido, com fotos boas. Usa qualquer celular Android antigo. Não autentica.

**Diferenciais que importam:**
1. Foto do prato fica boa automaticamente (sharp server-side) — não precisa fotógrafo.
2. Descrição PT-BR é escrita pela IA — dono não precisa escrever.
3. QR permanente — imprime uma vez, dura pra sempre.
4. Modo sazonal com 1 clique — Natal, festa junina, almoço executivo.
5. Arte de Instagram pronta — dono copia legenda e posta.

**Idioma e moeda:** PT-BR e BRL em **toda** UI, prompt de IA, email, mensagem de erro. Sem fallback pra inglês.

**Stack:** Next.js 14 App Router + TypeScript + Tailwind, Supabase (auth/db/storage), OpenAI server-side, Stripe, Resend, Sentry, Vercel.
