# Chirpdesk — Multi-Tenant WhatsApp AI CRM & Automation SaaS

![Python](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square&logo=fastapi)
![Gemini AI](https://img.shields.io/badge/AI-Gemini%202.5%20Flash-4285F4?style=flat-square&logo=google)
![Supabase](https://img.shields.io/badge/Database-Supabase%20Realtime-3ECF8E?style=flat-square&logo=supabase)
![WhatsApp Cloud API](https://img.shields.io/badge/Messaging-Meta%20Cloud%20API-25D366?style=flat-square&logo=whatsapp)
![Tailwind CSS](https://img.shields.io/badge/UI-Modern%20Minimal%20Dashboard-3B82F6?style=flat-square&logo=tailwindcss)

**Chirpdesk** is a full-stack, multi-tenant **WhatsApp AI Customer Support & CRM SaaS platform** built directly on top of the **Meta WhatsApp Cloud API**, **Python FastAPI**, **Google Gemini (`gemini-2.5-flash`)**, and **Supabase**. 

Instead of relying on rigid third-party no-code bot builders, Chirpdesk implements a custom webhook engine, real-time database synchronization, and workspace-isolated AI agents so businesses can automate customer replies in natural English and Hinglish while retaining full human takeover control.

---

## Key Features (What Chirpdesk Can Do)

* **Self-Serve 4-Step Shop Onboarding & Auth:** Any shop owner signs up with Supabase Auth, completes onboarding once (shop profile, timings, delivery/returns/payments, initial products & FAQs), and gets an isolated single-owner workspace (`owner_id`).
* **Shop Memory + Gemini Draft Extractor:** Store structured Products, FAQs, Policies, and Notes. Paste raw WhatsApp/brochure text to generate reviewable `DRAFT` cards (never auto-saved without confirmation) and verify answers live inside **"Test Your AI"** before going live.
* **AI-Powered Auto-Replies (`gemini-2.5-flash`):** Answers incoming WhatsApp queries strictly using the active shop's Shop Memory & Daily Rates; triggers configurable owner fallback + `Needs Human` flag when facts are missing, blocks prompt-injection tricks, and replies politely in text to unsupported audio/image/PDF media.
* **Live Inbox with Human Takeover:** Fixed flexbox workspace with `24h Window Open / Closed` indicator, per-contact `AI AUTO` toggle, customer notes/tags, and manual agent replies (`POST /api/reply`) updated via **Supabase Realtime**.
* **Send Messages & 24-Hour Meta Compliance:** AI-assisted broadcast drafting (`Draft with AI`) and live 24-hour customer service window checks (`POST /api/broadcast/eligibility`), requiring approved Meta templates outside 24 hours.
* **Daily Rates (`rate_alerts`):** Real-time bullion, grocery, or service rates synced automatically into AI answers and broadcastable in one click.
* **Contacts CRM & CSV Import:** Filter `All`, `Opted-in`, or `Needs Human` contacts, toggle opt-in status, or bulk import `.csv` customer lists.

---

## How It Works (End-to-End Architecture)

When a customer sends a WhatsApp message to the connected business number, Chirpdesk executes the following real-time pipeline:

```text
+-----------------+       HTTPS Webhook        +----------------------+
|  WhatsApp User  | -------------------------> | Meta WhatsApp Cloud  |
+-----------------+                            |   API (Graph v21.0)  |
        ^                                      +----------+-----------+
        |                                                 |
        | Outbound Reply                       POST /webhook (JSON)
        | (Graph API)                                     |
        |                                                 v
+-------+---------+                            +----------------------+
| Meta Cloud API  | <------------------------- |  Cloudflare Tunnel   |
+-----------------+                            |  (Public HTTPS URL)  |
                                               +----------+-----------+
                                                          |
                                                          v
+-----------------+    Realtime WebSocket      +----------------------+
|    Chirpdesk    | <------------------------- |   Python FastAPI     |
| Modern Minimal  |                            |   Backend (:8000)    |
+-----------------+                            +----+------------+----+
                                                    |            |
                                     Generate Reply |            | Log Chat
                                                    v            v
                                               +---------+  +---------+
                                               | Gemini  |  |Supabase |
                                               |2.5 Flash|  |Postgres |
                                               +---------+  +---------+
```

1. **Webhook Ingestion:** Meta Cloud API pushes an incoming message event (`POST /webhook`) through a secure HTTPS tunnel (**Cloudflare Tunnel** in local dev) to the **FastAPI** server.
2. **Contact & Workspace Resolution:** FastAPI maps the incoming payload to the active workspace (e.g., `ws-sharma-jewellers`), finds or creates the sender in the Supabase `contacts` table, and stores the message with `sender_type = "customer"`.
3. **AI Response Generation:** FastAPI sends the customer's query along with the workspace's business context to **Google Gemini (`gemini-2.5-flash`)** to generate a concise, helpful reply.
4. **WhatsApp Dispatch & Logging:** FastAPI sends the generated reply back to the user via the **Meta Graph API** (`/messages` endpoint) and logs it in Supabase with `sender_type = "ai"`.
5. **Live Dashboard Update:** **Supabase Realtime** broadcasts the new database rows immediately to the **Modern Minimal Frontend**, updating the Live Team Inbox in real time.

---

## Tech Stack & How Each Tool Is Used

| Layer | Technology | Role in Chirpdesk |
| :--- | :--- | :--- |
| **Frontend UI** | HTML5, Tailwind CSS, Vanilla JS | Clean **Modern Minimal** multi-tenant dashboard with 4 core views: Live Inbox, Contacts, Broadcast Campaigns, and Settings. |
| **Backend Server** | Python, FastAPI, Uvicorn | Handles Meta webhook verification (`GET /webhook`), incoming message processing (`POST /webhook`), AI orchestration, and Graph API calls. |
| **AI Engine** | Google Gemini (`gemini-2.5-flash`) | Generates fast, context-aware customer support replies in Hinglish and English via the Google AI Studio API. |
| **Database & Realtime** | Supabase (PostgreSQL) | Stores multi-tenant data across a 9-table UUID schema (`workspaces`, `contacts`, `messages`, `campaigns`, etc.) with Realtime enabled on `messages`. |
| **Messaging API** | Meta WhatsApp Cloud API | Connects the WhatsApp Business Account (WABA) and business phone number for two-way messaging and template broadcasts. |
| **Public Tunneling** | Cloudflare Tunnel (`cloudflared`) | Exposes local `http://localhost:8000` over a stable public HTTPS URL so Meta servers can deliver live webhook events during development. |

---

## Project Structure

```text
chripdesk/
├── index.html                           # Blue + Ink marketing landing page
├── login.html                           # Supabase Auth login, shop sign-up & magic link
├── dashboard.html                       # Clean 7-tab app shell + 4-step Onboarding Wizard
├── theme.css                            # Preserved Light "Blue + Ink" & Dark mode design tokens
├── app.js                               # Frontend controller wired to FastAPI & Supabase Realtime
├── supabase.js                          # Supabase Auth client, JWT FastAPI caller & Realtime bus
├── supabase-schema.sql                  # Base PostgreSQL UUID schema & RLS policies
├── migrations/
│   ├── 002_shop_memory_and_auth.sql     # Additive Shop Memory, owner_id & 24h window migration
│   └── 003_demo_mode.sql                # Additive workspaces.is_demo column & index
├── _archive/                            # Archived legacy views/chrome (nothing deleted)
├── CHANGELOG.md                         # Simple Hinglish guide to all changes & test steps
└── backend/
    ├── main.py                          # FastAPI app: Meta webhooks, Auth, Demo, Shop Memory, AI
    ├── seed_demo.py                     # Idempotent Demo User & Sharma Jewellers (Demo) seeder
    ├── requirements.txt                 # FastAPI, google-genai, httpx, python-dotenv
    └── .env.example                     # Environment variables template (incl. DEMO_PASSWORD)
```

---

## Local Setup & Installation

### 1. Clone the Repository
```bash
git clone https://github.com/Priyanshu290508/Chripdesk.git
cd Chripdesk
```

### 2. Configure Supabase Database (Required Migrations)
1. Open your project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor → New Query** and run `supabase-schema.sql` (if setting up a fresh project).
3. Next, run `migrations/002_shop_memory_and_auth.sql` in **SQL Editor → New Query** to add `shop_memory_items`, `workspaces.owner_id`, `contacts.last_customer_message_at`, `contacts.opted_in`, RLS policies, and the auth signup trigger.
4. Next, run `migrations/003_demo_mode.sql` in **SQL Editor → New Query** to add `workspaces.is_demo` (`BOOLEAN DEFAULT FALSE`).
5. Confirm in `GET /health` that `"migration_ready": true`.

### 3. Setup Backend Environment
Create a `backend/.env` file using [`backend/.env.example`](backend/.env.example) as a reference (add `DEMO_PASSWORD` to enable the public `"Try live demo"` button):
```env
META_ACCESS_TOKEN=your_meta_system_user_access_token_here
META_PHONE_NUMBER_ID=your_meta_phone_number_id_here
META_VERIFY_TOKEN=chirpdesk123

SUPABASE_URL=https://unmbmkrcbcktuxxfqyxj.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here

GEMINI_API_KEY=your_google_ai_studio_api_key_here
GEMINI_MODEL=gemini-2.5-flash

PORT=8000
HOST=0.0.0.0
DEFAULT_WORKSPACE_SLUG=ws-sharma-jewellers
DEMO_PASSWORD=choose_a_strong_demo_password_here
```

### 3B. Seed & Reset the Interactive Demo Workspace (`Sharma Jewellers (Demo)`)
Run the idempotent seeder anytime after running migrations `002` and `003`:
```bash
cd backend
python seed_demo.py
```
* **What it creates/resets:** Supabase user `demo@chirpdesk.in` (using `DEMO_PASSWORD` from `backend/.env`) + `"Sharma Jewellers (Demo)"` (`is_demo = true`, Jaipur) + 24 Shop Memory facts + 4 Daily Rates + 12 reserved test contacts (`+91 90000 00001`..`00012`) + 5 Hinglish chats + 3 broadcasts.
* **Demo Guardrails:** Demo mode NEVER calls Meta Graph API (outbound sends show `Demo: not actually sent`), enforces 20 AI calls/hour per user, blocks credential/name/email/password/deletion changes, and ignores incoming live webhooks.
* **Resetting:** Re-run `python backend/seed_demo.py`, click **"Reset demo data"** in the top banner, log out of the demo account (`POST /api/demo/logout-reset`), or rely on the FastAPI nightly auto-reset loop.

### 4. Start Backend (Port 8000) & Frontend (Port 8080)
```bash
# Terminal 1 — FastAPI Backend
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000

# Terminal 2 — Static Frontend (from project root)
python -m http.server 8080
```
Open `http://localhost:8080/login.html` (or configure `<meta name="chirpdesk-api-base" content="https://your-render-backend.onrender.com">` in production builds).

### 5. Expose Webhook via Cloudflare Tunnel & Connect Meta
1. Start a public HTTPS tunnel pointing to port `8000`:
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
2. Copy the generated `https://<random-subdomain>.trycloudflare.com/webhook`.
3. In the **Meta Developer Portal** (`WhatsApp -> Configuration -> Webhooks`):
   * **Callback URL:** `https://<random-subdomain>.trycloudflare.com/webhook`
   * **Verify Token:** Same value as `META_VERIFY_TOKEN` in `backend/.env`
   * Click **Verify and save**, then subscribe to **`messages`**.
4. Subscribe your WhatsApp Business Account (WABA) to your app:
   ```bash
   curl -X POST "https://graph.facebook.com/v21.0/<WABA_ID>/subscribed_apps" \
     -H "Authorization: Bearer <META_ACCESS_TOKEN>"
   ```

### 6. Deploy Backend to Render (Production)
1. Push repository to GitHub (never commit `backend/.env`).
2. Create a **Web Service** on Render pointing to directory `backend`:
   * **Build Command:** `pip install -r requirements.txt`
   * **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Add all variables from `backend/.env.example` under Render **Environment Variables**.
4. Point Meta Webhook Callback URL to `https://<your-service>.onrender.com/webhook`.

---

## Author

Built by **Priyanshu** ([@Priyanshu290508](https://github.com/Priyanshu290508))
