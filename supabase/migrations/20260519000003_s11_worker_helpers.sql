-- S11: worker helper SQL functions (sweep stale, claim post_image, claim light jobs)

-- Sweep timed-out processing jobs back to queued (or failed after MAX_ATTEMPTS).
-- Returns number of rows affected.
CREATE OR REPLACE FUNCTION public.worker_sweep_stale()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_swept int := 0;
  v_count int;
BEGIN
  -- Jobs that hit max attempts → failed
  UPDATE public.ai_jobs
  SET
    status                = 'failed',
    attempts              = attempts + 1,
    error                 = 'timeout',
    finished_at           = now(),
    processing_timeout_at = NULL
  WHERE status = 'processing'
    AND processing_timeout_at < now()
    AND attempts + 1 >= 3;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_swept := v_swept + v_count;

  -- Jobs that still have retries left → back to queued
  UPDATE public.ai_jobs
  SET
    status                = 'queued',
    attempts              = attempts + 1,
    error                 = 'timeout',
    started_at            = NULL,
    processing_timeout_at = NULL
  WHERE status = 'processing'
    AND processing_timeout_at < now()
    AND attempts + 1 < 3;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_swept := v_swept + v_count;

  RETURN v_swept;
END;
$$;

-- Atomically claim one queued post_image job, subject to Tier-1 rate limit (5/min).
-- Returns the claimed row, or empty set if rate-limited or no jobs available.
CREATE OR REPLACE FUNCTION public.worker_claim_post_image()
RETURNS TABLE (
  id                   uuid,
  restaurant_id        uuid,
  dish_id              uuid,
  kind                 text,
  attempts             int,
  priority             smallint
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rate_count int;
  v_job_id     uuid;
BEGIN
  -- Rate-limit check: count post_image jobs started in the last 60 seconds
  SELECT count(*) INTO v_rate_count
  FROM public.ai_jobs
  WHERE kind = 'post_image'
    AND started_at >= now() - interval '60 seconds'
    AND status IN ('processing', 'done');

  IF v_rate_count >= 5 THEN
    RETURN;
  END IF;

  -- Claim with FOR UPDATE SKIP LOCKED to prevent double-processing
  SELECT aj.id INTO v_job_id
  FROM public.ai_jobs aj
  WHERE aj.kind = 'post_image'
    AND aj.status = 'queued'
  ORDER BY aj.priority DESC, aj.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_job_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.ai_jobs
  SET
    status                = 'processing',
    started_at            = now(),
    processing_timeout_at = now() + interval '120 seconds'
  WHERE public.ai_jobs.id = v_job_id;

  RETURN QUERY
  SELECT aj.id, aj.restaurant_id, aj.dish_id, aj.kind::text, aj.attempts, aj.priority
  FROM public.ai_jobs aj
  WHERE aj.id = v_job_id;
END;
$$;

-- Atomically claim up to 3 queued light jobs (description or caption).
-- Uses SKIP LOCKED so concurrent workers don't race.
CREATE OR REPLACE FUNCTION public.worker_claim_light_jobs()
RETURNS TABLE (
  id            uuid,
  restaurant_id uuid,
  dish_id       uuid,
  kind          text,
  attempts      int,
  priority      smallint
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    SELECT aj.id
    FROM public.ai_jobs aj
    WHERE aj.kind IN ('description', 'caption')
      AND aj.status = 'queued'
    ORDER BY aj.priority DESC, aj.created_at ASC
    LIMIT 3
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.ai_jobs
  SET
    status                = 'processing',
    started_at            = now(),
    processing_timeout_at = now() + interval '60 seconds'
  FROM claimed
  WHERE public.ai_jobs.id = claimed.id
  RETURNING
    public.ai_jobs.id,
    public.ai_jobs.restaurant_id,
    public.ai_jobs.dish_id,
    public.ai_jobs.kind::text,
    public.ai_jobs.attempts,
    public.ai_jobs.priority;
END;
$$;
