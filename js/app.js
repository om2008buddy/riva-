import { BUSINESSES } from './config.js';
import { icons } from './icons.js';
import { preloadLogos } from './pdfGenerator.js';
import { fetchBusinessData, fetchLandingStats, isSchemaMissingError } from './supabase.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderVepariView } from './views/vepari.js';
import { renderDealersView } from './views/dealers.js';
import { renderStockView } from './views/stock.js';
import { renderBillingView } from './views/billing.js';
import {
  closeModal,
  currentMonthISO,
  escapeHtml,
  formatINR,
  formatMonthLabel,
  matchesMonth,
  showToast,
} from './utils.js';

const STORAGE_KEY = 'riva_active_business_id';
const THEME_KEY = 'riva_theme';

function getInitialTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

const state = {
  businessId: localStorage.getItem(STORAGE_KEY) || null,
  theme: getInitialTheme(),
  activePage: 'dashboard',
  selectedMonth: currentMonthISO(),
  lastKnownMonth: currentMonthISO(),
  mobileNavOpen: false,
  selectedVepariKey: null,
  vepariSearch: '',
  vepariTypeFilter: 'all',
  vepariFlowFilter: 'all',
  loading: false,
  schemaMissing: false,
  lastError: null,
  landingStats: null,
  dashboardPendingTab: 'all',
  buyingFilter: 'all',
  sellingFilter: 'all',
  dealerSearch: '',
  stockSearch: '',
  buyingSearch: '',
  sellingSearch: '',
  data: {
    dealers: [],
    stock: [],
    movements: [],
    bills: [],
    batches: [],
    billItems: [],
    payments: [],
  },
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: icons.dashboard },
  { id: 'vepari', label: 'Vepari', icon: icons.bookOpen },
  { id: 'dealers', label: 'Dealers', icon: icons.users },
  { id: 'stock', label: 'Stock', icon: icons.package },
  { id: 'buying', label: 'Buying', icon: icons.shoppingBag },
  { id: 'selling', label: 'Selling', icon: icons.fileText },
];

const PAGE_TITLES = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Totals, Kachu & GST breakdown, and live pending bills',
  },
  vepari: {
    title: 'Vepari',
    subtitle: 'Search any Vepari for To Take, To Give, Net balance, Pay & Receive',
  },
  dealers: {
    title: 'Dealers',
    subtitle: 'Dealer directory, GST numbers, phones, and firm addresses',
  },
  stock: {
    title: 'Stock',
    subtitle: 'Manual entries and live sync from Buying and Selling bills',
  },
  buying: {
    title: 'Buying',
    subtitle: 'Purchase bills with Kachu / Paka & GST split and payments',
  },
  selling: {
    title: 'Selling',
    subtitle: 'Sales bills with optional dealer, Kachu & GST split, and collections',
  },
};

function syncCurrentMonthRollover() {
  const nowMonth = currentMonthISO();
  if (state.lastKnownMonth !== nowMonth) {
    state.lastKnownMonth = nowMonth;
    state.selectedMonth = nowMonth;
  }
}

function getAvailableMonths() {
  const set = new Set([currentMonthISO()]);
  for (const b of state.data.bills || []) {
    if (b.bill_date && String(b.bill_date).length >= 7) {
      set.add(String(b.bill_date).slice(0, 7));
    }
  }
  for (const m of state.data.movements || []) {
    if (m.created_at && String(m.created_at).length >= 7) {
      set.add(String(m.created_at).slice(0, 7));
    }
  }
  if (state.selectedMonth && state.selectedMonth !== 'all') {
    set.add(state.selectedMonth);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

async function reloadData() {
  if (!state.businessId) return;
  syncCurrentMonthRollover();
  state.loading = true;
  state.lastError = null;
  renderAppShell();
  try {
    state.data = await fetchBusinessData(state.businessId);
    state.schemaMissing = false;
  } catch (err) {
    state.lastError = err.message || 'Database connection error';
    state.schemaMissing = isSchemaMissingError(err);
    if (!state.schemaMissing) {
      showToast(state.lastError, 'error');
    }
  } finally {
    state.loading = false;
    renderAppShell();
  }
}

function selectBusiness(businessId, keepPage = false) {
  state.businessId = businessId;
  if (!keepPage) state.activePage = 'dashboard';
  state.selectedVepariKey = null;
  state.selectedMonth = currentMonthISO();
  state.lastKnownMonth = state.selectedMonth;
  state.mobileNavOpen = false;
  localStorage.setItem(STORAGE_KEY, businessId);
  reloadData();
}

function setMobileNav(open) {
  state.mobileNavOpen = Boolean(open);
  const shell = document.getElementById('app-shell');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (shell) shell.classList.toggle('nav-open', state.mobileNavOpen);
  if (sidebar) sidebar.classList.toggle('open', state.mobileNavOpen);
  if (backdrop) backdrop.classList.toggle('open', state.mobileNavOpen);
  document.body.classList.toggle('nav-locked', state.mobileNavOpen);
}

function switchToSelector() {
  state.businessId = null;
  localStorage.removeItem(STORAGE_KEY);
  renderLanding();
}

async function loadLandingStats() {
  try {
    const stats = await fetchLandingStats();
    if (stats && !state.businessId) {
      state.landingStats = stats;
      renderLanding(false);
    }
  } catch {
    // Silent fallback when schema isn't ready yet
  }
}

function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem(THEME_KEY, state.theme);
}

function toggleTheme() {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  if (state.businessId && BUSINESSES[state.businessId]) {
    renderAppShell();
  } else {
    renderLanding(false);
  }
}

function renderThemeToggleHtml() {
  const isDark = state.theme === 'dark';
  return `
    <button class="theme-toggle-btn" id="btn-theme-toggle" title="Switch to ${isDark ? 'light' : 'dark'} theme" aria-label="Toggle theme">
      ${isDark ? icons.sun(15) : icons.moon(15)}
      <span class="theme-label">${isDark ? 'Light' : 'Dark'}</span>
    </button>
  `;
}

function setDocumentBranding(biz = null) {
  const iconHref = biz?.logoUrl || './assets/rfb-logo.jpg';
  const fav = document.getElementById('app-favicon');
  if (fav) fav.href = iconHref;
  const apple = document.querySelector('link[rel="apple-touch-icon"]');
  if (apple) apple.href = iconHref;
  document.title = biz
    ? `${biz.name} — Ledger`
    : 'Riva Fashion Bazar & Shreenath Fancy Lace — Ledger';
}

function renderLanding(triggerFetch = true) {
  setDocumentBranding(null);
  document.body.classList.remove('modal-open', 'in-workspace');
  document.documentElement.classList.remove('modal-open');
  document.body.style.top = '';

  const root = document.getElementById('app');
  const cards = Object.values(BUSINESSES)
    .map((b) => {
      const st = state.landingStats?.[b.id];
      return `
        <button class="business-card" data-select-business="${b.id}">
          <div class="business-logo-box">${b.logoSvg}</div>
          <h2>${escapeHtml(b.name)}</h2>
          <p>${escapeHtml(b.tagline)}</p>
          <div class="business-stats-row">
            <div class="business-stat">
              <span class="business-stat-label">Dealers</span>
              <span class="business-stat-val">${st ? st.dealers : '—'}</span>
            </div>
            <div class="business-stat">
              <span class="business-stat-label">Stock items</span>
              <span class="business-stat-val">${st ? st.stock : '—'}</span>
            </div>
            <div class="business-stat">
              <span class="business-stat-label">Pending</span>
              <span class="business-stat-val">${st ? formatINR(st.pendingAmount) : '—'}</span>
            </div>
          </div>
          <span class="business-open-pill">
            <span>Open</span>
            ${icons.arrowRight(15)}
          </span>
        </button>
      `;
    })
    .join('');

  root.innerHTML = `
    <main class="landing-screen">
      <div class="landing-theme-toggle">${renderThemeToggleHtml()}</div>
      <div class="landing-header">
        <h1 class="landing-title">Select your business</h1>
      </div>
      <section class="business-grid">${cards}</section>
    </main>
  `;

  document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
  root.querySelectorAll('[data-select-business]').forEach((btn) => {
    btn.addEventListener('click', () => selectBusiness(btn.dataset.selectBusiness));
  });

  if (triggerFetch) {
    loadLandingStats();
  }
}

function renderSkeletonPage() {
  return `
    <div class="dashboard-stack">
      <div class="group-card">
        <div class="skeleton" style="height: 18px; width: 120px; margin-bottom: 20px;"></div>
        <div class="metrics-row">
          <div class="metric-cell"><div class="skeleton" style="height: 14px; width: 45%;"></div><div class="skeleton" style="height: 32px; width: 70%; margin-top: 8px;"></div></div>
          <div class="metric-cell"><div class="skeleton" style="height: 14px; width: 45%;"></div><div class="skeleton" style="height: 32px; width: 70%; margin-top: 8px;"></div></div>
          <div class="metric-cell"><div class="skeleton" style="height: 14px; width: 45%;"></div><div class="skeleton" style="height: 32px; width: 70%; margin-top: 8px;"></div></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div class="skeleton" style="height: 18px; width: 160px;"></div></div>
        <div class="card-body" style="display: flex; flex-direction: column; gap: 16px;">
          <div class="skeleton" style="height: 44px; width: 100%;"></div>
          <div class="skeleton" style="height: 44px; width: 100%;"></div>
        </div>
      </div>
    </div>
  `;
}

function renderAppShell() {
  const biz = BUSINESSES[state.businessId];
  if (!biz) {
    renderLanding();
    return;
  }

  const otherBiz = Object.values(BUSINESSES).find((b) => b.id !== state.businessId);
  setDocumentBranding(biz);
  document.body.classList.add('in-workspace');

  const curMonth = currentMonthISO();
  const monthsList = getAvailableMonths();
  const monthBills = state.data.bills.filter((b) => matchesMonth(b.bill_date, state.selectedMonth));
  const pendingCount = monthBills.filter((b) => Number(b.pending_amount || 0) > 0).length;
  const pageMeta = PAGE_TITLES[state.activePage] || PAGE_TITLES.dashboard;

  const root = document.getElementById('app');
  root.innerHTML = `
    <div class="app-shell ${state.mobileNavOpen ? 'nav-open' : ''}" id="app-shell">
      <div class="sidebar-backdrop ${state.mobileNavOpen ? 'open' : ''}" id="sidebar-backdrop" aria-hidden="true"></div>

      <aside class="sidebar ${state.mobileNavOpen ? 'open' : ''}" id="sidebar">
        <div class="sidebar-mobile-bar">
          <span class="sidebar-mobile-title">Menu</span>
          <button class="sidebar-close-btn" id="btn-close-sidebar" aria-label="Close Menu">
            ${icons.x(16)}
            <span>Close</span>
          </button>
        </div>

        <div class="brand-header">
          <div class="brand-logo-plain">${biz.logoSvg}</div>
          <div class="brand-meta">
            <div class="brand-name">${escapeHtml(biz.name)}</div>
            <div class="brand-tag">${escapeHtml(biz.badge)} workspace</div>
          </div>
        </div>

        <div class="firm-hop-group">
          ${
            otherBiz
              ? `<button class="switch-btn firm-hop-btn" id="btn-hop-firm" title="Switch directly to ${escapeHtml(otherBiz.name)}">
                  <span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Hop to ${escapeHtml(otherBiz.name)}</span>
                  ${icons.arrowRight(14)}
                </button>`
              : ''
          }
          <button class="switch-btn" id="btn-switch-business">
            <span>All firms</span>
            ${icons.repeat(14)}
          </button>
        </div>

        <div class="nav-section-label">Menu</div>
        <nav class="nav-list">
          ${NAV_ITEMS.map((item) => {
            const countVal =
              item.id === 'dashboard' && pendingCount > 0
                ? pendingCount
                : item.id === 'dealers'
                ? state.data.dealers.length
                : item.id === 'stock'
                ? state.data.stock.length
                : null;
            return `
              <button class="nav-item ${state.activePage === item.id ? 'active' : ''}" data-nav="${item.id}">
                <span class="nav-item-left">${item.icon(20)}<span>${item.label}</span></span>
                ${countVal !== null ? `<span class="nav-count">${countVal}</span>` : ''}
              </button>
            `;
          }).join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="db-status" title="${state.schemaMissing ? 'Run SQL Schema' : state.lastError ? 'Disconnected' : 'Connected'}">
            <span class="status-dot ${state.lastError ? 'error' : ''}" aria-label="${state.lastError ? 'Disconnected' : 'Connected'}"></span>
            <span>${escapeHtml(biz.name)}</span>
          </div>
        </div>
      </aside>

      <div class="main-wrap">
        <header class="topbar">
          <div class="topbar-inner">
            <div class="topbar-left">
              <button class="mobile-menu-btn" id="btn-mobile-menu" aria-label="Open menu">
                ${icons.menu(20)}
              </button>
              <div class="topbar-titles">
                <h1 class="page-title">${escapeHtml(pageMeta.title)}</h1>
                <p class="page-subtitle">${escapeHtml(pageMeta.subtitle)}</p>
              </div>
            </div>
            <div class="topbar-actions">
              <select class="month-select" id="topbar-month-select" aria-label="Select month">
                ${monthsList
                  .map(
                    (m) =>
                      `<option value="${m}" ${state.selectedMonth === m ? 'selected' : ''}>${escapeHtml(
                        formatMonthLabel(m)
                      )}${m === curMonth ? ' (Current)' : ''}</option>`
                  )
                  .join('')}
                <option value="all" ${state.selectedMonth === 'all' ? 'selected' : ''}>All months</option>
              </select>
              ${
                otherBiz
                  ? `<button class="topbar-brand-pill" id="btn-mobile-hop" title="Switch directly to ${escapeHtml(otherBiz.name)}">
                      <span class="status-dot ${state.lastError ? 'error' : ''}"></span>
                      <span>${escapeHtml(biz.badge)}</span>
                      ${icons.repeat(13)}
                    </button>`
                  : ''
              }
              ${renderThemeToggleHtml()}
              <button class="btn btn-soft btn-sm btn-refresh-compact" id="btn-refresh-data" aria-label="Refresh">
                ${icons.refresh(15)}
                <span class="refresh-label">${state.loading ? 'Syncing' : 'Refresh'}</span>
              </button>
            </div>
          </div>
        </header>

        <main class="content-body">
          ${
            state.schemaMissing
              ? `
            <div class="setup-alert">
              <div>
                <h3>Supabase tables not found yet</h3>
                <p>
                  Run <code>supabase/schema.sql</code> in your Supabase SQL Editor once, then tap Refresh.
                </p>
              </div>
              <a class="btn btn-accent btn-sm" href="./supabase/schema.sql" target="_blank" rel="noopener">View schema.sql</a>
            </div>
          `
              : ''
          }
          <div id="page-content"></div>
        </main>
      </div>
    </div>
  `;

  document.body.classList.toggle('nav-locked', state.mobileNavOpen);

  document.getElementById('btn-switch-business').addEventListener('click', () => {
    setMobileNav(false);
    switchToSelector();
  });

  const hopBtn = document.getElementById('btn-hop-firm');
  if (hopBtn && otherBiz) {
    hopBtn.addEventListener('click', () => {
      setMobileNav(false);
      selectBusiness(otherBiz.id, true);
      showToast(`Switched to ${otherBiz.name}`, 'info');
    });
  }

  const mobileHopBtn = document.getElementById('btn-mobile-hop');
  if (mobileHopBtn && otherBiz) {
    mobileHopBtn.addEventListener('click', () => {
      setMobileNav(false);
      selectBusiness(otherBiz.id, true);
      showToast(`Switched to ${otherBiz.name}`, 'info');
    });
  }

  document.getElementById('btn-mobile-menu').addEventListener('click', () => {
    setMobileNav(!state.mobileNavOpen);
  });
  document.getElementById('btn-close-sidebar').addEventListener('click', () => {
    setMobileNav(false);
  });
  document.getElementById('sidebar-backdrop').addEventListener('click', () => {
    setMobileNav(false);
  });

  document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
  document.getElementById('btn-refresh-data').addEventListener('click', reloadData);
  document.getElementById('topbar-month-select').addEventListener('change', (e) => {
    state.selectedMonth = e.target.value;
    renderAppShell();
  });

  root.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activePage = btn.dataset.nav;
      if (btn.dataset.nav !== 'vepari') state.selectedVepariKey = null;
      setMobileNav(false);
      renderAppShell();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  renderActivePage();
}

function renderActivePage() {
  if (state.loading && state.data.bills.length === 0 && !state.schemaMissing) {
    document.getElementById('page-content').innerHTML = renderSkeletonPage();
    return;
  }

  switch (state.activePage) {
    case 'vepari':
      renderVepariView({ state, reloadData });
      break;
    case 'dealers':
      renderDealersView({ state, reloadData });
      break;
    case 'stock':
      renderStockView({ state, reloadData });
      break;
    case 'buying':
      renderBillingView({ state, flowType: 'buying', reloadData });
      break;
    case 'selling':
      renderBillingView({ state, flowType: 'selling', reloadData });
      break;
    case 'dashboard':
    default:
      renderDashboardView({ state, reloadData });
      break;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (state.mobileNavOpen) setMobileNav(false);
    closeModal();
  }
});

window.addEventListener('focus', () => {
  const nowMonth = currentMonthISO();
  if (state.businessId && state.lastKnownMonth !== nowMonth) {
    state.lastKnownMonth = nowMonth;
    state.selectedMonth = nowMonth;
    renderAppShell();
  }
});

// Boot
applyTheme(state.theme);
preloadLogos();
if (state.businessId && BUSINESSES[state.businessId]) {
  reloadData();
} else {
  renderLanding();
}
