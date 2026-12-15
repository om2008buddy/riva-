import { icons } from '../icons.js';
import { deleteBillPayment } from '../supabase.js';
import {
  confirmAndDeleteBill,
  openCreateBillModal,
  openPaymentModal,
  openViewBillModal,
} from '../components/billModal.js';
import { buildBillInvoiceHtml, buildBillSharePayload, buildBillingReport } from '../reportTemplates.js';
import {
  animateSegmentedControl,
  closeModal,
  escapeHtml,
  formatDate,
  formatINR,
  formatINRHtml,
  formatMonthLabel,
  initSegmentedControls,
  matchesMonth,
  openConfirmSheet,
  printReport,
  sharePdf,
  showToast,
} from '../utils.js';

export function renderBillingView({ state, flowType, reloadData }) {
  const isBuying = flowType === 'buying';
  const filterKey = isBuying ? 'buyingFilter' : 'sellingFilter';
  const searchKey = isBuying ? 'buyingSearch' : 'sellingSearch';
  const activeTypeFilter = state[filterKey] || 'all';
  const searchQuery = (state[searchKey] || '').trim().toLowerCase();

  const modesByBill = {};
  const paymentsByBill = {};
  for (const p of state.data.payments || []) {
    if (!modesByBill[p.bill_id]) modesByBill[p.bill_id] = [];
    if (!paymentsByBill[p.bill_id]) paymentsByBill[p.bill_id] = [];
    paymentsByBill[p.bill_id].push(p);
    if (p.payment_mode && !modesByBill[p.bill_id].includes(p.payment_mode)) {
      modesByBill[p.bill_id].push(p.payment_mode);
    }
  }

  const allFlowBills = state.data.bills.filter(
    (b) => b.flow_type === flowType && matchesMonth(b.bill_date, state.selectedMonth)
  );
  const filteredBills = allFlowBills.filter((b) => {
    if (activeTypeFilter !== 'all' && b.bill_type !== activeTypeFilter) return false;
    if (!searchQuery) return true;
    const modesText = (modesByBill[b.id] || []).join(' ');
    return [b.bill_no, b.party_name, b.party_firm, b.party_gst, b.party_phone, modesText]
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
              <td class="text-right num" style="font-weight: 500;">${formatINRHtml(b.amount)}</td>
              <td class="text-right num">
                <div style="color: var(--text-secondary);">${formatINRHtml(b.paid_amount)}</div>
                ${
                  (modesByBill[b.id] || []).length
                    ? `<div style="font-size: 11px; color: var(--text-tertiary);">${escapeHtml(modesByBill[b.id].join(', '))}</div>`
                    : ''
                }
              </td>
              <td class="text-right num" style="color: ${pending > 0 ? (isBuying ? 'var(--pending-pay)' : 'var(--pending-collect)') : 'var(--text-secondary)'}; font-weight: 600;">
                ${formatINRHtml(pending)}
              </td>
              <td>${statusBadge}</td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-view-bill="${b.id}">
                    ${icons.eye(14)}
                    <span>View</span>
                  </button>
                  <button class="btn btn-soft btn-sm" data-print-bill="${b.id}" title="Print ${isGst ? 'GST' : 'Kachu'} bill" aria-label="Print bill">${icons.printer(14)}</button>
                  <button class="btn btn-soft btn-sm" data-share-bill="${b.id}" title="Share ${isGst ? 'GST' : 'Kachu'} PDF" aria-label="Share bill PDF">${icons.share(14)}</button>
                  ${
                    pending > 0
                      ? `<button class="btn btn-emerald btn-sm" data-pay-bill="${b.id}">${
                          isBuying ? 'Pay' : 'Receive'
                        }</button>`
                      : (paymentsByBill[b.id] || []).length > 0
                      ? `<button class="btn btn-soft btn-sm" data-pay-bill="${b.id}">Entries (${paymentsByBill[b.id].length})</button>`
                      : ''
                  }
                  <button class="btn btn-danger-text btn-sm" data-del-bill="${b.id}" aria-label="Delete bill">${icons.trash(14)}</button>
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
    <section class="group-card" style="margin-bottom: 24px;">
      <div class="group-card-head">
        <h2 class="group-card-title">${isBuying ? 'Buying summary' : 'Selling summary'}</h2>
        <span class="group-card-meta">${allFlowBills.length} bill${allFlowBills.length === 1 ? '' : 's'} (Kachu ${allFlowBills.filter((b) => b.bill_type === 'kachu').length} · GST ${allFlowBills.filter((b) => b.bill_type === 'gst').length})</span>
      </div>
      <div class="metrics-row">
        <div class="metric-cell">
          <span class="metric-label">Billed</span>
          <div class="metric-val">${formatINRHtml(sumAll)}</div>
          <span class="metric-sub">Kachu ${formatINRHtml(sumKachu)} · GST ${formatINRHtml(sumGst)}</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">${isBuying ? 'Paid' : 'Collected'}</span>
          <div class="metric-val">${formatINRHtml(sumPaid)}</div>
        </div>
        <div class="metric-cell">
          <span class="metric-label">${isBuying ? 'Pending to pay' : 'Pending to collect'}</span>
          <div class="metric-val ${sumPending > 0 ? (isBuying ? 'pay-pending' : 'collect-pending') : ''}">${formatINRHtml(sumPending)}</div>
        </div>
      </div>
    </section>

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
        <span>Create ${isBuying ? 'buying' : 'selling'} bill</span>
      </button>
    </div>

    <div class="card" style="margin-bottom: 24px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">
            ${isBuying ? 'Buying bills' : 'Selling bills'} (${filteredBills.length})
          </h3>
          <div style="font-size: 13px; color: var(--text-secondary);">
            ${escapeHtml(formatMonthLabel(state.selectedMonth))}
          </div>
        </div>
        <div style="display: inline-flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-soft btn-sm" id="billing-print-kachu">${icons.printer(14)}<span>Print Kachu</span></button>
          <button class="btn btn-soft btn-sm" id="billing-share-kachu">${icons.share(14)}<span>Share Kachu</span></button>
          <button class="btn btn-soft btn-sm" id="billing-print-gst">${icons.printer(14)}<span>Print GST</span></button>
          <button class="btn btn-soft btn-sm" id="billing-share-gst">${icons.share(14)}<span>Share GST</span></button>
          <button class="btn btn-soft btn-sm" id="billing-print">${icons.printer(14)}<span>Print All</span></button>
          <button class="btn btn-soft btn-sm" id="billing-share">${icons.share(14)}<span>Share All</span></button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Bill no.</th>
              <th>Type</th>
              <th>Date</th>
              <th>${isBuying ? 'Dealer &amp; firm' : 'Customer / dealer'}</th>
              <th class="text-right">Individual amount</th>
              <th class="text-right">${isBuying ? 'Paid' : 'Received'}</th>
              <th class="text-right">Left</th>
              <th>Status</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>

    ${(() => {
      const billMap = new Map(filteredBills.map((b) => [b.id, b]));
      const entries = (state.data.payments || []).filter((p) => billMap.has(p.bill_id));
      const entryRows = entries.length
        ? entries
            .map((p) => {
              const b = billMap.get(p.bill_id);
              const isGst = b.bill_type === 'gst';
              const billLeft = Number(b.pending_amount || 0);
              return `
                <tr>
                  <td style="color: var(--text-secondary);">${formatDate(p.payment_date)}</td>
                  <td style="font-weight: 600;">${escapeHtml(b.bill_no)}</td>
                  <td>
                    <span class="badge ${isGst ? 'badge-gst' : 'badge-kachu'}">
                      <span class="badge-dot"></span>
                      ${isGst ? 'GST' : 'Kachu'}
                    </span>
                  </td>
                  <td>${escapeHtml(b.party_name)}</td>
                  <td>${escapeHtml(p.payment_mode)}</td>
                  <td class="text-right num" style="color: var(--success); font-weight: 600;">${formatINRHtml(p.amount)}</td>
                  <td class="text-right num" style="color: ${billLeft > 0 ? 'var(--pending-pay)' : 'var(--text-secondary)'}; font-weight: 600;">${formatINRHtml(billLeft)}</td>
                  <td style="color: var(--text-secondary);">${escapeHtml(p.note || '—')}</td>
                  <td class="text-right">
                    <button class="btn btn-danger-text btn-sm" data-del-entry="${p.id}" aria-label="Delete entry">${icons.trash(14)}</button>
                  </td>
                </tr>
              `;
            })
            .join('')
        : `
          <tr>
            <td colspan="9">
              <div class="empty-state" style="padding: 28px 16px;">
                <p>No ${isBuying ? 'payment' : 'receipt'} entries recorded yet for these bills. Click ${isBuying ? 'Pay' : 'Receive'} on any bill above to add an entry.</p>
              </div>
            </td>
          </tr>
        `;
      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${isBuying ? 'Separate Payment Entries (Given)' : 'Separate Receipt Entries (Received)'} (${entries.length})</h3>
              <div style="font-size: 13px; color: var(--text-secondary);">
                Every payment or receipt added from a bill creates a separate dated entry here with remaining balance
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Bill no.</th>
                  <th>Type</th>
                  <th>${isBuying ? 'Dealer' : 'Customer / dealer'}</th>
                  <th>Method</th>
                  <th class="text-right">${isBuying ? 'Paid' : 'Received'}</th>
                  <th class="text-right">Bill left</th>
                  <th>Note</th>
                  <th class="text-right">Action</th>
                </tr>
              </thead>
              <tbody>${entryRows}</tbody>
            </table>
          </div>
        </div>
      `;
    })()}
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

  const getByType = (t) =>
    allFlowBills.filter((b) => {
      if (t !== 'all' && b.bill_type !== t) return false;
      if (!searchQuery) return true;
      const modesText = (modesByBill[b.id] || []).join(' ');
      return [b.bill_no, b.party_name, b.party_firm, b.party_gst, b.party_phone, modesText]
        .join(' ')
        .toLowerCase()
        .includes(searchQuery);
    });

  document.getElementById('billing-print-kachu').addEventListener('click', () => {
    const { html } = buildBillingReport({
      state,
      flowType,
      filteredBills: getByType('kachu'),
      activeTypeFilter: 'kachu',
    });
    printReport(html);
  });

  document.getElementById('billing-share-kachu').addEventListener('click', () => {
    const { pdfSpec, filename, share } = buildBillingReport({
      state,
      flowType,
      filteredBills: getByType('kachu'),
      activeTypeFilter: 'kachu',
    });
    sharePdf({ pdfSpec, filename, ...share });
  });

  document.getElementById('billing-print-gst').addEventListener('click', () => {
    const { html } = buildBillingReport({
      state,
      flowType,
      filteredBills: getByType('gst'),
      activeTypeFilter: 'gst',
    });
    printReport(html);
  });

  document.getElementById('billing-share-gst').addEventListener('click', () => {
    const { pdfSpec, filename, share } = buildBillingReport({
      state,
      flowType,
      filteredBills: getByType('gst'),
      activeTypeFilter: 'gst',
    });
    sharePdf({ pdfSpec, filename, ...share });
  });

  document.getElementById('billing-print').addEventListener('click', () => {
    const { html } = buildBillingReport({ state, flowType, filteredBills, activeTypeFilter });
    printReport(html);
  });

  document.getElementById('billing-share').addEventListener('click', () => {
    const { pdfSpec, filename, share } = buildBillingReport({
      state,
      flowType,
      filteredBills,
      activeTypeFilter,
    });
    sharePdf({ pdfSpec, filename, ...share });
  });

  container.querySelectorAll('[data-view-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.viewBill);
      if (bill) openViewBillModal({ state, bill, reloadData });
    });
  });

  container.querySelectorAll('[data-print-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.printBill);
      if (bill) printReport(buildBillInvoiceHtml({ state, bill }));
    });
  });

  container.querySelectorAll('[data-share-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.shareBill);
      if (bill) {
        const payload = buildBillSharePayload({ state, bill });
        sharePdf({
          filename: `${bill.bill_no}.pdf`,
          ...payload,
        });
      }
    });
  });

  container.querySelectorAll('[data-pay-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.payBill);
      if (bill) openPaymentModal({ state, bill, reloadData });
    });
  });

  container.querySelectorAll('[data-del-entry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = (state.data.payments || []).find((p) => p.id === btn.dataset.delEntry);
      if (!entry) return;
      const bill = state.data.bills.find((b) => b.id === entry.bill_id);
      if (!bill) return;
      openConfirmSheet({
        title: `Delete ${isBuying ? 'Payment' : 'Receipt'} Entry`,
        message: `Remove ${formatINR(entry.amount)} (${entry.payment_mode} on ${formatDate(entry.payment_date)}) from ${bill.bill_no}?`,
        confirmLabel: 'Delete entry',
        onConfirm: async () => {
          try {
            await deleteBillPayment(state.businessId, entry, bill);
            closeModal();
            showToast('Entry deleted & bill balance updated', 'success');
            await reloadData();
          } catch (err) {
            closeModal();
            showToast(err.message || 'Failed to delete entry.', 'error');
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-del-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.delBill);
      if (bill) confirmAndDeleteBill({ state, bill, reloadData });
    });
  });
}
