-- S15: Cardápio público — anon SELECT em categories + contador de views

-- Anon pode ler categorias (rótulos públicos do cardápio)
CREATE POLICY "anon_select_categories" ON public.categories
  FOR SELECT TO anon
  USING (true);

-- Contador de views: SECURITY DEFINER para anon não precisar de INSERT/UPDATE em menu_views
CREATE OR REPLACE FUNCTION public.increment_menu_views(p_restaurant_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO menu_views (restaurant_id, day, hits)
  VALUES (p_restaurant_id, current_date, 1)
  ON CONFLICT (restaurant_id, day)
  DO UPDATE SET hits = menu_views.hits + 1;
$$;

GRANT EXECUTE ON FUNCTION public.increment_menu_views(uuid) TO service_role;
