    const aiTestChatForm = document.getElementById('aiTestChatForm');
    const aiTestInput = document.getElementById('aiTestInput');
    const aiTestChatStream = document.getElementById('aiTestChatStream');

    if (aiTestChatForm && aiTestInput && aiTestChatStream) {
      aiTestChatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = aiTestInput.value.trim();
        if (!q) return;
        aiTestInput.value = '';

        // Append user bubble
        const userDiv = document.createElement('div');
        userDiv.className = 'flex justify-end';
        userDiv.innerHTML = `
          <div class="bg-card border border-card-border p-2.5 rounded-brand-sm rounded-tr-none max-w-[85%]">
            <p class="text-charcoal">${q}</p>
            <span class="text-[9px] text-muted block text-right mt-1">You</span>
          </div>
        `;
        aiTestChatStream.appendChild(userDiv);
        aiTestChatStream.scrollTop = aiTestChatStream.scrollHeight;

        // Simulate intelligent Hinglish response
        setTimeout(() => {
          let reply = "Namaste ji! Sharma Jewellers me aapka swagat hai. Kripya batayein hum aapki kya sahayata kar sakte hain?";
          const lower = q.toLowerCase();
          if (lower.includes('rate') || lower.includes('gold') || lower.includes('sona') || lower.includes('bhav')) {
            reply = "Namaste! 🙏 Aaj ka 22K Hallmarked Gold rate ₹71,920/10g hai aur 24K rate ₹78,450/10g hai. Kya aap design catalogue dekhna chahenge?";
          } else if (lower.includes('time') || lower.includes('timing') || lower.includes('khula') || lower.includes('open')) {
            reply = "Hamara MI Road showroom subah 10:00 AM se raat 8:30 PM tak open rehta hai (Monday to Saturday).";
          } else if (lower.includes('discount') || lower.includes('making') || lower.includes('banwai')) {
            reply = "Wedding season me flat 9% making charges chal rahe hain! Special wedding budget ke liye main aapki chat hamare store owner Rajesh Sharma ji ko transfer kar raha hoon.";
          }

          const botDiv = document.createElement('div');
          botDiv.className = 'flex justify-start';
          botDiv.innerHTML = `
            <div class="bg-canvas border border-slate-accent/30 p-2.5 rounded-brand-sm rounded-tl-none max-w-[85%]">
              <p class="text-charcoal">${reply}</p>
              <span class="text-[9px] text-slate-accent block text-right mt-1">Bot • Hinglish NLP</span>
            </div>
          `;
          aiTestChatStream.appendChild(botDiv);
          aiTestChatStream.scrollTop = aiTestChatStream.scrollHeight;
        }, 800);
      });
    }

    // Close popovers on click outside
    document.addEventListener('click', (e) => {
      if (el.workspaceDropdown && !el.workspaceDropdown.contains(e.target) && !el.workspaceSwitcherBtn.contains(e.target)) {
        el.workspaceDropdown.classList.add('hidden');
      }
      if (el.notificationPopover && !el.notificationPopover.contains(e.target) && !el.notificationBellBtn.contains(e.target)) {
        el.notificationPopover.classList.add('hidden');
      }
    });
  }

  function openMobileDrawer() {
    el.appSidebar.classList.remove('-translate-x-full');
    el.mobileDrawerOverlay.classList.remove('hidden');
  }

  function closeMobileDrawer() {
    el.appSidebar.classList.add('-translate-x-full');
    el.mobileDrawerOverlay.classList.add('hidden');
  }

  /**
   * Tour Guide Logic
   */
  const tourSteps = [
    {
      title: "Guided Tour: Overview & KPIs (Step 1 of 4)",
      content: "<p><strong>Welcome to Chirpdesk!</strong> This overview shows 30-day message metrics, queue latency, and live delivery rates verified directly with Meta Cloud API servers.</p><p>Check the 5 KPI cards at the top for Queued, Sent, Delivered, Read, and Failed dispatches.</p>"
    },
    {
      title: "Guided Tour: Shared Team Inbox (Step 2 of 4)",
      content: "<p><strong>Never miss an inquiry:</strong> Multiple store staff can reply to customers simultaneously from your shop's single official WhatsApp number.</p><p>The AI automatically handles common FAQs in Hindi and Hinglish. If a customer negotiates or asks complex questions, click <em>'Take over from AI'</em> to respond personally.</p>"
    },
    {
      title: "Guided Tour: Daily Rate Alerts (Step 3 of 4)",
      content: "<p><strong>Automate morning commodity alerts:</strong> Enter today's 24K, 22K gold or silver prices in seconds.</p><p>Chirpdesk broadcasts a beautifully formatted WhatsApp alert to all registered buyers at 10:30 AM with zero risk of number bans.</p>"
    },
    {
      title: "Guided Tour: Multi-Tenant Switching (Step 4 of 4)",
      content: "<p><strong>Multi-Branch Architecture:</strong> Use the workspace switcher in the top right to toggle between <em>Sharma Jewellers</em> (Jaipur Bullion) and <em>Gupta General Store</em> (Indore Kirana).</p><p>All database queries and settings are securely isolated by <code>workspace_id</code>.</p>"
    }
  ];

  function startTour() {
    tourStep = 1;
    renderTourStep();
    el.tourModal.classList.remove('hidden');
  }

  function renderTourStep() {
    const s = tourSteps[tourStep - 1];
    el.tourStepTitle.textContent = s.title;
    el.tourStepContent.innerHTML = s.content;
    el.tourPrevBtn.disabled = (tourStep === 1);
    el.tourPrevBtn.style.opacity = (tourStep === 1) ? '0.5' : '1';
    el.tourNextBtn.textContent = (tourStep === tourSteps.length) ? 'Finish Tour' : 'Next Step';
  }

  function nextTourStep() {
    if (tourStep < tourSteps.length) {
      tourStep++;
      renderTourStep();
    } else {
      closeTour();
      showToast('Tour completed! You are ready to explore Chirpdesk.');
    }
  }

  function prevTourStep() {
    if (tourStep > 1) {
      tourStep--;
      renderTourStep();
    }
  }

  function closeTour() {
    el.tourModal.classList.add('hidden');
  }

  /**
   * Helper: Non-intrusive Toast Notification
   */
  function showToast(msg) {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'px-4 py-2.5 rounded-brand-sm bg-charcoal text-offwhite text-xs font-semibold shadow-card flex items-center gap-2 pointer-events-auto border border-offwhite/10 transition-all duration-300 translate-y-2 opacity-0';
    toast.innerHTML = `<i data-lucide="info" class="w-4 h-4 text-primary shrink-0"></i><span>${msg}</span>`;

    container.appendChild(toast);
    if (window.lucide) window.lucide.createIcons();

    setTimeout(() => {
      toast.classList.remove('translate-y-2', 'opacity-0');
    }, 20);

    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 300);
    }, 3800);
  }
