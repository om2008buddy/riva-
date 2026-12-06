import { icons } from '../icons.js';
import {
  openCreateBillModal,
  openPaymentModal,
  openViewBillModal,
} from '../components/billModal.js';
import {
  animateSegmentedControl,
  escapeHtml,
  formatDate,
  formatINR,
  initSegmentedControls,
} from '../utils.js';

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
              ? '<span class="badge badge-paid"><span class="badge-dot"></span>Paid</span>'
              : b.status === 'partial'
              ? '<span class="badge badge-partial"><span class="badge-dot"></span>Partial</span>'
              : '<span class="badge badge-pending"><span class="badge-dot"></span>Pending</span>';

          return `
            <tr>
              <td style="font-weight: 600;">${escapeHtml(b.bill_no)}</td>
              <td>
                <span class="badge ${isGst ? 'badge-gst' : 'badge-kachu'}">
                  <span class="badge-dot"></span>
                  ${isGst ? 'GST' : 'Kachu'}
                </span>
              </td>
              <td style="color: var(--text-secondary);">${formatDate(b.bill_date)}</td>
              <td>
                <div style="font-weight: 500;">${escapeHtml(b.party_name)}</div>
                <div style="font-size: 12px; color: var(--text-secondary);">
                  ${escapeHtml([b.party_firm, b.party_gst || b.party_phone].filter(Boolean).join(' • '))}
                </div>
              </td>
              <td class="text-right num" style="font-weight: 600;">${formatINR(b.amount)}</td>
              <td class="text-right num" style="color: var(--emerald); font-weight: 500;">${formatINR(b.paid_amount)}</td>
              <td class="text-right num" style="color: ${pending > 0 ? 'var(--terracotta)' : 'var(--text-secondary)'}; font-weight: 600;">
                ${formatINR(pending)}
              </td>
              <td>${statusBadge}</td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-view-bill="${b.id}">
                    ${icons.eye(14)}
                    <span>View</span>
                  </button>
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
            <div class="empty-state-icon">${isBuying ? icons.shoppingBag(22) : icons.fileText(22)}</div>
            <p>Create your first ${isBuying ? 'buying' : 'selling'} bill and split it between Kachu and GST.</p>
            <button class="btn btn-accent btn-sm" id="empty-create-bill">${icons.plus(15)}<span>Create ${isBuying ? 'Buying' : 'Selling'} Bill</span></button>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total ${isBuying ? 'Buying' : 'Selling'}</div>
        <div class="kpi-value num">${formatINR(sumAll)}</div>
        <div class="kpi-sub">
          <span>Kachu: ${formatINR(sumKachu)}</span>
          <span>GST: ${formatINR(sumGst)}</span>
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${isBuying ? 'Total Paid' : 'Total Collected'}</div>
        <div class="kpi-value emerald num">${formatINR(sumPaid)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${isBuying ? 'Pending to Pay' : 'Pending to Collect'}</div>
        <div class="kpi-value crimson num">${formatINR(sumPending)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Bills</div>
        <div class="kpi-value num">${allFlowBills.length}</div>
        <div class="kpi-sub">
          <span>Kachu: ${allFlowBills.filter((b) => b.bill_type === 'kachu').length}</span>
          <span>GST: ${allFlowBills.filter((b) => b.bill_type === 'gst').length}</span>
        </div>
      </div>
    </div>

    <div class="toolbar">
      <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; max-width: 100%;">
        <div class="segmented" id="billing-seg" role="tablist">
          <div class="segmented-thumb"></div>
          <button class="segmented-btn ${activeTypeFilter === 'all' ? 'active' : ''}" data-bill-tab="all">
            All (${allFlowBills.length})
          </button>
          <button class="segmented-btn ${activeTypeFilter === 'kachu' ? 'active' : ''}" data-bill-tab="kachu">
            Kachu (${allFlowBills.filter((b) => b.bill_type === 'kachu').length})
          </button>
          <button class="segmented-btn ${activeTypeFilter === 'gst' ? 'active' : ''}" data-bill-tab="gst">
            GST (${allFlowBills.filter((b) => b.bill_type === 'gst').length})
          </button>
        </div>
        <div class="search-wrap">
          ${icons.search(16)}
          <input
            type="search"
            class="input"
            id="bill-search-input"
            placeholder="Search bill no, dealer, firm..."
            value="${escapeHtml(state[searchKey] || '')}"
          />
        </div>
      </div>

      <button class="btn btn-accent" id="btn-create-bill">
        ${icons.plus(16)}
        <span>Create ${isBuying ? 'Buying' : 'Selling'} Bill</span>
      </button>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">
          ${isBuying ? 'Buying Bills' : 'Selling Bills'} (${filteredBills.length})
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
              <th class="text-right">Individual Amount</th>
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

  initSegmentedControls(container);

  const segEl = document.getElementById('billing-seg');
  container.querySelectorAll('[data-bill-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state[filterKey] = btn.dataset.billTab;
      animateSegmentedControl(segEl, btn);
      setTimeout(() => renderBillingView({ state, flowType, reloadData }), 180);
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

  const openNew = () => openCreateBillModal({ state, flowType, reloadData });
  document.getElementById('btn-create-bill').addEventListener('click', openNew);
  const emptyBtn = document.getElementById('empty-create-bill');
  if (emptyBtn) emptyBtn.addEventListener('click', openNew);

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
