import { BUSINESSES } from './config.js';
import { pdfMoney } from './pdfGenerator.js';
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

function slugName(str) {
  return String(str || 'report')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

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

export function buildBillPdfSpec({ state, bill }) {
  const biz = BUSINESSES[state.businessId];
  const items = getIndividualBillItems(state, bill);
  const payments = state.data.payments.filter((p) => p.bill_id === bill.id);
  const isGst = bill.bill_type === 'gst';

  const partyRows = [{ text: bill.party_name, bold: true }];
  if (bill.party_firm) partyRows.push({ text: `Firm: ${bill.party_firm}` });
  if (isGst && bill.party_gst) partyRows.push({ text: `GSTIN: ${bill.party_gst}` });
  if (bill.party_phone) partyRows.push({ text: `Phone: ${bill.party_phone}` });
  if (bill.party_address) partyRows.push({ text: `Address: ${bill.party_address}` });

  const tables = [
    {
      head: ['#', 'Item name', 'Qty', 'Rate', 'Amount'],
      body: items.map((it, idx) => [
        String(idx + 1),
        it.item_name,
        formatQty(it.quantity),
        pdfMoney(it.price_per_piece),
        pdfMoney(it.line_total),
      ]),
      rightAlignCols: [2, 3, 4],
    },
  ];

  if (payments.length) {
    tables.push({
      heading: 'Payment history',
      head: ['Date', 'Mode', 'Note', 'Amount'],
      body: payments.map((p) => [
        formatDate(p.payment_date),
        p.payment_mode,
        p.note || '-',
        pdfMoney(p.amount),
      ]),
      rightAlignCols: [3],
    });
  }

  return {
    logoUrl: biz.logoUrl,
    businessName: biz.name,
    businessTagline: biz.tagline,
    title: `${bill.flow_type === 'buying' ? 'Purchase' : 'Sales'} - ${isGst ? 'GST Bill' : 'Kachu / Paka Bill'}`,
    subtitle: `Bill no: ${bill.bill_no}`,
    metaRight: `Date: ${formatDate(bill.bill_date)}`,
    infoSections: [
      {
        columns: [
          {
            heading: bill.flow_type === 'buying' ? 'Dealer details' : 'Party details',
            rows: partyRows,
          },
          {
            heading: 'Bill details',
            rows: [
              { text: `Bill type: ${isGst ? 'GST Bill' : 'Kachu / Paka Bill'}` },
              { text: `Bill no: ${bill.bill_no}` },
              { text: `Status: ${bill.status.charAt(0).toUpperCase() + bill.status.slice(1)}`, bold: true },
            ],
          },
        ],
      },
    ],
    tables,
    totalsBox: [
      { label: `${isGst ? 'GST' : 'Kachu'} bill total`, value: pdfMoney(bill.amount) },
      {
        label: bill.flow_type === 'buying' ? 'Paid amount' : 'Collected amount',
        value: pdfMoney(bill.paid_amount),
        color: [46, 158, 91],
      },
      {
        label: 'Pending amount',
        value: pdfMoney(bill.pending_amount),
        bold: true,
        dividerAbove: true,
        color: Number(bill.pending_amount) > 0 ? [194, 65, 12] : [46, 158, 91],
      },
    ],
  };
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
    pdfSpec: buildBillPdfSpec({ state, bill }),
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
    `${biz.name} — Dashboard Summary (${monthLabel})`,
    `Buying: Billed ${formatINR(buyTotal)} | Paid ${formatINR(buyPaid)} | Pending ${formatINR(buyPending)}`,
    `Selling: Billed ${formatINR(sellTotal)} | Collected ${formatINR(sellPaid)} | Pending ${formatINR(sellPending)}`,
    `Stock Value: ${formatINR(stockValue)} | Pending Bills: ${pendingBills.length}`,
  ].join('\n');

  const pdfSpec = {
    logoUrl: biz.logoUrl,
    businessName: biz.name,
    businessTagline: biz.tagline,
    title: `Dashboard Totals - ${monthLabel}`,
    subtitle: `Generated ${formatDate(todayISO())}`,
    metaRight: `${pendingBills.length} pending bills`,
    infoSections: [
      {
        columns: [
          {
            heading: `Buying (${buying.length} bills)`,
            rows: [
              { text: `Billed: ${pdfMoney(buyTotal)} (Kachu ${pdfMoney(buyKachu)} | GST ${pdfMoney(buyGst)})`, bold: true },
              { text: `Paid: ${pdfMoney(buyPaid)}` },
              { text: `Pending to pay: ${pdfMoney(buyPending)}`, bold: true, color: [194, 65, 12] },
            ],
          },
          {
            heading: `Selling (${selling.length} bills)`,
            rows: [
              { text: `Billed: ${pdfMoney(sellTotal)} (Kachu ${pdfMoney(sellKachu)} | GST ${pdfMoney(sellGst)})`, bold: true },
              { text: `Collected: ${pdfMoney(sellPaid)}` },
              { text: `Pending to collect: ${pdfMoney(sellPending)}`, bold: true, color: [217, 119, 6] },
            ],
          },
        ],
      },
      {
        columns: [
          { heading: 'Dealers', rows: [{ text: String(state.data.dealers.length), bold: true }] },
          { heading: 'Stock items', rows: [{ text: `${state.data.stock.length} (${formatQty(totalUnits)} units)`, bold: true }] },
          { heading: 'Stock value', rows: [{ text: pdfMoney(stockValue), bold: true }] },
          { heading: 'Combined billed', rows: [{ text: pdfMoney(buyTotal + sellTotal), bold: true }] },
        ],
      },
    ],
    tables: pendingBills.length
      ? [
          {
            heading: `Pending bills (${pendingBills.length})`,
            head: ['Bill no.', 'Flow', 'Type', 'Date', 'Party', 'Bill amount', 'Pending'],
            body: pendingBills.map((b) => [
              b.bill_no,
              b.flow_type === 'buying' ? 'Buying' : 'Selling',
              b.bill_type === 'gst' ? 'GST' : 'Kachu',
              formatDate(b.bill_date),
              b.party_name,
              pdfMoney(b.amount),
              pdfMoney(b.pending_amount),
            ]),
            rightAlignCols: [5, 6],
          },
        ]
      : [],
  };

  return {
    html,
    pdfSpec,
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
    `${biz.name} — ${title}`,
    `Bills: ${filteredBills.length} | Total: ${formatINR(totalAmt)} | Pending: ${formatINR(pendingAmt)}`,
  ].join('\n');

  const totalsBox = [];
  if (activeTypeFilter === 'all') {
    totalsBox.push({ label: 'Kachu total', value: pdfMoney(kachuAmt) });
    totalsBox.push({ label: 'GST total', value: pdfMoney(gstAmt) });
  }
  totalsBox.push({
    label: isBuying ? 'Total paid' : 'Total collected',
    value: pdfMoney(paidAmt),
    color: [46, 158, 91],
  });
  totalsBox.push({
    label: 'Total pending',
    value: pdfMoney(pendingAmt),
    color: [194, 65, 12],
  });
  totalsBox.push({
    label: 'Total billed',
    value: pdfMoney(totalAmt),
    bold: true,
    dividerAbove: true,
  });

  const pdfSpec = {
    logoUrl: biz.logoUrl,
    businessName: biz.name,
    businessTagline: biz.tagline,
    title: `${isBuying ? 'Buying' : 'Selling'} - ${filterLabel}`,
    subtitle: monthLabel,
    metaRight: `${filteredBills.length} bills`,
    tables: [
      {
        head: ['Bill no.', 'Type', 'Date', isBuying ? 'Dealer & firm' : 'Party', 'Amount', isBuying ? 'Paid' : 'Collected', 'Pending'],
        body: filteredBills.length
          ? filteredBills.map((b) => [
              b.bill_no,
              b.bill_type === 'gst' ? 'GST' : 'Kachu',
              formatDate(b.bill_date),
              `${b.party_name}${b.party_firm ? ` (${b.party_firm})` : ''}`,
              pdfMoney(b.amount),
              pdfMoney(b.paid_amount),
              pdfMoney(b.pending_amount),
            ])
          : [['-', '-', '-', 'No bills in this selection', pdfMoney(0), pdfMoney(0), pdfMoney(0)]],
        rightAlignCols: [4, 5, 6],
      },
    ],
    totalsBox,
  };

  return {
    html,
    pdfSpec,
    filename: `${slugName(biz.name)}_${isBuying ? 'Buying' : 'Selling'}_${activeTypeFilter}_${state.selectedMonth || 'all'}.pdf`,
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

  const shareText = `${biz.name} — Stock Summary: ${items.length} items | ${formatQty(totalUnits)} units | ${formatINR(totalValue)}`;

  const pdfSpec = {
    logoUrl: biz.logoUrl,
    businessName: biz.name,
    businessTagline: biz.tagline,
    title: 'Stock Inventory Summary',
    subtitle: `Generated ${formatDate(todayISO())}`,
    metaRight: `${items.length} items`,
    tables: [
      {
        head: ['Item name', 'Available qty', 'Last buy price', 'Last sell price', 'Stock value'],
        body: items.length
          ? items.map((s) => {
              const qty = Number(s.quantity || 0);
              const val = qty * Number(s.last_buy_price || 0);
              return [
                s.item_name,
                `${formatQty(qty)} ${s.unit || 'pcs'}`,
                pdfMoney(s.last_buy_price),
                pdfMoney(s.default_sell_price),
                pdfMoney(val),
              ];
            })
          : [['No stock items', '0', pdfMoney(0), pdfMoney(0), pdfMoney(0)]],
        rightAlignCols: [1, 2, 3, 4],
      },
    ],
    totalsBox: [
      { label: 'Total items', value: String(items.length) },
      { label: 'Total units', value: formatQty(totalUnits) },
      { label: 'Total stock value', value: pdfMoney(totalValue), bold: true, dividerAbove: true },
    ],
  };

  return {
    html,
    pdfSpec,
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

  const shareText = `${biz.name} — Dealers Summary: ${dealers.length} dealers | Billed ${formatINR(grandTotal)} | Pending ${formatINR(grandPending)}`;

  const pdfSpec = {
    logoUrl: biz.logoUrl,
    businessName: biz.name,
    businessTagline: biz.tagline,
    title: 'Dealers Directory & Balances',
    subtitle: `Generated ${formatDate(todayISO())}`,
    metaRight: `${dealers.length} dealers`,
    tables: [
      {
        head: ['Dealer name', 'Firm name', 'GSTIN', 'Phone', 'Total billed', 'Pending'],
        body: dealers.length
          ? dealers.map((d) => {
              const st = dealerStats[d.id] || { total: 0, pending: 0 };
              return [
                d.dealer_name,
                d.firm_name,
                d.gst_number || '-',
                d.phone,
                pdfMoney(st.total),
                pdfMoney(st.pending),
              ];
            })
          : [['No dealers', '-', '-', '-', pdfMoney(0), pdfMoney(0)]],
        rightAlignCols: [4, 5],
      },
    ],
    totalsBox: [
      { label: 'Total dealers', value: String(dealers.length) },
      { label: 'Total billed', value: pdfMoney(grandTotal) },
      { label: 'Total pending', value: pdfMoney(grandPending), bold: true, dividerAbove: true, color: [194, 65, 12] },
    ],
  };

  return {
    html,
    pdfSpec,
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

  const netPdfLabel =
    net > 0
      ? `Net to Take: ${pdfMoney(net)}`
      : net < 0
      ? `Net to Give: ${pdfMoney(Math.abs(net))}`
      : 'Net Balance: Settled (Rs. 0)';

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

  const shareText = `${biz.name} — Vepari Khata: ${vepari.name} | To Take: ${formatINR(vepari.sellPending)} | To Give: ${formatINR(vepari.buyPending)} | ${netLabel}`;

  const vepInfoRows = [{ text: vepari.name, bold: true }];
  if (vepari.firm) vepInfoRows.push({ text: `Firm: ${vepari.firm}` });
  if (vepari.gst) vepInfoRows.push({ text: `GSTIN: ${vepari.gst}` });
  if (vepari.phone) vepInfoRows.push({ text: `Phone: ${vepari.phone}` });

  const tables = [];
  if (bills.length) {
    tables.push({
      heading: `Bills (${bills.length})`,
      head: ['Bill no.', 'Flow', 'Type', 'Date', 'Amount', 'Paid', 'Pending'],
      body: bills.map((b) => [
        b.bill_no,
        b.flow_type === 'buying' ? 'Buying' : 'Selling',
        b.bill_type === 'gst' ? 'GST' : 'Kachu',
        formatDate(b.bill_date),
        pdfMoney(b.amount),
        pdfMoney(b.paid_amount),
        pdfMoney(b.pending_amount),
      ]),
      rightAlignCols: [4, 5, 6],
    });
  }
  if (payments.length) {
    tables.push({
      heading: `Payment history (${payments.length})`,
      head: ['Date', 'Bill no.', 'Mode', 'Note', 'Amount'],
      body: payments.slice(0, 25).map((p) => [
        formatDate(p.payment_date),
        p.bill_no || '-',
        p.payment_mode,
        p.note || '-',
        pdfMoney(p.amount),
      ]),
      rightAlignCols: [4],
    });
  }

  const pdfSpec = {
    logoUrl: biz.logoUrl,
    businessName: biz.name,
    businessTagline: biz.tagline,
    title: `Vepari Khata - ${vepari.name}`,
    subtitle: `Generated ${formatDate(todayISO())}`,
    metaRight: `${bills.length} bills`,
    infoSections: [
      {
        columns: [
          { heading: 'Vepari details', rows: vepInfoRows },
          {
            heading: 'Account balance',
            rows: [
              { text: `To Take (Selling Pending): ${pdfMoney(vepari.sellPending)}`, bold: true, color: [217, 119, 6] },
              { text: `To Give (Buying Pending): ${pdfMoney(vepari.buyPending)}`, bold: true, color: [194, 65, 12] },
              { text: netPdfLabel, bold: true },
            ],
          },
        ],
      },
      {
        columns: [
          {
            heading: 'Buying (What I Bought)',
            rows: [
              { text: `Billed: ${pdfMoney(vepari.buyTotal)} (Kachu ${pdfMoney(vepari.buyKachu)} | GST ${pdfMoney(vepari.buyGst)})` },
              { text: `Paid: ${pdfMoney(vepari.buyPaid)} | Pending: ${pdfMoney(vepari.buyPending)}` },
            ],
          },
          {
            heading: 'Selling (What I Sold)',
            rows: [
              { text: `Billed: ${pdfMoney(vepari.sellTotal)} (Kachu ${pdfMoney(vepari.sellKachu)} | GST ${pdfMoney(vepari.sellGst)})` },
              { text: `Collected: ${pdfMoney(vepari.sellCollected)} | Pending: ${pdfMoney(vepari.sellPending)}` },
            ],
          },
        ],
      },
    ],
    tables,
  };

  return {
    html,
    pdfSpec,
    filename: `${slugName(biz.name)}_Vepari_${slugName(vepari.name)}_${todayISO()}.pdf`,
    share: { title: `${biz.name} · ${vepari.name} Khata`, text: shareText },
  };
}
