import { icons } from '../icons.js';
import {
  confirmAndDeleteBill,
  openPaymentModal,
  openVepariSettlementModal,
  openViewBillModal,
} from '../components/billModal.js';
import { buildBillInvoiceHtml, buildBillSharePayload, buildVepariReport } from '../reportTemplates.js';
import {
  animateSegmentedControl,
  escapeHtml,
  formatDate,
  formatINRHtml,
  initSegmentedControls,
  printReport,
  round2,
  sharePdf,
} from '../utils.js';

export function buildVepariList(state) {
  const map = new Map();

  for (const d of state.data.dealers || []) {
    const key = `dealer:${d.id}`;
    map.set(key, {
      key,
      dealerId: d.id,
      name: d.dealer_name,
      firm: d.firm_name || '',
      gst: d.gst_number || '',
      phone: d.phone || '',
      address: d.address || '',
      bills: [],
      buyTotal: 0,
      buyPaid: 0,
      buyPending: 0,
      buyKachu: 0,
      buyGst: 0,
      sellTotal: 0,
      sellCollected: 0,
      sellPending: 0,
      sellKachu: 0,
      sellGst: 0,
    });
  }

  for (const b of state.data.bills || []) {
    const key = b.dealer_id
      ? `dealer:${b.dealer_id}`
      : `party:${String(b.party_name || 'Walk-in Customer').trim().toLowerCase()}`;

    if (!map.has(key)) {
      map.set(key, {
        key,
        dealerId: b.dealer_id || null,
        name: b.party_name || 'Walk-in Customer',
        firm: b.party_firm || '',
        gst: b.party_gst || '',
        phone: b.party_phone || '',
        address: b.party_address || '',
        bills: [],
        buyTotal: 0,
        buyPaid: 0,
        buyPending: 0,
        buyKachu: 0,
        buyGst: 0,
        sellTotal: 0,
        sellCollected: 0,
        sellPending: 0,
        sellKachu: 0,
        sellGst: 0,
      });
    }

    const v = map.get(key);
    v.bills.push(b);
    const amt = Number(b.amount || 0);
    const paid = Number(b.paid_amount || 0);
    const pend = Number(b.pending_amount || 0);

    if (b.flow_type === 'buying') {
      v.buyTotal = round2(v.buyTotal + amt);
      v.buyPaid = round2(v.buyPaid + paid);
      v.buyPending = round2(v.buyPending + pend);
      if (b.bill_type === 'kachu') v.buyKachu = round2(v.buyKachu + amt);
      else v.buyGst = round2(v.buyGst + amt);
    } else {
      v.sellTotal = round2(v.sellTotal + amt);
      v.sellCollected = round2(v.sellCollected + paid);
      v.sellPending = round2(v.sellPending + pend);
      if (b.bill_type === 'kachu') v.sellKachu = round2(v.sellKachu + amt);
      else v.sellGst = round2(v.sellGst + amt);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const aPend = a.sellPending + a.buyPending;
    const bPend = b.sellPending + b.buyPending;
    if (bPend !== aPend) return bPend - aPend;
    return a.name.localeCompare(b.name);
  });
}

export function renderVepariView({ state, reloadData }) {
  const allVeparis = buildVepariList(state);
  const query = (state.vepariSearch || '').trim().toLowerCase();
  const filteredVeparis = allVeparis.filter((v) => {
    if (!query) return true;
    return [v.name, v.firm, v.gst, v.phone, v.address].join(' ').toLowerCase().includes(query);
  });

  const selected = state.selectedVepariKey
    ? allVeparis.find((v) => v.key === state.selectedVepariKey) || null
    : null;

  if (selected) {
    renderVepariDetail({ state, vepari: selected, reloadData });
    return;
  }

  const totalToTake = allVeparis.reduce((a, v) => a + v.sellPending, 0);
  const totalToGive = allVeparis.reduce((a, v) => a + v.buyPending, 0);

  const rowsHtml = filteredVeparis.length
    ? filteredVeparis
        .map((v) => {
          const net = round2(v.sellPending - v.buyPending);
          const netHtml =
            net > 0
              ? `<span style="color: var(--pending-collect); font-weight: 600;">Take ${formatINRHtml(net)}</span>`
              : net < 0
              ? `<span style="color: var(--pending-pay); font-weight: 600;">Give ${formatINRHtml(Math.abs(net))}</span>`
              : `<span style="color: var(--success); font-weight: 500;">Settled</span>`;

          return `
            <tr data-open-vepari="${escapeHtml(v.key)}" style="cursor: pointer;">
              <td>
                <div style="font-weight: 600;">${escapeHtml(v.name)}</div>
                <div style="font-size: 12px; color: var(--text-secondary);">
                  ${escapeHtml([v.firm, v.phone].filter(Boolean).join(' · ') || `${v.bills.length} bills`)}
                </div>
              </td>
              <td class="text-right num">
                <div style="color: ${v.sellPending > 0 ? 'var(--pending-collect)' : 'var(--text-secondary)'}; font-weight: 600;">
                  ${formatINRHtml(v.sellPending)}
                </div>
                <div style="font-size: 11px; color: var(--text-tertiary);">Sold ${formatINRHtml(v.sellTotal)}</div>
              </td>
              <td class="text-right num">
                <div style="color: ${v.buyPending > 0 ? 'var(--pending-pay)' : 'var(--text-secondary)'}; font-weight: 600;">
                  ${formatINRHtml(v.buyPending)}
                </div>
                <div style="font-size: 11px; color: var(--text-tertiary);">Bought ${formatINRHtml(v.buyTotal)}</div>
              </td>
              <td class="text-right num">${netHtml}</td>
              <td class="text-right">
                <button class="btn btn-soft btn-sm" data-open-vepari="${escapeHtml(v.key)}">
                  <span>Open khata</span>
                  ${icons.arrowRight(14)}
                </button>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="5">
          <div class="empty-state">
            <div class="empty-state-icon">${icons.bookOpen(22)}</div>
            <p>No Vepari matches your search. Add a dealer or create a bill to track their khata.</p>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="dashboard-stack">
      <section class="group-card">
        <div class="group-card-head">
          <h2 class="group-card-title">All Veparis summary</h2>
          <span class="group-card-meta">${allVeparis.length} accounts</span>
        </div>
        <div class="metrics-row">
          <div class="metric-cell">
            <span class="metric-label">Total to take (from Veparis)</span>
            <div class="metric-val ${totalToTake > 0 ? 'collect-pending' : ''}">${formatINRHtml(totalToTake)}</div>
            <span class="metric-sub">Pending selling collections</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Total to give (to Veparis)</span>
            <div class="metric-val ${totalToGive > 0 ? 'pay-pending' : ''}">${formatINRHtml(totalToGive)}</div>
            <span class="metric-sub">Pending buying payments</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Net position</span>
            <div class="metric-val ${
              totalToTake - totalToGive > 0
                ? 'collect-pending'
                : totalToTake - totalToGive < 0
                ? 'pay-pending'
                : ''
            }">${formatINRHtml(Math.abs(round2(totalToTake - totalToGive)))}</div>
            <span class="metric-sub">${
              totalToTake > totalToGive
                ? 'Net receivable'
                : totalToGive > totalToTake
                ? 'Net payable'
                : 'Balanced'
            }</span>
          </div>
        </div>
      </section>

      <div class="toolbar">
        <div class="search-wrap" style="width: 360px; max-width: 100%;">
          ${icons.search(16)}
          <input
            type="search"
            class="input"
            id="vepari-search-input"
            placeholder="Search Vepari name, firm, phone, GSTIN..."
            value="${escapeHtml(state.vepariSearch || '')}"
          />
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Select a Vepari (${filteredVeparis.length})</h3>
          <span style="font-size: 13px; color: var(--text-secondary);">Tap any Vepari for full summary, Pay &amp; Receive</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Vepari / firm</th>
                <th class="text-right">To take (Sell)</th>
                <th class="text-right">To give (Buy)</th>
                <th class="text-right">Net balance</th>
                <th class="text-right">Action</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  document.getElementById('vepari-search-input').addEventListener('input', (e) => {
    state.vepariSearch = e.target.value;
    renderVepariView({ state, reloadData });
    const el = document.getElementById('vepari-search-input');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  container.querySelectorAll('[data-open-vepari]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      state.selectedVepariKey = el.dataset.openVepari;
      renderVepariView({ state, reloadData });
    });
  });
}

function renderVepariDetail({ state, vepari, reloadData }) {
  const billTypeFilter = state.vepariTypeFilter || 'all';
  const flowFilter = state.vepariFlowFilter || 'all';

  const bills = vepari.bills.filter((b) => {
    if (billTypeFilter !== 'all' && b.bill_type !== billTypeFilter) return false;
    if (flowFilter !== 'all' && b.flow_type !== flowFilter) return false;
    return true;
  });

  const billMap = new Map(vepari.bills.map((b) => [b.id, b]));
  const payments = (state.data.payments || [])
    .filter((p) => billMap.has(p.bill_id))
    .map((p) => {
      const b = billMap.get(p.bill_id);
      return { ...p, bill_no: b?.bill_no, flow_type: b?.flow_type, bill_type: b?.bill_type };
    });

  const net = round2(vepari.sellPending - vepari.buyPending);

  const billRows = bills.length
    ? bills
        .map((b) => {
          const isBuying = b.flow_type === 'buying';
          const isGst = b.bill_type === 'gst';
          const pending = Number(b.pending_amount || 0);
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
              <td class="text-right num" style="font-weight: 500;">${formatINRHtml(b.amount)}</td>
              <td class="text-right num" style="color: var(--text-secondary);">${formatINRHtml(b.paid_amount)}</td>
              <td class="text-right num" style="color: ${pending > 0 ? (isBuying ? 'var(--pending-pay)' : 'var(--pending-collect)') : 'var(--text-secondary)'}; font-weight: 600;">
                ${formatINRHtml(pending)}
              </td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-vep-view="${b.id}">${icons.eye(14)}<span>View</span></button>
                  <button class="btn btn-soft btn-sm" data-vep-print="${b.id}" title="Print">${icons.printer(14)}</button>
                  <button class="btn btn-soft btn-sm" data-vep-share="${b.id}" title="Share PDF">${icons.share(14)}</button>
                  ${
                    pending > 0
                      ? `<button class="btn btn-emerald btn-sm" data-vep-pay="${b.id}">${isBuying ? 'Pay' : 'Receive'}</button>`
                      : ''
                  }
                  <button class="btn btn-danger-text btn-sm" data-vep-del="${b.id}" aria-label="Delete">${icons.trash(14)}</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="8">
          <div class="empty-state" style="padding: 32px 16px;">
            <p>No bills match this filter for ${escapeHtml(vepari.name)}.</p>
          </div>
        </td>
      </tr>
    `;

  const payRows = payments.length
    ? payments
        .slice(0, 25)
        .map((p) => {
          const isBuying = p.flow_type === 'buying';
          return `
            <tr>
              <td style="color: var(--text-secondary);">${formatDate(p.payment_date)}</td>
              <td style="font-weight: 500;">${escapeHtml(p.bill_no || '—')}</td>
              <td>
                <span class="badge ${isBuying ? 'badge-buying' : 'badge-selling'}">
                  <span class="badge-dot"></span>
                  ${isBuying ? 'Paid (Given)' : 'Received (Taken)'}
                </span>
              </td>
              <td>${escapeHtml(p.payment_mode)}</td>
              <td style="color: var(--text-secondary);">${escapeHtml(p.note || '—')}</td>
              <td class="text-right num" style="font-weight: 600;">${formatINRHtml(p.amount)}</td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="6">
          <div class="empty-state" style="padding: 28px 16px;">
            <p>No payments recorded for this Vepari yet.</p>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="dashboard-stack">
      <div class="toolbar" style="margin-bottom: 0;">
        <button class="btn btn-soft btn-sm" id="btn-back-veparis">
          <span>&larr; All Veparis</span>
        </button>
        <div style="display: inline-flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-soft btn-sm" id="btn-vepari-print">${icons.printer(15)}<span>Print Khata</span></button>
          <button class="btn btn-soft btn-sm" id="btn-vepari-share">${icons.share(15)}<span>Share PDF</span></button>
          <button class="btn btn-soft btn-sm" id="btn-vepari-pay" ${vepari.buyPending <= 0 ? 'disabled' : ''}>
            ${icons.arrowUpRight(15)}
            <span>Pay money (Give)</span>
          </button>
          <button class="btn btn-accent btn-sm" id="btn-vepari-receive" ${vepari.sellPending <= 0 ? 'disabled' : ''}>
            ${icons.arrowDownLeft(15)}
            <span>Receive money (Take)</span>
          </button>
        </div>
      </div>

      <section class="group-card">
        <div class="group-card-head">
          <div>
            <h2 class="group-card-title">${escapeHtml(vepari.name)}</h2>
            <div style="font-size: 13px; color: var(--text-secondary); margin-top: 2px;">
              ${escapeHtml([vepari.firm, vepari.gst ? `GST: ${vepari.gst}` : '', vepari.phone, vepari.address].filter(Boolean).join(' · ') || 'Party account')}
            </div>
          </div>
          <span class="group-card-meta">${vepari.bills.length} total bills</span>
        </div>

        <div class="metrics-row">
          <div class="metric-cell">
            <span class="metric-label">Left to take (From Vepari)</span>
            <div class="metric-val ${vepari.sellPending > 0 ? 'collect-pending' : ''}">${formatINRHtml(vepari.sellPending)}</div>
            <span class="metric-sub">Sold ${formatINRHtml(vepari.sellTotal)} · Received ${formatINRHtml(vepari.sellCollected)}</span>
            <span class="metric-sub">Kachu ${formatINRHtml(vepari.sellKachu)} · GST ${formatINRHtml(vepari.sellGst)}</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Left to give (To Vepari)</span>
            <div class="metric-val ${vepari.buyPending > 0 ? 'pay-pending' : ''}">${formatINRHtml(vepari.buyPending)}</div>
            <span class="metric-sub">Bought ${formatINRHtml(vepari.buyTotal)} · Paid ${formatINRHtml(vepari.buyPaid)}</span>
            <span class="metric-sub">Kachu ${formatINRHtml(vepari.buyKachu)} · GST ${formatINRHtml(vepari.buyGst)}</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">${net > 0 ? 'Net to take' : net < 0 ? 'Net to give' : 'Net balance'}</span>
            <div class="metric-val ${net > 0 ? 'collect-pending' : net < 0 ? 'pay-pending' : ''}">
              ${formatINRHtml(Math.abs(net))}
            </div>
            <span class="metric-sub">${
              net > 0
                ? 'Vepari owes you this net amount'
                : net < 0
                ? 'You owe Vepari this net amount'
                : 'Account is settled'
            }</span>
          </div>
        </div>
      </section>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Bills (${bills.length})</h3>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <div class="segmented" id="vepari-flow-seg">
              <div class="segmented-thumb"></div>
              <button class="segmented-btn ${flowFilter === 'all' ? 'active' : ''}" data-vep-flow="all">All</button>
              <button class="segmented-btn ${flowFilter === 'buying' ? 'active' : ''}" data-vep-flow="buying">Buying</button>
              <button class="segmented-btn ${flowFilter === 'selling' ? 'active' : ''}" data-vep-flow="selling">Selling</button>
            </div>
            <div class="segmented" id="vepari-type-seg">
              <div class="segmented-thumb"></div>
              <button class="segmented-btn ${billTypeFilter === 'all' ? 'active' : ''}" data-vep-type="all">All</button>
              <button class="segmented-btn ${billTypeFilter === 'kachu' ? 'active' : ''}" data-vep-type="kachu">Kachu</button>
              <button class="segmented-btn ${billTypeFilter === 'gst' ? 'active' : ''}" data-vep-type="gst">GST</button>
            </div>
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
                <th class="text-right">Amount</th>
                <th class="text-right">Paid</th>
                <th class="text-right">Pending</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>${billRows}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Payment history (${payments.length})</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Bill no.</th>
                <th>Direction</th>
                <th>Mode</th>
                <th>Note</th>
                <th class="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>${payRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  initSegmentedControls(container);

  document.getElementById('btn-back-veparis').addEventListener('click', () => {
    state.selectedVepariKey = null;
    renderVepariView({ state, reloadData });
  });

  document.getElementById('btn-vepari-print').addEventListener('click', () => {
    const { html } = buildVepariReport({ state, vepari, bills, payments });
    printReport(html);
  });

  document.getElementById('btn-vepari-share').addEventListener('click', () => {
    const { html, filename, share } = buildVepariReport({ state, vepari, bills, payments });
    sharePdf({ html, filename, ...share });
  });

  document.getElementById('btn-vepari-pay').addEventListener('click', () => {
    openVepariSettlementModal({ state, vepari, flowType: 'buying', reloadData });
  });

  document.getElementById('btn-vepari-receive').addEventListener('click', () => {
    openVepariSettlementModal({ state, vepari, flowType: 'selling', reloadData });
  });

  const flowSeg = document.getElementById('vepari-flow-seg');
  container.querySelectorAll('[data-vep-flow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vepariFlowFilter = btn.dataset.vepFlow;
      animateSegmentedControl(flowSeg, btn);
      setTimeout(() => renderVepariView({ state, reloadData }), 180);
    });
  });

  const typeSeg = document.getElementById('vepari-type-seg');
  container.querySelectorAll('[data-vep-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vepariTypeFilter = btn.dataset.vepType;
      animateSegmentedControl(typeSeg, btn);
      setTimeout(() => renderVepariView({ state, reloadData }), 180);
    });
  });

  container.querySelectorAll('[data-vep-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.vepView);
      if (bill) openViewBillModal({ state, bill, reloadData });
    });
  });

  container.querySelectorAll('[data-vep-print]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.vepPrint);
      if (bill) printReport(buildBillInvoiceHtml({ state, bill }));
    });
  });

  container.querySelectorAll('[data-vep-share]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.vepShare);
      if (bill) {
        const payload = buildBillSharePayload({ state, bill });
        sharePdf({
          html: buildBillInvoiceHtml({ state, bill }),
          filename: `${bill.bill_no}.pdf`,
          ...payload,
        });
      }
    });
  });

  container.querySelectorAll('[data-vep-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.vepPay);
      if (bill) openPaymentModal({ bill, reloadData });
    });
  });

  container.querySelectorAll('[data-vep-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((b) => b.id === btn.dataset.vepDel);
      if (bill) confirmAndDeleteBill({ state, bill, reloadData });
    });
  });
}
