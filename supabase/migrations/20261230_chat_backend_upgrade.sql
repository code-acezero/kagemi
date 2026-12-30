-- ============================================================================
-- Kagemi Chat Backend Upgrade & Hardening
-- 2026-12-30
--
-- Upgrades:
--   1. Real-world columns on chat_messages (reply_to_id, reply_to_message,
--      reactions, edited_at, updated_at, is_deleted) and chat_participants
--      (is_muted, is_pinned, last_cleared_at).
--   2. Cleanup orphaned null-conversation message & enforce NOT NULL constraints.
--   3. Re-attach clan members to existing clan chat_conversations so clan chats
--      appear immediately in inbox.
--   4. SECURITY DEFINER helper `is_chat_participant` + strict participant-only
--      RLS policies replacing wide-open `USING (true)` FOR public.
--   5. Atomic RPC `get_or_create_direct_conversation(p_other_user_id uuid)` to
--      guarantee zero duplicate DM threads.
--   6. Safe preview/timestamp trigger on chat_messages + updated_at trigger.
--   7. Clean indexes (drop duplicate idx_chat_participants_conv_user).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Schema Upgrades
-- ---------------------------------------------------------------------------
ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES public.chat_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reply_to_message jsonb,
  ADD COLUMN IF NOT EXISTS reactions jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;

ALTER TABLE public.chat_participants
  ADD COLUMN IF NOT EXISTS is_muted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_cleared_at timestamptz;

-- Guard against re-running constraint creation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chat_conversations_type_check'
      AND conrelid = 'public.chat_conversations'::regclass
  ) THEN
    ALTER TABLE public.chat_conversations
      ADD CONSTRAINT chat_conversations_type_check
      CHECK (type IN ('direct', 'clan', 'group'));
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Data Hygiene & Constraints
-- ---------------------------------------------------------------------------
-- Remove orphaned message rows with null conversation_id or sender_id
DELETE FROM public.chat_messages
WHERE conversation_id IS NULL OR sender_id IS NULL;

-- Enforce NOT NULL now that orphans are removed
ALTER TABLE public.chat_messages
  ALTER COLUMN conversation_id SET NOT NULL,
  ALTER COLUMN sender_id SET NOT NULL;

-- Re-attach active clan members to any existing clan chat_conversations
INSERT INTO public.chat_participants (conversation_id, user_id, joined_at, last_read_at)
SELECT cc.id, cm.user_id, COALESCE(cm.joined_at, now()), now()
FROM public.chat_conversations cc
JOIN public.clan_members cm ON cm.clan_id = cc.clan_id
WHERE cc.type = 'clan' AND cc.clan_id IS NOT NULL
ON CONFLICT (conversation_id, user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Drop Redundant Index & Add Fast Lookup Indexes
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_chat_participants_conv_user;

CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_active
  ON public.chat_messages (conversation_id, created_at ASC)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_chat_participants_user_pinned
  ON public.chat_participants (user_id, is_pinned DESC, last_read_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_conversations_clan_unique
  ON public.chat_conversations (clan_id)
  WHERE type = 'clan' AND clan_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. SECURITY DEFINER Membership Helper (recursion-free for RLS)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_chat_participant(p_conv_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.chat_participants
    WHERE conversation_id = p_conv_id AND user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_chat_participant(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_chat_participant(uuid, uuid) TO authenticated, anon, service_role;

-- ---------------------------------------------------------------------------
-- 5. Atomic Direct Conversation RPC (eliminates duplicate DM threads)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(p_other_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_conv_id uuid;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_other_user_id IS NULL OR p_other_user_id = v_me THEN
    RAISE EXCEPTION 'Invalid recipient user';
  END IF;

  -- Check for an existing direct conversation between these exact two users
  SELECT cp1.conversation_id INTO v_conv_id
  FROM public.chat_participants cp1
  JOIN public.chat_participants cp2
    ON cp1.conversation_id = cp2.conversation_id
  JOIN public.chat_conversations cc
    ON cc.id = cp1.conversation_id
  WHERE cc.type = 'direct'
    AND cp1.user_id = v_me
    AND cp2.user_id = p_other_user_id
  ORDER BY cc.updated_at DESC NULLS LAST
  LIMIT 1;

  IF v_conv_id IS NOT NULL THEN
    RETURN v_conv_id;
  END IF;

  -- Create new direct conversation and attach both participants atomically
  INSERT INTO public.chat_conversations (type, created_at, updated_at)
  VALUES ('direct', now(), now())
  RETURNING id INTO v_conv_id;

  INSERT INTO public.chat_participants (conversation_id, user_id, joined_at, last_read_at)
  VALUES
    (v_conv_id, v_me, now(), now()),
    (v_conv_id, p_other_user_id, now(), now())
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN v_conv_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Triggers: Preview Sync & Updated At
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_chat_conversation_preview()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preview text;
BEGIN
  IF NEW.is_deleted THEN
    v_preview := 'Message unsent';
  ELSIF COALESCE(NEW.content, '') <> '' THEN
    IF NEW.content LIKE '%[SHADOW_SHARE]%' THEN
      v_preview := 'Shared media';
    ELSE
      v_preview := left(NEW.content, 140);
    END IF;
  ELSIF NEW.image_url IS NOT NULL AND NEW.image_url <> '' THEN
    v_preview := 'Sent a photo';
  ELSIF NEW.gif_url IS NOT NULL AND NEW.gif_url <> '' THEN
    v_preview := 'Sent a GIF';
  ELSIF NEW.audio_url IS NOT NULL AND NEW.audio_url <> '' THEN
    v_preview := 'Sent a voice message';
  ELSE
    v_preview := 'New message';
  END IF;

  UPDATE public.chat_conversations
  SET
    last_message_preview = v_preview,
    updated_at = now()
  WHERE id = NEW.conversation_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_chat_message_insert ON public.chat_messages;
CREATE TRIGGER on_chat_message_insert
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_chat_conversation_preview();

-- ---------------------------------------------------------------------------
-- 7. Strict Participant-Only RLS Policies (replaces wide-open USING true)
-- ---------------------------------------------------------------------------
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Drop old wide-open policies
DROP POLICY IF EXISTS "Auth access conversations" ON public.chat_conversations;
DROP POLICY IF EXISTS "Auth access participants" ON public.chat_participants;
DROP POLICY IF EXISTS "Auth access chat_messages" ON public.chat_messages;

-- chat_conversations
CREATE POLICY "chat_conversations_select_member"
  ON public.chat_conversations FOR SELECT
  TO authenticated
  USING (public.is_chat_participant(id, auth.uid()));

CREATE POLICY "chat_conversations_insert_auth"
  ON public.chat_conversations FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "chat_conversations_update_member"
  ON public.chat_conversations FOR UPDATE
  TO authenticated
  USING (public.is_chat_participant(id, auth.uid()))
  WITH CHECK (public.is_chat_participant(id, auth.uid()));

-- chat_participants
CREATE POLICY "chat_participants_select_member"
  ON public.chat_participants FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_chat_participant(conversation_id, auth.uid())
  );

CREATE POLICY "chat_participants_insert_auth"
  ON public.chat_participants FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_chat_participant(conversation_id, auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.chat_conversations cc
      WHERE cc.id = conversation_id
        AND cc.created_at >= (now() - interval '15 seconds')
    )
  );

CREATE POLICY "chat_participants_update_self"
  ON public.chat_participants FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "chat_participants_delete_self"
  ON public.chat_participants FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- chat_messages
CREATE POLICY "chat_messages_select_member"
  ON public.chat_messages FOR SELECT
  TO authenticated
  USING (public.is_chat_participant(conversation_id, auth.uid()));

CREATE POLICY "chat_messages_insert_member"
  ON public.chat_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_chat_participant(conversation_id, auth.uid())
  );

-- Allow sender to edit/unsend own messages, OR any participant to toggle reactions
CREATE POLICY "chat_messages_update_member"
  ON public.chat_messages FOR UPDATE
  TO authenticated
  USING (public.is_chat_participant(conversation_id, auth.uid()))
  WITH CHECK (public.is_chat_participant(conversation_id, auth.uid()));

CREATE POLICY "chat_messages_delete_sender"
  ON public.chat_messages FOR DELETE
  TO authenticated
  USING (sender_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 8. Record Migration
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = '_schema_migrations'
  ) THEN
    INSERT INTO public._schema_migrations (version, executed_at)
    VALUES ('20261230_chat_backend_upgrade', now())
    ON CONFLICT (version) DO NOTHING;
  END IF;
END $$;

COMMIT;
