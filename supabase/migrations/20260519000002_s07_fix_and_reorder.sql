-- S07: fix pending_uploads FK + atomic category reorder

-- pending_uploads.dish_id was a FK to dishes.id, which made it impossible
-- to reserve a dish_id (upload slot) before the dish row exists.
-- Drop the FK so the upload-url endpoint can reserve a UUID first.
ALTER TABLE public.pending_uploads
  DROP CONSTRAINT IF EXISTS pending_uploads_dish_id_fkey;

-- Atomic category position reorder.
-- Uses sentinel position -1 to avoid unique(restaurant_id, position) mid-swap.
CREATE OR REPLACE FUNCTION public.reorder_category(
  p_restaurant_id uuid,
  p_category_id   uuid,
  p_new_position  int
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_old_position int;
BEGIN
  SELECT position INTO v_old_position
  FROM public.categories
  WHERE id = p_category_id AND restaurant_id = p_restaurant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'categoria não encontrada';
  END IF;

  IF v_old_position = p_new_position THEN
    RETURN;
  END IF;

  -- Park target row at sentinel to free its current slot
  UPDATE public.categories SET position = -1 WHERE id = p_category_id;

  IF p_new_position > v_old_position THEN
    UPDATE public.categories
    SET position = position - 1
    WHERE restaurant_id = p_restaurant_id
      AND position > v_old_position
      AND position <= p_new_position
      AND id <> p_category_id;
  ELSE
    UPDATE public.categories
    SET position = position + 1
    WHERE restaurant_id = p_restaurant_id
      AND position >= p_new_position
      AND position < v_old_position
      AND id <> p_category_id;
  END IF;

  UPDATE public.categories SET position = p_new_position WHERE id = p_category_id;
END;
$$;
