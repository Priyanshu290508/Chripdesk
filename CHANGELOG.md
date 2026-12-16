# Chirpdesk Self-Serve Upgrade Changelog (Hinglish Guide)

Yeh file simple Hinglish mein samjhati hai ki **Chirpdesk** ko ek complete self-serve Shop WhatsApp AI tool banane ke liye kya-kya changes kiye gaye hain, kya purana code archive hua hai, aur aap isko kaise chala aur test kar sakte hain.

---

## 1. Kya-Kya Naya Bana & Update Hua (What Changed & Why)

1. **Asli Shop Owner Login & Signup (`login.html`, `supabase.js`)**
   - Pehle login page par sirf demo buttons (`Sharma Jewellers`, `Gupta General Store`) the.
   - Ab har shop owner apni **Email + Password**, **Create Shop Account** (Shop Name ke saath), ya **Passwordless Magic Link** se login kar sakta hai (Supabase Auth).
   - **Kyun:** Har dukan ka data alag aur safe (`owner_id` scoped) rehna chahiye, aur browser kabhi bhi `META_ACCESS_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, ya `GEMINI_API_KEY` nahi dekh sakta. Har API request ab JWT token ke saath FastAPI backend se verify hoti hai.

2. **Additive Database Migration (`migrations/002_shop_memory_and_auth.sql`)**
   - Purane tables (`workspaces`, `contacts`, `messages`, `rate_alerts`, `broadcasts`, etc.) ko bina delete kiye naye columns add kiye gaye (`owner_id`, `category`, `timings`, `policies`, `language`, `tone`, `ai_enabled`, `ai_fallback_message`, `onboarding_completed`, `last_customer_message_at`, `opted_in`).
   - Naya `shop_memory_items` table banaya gaya jahan har shop apni products, FAQs, policies aur notes save karti hai.
   - **Kyun:** Bina purane data ko loss kiye har shop ke liye personal "Shop Memory" aur Meta 24-hour rule support karne ke liye.

3. **Backend Brain & Security Guardrails (`backend/main.py`)**
   - Aapka purana WhatsApp flow (`Meta Webhook -> POST /webhook -> Supabase log -> Gemini 2.5 Flash -> Meta Graph API reply`) bilkul waise hi preserve rakha gaya hai.
   - Naye features add kiye:
     - **Single-Workspace JWT Ownership Guard:** Dusri shop ki ID bhejne par HTTP `403` error.
     - **Grounded Shop Memory Compiler (`MAX_PROMPT_CHARS = 10000`):** Sirf usi shop ke profile, timings, policies, active memory items, daily rates, aur pichle ~10 messages Gemini ko bheje jaate hain.
     - **Fallback + Needs Human:** Agar jawaab Shop Memory mein nahi mile, toh AI guess nahi karta — shop ka `ai_fallback_message` bhejta hai aur customer ko `needs_human` + `Needs Human` tag laga deta hai.
     - **Prompt Injection Defense & Non-Text Media Reply:** Prompt leak ya system override attempts block hote hain, aur voice notes / photos / PDF par politely Hinglish/English mein text puchne ka reply jaata hai.
     - **Magic Draft Extractor (`POST /api/memory/extract` + `POST /api/memory/batch`):** Koi bhi brochure/WhatsApp message paste karne par DRAFT items banata hai (bina approve kiye auto-save kabhi nahi karta).
     - **Meta 24-Hour Rule Enforcement (`POST /api/reply`, `POST /api/broadcast/eligibility`, `POST /api/broadcast`):** Jo customer pichle 24 ghante mein message nahi kiya hai, usko free-form message block karke approved Meta Template name mangta hai ya skip report dikhata hai.
     - **CSV Contact Import (`POST /api/contacts/import-csv`):** Bulk contacts upload karne aur duplicate phone numbers skip karne ke liye.

4. **4-Step Self-Serve Onboarding + Clean 7-Tab Dashboard (`dashboard.html`, `app.js`, `index.html`)**
   - Sidebar ko simple 7 clean options mein banaya gaya hai:
     1. **Dashboard:** Real Supabase stats + Shop Memory Completeness bar (`X% complete`) + Known Limits card.
     2. **Inbox:** Fixed scrolling layout jisme Send box hamesha screen par niche visible rehta hai (`min-h-0` + `shrink-0`), `24h Open / Closed` badge, aur per-contact **AI AUTO ON / HUMAN ONLY** toggle.
     3. **Shop Memory:** Products / FAQs / Policies / Notes add-edit-pause-delete, **"Paste Anything"** Draft Extractor, **"Preview what AI knows"** modal, aur live **"Test Your AI"** chat box jisme AI batata hai ki usne kaunsa memory item use kiya.
     4. **Send Messages:** Audience filter, **Draft with AI**, live WhatsApp bubble preview, aur 24h Meta window check.
     5. **Daily Rates:** Daily gold/grocery/service rates add/edit karna jo live Gemini AI replies mein use hote hain + Test / Broadcast button.
     6. **Contacts:** `All Contacts`, `Opted-in` (purana Subscribers merge), aur `Needs Human` filters + Add Contact + Import CSV modal.
     7. **Settings:** Shop profile update, Re-open Onboarding Wizard, WhatsApp Phone Number ID & WABA setup, Master `AI Enabled`, Language/Tone, aur Fallback Message.
   - Purane landing page (`index.html`) ke purane `#ai-assistant` / `#workflows` links update karke active sections (`#shop-memory`, `#send-messages`, `login.html`) par point kiye gaye hain. Light **"Blue + Ink"** theme (`theme.css`) bilkul same rakhi gayi hai.

5. **Public Interactive Demo Account (`Sharma Jewellers (Demo)` — Add-On)**
   - **Kya Badla:** Nayi additive migration `migrations/003_demo_mode.sql` (`workspaces.is_demo`), idempotent seed script `backend/seed_demo.py`, server-side env `DEMO_PASSWORD` (`.env` / `.env.example`), `POST /api/demo-login`, `POST /api/demo/reset`, `POST /api/demo/logout-reset`, aur `"Try live demo"` buttons (`index.html` Hero + `login.html`) add kiye gaye hain.
   - **Demo Data:** `demo@chirpdesk.in` login par **"Sharma Jewellers (Demo)"** (Jaipur) milta hai with 24 Shop Memory items (timings, address, delivery/payment rules, making charges, BIS 916 HUID info, exchange policy, 9 products, 9 Hinglish FAQs), 4 Daily Rates (`Example data`), 12 fake contacts (`+91 90000 00001`..`00012`), 5 Hinglish conversations (`customer`, `ai`, `agent`, mixed `sent`/`delivered`/`read`/`failed`, kuch `Needs Human` & `AI AUTO OFF`), aur 3 example broadcasts.
   - **Kyun & Security Guardrails:**
     - Koi bhi naya visitor bina account banaye ya password jaane Product try kar sake (`POST /api/demo-login` password sirf server par use karta hai, browser ko sirf normal Supabase JWT session deta hai).
     - Demo mode kabhi bhi **Meta Graph API** call nahi karta (`Demo: not actually sent` badge dikhta hai).
     - Real WhatsApp webhooks kabhi bhi Demo workspace par resolve nahi hote.
     - Demo user email, password, WhatsApp credentials ya shop name change nahi kar sakta aur workspace delete nahi kar sakta.
     - **"Test Your AI"** aur **AI Drafting** real Gemini se chalte hain, lekin per-user **20 AI calls/hour** quota limit ke saath taaki Gemini API quota safe rahe.
     - Top par slim Demo banner har page par dikhta hai: *"You are in a demo. Messages are not sent to real customers. Sign up to connect your own shop."* + **"Reset demo data"** & **"Sign up"** buttons.

6. **Shop Memory -> "Test Your AI" Chat Panel Fix**
   - **Kya Badla:**
     - **Sticky Chat Composer (`dashboard.html`, `app.js`):** Right-side "Test Your AI" panel ko viewport ke hisaab se responsive height aur sticky bottom bar diya gaya taaki `"Customer ka sawal likho... (e.g. Aap kab tak khule ho?)"` textarea (1–4 line auto-grow) aur round blue **Send** button hamesha visible rahe — desktop aur mobile keyboard ke upar dono par.
     - **Chat Experience & Chips:** `Enter` se message send hota hai aur `Shift+Enter` se new line; input khali ya AI loading par Send button disable rehta hai. Chat khali hone par shop-specific quick suggestion chips dikhte hain, waiting par 3-dot `"typing..."` indicator aata hai, AI reply ke niche collapsible **"Used these memory items"** dikhta hai, aur **Clear** dabane par welcome message aur suggestion chips wapas aa jaate hain.
     - **Reliability, Rate Limit & Error Recovery (`supabase.js`, `backend/main.py`):** Frontend test history ke last **6 messages** bhejta hai with **15s timeout**. Backend par **20 requests/minute** per-user limit aur active Flash model fallback (`404`/`503`) lagaya gaya hai. Offline, timeout, ya Gemini fail hone par loading dots band hokar red inline error **"AI abhi jawab nahi de paya, dobara try karein"** ke saath **Retry** button aata hai.
   - **Kyun:** Pehle panel ki fixed height (`620px`) laptop screen par bottom input bar ko screen ke niche chhupa deti thi, Clear par chips gayab ho jaate the, aur timeout/offline par proper inline Retry experience nahi tha.

---

## 2. Kya Purana Hata aur `_archive/` Mein Kyun Rakha Gaya

Prompt ke rule ke hisaab se kuch bhi permanently delete nahi kiya gaya hai — sab kuch `_archive/` folder mein safely rakha hai:

- `_archive/legacy-dashboard-views.html` — Purane Queue Health cards, fake sparkline charts, old 3-step Broadcast stepper, static AI FAQ card, Visual Workflows & Order Receipts view, aur old Dev/Tour modals.
- `_archive/legacy-sidebar-and-chrome.html` — Purane sidebar items (`Workflows`, `Order & Receipts`, `Templates`, `Team`, `Subscribers`), Plan/Credits widget, `< >` Dev button, `Take a tour` button, `Ctrl+K` non-functional search box, aur Topbar Demo Workspace Switcher.
- `_archive/legacy-login-demo.html` — Purane `login.html` ke instant Demo Workspace login buttons.
- `_archive/legacy-app-methods.js` — Purane `app.js` ke tour aur demo switcher helpers.
- `_archive/README.md` — Archive ka index.

**Kyun hataya:** Naye shop owner ko sirf 7 simple aur real kaam karne wale tools chahiye (Shop Memory sikhana, Test AI check karna, Inbox dekhna, Daily Rates badalna, aur WhatsApp par sahi messages bhejna), bina kisi confusing fake button ya workflow editor ke.

---

## 3. Zaroori Setup Step (Supabase SQL Editor + Demo Seed)

Use karne ke liye yeh setup steps ensure karein (`migrations/002_shop_memory_and_auth.sql` aur `migrations/003_demo_mode.sql`):

1. Apne [Supabase Dashboard](https://supabase.com/dashboard) mein project kholein (`unmbmkrcbcktuxxfqyxj`).
2. Left menu se **SQL Editor** → **New Query** kholein.
3. Pehle `migrations/002_shop_memory_and_auth.sql` paste karke **Run** click karein.
4. Phir `migrations/003_demo_mode.sql` paste karke **Run** click karein.
5. `backend/.env` mein `DEMO_PASSWORD` set rakhein aur demo workspace seed karne ke liye chalayein:
   ```powershell
   cd backend
   python seed_demo.py
   ```
6. **Demo Reset Kaise Karein:**
   - Dashboard ke upar blue banner mein **"Reset demo data"** click karein (`POST /api/demo/reset`), **OR**
   - Demo account se **Sign out** karein (`POST /api/demo/logout-reset` automatically data restore karta hai), **OR**
   - CLI par dobara `python backend/seed_demo.py` run karein (100% idempotent hai; FastAPI mein 24-ghante wala background auto-reset bhi chalta hai).
7. Confirm karne ke liye check karein ki `http://127.0.0.1:8000/health` ab `"migration_ready": true` aur `"demo_configured": true` dikhata hai.

---

## 4. Local Run Aur Test Kaise Karein

1. **Backend (`backend/.env` check karke port 8000 par start karein):**
   ```powershell
   cd backend
   python -m uvicorn main:app --host 0.0.0.0 --port 8000
   ```
   Test health: `http://127.0.0.1:8000/health`

2. **Frontend (port 8080 par serve karein):**
   ```powershell
   python -m http.server 8080
   ```
   Browser mein kholein: `http://localhost:8080/login.html`

3. **Real WhatsApp Webhook Testing (`cloudflared` tunnel ke saath):**
   ```powershell
   cloudflared tunnel --url http://localhost:8000
   ```
   Milne wale `https://...trycloudflare.com/webhook` URL aur `backend/.env` ka `META_VERIFY_TOKEN` Meta Developer Portal mein paste karke `messages` field subscribe karein.

4. **End-to-End Check Flow:**
   - `login.html` par "Create Shop Account" se signup karein → 4-step Onboarding poora karein.
   - **Shop Memory** tab mein ek product/FAQ add karein ya brochure paste karke Draft Extractor chalayein → right panel **"Test Your AI"** mein sawaal pooch kar verify karein.
   - **Inbox** mein WhatsApp message aane par live chat, `AI AUTO` toggle aur manual reply check karein.
