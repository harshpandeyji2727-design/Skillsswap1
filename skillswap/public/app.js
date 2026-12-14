(() => {
  'use strict';

  const STORAGE_KEY = 'skillswap_state_v1';
  const THEME_KEY = 'skillswap_theme_v1';
  const ROLL_KEY = 'skillswap_roll_no_v1';
  const STARTING_CREDITS = 10;
  const MAX_ACTIVE_BOOKINGS = 3;
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

  const CATEGORIES = [
    'Programming',
    'Design',
    'Music',
    'Languages',
    'Data & Math',
    'Career & Soft Skills'
  ];

  let appState = null;
  let activeView = 'marketplace';
  let sessionFilter = 'all';
  let sessionDisplayMode = 'list'; // 'list' | 'calendar'
  let pendingNewSlots = [];
  let selectedBookingOfferId = null;
  let selectedBookingSlotId = null;
  let draftRatings = {}; // { [sessionId]: number }
  let bannerTimer = null;

  // DOM References
  const el = {
    navTabs: document.querySelectorAll('.nav-tab'),
    viewSections: document.querySelectorAll('.view-section'),
    memberSelect: document.getElementById('memberSelect'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    resetDemoBtn: document.getElementById('resetDemoBtn'),
    feedbackBanner: document.getElementById('feedbackBanner'),
    navWalletPill: document.getElementById('navWalletPill'),
    navSessionsPill: document.getElementById('navSessionsPill'),
    navMentorPill: document.getElementById('navMentorPill'),
    heroSummaryCard: document.getElementById('heroSummaryCard'),
    recommendedStrip: document.getElementById('recommendedStrip'),
    searchInput: document.getElementById('searchInput'),
    categoryFilter: document.getElementById('categoryFilter'),
    levelFilter: document.getElementById('levelFilter'),
    sortSelect: document.getElementById('sortSelect'),
    marketplaceCount: document.getElementById('marketplaceCount'),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),
    marketplaceGrid: document.getElementById('marketplaceGrid'),
    walletSummaryGrid: document.getElementById('walletSummaryGrid'),
    walletReconcileBadge: document.getElementById('walletReconcileBadge'),
    walletLedgerContainer: document.getElementById('walletLedgerContainer'),
    exportCsvBtn: document.getElementById('exportCsvBtn'),
    sessionStatusFilters: document.getElementById('sessionStatusFilters'),
    sessionsListModeBtn: document.getElementById('sessionsListModeBtn'),
    sessionsCalendarModeBtn: document.getElementById('sessionsCalendarModeBtn'),
    mySessionsContainer: document.getElementById('mySessionsContainer'),
    mentorBookingsContainer: document.getElementById('mentorBookingsContainer'),
    mentorOwnOffersContainer: document.getElementById('mentorOwnOffersContainer'),
    createOfferForm: document.getElementById('createOfferForm'),
    createOfferError: document.getElementById('createOfferError'),
    createOfferSuccess: document.getElementById('createOfferSuccess'),
    offerTitle: document.getElementById('offerTitle'),
    offerCategory: document.getElementById('offerCategory'),
    offerLevel: document.getElementById('offerLevel'),
    offerDuration: document.getElementById('offerDuration'),
    offerCost: document.getElementById('offerCost'),
    offerDesc: document.getElementById('offerDesc'),
    slotDateTimeInput: document.getElementById('slotDateTimeInput'),
    addSlotBtn: document.getElementById('addSlotBtn'),
    pendingSlotsList: document.getElementById('pendingSlotsList'),
    leaderboardContainer: document.getElementById('leaderboardContainer'),
    bookingModal: document.getElementById('bookingModal'),
    bookingModalCategory: document.getElementById('bookingModalCategory'),
    bookingModalTitle: document.getElementById('bookingModalTitle'),
    bookingModalBody: document.getElementById('bookingModalBody'),
    closeBookingModalBtn: document.getElementById('closeBookingModalBtn'),
    rollNumberDisplay: document.getElementById('rollNumberDisplay'),
    editRollBtn: document.getElementById('editRollBtn'),
    rollModal: document.getElementById('rollModal'),
    rollForm: document.getElementById('rollForm'),
    rollInput: document.getElementById('rollInput'),
    closeRollModalBtn: document.getElementById('closeRollModalBtn'),
    cancelRollBtn: document.getElementById('cancelRollBtn')
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function saveStateLocally(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function loadStateLocally() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.members) && Array.isArray(parsed.offers)) {
        return parsed;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  async function apiRequest(url, method = 'GET', payload = null) {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (method !== 'GET' && payload !== null) {
      options.body = JSON.stringify(payload);
    }
    const res = await fetch(url, options);
    const data = await res.json();
    return { status: res.status, ...data };
  }

  function showBanner(message, type = 'success') {
    if (bannerTimer) clearTimeout(bannerTimer);
    el.feedbackBanner.className = `feedback-banner is-${type}`;
    el.feedbackBanner.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button type="button" class="btn-link" id="dismissBannerBtn">Dismiss</button>
    `;
    el.feedbackBanner.classList.remove('hidden');
    document.getElementById('dismissBannerBtn').addEventListener('click', () => {
      el.feedbackBanner.classList.add('hidden');
    });
    bannerTimer = setTimeout(() => {
      el.feedbackBanner.classList.add('hidden');
    }, 6500);
  }

  // Derived Calculations (mirrors backend engine)
  function getActiveMember() {
    if (!appState) return null;
    return (
      appState.members.find((m) => m.id === appState.activeMemberId) ||
      appState.members[0]
    );
  }

  function getMemberById(memberId) {
    return appState.members.find((m) => m.id === memberId) || null;
  }

  function getMemberLedger(memberId) {
    return appState.ledger.filter((tx) => tx.memberId === memberId);
  }

  function getMemberBalance(memberId) {
    const ledger = getMemberLedger(memberId);
    const sum = ledger.reduce((acc, tx) => acc + Number(tx.amount || 0), 0);
    return STARTING_CREDITS + sum;
  }

  function getOfferRatingStats(offer) {
    const base = Array.isArray(offer.seedRatings) ? offer.seedRatings : [];
    const sessionRatings = appState.sessions
      .filter((s) => s.offerId === offer.id && typeof s.rating === 'number')
      .map((s) => s.rating);
    const all = [...base, ...sessionRatings];
    if (all.length === 0) return { average: 0, count: 0 };
    const sum = all.reduce((a, b) => a + b, 0);
    return { average: Number((sum / all.length).toFixed(2)), count: all.length };
  }

  function getOpenSlots(offer, nowMs = Date.now()) {
    return offer.slots.filter(
      (s) => !s.bookedBySessionId && Date.parse(s.startTime) > nowMs
    );
  }

  function getActiveLearnerBookings(memberId) {
    return appState.sessions.filter(
      (s) => s.learnerId === memberId && s.status === 'Booked'
    );
  }

  function formatDateTime(isoStr) {
    const d = new Date(isoStr);
    return d.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatTimeRange(isoStr, durationMins) {
    const start = new Date(isoStr);
    const end = new Date(start.getTime() + durationMins * 60000);
    const dayPart = start.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
    const startPart = start.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit'
    });
    const endPart = end.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit'
    });
    return `${dayPart} · ${startPart} – ${endPart}`;
  }

  function getInitials(name) {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');
  }

  function toLocalDateTimeInputValue(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
      date.getHours()
    )}:${pad(date.getMinutes())}`;
  }

  // Initialization
  async function init() {
    initTheme();
    initRollNumber();
    populateCategorySelects();
    bindStaticEvents();
    init3DStage();

    const localSaved = loadStateLocally();
    try {
      if (localSaved) {
        const synced = await apiRequest('/api/sync', 'POST', { state: localSaved });
        appState = synced.ok ? synced.state : localSaved;
      } else {
        const fresh = await apiRequest('/api/state', 'GET');
        appState = fresh.state;
        saveStateLocally(appState);
      }
    } catch (_) {
      if (localSaved) {
        appState = localSaved;
      }
    }

    renderAll();

    // Keep time-based UI badges fresh
    setInterval(() => {
      if (appState) renderAll();
    }, 30000);
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(saved);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    el.themeToggleBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
    localStorage.setItem(THEME_KEY, theme);
  }

  function initRollNumber() {
    const saved = localStorage.getItem(ROLL_KEY);
    const roll = !saved || saved === 'SET-ROLL-NO' ? '2601070095' : saved;
    localStorage.setItem(ROLL_KEY, roll);
    el.rollNumberDisplay.textContent = roll;
  }

  function populateCategorySelects() {
    for (const cat of CATEGORIES) {
      const opt1 = document.createElement('option');
      opt1.value = cat;
      opt1.textContent = cat;
      el.categoryFilter.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = cat;
      opt2.textContent = cat;
      el.offerCategory.appendChild(opt2);
    }
  }

  function bindStaticEvents() {
    el.navTabs.forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('brandLink').addEventListener('click', (e) => {
      e.preventDefault();
      switchView('marketplace');
    });

    el.themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    el.memberSelect.addEventListener('change', async (e) => {
      const memberId = e.target.value;
      const res = await apiRequest('/api/member', 'POST', {
        memberId,
        clientState: appState
      });
      if (res.ok) {
        appState = res.state;
        saveStateLocally(appState);
        renderAll();
        const m = getActiveMember();
        showBanner(`Switched active member to ${m.name} (${getMemberBalance(m.id)} credits).`);
      }
    });

    el.resetDemoBtn.addEventListener('click', async () => {
      const res = await apiRequest('/api/reset', 'POST', {});
      if (res.ok) {
        appState = res.state;
        pendingNewSlots = [];
        draftRatings = {};
        saveStateLocally(appState);
        renderAll();
        showBanner('Demo data reset. Every member and time slot is freshly initialized.');
      }
    });

    // Marketplace filters
    [el.searchInput, el.categoryFilter, el.levelFilter, el.sortSelect].forEach((input) => {
      input.addEventListener('input', renderMarketplace);
      input.addEventListener('change', renderMarketplace);
    });

    el.clearFiltersBtn.addEventListener('click', () => {
      el.searchInput.value = '';
      el.categoryFilter.value = 'all';
      el.levelFilter.value = 'all';
      el.sortSelect.value = 'default';
      renderMarketplace();
    });

    // Wallet CSV Export
    el.exportCsvBtn.addEventListener('click', exportWalletCsv);

    // My Sessions Filters & View Mode
    el.sessionStatusFilters.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sessionFilter = btn.dataset.status;
        el.sessionStatusFilters.querySelectorAll('.pill-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderMySessions();
      });
    });

    el.sessionsListModeBtn.addEventListener('click', () => {
      sessionDisplayMode = 'list';
      el.sessionsListModeBtn.classList.add('active');
      el.sessionsCalendarModeBtn.classList.remove('active');
      renderMySessions();
    });

    el.sessionsCalendarModeBtn.addEventListener('click', () => {
      sessionDisplayMode = 'calendar';
      el.sessionsCalendarModeBtn.classList.add('active');
      el.sessionsListModeBtn.classList.remove('active');
      renderMySessions();
    });

    // Mentor Desk: Slot builder & Offer creation
    const defaultSlotDate = new Date(Date.now() + 3 * 60 * 60 * 1000);
    el.slotDateTimeInput.value = toLocalDateTimeInputValue(defaultSlotDate);

    el.addSlotBtn.addEventListener('click', () => {
      const val = el.slotDateTimeInput.value;
      if (!val) {
        showCreateOfferError('Choose a date and time before adding a slot.');
        return;
      }
      const ms = Date.parse(val);
      if (!Number.isFinite(ms)) {
        showCreateOfferError('Invalid slot date/time.');
        return;
      }
      const iso = new Date(ms).toISOString();
      if (pendingNewSlots.includes(iso)) {
        showCreateOfferError('That exact slot time is already added.');
        return;
      }
      clearCreateOfferAlerts();
      pendingNewSlots.push(iso);
      renderPendingSlots();
    });

    document.querySelectorAll('.chip-btn[data-offset-mins]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const mins = Number(chip.dataset.offsetMins);
        const iso = new Date(Math.floor(Date.now() / 60000) * 60000 + mins * 60000).toISOString();
        if (!pendingNewSlots.includes(iso)) {
          pendingNewSlots.push(iso);
          clearCreateOfferAlerts();
          renderPendingSlots();
        }
      });
    });

    el.createOfferForm.addEventListener('submit', handleCreateOfferSubmit);

    // Modals
    el.closeBookingModalBtn.addEventListener('click', closeBookingModal);
    el.bookingModal.addEventListener('click', (e) => {
      if (e.target === el.bookingModal) closeBookingModal();
    });

    el.editRollBtn.addEventListener('click', () => {
      el.rollInput.value =
        el.rollNumberDisplay.textContent === 'SET-ROLL-NO'
          ? ''
          : el.rollNumberDisplay.textContent;
      el.rollModal.classList.remove('hidden');
      el.rollInput.focus();
    });

    el.closeRollModalBtn.addEventListener('click', () => el.rollModal.classList.add('hidden'));
    el.cancelRollBtn.addEventListener('click', () => el.rollModal.classList.add('hidden'));
    el.rollForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = el.rollInput.value.trim();
      if (!val) return;
      localStorage.setItem(ROLL_KEY, val);
      el.rollNumberDisplay.textContent = val;
      el.rollModal.classList.add('hidden');
      showBanner(`Roll number updated to ${val}.`);
    });
  }

  function switchView(viewName) {
    activeView = viewName;
    el.navTabs.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    el.viewSections.forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
  }

  function renderAll() {
    if (!appState) return;
    renderHeaderControls();
    renderHeroSummary();
    renderRecommendedStrip();
    renderMarketplace();
    renderWallet();
    renderMySessions();
    renderMentorDesk();
    renderLeaderboard();
    refresh3DCards();
  }

  function renderHeaderControls() {
    const active = getActiveMember();
    el.memberSelect.innerHTML = appState.members
      .map((m) => {
        const bal = getMemberBalance(m.id);
        return `<option value="${escapeHtml(m.id)}" ${
          m.id === active.id ? 'selected' : ''
        }>${escapeHtml(m.name)} (${bal} cr)</option>`;
      })
      .join('');

    const activeBookingsCount = getActiveLearnerBookings(active.id).length;
    const mentorBookingsCount = appState.sessions.filter(
      (s) => s.mentorId === active.id && s.status === 'Booked'
    ).length;

    el.navWalletPill.textContent = `${getMemberBalance(active.id)} cr`;
    el.navSessionsPill.textContent = `${activeBookingsCount}`;
    el.navMentorPill.textContent = `${mentorBookingsCount}`;
  }

  function renderHeroSummary() {
    const active = getActiveMember();
    const balance = getMemberBalance(active.id);
    const activeBookings = getActiveLearnerBookings(active.id).length;
    const ledgerSum = getMemberLedger(active.id).reduce((s, e) => s + e.amount, 0);
    const reconciled = STARTING_CREDITS + ledgerSum === balance;

    el.heroSummaryCard.innerHTML = `
      <div class="hero-stat">
        <span class="hero-stat-label">Wallet Balance</span>
        <span class="hero-stat-val">${balance} cr</span>
        <span class="hero-stat-sub">${escapeHtml(active.name.split(' ')[0])}</span>
      </div>
      <div class="hero-stat">
        <span class="hero-stat-label">Active Bookings</span>
        <span class="hero-stat-val">${activeBookings} / ${MAX_ACTIVE_BOOKINGS}</span>
        <span class="hero-stat-sub">Max 3 concurrent</span>
      </div>
      <div class="hero-stat">
        <span class="hero-stat-label">Ledger Check</span>
        <span class="hero-stat-val" style="color: var(--green);">${reconciled ? 'Synced' : 'Error'}</span>
        <span class="hero-stat-sub">${STARTING_CREDITS} + (${ledgerSum >= 0 ? '+' : ''}${ledgerSum}) = ${balance}</span>
      </div>
    `;
  }

  function renderRecommendedStrip() {
    const active = getActiveMember();
    const nowMs = Date.now();
    const isFiltering =
      el.searchInput.value.trim() !== '' ||
      el.categoryFilter.value !== 'all' ||
      el.levelFilter.value !== 'all';

    if (isFiltering) {
      el.recommendedStrip.classList.add('hidden');
      return;
    }

    const bookedCategories = new Set(
      appState.sessions
        .filter((s) => s.learnerId === active.id)
        .map((s) => s.category)
    );

    const candidates = appState.offers
      .filter((o) => o.mentorId !== active.id && getOpenSlots(o, nowMs).length > 0)
      .map((o) => {
        const stats = getOfferRatingStats(o);
        const categoryBoost = bookedCategories.has(o.category) ? 10 : 0;
        return { offer: o, stats, score: categoryBoost + stats.average };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    if (candidates.length === 0) {
      el.recommendedStrip.classList.add('hidden');
      return;
    }

    const reasonText =
      bookedCategories.size > 0
        ? `Based on categories you booked (${[...bookedCategories].join(', ')})`
        : 'Top-rated open sessions you can book now';

    el.recommendedStrip.classList.remove('hidden');
    el.recommendedStrip.innerHTML = `
      <div class="recommended-head">
        <h3>Recommended for ${escapeHtml(active.name.split(' ')[0])}</h3>
        <span class="muted-text text-xs">${escapeHtml(reasonText)}</span>
      </div>
      <div class="recommended-row">
        ${candidates
          .map(({ offer, stats }) => {
            const mentor = getMemberById(offer.mentorId);
            return `
              <div class="rec-item">
                <div>
                  <div class="rec-item-title">${escapeHtml(offer.title)}</div>
                  <div class="rec-item-meta">${escapeHtml(mentor ? mentor.name : '')} · ${offer.creditCost} cr · ★ ${
              stats.count ? stats.average : 'New'
            }</div>
                </div>
                <button type="button" class="btn btn-outline btn-sm rec-book-btn" data-offer-id="${escapeHtml(
                  offer.id
                )}">Book</button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    el.recommendedStrip.querySelectorAll('.rec-book-btn').forEach((btn) => {
      btn.addEventListener('click', () => openBookingModal(btn.dataset.offerId));
    });
  }

  function renderMarketplace() {
    const active = getActiveMember();
    const nowMs = Date.now();
    const query = el.searchInput.value.trim().toLowerCase();
    const cat = el.categoryFilter.value;
    const level = el.levelFilter.value;
    const sortBy = el.sortSelect.value;

    const hasFilters = query !== '' || cat !== 'all' || level !== 'all' || sortBy !== 'default';
    el.clearFiltersBtn.classList.toggle('hidden', !hasFilters);

    let enriched = appState.offers.map((offer, idx) => {
      const mentor = getMemberById(offer.mentorId);
      const stats = getOfferRatingStats(offer);
      const openSlots = getOpenSlots(offer, nowMs);
      return {
        offer,
        idx,
        mentorName: mentor ? mentor.name : 'Unknown',
        averageRating: stats.average,
        ratingCount: stats.count,
        openSlotsCount: openSlots.length
      };
    });

    if (query) {
      enriched = enriched.filter(
        (item) =>
          item.offer.title.toLowerCase().includes(query) ||
          item.mentorName.toLowerCase().includes(query)
      );
    }

    if (cat !== 'all') {
      enriched = enriched.filter((item) => item.offer.category === cat);
    }

    if (level !== 'all') {
      enriched = enriched.filter((item) => item.offer.level === level);
    }

    if (sortBy === 'rating-desc') {
      enriched.sort((a, b) => b.averageRating - a.averageRating || b.ratingCount - a.ratingCount);
    } else if (sortBy === 'cost-asc') {
      enriched.sort((a, b) => a.offer.creditCost - b.offer.creditCost || b.averageRating - a.averageRating);
    } else if (sortBy === 'cost-desc') {
      enriched.sort((a, b) => b.offer.creditCost - a.offer.creditCost || b.averageRating - a.averageRating);
    } else if (sortBy === 'slots-desc') {
      enriched.sort((a, b) => b.openSlotsCount - a.openSlotsCount);
    } else {
      enriched.sort((a, b) => a.idx - b.idx);
    }

    el.marketplaceCount.textContent = `Showing ${enriched.length} of ${appState.offers.length} skill offers`;

    if (enriched.length === 0) {
      el.marketplaceGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h4>No matching skill offers</h4>
          <p>Try clearing your search query or adjusting the category and level filters.</p>
          <button type="button" class="btn btn-outline btn-sm" id="emptyClearFiltersBtn">Reset Filters</button>
        </div>
      `;
      document.getElementById('emptyClearFiltersBtn').addEventListener('click', () => {
        el.clearFiltersBtn.click();
      });
      return;
    }

    el.marketplaceGrid.innerHTML = enriched
      .map(({ offer, mentorName, averageRating, ratingCount, openSlotsCount }) => {
        const isOwn = offer.mentorId === active.id;
        const isFullyBooked = openSlotsCount === 0;
        const ratingLabel = ratingCount > 0 ? `★ ${averageRating} (${ratingCount})` : 'No ratings yet';

        let statusBadge = `<span class="badge badge-neutral">${escapeHtml(offer.level)}</span>`;
        if (isFullyBooked) {
          statusBadge = `<span class="badge badge-danger">Fully Booked</span>`;
        } else if (isOwn) {
          statusBadge = `<span class="badge badge-accent">Your Offer</span>`;
        }

        let actionHtml = '';
        if (isFullyBooked) {
          actionHtml = `<button type="button" class="btn btn-outline btn-sm" disabled>Fully Booked</button>`;
        } else if (isOwn) {
          actionHtml = `<button type="button" class="btn btn-outline btn-sm own-offer-btn" data-offer-id="${escapeHtml(
            offer.id
          )}">Your Offer</button>`;
        } else {
          actionHtml = `<button type="button" class="btn btn-primary btn-sm open-book-btn" data-offer-id="${escapeHtml(
            offer.id
          )}">Select Slot &amp; Book</button>`;
        }

        return `
          <article class="offer-card ${isFullyBooked ? 'is-full' : ''}">
            <div>
              <div class="offer-top-row">
                <span class="offer-category">${escapeHtml(offer.category)}</span>
                ${statusBadge}
              </div>
              <h3 class="offer-title">${escapeHtml(offer.title)}</h3>
              <p class="offer-desc">${escapeHtml(offer.description || '')}</p>
            </div>

            <div>
              <div class="mentor-row" style="margin-bottom: 10px;">
                <span class="avatar-dot">${escapeHtml(getInitials(mentorName))}</span>
                <span>${escapeHtml(mentorName)}</span>
                <span class="muted-text text-xs" style="margin-left:auto;">${escapeHtml(offer.level)}</span>
              </div>

              <div class="offer-meta-grid">
                <div class="meta-cell">
                  <span class="meta-label">Duration</span>
                  <span class="meta-value">${offer.duration} min</span>
                </div>
                <div class="meta-cell">
                  <span class="meta-label">Cost</span>
                  <span class="meta-value mono">${offer.creditCost} cr</span>
                </div>
                <div class="meta-cell">
                  <span class="meta-label">Rating</span>
                  <span class="meta-value">${ratingLabel}</span>
                </div>
                <div class="meta-cell">
                  <span class="meta-label">Open Slots</span>
                  <span class="meta-value">${openSlotsCount}</span>
                </div>
              </div>

              <div class="offer-footer" style="margin-top: 12px;">
                <span class="muted-text text-xs">${
                  isFullyBooked ? '0 slots left' : `${openSlotsCount} slot(s) next 7 days`
                }</span>
                ${actionHtml}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    el.marketplaceGrid.querySelectorAll('.open-book-btn').forEach((btn) => {
      btn.addEventListener('click', () => openBookingModal(btn.dataset.offerId));
    });

    // Clicking "Your Offer" triggers the clear self-booking block message via backend API
    el.marketplaceGrid.querySelectorAll('.own-offer-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const offer = appState.offers.find((o) => o.id === btn.dataset.offerId);
        const firstSlot = offer && offer.slots[0];
        const res = await apiRequest('/api/bookings', 'POST', {
          learnerId: active.id,
          offerId: btn.dataset.offerId,
          slotId: firstSlot ? firstSlot.id : 'none',
          clientState: appState
        });
        showBanner(res.error || 'Blocked: You cannot book your own skill offer.', 'error');
      });
    });

    refresh3DCards();
  }

  // Booking Modal
  function openBookingModal(offerId) {
    selectedBookingOfferId = offerId;
    selectedBookingSlotId = null;
    renderBookingModalContent(null);
    el.bookingModal.classList.remove('hidden');
  }

  function closeBookingModal() {
    el.bookingModal.classList.add('hidden');
    selectedBookingOfferId = null;
    selectedBookingSlotId = null;
  }

  function renderBookingModalContent(feedback) {
    const active = getActiveMember();
    const offer = appState.offers.find((o) => o.id === selectedBookingOfferId);
    if (!offer) return;
    const mentor = getMemberById(offer.mentorId);
    const balance = getMemberBalance(active.id);
    const activeBookings = getActiveLearnerBookings(active.id).length;
    const nowMs = Date.now();

    el.bookingModalCategory.textContent = `${offer.category} · ${offer.level}`;
    el.bookingModalTitle.textContent = offer.title;

    if (feedback && feedback.confirmedSession) {
      const s = feedback.confirmedSession;
      el.bookingModalBody.innerHTML = `
        <div class="inline-alert inline-alert-success" style="margin-bottom: 14px;">
          <strong>Booking Confirmed!</strong> ${s.creditCost} credit(s) deducted from your wallet.
        </div>
        <div class="panel-card" style="background: var(--surface-muted); margin-bottom: 16px;">
          <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
            <span class="muted-text">Booking ID</span>
            <strong class="mono">${escapeHtml(s.id)}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
            <span class="muted-text">Mentor</span>
            <strong>${escapeHtml(s.mentorName)}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
            <span class="muted-text">Scheduled Time</span>
            <strong>${escapeHtml(formatTimeRange(s.startTime, s.duration))}</strong>
          </div>
          <div style="display:flex; justify-content:space-between;">
            <span class="muted-text">New Wallet Balance</span>
            <strong class="mono">${getMemberBalance(active.id)} credits</strong>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="goToMySessionsBtn">View My Sessions</button>
          <button type="button" class="btn btn-primary" id="doneBookingModalBtn">Done</button>
        </div>
      `;
      document.getElementById('goToMySessionsBtn').addEventListener('click', () => {
        closeBookingModal();
        switchView('sessions');
      });
      document.getElementById('doneBookingModalBtn').addEventListener('click', closeBookingModal);
      return;
    }

    const sortedSlots = [...offer.slots].sort(
      (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime)
    );

    if (!selectedBookingSlotId) {
      const firstOpen = sortedSlots.find(
        (sl) => !sl.bookedBySessionId && Date.parse(sl.startTime) > nowMs
      );
      if (firstOpen) selectedBookingSlotId = firstOpen.id;
      else if (sortedSlots[0]) selectedBookingSlotId = sortedSlots[0].id;
    }

    const errorHtml =
      feedback && feedback.error
        ? `<div class="inline-alert inline-alert-error" style="margin-bottom: 12px;">${escapeHtml(
            feedback.error
          )}</div>`
        : '';

    el.bookingModalBody.innerHTML = `
      ${errorHtml}
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:12px; font-size:0.88rem;">
        <span>Mentor: <strong>${escapeHtml(mentor ? mentor.name : 'Unknown')}</strong></span>
        <span>Cost: <strong class="mono">${offer.creditCost} credit(s)</strong> · ${offer.duration} min</span>
      </div>
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:10px 12px; background:var(--surface-muted); border-radius:var(--radius-sm); font-size:0.84rem;">
        <span>Your balance: <strong class="mono">${balance} cr</strong></span>
        <span>Active bookings: <strong class="mono">${activeBookings} / ${MAX_ACTIVE_BOOKINGS}</strong></span>
      </div>

      <p class="text-sm muted-text" style="margin: 14px 0 6px;">Select a time slot (1 learner per slot):</p>
      <div class="slot-picker-list">
        ${sortedSlots
          .map((slot) => {
            const startMs = Date.parse(slot.startTime);
            const isTaken = Boolean(slot.bookedBySessionId);
            const isPast = startMs <= nowMs;
            const isSelected = slot.id === selectedBookingSlotId;
            let tag = '<span class="badge badge-success">Open</span>';
            if (isTaken) tag = '<span class="badge badge-danger">Taken</span>';
            else if (isPast) tag = '<span class="badge badge-neutral">Past</span>';

            return `
              <button
                type="button"
                class="slot-option ${isSelected ? 'selected' : ''} ${
              isTaken || isPast ? 'is-unavailable' : ''
            }"
                data-slot-id="${escapeHtml(slot.id)}"
              >
                <span>${escapeHtml(formatTimeRange(slot.startTime, offer.duration))}</span>
                ${tag}
              </button>
            `;
          })
          .join('')}
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
        <button type="button" class="btn btn-primary" id="confirmBookBtn">
          Confirm Booking (${offer.creditCost} cr)
        </button>
      </div>
    `;

    el.bookingModalBody.querySelectorAll('.slot-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedBookingSlotId = btn.dataset.slotId;
        renderBookingModalContent(null);
      });
    });

    document.getElementById('cancelModalBtn').addEventListener('click', closeBookingModal);
    document.getElementById('confirmBookBtn').addEventListener('click', async () => {
      const res = await apiRequest('/api/bookings', 'POST', {
        learnerId: active.id,
        offerId: offer.id,
        slotId: selectedBookingSlotId,
        clientState: appState
      });

      if (!res.ok) {
        renderBookingModalContent({ error: res.error });
        return;
      }

      appState = res.state;
      saveStateLocally(appState);
      renderAll();
      renderBookingModalContent({ confirmedSession: res.session });
      showBanner(res.message, 'success');
      trigger3DBurst('#0f766e');
    });
  }

  // Wallet View
  function renderWallet() {
    const active = getActiveMember();
    const ledger = getMemberLedger(active.id);
    const netDelta = ledger.reduce((sum, tx) => sum + tx.amount, 0);
    const balance = STARTING_CREDITS + netDelta;
    const earned = ledger.filter((tx) => tx.type === 'earning').reduce((s, t) => s + t.amount, 0);
    const spent = ledger
      .filter((tx) => tx.type === 'booking')
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    const refunded = ledger.filter((tx) => tx.type === 'refund').reduce((s, t) => s + t.amount, 0);

    el.walletSummaryGrid.innerHTML = `
      <div class="stat-card">
        <div class="stat-card-label">Current Balance</div>
        <div class="stat-card-value">${balance} cr</div>
        <div class="stat-card-sub">Starting ${STARTING_CREDITS} + Net (${netDelta >= 0 ? '+' : ''}${netDelta})</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">Starting Credits</div>
        <div class="stat-card-value">${STARTING_CREDITS} cr</div>
        <div class="stat-card-sub">Every new member grant</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">Earned Teaching</div>
        <div class="stat-card-value" style="color: var(--green);">+${earned} cr</div>
        <div class="stat-card-sub">Credited upon completion</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">Spent / Refunded</div>
        <div class="stat-card-value">-${spent} / +${refunded}</div>
        <div class="stat-card-sub">${ledger.length} total ledger entries</div>
      </div>
    `;

    el.walletReconcileBadge.textContent = `Reconciled: ${STARTING_CREDITS} + (${
      netDelta >= 0 ? '+' : ''
    }${netDelta}) = ${balance} cr`;

    if (ledger.length === 0) {
      el.walletLedgerContainer.innerHTML = `
        <div class="empty-state">
          <h4>No ledger transactions yet</h4>
          <p>${escapeHtml(active.name)} starts with ${STARTING_CREDITS} credits. Book a skill or complete a teaching session to see ledger activity.</p>
        </div>
      `;
      return;
    }

    // Compute running balance chronologically, then display newest first
    let running = STARTING_CREDITS;
    const chronological = [...ledger]
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .map((tx) => {
        running += tx.amount;
        return { ...tx, runningBalance: running };
      })
      .reverse();

    el.walletLedgerContainer.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tx ID</th>
              <th>Date &amp; Time</th>
              <th>Type</th>
              <th>Session</th>
              <th>Details</th>
              <th>Amount</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            ${chronological
              .map((tx) => {
                const badgeClass =
                  tx.type === 'earning'
                    ? 'badge-success'
                    : tx.type === 'refund'
                    ? 'badge-amber'
                    : 'badge-blue';
                const amtClass = tx.amount >= 0 ? 'amount-pos' : 'amount-neg';
                const amtLabel = `${tx.amount >= 0 ? '+' : ''}${tx.amount} cr`;
                return `
                  <tr>
                    <td class="mono text-xs">${escapeHtml(tx.id)}</td>
                    <td class="text-sm">${escapeHtml(formatDateTime(tx.createdAt))}</td>
                    <td><span class="badge ${badgeClass}" style="text-transform:capitalize;">${escapeHtml(
                  tx.type
                )}</span></td>
                    <td>
                      <strong class="mono text-xs">${escapeHtml(tx.sessionId)}</strong>
                      <div class="text-xs muted-text">${escapeHtml(tx.offerTitle)}</div>
                    </td>
                    <td class="text-sm">${escapeHtml(tx.note || '')}</td>
                    <td class="mono ${amtClass}">${amtLabel}</td>
                    <td class="mono">${tx.runningBalance} cr</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function exportWalletCsv() {
    const active = getActiveMember();
    const ledger = getMemberLedger(active.id);
    const headers = ['TxID', 'Date', 'Type', 'SessionID', 'OfferTitle', 'Note', 'Amount'];
    const rows = ledger.map((tx) =>
      [tx.id, tx.createdAt, tx.type, tx.sessionId, tx.offerTitle, tx.note || '', tx.amount]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skillswap-ledger-${active.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showBanner(`Exported ${ledger.length} ledger transaction(s) to CSV.`);
  }

  // My Sessions View
  function renderMySessions() {
    const active = getActiveMember();
    const nowMs = Date.now();
    const allMine = appState.sessions
      .filter((s) => s.learnerId === active.id)
      .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));

    if (sessionDisplayMode === 'calendar') {
      renderSessionsCalendar(allMine);
      return;
    }

    const filtered =
      sessionFilter === 'all'
        ? allMine
        : allMine.filter((s) => s.status === sessionFilter);

    if (filtered.length === 0) {
      el.mySessionsContainer.innerHTML = `
        <div class="empty-state">
          <h4>No ${sessionFilter === 'all' ? '' : sessionFilter.toLowerCase() + ' '}sessions</h4>
          <p>Explore the Skill Marketplace to book a 30 or 60-minute session with a peer mentor.</p>
          <button type="button" class="btn btn-primary btn-sm" id="emptyGoMarketplaceBtn">Browse Marketplace</button>
        </div>
      `;
      document.getElementById('emptyGoMarketplaceBtn').addEventListener('click', () => {
        switchView('marketplace');
      });
      return;
    }

    el.mySessionsContainer.innerHTML = `<div class="session-list">${filtered
      .map((s) => {
        const startMs = Date.parse(s.startTime);
        const msUntilStart = startMs - nowMs;
        const fullRefund = msUntilStart >= TWO_HOURS_MS;
        const projectedRefund = fullRefund ? s.creditCost : Math.floor(s.creditCost * 0.5);

        let statusBadge = 'badge-blue';
        if (s.status === 'Completed') statusBadge = 'badge-success';
        if (s.status === 'Cancelled') statusBadge = 'badge-danger';

        let actionBlock = '';
        if (s.status === 'Booked') {
          actionBlock = `
            <span class="text-xs muted-text" style="text-align:right;">
              ${
                fullRefund
                  ? `Cancel >= 2h before start: full refund (${projectedRefund} cr)`
                  : `Under 2h rule: 50% refund (${projectedRefund} cr)`
              }
            </span>
            <button type="button" class="btn btn-danger-outline btn-sm cancel-session-btn" data-session-id="${escapeHtml(
              s.id
            )}">
              Cancel Session
            </button>
          `;
        } else if (s.status === 'Completed') {
          if (s.rating === null) {
            const chosen = draftRatings[s.id] || 0;
            actionBlock = `
              <div class="rating-box" data-session-id="${escapeHtml(s.id)}">
                <span class="text-xs muted-text">Rate this completed session (1–5):</span>
                <div class="star-picker">
                  ${[1, 2, 3, 4, 5]
                    .map(
                      (n) => `
                    <button type="button" class="star-btn ${
                      chosen === n ? 'selected' : ''
                    }" data-session-id="${escapeHtml(s.id)}" data-rating="${n}">${n} ★</button>
                  `
                    )
                    .join('')}
                </div>
                <input type="text" class="review-note-input" data-session-id="${escapeHtml(
                  s.id
                )}" placeholder="Optional short feedback..." />
                <button type="button" class="btn btn-primary btn-sm submit-rating-btn" data-session-id="${escapeHtml(
                  s.id
                )}">Submit Rating</button>
              </div>
            `;
          } else {
            actionBlock = `
              <span class="badge badge-amber">Rated ${s.rating} / 5 ★</span>
              ${
                s.reviewText
                  ? `<span class="text-xs muted-text" style="text-align:right;">"${escapeHtml(
                      s.reviewText
                    )}"</span>`
                  : ''
              }
            `;
          }
        } else if (s.status === 'Cancelled') {
          actionBlock = `
            <span class="badge badge-neutral">Refunded ${s.refundAmount ?? 0} cr</span>
            <span class="text-xs muted-text">Slot reopened</span>
          `;
        }

        return `
          <div class="session-card">
            <div class="session-main">
              <div class="session-head-row">
                <span class="badge badge-neutral mono">${escapeHtml(s.id)}</span>
                <span class="badge ${statusBadge}">${escapeHtml(s.status)}</span>
                <span class="text-xs muted-text">${escapeHtml(s.category)}</span>
              </div>
              <h3 class="session-title">${escapeHtml(s.offerTitle)}</h3>
              <div class="session-meta">
                <span>Mentor: <strong>${escapeHtml(s.mentorName)}</strong></span>
                <span>${escapeHtml(formatTimeRange(s.startTime, s.duration))}</span>
                <span class="mono">${s.creditCost} credit(s)</span>
              </div>
            </div>
            <div class="session-actions">
              ${actionBlock}
            </div>
          </div>
        `;
      })
      .join('')}</div>`;

    el.mySessionsContainer.querySelectorAll('.cancel-session-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await apiRequest(`/api/bookings/${encodeURIComponent(btn.dataset.sessionId)}/cancel`, 'POST', {
          memberId: active.id,
          clientState: appState
        });
        if (!res.ok) {
          showBanner(res.error, 'error');
          return;
        }
        appState = res.state;
        saveStateLocally(appState);
        renderAll();
        showBanner(res.message, 'success');
      });
    });

    el.mySessionsContainer.querySelectorAll('.star-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftRatings[btn.dataset.sessionId] = Number(btn.dataset.rating);
        renderMySessions();
      });
    });

    el.mySessionsContainer.querySelectorAll('.submit-rating-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.sessionId;
        const rating = draftRatings[sid];
        const noteInput = el.mySessionsContainer.querySelector(
          `.review-note-input[data-session-id="${CSS.escape(sid)}"]`
        );
        const reviewText = noteInput ? noteInput.value : '';

        const res = await apiRequest(`/api/bookings/${encodeURIComponent(sid)}/review`, 'POST', {
          learnerId: active.id,
          rating,
          reviewText,
          clientState: appState
        });

        if (!res.ok) {
          showBanner(res.error, 'error');
          return;
        }
        delete draftRatings[sid];
        appState = res.state;
        saveStateLocally(appState);
        renderAll();
        showBanner(res.message, 'success');
        trigger3DBurst('#ff2e93');
      });
    });

    refresh3DCards();
  }

  function renderSessionsCalendar(sessions) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfToday.getTime() + i * 86400000);
      const next = new Date(d.getTime() + 86400000);
      const daySessions = sessions.filter((s) => {
        const ms = Date.parse(s.startTime);
        return ms >= d.getTime() && ms < next.getTime() && s.status !== 'Cancelled';
      });
      return { date: d, items: daySessions };
    });

    el.mySessionsContainer.innerHTML = `
      <div class="calendar-grid">
        ${days
          .map(({ date, items }) => {
            const label = date.toLocaleDateString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric'
            });
            return `
              <div class="calendar-day">
                <div class="calendar-day-head">${escapeHtml(label)}</div>
                ${
                  items.length === 0
                    ? `<span class="text-xs muted-text">No sessions</span>`
                    : items
                        .map((s) => {
                          const timeStr = new Date(s.startTime).toLocaleTimeString(undefined, {
                            hour: '2-digit',
                            minute: '2-digit'
                          });
                          return `
                            <div class="calendar-event">
                              <div class="mono text-xs">${escapeHtml(timeStr)} · ${escapeHtml(s.status)}</div>
                              <strong>${escapeHtml(s.offerTitle)}</strong>
                              <div class="text-xs muted-text">with ${escapeHtml(s.mentorName)}</div>
                            </div>
                          `;
                        })
                        .join('')
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // Mentor Desk View
  function renderMentorDesk() {
    const active = getActiveMember();
    const nowMs = Date.now();

    // Bookings made on active member's offers, sorted by startTime ascending
    const mentorBookings = appState.sessions
      .filter((s) => s.mentorId === active.id)
      .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));

    if (mentorBookings.length === 0) {
      el.mentorBookingsContainer.innerHTML = `
        <div class="empty-state">
          <h4>No learner bookings yet</h4>
          <p>When learners book one of your offers, their scheduled sessions will appear here sorted by start time.</p>
        </div>
      `;
    } else {
      el.mentorBookingsContainer.innerHTML = `<div class="session-list">${mentorBookings
        .map((s) => {
          const started = nowMs >= Date.parse(s.startTime);
          let statusBadge = 'badge-blue';
          if (s.status === 'Completed') statusBadge = 'badge-success';
          if (s.status === 'Cancelled') statusBadge = 'badge-danger';

          let actionHtml = '';
          if (s.status === 'Booked') {
            actionHtml = `
              <span class="text-xs ${started ? '' : 'muted-text'}">
                ${started ? 'Started — ready to complete' : 'Scheduled in the future'}
              </span>
              <button type="button" class="btn btn-primary btn-sm complete-session-btn" data-session-id="${escapeHtml(
                s.id
              )}">
                Mark Completed
              </button>
            `;
          } else if (s.status === 'Completed') {
            actionHtml = `<span class="badge badge-success">+${s.creditCost} cr earned</span>`;
          } else {
            actionHtml = `<span class="text-xs muted-text">Cancelled by learner</span>`;
          }

          return `
            <div class="session-card" style="padding: 14px;">
              <div class="session-main">
                <div class="session-head-row">
                  <span class="badge badge-neutral mono">${escapeHtml(s.id)}</span>
                  <span class="badge ${statusBadge}">${escapeHtml(s.status)}</span>
                </div>
                <strong style="display:block; margin-bottom:4px;">${escapeHtml(s.offerTitle)}</strong>
                <div class="session-meta">
                  <span>Learner: <strong>${escapeHtml(s.learnerName)}</strong></span>
                  <span>${escapeHtml(formatTimeRange(s.startTime, s.duration))}</span>
                  <span class="mono">${s.creditCost} cr</span>
                </div>
              </div>
              <div class="session-actions" style="min-width: 170px;">
                ${actionHtml}
              </div>
            </div>
          `;
        })
        .join('')}</div>`;

      el.mentorBookingsContainer.querySelectorAll('.complete-session-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const res = await apiRequest(
            `/api/bookings/${encodeURIComponent(btn.dataset.sessionId)}/complete`,
            'POST',
            {
              mentorId: active.id,
              clientState: appState
            }
          );
          if (!res.ok) {
            showBanner(res.error, 'error');
            return;
          }
          appState = res.state;
          saveStateLocally(appState);
          renderAll();
          showBanner(res.message, 'success');
          trigger3DBurst('#15803d');
        });
      });
    }

    // Mentor's Own Published Offers
    const myOffers = appState.offers.filter((o) => o.mentorId === active.id);
    if (myOffers.length === 0) {
      el.mentorOwnOffersContainer.innerHTML = `<p class="muted-text text-sm">You have not published any offers yet.</p>`;
    } else {
      el.mentorOwnOffersContainer.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Skill Title</th>
                <th>Category</th>
                <th>Level</th>
                <th>Duration</th>
                <th>Cost</th>
                <th>Open Slots</th>
                <th>Rating</th>
              </tr>
            </thead>
            <tbody>
              ${myOffers
                .map((o) => {
                  const openCount = getOpenSlots(o, nowMs).length;
                  const stats = getOfferRatingStats(o);
                  return `
                    <tr>
                      <td><strong>${escapeHtml(o.title)}</strong></td>
                      <td>${escapeHtml(o.category)}</td>
                      <td>${escapeHtml(o.level)}</td>
                      <td>${o.duration} min</td>
                      <td class="mono">${o.creditCost} cr</td>
                      <td>${openCount === 0 ? '<span class="badge badge-danger">Fully Booked</span>' : openCount}</td>
                      <td>${stats.count > 0 ? `★ ${stats.average} (${stats.count})` : '—'}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    renderPendingSlots();
  }

  function renderPendingSlots() {
    if (pendingNewSlots.length === 0) {
      el.pendingSlotsList.innerHTML =
        '<span class="text-xs muted-text">No time slots added yet. Add at least 1 slot.</span>';
      return;
    }
    el.pendingSlotsList.innerHTML = [...pendingNewSlots]
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .map(
        (iso) => `
        <span class="slot-chip">
          <span>${escapeHtml(formatDateTime(iso))}</span>
          <button type="button" class="remove-pending-slot" data-iso="${escapeHtml(iso)}" aria-label="Remove slot">&times;</button>
        </span>
      `
      )
      .join('');

    el.pendingSlotsList.querySelectorAll('.remove-pending-slot').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingNewSlots = pendingNewSlots.filter((s) => s !== btn.dataset.iso);
        renderPendingSlots();
      });
    });
  }

  function showCreateOfferError(msg) {
    el.createOfferSuccess.classList.add('hidden');
    el.createOfferError.textContent = msg;
    el.createOfferError.classList.remove('hidden');
  }

  function clearCreateOfferAlerts() {
    el.createOfferError.classList.add('hidden');
    el.createOfferSuccess.classList.add('hidden');
  }

  async function handleCreateOfferSubmit(e) {
    e.preventDefault();
    clearCreateOfferAlerts();
    const active = getActiveMember();

    const payload = {
      mentorId: active.id,
      title: el.offerTitle.value,
      category: el.offerCategory.value,
      level: el.offerLevel.value,
      duration: Number(el.offerDuration.value),
      creditCost: Number(el.offerCost.value),
      description: el.offerDesc.value,
      slotTimes: pendingNewSlots,
      clientState: appState
    };

    const res = await apiRequest('/api/offers', 'POST', payload);
    if (!res.ok) {
      showCreateOfferError(res.error);
      return;
    }

    appState = res.state;
    pendingNewSlots = [];
    el.offerTitle.value = '';
    el.offerDesc.value = '';
    saveStateLocally(appState);
    renderAll();

    el.createOfferSuccess.textContent = res.message;
    el.createOfferSuccess.classList.remove('hidden');
    showBanner(res.message, 'success');
    trigger3DBurst('#0f766e');
  }

  // Leaderboard View
  function renderLeaderboard() {
    const rows = appState.members
      .map((member) => {
        const completedTaught = appState.sessions.filter(
          (s) => s.mentorId === member.id && s.status === 'Completed'
        );
        const creditsEarned = appState.ledger
          .filter((tx) => tx.memberId === member.id && tx.type === 'earning')
          .reduce((sum, tx) => sum + tx.amount, 0);

        const memberOffers = appState.offers.filter((o) => o.mentorId === member.id);
        let ratingSum = 0;
        let ratingCount = 0;
        memberOffers.forEach((o) => {
          const st = getOfferRatingStats(o);
          ratingSum += st.average * st.count;
          ratingCount += st.count;
        });
        const avgRating = ratingCount > 0 ? (ratingSum / ratingCount).toFixed(2) : '—';

        return {
          member,
          completedCount: completedTaught.length,
          creditsEarned,
          offersCount: memberOffers.length,
          avgRating,
          ratingCount
        };
      })
      .sort(
        (a, b) =>
          b.completedCount - a.completedCount ||
          b.creditsEarned - a.creditsEarned ||
          (Number(b.avgRating) || 0) - (Number(a.avgRating) || 0)
      );

    el.leaderboardContainer.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Mentor</th>
              <th>Completed Sessions</th>
              <th>Credits Earned</th>
              <th>Offers Listed</th>
              <th>Avg Rating</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r, idx) => `
              <tr>
                <td class="mono"><strong>#${idx + 1}</strong></td>
                <td>
                  <strong>${escapeHtml(r.member.name)}</strong>
                  <div class="text-xs muted-text">${escapeHtml(r.member.major)}</div>
                </td>
                <td class="mono"><strong>${r.completedCount}</strong></td>
                <td class="mono amount-pos">+${r.creditsEarned} cr</td>
                <td>${r.offersCount}</td>
                <td>${r.ratingCount > 0 ? `★ ${r.avgRating} (${r.ratingCount})` : '—'}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // 3D Tilt Cards, Specular Sheen & Ambient Particle Stage
  let burstParticles = [];

  function refresh3DCards() {
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const selectors =
      '.top-roll-block, .landing-hero, .mentor-banner-card, .offer-card, .stat-card, .session-card, .rec-item';

    document.querySelectorAll(selectors).forEach((card, idx) => {
      card.classList.add('tilt-3d');
      if (card.classList.contains('offer-card')) {
        card.style.animationDelay = `${Math.min(idx, 12) * 35}ms`;
      }
      if (!canHover || reducedMotion || card.dataset.tiltBound === '1') return;
      card.dataset.tiltBound = '1';

      const maxDeg = card.classList.contains('landing-hero') || card.classList.contains('mentor-banner-card')
        ? 3.2
        : 6.5;

      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        const ry = ((px - 0.5) * 2 * maxDeg).toFixed(2);
        const rx = ((0.5 - py) * 2 * maxDeg).toFixed(2);

        card.classList.add('is-tilting');
        card.style.setProperty('--rx', `${rx}deg`);
        card.style.setProperty('--ry', `${ry}deg`);
        card.style.setProperty('--lift', '-4px');
        card.style.setProperty('--glare', '1');
        card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      });

      card.addEventListener('pointerleave', () => {
        card.classList.remove('is-tilting');
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
        card.style.setProperty('--lift', '0px');
        card.style.setProperty('--glare', '0');
      });
    });
  }

  function trigger3DBurst(accentHex = '#ff2e93') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.35;
    const palette = [accentHex, '#ff2e93', '#0f766e', '#f59e0b', '#2dd4bf'];
    for (let i = 0; i < 34; i++) {
      const angle = (Math.PI * 2 * i) / 34 + (Math.random() - 0.5) * 0.3;
      const speed = 2.6 + Math.random() * 5.2;
      burstParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
        size: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        life: 1,
        color: palette[i % palette.length]
      });
    }
  }

  function init3DStage() {
    const canvas = document.getElementById('fxCanvas');
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let mouseNormX = 0;
    let mouseNormY = 0;
    let targetNormX = 0;
    let targetNormY = 0;

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener('resize', resize);

    window.addEventListener(
      'pointermove',
      (e) => {
        targetNormX = (e.clientX / Math.max(w, 1) - 0.5) * 2;
        targetNormY = (e.clientY / Math.max(h, 1) - 0.5) * 2;
      },
      { passive: true }
    );

    const floaters = Array.from({ length: 24 }, (_, idx) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      z: 0.35 + Math.random() * 0.85,
      r: 8 + Math.random() * 18,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -0.15 - Math.random() * 0.25,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.012,
      kind: idx % 3 // 0: rotated cube-square, 1: time-credit ring, 2: diamond prism
    }));

    function drawFrame() {
      ctx.clearRect(0, 0, w, h);
      mouseNormX += (targetNormX - mouseNormX) * 0.05;
      mouseNormY += (targetNormY - mouseNormY) * 0.05;

      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

      for (const p of floaters) {
        p.x += p.vx;
        p.y += p.vy;
        p.angle += p.spin;

        if (p.y < -40) {
          p.y = h + 40;
          p.x = Math.random() * w;
        }
        if (p.x < -40) p.x = w + 40;
        if (p.x > w + 40) p.x = -40;

        const px = p.x + mouseNormX * 26 * p.z;
        const py = p.y + mouseNormY * 20 * p.z;
        const alpha = (isDark ? 0.13 : 0.1) * p.z;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.angle);
        ctx.strokeStyle =
          p.kind === 1
            ? `rgba(255, 46, 147, ${alpha})`
            : isDark
            ? `rgba(45, 212, 191, ${alpha})`
            : `rgba(15, 118, 110, ${alpha})`;
        ctx.lineWidth = 1.4;

        if (p.kind === 0) {
          const s = p.r * p.z;
          ctx.strokeRect(-s / 2, -s / 2, s, s);
        } else if (p.kind === 1) {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * p.z * 0.65, p.r * p.z * 0.42, p.angle * 0.5, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const d = p.r * p.z * 0.72;
          ctx.beginPath();
          ctx.moveTo(0, -d);
          ctx.lineTo(d, 0);
          ctx.lineTo(0, d);
          ctx.lineTo(-d, 0);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Celebratory 3D burst particles
      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const b = burstParticles[i];
        b.x += b.vx;
        b.y += b.vy;
        b.vy += 0.14;
        b.rot += b.vrot;
        b.life -= 0.022;
        if (b.life <= 0) {
          burstParticles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, b.life);
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.scale(Math.cos(b.rot), 1);
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 2, b.size, b.size * 0.7);
        ctx.restore();
      }

      requestAnimationFrame(drawFrame);
    }

    requestAnimationFrame(drawFrame);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
