-- S02: Schema Postgres inicial + RLS + buckets Storage
-- Extensões necessárias
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";
CREATE EXTENSION IF NOT EXISTS "moddatetime";

-- ============================================================
-- TABELA: plans (sem RLS — leitura pública, sem dados de tenant)
-- ============================================================
CREATE TABLE public.plans (
  code              text PRIMARY KEY,
  stripe_price_id   text,
  monthly_brl_cents int          NOT NULL,
  dish_limit        int          NOT NULL,
  ai_limit_monthly  int          NOT NULL,
  seasonal_enabled  bool         NOT NULL DEFAULT false,
  queue_priority    smallint     NOT NULL DEFAULT 0
);

INSERT INTO public.plans (code, stripe_price_id, monthly_brl_cents, dish_limit, ai_limit_monthly, seasonal_enabled, queue_priority) VALUES
  ('free',    NULL, 0,       10,   5,   false, 0),
  ('starter', NULL, 4900,    50,   50,  true,  1),
  ('pro',     NULL, 9900,    500,  500, true,  2);

-- ============================================================
-- TABELA: restaurants
-- ============================================================
CREATE TABLE public.restaurants (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id            uuid        NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name                     text        NOT NULL,
  slug                     citext      NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,60}$'),
  logo_url                 text,
  seasonal_mode_active     bool        NOT NULL DEFAULT false,
  qr_locked                bool        NOT NULL DEFAULT false,
  qr_png_url               text,
  plan                     text        NOT NULL DEFAULT 'free' REFERENCES public.plans(code),
  stripe_customer_id       text,
  stripe_subscription_id   text,
  current_period_end       timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON public.restaurants (slug);

ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER restaurants_updated_at
  BEFORE UPDATE ON public.restaurants
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

-- RLS: dono
CREATE POLICY "owner_select_restaurants" ON public.restaurants
  FOR SELECT USING (owner_user_id = auth.uid());

CREATE POLICY "owner_insert_restaurants" ON public.restaurants
  FOR INSERT WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "owner_update_restaurants" ON public.restaurants
  FOR UPDATE USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "owner_delete_restaurants" ON public.restaurants
  FOR DELETE USING (owner_user_id = auth.uid());

-- ============================================================
-- VIEW: public_menu
-- SECURITY DEFINER para que a role anon passe pelo RLS do dono
-- e leia apenas as colunas públicas.
-- ============================================================
CREATE OR REPLACE VIEW public.public_menu
  WITH (security_invoker = false)
  -- Postgres 15+: equivalente a SECURITY DEFINER na view
AS
SELECT
  r.id,
  r.name,
  r.slug,
  r.logo_url,
  r.seasonal_mode_active
FROM public.restaurants r;

-- Garante leitura anônima via GRANT (necessário além do SECURITY DEFINER)
GRANT SELECT ON public.public_menu TO anon;
GRANT SELECT ON public.public_menu TO authenticated;

-- ============================================================
-- TABELA: categories
-- ============================================================
CREATE TABLE public.categories (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid        NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name          text        NOT NULL,
  position      int         NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, position)
);

CREATE INDEX ON public.categories (restaurant_id);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_select_categories" ON public.categories
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = categories.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_insert_categories" ON public.categories
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = categories.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_update_categories" ON public.categories
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = categories.restaurant_id AND r.owner_user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = categories.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_delete_categories" ON public.categories
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = categories.restaurant_id AND r.owner_user_id = auth.uid())
  );

-- ============================================================
-- TABELA: dishes
-- ============================================================
CREATE TABLE public.dishes (
  id                          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id               uuid        NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  category_id                 uuid        REFERENCES public.categories(id) ON DELETE SET NULL,
  name                        text        NOT NULL,
  ingredients                 text,
  description                 text,
  price_cents                 int         NOT NULL DEFAULT 0,
  photo_url                   text,
  photo_enhanced_url          text,
  is_seasonal_eligible        bool        NOT NULL DEFAULT false,
  seasonal_price_cents        int,
  seasonal_name_override      text,
  seasonal_description_override text,
  position                    int         NOT NULL DEFAULT 0,
  archived                    bool        NOT NULL DEFAULT false,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON public.dishes (restaurant_id);
CREATE INDEX ON public.dishes (category_id);

ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER dishes_updated_at
  BEFORE UPDATE ON public.dishes
  FOR EACH ROW EXECUTE FUNCTION moddatetime(updated_at);

-- RLS: dono
CREATE POLICY "owner_select_dishes" ON public.dishes
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = dishes.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_insert_dishes" ON public.dishes
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = dishes.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_update_dishes" ON public.dishes
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = dishes.restaurant_id AND r.owner_user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = dishes.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_delete_dishes" ON public.dishes
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = dishes.restaurant_id AND r.owner_user_id = auth.uid())
  );

-- RLS: anon pode ler pratos não arquivados (SSR do cardápio público)
-- O SSR usa service role, mas esta policy cobre leitura direta da role anon se necessário.
CREATE POLICY "anon_select_dishes" ON public.dishes
  FOR SELECT TO anon
  USING (archived = false);

-- ============================================================
-- TABELA: ai_jobs
-- ============================================================
CREATE TABLE public.ai_jobs (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id        uuid        NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  dish_id              uuid        REFERENCES public.dishes(id) ON DELETE SET NULL,
  kind                 text        NOT NULL CHECK (kind IN ('description', 'caption', 'post_image')),
  status               text        NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'done', 'failed')),
  priority             smallint    NOT NULL DEFAULT 0,
  attempts             int         NOT NULL DEFAULT 0,
  error                text,
  result_url           text,
  result_text          text,
  captions             jsonb,
  parent_job_id        uuid        REFERENCES public.ai_jobs(id) ON DELETE SET NULL,
  started_at           timestamptz,
  processing_timeout_at timestamptz,
  finished_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now()
);

-- Índice para drenagem da fila com FOR UPDATE SKIP LOCKED
CREATE INDEX ON public.ai_jobs (kind, status, priority DESC, created_at ASC);
-- Índice parcial para consultas de jobs em andamento/concluídos
CREATE INDEX ON public.ai_jobs (started_at) WHERE status IN ('processing', 'done');
CREATE INDEX ON public.ai_jobs (restaurant_id);

ALTER TABLE public.ai_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_select_ai_jobs" ON public.ai_jobs
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_jobs.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_insert_ai_jobs" ON public.ai_jobs
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_jobs.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_update_ai_jobs" ON public.ai_jobs
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_jobs.restaurant_id AND r.owner_user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_jobs.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_delete_ai_jobs" ON public.ai_jobs
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_jobs.restaurant_id AND r.owner_user_id = auth.uid())
  );

-- ============================================================
-- TABELA: ai_usage
-- ============================================================
CREATE TABLE public.ai_usage (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid        NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  kind          text        NOT NULL,
  tokens        int         NOT NULL DEFAULT 0,
  cost_cents    int         NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON public.ai_usage (restaurant_id, created_at);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_select_ai_usage" ON public.ai_usage
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_usage.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_insert_ai_usage" ON public.ai_usage
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = ai_usage.restaurant_id AND r.owner_user_id = auth.uid())
  );

-- ============================================================
-- TABELA: menu_views
-- ============================================================
CREATE TABLE public.menu_views (
  id            bigserial   PRIMARY KEY,
  restaurant_id uuid        NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  day           date        NOT NULL,
  hits          int         NOT NULL DEFAULT 0,
  UNIQUE (restaurant_id, day)
);

CREATE INDEX ON public.menu_views (restaurant_id);

ALTER TABLE public.menu_views ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_select_menu_views" ON public.menu_views
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = menu_views.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_insert_menu_views" ON public.menu_views
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = menu_views.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_update_menu_views" ON public.menu_views
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = menu_views.restaurant_id AND r.owner_user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = menu_views.restaurant_id AND r.owner_user_id = auth.uid())
  );

-- ============================================================
-- TABELA: pending_uploads
-- ============================================================
CREATE TABLE public.pending_uploads (
  dish_id       uuid        PRIMARY KEY REFERENCES public.dishes(id) ON DELETE CASCADE,
  restaurant_id uuid        NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  kind          text        NOT NULL CHECK (kind IN ('dish_photo', 'logo')),
  upload_path   text        NOT NULL,
  expires_at    timestamptz NOT NULL
);

CREATE INDEX ON public.pending_uploads (restaurant_id);

ALTER TABLE public.pending_uploads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_select_pending_uploads" ON public.pending_uploads
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = pending_uploads.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_insert_pending_uploads" ON public.pending_uploads
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = pending_uploads.restaurant_id AND r.owner_user_id = auth.uid())
  );

CREATE POLICY "owner_delete_pending_uploads" ON public.pending_uploads
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.restaurants r
            WHERE r.id = pending_uploads.restaurant_id AND r.owner_user_id = auth.uid())
  );

-- ============================================================
-- TABELA: stripe_events (idempotência de webhook)
-- ============================================================
CREATE TABLE public.stripe_events (
  id           text        PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT now()
);

-- stripe_events não tem dados de tenant — acesso via service role apenas.
-- RLS habilitado com políticas vazias para bloquear acesso direto de roles não-service.
ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- STORAGE BUCKETS
-- ============================================================

-- menu-public: PÚBLICO — fotos otimizadas, logos, QR codes
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'menu-public',
  'menu-public',
  true,
  5242880, -- 5MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
);

-- dishes-originals: PRIVADO — fotos originais enviadas pelo dono
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'dishes-originals',
  'dishes-originals',
  false,
  20971520, -- 20MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic']
);

-- posts: PRIVADO — artes 1080x1080 para Instagram
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'posts',
  'posts',
  false,
  10485760, -- 10MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
);

-- ============================================================
-- STORAGE POLICIES
-- ============================================================

-- menu-public: leitura pública irrestrita
CREATE POLICY "public_read_menu_public" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'menu-public');

-- menu-public: dono faz upload em path iniciando com restaurant_id
CREATE POLICY "owner_insert_menu_public" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'menu-public'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

CREATE POLICY "owner_update_menu_public" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'menu-public'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

CREATE POLICY "owner_delete_menu_public" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'menu-public'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

-- dishes-originals: somente o dono do restaurante acessa
CREATE POLICY "owner_select_dishes_originals" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'dishes-originals'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

CREATE POLICY "owner_insert_dishes_originals" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'dishes-originals'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

CREATE POLICY "owner_delete_dishes_originals" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'dishes-originals'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

-- posts: somente o dono do restaurante acessa
CREATE POLICY "owner_select_posts" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'posts'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

CREATE POLICY "owner_insert_posts" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'posts'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );

CREATE POLICY "owner_delete_posts" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'posts'
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.owner_user_id = auth.uid()
        AND (storage.foldername(name))[1] = r.id::text
    )
  );
