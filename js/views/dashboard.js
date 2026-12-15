import { icons } from '../icons.js';
import {
  confirmAndDeleteBill,
  openCreateBillModal,
  openPaymentModal,
  openViewBillModal,
} from '../components/billModal.js';
import { buildDashboardReport } from '../reportTemplates.js';
import {
  animateSegmentedControl,
  escapeHtml,
  formatDate,
  formatINRHtml,
  formatMonthLabel,
  formatQty,
  initSegmentedControls,
  matchesMonth,
  printReport,
  sharePdf,
} from '../utils.js';

function renderSplitBar(kachuVal, gstVal) {
  const total = kachuVal + gstVal;
  const kachuPct = total > 0 ? Math.round((kachuVal / total) * 100) : 50;
  const gstPct = total > 0 ? 100 - kachuPct : 50;
  return `
    <div class="split-bar-wrap">
      <div class="split-bar" aria-hidden="true">
        <div class="split-bar-kachu" style="width: ${total > 0 ? kachuPct : 0}%;"></div>
        <div class="split-bar-gst" style="width: ${total > 0 ? gstPct : 0}%;"></div>
      </div>
      <div class="split-bar-legend num">
        <span>Kachu ${formatINRHtml(kachuVal)}</span>
        <span>GST ${formatINRHtml(gstVal)}</span>
      </div>
    </div>
  `;
}

export function renderDashboardView({ state, reloadData }) {
  const bills = state.data.bills.filter((b) => matchesMonth(b.bill_date, state.selectedMonth));
  const earlierPendingCount =
    state.selectedMonth !== 'all'
      ? state.data.bills.filter(
          (b) =>
            !matchesMonth(b.bill_date, state.selectedMonth) && Number(b.pending_amount || 0) > 0
        ).length
      : 0;
  const buying = bills.filter((b) => b.flow_type === 'buying');
  const selling = bills.filter((b) => b.flow_type === 'selling');

  const sum = (arr, fn) => arr.reduce((acc, x) => acc + Number(fn(x) || 0), 0);

  const buyTotal = sum(buying, (b) => b.amount);
  const buyPaid = sum(buying, (b) => b.paid_amount);
  const buyPending = sum(buying, (b) => b.pending_amount);
  const buyKachu = sum(buying.filter((b) => b.bill_type === 'kachu'), (b) => b.amount);
  const buyGst = sum(buying.filter((b) => b.bill_type === 'gst'), (b) => b.amount);

  const sellTotal = sum(selling, (b) => b.amount);
  const sellPaid = sum(selling, (b) => b.paid_amount);
  const sellPending = sum(selling, (b) => b.pending_amount);
  const sellKachu = sum(selling.filter((b) => b.bill_type === 'kachu'), (b) => b.amount);
  const sellGst = sum(selling.filter((b) => b.bill_type === 'gst'), (b) => b.amount);

  const totalUnits = sum(state.data.stock, (s) => s.quantity);
  const stockValue = sum(state.data.stock, (s) => Number(s.quantity) * Number(s.last_buy_price));

  const pendingTab = state.dashboardPendingTab || 'all';
  const allPending = bills.filter((b) => Number(b.pending_amount || 0) > 0);
  const visiblePending = allPending.filter((b) =>
    pendingTab === 'all' ? true : b.flow_type === pendingTab
  );

  const pendingRows = visiblePending.length
    ? visiblePending
        .map((b) => {
          const isBuying = b.flow_type === 'buying';
          const isGst = b.bill_type === 'gst';
          return `
            <tr>
              <td style="font-weight: 500;">${escapeHtml(b.bill_no)}</td>
              <td>
                <span class="badge ${isBuying ? 'badge-buying' : 'badge-selling'}">
                  <span class="badge-dot"></span>
                  ${isBuying ? 'Buying' : 'Selling'}
                </span>
              </td>
              <td>
                <span class="badge ${isGst ? 'badge-gst' : 'badge-kachu'}">
                  <span class="badge-dot"></span>
                  ${isGst ? 'GST' : 'Kachu'}
                </span>
              </td>
              <td style="color: var(--text-secondary);">${formatDate(b.bill_date)}</td>
              <td>
                <div style="font-weight: 500;">${escapeHtml(b.party_name)}</div>
                <div style="font-size: 13px; color: var(--text-secondary);">${escapeHtml(b.party_firm || b.party_phone || '')}</div>
              </td>
              <td class="text-right num" style="font-weight: 500;">${formatINRHtml(b.amount)}</td>
              <td class="text-right num" style="color: var(--text-secondary);">${formatINRHtml(b.paid_amount)}</td>
              <td class="text-right num" style="color: ${isBuying ? 'var(--pending-pay)' : 'var(--pending-collect)'}; font-weight: 600;">
                ${formatINRHtml(b.pending_amount)}
              </td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-dash-view="${b.id}">
                    ${icons.eye(14)}
                    <span>View</span>
                  </button>
                  <button class="btn btn-emerald btn-sm" data-dash-pay="${b.id}">
                    ${isBuying ? 'Pay' : 'Receive'}
                  </button>
                  <button class="btn btn-danger-text btn-sm" data-dash-del="${b.id}" aria-label="Delete bill">${icons.trash(14)}</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="9">
          <div class="empty-state">
            <div class="empty-state-icon">${icons.check(20)}</div>
            <p>All bills are settled with zero pending balance.</p>
            <button class="btn btn-accent btn-sm" id="empty-new-selling">${icons.plus(15)}<span>Create selling bill</span></button>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="dashboard-stack">
      <div class="dashboard-actions-row">
        <button class="btn btn-soft" id="dash-print-summary">${icons.printer(16)}<span>Print totals</span></button>
        <button class="btn btn-soft" id="dash-share-summary">${icons.share(16)}<span>Share</span></button>
        <button class="btn btn-soft" id="dash-new-buying">${icons.plus(16)}<span>Buying bill</span></button>
        <button class="btn btn-soft" id="dash-new-selling">${icons.plus(16)}<span>Selling bill</span></button>
      </div>

      <section class="group-card">
        <div class="group-card-head">
          <h2 class="group-card-title">Buying</h2>
          <span class="group-card-meta">${buying.length} bill${buying.length === 1 ? '' : 's'}</span>
        </div>
        <div class="metrics-row">
          <div class="metric-cell">
            <span class="metric-label">Billed</span>
            <div class="metric-val">${formatINRHtml(buyTotal)}</div>
            ${renderSplitBar(buyKachu, buyGst)}
          </div>
          <div class="metric-cell">
            <span class="metric-label">Paid</span>
            <div class="metric-val">${formatINRHtml(buyPaid)}</div>
            <span class="metric-sub">Settled amount</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Pending to pay</span>
            <div class="metric-val ${buyPending > 0 ? 'pay-pending' : ''}">${formatINRHtml(buyPending)}</div>
            <span class="metric-sub">${buying.filter((b) => Number(b.pending_amount) > 0).length} pending bills</span>
          </div>
        </div>
      </section>

      <section class="group-card">
        <div class="group-card-head">
          <h2 class="group-card-title">Selling</h2>
          <span class="group-card-meta">${selling.length} bill${selling.length === 1 ? '' : 's'}</span>
        </div>
        <div class="metrics-row">
          <div class="metric-cell">
            <span class="metric-label">Billed</span>
            <div class="metric-val">${formatINRHtml(sellTotal)}</div>
            ${renderSplitBar(sellKachu, sellGst)}
          </div>
          <div class="metric-cell">
            <span class="metric-label">Collected</span>
            <div class="metric-val">${formatINRHtml(sellPaid)}</div>
            <span class="metric-sub">Received amount</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Pending to collect</span>
            <div class="metric-val ${sellPending > 0 ? 'collect-pending' : ''}">${formatINRHtml(sellPending)}</div>
            <span class="metric-sub">${selling.filter((b) => Number(b.pending_amount) > 0).length} pending bills</span>
          </div>
        </div>
      </section>

      <section class="group-card">
        <div class="group-card-head">
          <h2 class="group-card-title">Inventory</h2>
          <span class="group-card-meta">Active workspace summary</span>
        </div>
        <div class="metrics-row cols-4">
          <div class="metric-cell">
            <span class="metric-label">Dealers</span>
            <div class="metric-val">${state.data.dealers.length}</div>
            <span class="metric-sub">Saved suppliers</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Stock items</span>
            <div class="metric-val">${state.data.stock.length}</div>
            <span class="metric-sub">${formatQty(totalUnits)} units total</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Stock value</span>
            <div class="metric-val">${formatINRHtml(stockValue)}</div>
            <span class="metric-sub">At last buy price</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Combined billed</span>
            <div class="metric-val">${formatINRHtml(buyTotal + sellTotal)}</div>
            <span class="metric-sub">Paid ${formatINRHtml(buyPaid + sellPaid)}</span>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Pending bills (${allPending.length})</h3>
            <div style="font-size: 13px; color: var(--text-secondary);">
              Showing ${escapeHtml(formatMonthLabel(state.selectedMonth))} · remains listed until pending balance reaches ₹0
              ${
                earlierPendingCount > 0
                  ? ` · <button type="button" class="btn-text" id="dash-view-all-months" style="border: none; font-size: 13px; font-weight: 600; cursor: pointer; padding: 0;">${earlierPendingCount} pending in other months</button>`
                  : ''
              }
            </div>
          </div>
          <div class="segmented" id="dash-pending-seg">
            <div class="segmented-thumb"></div>
            <button class="segmented-btn ${pendingTab === 'all' ? 'active' : ''}" data-dash-tab="all">
              All (${allPending.length})
            </button>
            <button class="segmented-btn ${pendingTab === 'buying' ? 'active' : ''}" data-dash-tab="buying">
              To pay (${allPending.filter((b) => b.flow_type === 'buying').length})
            </button>
            <button class="segmented-btn ${pendingTab === 'selling' ? 'active' : ''}" data-dash-tab="selling">
              To collect (${allPending.filter((b) => b.flow_type === 'selling').length})
            </button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bill no.</th>
                <th>Flow</th>
                <th>Type</th>
                <th>Date</th>
                <th>Party / Dealer</th>
                <th class="text-right">Bill amount</th>
                <th class="text-right">Paid</th>
                <th class="text-right">Pending</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>${pendingRows}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;

  initSegmentedControls(container);

  document.getElementById('dash-print-summary').addEventListener('click', () => {
    const { html } = buildDashboardReport({ state });
    printReport(html);
  });

  document.getElementById('dash-share-summary').addEventListener('click', () => {
    const { pdfSpec, filename, share } = buildDashboardReport({ state });
    sharePdf({ pdfSpec, filename, ...share });
  });

  const viewAllMonthsBtn = document.getElementById('dash-view-all-months');
  if (viewAllMonthsBtn) {
    viewAllMonthsBtn.addEventListener('click', () => {
      state.selectedMonth = 'all';
      const sel = document.getElementById('topbar-month-select');
      if (sel) sel.value = 'all';
      renderDashboardView({ state, reloadData });
    });
  }

  document.getElementById('dash-new-buying').addEventListener('click', () => {
    openCreateBillModal({ state, flowType: 'buying', reloadData });
  });

  document.getElementById('dash-new-selling').addEventListener('click', () => {
    openCreateBillModal({ state, flowType: 'selling', reloadData });
  });

  const emptySellBtn = document.getElementById('empty-new-selling');
  if (emptySellBtn) {
    emptySellBtn.addEventListener('click', () => {
      openCreateBillModal({ state, flowType: 'selling', reloadData });
    });
  }

  const segEl = document.getElementById('dash-pending-seg');
  container.querySelectorAll('[data-dash-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.dashboardPendingTab = btn.dataset.dashTab;
      animateSegmentedControl(segEl, btn);
      setTimeout(() => renderDashboardView({ state, reloadData }), 180);
    });
  });

  container.querySelectorAll('[data-dash-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.dashView);
      if (bill) openViewBillModal({ state, bill, reloadData });
    });
  });

  container.querySelectorAll('[data-dash-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.dashPay);
      if (bill) openPaymentModal({ state, bill, reloadData });
    });
  });

  container.querySelectorAll('[data-dash-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.dashDel);
      if (bill) confirmAndDeleteBill({ state, bill, reloadData });
    });
  });
}
