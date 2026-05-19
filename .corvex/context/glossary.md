# Glossário — Cardapio.AI

Use estes termos consistentemente em código, UI, prompts de IA e documentação.

| Termo (PT-BR) | Inglês (código) | Definição |
|---|---|---|
| Restaurante | `restaurant` | Conta/tenant. 1 usuário = 1 restaurante no MVP. |
| Prato | `dish` | Item do cardápio (foto, nome, descrição, preço). |
| Cardápio | `menu` | Conjunto de pratos visíveis no momento (depende do modo sazonal). |
| Modo sazonal | `seasonal_mode` | Flag global por restaurante. Quando ativa, só pratos `is_seasonal_eligible=true` aparecem, com overrides de nome/descrição/preço. |
| Slug | `slug` | Identificador URL-safe do restaurante. Imutável após `qr_locked=true`. |
| QR permanente | `qr_locked` | Estado em que o slug foi confirmado e o PNG do QR foi gerado. Nunca regenera. |
| Plano | `plan` | `free`, `starter`, `pro`. Determina limites de pratos e gerações de IA. |
| Geração de IA | `ai_generation` | Qualquer chamada à OpenAI: descrição, legenda, ou imagem do post. Conta no limite do plano. |
| Post (Instagram) | `post_image` | Arte 1080x1080 gerada pelo modelo de imagem, com nome/preço/logo embutidos. |
| Legenda | `caption` | Texto curto PT-BR gerado pela GPT-4.1 Mini junto com o post. Sempre 2 opções. |
| Job de imagem | `image_job` | Linha em `image_jobs` representando uma geração de post na fila. |
| Fila | `queue` | Implementada em `image_jobs` com `FOR UPDATE SKIP LOCKED`. |
| Worker | `worker` | Processo que drena a fila respeitando rate limit Tier 1 (5 img/min). |
| Dono | `owner` (UI) / `owner_user_id` (DB) | Usuário autenticado dono do restaurante. |
| Cliente final | "cliente" na UI / não aparece no DB | Quem escaneia o QR. Não autentica. |

## Termos a EVITAR
- "Usuário" sozinho — ambíguo (dono ou cliente final?). Use "dono" ou "cliente".
- "Foto do prato melhorada" — diga "foto otimizada" na UI; "enhanced photo" no código.
- "Cardápio sazonal" — confunde com modo sazonal. O cardápio é um só, o **modo** muda.
- "Premium" — não temos esse plano. Os planos são `free`, `starter`, `pro`.
