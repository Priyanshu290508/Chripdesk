-- ==============================================================================
-- Chirpdesk Additive Migration 003: Self-Serve Demo Workspace Support
-- SAFE & ADDITIVE: Never drops existing tables or columns. Safe to re-run.
--
-- PREREQUISITE: Run migrations/002_shop_memory_and_auth.sql first.
-- HOW TO RUN:
--   1. Open Supabase Dashboard -> SQL Editor -> New Query
--   2. Paste the entire contents of this file and click "Run"
-- ==============================================================================

ALTER TABLE public.workspaces
    ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_workspaces_is_demo ON public.workspaces(is_demo);

-- Ensure any existing non-demo workspaces explicitly default to FALSE
UPDATE public.workspaces
SET is_demo = FALSE
WHERE is_demo IS NULL;
