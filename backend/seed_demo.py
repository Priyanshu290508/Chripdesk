"""
Chirpdesk Idempotent Demo Workspace Seeder & Reset Utility
================================================================================
Creates/updates the public Demo User (`demo@chirpdesk.in`) using `DEMO_PASSWORD`
from `backend/.env` (never hardcoded or shipped to browser) and seeds ONE clean
demo workspace: "Sharma Jewellers (Demo)" (Jaipur, `is_demo = true`).

Safe to re-run any time (CLI or via FastAPI Reset / Nightly Auto-Reset).

Usage:
    cd backend
    python seed_demo.py
"""

import asyncio
import os
import sys
import traceback
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

DEMO_EMAIL = "demo@chirpdesk.in"
DEMO_WORKSPACE_SLUG = "ws-sharma-jewellers-demo"
DEMO_WORKSPACE_NAME = "Sharma Jewellers (Demo)"


def _get_env_config() -> Tuple[str, str, str]:
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    demo_password = os.getenv("DEMO_PASSWORD", "").strip()
    return supabase_url, service_key, demo_password


def _admin_headers(service_key: str, prefer: str = "return=representation") -> Dict[str, str]:
    return {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": prefer
    }


def build_demo_seed_data(workspace_id: str) -> Dict[str, Any]:
    """Return complete deterministic demo Shop Memory, Daily Rates, Contacts, Messages, Broadcasts."""
    now = datetime.now(timezone.utc)

    def ts(hours_ago: float = 0, mins_ago: float = 0) -> str:
        return (now - timedelta(hours=hours_ago, minutes=mins_ago)).isoformat()

    memory_items = [
        # 6 Policies / Business Rules
        {
            "workspace_id": workspace_id,
            "type": "policy",
            "title": "Showroom Timings & Johari Bazaar Address",
            "content": "Shop 42, Johari Bazaar Main Road, Jaipur 302003. Open Mon-Sat 10:30 AM - 8:30 PM, Sun 11:30 AM - 5:00 PM. Weekly Off: Tuesday Closed.",
            "meta": {"category": "timings", "is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "policy",
            "title": "Insured Delivery & Video Shopping Policy",
            "content": "Free insured same-day home delivery across Jaipur on orders above ₹25,000 (below ₹25,000 fee is ₹350). Pan-India insured shipping via BlueDart Sequel takes 3-5 days. Live WhatsApp video call showroom viewing available.",
            "meta": {"category": "delivery", "is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "policy",
            "title": "Payment Methods & PAN Card Rule",
            "content": "We accept UPI (GPay, PhonePe, Paytm), NEFT/RTGS, Credit & Debit Cards, and Cash up to ₹2,00,000. As per government norms, PAN card is mandatory for purchases ₹2,00,000 and above.",
            "meta": {"category": "payments", "is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "policy",
            "title": "Making Charges & Wastage Transparency",
            "content": "22K plain & daily wear gold making charges range 8% to 11%. Heavy bridal & Jadau craftsmanship ranges 11% to 14%. Zero hidden wastage fees. (Example data)",
            "meta": {"category": "making_charges", "is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "policy",
            "title": "BIS 916 HUID Hallmark Guarantee",
            "content": "Every 22K (916) and 18K (750) piece carries an official 6-digit laser-etched BIS HUID hallmark code verifiable anytime in the BIS Care mobile app.",
            "meta": {"category": "hallmark", "is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "policy",
            "title": "Lifetime 100% Gold Buyback & 15-Day Exchange",
            "content": "Unworn jewellery with tag & original GST bill can be exchanged within 15 days. Anytime lifetime upgrade gives 100% of prevailing gold rate (XRF machine purity check in front of you).",
            "meta": {"category": "exchange", "is_example": True},
            "is_active": True,
        },

        # 9 Products / Services (clearly sample/example pricing)
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "22K Bridal Gold Necklace & Haar Set",
            "content": "Weight range: 45g to 75g in BIS 916 HUID hallmarked 22K yellow gold with matching jhumkas. Making charge 11%. Example price range: ₹3,45,000 - ₹5,90,000.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "22K Daily Wear Jhumka & Stud Earrings",
            "content": "Lightweight daily and festive earrings weighing 6g to 14g. Making charge 10%. Example price range: ₹48,000 - ₹1,12,000.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "22K Gold Kangans & Patla Bangles Pair",
            "content": "Hand-carved Rajwadi and antique finish bangles weighing 24g to 40g per pair. Making charge 9.5%. Custom wrist sizing ready in 3 days. Example range: ₹1,90,000 - ₹3,20,000.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "18K IGI Certified Diamond Ring & Solitaire",
            "content": "VS-EF natural diamonds set in 18K (750) rose, white, or yellow gold with IGI certificate. Example starting price: ₹28,500 onwards.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "24K (999.9) Laxmi Gold Coins & Bullion Bars",
            "content": "Tamper-proof sealed assay packs in 1g, 2g, 5g, 10g, and 20g weights for gifting and Dhanteras investment. Flat ₹450 minting charge per coin. (Example data)",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "22K Men's Box Chain & Sikh Kada",
            "content": "Durable box-lock chains and solid kadas from 15g to 35g. Making charge 8.5%. Example price range: ₹1,18,000 - ₹2,75,000.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "925 Sterling Silver Payal & Pooja Thali Gift Set",
            "content": "Pure hallmarked silver bridal payal, bichhiya, and Laxmi-Ganesh pooja thali with velvet gift box. Example starting price: ₹2,400.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "Jaipuri Kundan & Polki Jadau Choker",
            "content": "Traditional handcrafted meenakari back & uncut polki stones mounted on 22K gold foil. Custom bridal colour stone matching takes 12-18 days.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "product",
            "title": "Old Gold XRF Purity Check & Redesign Service",
            "content": "Free non-destructive German XRF Karatmeter testing for your old family gold. Convert old gold at 100% prevailing rate into new BIS 916 HUID jewellery with zero deduction on 916 hallmark.",
            "meta": {"is_example": True},
            "is_active": True,
        },

        # 9 Realistic Hinglish FAQs
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Aaj 22K aur 24K gold ka rate kya hai?",
            "content": "Aaj ka latest rate hamare Daily Rates card mein update rehta hai (22K gold, 24K gold aur silver). Final bill mein 3% GST aur making charge alag lagta hai.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Making charges kitna lagta hai?",
            "content": "Simple chains aur daily wear par 8% se 10% making charge lagta hai, aur bridal/antique designs par 11% se 14%. Heavy wedding orders par best discount milta hai.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Kya sab gold jewellery BIS 916 HUID hallmarked hoti hai?",
            "content": "Haan ji, hamare har 22K aur 18K piece par 6-digit government BIS HUID laser code hota hai jise aap BIS Care app par live verify kar sakte hain.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Purane sone (old gold) exchange par kitna value milta hai?",
            "content": "Purane sone ko aapke samne XRF machine se test karke aaj ke 100% gold rate par adjust kiya jata hai. Hamare purane 916 bill par koi melting cut nahi lagta.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Showroom timings aur weekly chhutti kab hoti hai?",
            "content": "Hum Monday se Saturday subah 10:30 AM se raat 8:30 PM tak aur Sunday 11:30 AM se 5:00 PM tak khule rehte hain. Tuesday weekly off rehta hai.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Kya home delivery aur WhatsApp video call available hai?",
            "content": "Bilkul! Jaipur mein ₹25,000+ orders par free same-day insured delivery hai (neeche ₹350). Aap WhatsApp video call par live designs bhi dekh sakte hain.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Return aur exchange policy kya hai?",
            "content": "Unused jewellery with price tag aur original GST bill 15 days ke andar exchange ho sakti hai. Lifetime buyback mein current 100% gold value milti hai.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Payment ke kya options aur cash limit hai?",
            "content": "UPI (GPay/PhonePe), NEFT/RTGS, Debit/Credit card aur cash accepted hai. ₹2,00,000 se upar bill ke liye PAN card zaroori hota hai.",
            "meta": {"is_example": True},
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "type": "faq",
            "title": "Custom wedding bridal order kitne din mein ready hota hai?",
            "content": "Custom bridal necklace, bangles aur Kundan Jadau sets order confirm hone ke baad 12 se 18 din mein ready ho jaate hain.",
            "meta": {"is_example": True},
            "is_active": True,
        },
    ]

    rate_alerts = [
        {
            "workspace_id": workspace_id,
            "item_code": "gold_22k_demo",
            "item_name": "22K Gold (916 HUID) [Example]",
            "unit": "per 10g",
            "current_rate": 72850,
            "change_amount": 350,
            "trend": "up",
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "item_code": "gold_24k_demo",
            "item_name": "24K Gold (999 Bullion) [Example]",
            "unit": "per 10g",
            "current_rate": 79480,
            "change_amount": 400,
            "trend": "up",
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "item_code": "gold_18k_demo",
            "item_name": "18K Diamond Gold [Example]",
            "unit": "per 10g",
            "current_rate": 59600,
            "change_amount": 250,
            "trend": "up",
            "is_active": True,
        },
        {
            "workspace_id": workspace_id,
            "item_code": "silver_999_demo",
            "item_name": "999 Silver (Chandi) [Example]",
            "unit": "per 1kg",
            "current_rate": 94200,
            "change_amount": -300,
            "trend": "down",
            "is_active": True,
        },
    ]

    # 12 Fake Contacts (+91 90000 00001 .. +91 90000 00012 -> stored normalized as 9190000000xx)
    contacts_spec = [
        ("Ananya Verma", "919000000001", "Jaipur", ["VIP Client", "Bridal"], "auto_resolved", True, ts(hours_ago=1), "Looking for 50g bridal choker + jhumkas"),
        ("Rohan Mehta", "919000000002", "Jaipur", ["Bullion", "Needs Human"], "needs_human", True, ts(hours_ago=2), "Requested custom discount on 5x 10g gold coins - AI paused"),
        ("Priya Rathore", "919000000003", "Udaipur", ["Bridal", "Needs Human"], "needs_human", True, ts(hours_ago=3), "Custom portrait Jadau locket inquiry - awaiting owner callback"),
        ("Karan Singhania", "919000000004", "Jaipur", ["VIP Client"], "auto_resolved", True, ts(hours_ago=5), "Interested in old gold XRF exchange"),
        ("Neha Agarwal", "919000000005", "Ajmer", ["Daily Rates"], "auto_resolved", True, ts(hours_ago=8), "Asked Sunday showroom timing & UPI payment limit"),
        ("Vikram Joshi", "919000000006", "Jaipur", ["Diamond"], "auto_resolved", True, ts(hours_ago=14), "Enquired about 18K IGI diamond ring"),
        ("Sunita Kapoor", "919000000007", "Jodhpur", ["Regular", "Daily Rates"], "auto_resolved", True, ts(hours_ago=30), "Past buyer - outside 24h window"),
        ("Arjun Malhotra", "919000000008", "Kota", ["Bullion"], "auto_resolved", True, ts(hours_ago=42), "Coin buyer - outside 24h window"),
        ("Kavita Jain", "919000000009", "Jaipur", ["Silver", "VIP Client"], "auto_resolved", True, ts(hours_ago=55), "Pooja silver thali customer"),
        ("Deepak Sharma", "919000000010", "Bikaner", ["Regular"], "auto_resolved", False, ts(hours_ago=72), "Opted-out of promo alerts"),
        ("Pooja Gupta", "919000000011", "Jaipur", ["Bridal", "Daily Rates"], "auto_resolved", True, ts(hours_ago=96), "Attended bridal exhibition"),
        ("Rajeev Bansal", "919000000012", "Alwar", ["Regular"], "closed", False, ts(hours_ago=120), "Order completed last week"),
    ]

    contacts = []
    for full_name, phone, city, tags, c_status, opted_in, last_cust_ts, notes in contacts_spec:
        contacts.append({
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "phone_number": phone,
            "full_name": full_name,
            "city": city,
            "tags": tags,
            "status": c_status,
            "opted_in": opted_in,
            "last_customer_message_at": last_cust_ts,
            "custom_notes": notes,
        })

    c_map = {c["phone_number"]: c["id"] for c in contacts}

    # 5 Realistic Hinglish Conversations (covering sent, delivered, read, failed & customer/ai/agent)
    messages = [
        # Conv 1: Ananya Verma (Auto AI handled)
        {"workspace_id": workspace_id, "contact_id": c_map["919000000001"], "sender_type": "customer", "content": "Namaste! Aaj 22K gold ka rate aur bridal necklace ke making charges kya hain?", "delivery_status": "delivered", "created_at": ts(hours_ago=1, mins_ago=25), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000001"], "sender_type": "ai", "content": "Namaste Ananya ji! Aaj ka example 22K Gold (916 HUID) rate ₹72,850 per 10g hai. Hamare 22K Bridal Necklace sets (45g-75g) par 11% making charge lagta hai aur 3% GST alag hota hai.", "delivery_status": "read", "created_at": ts(hours_ago=1, mins_ago=24), "metadata": {"is_demo": True, "demo_label": "Example data"}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000001"], "sender_type": "customer", "content": "Kya BIS HUID hallmark certificate milega?", "delivery_status": "delivered", "created_at": ts(hours_ago=1, mins_ago=10), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000001"], "sender_type": "ai", "content": "Bilkul ji! Har 22K piece par 6-digit BIS 916 HUID code hota hai jise aap BIS Care app par check kar sakti hain. Kya aap video call par designs dekhna chahengi?", "delivery_status": "read", "created_at": ts(hours_ago=1, mins_ago=9), "metadata": {"is_demo": True, "demo_label": "Example data"}},

        # Conv 2: Rohan Mehta (Needs Human + AI AUTO OFF + Agent takeover reply)
        {"workspace_id": workspace_id, "contact_id": c_map["919000000002"], "sender_type": "customer", "content": "Mujhe 5 pieces 10g wale 24K gold coins chahiye, kya ₹450 minting charge maaf ho sakta hai?", "delivery_status": "delivered", "created_at": ts(hours_ago=2, mins_ago=30), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000002"], "sender_type": "ai", "content": "Namaste ji! Is query ke liye hamare senior jeweller Rajesh ji aapko jaldi call/reply karenge. (Example data)", "delivery_status": "delivered", "created_at": ts(hours_ago=2, mins_ago=29), "metadata": {"is_demo": True, "reason": "missing_information"}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000002"], "sender_type": "agent", "content": "Namaste Rohan ji, main Rajesh Sharma bol raha hoon. 50g total bullion par hum aapko special ₹250/coin discounted minting de denge. Aaj 5 PM tak showroom visit kar lijiye!", "delivery_status": "read", "created_at": ts(hours_ago=2, mins_ago=10), "metadata": {"is_demo": True, "demo_label": "Demo: not actually sent"}},

        # Conv 3: Priya Rathore (Needs Human + AI AUTO OFF waiting on agent)
        {"workspace_id": workspace_id, "contact_id": c_map["919000000003"], "sender_type": "customer", "content": "Mujhe ek custom Jadau locket mein family photo engraving karwani hai 5 din ke andar, possible hai?", "delivery_status": "delivered", "created_at": ts(hours_ago=3, mins_ago=15), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000003"], "sender_type": "ai", "content": "Namaste ji! Custom 5-day photo Jadau order ke liye hamare master karigar se confirm karke owner aapko abhi reply denge.", "delivery_status": "sent", "created_at": ts(hours_ago=3, mins_ago=14), "metadata": {"is_demo": True, "reason": "needs_human"}},

        # Conv 4: Karan Singhania (Old Gold Exchange FAQ)
        {"workspace_id": workspace_id, "contact_id": c_map["919000000004"], "sender_type": "customer", "content": "Mere paas doosri dukan ka purana 22K gold hai, exchange par kitna katega?", "delivery_status": "delivered", "created_at": ts(hours_ago=5, mins_ago=20), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000004"], "sender_type": "ai", "content": "Namaste Karan ji! Hum German XRF machine par aapke samne free purity check karte hain aur jitna pure gold niklega uska 100% aaj ka gold rate milta hai — bina kisi extra deduction ke.", "delivery_status": "read", "created_at": ts(hours_ago=5, mins_ago=19), "metadata": {"is_demo": True}},

        # Conv 5: Neha Agarwal (Timings & Delivery, includes a failed status example)
        {"workspace_id": workspace_id, "contact_id": c_map["919000000005"], "sender_type": "customer", "content": "Sunday ko showroom open hota hai kya? Aur cash kitna de sakte hain?", "delivery_status": "delivered", "created_at": ts(hours_ago=8, mins_ago=40), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000005"], "sender_type": "ai", "content": "Haan Neha ji! Sunday ko showroom 11:30 AM se 5:00 PM khula rehta hai (Tuesday band rehta hai). Cash ₹2,00,000 tak allowed hai; usse upar PAN card aur UPI/NEFT lagta hai.", "delivery_status": "delivered", "created_at": ts(hours_ago=8, mins_ago=39), "metadata": {"is_demo": True}},
        {"workspace_id": workspace_id, "contact_id": c_map["919000000005"], "sender_type": "agent", "content": "Neha ji, Sunday afternoon slot book karne ke liye YES reply karein.", "delivery_status": "failed", "created_at": ts(hours_ago=8, mins_ago=20), "metadata": {"is_demo": True, "demo_label": "Example failed delivery sample"}},
    ]

    broadcasts = [
        {
            "workspace_id": workspace_id,
            "name": "Morning Bullion Rate Card [Example]",
            "template_name": "daily_rate_update",
            "audience_query": {"audience": "opted_in"},
            "status": "completed",
            "total_recipients": 10,
            "sent_count": 9,
            "delivered_count": 8,
            "message_text": "SHARMA JEWELLERS (DEMO) - Example Gold 22K: ₹72,850/10g, 24K: ₹79,480/10g.",
            "eligible_count": 9,
            "skipped_count": 1,
            "results": [{"status": "read", "count": 6}, {"status": "delivered", "count": 2}, {"status": "failed", "count": 1}],
            "created_at": ts(hours_ago=6),
        },
        {
            "workspace_id": workspace_id,
            "name": "Bridal Exhibition Invite [Example]",
            "template_name": "bridal_vip_invite",
            "audience_query": {"audience": "tag", "tag": "Bridal"},
            "status": "completed",
            "total_recipients": 4,
            "sent_count": 4,
            "delivered_count": 4,
            "message_text": "Namaste! Special Kundan & Polki showcase this Sunday at Johari Bazaar Jaipur.",
            "eligible_count": 4,
            "skipped_count": 0,
            "results": [{"status": "read", "count": 3}, {"status": "sent", "count": 1}],
            "created_at": ts(hours_ago=28),
        },
        {
            "workspace_id": workspace_id,
            "name": "Silver Pooja Thali Sample [Example]",
            "template_name": "freeform_24h_text",
            "audience_query": {"audience": "all"},
            "status": "completed",
            "total_recipients": 12,
            "sent_count": 5,
            "delivered_count": 4,
            "message_text": "925 Silver Pooja Sets starting ₹2,400 (Example data).",
            "eligible_count": 5,
            "skipped_count": 7,
            "results": [{"status": "delivered", "count": 4}, {"status": "failed", "count": 1}],
            "created_at": ts(hours_ago=50),
        },
    ]

    return {
        "memory_items": memory_items,
        "rate_alerts": rate_alerts,
        "contacts": contacts,
        "messages": messages,
        "broadcasts": broadcasts,
    }


async def _find_auth_user_by_email(client: httpx.AsyncClient, supabase_url: str, service_key: str, email: str) -> Optional[Dict[str, Any]]:
    headers = _admin_headers(service_key)
    page = 1
    while page <= 10:
        resp = await client.get(f"{supabase_url}/auth/v1/admin/users", headers=headers, params={"page": page, "per_page": 100})
        if resp.status_code != 200:
            break
        data = resp.json() or {}
        users = data.get("users") if isinstance(data, dict) else data
        if not users:
            break
        for u in users:
            if str(u.get("email") or "").lower() == email.lower():
                return u
        if len(users) < 100:
            break
        page += 1
    return None


async def seed_or_reset_demo_workspace(
    supabase_url: Optional[str] = None,
    service_key: Optional[str] = None,
    demo_password: Optional[str] = None
) -> Dict[str, Any]:
    """
    Idempotently ensure `demo@chirpdesk.in` + `Sharma Jewellers (Demo)` exist
    and restore clean seed rows across shop_memory_items, rate_alerts, contacts,
    messages, and broadcasts.
    """
    env_url, env_key, env_pass = _get_env_config()
    url = (supabase_url or env_url).rstrip("/")
    key = service_key or env_key
    pwd = demo_password or env_pass

    if not url or not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env")
    if not pwd:
        raise RuntimeError("DEMO_PASSWORD must be set in backend/.env before seeding/resetting demo")

    headers = _admin_headers(key)
    async with httpx.AsyncClient(timeout=20.0) as client:
        # 1. Verify schema migrations 002 + 003 exist cleanly
        mig_chk = await client.get(
            f"{url}/rest/v1/workspaces",
            headers=headers,
            params={"select": "id,is_demo,onboarding_completed,owner_id", "limit": "1"}
        )
        mem_chk = await client.get(
            f"{url}/rest/v1/shop_memory_items",
            headers=headers,
            params={"select": "id", "limit": "1"}
        )
        if mig_chk.status_code != 200 or mem_chk.status_code != 200:
            raise RuntimeError(
                "Schema migrations 002 & 003 are not applied in Supabase yet. "
                "Run migrations/002_shop_memory_and_auth.sql and migrations/003_demo_mode.sql in Supabase SQL Editor first."
            )

        # 2. Ensure demo@chirpdesk.in exists with DEMO_PASSWORD
        user_meta = {
            "owner_name": "Rajesh Sharma",
            "shop_name": DEMO_WORKSPACE_NAME,
            "is_demo": True
        }
        demo_user = await _find_auth_user_by_email(client, url, key, DEMO_EMAIL)
        if demo_user:
            user_id = demo_user["id"]
            await client.put(
                f"{url}/auth/v1/admin/users/{user_id}",
                headers=headers,
                json={"password": pwd, "email_confirm": True, "user_metadata": user_meta}
            )
        else:
            cr = await client.post(
                f"{url}/auth/v1/admin/users",
                headers=headers,
                json={"email": DEMO_EMAIL, "password": pwd, "email_confirm": True, "user_metadata": user_meta}
            )
            if cr.status_code not in (200, 201):
                raise RuntimeError(f"Failed creating demo user in Supabase Auth: {cr.text}")
            demo_user = cr.json()
            user_id = demo_user["id"]

        # 3. Resolve or create ONE demo workspace owned by user_id
        ws_resp = await client.get(f"{url}/rest/v1/workspaces", headers=headers, params={"owner_id": f"eq.{user_id}", "select": "*"})
        ws_rows = ws_resp.json() if (ws_resp.status_code == 200 and isinstance(ws_resp.json(), list)) else []
        if not ws_rows:
            ws_slug_resp = await client.get(f"{url}/rest/v1/workspaces", headers=headers, params={"slug": f"eq.{DEMO_WORKSPACE_SLUG}", "select": "*"})
            ws_rows = ws_slug_resp.json() if (ws_slug_resp.status_code == 200 and isinstance(ws_slug_resp.json(), list)) else []

        ws_payload = {
            "slug": DEMO_WORKSPACE_SLUG,
            "name": DEMO_WORKSPACE_NAME,
            "business_type": "jeweller",
            "category": "Jeweller",
            "city": "Jaipur",
            "address": "Shop 42, Johari Bazaar Main Road, Jaipur, Rajasthan 302003",
            "owner_name": "Rajesh Sharma",
            "owner_id": user_id,
            "phone": "+91 90000 00000",
            "phone_number": "+91 90000 00000",
            "phone_number_id": None,
            "waba_id": None,
            "maps_link": "https://maps.google.com/?q=Johari+Bazaar+Jaipur",
            "timings": {"summary": "Mon-Sat 10:30 AM - 8:30 PM, Sun 11:30 AM - 5:00 PM (Tuesday Closed)"},
            "policies": {
                "delivery_available": True,
                "delivery_area": "Jaipur Same-Day & Pan-India Insured BlueDart Sequel",
                "delivery_charges": "Free above ₹25,000, else ₹350",
                "payment_methods": ["UPI", "Cash up to ₹2L", "NEFT/RTGS", "Cards"],
                "return_policy": "Lifetime 100% Gold Value Buyback & 15-Day Exchange with Original GST Bill",
                "holidays": "Tuesday Closed",
                "making_charges": "8% to 14% based on craftsmanship (BIS 916 HUID)",
            },
            "language": "Hinglish",
            "tone": "warm",
            "ai_enabled": True,
            "ai_fallback_message": "Namaste ji! Is query ke liye hamare senior jeweller Rajesh ji aapko jaldi call/reply karenge. (Example data)",
            "onboarding_completed": True,
            "is_demo": True,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

        if ws_rows:
            ws_id = ws_rows[0]["id"]
            upd = await client.patch(f"{url}/rest/v1/workspaces", headers=headers, params={"id": f"eq.{ws_id}"}, json=ws_payload)
            if upd.status_code not in (200, 201):
                raise RuntimeError(f"Failed updating demo workspace: {upd.text}")
        else:
            ins = await client.post(f"{url}/rest/v1/workspaces", headers=headers, json=ws_payload)
            if ins.status_code not in (200, 201):
                raise RuntimeError(f"Failed inserting demo workspace: {ins.text}")
            created_ws = ins.json()
            ws_id = (created_ws[0] if isinstance(created_ws, list) else created_ws)["id"]

        # Ensure workspace_members link
        wm_chk = await client.get(f"{url}/rest/v1/workspace_members", headers=headers, params={"workspace_id": f"eq.{ws_id}", "user_id": f"eq.{user_id}"})
        if wm_chk.status_code == 200 and not wm_chk.json():
            await client.post(
                f"{url}/rest/v1/workspace_members",
                headers=headers,
                json={"workspace_id": ws_id, "user_id": user_id, "email": DEMO_EMAIL, "full_name": "Rajesh Sharma", "role": "owner", "is_active": True}
            )

        # 4. Wipe only demo workspace's child data and re-seed deterministically
        for table in ("messages", "contacts", "shop_memory_items", "rate_alerts", "broadcasts"):
            await client.delete(f"{url}/rest/v1/{table}", headers=headers, params={"workspace_id": f"eq.{ws_id}"})

        seed = build_demo_seed_data(ws_id)
        table_seed_pairs = [
            ("shop_memory_items", "memory_items"),
            ("rate_alerts", "rate_alerts"),
            ("contacts", "contacts"),
            ("messages", "messages"),
            ("broadcasts", "broadcasts"),
        ]
        for table, seed_key in table_seed_pairs:
            rows = seed[seed_key]
            if not rows:
                continue
            # Ensure uniform key set across every row for PostgREST bulk insert (PGRST102)
            all_keys = sorted({k for row in rows for k in row.keys()})
            normalized_rows = [{k: row.get(k) for k in all_keys} for row in rows]
            r = await client.post(f"{url}/rest/v1/{table}", headers=headers, json=normalized_rows)
            if r.status_code not in (200, 201):
                raise RuntimeError(f"Failed seeding {table}: {r.status_code} {r.text}")

        return {
            "status": "ok",
            "demo_email": DEMO_EMAIL,
            "workspace_id": ws_id,
            "workspace_name": DEMO_WORKSPACE_NAME,
            "counts": {k: len(v) for k, v in seed.items()},
        }


if __name__ == "__main__":
    try:
        res = asyncio.run(seed_or_reset_demo_workspace())
        print(f"Demo workspace '{res['workspace_name']}' ({res['workspace_id']}) seeded cleanly:")
        print(res["counts"])
    except Exception as exc:
        print(f"[ERROR] Demo seed failed ({type(exc).__name__}): {exc!r}", file=sys.stderr)
        print(traceback.format_exc(), file=sys.stderr)
        sys.exit(1)
