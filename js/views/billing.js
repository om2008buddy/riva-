import {
  openCreateBillModal,
  openPaymentModal,
  openViewBillModal,
} from '../components/billModal.js';
import { escapeHtml, formatDate, formatINR } from '../utils.js';

export function renderBillingView({ state, flowType, reloadData }) {
  const isBuying = flowType === 'buying';
  const filterKey = isBuying ? 'buyingFilter' : 'sellingFilter';
  const searchKey = isBuying ? 'buyingSearch' : 'sellingSearch';
  const activeTypeFilter = state[filterKey] || 'all';
  const searchQuery = (state[searchKey] || '').trim().toLowerCase();

  const allFlowBills = state.data.bills.filter((b) => b.flow_type === flowType);
  const filteredBills = allFlowBills.filter((b) => {
    if (activeTypeFilter !== 'all' && b.bill_type !== activeTypeFilter) return false;
    if (!searchQuery) return true;
    return [b.bill_no, b.party_name, b.party_firm, b.party_gst, b.party_phone]
      .join(' ')
      .toLowerCase()
      .includes(searchQuery);
  });

  const sumAll = allFlowBills.reduce((a, b) => a + Number(b.amount || 0), 0);
  const sumKachu = allFlowBills
    .filter((b) => b.bill_type === 'kachu')
    .reduce((a, b) => a + Number(b.amount || 0), 0);
  const sumGst = allFlowBills
    .filter((b) => b.bill_type === 'gst')
    .reduce((a, b) => a + Number(b.amount || 0), 0);
  const sumPaid = allFlowBills.reduce((a, b) => a + Number(b.paid_amount || 0), 0);
  const sumPending = allFlowBills.reduce((a, b) => a + Number(b.pending_amount || 0), 0);

  const rowsHtml = filteredBills.length
    ? filteredBills
        .map((b) => {
          const isGst = b.bill_type === 'gst';
          const pending = Number(b.pending_amount || 0);
          const statusBadge =
            b.status === 'paid'
              ? '<span class="badge badge-paid">Paid</span>'
              : b.status === 'partial'
              ? '<span class="badge badge-partial">Partial</span>'
              : '<span class="badge badge-pending">Pending</span>';

          return `
            <tr>
              <td style="font-weight: 700; color: var(--bg-sidebar);">${escapeHtml(b.bill_no)}</td>
              <td>
                <span class="badge ${isGst ? 'badge-gst' : 'badge-kachu'}">
                  ${isGst ? 'GST Bill' : 'Paka / Kachu'}
                </span>
              </td>
              <td>${formatDate(b.bill_date)}</td>
              <td>
                <div style="font-weight: 600;">${escapeHtml(b.party_name)}</div>
                <div style="font-size: 12px; color: var(--text-muted);">
                  ${escapeHtml([b.party_firm, b.party_gst || b.party_phone].filter(Boolean).join(' • '))}
                </div>
              </td>
              <td class="text-right num" style="font-weight: 700;">${formatINR(b.amount)}</td>
              <td class="text-right num" style="color: var(--emerald); font-weight: 600;">${formatINR(b.paid_amount)}</td>
              <td class="text-right num" style="color: ${pending > 0 ? 'var(--crimson)' : 'var(--text-muted)'}; font-weight: 700;">
                ${formatINR(pending)}
              </td>
              <td>${statusBadge}</td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-outline btn-sm" data-view-bill="${b.id}">View</button>
                  ${
                    pending > 0
                      ? `<button class="btn btn-emerald btn-sm" data-pay-bill="${b.id}">${
                          isBuying ? 'Pay' : 'Collect'
                        }</button>`
                      : ''
                  }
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
            <h4>No ${isBuying ? 'buying' : 'selling'} bills in this view</h4>
            <p>Click "+ Create ${isBuying ? 'Buying' : 'Selling'} Bill" to add a bill and split it between Kachu &amp; GST.</p>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card highlight-dark">
        <div class="kpi-label">Total ${isBuying ? 'Buying' : 'Selling'} Amount</div>
        <div class="kpi-value num">${formatINR(sumAll)}</div>
        <div class="kpi-sub">
          <span>Kachu: ${formatINR(sumKachu)}</span>
          <span>GST: ${formatINR(sumGst)}</span>
        </div>
      </div>
      <div class="kpi-card highlight-emerald">
        <div class="kpi-label">${isBuying ? 'Total Paid' : 'Total Collected'}</div>
        <div class="kpi-value emerald num">${formatINR(sumPaid)}</div>
      </div>
      <div class="kpi-card highlight-crimson">
        <div class="kpi-label">${isBuying ? 'Pending to Pay' : 'Pending to Collect'}</div>
        <div class="kpi-value crimson num">${formatINR(sumPending)}</div>
      </div>
      <div class="kpi-card highlight-gold">
        <div class="kpi-label">Bill Count</div>
        <div class="kpi-value num">${allFlowBills.length}</div>
        <div class="kpi-sub">
          <span>Kachu: ${allFlowBills.filter((b) => b.bill_type === 'kachu').length}</span>
          <span>GST: ${allFlowBills.filter((b) => b.bill_type === 'gst').length}</span>
        </div>
      </div>
    </div>

    <div class="toolbar">
      <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
        <div class="tabs" role="tablist">
          <button class="tab-btn ${activeTypeFilter === 'all' ? 'active' : ''}" data-bill-tab="all">
            All Bills (${allFlowBills.length})
          </button>
          <button class="tab-btn ${activeTypeFilter === 'kachu' ? 'active' : ''}" data-bill-tab="kachu">
            Paka / Kachu Bills (${allFlowBills.filter((b) => b.bill_type === 'kachu').length})
          </button>
          <button class="tab-btn ${activeTypeFilter === 'gst' ? 'active' : ''}" data-bill-tab="gst">
            GST Bills (${allFlowBills.filter((b) => b.bill_type === 'gst').length})
          </button>
        </div>
        <input
          type="search"
          class="input search-box"
          id="bill-search-input"
          placeholder="Search bill no, dealer, firm..."
          value="${escapeHtml(state[searchKey] || '')}"
        />
      </div>

      <button class="btn btn-accent" id="btn-create-bill">
        + Create ${isBuying ? 'Buying' : 'Selling'} Bill
      </button>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">
          ${isBuying ? 'Buying Bills Ledger' : 'Selling Bills Ledger'} (${filteredBills.length})
        </h3>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Bill No.</th>
              <th>Type</th>
              <th>Date</th>
              <th>${isBuying ? 'Dealer &amp; Firm' : 'Customer / Dealer'}</th>
              <th class="text-right">Individual Bill Total</th>
              <th class="text-right">${isBuying ? 'Paid' : 'Collected'}</th>
              <th class="text-right">Pending</th>
              <th>Status</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-bill-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state[filterKey] = btn.dataset.billTab;
      renderBillingView({ state, flowType, reloadData });
    });
  });

  document.getElementById('bill-search-input').addEventListener('input', (e) => {
    state[searchKey] = e.target.value;
    renderBillingView({ state, flowType, reloadData });
    const el = document.getElementById('bill-search-input');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  document.getElementById('btn-create-bill').addEventListener('click', () => {
    openCreateBillModal({ state, flowType, reloadData });
  });

  container.querySelectorAll('[data-view-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.viewBill);
      if (bill) openViewBillModal({ state, bill });
    });
  });

  container.querySelectorAll('[data-pay-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.payBill);
      if (bill) openPaymentModal({ bill, reloadData });
    });
  });
}
