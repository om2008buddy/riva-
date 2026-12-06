import { BUSINESSES } from './config.js';
import { fetchBusinessData, isSchemaMissingError } from './supabase.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderDealersView } from './views/dealers.js';
import { renderStockView } from './views/stock.js';
import { renderBillingView } from './views/billing.js';
import { escapeHtml, showToast } from './utils.js';

const STORAGE_KEY = 'riva_active_business_id';

const state = {
  businessId: localStorage.getItem(STORAGE_KEY) || null,
  activePage: 'dashboard',
  loading: false,
  schemaMissing: false,
  lastError: null,
  mobileNavOpen: false,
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
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`,
  },
  {
    id: 'dealers',
    label: 'Dealers',
    icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  },
  {
    id: 'stock',
    label: 'Stock',
    icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  },
  {
    id: 'buying',
    label: 'Buying',
    icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
  },
  {
    id: 'selling',
    label: 'Selling',
    icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/></svg>`,
  },
];

const PAGE_TITLES = {
  dashboard: { title: 'Dashboard', subtitle: 'All totals, Kachu & GST breakdown, and live pending bills' },
  dealers: { title: 'Dealers', subtitle: 'Manage dealer names, firms, GST numbers, phones & addresses' },
  stock: { title: 'Stock Inventory', subtitle: 'Manual stock entries & live sync with Buying and Selling bills' },
  buying: { title: 'Buying Bills', subtitle: 'Purchase bills with Kachu / Paka & GST split and payment tracking' },
  selling: { title: 'Selling Bills', subtitle: 'Sales bills (optional dealer) with Kachu / Paka & GST split' },
};

async function reloadData() {
  if (!state.businessId) return;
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

function selectBusiness(businessId) {
  state.businessId = businessId;
  state.activePage = 'dashboard';
  localStorage.setItem(STORAGE_KEY, businessId);
  reloadData();
}

function switchToSelector() {
  state.businessId = null;
  localStorage.removeItem(STORAGE_KEY);
  renderLanding();
}

function renderLanding() {
  const root = document.getElementById('app');
  const cards = Object.values(BUSINESSES)
    .map(
      (b) => `
      <button class="business-card" data-select-business="${b.id}">
        <div class="business-logo-box">${b.logoSvg}</div>
        <h2>${escapeHtml(b.name)}</h2>
        <p>${escapeHtml(b.tagline)}</p>
        <span class="business-cta">
          Open Workspace
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
        </span>
      </button>
    `
    )
    .join('');

  root.innerHTML = `
    <main class="landing-screen">
      <div class="landing-header">
        <div class="landing-eyebrow">Billing &amp; Inventory Suite</div>
        <h1 class="landing-title">Select Your Business</h1>
        <p class="landing-subtitle">
          Choose a workspace below. Both businesses share the same billing, Kachu/GST split, dealer, and stock tools with separate ledgers.
        </p>
      </div>
      <section class="business-grid">${cards}</section>
    </main>
  `;

  root.querySelectorAll('[data-select-business]').forEach((btn) => {
    btn.addEventListener('click', () => selectBusiness(btn.dataset.selectBusiness));
  });
}

function setMobileNav(open) {
  state.mobileNavOpen = Boolean(open);
  const shell = document.getElementById('app-shell');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (shell) shell.classList.toggle('nav-open', state.mobileNavOpen);
  if (sidebar) sidebar.classList.toggle('open', state.mobileNavOpen);
  if (backdrop) backdrop.classList.toggle('open', state.mobileNavOpen);
  document.body.style.overflow = state.mobileNavOpen ? 'hidden' : '';
}

function renderAppShell() {
  const biz = BUSINESSES[state.businessId];
  if (!biz) {
    document.body.style.overflow = '';
    renderLanding();
    return;
  }

  const pendingCount = state.data.bills.filter((b) => Number(b.pending_amount || 0) > 0).length;
  const pageMeta = PAGE_TITLES[state.activePage] || PAGE_TITLES.dashboard;

  const root = document.getElementById('app');
  root.innerHTML = `
    <div class="app-shell ${state.mobileNavOpen ? 'nav-open' : ''}" id="app-shell">
      <div class="sidebar-backdrop ${state.mobileNavOpen ? 'open' : ''}" id="sidebar-backdrop" aria-hidden="true"></div>

      <aside class="sidebar ${state.mobileNavOpen ? 'open' : ''}" id="sidebar">
        <div class="sidebar-mobile-bar">
          <span class="sidebar-mobile-title">Navigation</span>
          <button class="sidebar-close-btn" id="btn-close-sidebar" aria-label="Close Menu">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            <span>Close</span>
          </button>
        </div>

        <div class="brand-panel">
          <div class="brand-logo-sm">${biz.logoSvg}</div>
          <div class="brand-meta">
            <div class="brand-name">${escapeHtml(biz.name)}</div>
            <div class="brand-tag">${escapeHtml(biz.badge)} Workspace</div>
          </div>
        </div>

        <button class="switch-btn" id="btn-switch-business">
          <span>Switch Business</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>
        </button>

        <div class="nav-section-label">Menu</div>
        <nav class="nav-list">
          ${NAV_ITEMS.map((item) => {
            const badgeVal =
              item.id === 'dashboard' && pendingCount > 0
                ? pendingCount
                : item.id === 'dealers'
                ? state.data.dealers.length
                : item.id === 'stock'
                ? state.data.stock.length
                : null;
            return `
              <button class="nav-item ${state.activePage === item.id ? 'active' : ''}" data-nav="${item.id}">
                <span class="nav-item-left">${item.icon}<span>${item.label}</span></span>
                ${badgeVal !== null ? `<span class="nav-badge num">${badgeVal}</span>` : ''}
              </button>
            `;
          }).join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="db-status" title="${state.schemaMissing ? 'Run SQL Schema' : state.lastError ? 'Disconnected' : 'Connected'}">
            <span class="status-dot ${state.lastError ? 'error' : ''}" aria-label="${state.lastError ? 'Disconnected' : 'Connected'}"></span>
            <span style="font-size: 11px; opacity: 0.85;">${escapeHtml(biz.name)} Ledger</span>
          </div>
        </div>
      </aside>

      <div class="main-wrap">
        <header class="topbar">
          <div class="topbar-left">
            <button class="mobile-menu-btn" id="btn-mobile-menu" aria-label="Open Menu">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div class="topbar-titles">
              <h1 class="page-title">${escapeHtml(pageMeta.title)}</h1>
              <p class="page-subtitle">${escapeHtml(pageMeta.subtitle)}</p>
            </div>
          </div>
          <div class="topbar-actions">
            <button class="btn btn-outline btn-sm" id="btn-refresh-data">
              ${state.loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </header>

        <main class="content-body">
          ${
            state.schemaMissing
              ? `
            <div class="setup-alert">
              <div>
                <h3>Supabase Tables Not Found Yet</h3>
                <p>
                  Run <code>supabase/schema.sql</code> in your Supabase Dashboard &rarr; <strong>SQL Editor</strong> once, then click <strong>Refresh</strong>.
                </p>
              </div>
              <a class="btn btn-primary btn-sm" href="./supabase/schema.sql" target="_blank" rel="noopener">View schema.sql</a>
            </div>
          `
              : ''
          }
          <div id="page-content"></div>
        </main>
      </div>
    </div>
  `;

  document.body.style.overflow = state.mobileNavOpen ? 'hidden' : '';

  document.getElementById('btn-switch-business').addEventListener('click', () => {
    setMobileNav(false);
    switchToSelector();
  });
  document.getElementById('btn-refresh-data').addEventListener('click', reloadData);
  document.getElementById('btn-mobile-menu').addEventListener('click', () => {
    setMobileNav(!state.mobileNavOpen);
  });
  document.getElementById('btn-close-sidebar').addEventListener('click', () => {
    setMobileNav(false);
  });
  document.getElementById('sidebar-backdrop').addEventListener('click', () => {
    setMobileNav(false);
  });

  root.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activePage = btn.dataset.nav;
      setMobileNav(false);
      renderAppShell();
    });
  });

  renderActivePage();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.mobileNavOpen) {
    setMobileNav(false);
  }
});

function renderActivePage() {
  if (state.loading && state.data.bills.length === 0 && !state.schemaMissing) {
    document.getElementById('page-content').innerHTML = `
      <div class="card"><div class="card-body" style="text-align: center; padding: 48px; color: var(--text-muted);">Loading ${escapeHtml(BUSINESSES[state.businessId].name)} ledger...</div></div>
    `;
    return;
  }

  switch (state.activePage) {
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

// Boot
if (state.businessId && BUSINESSES[state.businessId]) {
  reloadData();
} else {
  renderLanding();
}
