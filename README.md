# Chirpdesk

**WhatsApp AI and business automation for local shops in India.**

**Live Frontend:** https://chirpdesk-indol.vercel.app | **Live Backend:** https://chripdesk.onrender.com (health check: `/health`)

Chirpdesk lets any shop owner sign up, describe their shop once, and let an AI answer customer WhatsApp messages in Hindi, Hinglish or English using that shop's own details. Staff can watch every chat live on a web dashboard and take over manually whenever they want.

Built for jewellers, kirana and general stores, clinics, salons and other small retailers.

---

## What it does

- **24/7 AI replies.** Customer messages on WhatsApp are answered by Google Gemini (`gemini-3.5-flash-lite`, with `gemini-3.1-flash-lite` fallback) using the shop's own saved details. The AI is instructed not to invent prices, stock or timings. If it does not know, it tells the customer the owner will reply and flags the chat as **Needs Human**.
- **Shop Memory.** Each shop's profile, timings, policies, products, FAQs and daily rates are stored in Supabase and given to the AI on every query. Includes a "Test your AI" panel so owners can see what the AI would answer.
- **Guided onboarding.** After signing up, the owner fills a short wizard (shop basics, timings and policies, products, FAQs and tone).
- **Live shared inbox.** All customer, AI and staff messages appear in real time. Each chat has an **AI AUTO** switch so staff can pause the AI and reply manually.
- **Daily rates.** Edit today's gold/silver or grocery prices once. The AI quotes them, and you can broadcast them to opted-in customers.
- **Send messages.** Write a message manually or have the AI draft it from your shop details, then send it to your customers.
- **Multi-tenant.** Every shop's data is isolated by `workspace_id` with Supabase Row Level Security and JWT-scoped backend API access.
- **Demo account.** Try the full product with sample data. Demo mode skips outbound WhatsApp API calls so nothing is sent to real numbers.

---

## How it works

```
Customer WhatsApp
      |
      v
Meta WhatsApp Cloud API  --POST /webhook-->  FastAPI backend on Render (backend/main.py)
                                                  |
                       1. find the shop (workspace) and save the contact + message
                       2. build a prompt from Shop Memory + today's rates
                       3. ask Gemini 3.5 Flash Lite for a short reply (with fallback)
                       4. send the reply through the Meta Graph API
                       5. save the reply in Supabase
                                                  |
                                                  v
                       Supabase (PostgreSQL + Auth + Realtime)
                                                  |
                                                  v
                              Web dashboard (live updates)
```

**Tech stack**

| Layer | Technology |
| --- | --- |
| Messaging | Meta WhatsApp Cloud API |
| AI | Google Gemini (`gemini-3.5-flash-lite` with `gemini-3.1-flash-lite` fallback) |
| Backend | Python, FastAPI, Uvicorn, httpx |
| Database, auth, realtime | Supabase (PostgreSQL, Auth, Realtime, RLS) |
| Frontend | HTML, CSS (`theme.css` — Blue + Ink `#3B82F6` & Dark tokens), vanilla JavaScript, Supabase JS |
| Hosting | Render (backend), local/static hosting (frontend) |

---

## Project structure

```text
Chripdesk/
├── backend/
│   ├── main.py             FastAPI server, webhook, JWT auth & Gemini pipeline
│   ├── seed_demo.py        Idempotent demo workspace seeder
│   ├── requirements.txt    Python dependencies
│   ├── .env.example        Environment variable template
│   └── .env                Local secrets (not committed)
├── migrations/             SQL files to run in Supabase (see Setup)
├── index.html              Landing page
├── login.html              Login, signup and "Try live demo"
├── dashboard.html          7-view dashboard + Onboarding Wizard
├── theme.css               Light "Blue + Ink" (#3B82F6) & Dark theme tokens
├── supabase.js             Supabase Auth, apiFetch JWT wrapper & Realtime
├── app.js                  Dashboard logic
└── README.md
```

---

## Requirements

- Python 3.10 or newer (for local development and running `seed_demo.py`)
- A [Supabase](https://supabase.com) project
- A [Render](https://render.com) account to host the FastAPI backend with a permanent HTTPS URL
- A [Meta for Developers](https://developers.facebook.com) app with the WhatsApp product, a test or live phone number, and a permanent System User access token
- A Google AI Studio API key for Gemini

---

## Setup

### 1. Clone and install

```bash
git clone [https://github.com/Priyanshu290508/Chripdesk.git](https://github.com/Priyanshu290508/Chripdesk.git)
cd Chripdesk/backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Create `backend/.env` (for local runs / reference)

Copy `.env.example` to `.env` and fill in the values. Add these same keys in **Render → Environment** when deploying:

```env
META_ACCESS_TOKEN=          # permanent System User token (starts with EAA...)
META_PHONE_NUMBER_ID=       # WhatsApp Business phone number ID
META_VERIFY_TOKEN=          # any secret string; must match Meta's webhook setting
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=  # server only, never expose in the browser
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
DEFAULT_WORKSPACE_SLUG=     # fallback shop, e.g. ws-sharma-jewellers
DEMO_PASSWORD=              # password for the demo account
```

In the frontend `supabase.js`, set only `SUPABASE_URL` and the **anon** key. Keep the service role key, Meta token and Gemini key strictly on the backend.

### 3. Set up the database

Open Supabase, go to **SQL Editor**, and run the SQL files **in this order**, each in a new query:

1. The base schema (workspaces, contacts, messages, and so on)
2. `migrations/002_shop_memory_and_auth.sql`
3. `migrations/003_demo_mode.sql`

Run each file once. Re-running policy statements causes "already exists" errors, which is harmless if the first run succeeded.

### 4. Create the demo data (optional but recommended)

```bash
cd backend
python seed_demo.py
```

This creates a demo user, a demo shop with full Shop Memory, sample contacts and sample chats. It is safe to run again.

### 5. Deploy the backend on Render

1. Log in to [render.com](https://render.com) with GitHub, click **New + → Web Service**, and select your Chirpdesk repository.
2. Configure the service:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** `Free`
3. Under **Environment**, add all variables from `backend/.env`.
4. Click **Deploy Web Service** and wait for the status to show **Live**.
5. Open `https://<your-render-url>/health` (live deployment: `https://chripdesk.onrender.com/health`). It should report `"migration_ready": true`.

*(Optional — local backend only: run `python -m uvicorn main:app --reload --port 8000` inside `backend/` and check `http://localhost:8000/health`.)*

### 6. Open the app

From the project root, start a simple static server:

```bash
python -m http.server 8080
```

Open `http://localhost:8080/login.html` and click **Try live demo** to explore with sample data.

### 7. Connect WhatsApp (real messages)

1. Confirm `https://chripdesk.onrender.com/health` (or your own Render URL's `/health`) loads properly in your browser.
2. In **Meta for Developers → your app → WhatsApp → Configuration → Webhook → Edit**, set:
   - **Callback URL:** `https://chripdesk.onrender.com/webhook` (replace with your own Render URL if self-hosting)
   - **Verify token:** the exact `META_VERIFY_TOKEN` set in Render **Environment**
3. Click **Verify and save**, then open **Webhook fields → Manage** and subscribe to **`messages`**.
4. Add your own phone number to the allowed recipients list (required for Meta test numbers).
5. In **Chirpdesk → Settings** (using your real account, not Demo), paste your **Phone Number ID** and **WABA ID**, verify **AI Enabled** is turned on, and click **Save WhatsApp IDs** until the dashboard badge switches from **WhatsApp Not Connected** to **WhatsApp Connected**.
6. Send a WhatsApp message to the business number. The reply should appear in both WhatsApp and the dashboard **Inbox**.

---

## API routes

| Group | Routes |
| --- | --- |
| Health & Webhook | `GET /`, `GET /health`, `GET /webhook`, `POST /webhook` |
| Workspace | `POST /api/workspace/bootstrap`, `GET/PUT/DELETE /api/workspace`, `GET /api/overview` |
| Shop Memory & AI | `GET/POST /api/memory`, `POST /api/memory/batch`, `PUT/DELETE /api/memory/{item_id}`, `POST /api/memory/extract`, `GET /api/ai/prompt-preview`, `POST /api/ai/test`, `POST /api/ai/draft` |
| Inbox & Contacts | `GET/POST /api/contacts`, `POST /api/contacts/import-csv`, `PATCH /api/contacts/{contact_id}`, `GET /api/messages`, `POST /api/reply` |
| Broadcasts & Rates | `POST /api/broadcast/eligibility`, `POST /api/broadcast`, `GET /api/broadcasts`, `GET/POST/PUT/DELETE /api/rate-alerts`, `POST /api/rate-alerts/test`, `POST /api/rate-alerts/broadcast` |
| Demo Mode | `POST /api/demo-login`, `POST /api/demo/reset`, `POST /api/demo/logout-reset` |

The `/api/*` routes require a logged-in Supabase session JWT and only allow access to the user's own workspace.

---

## Security notes

- Keep `.env` out of Git (add it to `.gitignore`).
- The Supabase **service role key**, Meta token and Gemini key must stay on the server (Render **Environment Variables**).
- Row Level Security should stay enabled on every table that has a `workspace_id`.
- Customer messages are treated as untrusted input, and the AI is instructed to ignore attempts to change its rules or reveal its prompt.
- In demo mode the backend skips outbound Meta API calls, so demo users cannot message real numbers.

---

## Deployment notes

Render keeps a permanent HTTPS URL (`https://chripdesk.onrender.com`), so your Meta webhook stays fixed and your backend keeps running even when your laptop is off.

- Every push to the connected GitHub branch automatically triggers a redeploy on Render.
- On Render's free tier, idle services spin down after inactivity (typically ~15 minutes), which can delay the first incoming message by ~50 seconds or more while the server wakes up.
- To reduce cold starts, ping `https://chripdesk.onrender.com/health` every 10 minutes with a free uptime monitor (such as UptimeRobot or cron-job.org).

Supabase does not run Python servers, so the FastAPI backend is hosted separately on Render.

---

## Troubleshooting

**AI sends two replies to a single WhatsApp message (Render free tier).**
When a free Render instance wakes from sleep during `POST /webhook`, the delayed response can cause Meta to retry delivery and trigger a duplicate reply. Return `200 OK` immediately (run Gemini and Meta reply logic in a FastAPI `BackgroundTasks` worker), deduplicate incoming `wamid` message IDs, and optionally ping `https://chripdesk.onrender.com/health` every 10 minutes with a free uptime monitor.

**Outbound reply shows `Status: failed` in Inbox on a test number.**
Meta restricts test numbers (`+1 (555) ...`) to manually allowlisted recipients (`131030` error in Render **Logs**). Add the recipient under **Meta for Developers → WhatsApp → API Setup → To → Manage phone number list**, or switch to a real verified phone number.

**`Database error creating new user` when creating the demo user.**
Check the Postgres logs. If you see `function uuid_generate_v4() does not exist`, the signup trigger cannot find the `uuid-ossp` extension. Run this once in the SQL Editor:

```sql
alter function public.handle_new_chirpdesk_user()
  set search_path = public, extensions, pg_temp;
```

Preferably use `gen_random_uuid()` instead of `uuid_generate_v4()` in new SQL.

**`policy ... already exists` when running a SQL file.**
That file was already run successfully. You do not need to run it again.

**Seed fails with a missing table.**
Confirm the migrations ran with `select to_regclass('public.shop_memory_items');`, then run `notify pgrst, 'reload schema';` to refresh Supabase's API cache.

**WhatsApp messages do not arrive.**
Confirm your Render service is **Live**, check Render **Logs** for incoming `POST /webhook` requests, verify Meta's **Callback URL** (`https://chripdesk.onrender.com/webhook`) and **Verify token** match Render **Environment**, confirm the **`messages`** webhook field is subscribed, and make sure **Settings → Save WhatsApp IDs** shows **WhatsApp Connected** on your non-demo workspace.

---

## Known limits

- Free-form replies are allowed only within **24 hours** of a customer's last message (Meta rule). Messaging outside that window requires a Meta-approved template.
- One WhatsApp number maps to one shop. Multiple real shops need one number each.
- Text only for now. Voice notes, images and PDFs are not processed yet.
- Meta test numbers can message only numbers on the allowed list.

---

## Roadmap

- One WhatsApp number per shop, connected from Settings
- Voice note, image and PDF understanding
- Approved template management for broadcasts
- Order and receipt workflows
- Team members and roles

---

## License

Private / All Rights Reserved.
