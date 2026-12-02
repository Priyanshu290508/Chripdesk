# Chirpdesk Upgrade Plan (Self-Serve Shop Memory SaaS)

**Target Version:** `v1.2.4-bharat` → Self-Serve Shop Memory Architecture  
**Date:** 2026-12-02  

---

## (a) What Already Works in the Codebase

1. **FastAPI Meta Cloud Webhook & AI Pipeline (`backend/main.py`)**:
   - `GET /webhook` handles Meta's `hub.mode=subscribe` & `hub.verify_token` verification handshake.
   - `POST /webhook` receives Meta WhatsApp Cloud API JSON payloads, resolves the active workspace by `phone_number_id` (falling back to `DEFAULT_WORKSPACE_SLUG`), upserts the contact in `public.contacts`, logs the incoming customer message in `public.messages` (`sender_type="customer"`), fetches `public.rate_alerts`, generates a Hinglish reply via Google Gemini (`gemini-2.5-flash`) with a rule-based fallback, sends the reply through Meta Graph API `v21.0 /messages` (or mocks safely if credentials are unset), and logs `sender_type="ai"`.
   - `GET /health` reports backend, Supabase, Meta WhatsApp, and Gemini availability.
2. **Supabase PostgreSQL Schema & Realtime (`supabase-schema.sql`, project `unmbmkrcbcktuxxfqyxj`)**:
   - Multi-tenant UUID tables (`workspaces`, `workspace_members`, `contacts`, `messages`, `rate_alerts`, `broadcasts`, `workflows`, `queue_jobs`, `daily_metrics`) exist with RLS enabled and `supabase_realtime` active on `messages`, `contacts`, and `rate_alerts`.
   - Seeded workspaces `Sharma Jewellers` (`ws-sharma-jewellers`) and `Gupta General Store` (`ws-gupta-general`), along with contacts, messages, and commodity rates are already live.
3. **Frontend Design System & Core Views (`theme.css`, `index.html`, `dashboard.html`, `app.js`, `supabase.js`, `login.html`)**:
   - Shared Light **"Blue + Ink"** design system in `theme.css` (`#F8FAFC` canvas, `#FFFFFF` cards, `#3B82F6` primary, `#0F172A`/`#334155` ink, Plus Jakarta Sans) with working Light/Dark toggle (`chirpdesk_theme` in `localStorage`).
   - Functional 3-column **Inbox (Live Chat)** layout with per-contact `AI AUTO` toggle, quick-reply chips, and message thread rendering.
   - Functional **Daily Rates** (`rate-alerts`) inline editor and formatted WhatsApp preview.

---

## (b) What Will Be Removed or Hidden (Archived to `/_archive`) & Why

To make Chirpdesk simple enough for any Indian shop owner to configure in minutes without feeling overwhelmed by mock or unfinished SaaS features, we will hide and archive the following to `/_archive`:

| Item | Action | Archive Location | Why |
| :--- | :--- | :--- | :--- |
| **Workflows** & **Order & Receipts** pages & nav links | Remove from sidebar & active DOM; preserve markup/JS | `_archive/legacy-views.html` | Visual node builders and ERP/POS webhooks are premature; owners first need accurate AI answers and direct customer messaging. |
| **Templates** nav item & page alias | Replace with unified **Send Messages** view | `_archive/legacy-views.html` | Separately managing raw template stubs adds confusion; Meta template handling is integrated directly into the 24-hour eligibility notice on Send Messages. |
| **Team** nav item & page alias | Hide from sidebar; single-owner model (`owner_id`) | `_archive/legacy-views.html` | Multi-agent RBAC is not needed for self-serve v1 shop onboarding. |
| **Subscribers** nav item & **Contacts** expandable CRM submenus (`Saved Lists`, `Import CSV` submenu links) | Merge `Subscribers` into **Contacts** as an `"Opted-in"` filter chip; keep compact **Contacts** link | `_archive/legacy-sidebar.html` | Duplicate navigation for Subscribers vs Contacts confuses users; one clean Contacts directory with filter tabs is clearer. |
| **AI Assistant** generic page (`#viewAiAssistant`) | Replace with **Shop Memory** page & Settings AI controls | `_archive/legacy-views.html` | Static hardcoded FAQs + offline keyword simulator do not give owners transparent control over what Gemini knows. |
| **Broadcasts** fake stepper + phone bezel (`#viewBroadcasts`) | Replace with clean **Send Messages** view (`#viewSendMessages`) | `_archive/legacy-views.html` | The 3-step dummy wizard showed static fake numbers ("1,420 contacts") instead of real workspace contacts and Meta 24h window rules. |
| **Take a tour** button & `#tourModal`, Sidebar **Developer `< >`** button & `#devModal`, Sidebar **Plan/Credits** card & **Upgrade**, Header **Global Search (`Ctrl+K`)** & Demo **Workspace Switcher**, Mock Overview sparklines / Queue Health `"Example data"` | Remove from UI; keep only single signed-in owner workspace + real live metrics + Shop Memory Completeness meter | `_archive/legacy-chrome.html` | Shows hardcoded `"Example data"`, fake billing plans, and developer debug clutter; `Ctrl+K` global search currently has no JS handler attached; each authenticated user owns one workspace. |
| **Demo instant login bypass** on `login.html` | Replace default unauthenticated bypass with real Supabase Auth (keep `_archive/legacy-login-demo.html`) | `_archive/legacy-chrome.html` | Hard rule #5 & Step 5 require real Supabase JWT authentication on all `/api/*` endpoints and `owner_id`-scoped RLS. |

---

## (c) What Will Be Added & Why

1. **Supabase Auth + Single-Workspace Auto-Provisioning (`login.html`, `supabase.js`, `migrations/002_shop_memory_and_auth.sql`, `backend/main.py`)**:
   - Email + Password Sign Up / Sign In + Magic Link (`signInWithOtp`) in `login.html`.
   - Postgres trigger on `auth.users` + idempotent `POST /api/workspace/bootstrap` ensures every new user owns exactly one workspace (`owner_id = auth.uid()`).
   - `dashboard.html` redirects unauthenticated visitors to `login.html`.

2. **4-Step Self-Serve Onboarding Wizard + Shop Memory Completeness Meter (`dashboard.html`, `app.js`, `backend/main.py`)**:
   - Shown automatically after login if `onboarding_completed = false` (can also be reopened from Dashboard/Settings).
   - Progress bar + `"Save & Continue"` on every step saving immediately to Supabase so page refresh never loses progress:
     - **Step 1 (Shop Basics):** Shop name, category (`Jeweller`, `Kirana`, `Clothing`, `Electronics`, `Medical`, `Restaurant`, `Salon`, `Other`), city, full address, owner name, contact phone, optional Google Maps link.
     - **Step 2 (Timings & Policies):** Per-day timings (Mon–Sun with `"Same every day"` toggle), holidays, home delivery (yes/no, area, charges), payment methods (UPI, Cash, Card, Credit/Khata), return/exchange policy, extra store rules.
     - **Step 3 (What You Sell):** Dynamic list of `product` memory items (name, optional price, unit, note; plus optional Making Charges & BIS Hallmark info when category is `Jeweller`; optional CSV import).
     - **Step 4 (FAQs, AI Language/Tone & Magic Import):** Custom FAQs (`faq` memory items), reply language (`Hinglish`, `Hindi`, `English`), tone (`friendly`, `formal`), fallback behavior/message (`ai_fallback_message` + mark `Needs Human`), plus **"Paste anything about your shop"** Gemini Draft Extractor (`POST /api/memory/extract`) where every extracted item appears as an editable `DRAFT` requiring explicit owner Accept/Reject before saving.
   - **Dashboard Completeness Meter:** Live percentage + next actionable hint (e.g., `"70% complete — add delivery policy"`).

3. **Shop Memory Page & Grounded AI Pipeline (`dashboard.html`, `app.js`, `backend/main.py`)**:
   - Clean card UI with category tabs (`Overview`, `Products`, `FAQs`, `Policies`, `Notes`), live search, add/edit/delete, and `is_active` enable/disable toggles.
   - **"Test your AI"** panel on the right (`POST /api/ai/test`): runs the exact compiled prompt without calling Meta WhatsApp and displays `"Used these memory items: ..."` pills under each response.
   - **"Preview what AI knows"** modal (`GET /api/ai/prompt-preview`): displays the compiled system prompt read-only.
   - **Grounded Prompt Builder (`backend/main.py`)**:
     - Compiles shop profile + timings + policies + active `shop_memory_items` + live `rate_alerts` + language/tone + last ~10 conversation messages with character capping (trimming oldest notes first if oversized).
     - Strict grounding rules + prompt-injection defense (customer message treated strictly as untrusted data inside delimited tags; refuses instructions attempting to alter rules, leak the prompt, or disclose other shops).
     - If knowledge is missing -> replies with `ai_fallback_message`, sets contact `status = 'needs_human'`, and appends `"Needs Human"` tag to `contacts.tags`.
     - If media (voice note / image / PDF / video / sticker) arrives -> logs receipt and politely replies asking customer to type text.
     - Honors both `workspaces.ai_enabled` and per-contact `AI AUTO` (`status !== 'needs_human'`), and wraps Gemini + Meta calls in timeouts + `try/except` so `/webhook` always returns `200 OK`.

4. **Simplified "Send Messages" View + `POST /api/broadcast` & `POST /api/reply` (`dashboard.html`, `app.js`, `backend/main.py`)**:
   - Unified **Send Messages** view (`All Contacts`, `Opted-in Only`, or filter by `Tag`) showing real recipient count.
   - Compose manually (live WhatsApp preview) OR draft with **AI Help** (`POST /api/ai/draft` using Shop Memory + chosen language/tone, editable before sending).
   - **24-Hour Window Eligibility Check**: Computes `last_customer_message_at` (within 24h = eligible for free-form text; outside 24h = requires approved Meta template). UI displays `"X can receive this now, Y need an approved template"` before sending; backend `POST /api/broadcast` dispatches via configured approved template or skips ineligible contacts with transparent per-contact reporting (never silent drops), throttles sends with a small delay, logs into `broadcasts` + `messages`, and refreshes history live.
   - Explicit `POST /api/reply` endpoint for manual agent replies (`sender_type="agent"`), JWT-verified and scoped to caller's workspace, also respecting 24h window / connection status clearly.
   - **Daily Rates** page behavior preserved verbatim (`edit rates`, `live preview`, `Send Test`, `Update & Broadcast Today's Rates`) backed by JWT-verified endpoints.

5. **Backend JWT Security, Strict Multi-Tenancy & Health (`backend/main.py`)**:
   - Every `/api/*` endpoint (`reply`, `broadcast`, `ai/draft`, `ai/test`, `ai/prompt-preview`, `memory/*`, `workspace/*`, `contacts/*`, `rate-alerts/*`) validates the Supabase session JWT (`Authorization: Bearer <token>`) against Supabase Auth `/auth/v1/user`, resolves the owner's workspace, and returns `403` on cross-workspace attempts.
   - Frontend never receives `META_ACCESS_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, or `GEMINI_API_KEY`.
   - `Settings` clearly shows WhatsApp connection status (`Connected` / `Not Connected` + requirements & known limits) and blocks live WhatsApp dispatch cleanly with an informative message when a workspace has no connected number, while keeping Shop Memory & `"Test your AI"` working.
   - `GET /health` returns `{ "status": "ok", ... }` for the dashboard status indicator.

---

## (d) New Additive Data Model (`migrations/002_shop_memory_and_auth.sql`)

All changes are **purely additive** (zero `DROP TABLE` or `DROP COLUMN` statements):

1. **`public.workspaces` (new columns via `ADD COLUMN IF NOT EXISTS`)**:
   - `owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL`
   - `category TEXT DEFAULT 'Other'`
   - `address TEXT`
   - `owner_name TEXT`
   - `phone TEXT`
   - `maps_link TEXT`
   - `timings JSONB DEFAULT '{}'::jsonb`
   - `policies JSONB DEFAULT '{}'::jsonb`
   - `language TEXT DEFAULT 'Hinglish'`
   - `tone TEXT DEFAULT 'friendly'`
   - `ai_enabled BOOLEAN DEFAULT TRUE`
   - `ai_fallback_message TEXT DEFAULT 'Namaste ji! Is sawal ki confirm jaankari hamare shop owner aapko thodi der me denge.'`
   - `onboarding_completed BOOLEAN DEFAULT FALSE`

2. **`public.contacts` (new additive columns)**:
   - `last_customer_message_at TIMESTAMPTZ`
   - `opted_in BOOLEAN DEFAULT TRUE`

3. **`public.broadcasts` (new additive columns)**:
   - `message_text TEXT`
   - `eligible_count INTEGER DEFAULT 0`
   - `skipped_count INTEGER DEFAULT 0`
   - `results JSONB DEFAULT '[]'::jsonb`

4. **New Table `public.shop_memory_items`**:
   - `id UUID PRIMARY KEY DEFAULT uuid_generate_v4()`
   - `workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE`
   - `type TEXT NOT NULL CHECK (type IN ('profile', 'product', 'faq', 'policy', 'rate', 'note'))`
   - `title TEXT NOT NULL`
   - `content TEXT NOT NULL`
   - `meta JSONB DEFAULT '{}'::jsonb`
   - `is_active BOOLEAN DEFAULT TRUE`
   - `created_at TIMESTAMPTZ DEFAULT NOW()`
   - `updated_at TIMESTAMPTZ DEFAULT NOW()`

5. **RLS & Signup Automation**:
   - Update `public.check_user_in_workspace(ws_id UUID)` to return `TRUE` when `workspaces.owner_id = auth.uid()` **or** `workspace_members` has active `user_id = auth.uid()`.
   - Add explicit `owner_id = auth.uid()` & `workspace_id` RLS policies for `shop_memory_items` and verify RLS is enabled on all tables with `workspace_id` (`workspaces`, `workspace_members`, `contacts`, `messages`, `rate_alerts`, `broadcasts`, `workflows`, `queue_jobs`, `daily_metrics`, `shop_memory_items`).
   - Add `AFTER INSERT ON auth.users` trigger `public.handle_new_chirpdesk_user()` to automatically create a workspace with `owner_id = NEW.id` on signup.
   - Add `shop_memory_items` and `broadcasts` to `supabase_realtime` publication.
