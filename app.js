/**
 * Chirpdesk Self-Serve Dashboard Controller
 * --------------------------------------------------------------------------
 * Connects dashboard.html to FastAPI (/api/*) with Supabase JWT Auth and
 * workspace-scoped Supabase Realtime updates.
 */

(function () {
  "use strict";

  const VIEW_META = {
    dashboard: {
      panelId: "viewDashboard",
      title: "Shop Dashboard",
      subtitle: "Live Shop Memory completeness, AI replies & recent WhatsApp activity"
    },
    inbox: {
      panelId: "viewInbox",
      title: "Inbox",
      subtitle: "Live two-way WhatsApp conversations with per-contact AI toggle"
    },
    "shop-memory": {
      panelId: "viewShopMemory",
      title: "Shop Memory",
      subtitle: "Manage products, FAQs, policies & test your AI before going live"
    },
    "send-messages": {
      panelId: "viewSendMessages",
      title: "Send Messages",
      subtitle: "Draft customer broadcasts with AI & enforce Meta 24-hour eligibility"
    },
    "rate-alerts": {
      panelId: "viewRateAlerts",
      title: "Daily Rates",
      subtitle: "Live commodity & service rates synced to Gemini AI"
    },
    contacts: {
      panelId: "viewContacts",
      title: "Contacts",
      subtitle: "All WhatsApp customers, opted-in subscribers & Needs Human flags"
    },
    settings: {
      panelId: "viewSettings",
      title: "Settings",
      subtitle: "Shop profile, Meta WhatsApp connection & AI fallback controls"
    }
  };

  const state = {
    session: null,
    user: null,
    workspace: null,
    migrationReady: true,
    activeView: "dashboard",

    overview: null,
    contacts: [],
    inboxFilter: "all",
    inboxSearch: "",
    activeContactId: null,
    activeMessages: [],

    memoryItems: [],
    memoryTab: "all",
    memorySearch: "",
    extractedDrafts: [],
    testAiHistory: [],
    testAiHasStarted: false,
    testAiLoading: false,

    rates: [],
    broadcasts: [],
    contactsFilter: "all",
    contactsSearch: "",
    parsedCsvRows: [],

    onboardingStep: 1
  };

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, type = "info") {
    const container = $("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    let colorCls = "bg-card text-charcoal border-card-border";
    if (type === "success") colorCls = "bg-emerald-600 text-white border-emerald-700";
    if (type === "error") colorCls = "bg-red-600 text-white border-red-700";
    if (type === "warning") colorCls = "bg-amber-600 text-white border-amber-700";

    toast.className = `pointer-events-auto px-4 py-2.5 rounded-brand-sm border shadow-float text-xs font-semibold max-w-sm ${colorCls}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  function handleApiError(err, fallbackMsg = "Action failed") {
    if (err && err.status === 401) {
      window.location.href = "login.html";
      return;
    }
    showToast((err && err.message) || fallbackMsg, "error");
  }

  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove("hidden");
    el.classList.add("flex");
  }

  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add("hidden");
    el.classList.remove("flex");
  }

  function initials(name) {
    const parts = String(name || "U").trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (parts[0][0] || "U").toUpperCase();
  }

  // ---------------------------------------------------------------------------
  // Theme & Mobile Drawer
  // ---------------------------------------------------------------------------
  function syncThemeLabel() {
    const isDark = document.documentElement.classList.contains("dark");
    const label = $("themeToggleLabel");
    if (label) label.textContent = isDark ? "Light" : "Dark";
  }

  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    localStorage.setItem("chirpdesk_theme", isDark ? "dark" : "light");
    syncThemeLabel();
  }

  function toggleMobileSidebar(show) {
    const sidebar = $("appSidebar");
    const overlay = $("mobileSidebarOverlay");
    if (!sidebar || !overlay) return;
    if (show) {
      sidebar.classList.remove("-translate-x-full");
      overlay.classList.remove("hidden");
    } else {
      sidebar.classList.add("-translate-x-full");
      overlay.classList.add("hidden");
    }
  }

  // ---------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------
  function navigate(viewKey, pushHash = true) {
    const key = VIEW_META[viewKey] ? viewKey : "dashboard";
    state.activeView = key;

    document.querySelectorAll(".view-panel").forEach((panel) => {
      panel.classList.remove("active");
    });
    const activePanel = $(VIEW_META[key].panelId);
    if (activePanel) activePanel.classList.add("active");

    document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
      const isMatch = btn.getAttribute("data-view") === key;
      btn.classList.toggle("active", isMatch);
      if (!isMatch) {
        btn.classList.add("text-muted");
      } else {
        btn.classList.remove("text-muted");
      }
    });

    if ($("pageTitle")) $("pageTitle").textContent = VIEW_META[key].title;
    if ($("pageSubtitle")) $("pageSubtitle").textContent = VIEW_META[key].subtitle;

    if (pushHash && window.location.hash !== `#${key}`) {
      history.replaceState(null, "", `#${key}`);
    }

    toggleMobileSidebar(false);

    // Trigger fresh view load
    if (key === "dashboard") loadOverview();
    if (key === "inbox") loadInboxContacts();
    if (key === "shop-memory") loadMemoryItems();
    if (key === "send-messages") {
      refreshBroadcastEligibility();
      loadBroadcastHistory();
    }
    if (key === "rate-alerts") loadRateAlerts();
    if (key === "contacts") loadDirectoryContacts();
    if (key === "settings") populateSettingsForms();
  }

  // ---------------------------------------------------------------------------
  // Workspace Chrome & Health Indicators
  // ---------------------------------------------------------------------------
  async function refreshHealthStatus() {
    const pill = $("webhookHealthPill");
    if (!pill) return;
    try {
      const h = await window.chirpdesk.getHealth();
      state.migrationReady = h.migration_ready !== false;
      pill.innerHTML = `<span class="w-2 h-2 rounded-full bg-status-success"></span><span>API Online</span>`;
      pill.className = "hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800";

      const migBanner = $("migrationBanner");
      if (migBanner) {
        migBanner.classList.toggle("hidden", state.migrationReady);
      }
    } catch {
      pill.innerHTML = `<span class="w-2 h-2 rounded-full bg-red-500"></span><span>API Offline</span>`;
      pill.className = "hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200";
    }
  }

  function updateDemoQuotaBadge(remaining) {
    const ws = state.workspace || {};
    if (!ws.is_demo) return;
    if (typeof remaining === "number") {
      ws.demo_ai_remaining = remaining;
    }
    const rem = typeof ws.demo_ai_remaining === "number" ? ws.demo_ai_remaining : 20;
    const lim = ws.demo_ai_limit || 20;
    const el = $("demoAiQuotaBadge");
    if (el) el.textContent = `${rem}/${lim} AI tests left/hr`;
  }

  function renderWorkspaceChrome() {
    const ws = state.workspace || {};
    const isDemo = Boolean(ws.is_demo);

    if ($("sidebarWorkspaceName")) $("sidebarWorkspaceName").textContent = ws.name || "My Shop";
    if ($("sidebarCategoryTag")) $("sidebarCategoryTag").textContent = String(ws.category || "SHOP").toUpperCase();
    if ($("sidebarOwnerName")) $("sidebarOwnerName").textContent = ws.owner_name || state.user?.email || "Shop Owner";
    if ($("sidebarAuthUserEmail")) $("sidebarAuthUserEmail").textContent = state.user?.email || "";
    if ($("userAvatarBadge")) $("userAvatarBadge").textContent = initials(ws.owner_name || ws.name || state.user?.email);

    $("demoModeBanner")?.classList.toggle("hidden", !isDemo);
    $("overviewExampleDataPill")?.classList.toggle("hidden", !isDemo);
    $("ratesExampleBadge")?.classList.toggle("hidden", !isDemo);
    $("settingsDemoLockBanner")?.classList.toggle("hidden", !isDemo);
    if (isDemo) updateDemoQuotaBadge();

    const waPill = $("whatsappStatusPill");
    if (waPill) {
      if (isDemo) {
        waPill.innerHTML = `<span class="w-2 h-2 rounded-full bg-primary"></span><span>Demo: No Real Sends</span>`;
        waPill.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary-light text-primary-deep border border-primary-border transition";
      } else if (ws.whatsapp_connected) {
        waPill.innerHTML = `<span class="w-2 h-2 rounded-full bg-status-success"></span><span>WhatsApp Connected</span>`;
        waPill.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800 transition";
      } else {
        waPill.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-500"></span><span>WhatsApp Not Connected</span>`;
        waPill.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 transition";
      }
    }

    const obBanner = $("onboardingIncompleteBanner");
    if (obBanner) {
      obBanner.classList.toggle("hidden", Boolean(ws.onboarding_completed) || isDemo);
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 1: Overview Dashboard
  // ---------------------------------------------------------------------------
  async function loadOverview() {
    try {
      const data = await window.chirpdesk.getOverview();
      state.overview = data;
      if (data.workspace) {
        state.workspace = data.workspace;
        renderWorkspaceChrome();
      }

      const comp = data.completeness || { percent: 0, summary: "", missing: [] };
      $("completenessPercentBadge").textContent = `${comp.percent}%`;
      $("completenessSummaryText").textContent = comp.summary || "Keep adding Shop Memory details";
      $("completenessBar").style.width = `${comp.percent}%`;

      const missingEl = $("completenessMissingList");
      if (missingEl) {
        const missing = comp.missing || [];
        missingEl.innerHTML = missing.length
          ? missing.map((m) => `<span class="px-2.5 py-1 rounded-full bg-canvas border border-card-border text-muted">Missing: ${escapeHtml(m)}</span>`).join("")
          : `<span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200">Shop Memory looks healthy and complete</span>`;
      }

      const st = data.stats || {};
      $("statTotalContacts").textContent = st.total_contacts ?? 0;
      $("statNeedsHumanContacts").textContent = st.needs_human_contacts ?? 0;
      $("statCustomerMessages").textContent = st.customer_messages ?? 0;
      $("statTotalMessages").textContent = st.total_messages ?? 0;
      $("statAiReplies").textContent = st.ai_replies ?? 0;
      $("statMemoryCount").textContent = st.active_memory_items ?? 0;
      $("statAgentReplies").textContent = st.agent_replies ?? 0;

      const nhBadge = $("inboxNeedsHumanBadge");
      if (nhBadge) {
        const nh = st.needs_human_contacts || 0;
        nhBadge.textContent = nh;
        nhBadge.classList.toggle("hidden", nh <= 0);
      }

      const ratesEl = $("overviewRatesList");
      const rates = data.rates || [];
      ratesEl.innerHTML = rates.length
        ? rates.map((r) => `
            <div class="flex items-center justify-between p-2.5 rounded-brand-sm bg-canvas border border-card-border">
              <div>
                <p class="font-semibold text-charcoal">${escapeHtml(r.item_name)}</p>
                <p class="text-[11px] text-muted">${escapeHtml(r.unit || "")}${r.change_amount ? ` • ${r.trend === "down" ? "▼" : r.trend === "up" ? "▲" : "•"} ₹${Math.abs(Number(r.change_amount)).toLocaleString("en-IN")}` : ""}</p>
              </div>
              <span class="font-mono font-bold text-charcoal">₹${Number(r.current_rate || 0).toLocaleString("en-IN")}</span>
            </div>
          `).join("")
        : `<p class="text-xs text-muted">No daily rates saved yet. Useful for jewellery, groceries or daily pricing.</p>`;

      const evEl = $("overviewRecentEvents");
      const events = data.recent_events || [];
      evEl.innerHTML = events.length
        ? events.map((ev) => `
            <div class="flex items-start justify-between gap-3 p-2.5 rounded-brand-sm bg-canvas border border-card-border">
              <div class="min-w-0">
                <p class="font-semibold text-charcoal truncate">${escapeHtml(ev.title)}</p>
                <p class="text-[11px] text-muted truncate">${escapeHtml(ev.desc)}</p>
              </div>
              <span class="text-[10px] text-muted shrink-0">${window.chirpdesk.timeAgo(ev.created_at)}</span>
            </div>
          `).join("")
        : `<p class="text-xs text-muted">No messages yet. Connect Meta WhatsApp or use Test Your AI inside Shop Memory.</p>`;
    } catch (err) {
      handleApiError(err, "Could not load dashboard overview");
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 2: Live Inbox
  // ---------------------------------------------------------------------------
  async function loadInboxContacts(preserveActive = true) {
    try {
      const data = await window.chirpdesk.listContacts({
        filter: state.inboxFilter === "needs_human" ? "needs_human" : "all",
        search: state.inboxSearch
      });
      state.contacts = data.contacts || [];
      renderInboxContacts();

      if (state.contacts.length) {
        const exists = state.contacts.some((c) => c.id === state.activeContactId);
        if (!preserveActive || !exists) {
          selectInboxContact(state.contacts[0].id);
        } else if (state.activeContactId) {
          updateActiveContactHeaderAndDetails();
        }
      } else {
        state.activeContactId = null;
        updateActiveContactHeaderAndDetails();
      }
    } catch (err) {
      handleApiError(err, "Failed to load inbox threads");
    }
  }

  function renderInboxContacts() {
    const listEl = $("inboxContactList");
    if (!listEl) return;

    if (!state.contacts.length) {
      listEl.innerHTML = `<div class="p-6 text-center text-xs text-muted">No customer conversations match this filter.</div>`;
      return;
    }

    listEl.innerHTML = state.contacts.map((c) => {
      const active = c.id === state.activeContactId;
      const isNeedsHuman = c.status === "needs_human";
      const badgeCls = isNeedsHuman
        ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
        : "bg-primary-light text-primary-deep";
      const badgeLabel = isNeedsHuman ? "Needs Human" : "AI Auto";

      return `
        <button type="button" data-select-contact="${escapeHtml(c.id)}"
          class="w-full text-left p-3 hover:bg-canvas transition flex items-start gap-2.5 ${active ? "bg-primary-light/60 border-l-2 border-primary" : ""}">
          <div class="w-8 h-8 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
            ${escapeHtml(initials(c.full_name))}
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1">
              <p class="text-xs font-bold text-charcoal truncate">${escapeHtml(c.full_name)}</p>
              <span class="text-[10px] text-muted shrink-0">${window.chirpdesk.timeAgo(c.updated_at)}</span>
            </div>
            <p class="text-[11px] font-mono text-muted truncate">${escapeHtml(c.phone_number)}</p>
            <div class="flex items-center gap-1.5 mt-1">
              <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded ${badgeCls}">${badgeLabel}</span>
              ${c.eligible_24h ? `<span class="text-[10px] text-status-success font-medium">24h Open</span>` : `<span class="text-[10px] text-muted">24h Closed</span>`}
            </div>
          </div>
        </button>
      `;
    }).join("");

    listEl.querySelectorAll("[data-select-contact]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectInboxContact(btn.getAttribute("data-select-contact"));
      });
    });
  }

  async function selectInboxContact(contactId) {
    state.activeContactId = contactId;
    renderInboxContacts();
    updateActiveContactHeaderAndDetails();

    const area = $("chatMessagesArea");
    if (area) area.innerHTML = `<p class="text-xs text-muted p-4 text-center">Loading messages...</p>`;

    try {
      const res = await window.chirpdesk.listMessages(contactId);
      state.activeMessages = res.messages || [];
      renderChatMessages();
    } catch (err) {
      handleApiError(err, "Could not load messages");
    }
  }

  function updateActiveContactHeaderAndDetails() {
    const contact = state.contacts.find((c) => c.id === state.activeContactId) || null;
    const aiBtn = $("aiAutoToggleBtn");
    const winBadge = $("chatWindow24hBadge");
    const tmplRow = $("chatTemplateRow");
    const hint = $("chatComposerHint");

    if (!contact) {
      $("chatCustomerAvatar").textContent = "?";
      $("chatCustomerName").textContent = "No conversation selected";
      $("chatCustomerMeta").textContent = "Add a contact or wait for a customer WhatsApp message";
      if (aiBtn) aiBtn.classList.add("hidden");
      if (winBadge) winBadge.classList.add("hidden");
      if (tmplRow) tmplRow.classList.add("hidden");
      return;
    }

    $("chatCustomerAvatar").textContent = initials(contact.full_name);
    $("chatCustomerName").textContent = contact.full_name || contact.phone_number;
    $("chatCustomerMeta").textContent = `${contact.phone_number}${contact.city ? " • " + contact.city : ""}`;

    // 24h Window Badge & Template fallback bar
    const is24h = Boolean(contact.eligible_24h);
    if (winBadge) {
      winBadge.classList.remove("hidden");
      if (is24h) {
        winBadge.textContent = "24h Window Open";
        winBadge.className = "text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800";
      } else {
        winBadge.textContent = "24h Closed (Template Only)";
        winBadge.className = "text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800";
      }
    }
    if (tmplRow) tmplRow.classList.toggle("hidden", is24h);
    if (hint) {
      hint.classList.toggle("hidden", is24h);
      hint.textContent = "Customer has not messaged within 24h. Meta requires an approved Template name above to initiate outreach.";
    }

    // Per-contact AI AUTO switch
    if (aiBtn) {
      const isAiOn = contact.status !== "needs_human";
      aiBtn.classList.remove("hidden");
      aiBtn.classList.add("inline-flex");
      $("aiAutoLabel").textContent = isAiOn ? "AI AUTO ON" : "HUMAN ONLY";
      $("aiAutoSwitch").className = `w-8 h-4 rounded-full relative inline-flex items-center px-0.5 transition ${isAiOn ? "bg-primary" : "bg-amber-500"}`;
      $("aiAutoKnob").className = `w-3 h-3 rounded-full bg-white transition-transform ${isAiOn ? "translate-x-4" : "translate-x-0"}`;
    }

    // Right Detail Panel
    $("detailAvatar").textContent = initials(contact.full_name);
    $("detailName").textContent = contact.full_name || "Customer";
    $("detailPhone").textContent = contact.phone_number || "—";
    $("detailCity").textContent = contact.city || "India";
    $("detailNotes").value = contact.custom_notes || "";
    $("detailOptedInCheckbox").checked = contact.opted_in !== false;

    const tagsEl = $("detailTagsContainer");
    const tags = contact.tags || [];
    tagsEl.innerHTML = tags.length
      ? tags.map((t) => `<span class="px-2 py-0.5 rounded-full bg-primary-light text-primary-deep border border-primary-border text-[11px] font-medium">${escapeHtml(t)}</span>`).join("")
      : `<span class="text-xs text-muted">No tags yet</span>`;
  }

  function renderChatMessages() {
    const area = $("chatMessagesArea");
    if (!area) return;

    if (!state.activeMessages.length) {
      area.innerHTML = `
        <div class="h-full flex flex-col items-center justify-center text-center text-muted text-xs">
          <i data-lucide="message-square" class="w-8 h-8 mb-2 opacity-40"></i>
          <p>No messages yet with this contact.</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    area.innerHTML = state.activeMessages.map((m) => {
      const isCustomer = m.sender_type === "customer";
      const isAi = m.sender_type === "ai";
      const isDemoMsg = Boolean(m.metadata?.is_demo || m.metadata?.simulated);
      const demoTag = !isCustomer && isDemoMsg
        ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-white/20 text-[9px] font-medium">Demo: not actually sent</span>`
        : "";
      const align = isCustomer ? "justify-start" : "justify-end";
      const bubbleCls = isCustomer
        ? "bg-card border border-card-border text-charcoal"
        : isAi
          ? "bg-primary text-white"
          : "bg-slate-800 text-white dark:bg-slate-700";
      const senderTag = isCustomer ? "Customer" : isAi ? "AI Auto-Reply" : "Shop Agent";

      return `
        <div class="flex ${align}">
          <div class="max-w-[82%] rounded-brand-sm px-3.5 py-2.5 text-xs shadow-soft ${bubbleCls}">
            <div class="flex items-center justify-between gap-3 mb-1 opacity-85 text-[10px] font-semibold">
              <span>${senderTag}${demoTag}</span>
              <span>${window.chirpdesk.timeAgo(m.created_at)}</span>
            </div>
            <p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(m.content)}</p>
            ${!isCustomer && m.delivery_status ? `<p class="text-[9px] mt-1 opacity-75 text-right">Status: ${escapeHtml(m.delivery_status)}</p>` : ""}
          </div>
        </div>
      `;
    }).join("");

    area.scrollTop = area.scrollHeight;
  }

  // ---------------------------------------------------------------------------
  // VIEW 3: Shop Memory + Magic Draft Extractor + Prompt Preview + Test AI
  // ---------------------------------------------------------------------------
  async function loadMemoryItems() {
    try {
      const res = await window.chirpdesk.listMemory(state.memoryTab, state.memorySearch);
      state.memoryItems = res.items || [];
      renderMemoryItems();
      if (!state.testAiHasStarted && !state.testAiLoading) {
        renderTestAiEmptyState("Ask any customer question below to test your Shop Memory.");
      }
      syncTestAiComposer();
    } catch (err) {
      handleApiError(err, "Failed to load Shop Memory items");
    }
  }

  function renderMemoryItems() {
    const container = $("memoryItemsList");
    if (!container) return;

    if (!state.memoryItems.length) {
      container.innerHTML = `
        <div class="bg-card border border-card-border rounded-brand p-6 text-center space-y-2">
          <p class="text-sm font-semibold text-charcoal">No Shop Memory items in this tab yet</p>
          <p class="text-xs text-muted">Click "Add Memory Item" or paste text above so Gemini AI answers accurately.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = state.memoryItems.map((item) => {
      const active = item.is_active !== false;
      return `
        <div class="bg-card border border-card-border rounded-brand p-4 shadow-card flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${active ? "" : "opacity-60"}">
          <div class="space-y-1 min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-primary-light text-primary-deep border border-primary-border">${escapeHtml(item.type)}</span>
              <h4 class="text-sm font-bold text-charcoal">${escapeHtml(item.title)}</h4>
              ${!active ? `<span class="text-[10px] px-2 py-0.5 rounded bg-canvas border border-card-border text-muted">Paused</span>` : ""}
            </div>
            <p class="text-xs text-charcoal-soft whitespace-pre-wrap leading-relaxed">${escapeHtml(item.content)}</p>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-mem-toggle="${escapeHtml(item.id)}"
              class="px-2.5 py-1 rounded-lg bg-canvas border border-card-border text-[11px] font-semibold hover:border-primary transition">
              ${active ? "Pause" : "Enable"}
            </button>
            <button type="button" data-mem-edit="${escapeHtml(item.id)}"
              class="px-2.5 py-1 rounded-lg bg-canvas border border-card-border text-[11px] font-semibold hover:border-primary transition">
              Edit
            </button>
            <button type="button" data-mem-del="${escapeHtml(item.id)}"
              class="px-2.5 py-1 rounded-lg bg-canvas border border-card-border text-[11px] font-semibold text-status-danger hover:border-red-300 transition">
              Delete
            </button>
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll("[data-mem-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-mem-toggle");
        const item = state.memoryItems.find((x) => x.id === id);
        if (!item) return;
        try {
          await window.chirpdesk.updateMemory(id, { is_active: !(item.is_active !== false) });
          await loadMemoryItems();
        } catch (err) {
          handleApiError(err);
        }
      });
    });

    container.querySelectorAll("[data-mem-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-mem-edit");
        const item = state.memoryItems.find((x) => x.id === id);
        if (!item) return;
        $("memoryModalTitle").textContent = "Edit Shop Memory Item";
        $("memEditId").value = item.id;
        $("memItemType").value = item.type || "product";
        $("memItemTitle").value = item.title || "";
        $("memItemContent").value = item.content || "";
        openModal("memoryItemModal");
      });
    });

    container.querySelectorAll("[data-mem-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-mem-del");
        try {
          await window.chirpdesk.deleteMemory(id);
          showToast("Memory item deleted", "success");
          await loadMemoryItems();
        } catch (err) {
          handleApiError(err);
        }
      });
    });
  }

  function renderExtractedDrafts() {
    const box = $("extractorDraftReview");
    const cards = $("extractorDraftCards");
    if (!box || !cards) return;

    if (!state.extractedDrafts.length) {
      box.classList.add("hidden");
      cards.innerHTML = "";
      return;
    }

    box.classList.remove("hidden");
    cards.innerHTML = state.extractedDrafts.map((d, idx) => `
      <div class="p-3 rounded-brand-sm bg-canvas border border-primary-border space-y-2">
        <div class="flex items-center justify-between gap-2">
          <label class="inline-flex items-center gap-2 text-xs font-bold text-primary-deep cursor-pointer">
            <input type="checkbox" class="draft-accept-cb rounded text-primary" data-draft-idx="${idx}" checked>
            <span>DRAFT • Include</span>
          </label>
          <select class="draft-type-sel px-2 py-1 text-[11px] bg-card border border-card-border rounded" data-draft-idx="${idx}">
            <option value="product" ${d.type === "product" ? "selected" : ""}>Product</option>
            <option value="faq" ${d.type === "faq" ? "selected" : ""}>FAQ</option>
            <option value="policy" ${d.type === "policy" ? "selected" : ""}>Policy</option>
            <option value="note" ${d.type === "note" ? "selected" : ""}>Note</option>
          </select>
        </div>
        <input type="text" class="draft-title-inp w-full px-2.5 py-1.5 text-xs font-semibold bg-card border border-card-border rounded"
          data-draft-idx="${idx}" value="${escapeHtml(d.title)}">
        <textarea rows="2" class="draft-content-inp w-full px-2.5 py-1.5 text-xs bg-card border border-card-border rounded"
          data-draft-idx="${idx}">${escapeHtml(d.content)}</textarea>
      </div>
    `).join("");
  }

  function buildShopSuggestionChips() {
    const ws = state.workspace || {};
    const cat = String(ws.category || "").toLowerCase();
    const items = state.memoryItems || [];
    const activeProds = items.filter((i) => i.is_active !== false && i.type === "product");
    const chips = [
      "Aap kab tak khule ho?",
      "Delivery hai kya?",
      "Payment kaise karein?"
    ];

    if (cat.includes("restaurant") || cat.includes("cafe")) {
      chips.push("Menu me kya milta hai?");
    } else if (cat.includes("jewel")) {
      chips.push("Aaj 22K gold ka rate kya hai?");
    } else if (activeProds.length) {
      chips.push(`${activeProds[0].title} ka price kya hai?`);
    } else {
      chips.push("Menu me kya milta hai?");
    }
    return chips.slice(0, 4);
  }

  function renderTestAiEmptyState(noteText = "Ask any customer question below to test your Shop Memory.") {
    const chatEl = $("testAiChatMessages");
    const chipsWrap = $("testAiChipsWrap");
    if (chatEl) {
      chatEl.innerHTML = `
        <div class="h-full flex flex-col items-center justify-center text-center px-3">
          <div class="w-9 h-9 rounded-full bg-primary-light text-primary-deep border border-primary-border flex items-center justify-center text-xs font-bold mb-2">AI</div>
          <p class="text-xs font-medium text-muted">${escapeHtml(noteText)}</p>
        </div>
      `;
    }
    if (chipsWrap) {
      const chips = buildShopSuggestionChips();
      chipsWrap.innerHTML = chips
        .map((q) => `
          <button type="button" data-test-q="${escapeHtml(q)}"
            class="px-2.5 py-1 rounded-full bg-canvas border border-card-border text-[11px] font-medium text-charcoal hover:border-primary hover:bg-primary-light/40 transition">
            ${escapeHtml(q)}
          </button>
        `)
        .join("");
      chipsWrap.classList.remove("hidden");
      chipsWrap.querySelectorAll("[data-test-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (state.testAiLoading) return;
          const q = btn.getAttribute("data-test-q") || "";
          const inp = $("testAiQuestionInput");
          if (inp) {
            inp.value = q;
            syncTestAiComposer();
            inp.value = "";
            syncTestAiComposer();
          }
          runTestAiQuestion(q, { appendUserBubble: true });
        });
      });
    }
  }

  function syncTestAiComposer() {
    const inp = $("testAiQuestionInput");
    const btn = $("testAiSendBtn");
    if (!inp || !btn) return;
    inp.style.height = "auto";
    const clamped = Math.min(Math.max(inp.scrollHeight, 36), 88);
    inp.style.height = `${clamped}px`;
    btn.disabled = state.testAiLoading || !inp.value.trim();
  }

  async function runTestAiQuestion(questionText, { appendUserBubble = true } = {}) {
    const q = (questionText || "").trim();
    if (!q || state.testAiLoading) return;

    const chatEl = $("testAiChatMessages");
    const chipsWrap = $("testAiChipsWrap");
    if (!chatEl) return;

    if (!state.testAiHasStarted) {
      chatEl.innerHTML = "";
    }
    state.testAiHasStarted = true;
    state.testAiLoading = true;
    if (chipsWrap) chipsWrap.classList.add("hidden");
    syncTestAiComposer();

    if (appendUserBubble) {
      chatEl.insertAdjacentHTML(
        "beforeend",
        `<div class="flex justify-end"><div class="max-w-[85%] rounded-2xl rounded-br-xs px-3.5 py-2 text-xs bg-primary text-white whitespace-pre-wrap leading-relaxed shadow-soft">${escapeHtml(q)}</div></div>`
      );
    }

    $("testAiTypingBubble")?.remove();
    chatEl.insertAdjacentHTML(
      "beforeend",
      `<div id="testAiTypingBubble" class="flex items-end gap-2">
        <div class="w-7 h-7 rounded-full bg-primary-light text-primary-deep border border-primary-border text-[10px] font-bold flex items-center justify-center shrink-0">AI</div>
        <div class="rounded-2xl rounded-bl-xs px-3.5 py-2.5 text-xs bg-card border border-card-border shadow-soft flex items-center gap-1.5 text-muted">
          <span class="flex items-center gap-1" aria-label="AI typing">
            <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style="animation-delay:0ms"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style="animation-delay:150ms"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style="animation-delay:300ms"></span>
          </span>
          <span class="text-[11px] ml-1">typing...</span>
        </div>
      </div>`
    );
    chatEl.scrollTop = chatEl.scrollHeight;

    try {
      const historyContext = state.testAiHistory.slice(-6);
      const res = await window.chirpdesk.testAi(q, historyContext);
      if (typeof res.demo_ai_remaining === "number") updateDemoQuotaBadge(res.demo_ai_remaining);
      state.testAiHistory.push({ sender_type: "customer", content: q });
      state.testAiHistory.push({ sender_type: "ai", content: res.reply });
      if (state.testAiHistory.length > 20) state.testAiHistory = state.testAiHistory.slice(-20);

      $("testAiTypingBubble")?.remove();

      const rawUsed = res.used_items || res.used_memory_items || [];
      const usedPills = rawUsed
        .map((u) => {
          const label = typeof u === "string" ? u : (u?.title || u?.type || "Shop Memory");
          return `<span class="px-2 py-0.5 rounded bg-canvas border border-card-border text-[10px] text-charcoal">${escapeHtml(label)}</span>`;
        })
        .join("");

      const usedCollapsible = rawUsed.length
        ? `<details class="pt-1.5 border-t border-card-border text-[11px]">
            <summary class="cursor-pointer select-none font-semibold text-muted hover:text-charcoal">
              Used these memory items (${rawUsed.length})
            </summary>
            <div class="flex flex-wrap gap-1 mt-1.5">${usedPills}</div>
          </details>`
        : "";

      const needsHumanPill = res.needs_human
        ? `<p class="text-[10px] font-bold text-amber-700 dark:text-amber-300">Flagged as Needs Human (${escapeHtml(res.reason || "missing memory")})</p>`
        : "";

      chatEl.insertAdjacentHTML(
        "beforeend",
        `<div class="flex items-end gap-2">
          <div class="w-7 h-7 rounded-full bg-primary-light text-primary-deep border border-primary-border text-[10px] font-bold flex items-center justify-center shrink-0">AI</div>
          <div class="max-w-[88%] rounded-2xl rounded-bl-xs p-3 text-xs bg-card border border-card-border shadow-soft space-y-2">
            <p class="text-charcoal whitespace-pre-wrap leading-relaxed">${escapeHtml(res.reply)}</p>
            ${needsHumanPill}
            ${usedCollapsible}
          </div>
        </div>`
      );
      chatEl.scrollTop = chatEl.scrollHeight;
    } catch (err) {
      $("testAiTypingBubble")?.remove();
      if (err && err.status === 401) {
        window.location.href = "login.html";
        return;
      }

      const isRateLimit = err && err.status === 429;
      const errHeadline = isRateLimit
        ? (err.message || "Too many AI test requests right now. Please wait a moment and try again.")
        : "AI abhi jawab nahi de paya, dobara try karein";
      const errDetail = !isRateLimit && err?.message ? `<p class="text-[10px] opacity-80">${escapeHtml(err.message)}</p>` : "";

      const errEl = document.createElement("div");
      errEl.className = "flex items-start gap-2 test-ai-error-card";
      errEl.innerHTML = `
        <div class="w-7 h-7 rounded-full bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800 text-[10px] font-bold flex items-center justify-center shrink-0">!</div>
        <div class="max-w-[88%] rounded-brand-sm p-3 text-xs bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-200 space-y-2">
          <p class="font-semibold">${escapeHtml(errHeadline)}</p>
          ${errDetail}
          <button type="button" class="test-ai-retry-btn px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold transition">
            Retry
          </button>
        </div>
      `;
      errEl.querySelector(".test-ai-retry-btn")?.addEventListener("click", () => {
        errEl.remove();
        runTestAiQuestion(q, { appendUserBubble: false });
      });
      chatEl.appendChild(errEl);
      chatEl.scrollTop = chatEl.scrollHeight;
    } finally {
      $("testAiTypingBubble")?.remove();
      state.testAiLoading = false;
      syncTestAiComposer();
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 4: Send Messages (AI Draft + 24h Eligibility + Broadcast)
  // ---------------------------------------------------------------------------
  async function refreshBroadcastEligibility() {
    const audience = $("broadcastAudienceSelect")?.value || "all";
    const tag = $("broadcastTagInput")?.value || "";
    try {
      const res = await window.chirpdesk.getBroadcastEligibility(audience, tag);
      $("eligibilityHeadline").textContent =
        `${res.total_matching} matching • ${res.eligible_now_count} ready now (24h open) • ${res.needs_template_count} need approved template`;
      $("eligibilitySubline").textContent = res.needs_template_count > 0 && !($("broadcastTemplateInput")?.value || "").trim()
        ? "Contacts outside the 24h window will be skipped unless you provide an approved Meta template name below."
        : "Eligible contacts will receive your WhatsApp message directly.";
    } catch (err) {
      $("eligibilityHeadline").textContent = "Could not check audience eligibility";
    }
  }

  async function loadBroadcastHistory() {
    const listEl = $("broadcastHistoryList");
    if (!listEl) return;
    try {
      const res = await window.chirpdesk.listBroadcasts();
      state.broadcasts = res.broadcasts || [];
      if (!state.broadcasts.length) {
        listEl.innerHTML = `<p class="text-xs text-muted">No broadcasts sent yet.</p>`;
        return;
      }
      listEl.innerHTML = state.broadcasts.map((b) => `
        <div class="p-3 rounded-brand-sm bg-canvas border border-card-border space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-charcoal truncate">${escapeHtml(b.name || "Shop Broadcast")}</span>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary-light text-primary-deep">${escapeHtml(b.status || "completed")}</span>
          </div>
          <p class="text-[11px] text-muted truncate">${escapeHtml(b.message_text || b.template_name || "")}</p>
          <p class="text-[10px] text-muted">Sent: ${b.sent_count ?? 0} / Target: ${b.total_recipients ?? 0} • ${window.chirpdesk.timeAgo(b.created_at)}</p>
        </div>
      `).join("");
    } catch (err) {
      handleApiError(err, "Failed to load broadcast history");
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 5: Daily Rates
  // ---------------------------------------------------------------------------
  async function loadRateAlerts() {
    try {
      const res = await window.chirpdesk.listRateAlerts();
      state.rates = res.rates || [];
      renderRateAlerts();
    } catch (err) {
      handleApiError(err, "Failed to load Daily Rates");
    }
  }

  function renderRateAlerts() {
    const tbody = $("rateAlertsTableBody");
    const preview = $("ratePreviewBubble");
    if (!tbody) return;

    if (!state.rates.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-muted">No daily rates added yet. Click "+ Add Rate" to add one.</td></tr>`;
      if (preview) preview.textContent = "Add your shop's daily rates to preview the WhatsApp rate card.";
      return;
    }

    tbody.innerHTML = state.rates.map((r) => {
      const sym = r.trend === "up" ? "▲" : r.trend === "down" ? "▼" : "•";
      const chg = Number(r.change_amount || 0);
      const trendLabel = chg ? `${sym} ₹${Math.abs(chg).toLocaleString("en-IN")}` : "Flat";
      return `
      <tr class="hover:bg-canvas/60">
        <td class="py-2.5 pr-3 font-semibold text-charcoal">${escapeHtml(r.item_name)}</td>
        <td class="py-2.5 px-3 text-muted">${escapeHtml(r.unit || "")}</td>
        <td class="py-2.5 px-3 font-mono font-bold text-charcoal">₹${Number(r.current_rate || 0).toLocaleString("en-IN")}</td>
        <td class="py-2.5 px-3 text-muted">${escapeHtml(trendLabel)}</td>
        <td class="py-2.5 pl-3 text-right space-x-2">
          <button type="button" data-rate-edit="${escapeHtml(r.id)}" class="text-primary font-semibold hover:underline">Edit</button>
          <button type="button" data-rate-del="${escapeHtml(r.id)}" class="text-status-danger font-semibold hover:underline">Delete</button>
        </td>
      </tr>`;
    }).join("");

    const lines = [`*${String(state.workspace?.name || "Our Shop").toUpperCase()} - DAILY RATES*`, ""];
    state.rates.forEach((r) => {
      const sym = r.trend === "up" ? "▲" : r.trend === "down" ? "▼" : "•";
      const chg = Number(r.change_amount || 0);
      const chgTxt = chg ? ` (${sym} ₹${Math.abs(chg).toLocaleString("en-IN")})` : "";
      lines.push(`• ${r.item_name}: *₹${Number(r.current_rate || 0).toLocaleString("en-IN")}* ${r.unit || ""}${chgTxt}`);
    });
    lines.push("", "_Reply to inquire or place an order._");
    if (preview) preview.textContent = lines.join("\n");

    tbody.querySelectorAll("[data-rate-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.rates.find((x) => x.id === btn.getAttribute("data-rate-edit"));
        if (!item) return;
        $("rateModalTitle").textContent = "Edit Daily Rate";
        $("editRateId").value = item.id;
        $("rateCommodityName").value = item.item_name || "";
        $("rateUnit").value = item.unit || "per 10g";
        $("rateValue").value = item.current_rate ?? "";
        $("rateTrend").value = item.trend || "flat";
        $("rateChangeAmount").value = item.change_amount ?? 0;
        openModal("addRateModal");
      });
    });

    tbody.querySelectorAll("[data-rate-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await window.chirpdesk.deleteRateAlert(btn.getAttribute("data-rate-del"));
          showToast("Rate deleted", "success");
          await loadRateAlerts();
        } catch (err) {
          handleApiError(err);
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // VIEW 6: Contacts & CSV Import
  // ---------------------------------------------------------------------------
  async function loadDirectoryContacts() {
    try {
      const res = await window.chirpdesk.listContacts({
        filter: state.contactsFilter,
        search: state.contactsSearch
      });
      const rows = res.contacts || [];
      const tbody = $("contactsTableBody");
      if (!tbody) return;

      if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-muted">No contacts found. Add a contact or import a CSV file.</td></tr>`;
        return;
      }

      tbody.innerHTML = rows.map((c) => {
        const tagsHtml = (c.tags || [])
          .map((t) => `<span class="px-2 py-0.5 rounded-full bg-canvas border border-card-border text-[10px]">${escapeHtml(t)}</span>`)
          .join(" ");
        const isNeedsHuman = c.status === "needs_human";
        return `
          <tr class="hover:bg-canvas/60">
            <td class="py-2.5 pr-3">
              <p class="font-bold text-charcoal">${escapeHtml(c.full_name)}</p>
              <p class="text-[10px] text-muted">${escapeHtml(c.city || "India")}</p>
            </td>
            <td class="py-2.5 px-3 font-mono text-charcoal">${escapeHtml(c.phone_number)}</td>
            <td class="py-2.5 px-3">
              ${c.eligible_24h
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200">24h Open</span>`
            : `<span class="px-2 py-0.5 rounded-full text-[10px] bg-canvas border border-card-border text-muted">Closed</span>`}
            </td>
            <td class="py-2.5 px-3">
              <button type="button" data-toggle-optin="${escapeHtml(c.id)}" data-cur-optin="${c.opted_in !== false ? "1" : "0"}"
                class="px-2 py-0.5 rounded-full text-[10px] font-semibold border ${c.opted_in !== false ? "bg-primary-light text-primary-deep border-primary-border" : "bg-canvas text-muted border-card-border"}">
                ${c.opted_in !== false ? "Opted-in" : "Opted-out"}
              </button>
            </td>
            <td class="py-2.5 px-3"><div class="flex flex-wrap gap-1">${tagsHtml}</div></td>
            <td class="py-2.5 px-3">
              <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${isNeedsHuman ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" : "bg-primary-light text-primary-deep"}">
                ${isNeedsHuman ? "Needs Human" : "AI Auto"}
              </span>
            </td>
            <td class="py-2.5 pl-3 text-right">
              <button type="button" data-open-chat="${escapeHtml(c.id)}"
                class="text-primary font-semibold hover:underline">
                Open Chat →
              </button>
            </td>
          </tr>
        `;
      }).join("");

      tbody.querySelectorAll("[data-open-chat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.activeContactId = btn.getAttribute("data-open-chat");
          navigate("inbox");
        });
      });

      tbody.querySelectorAll("[data-toggle-optin]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const cid = btn.getAttribute("data-toggle-optin");
          const cur = btn.getAttribute("data-cur-optin") === "1";
          try {
            await window.chirpdesk.patchContact(cid, { opted_in: !cur });
            await loadDirectoryContacts();
          } catch (err) {
            handleApiError(err);
          }
        });
      });
    } catch (err) {
      handleApiError(err, "Failed to load Contacts");
    }
  }

  function parseCsvText(csvText) {
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return [];

    const splitLine = (line) => {
      const cells = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === "," && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    };

    const headerCells = splitLine(lines[0]).map((h) => h.toLowerCase());
    const hasHeader = headerCells.some((h) => ["name", "full_name", "phone", "phone_number", "mobile"].includes(h));
    const startIdx = hasHeader ? 1 : 0;

    const colIdx = {
      name: hasHeader ? headerCells.findIndex((h) => h.includes("name")) : 0,
      phone: hasHeader ? headerCells.findIndex((h) => h.includes("phone") || h.includes("mobile") || h.includes("whatsapp")) : 1,
      city: hasHeader ? headerCells.findIndex((h) => h.includes("city")) : 2,
      tags: hasHeader ? headerCells.findIndex((h) => h.includes("tag")) : 3
    };

    const parsed = [];
    for (let i = startIdx; i < lines.length; i++) {
      const cols = splitLine(lines[i]);
      const name = cols[colIdx.name >= 0 ? colIdx.name : 0] || "";
      const phone = cols[colIdx.phone >= 0 ? colIdx.phone : 1] || "";
      const city = colIdx.city >= 0 ? (cols[colIdx.city] || "India") : "India";
      const tagsRaw = colIdx.tags >= 0 ? (cols[colIdx.tags] || "") : "";
      const tags = tagsRaw ? tagsRaw.split(/[;|]/).map((t) => t.trim()).filter(Boolean) : ["Customer"];
      if (name && phone) {
        parsed.push({ full_name: name, phone_number: phone, city, tags, opted_in: true });
      }
    }
    return parsed;
  }

  // ---------------------------------------------------------------------------
  // VIEW 7: Settings
  // ---------------------------------------------------------------------------
  function populateSettingsForms() {
    const ws = state.workspace || {};
    const isDemo = Boolean(ws.is_demo);
    const timings = ws.timings || {};
    const policies = ws.policies || {};

    $("setShopName").value = ws.name || "";
    $("setShopCategory").value = ws.category === "Jeweller" ? "Jewellery" : (ws.category || "Retail");
    $("setOwnerName").value = ws.owner_name || "";
    $("setShopPhone").value = ws.phone || "";
    $("setShopCity").value = ws.city || "";
    $("setMapsLink").value = ws.maps_link || "";
    $("setShopAddress").value = ws.address || "";
    $("setTimingsSummary").value = timings.summary || "";
    $("setPaymentMethods").value = Array.isArray(policies.payment_methods)
      ? policies.payment_methods.join(", ")
      : (policies.payment_methods || policies.payments || "");
    $("setDeliveryPolicy").value = policies.delivery_area || policies.delivery || "";
    $("setReturnPolicy").value = policies.return_policy || policies.returns || "";

    $("setPhoneNumberId").value = ws.phone_number_id || "";
    $("setWabaId").value = ws.waba_id || "";

    // Lock restricted fields cleanly in Demo Mode
    $("setShopName").disabled = isDemo;
    $("setShopPhone").disabled = isDemo;
    $("setPhoneNumberId").disabled = isDemo;
    $("setWabaId").disabled = isDemo;
    if ($("settingsWhatsappSubmitBtn")) $("settingsWhatsappSubmitBtn").disabled = isDemo;

    const waBadge = $("settingsWaBadge");
    if (waBadge) {
      if (isDemo) {
        waBadge.textContent = "Demo Locked";
        waBadge.className = "text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary-light text-primary-deep border border-primary-border";
      } else if (ws.whatsapp_connected) {
        waBadge.textContent = "Connected";
        waBadge.className = "text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200";
      } else {
        waBadge.textContent = "Not Connected";
        waBadge.className = "text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200";
      }
    }

    $("settingsWebhookUrl").textContent = `${window.chirpdesk.backendUrl}/webhook`;

    $("setAiEnabled").checked = ws.ai_enabled !== false;
    $("setAiLanguage").value = ws.language || "Hinglish";
    $("setAiTone").value = ws.tone || "friendly";
    $("setAiFallbackMsg").value = ws.ai_fallback_message || "Namaste! Main abhi owner se pooch kar batata hoon.";
  }

  // ---------------------------------------------------------------------------
  // 4-Step Self-Serve Onboarding Wizard
  // ---------------------------------------------------------------------------
  function addOnboardingProductRow(name = "", details = "") {
    const container = $("obProductRows");
    if (!container) return;
    const row = document.createElement("div");
    row.className = "grid grid-cols-1 sm:grid-cols-12 gap-2 items-center ob-prod-row";
    row.innerHTML = `
      <input type="text" placeholder="Product / Service Name" value="${escapeHtml(name)}"
        class="sm:col-span-5 px-3 py-2 bg-canvas border border-card-border rounded-lg ob-prod-name">
      <input type="text" placeholder="Price, variants, warranty or making charge" value="${escapeHtml(details)}"
        class="sm:col-span-6 px-3 py-2 bg-canvas border border-card-border rounded-lg ob-prod-details">
      <button type="button" class="sm:col-span-1 text-muted hover:text-status-danger text-xs font-bold ob-prod-remove">✕</button>
    `;
    row.querySelector(".ob-prod-remove").addEventListener("click", () => row.remove());
    container.appendChild(row);
  }

  function renderOnboardingStep() {
    const step = state.onboardingStep;
    const titles = {
      1: "Tell us about your shop",
      2: "Set timings & policies",
      3: "What do you sell?",
      4: "FAQs, tone & fallback"
    };
    $("obStepPill").textContent = `Step ${step} of 4`;
    $("obStepTitle").textContent = titles[step] || "";
    $("obProgressBar").style.width = `${step * 25}%`;

    [1, 2, 3, 4].forEach((n) => {
      $(`obStep${n}`).classList.toggle("hidden", n !== step);
    });
    $("obBackBtn").classList.toggle("hidden", step === 1);
    $("obNextBtn").textContent = step === 4 ? "Finish & Launch Dashboard" : "Save & Continue";
  }

  function openOnboardingWizard() {
    const ws = state.workspace || {};
    state.onboardingStep = 1;
    $("obShopName").value = ws.name || "";
    $("obCategory").value = ws.category || "Retail";
    $("obOwnerName").value = ws.owner_name || "";
    $("obPhone").value = ws.phone || "";
    $("obCity").value = ws.city || "";
    $("obMapsLink").value = ws.maps_link || "";
    $("obAddress").value = ws.address || "";

    $("obTimingsSummary").value = ws.timings?.summary || "";
    $("obDelivery").value = ws.policies?.delivery || "";
    $("obReturns").value = ws.policies?.returns || "";
    $("obPayments").value = ws.policies?.payments || "Cash, UPI (GPay / PhonePe)";

    $("obLanguage").value = ws.language || "Hinglish";
    $("obTone").value = ws.tone || "friendly";
    $("obFallbackMsg").value = ws.ai_fallback_message || "Namaste! Iske baare mein main apne owner se check karke abhi batata hoon.";

    const rowsEl = $("obProductRows");
    rowsEl.innerHTML = "";
    if ($("obCategory").value === "Jewellery") {
      addOnboardingProductRow("22K Gold Jewellery", "916 BIS HUID hallmarked; making charges starting 10%");
      addOnboardingProductRow("Silver Pooja & Gift Articles", "999 & 925 pure silver with exchange bill");
    } else {
      addOnboardingProductRow("", "");
      addOnboardingProductRow("", "");
    }

    renderOnboardingStep();
    openModal("onboardingModal");
  }

  async function advanceOnboardingWizard() {
    const step = state.onboardingStep;
    const nextBtn = $("obNextBtn");
    nextBtn.disabled = true;

    try {
      if (step === 1) {
        const name = $("obShopName").value.trim();
        if (!name) {
          showToast("Please enter your shop name", "warning");
          return;
        }
        const res = await window.chirpdesk.updateWorkspace({
          name,
          category: $("obCategory").value,
          owner_name: $("obOwnerName").value.trim(),
          phone: $("obPhone").value.trim(),
          city: $("obCity").value.trim(),
          maps_link: $("obMapsLink").value.trim(),
          address: $("obAddress").value.trim()
        });
        state.workspace = res.workspace;
        renderWorkspaceChrome();
        state.onboardingStep = 2;
        renderOnboardingStep();
        return;
      }

      if (step === 2) {
        const res = await window.chirpdesk.updateWorkspace({
          timings: { summary: $("obTimingsSummary").value.trim() },
          policies: {
            delivery: $("obDelivery").value.trim(),
            returns: $("obReturns").value.trim(),
            payments: $("obPayments").value.trim()
          }
        });
        state.workspace = res.workspace;
        state.onboardingStep = 3;
        renderOnboardingStep();
        return;
      }

      if (step === 3) {
        const items = [];
        document.querySelectorAll(".ob-prod-row").forEach((row) => {
          const title = row.querySelector(".ob-prod-name")?.value.trim();
          const content = row.querySelector(".ob-prod-details")?.value.trim();
          if (title && content) {
            items.push({ type: "product", title, content, is_active: true });
          }
        });
        if (items.length) {
          await window.chirpdesk.batchCreateMemory(items);
        }
        state.onboardingStep = 4;
        renderOnboardingStep();
        return;
      }

      if (step === 4) {
        const q1 = $("obFaqQ1").value.trim();
        const a1 = $("obFaqA1").value.trim();
        if (q1 && a1) {
          await window.chirpdesk.createMemory({ type: "faq", title: q1, content: a1, is_active: true });
        }
        const res = await window.chirpdesk.updateWorkspace({
          language: $("obLanguage").value,
          tone: $("obTone").value,
          ai_fallback_message: $("obFallbackMsg").value.trim(),
          onboarding_completed: true
        });
        state.workspace = res.workspace;
        renderWorkspaceChrome();
        closeModal("onboardingModal");
        showToast("Shop setup complete! Your AI assistant is ready.", "success");
        await loadOverview();
      }
    } catch (err) {
      handleApiError(err, "Could not save onboarding step");
    } finally {
      nextBtn.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Bind All Interactive Event Listeners
  // ---------------------------------------------------------------------------
  function bindEvents() {
    // Theme & Mobile Navigation
    $("themeToggleBtn")?.addEventListener("click", toggleTheme);
    $("mobileMenuBtn")?.addEventListener("click", () => toggleMobileSidebar(true));
    $("closeMobileSidebarBtn")?.addEventListener("click", () => toggleMobileSidebar(false));
    $("mobileSidebarOverlay")?.addEventListener("click", () => toggleMobileSidebar(false));

    // Sidebar + Cross-view Links
    document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-view")));
    });
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-goto")));
    });
    $("whatsappStatusPill")?.addEventListener("click", () => navigate("settings"));

    // Sign Out & Persistent Demo Banner Actions
    $("signOutBtn")?.addEventListener("click", async () => {
      await window.chirpdesk.signOut({ isDemo: Boolean(state.workspace?.is_demo) });
      window.location.href = "login.html";
    });

    $("demoSignUpBtn")?.addEventListener("click", async () => {
      await window.chirpdesk.signOut({ isDemo: Boolean(state.workspace?.is_demo) });
      window.location.href = "login.html?mode=signup";
    });

    $("demoResetBtn")?.addEventListener("click", async () => {
      const btn = $("demoResetBtn");
      btn.disabled = true;
      btn.textContent = "Resetting...";
      try {
        await window.chirpdesk.resetDemoWorkspace();
        showToast("Demo data restored cleanly!", "success");
        navigate(state.activeView, false);
        await loadOverview();
      } catch (err) {
        handleApiError(err, "Failed to reset demo data");
      } finally {
        btn.disabled = false;
        btn.textContent = "Reset demo data";
      }
    });

    // Generic Modal Close Buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
    });

    // Onboarding Triggers
    $("reopenOnboardingBtn")?.addEventListener("click", openOnboardingWizard);
    $("bannerStartOnboardingBtn")?.addEventListener("click", openOnboardingWizard);
    $("overviewOnboardingBtn")?.addEventListener("click", openOnboardingWizard);
    $("settingsReopenOnboardingBtn")?.addEventListener("click", openOnboardingWizard);
    $("obCloseBtn")?.addEventListener("click", () => closeModal("onboardingModal"));
    $("obBackBtn")?.addEventListener("click", () => {
      if (state.onboardingStep > 1) {
        state.onboardingStep -= 1;
        renderOnboardingStep();
      }
    });
    $("obNextBtn")?.addEventListener("click", advanceOnboardingWizard);
    $("obSameEveryDayBtn")?.addEventListener("click", () => {
      $("obTimingsSummary").value = "Mon–Sat 10:00 AM – 8:30 PM, Sunday Closed";
    });
    $("obAddProductRowBtn")?.addEventListener("click", () => addOnboardingProductRow("", ""));

    // Inbox Controls
    document.querySelectorAll(".inbox-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.inboxFilter = btn.getAttribute("data-inbox-filter");
        document.querySelectorAll(".inbox-filter-btn").forEach((b) => {
          const on = b === btn;
          b.className = on
            ? "inbox-filter-btn px-2.5 py-1 rounded-full text-xs font-semibold bg-primary text-white"
            : "inbox-filter-btn px-2.5 py-1 rounded-full text-xs font-semibold bg-canvas text-muted border border-card-border";
        });
        loadInboxContacts(false);
      });
    });

    $("inboxSearchInput")?.addEventListener("input", (e) => {
      state.inboxSearch = e.target.value;
      loadInboxContacts(true);
    });

    document.querySelectorAll("[data-quick-reply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const inp = $("chatMessageInput");
        if (inp) {
          inp.value = btn.getAttribute("data-quick-reply");
          inp.focus();
        }
      });
    });

    $("aiAutoToggleBtn")?.addEventListener("click", async () => {
      const contact = state.contacts.find((c) => c.id === state.activeContactId);
      if (!contact) return;
      const nextStatus = contact.status === "needs_human" ? "auto_resolved" : "needs_human";
      try {
        const res = await window.chirpdesk.patchContact(contact.id, { status: nextStatus });
        Object.assign(contact, res.contact);
        renderInboxContacts();
        updateActiveContactHeaderAndDetails();
        showToast(nextStatus === "needs_human" ? "AI paused for this chat (Human takeover)" : "AI Auto-Reply resumed", "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    $("saveContactNotesBtn")?.addEventListener("click", async () => {
      if (!state.activeContactId) return;
      try {
        const res = await window.chirpdesk.patchContact(state.activeContactId, {
          custom_notes: $("detailNotes").value.trim(),
          opted_in: $("detailOptedInCheckbox").checked
        });
        const idx = state.contacts.findIndex((c) => c.id === state.activeContactId);
        if (idx >= 0) state.contacts[idx] = { ...state.contacts[idx], ...res.contact };
        showToast("Customer details saved", "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    $("addTagBtn")?.addEventListener("click", async () => {
      const contact = state.contacts.find((c) => c.id === state.activeContactId);
      if (!contact) return;
      const newTag = window.prompt("Enter tag name (e.g., VIP Client, Bridal):");
      if (!newTag || !newTag.trim()) return;
      const nextTags = Array.from(new Set([...(contact.tags || []), newTag.trim()]));
      try {
        const res = await window.chirpdesk.patchContact(contact.id, { tags: nextTags });
        Object.assign(contact, res.contact);
        updateActiveContactHeaderAndDetails();
        showToast("Tag added", "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    $("chatComposerForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.activeContactId) {
        showToast("Select a customer first", "warning");
        return;
      }
      const msg = $("chatMessageInput").value.trim();
      if (!msg) return;
      const tmpl = $("replyTemplateInput")?.value.trim() || null;

      const sendBtn = $("sendReplyBtn");
      sendBtn.disabled = true;
      try {
        const res = await window.chirpdesk.sendManualReply({
          contactId: state.activeContactId,
          message: msg,
          templateName: tmpl
        });
        $("chatMessageInput").value = "";
        if (res.message) {
          state.activeMessages.push(res.message);
          renderChatMessages();
        } else {
          await selectInboxContact(state.activeContactId);
        }
        if (res.is_demo) {
          showToast("Demo: not actually sent (logged locally for preview)", "info");
        } else if (res.status === "meta_error") {
          showToast(res.meta_result?.error || "Saved in log, but Meta API returned an error.", "warning");
        } else {
          showToast("Reply sent via WhatsApp", "success");
        }
      } catch (err) {
        handleApiError(err, "Failed to send WhatsApp reply");
      } finally {
        sendBtn.disabled = false;
      }
    });

    // Shop Memory Controls
    document.querySelectorAll(".memory-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.memoryTab = btn.getAttribute("data-memory-tab");
        document.querySelectorAll(".memory-tab-btn").forEach((b) => {
          b.className = b === btn
            ? "memory-tab-btn px-3 py-1 rounded-full text-xs font-semibold bg-primary text-white"
            : "memory-tab-btn px-3 py-1 rounded-full text-xs font-semibold bg-canvas text-muted border border-card-border";
        });
        loadMemoryItems();
      });
    });

    $("memorySearchInput")?.addEventListener("input", (e) => {
      state.memorySearch = e.target.value;
      loadMemoryItems();
    });

    $("openAddMemoryBtn")?.addEventListener("click", () => {
      $("memoryModalTitle").textContent = "Add Shop Memory Item";
      $("memEditId").value = "";
      $("memItemType").value = state.memoryTab !== "all" ? state.memoryTab : "product";
      $("memItemTitle").value = "";
      $("memItemContent").value = "";
      openModal("memoryItemModal");
    });

    $("memoryItemForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = $("memEditId").value.trim();
      const payload = {
        type: $("memItemType").value,
        title: $("memItemTitle").value.trim(),
        content: $("memItemContent").value.trim()
      };
      try {
        if (editId) {
          await window.chirpdesk.updateMemory(editId, payload);
          showToast("Memory item updated", "success");
        } else {
          await window.chirpdesk.createMemory(payload);
          showToast("Added to Shop Memory", "success");
        }
        closeModal("memoryItemModal");
        await loadMemoryItems();
      } catch (err) {
        handleApiError(err);
      }
    });

    $("openPromptPreviewBtn")?.addEventListener("click", async () => {
      openModal("promptPreviewModal");
      $("promptPreviewBody").textContent = "Compiling exact Shop Memory prompt...";
      try {
        const res = await window.chirpdesk.getPromptPreview();
        $("promptPreviewStats").textContent =
          `${res.char_count} / ${res.max_chars} chars • ${res.active_items_count} active memory items included`;
        $("promptPreviewBody").textContent = res.prompt || "(Empty)";
      } catch (err) {
        $("promptPreviewBody").textContent = err.message;
      }
    });

    $("extractMemoryBtn")?.addEventListener("click", async () => {
      const raw = $("memoryExtractorInput").value.trim();
      if (raw.length < 10) {
        showToast("Please paste at least 10 characters about your shop.", "warning");
        return;
      }
      const btn = $("extractMemoryBtn");
      btn.disabled = true;
      try {
        const res = await window.chirpdesk.extractMemoryDrafts(raw);
        if (typeof res.demo_ai_remaining === "number") updateDemoQuotaBadge(res.demo_ai_remaining);
        state.extractedDrafts = res.drafts || [];
        renderExtractedDrafts();
        if (!state.extractedDrafts.length) {
          showToast("AI could not extract structured items from that text.", "warning");
        } else {
          showToast(`Extracted ${state.extractedDrafts.length} DRAFT items — review and save below.`, "info");
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        btn.disabled = false;
      }
    });

    $("discardDraftsBtn")?.addEventListener("click", () => {
      state.extractedDrafts = [];
      renderExtractedDrafts();
    });

    $("saveExtractedDraftsBtn")?.addEventListener("click", async () => {
      const selected = [];
      document.querySelectorAll(".draft-accept-cb").forEach((cb) => {
        if (!cb.checked) return;
        const idx = cb.getAttribute("data-draft-idx");
        const type = document.querySelector(`.draft-type-sel[data-draft-idx="${idx}"]`)?.value || "note";
        const title = document.querySelector(`.draft-title-inp[data-draft-idx="${idx}"]`)?.value.trim() || "";
        const content = document.querySelector(`.draft-content-inp[data-draft-idx="${idx}"]`)?.value.trim() || "";
        if (title && content) selected.push({ type, title, content, is_active: true });
      });
      if (!selected.length) {
        showToast("Select at least one valid draft to save.", "warning");
        return;
      }
      try {
        await window.chirpdesk.batchCreateMemory(selected);
        state.extractedDrafts = [];
        $("memoryExtractorInput").value = "";
        renderExtractedDrafts();
        showToast(`Saved ${selected.length} items to Shop Memory`, "success");
        await loadMemoryItems();
      } catch (err) {
        handleApiError(err);
      }
    });

    // Test Your AI Sandbox
    const testInp = $("testAiQuestionInput");
    function submitTestAiInput() {
      if (!testInp || state.testAiLoading) return;
      const val = testInp.value.trim();
      if (!val) return;
      testInp.value = "";
      syncTestAiComposer();
      runTestAiQuestion(val, { appendUserBubble: true });
    }

    if (testInp) {
      testInp.addEventListener("input", syncTestAiComposer);
      testInp.addEventListener("change", syncTestAiComposer);
      testInp.addEventListener("keyup", syncTestAiComposer);
      testInp.addEventListener("compositionend", syncTestAiComposer);
      testInp.addEventListener("paste", () => setTimeout(syncTestAiComposer, 0));
      testInp.addEventListener("focus", () => {
        syncTestAiComposer();
        setTimeout(() => {
          testInp.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }, 150);
      });
      testInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          submitTestAiInput();
        }
      });
    }

    $("testAiForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      submitTestAiInput();
    });

    $("testAiResetBtn")?.addEventListener("click", () => {
      state.testAiHistory = [];
      state.testAiHasStarted = false;
      state.testAiLoading = false;
      $("testAiTypingBubble")?.remove();
      renderTestAiEmptyState("Conversation cleared. Ask any customer question below.");
      syncTestAiComposer();
    });

    renderTestAiEmptyState();
    syncTestAiComposer();

    // Send Messages / Broadcasts
    $("broadcastAudienceSelect")?.addEventListener("change", () => {
      const val = $("broadcastAudienceSelect").value;
      $("broadcastTagWrap").classList.toggle("hidden", val !== "tag");
      refreshBroadcastEligibility();
    });
    $("broadcastTagInput")?.addEventListener("input", () => refreshBroadcastEligibility());
    $("checkEligibilityBtn")?.addEventListener("click", refreshBroadcastEligibility);
    $("broadcastTemplateInput")?.addEventListener("input", refreshBroadcastEligibility);
    $("broadcastMessageInput")?.addEventListener("input", (e) => {
      $("broadcastPreviewText").textContent = e.target.value || "Your message preview will appear here...";
    });

    $("aiDraftBtn")?.addEventListener("click", async () => {
      const intent = $("aiDraftIntentInput").value.trim();
      if (!intent) {
        showToast("Enter what you want to announce first.", "warning");
        return;
      }
      const btn = $("aiDraftBtn");
      btn.disabled = true;
      btn.textContent = "Drafting...";
      try {
        const res = await window.chirpdesk.aiDraftMessage(intent);
        if (typeof res.demo_ai_remaining === "number") updateDemoQuotaBadge(res.demo_ai_remaining);
        $("broadcastMessageInput").value = res.draft || "";
        $("broadcastPreviewText").textContent = res.draft || "";
        showToast("AI draft generated — edit before sending", "success");
      } catch (err) {
        handleApiError(err);
      } finally {
        btn.disabled = false;
        btn.textContent = "Generate Draft";
      }
    });

    $("broadcastForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("broadcastMessageInput").value.trim();
      if (!msg) return;

      const btn = $("sendBroadcastBtn");
      btn.disabled = true;
      try {
        const res = await window.chirpdesk.sendBroadcast({
          name: $("broadcastNameInput").value.trim() || null,
          audience: $("broadcastAudienceSelect").value,
          tag: $("broadcastTagInput").value.trim() || null,
          message: msg,
          template_name: $("broadcastTemplateInput").value.trim() || null,
          template_language: $("broadcastTemplateLangInput").value.trim() || "en"
        });
        const box = $("broadcastResultBanner");
        box.classList.remove("hidden");
        box.className = "rounded-brand-sm p-3 text-xs border bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-100";
        const demoNote = res.is_demo ? "Demo: not actually sent • " : "";
        box.textContent = `${demoNote}Broadcast complete — Logged Sent: ${res.sent_count}, Skipped (24h window closed): ${res.skipped_count}, Failed: ${res.failed_count}.`;
        showToast(res.is_demo ? "Demo: not actually sent (logged locally)" : "Broadcast run finished", res.is_demo ? "info" : "success");
        await loadBroadcastHistory();
      } catch (err) {
        handleApiError(err, "Broadcast failed");
      } finally {
        btn.disabled = false;
      }
    });

    // Daily Rates
    $("openAddRateModalBtn")?.addEventListener("click", () => {
      $("rateModalTitle").textContent = "Add Daily Rate Item";
      $("editRateId").value = "";
      $("rateCommodityName").value = "";
      $("rateUnit").value = "per 10g";
      $("rateValue").value = "";
      $("rateTrend").value = "flat";
      $("rateChangeAmount").value = "0";
      openModal("addRateModal");
    });

    $("addRateForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = $("editRateId").value.trim();
      const itemName = $("rateCommodityName").value.trim();
      const itemCode = itemName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 28) || "item";
      const payload = {
        item_code: itemCode,
        item_name: itemName,
        unit: $("rateUnit").value.trim() || "unit",
        current_rate: Number($("rateValue").value),
        change_amount: Number($("rateChangeAmount").value || 0),
        trend: $("rateTrend").value || "flat"
      };
      try {
        if (editId) {
          await window.chirpdesk.updateRateAlert(editId, payload);
          showToast("Rate updated", "success");
        } else {
          await window.chirpdesk.createRateAlert(payload);
          showToast("Daily rate added", "success");
        }
        closeModal("addRateModal");
        await loadRateAlerts();
      } catch (err) {
        handleApiError(err);
      }
    });

    $("testRatesBtn")?.addEventListener("click", async () => {
      const phone = window.prompt("Enter WhatsApp number with country code to test (must have messaged in last 24h):", state.workspace?.phone || "");
      if (phone === null || !phone.trim()) return;
      try {
        const res = await window.chirpdesk.testRateAlerts(phone.trim());
        const st = $("rateActionStatus");
        st.classList.remove("hidden");
        if (res.is_demo) {
          st.className = "rounded-brand-sm p-3 text-xs border bg-primary-light border-primary-border text-primary-deep";
          st.textContent = `Demo: not actually sent — Rate preview verified for ${phone.trim()}.`;
        } else if (res.meta_result?.success) {
          st.className = "rounded-brand-sm p-3 text-xs border bg-emerald-50 border-emerald-200 text-emerald-800";
          st.textContent = `Test rate card sent to ${phone.trim()}.`;
        } else {
          st.className = "rounded-brand-sm p-3 text-xs border bg-amber-50 border-amber-200 text-amber-800";
          st.textContent = `Meta send reported: ${res.meta_result?.error || "Check phone or 24h window."}`;
        }
      } catch (err) {
        handleApiError(err);
      }
    });

    $("broadcastRatesBtn")?.addEventListener("click", async () => {
      try {
        const res = await window.chirpdesk.broadcastRateAlerts();
        const st = $("rateActionStatus");
        st.classList.remove("hidden");
        st.className = "rounded-brand-sm p-3 text-xs border bg-primary-light border-primary-border text-primary-deep";
        const demoPrefix = res.is_demo ? "Demo: not actually sent — " : "";
        st.textContent = `${demoPrefix}Rate update finished — Logged Sent: ${res.sent_count}, Skipped (>24h): ${res.skipped_count}, Failed: ${res.failed_count}.`;
        showToast(res.is_demo ? "Demo: not actually sent" : "Daily Rates broadcast processed", res.is_demo ? "info" : "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    // Contacts & CSV
    document.querySelectorAll(".contact-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.contactsFilter = btn.getAttribute("data-contact-filter");
        document.querySelectorAll(".contact-filter-btn").forEach((b) => {
          b.className = b === btn
            ? "contact-filter-btn px-3 py-1 rounded-full text-xs font-semibold bg-primary text-white"
            : "contact-filter-btn px-3 py-1 rounded-full text-xs font-semibold bg-canvas text-muted border border-card-border";
        });
        loadDirectoryContacts();
      });
    });

    $("contactsSearchInput")?.addEventListener("input", (e) => {
      state.contactsSearch = e.target.value;
      loadDirectoryContacts();
    });

    $("openAddContactBtn")?.addEventListener("click", () => openModal("addContactModal"));
    $("addContactForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const tagsRaw = $("newContactTags").value.trim();
      const tags = tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : ["Customer"];
      try {
        await window.chirpdesk.createContact({
          full_name: $("newContactName").value.trim(),
          phone_number: $("newContactPhone").value.trim(),
          city: $("newContactCity").value.trim() || "India",
          tags,
          opted_in: $("newContactOptedIn").checked
        });
        $("addContactForm").reset();
        closeModal("addContactModal");
        showToast("Contact saved", "success");
        await loadDirectoryContacts();
      } catch (err) {
        handleApiError(err);
      }
    });

    $("openImportCsvBtn")?.addEventListener("click", () => {
      state.parsedCsvRows = [];
      $("csvFileInput").value = "";
      $("csvPreviewBox").classList.add("hidden");
      $("confirmCsvImportBtn").disabled = true;
      openModal("importCsvModal");
    });

    $("csvFileInput")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      state.parsedCsvRows = parseCsvText(text);
      const box = $("csvPreviewBox");
      box.classList.remove("hidden");
      if (!state.parsedCsvRows.length) {
        box.innerHTML = `<p class="text-status-danger">No valid rows found. Ensure CSV has name and phone columns.</p>`;
        $("confirmCsvImportBtn").disabled = true;
        return;
      }
      box.innerHTML = `<p class="font-bold text-charcoal mb-1">Previewing ${state.parsedCsvRows.length} contacts:</p>` +
        state.parsedCsvRows.slice(0, 8).map((r) => `<p class="font-mono text-[11px] text-muted">${escapeHtml(r.full_name)} • ${escapeHtml(r.phone_number)} • ${escapeHtml(r.city)}</p>`).join("");
      $("confirmCsvImportBtn").disabled = false;
    });

    $("confirmCsvImportBtn")?.addEventListener("click", async () => {
      if (!state.parsedCsvRows.length) return;
      try {
        const res = await window.chirpdesk.importContactsCsv(state.parsedCsvRows);
        closeModal("importCsvModal");
        showToast(`Imported ${res.imported_count} contacts (${res.skipped_count} skipped)`, "success");
        await loadDirectoryContacts();
      } catch (err) {
        handleApiError(err);
      }
    });

    // Settings Forms
    $("settingsProfileForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const isDemo = Boolean(state.workspace?.is_demo);
        const body = {
          category: $("setShopCategory").value,
          owner_name: $("setOwnerName").value.trim(),
          city: $("setShopCity").value.trim(),
          maps_link: $("setMapsLink").value.trim(),
          address: $("setShopAddress").value.trim(),
          timings: { summary: $("setTimingsSummary").value.trim() },
          policies: {
            ...(state.workspace?.policies || {}),
            payment_methods: $("setPaymentMethods").value.trim(),
            delivery_area: $("setDeliveryPolicy").value.trim(),
            return_policy: $("setReturnPolicy").value.trim()
          }
        };
        if (!isDemo) {
          body.name = $("setShopName").value.trim();
          body.phone = $("setShopPhone").value.trim();
        }
        const res = await window.chirpdesk.updateWorkspace(body);
        state.workspace = res.workspace;
        renderWorkspaceChrome();
        showToast("Shop profile & policies updated", "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    $("settingsWhatsappForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await window.chirpdesk.updateWorkspace({
          phone_number_id: $("setPhoneNumberId").value.trim() || null,
          waba_id: $("setWabaId").value.trim() || null
        });
        state.workspace = res.workspace;
        renderWorkspaceChrome();
        populateSettingsForms();
        showToast("WhatsApp Phone Number ID saved", "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    $("settingsAiForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await window.chirpdesk.updateWorkspace({
          ai_enabled: $("setAiEnabled").checked,
          language: $("setAiLanguage").value,
          tone: $("setAiTone").value,
          ai_fallback_message: $("setAiFallbackMsg").value.trim()
        });
        state.workspace = res.workspace;
        showToast("AI controls saved", "success");
      } catch (err) {
        handleApiError(err);
      }
    });

    // Realtime Handlers
    window.chirpdesk.on("realtime:message", (payload) => {
      const msg = payload?.new;
      if (!msg) return;
      if (state.activeView === "inbox" && msg.contact_id === state.activeContactId) {
        const exists = state.activeMessages.some((m) => m.id === msg.id);
        if (!exists) {
          state.activeMessages.push(msg);
          renderChatMessages();
        }
      }
      if (state.activeView === "dashboard") loadOverview();
      if (state.activeView === "inbox") loadInboxContacts(true);
    });

    window.chirpdesk.on("realtime:contact", () => {
      if (state.activeView === "inbox") loadInboxContacts(true);
      if (state.activeView === "contacts") loadDirectoryContacts();
    });

    window.chirpdesk.on("realtime:rate_alert", () => {
      if (state.activeView === "rate-alerts") loadRateAlerts();
      if (state.activeView === "dashboard") loadOverview();
    });

    window.chirpdesk.on("realtime:memory", () => {
      if (state.activeView === "shop-memory") loadMemoryItems();
    });

    window.addEventListener("hashchange", () => {
      const hashView = window.location.hash.replace("#", "").trim();
      if (hashView && VIEW_META[hashView]) navigate(hashView, false);
    });
  }

  // ---------------------------------------------------------------------------
  // Bootstrap Authenticated App
  // ---------------------------------------------------------------------------
  async function init() {
    syncThemeLabel();
    if (window.lucide) lucide.createIcons();

    if (!window.chirpdesk) {
      window.location.href = "login.html";
      return;
    }

    const { session, user } = await window.chirpdesk.getSession();
    if (!session || !user) {
      window.location.href = "login.html";
      return;
    }

    state.session = session;
    state.user = user;

    window.chirpdesk.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT" || !nextSession) {
        window.location.href = "login.html";
      }
    });

    bindEvents();
    await refreshHealthStatus();

    try {
      const wsRes = await window.chirpdesk.getWorkspace();
      state.workspace = wsRes.workspace;
      if (wsRes.migration && wsRes.migration.migration_ready === false) {
        state.migrationReady = false;
        $("migrationBanner")?.classList.remove("hidden");
      }
      renderWorkspaceChrome();
      if (state.workspace?.id) {
        window.chirpdesk.setupRealtime(state.workspace.id);
      }

      // First-time onboarding auto-open if shop setup isn't completed yet
      if (state.workspace && !state.workspace.onboarding_completed) {
        openOnboardingWizard();
      }
    } catch (err) {
      handleApiError(err, "Could not load your shop workspace");
    } finally {
      $("authLoadingOverlay")?.classList.add("hidden");
    }

    const hashView = window.location.hash.replace("#", "").trim();
    navigate(VIEW_META[hashView] ? hashView : "dashboard", false);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
