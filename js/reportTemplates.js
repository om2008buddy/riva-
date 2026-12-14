import { BUSINESSES } from './config.js';
import {
  escapeHtml,
  formatDate,
  formatINR,
  formatMonthLabel,
  formatQty,
  matchesMonth,
  round2,
  todayISO,
} from './utils.js';

function getIndividualBillItems(state, bill) {
  const batch = state.data.batches.find((b) => b.id === bill.batch_id);
  const rawItems = state.data.billItems.filter((it) => it.batch_id === bill.batch_id);
  const batchTotal = Number(batch?.total_amount || bill.amount || 0);
  const billAmt = Number(bill.amount || 0);
  const ratio = batchTotal > 0 ? billAmt / batchTotal : 1;

  let runningSum = 0;
  return rawItems.map((it, idx) => {
    const qty = Number(it.quantity || 0);
    let lineTotal = round2(Number(it.line_total || 0) * ratio);
    if (idx === rawItems.length - 1 && rawItems.length > 0) {
      lineTotal = round2(Math.max(0, billAmt - runningSum));
    } else {
      runningSum = round2(runningSum + lineTotal);
    }
    const unitRate = qty > 0 ? round2(lineTotal / qty) : round2(Number(it.price_per_piece || 0) * ratio);
    return {
      item_name: it.item_name,
      quantity: qty,
      price_per_piece: unitRate,
      line_total: lineTotal,
    };
  });
}

function slugName(str) {
  return String(str || 'report')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function letterheadHeader(biz, reportTitle, subtitleText) {
  return `
    <div class="invoice-top">
      <div class="invoice-brand">
        <div class="invoice-brand-mark">${biz.logoSvg}</div>
        <div>
          <h2>${escapeHtml(biz.name)}</h2>
          <div style="font-size: 12px; color: #6e6e73;">${escapeHtml(biz.tagline)}</div>
        </div>
      </div>
      <div class="invoice-meta">
        <div style="font-weight: 600; font-size: 14px; color: #1d1d1f;">${escapeHtml(reportTitle)}</div>
        <div style="margin-top: 4px; color: #6e6e73;">Generated ${formatDate(todayISO())}</div>
        ${subtitleText ? `<div style="color: #6e6e73;">${escapeHtml(subtitleText)}</div>` : ''}
      </div>
    </div>
  `;
}

export function buildBillInvoiceHtml({ state, bill }) {
  const biz = BUSINESSES[state.businessId];
  const items = getIndividualBillItems(state, bill);
  const payments = state.data.payments.filter((p) => p.bill_id === bill.id);
  const isGst = bill.bill_type === 'gst';

  return `
    <div class="invoice-sheet">
      <div class="invoice-top">
        <div class="invoice-brand">
          <div class="invoice-brand-mark">${biz.logoSvg}</div>
          <div>
            <h2>${escapeHtml(biz.name)}</h2>
            <div style="font-size: 12px; color: #6e6e73;">${escapeHtml(biz.tagline)}</div>
          </div>
        </div>
        <div class="invoice-meta">
          <div style="font-weight: 600; font-size: 13px; color: #1d1d1f;">
            ${bill.flow_type === 'buying' ? 'Purchase' : 'Sales'} · ${isGst ? 'GST bill' : 'Kachu / Paka bill'}
          </div>
          <div style="margin-top: 4px;">Bill no: <strong>${escapeHtml(bill.bill_no)}</strong></div>
          <div>Date: <strong>${formatDate(bill.bill_date)}</strong></div>
        </div>
      </div>

      <div class="invoice-party">
        <div>
          <div style="font-size: 12px; color: #6e6e73; font-weight: 500; margin-bottom: 4px;">
            ${bill.flow_type === 'buying' ? 'Dealer details' : 'Party details'}
          </div>
          <div style="font-weight: 600; font-size: 14px;">${escapeHtml(bill.party_name)}</div>
          ${bill.party_firm ? `<div>Firm: ${escapeHtml(bill.party_firm)}</div>` : ''}
          ${isGst && bill.party_gst ? `<div>GSTIN: ${escapeHtml(bill.party_gst)}</div>` : ''}
          ${bill.party_phone ? `<div>Phone: ${escapeHtml(bill.party_phone)}</div>` : ''}
          ${bill.party_address ? `<div>Address: ${escapeHtml(bill.party_address)}</div>` : ''}
        </div>
        <div>
          <div style="font-size: 12px; color: #6e6e73; font-weight: 500; margin-bottom: 4px;">
            Bill details
          </div>
          <div>Bill type: <strong>${isGst ? 'GST Bill' : 'Kachu / Paka Bill'}</strong></div>
          <div>Bill no: <strong class="num">${escapeHtml(bill.bill_no)}</strong></div>
          <div>Status: <strong>${escapeHtml(bill.status.charAt(0).toUpperCase() + bill.status.slice(1))}</strong></div>
        </div>
      </div>

      <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Item name</th>
              <th class="text-right">Qty</th>
              <th class="text-right">Rate</th>
              <th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (it, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td style="font-weight: 500;">${escapeHtml(it.item_name)}</td>
                <td class="text-right num">${formatQty(it.quantity)}</td>
                <td class="text-right num">${formatINR(it.price_per_piece)}</td>
                <td class="text-right num">${formatINR(it.line_total)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="invoice-totals">
        <div class="invoice-totals-box">
          <div class="invoice-totals-row">
            <span>${isGst ? 'GST bill total' : 'Kachu bill total'}</span>
            <strong class="num">${formatINR(bill.amount)}</strong>
          </div>
          <div class="invoice-totals-row">
            <span>${bill.flow_type === 'buying' ? 'Paid amount' : 'Collected amount'}</span>
            <strong class="num" style="color: #2e9e5b;">${formatINR(bill.paid_amount)}</strong>
          </div>
          <div class="invoice-totals-row grand">
            <span>Pending amount</span>
            <span class="num" style="color: ${Number(bill.pending_amount) > 0 ? '#c2410c' : '#2e9e5b'};">
              ${formatINR(bill.pending_amount)}
            </span>
          </div>
        </div>
      </div>

      ${
        payments.length
          ? `
        <div style="margin-top: 20px;">
          <div style="font-size: 13px; font-weight: 500; color: #6e6e73; margin-bottom: 8px;">Payment history</div>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Mode</th>
                <th>Note</th>
                <th class="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${payments
                .map(
                  (p) => `
                <tr>
                  <td>${formatDate(p.payment_date)}</td>
                  <td>${escapeHtml(p.payment_mode)}</td>
                  <td>${escapeHtml(p.note || '—')}</td>
                  <td class="text-right num" style="font-weight: 600;">${formatINR(p.amount)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : ''
      }
    </div>
  `;
}

export function buildBillSharePayload({ state, bill }) {
  const biz = BUSINESSES[state.businessId];
  const items = getIndividualBillItems(state, bill);
  const isGst = bill.bill_type === 'gst';
  const typeLabel = isGst ? 'GST Bill' : 'Kachu / Paka Bill';
  const flowLabel = bill.flow_type === 'buying' ? 'Purchase' : 'Sale';

  const lines = [
    `${biz.name} — ${flowLabel} (${typeLabel})`,
    `Bill No: ${bill.bill_no} | Date: ${formatDate(bill.bill_date)}`,
    `Party: ${bill.party_name}${bill.party_firm ? ` (${bill.party_firm})` : ''}`,
    isGst && bill.party_gst ? `GSTIN: ${bill.party_gst}` : '',
    '',
    'Items:',
    ...items.map(
      (it, i) =>
        `${i + 1}. ${it.item_name} — ${formatQty(it.quantity)} x ${formatINR(it.price_per_piece)} = ${formatINR(it.line_total)}`
    ),
    '',
    `${typeLabel} Amount: ${formatINR(bill.amount)}`,
    `${bill.flow_type === 'buying' ? 'Paid' : 'Collected'}: ${formatINR(bill.paid_amount)}`,
    `Pending: ${formatINR(bill.pending_amount)}`,
  ].filter((x) => x !== null && x !== undefined && x !== '');

  return {
    title: `${biz.name} · ${bill.bill_no}`,
    text: lines.join('\n'),
  };
}

export function buildDashboardReport({ state }) {
  const biz = BUSINESSES[state.businessId];
  const monthLabel = formatMonthLabel(state.selectedMonth);
  const bills = state.data.bills.filter((b) => matchesMonth(b.bill_date, state.selectedMonth));
  const buying = bills.filter((b) => b.flow_type === 'buying');
  const selling = bills.filter((b) => b.flow_type === 'selling');
  const sum = (arr, fn) => arr.reduce((a, x) => a + Number(fn(x) || 0), 0);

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
  const pendingBills = bills.filter((b) => Number(b.pending_amount || 0) > 0);

  const html = `
    <div class="invoice-sheet">
      ${letterheadHeader(biz, `Dashboard Totals — ${monthLabel}`, `${pendingBills.length} pending bills`)}

      <div class="invoice-party" style="grid-template-columns: 1fr 1fr;">
        <div>
          <div style="font-weight: 600; margin-bottom: 6px;">Buying (${buying.length} bills)</div>
          <div>Total Billed: <strong class="num">${formatINR(buyTotal)}</strong> (Kachu ${formatINR(buyKachu)} · GST ${formatINR(buyGst)})</div>
          <div>Total Paid: <strong class="num">${formatINR(buyPaid)}</strong></div>
          <div>Pending to Pay: <strong class="num" style="color: #c2410c;">${formatINR(buyPending)}</strong></div>
        </div>
        <div>
          <div style="font-weight: 600; margin-bottom: 6px;">Selling (${selling.length} bills)</div>
          <div>Total Billed: <strong class="num">${formatINR(sellTotal)}</strong> (Kachu ${formatINR(sellKachu)} · GST ${formatINR(sellGst)})</div>
          <div>Total Collected: <strong class="num">${formatINR(sellPaid)}</strong></div>
          <div>Pending to Collect: <strong class="num" style="color: #d97706;">${formatINR(sellPending)}</strong></div>
        </div>
      </div>

      <div class="invoice-party" style="grid-template-columns: repeat(4, 1fr);">
        <div><div style="color: #6e6e73;">Dealers</div><strong class="num">${state.data.dealers.length}</strong></div>
        <div><div style="color: #6e6e73;">Stock items</div><strong class="num">${state.data.stock.length} (${formatQty(totalUnits)} units)</strong></div>
        <div><div style="color: #6e6e73;">Stock value</div><strong class="num">${formatINR(stockValue)}</strong></div>
        <div><div style="color: #6e6e73;">Combined billed</div><strong class="num">${formatINR(buyTotal + sellTotal)}</strong></div>
      </div>

      ${
        pendingBills.length
          ? `
        <div style="font-weight: 600; margin-bottom: 8px;">Pending Bills (${pendingBills.length})</div>
        <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
          <table>
            <thead>
              <tr>
                <th>Bill no.</th>
                <th>Flow</th>
                <th>Type</th>
                <th>Date</th>
                <th>Party</th>
                <th class="text-right">Bill amount</th>
                <th class="text-right">Pending</th>
              </tr>
            </thead>
            <tbody>
              ${pendingBills
                .map(
                  (b) => `
                <tr>
                  <td>${escapeHtml(b.bill_no)}</td>
                  <td>${b.flow_type === 'buying' ? 'Buying' : 'Selling'}</td>
                  <td>${b.bill_type === 'gst' ? 'GST' : 'Kachu'}</td>
                  <td>${formatDate(b.bill_date)}</td>
                  <td>${escapeHtml(b.party_name)}</td>
                  <td class="text-right num">${formatINR(b.amount)}</td>
                  <td class="text-right num" style="font-weight: 600;">${formatINR(b.pending_amount)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : `<div style="color: #6e6e73;">No pending bills.</div>`
      }
    </div>
  `;

  const shareText = [
    `${biz.name} — Dashboard Summary (${formatDate(todayISO())})`,
    '',
    `BUYING (${buying.length} bills):`,
    `• Billed: ${formatINR(buyTotal)} (Kachu ${formatINR(buyKachu)} | GST ${formatINR(buyGst)})`,
    `• Paid: ${formatINR(buyPaid)}`,
    `• Pending to Pay: ${formatINR(buyPending)}`,
    '',
    `SELLING (${selling.length} bills):`,
    `• Billed: ${formatINR(sellTotal)} (Kachu ${formatINR(sellKachu)} | GST ${formatINR(sellGst)})`,
    `• Collected: ${formatINR(sellPaid)}`,
    `• Pending to Collect: ${formatINR(sellPending)}`,
    '',
    `INVENTORY & OVERALL:`,
    `• Dealers: ${state.data.dealers.length} | Stock Items: ${state.data.stock.length} (${formatQty(totalUnits)} units)`,
    `• Stock Value: ${formatINR(stockValue)}`,
    `• Combined Billed: ${formatINR(buyTotal + sellTotal)} | Pending Bills: ${pendingBills.length}`,
  ].join('\n');

  return {
    html,
    filename: `${slugName(biz.name)}_Dashboard_${state.selectedMonth || 'all'}.pdf`,
    share: { title: `${biz.name} — Dashboard Totals (${monthLabel})`, text: shareText },
  };
}

export function buildBillingReport({ state, flowType, filteredBills, activeTypeFilter }) {
  const biz = BUSINESSES[state.businessId];
  const monthLabel = formatMonthLabel(state.selectedMonth);
  const isBuying = flowType === 'buying';
  const sum = (arr, fn) => arr.reduce((a, x) => a + Number(fn(x) || 0), 0);

  const totalAmt = sum(filteredBills, (b) => b.amount);
  const kachuAmt = sum(filteredBills.filter((b) => b.bill_type === 'kachu'), (b) => b.amount);
  const gstAmt = sum(filteredBills.filter((b) => b.bill_type === 'gst'), (b) => b.amount);
  const paidAmt = sum(filteredBills, (b) => b.paid_amount);
  const pendingAmt = sum(filteredBills, (b) => b.pending_amount);

  const filterLabel =
    activeTypeFilter === 'kachu'
      ? 'Kachu / Paka Bills'
      : activeTypeFilter === 'gst'
      ? 'GST Bills'
      : 'All Bills';
  const title = `${isBuying ? 'Buying' : 'Selling'} Ledger — ${filterLabel} (${monthLabel})`;

  const html = `
    <div class="invoice-sheet">
      ${letterheadHeader(biz, title, `${filteredBills.length} bills`)}

      <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
        <table>
          <thead>
            <tr>
              <th>Bill no.</th>
              <th>Type</th>
              <th>Date</th>
              <th>${isBuying ? 'Dealer & firm' : 'Party / dealer'}</th>
              <th class="text-right">Amount</th>
              <th class="text-right">${isBuying ? 'Paid' : 'Collected'}</th>
              <th class="text-right">Pending</th>
            </tr>
          </thead>
          <tbody>
            ${filteredBills
              .map(
                (b) => `
              <tr>
                <td>${escapeHtml(b.bill_no)}</td>
                <td>${b.bill_type === 'gst' ? 'GST' : 'Kachu'}</td>
                <td>${formatDate(b.bill_date)}</td>
                <td>${escapeHtml(b.party_name)}${b.party_firm ? ` (${escapeHtml(b.party_firm)})` : ''}</td>
                <td class="text-right num">${formatINR(b.amount)}</td>
                <td class="text-right num">${formatINR(b.paid_amount)}</td>
                <td class="text-right num">${formatINR(b.pending_amount)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="invoice-totals">
        <div class="invoice-totals-box">
          <div class="invoice-totals-row"><span>Kachu total</span><strong class="num">${formatINR(kachuAmt)}</strong></div>
          <div class="invoice-totals-row"><span>GST total</span><strong class="num">${formatINR(gstAmt)}</strong></div>
          <div class="invoice-totals-row"><span>${isBuying ? 'Total paid' : 'Total collected'}</span><strong class="num" style="color: #2e9e5b;">${formatINR(paidAmt)}</strong></div>
          <div class="invoice-totals-row"><span>Total pending</span><strong class="num" style="color: #c2410c;">${formatINR(pendingAmt)}</strong></div>
          <div class="invoice-totals-row grand"><span>Total billed</span><span class="num">${formatINR(totalAmt)}</span></div>
        </div>
      </div>
    </div>
  `;

  const shareText = [
    `${biz.name} — ${title} (${formatDate(todayISO())})`,
    `Bills: ${filteredBills.length}`,
    `Total Billed: ${formatINR(totalAmt)} (Kachu ${formatINR(kachuAmt)} | GST ${formatINR(gstAmt)})`,
    `${isBuying ? 'Total Paid' : 'Total Collected'}: ${formatINR(paidAmt)}`,
    `Total Pending: ${formatINR(pendingAmt)}`,
    '',
    ...filteredBills.slice(0, 25).map(
      (b) =>
        `• ${b.bill_no} [${b.bill_type.toUpperCase()}] ${b.party_name} — ${formatINR(b.amount)} (Pending: ${formatINR(b.pending_amount)})`
    ),
  ].join('\n');

  return {
    html,
    filename: `${slugName(biz.name)}_${isBuying ? 'Buying' : 'Selling'}_${state.selectedMonth || 'all'}.pdf`,
    share: { title: `${biz.name} — ${title}`, text: shareText },
  };
}

export function buildStockReport({ state, items }) {
  const biz = BUSINESSES[state.businessId];
  const totalUnits = items.reduce((a, s) => a + Number(s.quantity || 0), 0);
  const totalValue = items.reduce(
    (a, s) => a + Number(s.quantity || 0) * Number(s.last_buy_price || 0),
    0
  );

  const html = `
    <div class="invoice-sheet">
      ${letterheadHeader(biz, 'Stock Inventory Summary', `${items.length} items`)}

      <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
        <table>
          <thead>
            <tr>
              <th>Item name</th>
              <th class="text-right">Available qty</th>
              <th class="text-right">Last buy price</th>
              <th class="text-right">Last sell price</th>
              <th class="text-right">Stock value</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map((s) => {
                const qty = Number(s.quantity || 0);
                const val = qty * Number(s.last_buy_price || 0);
                return `
                  <tr>
                    <td>${escapeHtml(s.item_name)}</td>
                    <td class="text-right num">${formatQty(qty)} ${escapeHtml(s.unit || 'pcs')}</td>
                    <td class="text-right num">${formatINR(s.last_buy_price)}</td>
                    <td class="text-right num">${formatINR(s.default_sell_price)}</td>
                    <td class="text-right num">${formatINR(val)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="invoice-totals">
        <div class="invoice-totals-box">
          <div class="invoice-totals-row"><span>Total items</span><strong class="num">${items.length}</strong></div>
          <div class="invoice-totals-row"><span>Total units</span><strong class="num">${formatQty(totalUnits)}</strong></div>
          <div class="invoice-totals-row grand"><span>Total stock value</span><span class="num">${formatINR(totalValue)}</span></div>
        </div>
      </div>
    </div>
  `;

  const shareText = [
    `${biz.name} — Stock Summary (${formatDate(todayISO())})`,
    `Items: ${items.length} | Total Units: ${formatQty(totalUnits)} | Total Value: ${formatINR(totalValue)}`,
    '',
    ...items.slice(0, 30).map(
      (s) => `• ${s.item_name}: ${formatQty(s.quantity)} ${s.unit || 'pcs'} (${formatINR(Number(s.quantity) * Number(s.last_buy_price))})`
    ),
  ].join('\n');

  return {
    html,
    filename: `${slugName(biz.name)}_Stock_${todayISO()}.pdf`,
    share: { title: `${biz.name} — Stock Summary`, text: shareText },
  };
}

export function buildDealersReport({ state, dealers, dealerStats }) {
  const biz = BUSINESSES[state.businessId];
  let grandTotal = 0;
  let grandPending = 0;
  for (const d of dealers) {
    const st = dealerStats[d.id] || { total: 0, pending: 0 };
    grandTotal += st.total;
    grandPending += st.pending;
  }

  const html = `
    <div class="invoice-sheet">
      ${letterheadHeader(biz, 'Dealers Directory & Balances', `${dealers.length} dealers`)}

      <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
        <table>
          <thead>
            <tr>
              <th>Dealer name</th>
              <th>Firm name</th>
              <th>GSTIN</th>
              <th>Phone</th>
              <th class="text-right">Total billed</th>
              <th class="text-right">Pending</th>
            </tr>
          </thead>
          <tbody>
            ${dealers
              .map((d) => {
                const st = dealerStats[d.id] || { total: 0, pending: 0 };
                return `
                  <tr>
                    <td>${escapeHtml(d.dealer_name)}</td>
                    <td>${escapeHtml(d.firm_name)}</td>
                    <td>${escapeHtml(d.gst_number || '—')}</td>
                    <td class="num">${escapeHtml(d.phone)}</td>
                    <td class="text-right num">${formatINR(st.total)}</td>
                    <td class="text-right num">${formatINR(st.pending)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="invoice-totals">
        <div class="invoice-totals-box">
          <div class="invoice-totals-row"><span>Total dealers</span><strong class="num">${dealers.length}</strong></div>
          <div class="invoice-totals-row"><span>Total billed</span><strong class="num">${formatINR(grandTotal)}</strong></div>
          <div class="invoice-totals-row grand"><span>Total pending</span><span class="num" style="color: #c2410c;">${formatINR(grandPending)}</span></div>
        </div>
      </div>
    </div>
  `;

  const shareText = [
    `${biz.name} — Dealers Summary (${formatDate(todayISO())})`,
    `Dealers: ${dealers.length} | Total Billed: ${formatINR(grandTotal)} | Total Pending: ${formatINR(grandPending)}`,
    '',
    ...dealers.slice(0, 30).map((d) => {
      const st = dealerStats[d.id] || { total: 0, pending: 0 };
      return `• ${d.dealer_name} (${d.firm_name}) — Billed ${formatINR(st.total)}, Pending ${formatINR(st.pending)}`;
    }),
  ].join('\n');

  return {
    html,
    filename: `${slugName(biz.name)}_Dealers_${state.selectedMonth || 'all'}.pdf`,
    share: { title: `${biz.name} — Dealers Summary`, text: shareText },
  };
}

export function buildVepariReport({ state, vepari, bills, payments }) {
  const biz = BUSINESSES[state.businessId];
  const net = round2(vepari.sellPending - vepari.buyPending);
  const netLabel =
    net > 0
      ? `Net to Take: ${formatINR(net)}`
      : net < 0
      ? `Net to Give: ${formatINR(Math.abs(net))}`
      : 'Net Balance: Settled (₹0)';

  const html = `
    <div class="invoice-sheet">
      ${letterheadHeader(biz, `Vepari Khata — ${vepari.name}`, `${bills.length} bills`)}

      <div class="invoice-party">
        <div>
          <div style="font-size: 12px; color: #6e6e73; font-weight: 500; margin-bottom: 4px;">Vepari details</div>
          <div style="font-weight: 600; font-size: 14px;">${escapeHtml(vepari.name)}</div>
          ${vepari.firm ? `<div>Firm: ${escapeHtml(vepari.firm)}</div>` : ''}
          ${vepari.gst ? `<div>GSTIN: ${escapeHtml(vepari.gst)}</div>` : ''}
          ${vepari.phone ? `<div>Phone: ${escapeHtml(vepari.phone)}</div>` : ''}
          ${vepari.address ? `<div>Address: ${escapeHtml(vepari.address)}</div>` : ''}
        </div>
        <div>
          <div style="font-size: 12px; color: #6e6e73; font-weight: 500; margin-bottom: 4px;">Account summary</div>
          <div>To Take (Selling Pending): <strong class="num" style="color: #d97706;">${formatINR(vepari.sellPending)}</strong></div>
          <div>To Give (Buying Pending): <strong class="num" style="color: #c2410c;">${formatINR(vepari.buyPending)}</strong></div>
          <div style="margin-top: 6px; font-weight: 600;">${escapeHtml(netLabel)}</div>
        </div>
      </div>

      <div class="invoice-party" style="grid-template-columns: 1fr 1fr;">
        <div>
          <div style="font-weight: 600; margin-bottom: 4px;">Buying (What I Bought)</div>
          <div>Billed: <strong class="num">${formatINR(vepari.buyTotal)}</strong> (Kachu ${formatINR(vepari.buyKachu)} · GST ${formatINR(vepari.buyGst)})</div>
          <div>Paid: <strong class="num">${formatINR(vepari.buyPaid)}</strong> · Pending: <strong class="num">${formatINR(vepari.buyPending)}</strong></div>
        </div>
        <div>
          <div style="font-weight: 600; margin-bottom: 4px;">Selling (What I Sold)</div>
          <div>Billed: <strong class="num">${formatINR(vepari.sellTotal)}</strong> (Kachu ${formatINR(vepari.sellKachu)} · GST ${formatINR(vepari.sellGst)})</div>
          <div>Collected: <strong class="num">${formatINR(vepari.sellCollected)}</strong> · Pending: <strong class="num">${formatINR(vepari.sellPending)}</strong></div>
        </div>
      </div>

      ${
        bills.length
          ? `
        <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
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
              </tr>
            </thead>
            <tbody>
              ${bills
                .map(
                  (b) => `
                <tr>
                  <td>${escapeHtml(b.bill_no)}</td>
                  <td>${b.flow_type === 'buying' ? 'Buying' : 'Selling'}</td>
                  <td>${b.bill_type === 'gst' ? 'GST' : 'Kachu'}</td>
                  <td>${formatDate(b.bill_date)}</td>
                  <td class="text-right num">${formatINR(b.amount)}</td>
                  <td class="text-right num">${formatINR(b.paid_amount)}</td>
                  <td class="text-right num">${formatINR(b.pending_amount)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : ''
      }

      ${
        payments.length
          ? `
        <div style="margin-top: 18px;">
          <div style="font-size: 13px; font-weight: 500; color: #6e6e73; margin-bottom: 8px;">Recent payments (${payments.length})</div>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Bill no.</th>
                <th>Mode</th>
                <th>Note</th>
                <th class="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${payments
                .slice(0, 25)
                .map(
                  (p) => `
                <tr>
                  <td>${formatDate(p.payment_date)}</td>
                  <td>${escapeHtml(p.bill_no || '—')}</td>
                  <td>${escapeHtml(p.payment_mode)}</td>
                  <td>${escapeHtml(p.note || '—')}</td>
                  <td class="text-right num">${formatINR(p.amount)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : ''
      }
    </div>
  `;

  const shareText = [
    `${biz.name} — Vepari Khata: ${vepari.name}${vepari.firm ? ` (${vepari.firm})` : ''}`,
    `Date: ${formatDate(todayISO())}`,
    '',
    `To Take (Selling Pending): ${formatINR(vepari.sellPending)}`,
    `To Give (Buying Pending): ${formatINR(vepari.buyPending)}`,
    netLabel,
    '',
    `Buying: Billed ${formatINR(vepari.buyTotal)} | Paid ${formatINR(vepari.buyPaid)}`,
    `Selling: Billed ${formatINR(vepari.sellTotal)} | Collected ${formatINR(vepari.sellCollected)}`,
  ].join('\n');

  return {
    html,
    filename: `${slugName(biz.name)}_Vepari_${slugName(vepari.name)}_${todayISO()}.pdf`,
    share: { title: `${biz.name} · ${vepari.name} Khata`, text: shareText },
  };
}
