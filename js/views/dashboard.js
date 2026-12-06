import { icons } from '../icons.js';
import { openPaymentModal, openViewBillModal, openCreateBillModal } from '../components/billModal.js';
import {
  animateSegmentedControl,
  escapeHtml,
  formatDate,
  formatINR,
  formatQty,
  initSegmentedControls,
} from '../utils.js';

export function renderDashboardView({ state, reloadData }) {
  const bills = state.data.bills;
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
              <td style="font-weight: 600;">${escapeHtml(b.bill_no)}</td>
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
                <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(b.party_firm || b.party_phone || '')}</div>
              </td>
              <td class="text-right num" style="font-weight: 600;">${formatINR(b.amount)}</td>
              <td class="text-right num" style="color: var(--emerald);">${formatINR(b.paid_amount)}</td>
              <td class="text-right num" style="color: var(--terracotta); font-weight: 600;">${formatINR(b.pending_amount)}</td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-dash-view="${b.id}">
                    ${icons.eye(14)}
                    <span>View</span>
                  </button>
                  <button class="btn btn-emerald btn-sm" data-dash-pay="${b.id}">
                    ${isBuying ? 'Pay' : 'Collect'}
                  </button>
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
            <div class="empty-state-icon">${icons.check(22)}</div>
            <p>All bills are settled with zero pending balance.</p>
            <button class="btn btn-accent btn-sm" id="empty-new-selling">${icons.plus(15)}<span>Create Selling Bill</span></button>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="kpi-section-header">
      <div class="kpi-section-title" style="margin: 0;">Buying Totals</div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="btn btn-soft btn-sm" id="dash-new-buying">${icons.plus(15)}<span>Buying Bill</span></button>
        <button class="btn btn-accent btn-sm" id="dash-new-selling">${icons.plus(15)}<span>Selling Bill</span></button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Buying Billed</div>
        <div class="kpi-value num">${formatINR(buyTotal)}</div>
        <div class="kpi-sub">
          <span>Kachu: ${formatINR(buyKachu)}</span>
          <span>GST: ${formatINR(buyGst)}</span>
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Buying Paid</div>
        <div class="kpi-value emerald num">${formatINR(buyPaid)}</div>
        <div class="kpi-sub"><span>${buying.length} buying bills</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pending to Pay</div>
        <div class="kpi-value crimson num">${formatINR(buyPending)}</div>
        <div class="kpi-sub"><span>${buying.filter((b) => Number(b.pending_amount) > 0).length} pending bills</span></div>
      </div>
    </div>

    <div class="kpi-section-title">Selling Totals</div>
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Selling Billed</div>
        <div class="kpi-value num">${formatINR(sellTotal)}</div>
        <div class="kpi-sub">
          <span>Kachu: ${formatINR(sellKachu)}</span>
          <span>GST: ${formatINR(sellGst)}</span>
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Collected</div>
        <div class="kpi-value emerald num">${formatINR(sellPaid)}</div>
        <div class="kpi-sub"><span>${selling.length} selling bills</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pending to Collect</div>
        <div class="kpi-value crimson num">${formatINR(sellPending)}</div>
        <div class="kpi-sub"><span>${selling.filter((b) => Number(b.pending_amount) > 0).length} pending bills</span></div>
      </div>
    </div>

    <div class="kpi-section-title">Inventory &amp; Overall</div>
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Dealers</div>
        <div class="kpi-value num">${state.data.dealers.length}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stock Items</div>
        <div class="kpi-value num">${state.data.stock.length}</div>
        <div class="kpi-sub"><span>${formatQty(totalUnits)} units total</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stock Valuation</div>
        <div class="kpi-value emerald num">${formatINR(stockValue)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Combined Billed</div>
        <div class="kpi-value num">${formatINR(buyTotal + sellTotal)}</div>
        <div class="kpi-sub">
          <span>Paid: ${formatINR(buyPaid + sellPaid)}</span>
          <span>Due: ${formatINR(buyPending + sellPending)}</span>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Pending Bills (${allPending.length})</h3>
          <div style="font-size: 13px; color: var(--text-secondary);">
            Remains listed until pending amount reaches ₹0
          </div>
        </div>
        <div class="segmented" id="dash-pending-seg">
          <div class="segmented-thumb"></div>
          <button class="segmented-btn ${pendingTab === 'all' ? 'active' : ''}" data-dash-tab="all">
            All (${allPending.length})
          </button>
          <button class="segmented-btn ${pendingTab === 'buying' ? 'active' : ''}" data-dash-tab="buying">
            To Pay (${allPending.filter((b) => b.flow_type === 'buying').length})
          </button>
          <button class="segmented-btn ${pendingTab === 'selling' ? 'active' : ''}" data-dash-tab="selling">
            To Collect (${allPending.filter((b) => b.flow_type === 'selling').length})
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Bill No.</th>
              <th>Flow</th>
              <th>Type</th>
              <th>Date</th>
              <th>Party / Dealer</th>
              <th class="text-right">Bill Amount</th>
              <th class="text-right">Paid</th>
              <th class="text-right">Pending</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>${pendingRows}</tbody>
        </table>
      </div>
    </div>
  `;

  initSegmentedControls(container);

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
      if (bill) openViewBillModal({ state, bill });
    });
  });

  container.querySelectorAll('[data-dash-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.dashPay);
      if (bill) openPaymentModal({ bill, reloadData });
    });
  });
}
