# Chirpdesk

**WhatsApp AI and business automation for local shops in India.**

Chirpdesk lets any shop owner sign up, describe their shop once, and let an AI answer customer WhatsApp messages in Hindi, Hinglish or English using that shop's own details. Staff can watch every chat live on a web dashboard and take over manually whenever they want.

Built for jewellers, kirana and general stores, clinics, salons and other small retailers.

---

## What it does

- **24/7 AI replies.** Customer messages on WhatsApp are answered by Google Gemini (`gemini-2.5-flash`) using the shop's own saved details. The AI never invents prices, stock or timings. If it does not know, it says the owner will reply and flags the chat as **Needs Human**.
- **Shop Memory.** Each shop's profile, timings, policies, products, FAQs and daily rates are stored in Supabase and given to the AI on every query. Includes a "Test your AI" panel so owners can see exactly what the AI would answer.
- **Guided onboarding.** After signing up, the owner fills a short wizard (shop basics, timings and policies, products, FAQs and tone).
- **Live shared inbox.** All customer, AI and staff messages appear in real time. Each chat has an **AI AUTO** switch so staff can pause the AI and reply manually.
- **Daily rates.** Edit today's gold/silver or grocery prices once. The AI quotes them, and you can broadcast them to opted-in customers.
- **Send messages.** Write a message manually or have the AI draft it from your shop details, then send it to your customers.
- **Multi-tenant.** Every shop's data is isolated by `workspace_id` with Supabase Row Level Security.
- **Demo account.** Try the full product with fake data. Nothing is sent to real WhatsApp numbers in demo mode.

---

## How it works

```
Customer WhatsApp
      |
      v
Meta WhatsApp Cloud API  --POST /webhook-->  FastAPI backend (backend/main.py)
                                                  |
                       1. find the shop (workspace) and save the contact + message
                       2. build a prompt from Shop Memory + today's rates
                       3. ask Gemini 2.5 Flash for a short reply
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
| AI | Google Gemini 2.5 Flash |
| Backend | Python, FastAPI, Uvicorn, httpx |
| Database, auth, realtime | Supabase (PostgreSQL, Auth, Realtime, RLS) |
| Frontend | HTML, Tailwind CSS, vanilla JavaScript, Supabase JS |

---

## Project structure

```
chirpdesk/
├── backend/            FastAPI server, seed_demo.py, .env (not committed)
├── migrations/         SQL files to run in Supabase (see Setup)
├── index.html          Landing page
├── login.html          Login, signup and "Try live demo"
├── dashboard.html      Main dashboard
├── app.js              Dashboard logic
└── README.md
```

---

## Requirements

- Python 3.10 or newer
- A [Supabase](https://supabase.com) project
- A [Meta for Developers](https://developers.facebook.com) app with the WhatsApp product, a test or live phone number, and a permanent System User access token
- A Google AI Studio API key for Gemini
- [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) for local webhook testing (or a cloud host such as Render for production)

---

## Setup

### 1. Clone and install

```bash
git clone https://github.com/<your-username>/chirpdesk.git
cd chirpdesk/backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Create `backend/.env`

Copy `.env.example` to `.env` and fill in the values:

```env
META_ACCESS_TOKEN=          # permanent System User token (starts with EAA...)
META_PHONE_NUMBER_ID=       # WhatsApp Business phone number ID
META_VERIFY_TOKEN=          # any secret string; must match Meta's webhook setting
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=  # server only, never expose in the browser
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
DEFAULT_WORKSPACE_SLUG=     # fallback shop, e.g. ws-sharma-jewellers
DEMO_PASSWORD=              # password for the demo account
```

In the frontend `supabase.js` (or equivalent), set only `SUPABASE_URL` and the **anon** key. Never put the service role key, Meta token or Gemini key in frontend files.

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

This creates a demo user, a demo shop with full Shop Memory, fake contacts and sample chats. It is safe to run again.

### 5. Start the backend

```bash
cd backend
python -m uvicorn main:app --reload --port 8000
```

Check `http://localhost:8000/health`. It should report `"migration_ready": true`.

### 6. Open the app

Serve the frontend files and open `login.html`, for example `http://localhost:8080/login.html`. Click **Try live demo** to explore with fake data.

### 7. Connect WhatsApp (real messages)

1. In a second terminal, start a tunnel to your backend:
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
2. Copy the `https://....trycloudflare.com` URL it prints and confirm `https://<that-url>/health` opens.
3. In **Meta for Developers, your app, WhatsApp, Configuration**, set:
   - **Callback URL:** `https://<that-url>/webhook`
   - **Verify token:** the same value as `META_VERIFY_TOKEN`
   - Subscribe to the **messages** field.
4. Add your own phone number to the allowed recipients list (needed for test numbers), then send a WhatsApp message to the business number. The reply should appear in the dashboard Inbox.

> A free `cloudflared` tunnel gets a new URL every time it restarts, so you must update Meta's callback URL each time. For always-on use, deploy the backend (see Deployment).

---

## API routes

| Route | Purpose |
| --- | --- |
| `GET /health` | Server and migration status |
| `GET /webhook` | Meta webhook verification handshake |
| `POST /webhook` | Receives incoming WhatsApp messages (always returns 200) |
| `POST /api/reply` | Sends a manual staff reply |
| `POST /api/broadcast` | Sends a message to selected customers |
| `POST /api/demo-login` | Signs into the demo account |

The `/api/*` routes require a logged-in Supabase session and only allow access to the user's own workspace.

---

## Security notes

- Never commit `.env`. Add it to `.gitignore`.
- The Supabase **service role key**, Meta token and Gemini key must stay on the server.
- Row Level Security must stay enabled on every table that has a `workspace_id`.
- Customer messages are treated as untrusted input, and the AI is instructed to ignore attempts to change its rules or reveal its prompt.
- In demo mode the backend never calls the Meta API, so demo users cannot message real numbers.

---

## Deployment

The backend is a normal Python web service, so it can run on Render, Railway or any VPS that gives you a public HTTPS URL.

1. Deploy the `backend/` folder as a web service with the start command `uvicorn main:app --host 0.0.0.0 --port $PORT`.
2. Add all the environment variables from `.env` in the host's settings.
3. Set Meta's callback URL to `https://<your-host>/webhook`. It stays fixed, so no tunnel is needed.

Supabase does not run Python servers, so the backend must be hosted separately from Supabase.

---

## Troubleshooting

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
Make sure the backend and the tunnel are both running, the callback URL in Meta matches the current tunnel URL, the verify token matches, and your phone number is on the allowed list.

---

## Known limits

- Free-form replies are allowed only within **24 hours** of a customer's last message (Meta rule). Messaging other contacts requires a Meta-approved template.
- One WhatsApp number maps to one shop. Several real shops need one number each.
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

Add a license here (for example MIT), or keep the project private.
