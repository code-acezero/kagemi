-- ==============================================================================
-- Kagemi Hardened Identity System
-- - Display Name (`full_name`): editable anytime
-- - Username (`username`): editable once every 6 calendar months, unique (ci)
-- ==============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS display_name_updated_at TIMESTAMPTZ;

-- Case-insensitive unique username constraint (ignores null/empty)
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (LOWER(username))
  WHERE username IS NOT NULL AND TRIM(username) <> '';

-- Server-side trigger enforcing the 6-month username change cooldown
-- so even direct Supabase client mutations cannot bypass it.
CREATE OR REPLACE FUNCTION public.enforce_username_change_cooldown()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_username TEXT;
  v_old_username TEXT;
  v_next_allowed TIMESTAMPTZ;
BEGIN
  v_new_username := LOWER(TRIM(COALESCE(NEW.username, '')));
  v_old_username := LOWER(TRIM(COALESCE(OLD.username, '')));

  -- Display name updated timestamp (no cooldown)
  IF COALESCE(TRIM(NEW.full_name), '') IS DISTINCT FROM COALESCE(TRIM(OLD.full_name), '') THEN
    NEW.display_name_updated_at := NOW();
  END IF;

  -- Only enforce cooldown when username actually changes and an old username existed
  IF v_new_username IS DISTINCT FROM v_old_username AND v_old_username <> '' THEN
    -- Validate format
    IF LENGTH(v_new_username) < 3 OR LENGTH(v_new_username) > 24 THEN
      RAISE EXCEPTION 'Username must be between 3 and 24 characters.'
        USING ERRCODE = '22023';
    END IF;

    IF v_new_username !~ '^[a-z0-9]([a-z0-9._]*[a-z0-9])?$' OR v_new_username ~ '[._]{2,}' THEN
      RAISE EXCEPTION 'Username format is invalid.'
        USING ERRCODE = '22023';
    END IF;

    -- Enforce 6 calendar month lock
    IF OLD.username_changed_at IS NOT NULL THEN
      v_next_allowed := OLD.username_changed_at + INTERVAL '6 months';
      IF NOW() < v_next_allowed THEN
        RAISE EXCEPTION 'Username can only be changed once every 6 months. Next change available on %.',
          TO_CHAR(v_next_allowed, 'Mon DD, YYYY')
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    NEW.username := v_new_username;
    NEW.username_changed_at := NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_username_change_cooldown ON public.profiles;
CREATE TRIGGER trg_enforce_username_change_cooldown
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_username_change_cooldown();
