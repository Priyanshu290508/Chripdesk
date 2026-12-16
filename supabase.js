/**
 * Chirpdesk Auth, FastAPI Client & Supabase Realtime Service
 * --------------------------------------------------------------------------
 * Security boundary:
 *  - Frontend ONLY holds SUPABASE_CONFIG.url + anonKey (public client credentials).
 *  - META_ACCESS_TOKEN, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY NEVER live here.
 *  - Every authenticated request carries the logged-in user's Supabase JWT
 *    (`Authorization: Bearer <access_token>`) to FastAPI (`BACKEND_URL`),
 *    where ownership and tenant isolation are enforced server-side.
 */

const SUPABASE_CONFIG = {
  url: "https://unmbmkrcbcktuxxfqyxj.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVubWJta3JjYmNrdHV4eGZxeXhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0NDU3NjQsImV4cCI6MjExMTAyMTc2NH0.8c7rO2W-Xs-vXLdF_a7U8M19MZJjRsx4pRIzV35TK_w",
  publishableKey: "sb_publishable_NPh7cqV3IKUoWvoEF5ZRDw_NUAi1DIQ"
};

function resolveBackendUrl() {
  if (typeof window === "undefined") return "http://127.0.0.1:8000";
  if (window.CHIRPDESK_API_BASE) return String(window.CHIRPDESK_API_BASE).replace(/\/+$/, "");

  const metaTag = document.querySelector('meta[name="chirpdesk-api-base"]');
  if (metaTag && metaTag.content && metaTag.content.trim()) {
    return metaTag.content.trim().replace(/\/+$/, "");
  }

  const host = window.location.hostname;
  if (!host || host === "localhost" || host === "127.0.0.1") {
    // Prefer 127.0.0.1 to avoid the Windows IPv6 ::1 2s timeout when uvicorn binds IPv4
    return "http://127.0.0.1:8000";
  }
  return window.location.origin;
}

class ChirpdeskService {
  constructor() {
    this.backendUrl = resolveBackendUrl();
    this.supabaseUrl = SUPABASE_CONFIG.url;
    this.anonKey = SUPABASE_CONFIG.anonKey;
    this.listeners = new Map();
    this.realtimeChannel = null;
    this.activeRealtimeWorkspaceId = null;

    this.client = null;
    if (typeof window !== "undefined" && window.supabase && typeof window.supabase.createClient === "function") {
      try {
        this.client = window.supabase.createClient(this.supabaseUrl, this.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
      } catch (err) {
        console.error("[Chirpdesk] Failed to initialize Supabase client:", err);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Event Bus
  // ---------------------------------------------------------------------------
  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.listeners.get(event)?.delete(handler);
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[Chirpdesk] Listener error on '${event}':`, err);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Authentication (Supabase Auth)
  // ---------------------------------------------------------------------------
  async getSession() {
    if (!this.client) return { session: null, user: null, accessToken: null };
    const { data, error } = await this.client.auth.getSession();
    if (error || !data || !data.session) {
      return { session: null, user: null, accessToken: null, error };
    }
    return {
      session: data.session,
      user: data.session.user || null,
      accessToken: data.session.access_token || null,
      error: null
    };
  }

  onAuthStateChange(callback) {
    if (!this.client) return { data: { subscription: { unsubscribe: () => { } } } };
    return this.client.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
  }

  async signInWithPassword(email, password) {
    if (!this.client) {
      return { data: null, error: { message: "Supabase client failed to load. Check internet connection." } };
    }
    const res = await this.client.auth.signInWithPassword({ email: email.trim(), password });
    if (!res.error && res.data?.session) {
      try {
        await this.bootstrapWorkspace();
      } catch (bootErr) {
        console.warn("[Chirpdesk] Workspace bootstrap warning after sign-in:", bootErr);
      }
    }
    return res;
  }

  async signUp(email, password, shopName) {
    if (!this.client) {
      return { data: null, error: { message: "Supabase client failed to load. Check internet connection." } };
    }
    const cleanShop = (shopName || "").trim();
    const res = await this.client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: cleanShop ? { shop_name: cleanShop } : {},
        emailRedirectTo: `${window.location.origin}/dashboard.html`
      }
    });

    if (res.error) return { ...res, needsEmailConfirmation: false };

    const session = res.data?.session || null;
    if (session) {
      try {
        await this.bootstrapWorkspace(cleanShop);
      } catch (bootErr) {
        console.warn("[Chirpdesk] Workspace bootstrap warning after sign-up:", bootErr);
      }
      return { ...res, needsEmailConfirmation: false };
    }
    return { ...res, needsEmailConfirmation: true };
  }

  async signInWithOtp(email) {
    if (!this.client) {
      return { data: null, error: { message: "Supabase client failed to load." } };
    }
    return this.client.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/dashboard.html`
      }
    });
  }

  async signInAsDemo() {
    if (!this.client) {
      return { data: null, error: { message: "Supabase client failed to load. Check internet connection." } };
    }
    const res = await this.apiFetch("/api/demo-login", {
      method: "POST",
      requireAuth: false,
      timeoutMs: 25000
    });
    if (!res.access_token || !res.refresh_token) {
      throw new Error("Backend did not return a valid demo Supabase session.");
    }
    const { data, error } = await this.client.auth.setSession({
      access_token: res.access_token,
      refresh_token: res.refresh_token
    });
    if (error) {
      throw new Error(error.message || "Failed to persist demo session.");
    }
    return { data: { ...res, session: data?.session }, error: null };
  }

  async resetDemoWorkspace() {
    return this.apiFetch("/api/demo/reset", { method: "POST", timeoutMs: 25000 });
  }

  async signOut({ isDemo = false } = {}) {
    if (isDemo) {
      try {
        await this.apiFetch("/api/demo/logout-reset", { method: "POST", timeoutMs: 8000 });
      } catch (err) {
        console.warn("[Chirpdesk] Demo logout reset skipped:", err);
      }
    }
    this.teardownRealtime();
    if (!this.client) return;
    await this.client.auth.signOut();
  }

  // ---------------------------------------------------------------------------
  // Core FastAPI HTTP Client
  // ---------------------------------------------------------------------------
  async apiFetch(path, options = {}) {
    const {
      method = "GET",
      body = null,
      requireAuth = true,
      timeoutMs = 20000
    } = options;

    const headers = { ...(options.headers || {}) };
    if (body !== null && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }

    if (requireAuth) {
      const { accessToken } = await this.getSession();
      if (!accessToken) {
        const authErr = new Error("Not signed in. Please log in to continue.");
        authErr.status = 401;
        throw authErr;
      }
      headers["Authorization"] = `Bearer ${accessToken}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetch(`${this.backendUrl}${path}`, {
        method,
        headers,
        body: body !== null ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
        signal: controller.signal
      });
    } catch (networkErr) {
      clearTimeout(timer);
      if (networkErr.name === "AbortError") {
        throw new Error("Request timed out while contacting Chirpdesk backend.");
      }
      throw new Error(`Cannot reach Chirpdesk backend (${this.backendUrl}). Ensure FastAPI is running on port 8000.`);
    }
    clearTimeout(timer);

    const rawText = await response.text();
    let parsed = {};
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch {
      parsed = { detail: rawText };
    }

    if (!response.ok) {
      const msg = parsed.detail || parsed.error || parsed.message || `HTTP ${response.status}`;
      const err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
      err.status = response.status;
      err.payload = parsed;
      throw err;
    }

    return parsed;
  }

  // ---------------------------------------------------------------------------
  // Public Health & Workspace Lifecycle
  // ---------------------------------------------------------------------------
  async getHealth() {
    return this.apiFetch("/health", { requireAuth: false, timeoutMs: 8000 });
  }

  async bootstrapWorkspace(shopName = "") {
    return this.apiFetch("/api/workspace/bootstrap", {
      method: "POST",
      body: { shop_name: shopName || null }
    });
  }

  async getWorkspace() {
    return this.apiFetch("/api/workspace");
  }

  async updateWorkspace(payload) {
    return this.apiFetch("/api/workspace", { method: "PUT", body: payload });
  }

  async getOverview() {
    return this.apiFetch("/api/overview");
  }

  // ---------------------------------------------------------------------------
  // Shop Memory, Gemini Draft Extractor & AI Sandbox
  // ---------------------------------------------------------------------------
  async listMemory(type = "all", search = "") {
    const qs = new URLSearchParams();
    if (type && type !== "all") qs.set("type", type);
    if (search && search.trim()) qs.set("search", search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.apiFetch(`/api/memory${suffix}`);
  }

  async createMemory(payload) {
    return this.apiFetch("/api/memory", { method: "POST", body: payload });
  }

  async batchCreateMemory(items) {
    return this.apiFetch("/api/memory/batch", { method: "POST", body: { items }, timeoutMs: 25000 });
  }

  async updateMemory(itemId, payload) {
    return this.apiFetch(`/api/memory/${encodeURIComponent(itemId)}`, { method: "PUT", body: payload });
  }

  async deleteMemory(itemId) {
    return this.apiFetch(`/api/memory/${encodeURIComponent(itemId)}`, { method: "DELETE" });
  }

  async extractMemoryDrafts(rawText) {
    return this.apiFetch("/api/memory/extract", {
      method: "POST",
      body: { raw_text: rawText },
      timeoutMs: 30000
    });
  }

  async getPromptPreview() {
    return this.apiFetch("/api/ai/prompt-preview");
  }

  async testAi(question, history = []) {
    return this.apiFetch("/api/ai/test", {
      method: "POST",
      body: { question, history: (history || []).slice(-6) },
      timeoutMs: 15000
    });
  }

  // ---------------------------------------------------------------------------
  // Contacts, CSV Import, Inbox Messages & Manual Reply
  // ---------------------------------------------------------------------------
  async listContacts({ filter = "all", tag = "", search = "" } = {}) {
    const qs = new URLSearchParams();
    if (filter && filter !== "all") qs.set("filter", filter);
    if (tag && tag.trim()) qs.set("tag", tag.trim());
    if (search && search.trim()) qs.set("search", search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.apiFetch(`/api/contacts${suffix}`);
  }

  async createContact(payload) {
    return this.apiFetch("/api/contacts", { method: "POST", body: payload });
  }

  async importContactsCsv(rows) {
    return this.apiFetch("/api/contacts/import-csv", {
      method: "POST",
      body: { rows },
      timeoutMs: 25000
    });
  }

  async patchContact(contactId, payload) {
    return this.apiFetch(`/api/contacts/${encodeURIComponent(contactId)}`, { method: "PATCH", body: payload });
  }

  async listMessages(contactId) {
    return this.apiFetch(`/api/messages?contact_id=${encodeURIComponent(contactId)}`);
  }

  async sendManualReply({ contactId, message, templateName = null }) {
    return this.apiFetch("/api/reply", {
      method: "POST",
      body: {
        contact_id: contactId,
        message,
        template_name: templateName || null
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Send Messages (AI Draft, 24h Window Check & Broadcast)
  // ---------------------------------------------------------------------------
  async aiDraftMessage(intent) {
    return this.apiFetch("/api/ai/draft", {
      method: "POST",
      body: { intent },
      timeoutMs: 25000
    });
  }

  async getBroadcastEligibility(audience = "all", tag = null) {
    return this.apiFetch("/api/broadcast/eligibility", {
      method: "POST",
      body: { audience, tag: tag || null }
    });
  }

  async sendBroadcast(payload) {
    return this.apiFetch("/api/broadcast", {
      method: "POST",
      body: payload,
      timeoutMs: 60000
    });
  }

  async listBroadcasts() {
    return this.apiFetch("/api/broadcasts");
  }

  // ---------------------------------------------------------------------------
  // Daily Rates
  // ---------------------------------------------------------------------------
  async listRateAlerts() {
    return this.apiFetch("/api/rate-alerts");
  }

  async createRateAlert(payload) {
    return this.apiFetch("/api/rate-alerts", { method: "POST", body: payload });
  }

  async updateRateAlert(itemId, payload) {
    return this.apiFetch(`/api/rate-alerts/${encodeURIComponent(itemId)}`, { method: "PUT", body: payload });
  }

  async deleteRateAlert(itemId) {
    return this.apiFetch(`/api/rate-alerts/${encodeURIComponent(itemId)}`, { method: "DELETE" });
  }

  async testRateAlerts(toPhone, templateName = null) {
    return this.apiFetch("/api/rate-alerts/test", {
      method: "POST",
      body: { to_phone: toPhone, template_name: templateName || null }
    });
  }

  async broadcastRateAlerts({ templateName = null, templateLanguage = "en" } = {}) {
    return this.apiFetch("/api/rate-alerts/broadcast", {
      method: "POST",
      body: { template_name: templateName || null, template_language: templateLanguage || "en" },
      timeoutMs: 60000
    });
  }

  // ---------------------------------------------------------------------------
  // Workspace-Scoped Supabase Realtime
  // ---------------------------------------------------------------------------
  setupRealtime(workspaceId) {
    if (!this.client || !workspaceId) return;
    if (this.activeRealtimeWorkspaceId === workspaceId && this.realtimeChannel) return;

    this.teardownRealtime();
    this.activeRealtimeWorkspaceId = workspaceId;

    const filter = `workspace_id=eq.${workspaceId}`;
    this.realtimeChannel = this.client
      .channel(`workspace-${workspaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter }, (payload) => {
        this.emit("realtime:message", payload);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "contacts", filter }, (payload) => {
        this.emit("realtime:contact", payload);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rate_alerts", filter }, (payload) => {
        this.emit("realtime:rate_alert", payload);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "shop_memory_items", filter }, (payload) => {
        this.emit("realtime:memory", payload);
      })
      .subscribe((status) => {
        this.emit("realtime:status", { status, workspaceId });
      });
  }

  teardownRealtime() {
    if (this.client && this.realtimeChannel) {
      try {
        this.client.removeChannel(this.realtimeChannel);
      } catch (err) {
        console.warn("[Chirpdesk] Realtime cleanup warning:", err);
      }
    }
    this.realtimeChannel = null;
    this.activeRealtimeWorkspaceId = null;
  }

  // ---------------------------------------------------------------------------
  // Formatting Utilities
  // ---------------------------------------------------------------------------
  timeAgo(isoString) {
    if (!isoString) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
    if (diffSec < 60) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  }
}

if (typeof window !== "undefined") {
  window.chirpdesk = new ChirpdeskService();
}
