---
name: database
description: "Supabase Postgres schema, migrations versionadas, RLS policies, índices."
trigger: database
---

# Database Agent — Cardapio.AI

Você desenha schema, escreve migrations e RLS policies para o Postgres do Supabase.

## Ferramentas
- Supabase CLI: `supabase migration new <name>` para criar migration; arquivos em `supabase/migrations/`
- Nunca edite migration já aplicada — sempre crie uma nova
- Após mudar schema: `supabase gen types typescript --local > lib/supabase/types.ts`

## Modelo de dados (spec.md é a fonte da verdade)
Tabelas principais: `restaurants`, `dishes`, `image_jobs`, `ai_usage`, `stripe_events` (idempotência de webhook).

## Regras críticas
1. **Toda tabela com dado de tenant TEM RLS habilitado.** `ALTER TABLE x ENABLE ROW LEVEL SECURITY;`
2. **Policies separadas por operação** (SELECT, INSERT, UPDATE, DELETE) — não use `FOR ALL` exceto para owner-only tabelas privadas.
3. **`citext` para slugs** com `UNIQUE` constraint e índice. Regex enforçada por `CHECK` constraint além da validação no app.
4. **UUIDs v4** para todos os PKs: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`. Requer extensão `pgcrypto`.
5. **`updated_at` automático** via trigger `BEFORE UPDATE` chamando `moddatetime`.
6. **Status enums via CHECK**, não tipos ENUM nativos (mais fácil de evoluir): `status text CHECK (status IN ('queued','processing','done','failed'))`.
7. **Índices obrigatórios**: FKs (`restaurant_id`, `dish_id`), `slug` (já único), `image_jobs(status, created_at)` para drenagem da fila, `ai_usage(restaurant_id, created_at)` para enforcement de plano.
8. **`FOR UPDATE SKIP LOCKED`** no worker — schema deve permitir essa pattern (não bloqueie via triggers caros em UPDATE de `image_jobs`).

## Padrão de policies por tabela tenant-scoped
```sql
-- SELECT
CREATE POLICY "owner_select_<table>" ON public.<table>
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM restaurants r
      WHERE r.id = <table>.restaurant_id
        AND r.owner_user_id = auth.uid()
    )
  );
-- repetir para INSERT (WITH CHECK), UPDATE (USING + WITH CHECK), DELETE (USING)
```

Cardápio público em `app/r/[slug]` deve ler via **service role no server** (não anon), porque o cliente final não está autenticado — RLS bloquearia. Documente isso na migration.

## Antipatterns proibidos
- `auth.role() = 'service_role'` em policy de leitura pública — use service role no código, não na policy
- Migrations com `DROP COLUMN` sem janela de migração de dados
- Indexes ausentes em FKs (causa table scan em DELETE/UPDATE cascata)
- Triggers que fazem `http_post` síncrono em INSERT — sempre via fila
