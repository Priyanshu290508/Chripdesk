-- ==============================================================================
-- Chirpdesk Additive Migration 002: Shop Memory, Auth Ownership, Onboarding & 24h Window
-- SAFE & ADDITIVE: Never drops existing tables or columns. Safe to re-run.
--
-- HOW TO RUN:
--   1. Open Supabase Dashboard -> SQL Editor -> New Query
--   2. Paste the entire contents of this file and click "Run"
-- ==============================================================================

-- 1. ADD NEW COLUMNS TO public.workspaces
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Other';
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS owner_name TEXT;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS maps_link TEXT;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS timings JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS policies JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'Hinglish';
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS tone TEXT DEFAULT 'friendly';
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN DEFAULT TRUE;
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS ai_fallback_message TEXT DEFAULT 'Namaste ji! Is sawal ki confirm jaankari hamare shop owner aapko thodi der me khud reply karke denge.';
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id ON public.workspaces(owner_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_phone_number_id ON public.workspaces(phone_number_id);

-- Backfill existing demo workspaces cleanly (idempotent)
UPDATE public.workspaces
SET category = COALESCE(NULLIF(category, 'Other'), 'Jeweller'),
    owner_name = COALESCE(owner_name, 'Rajesh Sharma'),
    phone = COALESCE(phone, phone_number),
    onboarding_completed = TRUE
WHERE slug = 'ws-sharma-jewellers';

UPDATE public.workspaces
SET category = COALESCE(NULLIF(category, 'Other'), 'Kirana'),
    owner_name = COALESCE(owner_name, 'Amit Gupta'),
    phone = COALESCE(phone, phone_number),
    onboarding_completed = TRUE
WHERE slug = 'ws-gupta-general';

-- 2. ADD ADDITIVE COLUMNS TO public.contacts (24h customer service window & opt-in)
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS last_customer_message_at TIMESTAMPTZ;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS opted_in BOOLEAN DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_contacts_workspace_last_msg ON public.contacts(workspace_id, last_customer_message_at DESC);

-- Backfill last_customer_message_at from existing customer messages
UPDATE public.contacts c
SET last_customer_message_at = sub.latest_msg
FROM (
    SELECT contact_id, MAX(created_at) AS latest_msg
    FROM public.messages
    WHERE sender_type = 'customer'
    GROUP BY contact_id
) sub
WHERE c.id = sub.contact_id
  AND c.last_customer_message_at IS NULL;

-- 3. ADD ADDITIVE COLUMNS TO public.broadcasts (Send Messages tracking)
ALTER TABLE public.broadcasts ADD COLUMN IF NOT EXISTS message_text TEXT;
ALTER TABLE public.broadcasts ADD COLUMN IF NOT EXISTS eligible_count INTEGER DEFAULT 0;
ALTER TABLE public.broadcasts ADD COLUMN IF NOT EXISTS skipped_count INTEGER DEFAULT 0;
ALTER TABLE public.broadcasts ADD COLUMN IF NOT EXISTS results JSONB DEFAULT '[]'::jsonb;

-- 4. CREATE public.shop_memory_items (Grounded AI Memory Store)
CREATE TABLE IF NOT EXISTS public.shop_memory_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('profile', 'product', 'faq', 'policy', 'rate', 'note')),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    meta JSONB DEFAULT '{}'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shop_memory_ws_active ON public.shop_memory_items(workspace_id, is_active, type);

ALTER TABLE public.shop_memory_items ENABLE ROW LEVEL SECURITY;

-- Ensure RLS is enabled on all tables with workspace_id
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_metrics ENABLE ROW LEVEL SECURITY;

-- 5. UPDATE ROW LEVEL SECURITY POLICIES TIED TO workspace.owner_id
CREATE OR REPLACE FUNCTION public.check_user_in_workspace(ws_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = ws_id
        AND w.owner_id = auth.uid()
    ) OR EXISTS (
        SELECT 1 FROM public.workspace_members wm
        WHERE wm.workspace_id = ws_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = TRUE
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Allow authenticated owners to create and manage their own workspace
DROP POLICY IF EXISTS "Owners can insert their own workspace" ON public.workspaces;
CREATE POLICY "Owners can insert their own workspace"
    ON public.workspaces FOR INSERT
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "Users can access their member workspaces" ON public.workspaces;
CREATE POLICY "Users can access their member workspaces"
    ON public.workspaces FOR ALL
    USING (owner_id = auth.uid() OR public.check_user_in_workspace(id))
    WITH CHECK (owner_id = auth.uid() OR public.check_user_in_workspace(id));

DROP POLICY IF EXISTS "Shop memory scoped by workspace owner" ON public.shop_memory_items;
CREATE POLICY "Shop memory scoped by workspace owner"
    ON public.shop_memory_items FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.workspaces w
            WHERE w.id = shop_memory_items.workspace_id
              AND (w.owner_id = auth.uid() OR public.check_user_in_workspace(w.id))
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.workspaces w
            WHERE w.id = shop_memory_items.workspace_id
              AND (w.owner_id = auth.uid() OR public.check_user_in_workspace(w.id))
        )
    );

-- 6. AUTO-CREATE ONE WORKSPACE ON NEW USER SIGNUP (auth.users TRIGGER)
CREATE OR REPLACE FUNCTION public.handle_new_chirpdesk_user()
RETURNS TRIGGER AS $$
DECLARE
    new_ws_id UUID := uuid_generate_v4();
    shop_label TEXT;
    owner_label TEXT;
    slug_val TEXT;
BEGIN
    owner_label := COALESCE(NULLIF(NEW.raw_user_meta_data->>'owner_name', ''), split_part(NEW.email, '@', 1));
    shop_label := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name', ''), owner_label || '''s Shop');
    slug_val := 'ws-' || substr(replace(NEW.id::text, '-', ''), 1, 12);

    -- Only insert if user doesn't already own a workspace
    IF NOT EXISTS (SELECT 1 FROM public.workspaces WHERE owner_id = NEW.id) THEN
        INSERT INTO public.workspaces (
            id, slug, name, owner_id, owner_name, phone_number, phone, category, onboarding_completed, ai_enabled
        ) VALUES (
            new_ws_id, slug_val, shop_label, NEW.id, owner_label, '', '', 'Other', FALSE, TRUE
        );

        INSERT INTO public.workspace_members (workspace_id, user_id, email, full_name, role, is_active)
        VALUES (new_ws_id, NEW.id, COALESCE(NEW.email, ''), owner_label, 'owner', TRUE);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created_chirpdesk ON auth.users;
CREATE TRIGGER on_auth_user_created_chirpdesk
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_chirpdesk_user();

-- 7. ADD NEW TABLES TO SUPABASE REALTIME PUBLICATION
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'shop_memory_items'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_memory_items;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'broadcasts'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.broadcasts;
    END IF;
END $$;
