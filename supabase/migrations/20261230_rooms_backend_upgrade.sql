-- ============================================================================
-- Kagemi Voice & Watch Rooms Backend Upgrade
-- 2026-12-30
-- ============================================================================

BEGIN;

-- 1. Schema Upgrades on watch_rooms
ALTER TABLE public.watch_rooms
  ADD COLUMN IF NOT EXISTS room_type text NOT NULL DEFAULT 'watch',
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS custom_stream_url text,
  ADD COLUMN IF NOT EXISTS max_members integer NOT NULL DEFAULT 24,
  ADD COLUMN IF NOT EXISTS member_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_live boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'watch_rooms_type_check'
      AND conrelid = 'public.watch_rooms'::regclass
  ) THEN
    ALTER TABLE public.watch_rooms
      ADD CONSTRAINT watch_rooms_type_check
      CHECK (room_type IN ('voice', 'watch', 'chill'));
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Schema Upgrades on room_members
ALTER TABLE public.room_members
  ADD COLUMN IF NOT EXISTS is_muted boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_deafened boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hand_raised boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_speaking boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'room_members_role_check'
      AND conrelid = 'public.room_members'::regclass
  ) THEN
    ALTER TABLE public.room_members
      ADD CONSTRAINT room_members_role_check
      CHECK (role IN ('host', 'cohost', 'speaker', 'viewer', 'listener'));
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Schema Upgrades on room_messages
ALTER TABLE public.room_messages
  ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'chat';

-- Cleanup any orphaned room messages with null room_id or user_id
DELETE FROM public.room_messages WHERE room_id IS NULL OR user_id IS NULL;

-- 4. Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_watch_rooms_code_upper
  ON public.watch_rooms (upper(code));

CREATE INDEX IF NOT EXISTS idx_watch_rooms_live_updated
  ON public.watch_rooms (is_live, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_room_messages_room_created
  ON public.room_messages (room_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_room_members_room_role
  ON public.room_members (room_id, role);

-- 5. Real-time member_count Sync Trigger
CREATE OR REPLACE FUNCTION public.sync_room_member_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room_id uuid;
BEGIN
  v_room_id := COALESCE(NEW.room_id, OLD.room_id);
  UPDATE public.watch_rooms
  SET
    member_count = (SELECT COUNT(*)::int FROM public.room_members WHERE room_id = v_room_id),
    updated_at = now()
  WHERE id = v_room_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_room_member_count ON public.room_members;
CREATE TRIGGER trg_sync_room_member_count
  AFTER INSERT OR DELETE ON public.room_members
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_room_member_count();

-- Backfill member_count
UPDATE public.watch_rooms wr
SET member_count = COALESCE((
  SELECT COUNT(*)::int FROM public.room_members rm WHERE rm.room_id = wr.id
), 0);

-- 6. Safe RPC for Passcode Check (never leaks private passcode in client list!)
CREATE OR REPLACE FUNCTION public.verify_room_passcode(p_room_code text, p_passcode text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.watch_rooms
    WHERE upper(code) = upper(p_room_code)
      AND (
        is_private = false
        OR passcode IS NULL
        OR passcode = ''
        OR passcode = p_passcode
        OR host_id = auth.uid()
      )
  );
$$;

REVOKE ALL ON FUNCTION public.verify_room_passcode(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_room_passcode(text, text) TO authenticated, anon, service_role;

-- 7. Harden RLS Policies
ALTER TABLE public.watch_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Auth manage watch_rooms" ON public.watch_rooms;
DROP POLICY IF EXISTS "Public read watch_rooms" ON public.watch_rooms;
DROP POLICY IF EXISTS "Auth manage room_members" ON public.room_members;
DROP POLICY IF EXISTS "Public read room_members" ON public.room_members;
DROP POLICY IF EXISTS "Auth insert room_messages" ON public.room_messages;
DROP POLICY IF EXISTS "Public read room_messages" ON public.room_messages;

-- watch_rooms
CREATE POLICY "watch_rooms_select_public"
  ON public.watch_rooms FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "watch_rooms_insert_host"
  ON public.watch_rooms FOR INSERT
  TO authenticated
  WITH CHECK (host_id = auth.uid());

CREATE POLICY "watch_rooms_update_host"
  ON public.watch_rooms FOR UPDATE
  TO authenticated
  USING (host_id = auth.uid())
  WITH CHECK (host_id = auth.uid());

CREATE POLICY "watch_rooms_delete_host"
  ON public.watch_rooms FOR DELETE
  TO authenticated
  USING (host_id = auth.uid());

-- room_members
CREATE POLICY "room_members_select_public"
  ON public.room_members FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "room_members_insert_self"
  ON public.room_members FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "room_members_update_self_or_host"
  ON public.room_members FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.watch_rooms wr WHERE wr.id = room_id AND wr.host_id = auth.uid())
  );

CREATE POLICY "room_members_delete_self_or_host"
  ON public.room_members FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.watch_rooms wr WHERE wr.id = room_id AND wr.host_id = auth.uid())
  );

-- room_messages
CREATE POLICY "room_messages_select_public"
  ON public.room_messages FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "room_messages_insert_auth"
  ON public.room_messages FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "room_messages_delete_sender_or_host"
  ON public.room_messages FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.watch_rooms wr WHERE wr.id = room_id AND wr.host_id = auth.uid())
  );

-- 8. Record Migration
INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_rooms_backend_upgrade', now())
ON CONFLICT (version) DO NOTHING;

COMMIT;
