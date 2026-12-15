import { PAYMENT_MODES } from '../config.js';
import { icons } from '../icons.js';
import {
  createSplitBill,
  deleteBillEntry,
  deleteBillPayment,
  recordBillPayment,
} from '../supabase.js';
import { buildBillInvoiceHtml, buildBillSharePayload } from '../reportTemplates.js';
import { openDealerFormModal } from '../views/dealers.js';
import {
  escapeHtml,
  formatDate,
  formatINR,
  formatQty,
  todayISO,
  round2,
  openConfirmSheet,
  openModal,
  closeModal,
  printReport,
  sharePdf,
  showToast,
} from '../utils.js';

function renderPaymentModeOptions(selected = 'Cash') {
  return PAYMENT_MODES.map(
    (mode) =>
      `<option value="${escapeHtml(mode)}" ${selected === mode ? 'selected' : ''}>${escapeHtml(mode)}</option>`
  ).join('');
}

export function openCreateBillModal({ state, flowType, reloadData }) {
  const isBuying = flowType === 'buying';
  const dealers = state.data.dealers;
  const stock = state.data.stock;

  let lineItems = [{ item_name: '', quantity: 1, price_per_piece: 0 }];
  let selectedDealerId = '';
  let walkInName = '';
  let walkInPhone = '';
  let walkInFirm = '';
  let walkInGst = '';
  let walkInAddress = '';
  let billDate = todayISO();
  let kachuAmount = '';
  let gstAmount = '';
  let kachuPaid = '';
  let gstPaid = '';
  let kachuPaymentMode = 'Cash';
  let gstPaymentMode = 'Cash';
  let notes = '';

  function toNum(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? round2(n) : 0;
  }

  function getGrandTotal() {
    return round2(
      lineItems.reduce(
        (sum, row) => sum + round2(Number(row.quantity || 0) * Number(row.price_per_piece || 0)),
        0
      )
    );
  }

  function renderModal() {
    const prevBody = document.querySelector('#active-modal-backdrop .modal-body');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;

    const grandTotal = getGrandTotal();
    const kachuNum = toNum(kachuAmount);
    const gstNum = toNum(gstAmount);
    const splitSum = round2(kachuNum + gstNum);
    const diff = round2(grandTotal - splitSum);
    const selectedDealer = dealers.find((d) => d.id === selectedDealerId) || null;
    const totalPaidNow = round2(toNum(kachuPaid) + toNum(gstPaid));
    const totalPendingNow = round2(Math.max(0, grandTotal - totalPaidNow));

    openModal(`
      <div class="modal modal-lg">
        <div class="sheet-handle"></div>
        <div class="modal-header">
          <h3>Create ${isBuying ? 'Buying' : 'Selling'} Bill</h3>
          <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
        </div>
        <form id="create-bill-form">
          <div class="modal-body">
            <div class="form-grid-2">
              <div class="field">
                <label>
                  ${isBuying ? 'Select Dealer <span class="req">*</span>' : 'Dealer / Customer (Optional)'}
                </label>
                <div style="display: flex; gap: 8px;">
                  <select class="select" id="bill-dealer-select">
                    <option value="">${isBuying ? '-- Choose Dealer --' : 'Walk-in / Cash Customer (No Dealer)'}</option>
                    ${dealers
                      .map(
                        (d) =>
                          `<option value="${d.id}" ${d.id === selectedDealerId ? 'selected' : ''}>${escapeHtml(
                            d.dealer_name
                          )} — ${escapeHtml(d.firm_name)}</option>`
                      )
                      .join('')}
                  </select>
                  <button type="button" class="btn btn-soft btn-sm" id="btn-quick-dealer">${icons.plus(14)}<span>Dealer</span></button>
                </div>
              </div>
              <div class="field">
                <label>Bill Date <span class="req">*</span></label>
                <input class="input" type="date" id="bill-date-input" value="${escapeHtml(billDate)}" required />
              </div>
            </div>

            ${
              selectedDealer
                ? `
              <div class="dealer-preview-box">
                <div><span>Dealer:</span> <strong>${escapeHtml(selectedDealer.dealer_name)}</strong></div>
                <div><span>Firm:</span> <strong>${escapeHtml(selectedDealer.firm_name)}</strong></div>
                <div><span>GST No.:</span> <strong>${escapeHtml(selectedDealer.gst_number || 'N/A')}</strong></div>
                <div><span>Phone:</span> <strong>${escapeHtml(selectedDealer.phone)}</strong></div>
                <div style="grid-column: 1 / -1;"><span>Firm Address:</span> <strong>${escapeHtml(selectedDealer.address || 'N/A')}</strong></div>
              </div>
            `
                : !isBuying
                ? `
              <div class="form-grid-3">
                <div class="field">
                  <label>Customer Name (Optional)</label>
                  <input class="input" id="walkin-name" placeholder="Walk-in Customer" value="${escapeHtml(walkInName)}" />
                </div>
                <div class="field">
                  <label>Customer Phone (Optional)</label>
                  <input class="input" id="walkin-phone" placeholder="Phone number" value="${escapeHtml(walkInPhone)}" />
                </div>
                <div class="field">
                  <label>Customer GST / Firm (Optional)</label>
                  <input class="input" id="walkin-gst" placeholder="Firm or GSTIN" value="${escapeHtml(walkInGst)}" />
                </div>
              </div>
            `
                : ''
            }

            <div>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <strong style="font-size: 13px; color: var(--text-primary);">Bill Line Items</strong>
                <button type="button" class="btn btn-soft btn-sm" id="btn-add-line-item">${icons.plus(14)}<span>Add Item</span></button>
              </div>
              <div class="table-wrap" style="border: var(--hairline); border-radius: var(--r-sm-card);">
                <table class="line-items-table">
                  <thead>
                    <tr>
                      <th style="width: 42%;">Item Name</th>
                      <th style="width: 16%;">Quantity</th>
                      <th style="width: 20%;">Price / Piece (₹)</th>
                      <th class="text-right" style="width: 16%;">Line Total</th>
                      <th style="width: 6%;"></th>
                    </tr>
                  </thead>
                  <tbody id="line-items-tbody">
                    ${lineItems
                      .map((row, idx) => {
                        const matchedStock = stock.find(
                          (s) => s.item_name.toLowerCase() === (row.item_name || '').trim().toLowerCase()
                        );
                        const rowTotal = round2(Number(row.quantity || 0) * Number(row.price_per_piece || 0));
                        return `
                          <tr>
                            <td>
                              <input
                                class="input"
                                data-line-name="${idx}"
                                list="bill-stock-list"
                                placeholder="Type or select item..."
                                value="${escapeHtml(row.item_name)}"
                                required
                              />
                              ${
                                matchedStock
                                  ? `<div style="font-size: 11px; color: ${
                                      !isBuying && matchedStock.quantity < row.quantity
                                        ? 'var(--pending-pay)'
                                        : 'var(--success)'
                                    }; margin-top: 2px;">In stock: ${formatQty(matchedStock.quantity)} ${escapeHtml(
                                      matchedStock.unit
                                    )}</div>`
                                  : !isBuying && row.item_name.trim()
                                  ? `<div style="font-size: 11px; color: var(--pending-pay); margin-top: 2px;">Not found in stock</div>`
                                  : ''
                              }
                            </td>
                            <td>
                              <input class="input num" type="number" step="0.01" min="0.01" data-line-qty="${idx}" value="${row.quantity}" required />
                            </td>
                            <td>
                              <input class="input num" type="number" step="0.01" min="0" data-line-price="${idx}" placeholder="0" value="${row.price_per_piece === 0 ? '' : row.price_per_piece}" required />
                            </td>
                            <td class="text-right num" style="font-weight: 600;" data-line-total="${idx}">${formatINR(rowTotal)}</td>
                            <td class="text-right">
                              ${
                                lineItems.length > 1
                                  ? `<button type="button" class="modal-close" data-remove-line="${idx}" title="Remove">${icons.x(14)}</button>`
                                  : ''
                              }
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
              <datalist id="bill-stock-list">
                ${stock
                  .map(
                    (s) =>
                      `<option value="${escapeHtml(s.item_name)}">Avail: ${formatQty(s.quantity)} ${escapeHtml(
                        s.unit
                      )}</option>`
                  )
                  .join('')}
              </datalist>
              <div style="display: flex; justify-content: flex-end; margin-top: 12px; font-size: 15px; font-weight: 600; color: var(--text-primary);">
                Grand Total: <span class="num" id="grand-total-display" style="margin-left: 8px;">${formatINR(grandTotal)}</span>
              </div>
            </div>

            <div class="split-box">
              <div class="split-header">
                <div>
                  <strong style="font-size: 14px; color: var(--text-primary);">Custom Split: Kachu &amp; GST Amounts</strong>
                  <div style="font-size: 13px; color: var(--text-secondary); margin-top: 2px;">
                    Enter your custom Kachu and GST amounts below. Both must add up to Grand Total (${formatINR(grandTotal)}).
                  </div>
                </div>
              </div>

              <div class="form-grid-2">
                <div class="field">
                  <label>Kachu / Paka Bill Amount (₹)</label>
                  <input class="input num" type="number" step="0.01" min="0" id="split-kachu-input" placeholder="0" value="${escapeHtml(kachuAmount)}" />
                </div>
                <div class="field">
                  <label>GST Bill Amount (₹)</label>
                  <input class="input num" type="number" step="0.01" min="0" id="split-gst-input" placeholder="0" value="${escapeHtml(gstAmount)}" />
                </div>
              </div>

              <div id="split-balance-bar" style="font-size: 13px; padding: 10px 14px; border-radius: var(--r-control); background: var(--bg-card); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                <span>Entered split: <strong class="num">${formatINR(splitSum)}</strong> / <strong class="num">${formatINR(grandTotal)}</strong></span>
                <span class="num" style="font-weight: 600; color: ${
                  grandTotal > 0 && Math.abs(diff) <= 0.05 ? 'var(--success)' : 'var(--pending-pay)'
                };">
                  ${
                    grandTotal <= 0
                      ? 'Add item prices above first'
                      : Math.abs(diff) <= 0.05
                      ? 'Matched'
                      : diff > 0
                      ? `Remaining: ${formatINR(diff)}`
                      : `Exceeds total by ${formatINR(Math.abs(diff))}`
                  }
                </span>
              </div>

              <div class="form-grid-2">
                <div class="field">
                  <label>${isBuying ? 'Paid Now — Kachu (₹)' : 'Collected Now — Kachu (₹)'}</label>
                  <input class="input num" type="number" step="0.01" min="0" max="${kachuNum}" id="paid-kachu-input" placeholder="0" value="${escapeHtml(kachuPaid)}" />
                </div>
                <div class="field">
                  <label>Kachu Payment Mode</label>
                  <select class="select" id="kachu-payment-mode-select">
                    ${renderPaymentModeOptions(kachuPaymentMode)}
                  </select>
                </div>
              </div>

              <div class="form-grid-2">
                <div class="field">
                  <label>${isBuying ? 'Paid Now — GST (₹)' : 'Collected Now — GST (₹)'}</label>
                  <input class="input num" type="number" step="0.01" min="0" max="${gstNum}" id="paid-gst-input" placeholder="0" value="${escapeHtml(gstPaid)}" />
                </div>
                <div class="field">
                  <label>GST Payment Mode</label>
                  <select class="select" id="gst-payment-mode-select">
                    ${renderPaymentModeOptions(gstPaymentMode)}
                  </select>
                </div>
              </div>

              <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 10px; border-top: var(--hairline); font-size: 13px; flex-wrap: wrap; gap: 10px;">
                <span>
                  ${isBuying ? 'Paid now' : 'Collected now'}: <strong class="num" style="color: var(--success);" id="paid-now-summary">${formatINR(totalPaidNow)}</strong>
                </span>
                <span>
                  ${isBuying ? 'Pending to pay' : 'Pending to collect'}: <strong class="num" style="color: var(--pending-pay);" id="pending-now-summary">${formatINR(totalPendingNow)}</strong>
                </span>
              </div>
            </div>

            <div class="field">
              <label>Notes (Optional)</label>
              <input class="input" id="bill-notes-input" placeholder="Transport, challan no., or remarks" value="${escapeHtml(notes)}" />
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-soft" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-accent" id="submit-bill-btn">
              Create ${isBuying ? 'Buying' : 'Selling'} Bill(s)
            </button>
          </div>
        </form>
      </div>
    `);

    const newBody = document.querySelector('#active-modal-backdrop .modal-body');
    if (newBody && prevScrollTop > 0) {
      newBody.scrollTop = prevScrollTop;
    }

    bindEvents();
  }

  function refreshTotalsInDOM() {
    const grandTotal = getGrandTotal();
    const gtEl = document.getElementById('grand-total-display');
    if (gtEl) gtEl.textContent = formatINR(grandTotal);

    const kachuNum = toNum(kachuAmount);
    const gstNum = toNum(gstAmount);
    const splitSum = round2(kachuNum + gstNum);
    const diff = round2(grandTotal - splitSum);

    const paidKachuEl = document.getElementById('paid-kachu-input');
    const paidGstEl = document.getElementById('paid-gst-input');
    if (paidKachuEl) paidKachuEl.max = String(kachuNum);
    if (paidGstEl) paidGstEl.max = String(gstNum);

    const barEl = document.getElementById('split-balance-bar');
    if (barEl) {
      const statusText =
        grandTotal <= 0
          ? 'Add item prices above first'
          : Math.abs(diff) <= 0.05
          ? 'Matched'
          : diff > 0
          ? `Remaining: ${formatINR(diff)}`
          : `Exceeds total by ${formatINR(Math.abs(diff))}`;
      const statusColor =
        grandTotal > 0 && Math.abs(diff) <= 0.05 ? 'var(--success)' : 'var(--pending-pay)';
      barEl.innerHTML = `
        <span>Entered split: <strong class="num">${formatINR(splitSum)}</strong> / <strong class="num">${formatINR(grandTotal)}</strong></span>
        <span class="num" style="font-weight: 600; color: ${statusColor};">${statusText}</span>
      `;
    }

    const paidNowEl = document.getElementById('paid-now-summary');
    const pendingNowEl = document.getElementById('pending-now-summary');
    const paidNow = round2(toNum(kachuPaid) + toNum(gstPaid));
    if (paidNowEl) paidNowEl.textContent = formatINR(paidNow);
    if (pendingNowEl) pendingNowEl.textContent = formatINR(round2(Math.max(0, grandTotal - paidNow)));
  }

  function bindEvents() {
    document.getElementById('bill-dealer-select').addEventListener('change', (e) => {
      selectedDealerId = e.target.value;
      renderModal();
    });

    document.getElementById('btn-quick-dealer').addEventListener('click', () => {
      openDealerFormModal({
        businessId: state.businessId,
        reloadData,
        onCreated: (saved) => {
          selectedDealerId = saved.id;
          // Reopen bill modal after adding dealer
          openCreateBillModal({ state, flowType, reloadData });
        },
      });
    });

    document.getElementById('bill-date-input').addEventListener('change', (e) => {
      billDate = e.target.value;
    });

    const walkinNameEl = document.getElementById('walkin-name');
    if (walkinNameEl) {
      walkinNameEl.addEventListener('input', (e) => (walkInName = e.target.value));
      document.getElementById('walkin-phone').addEventListener('input', (e) => (walkInPhone = e.target.value));
      document.getElementById('walkin-gst').addEventListener('input', (e) => (walkInGst = e.target.value));
    }

    document.getElementById('btn-add-line-item').addEventListener('click', () => {
      lineItems.push({ item_name: '', quantity: 1, price_per_piece: 0 });
      renderModal();
    });

    document.querySelectorAll('[data-remove-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.removeLine);
        lineItems.splice(idx, 1);
        renderModal();
      });
    });

    document.querySelectorAll('[data-line-name]').forEach((input) => {
      input.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.lineName);
        lineItems[idx].item_name = e.target.value;
        const matched = stock.find(
          (s) => s.item_name.toLowerCase() === e.target.value.trim().toLowerCase()
        );
        if (matched && Number(lineItems[idx].price_per_piece || 0) === 0) {
          lineItems[idx].price_per_piece = isBuying
            ? Number(matched.last_buy_price || 0)
            : Number(matched.default_sell_price || matched.last_buy_price || 0);
        }
        renderModal();
      });
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.lineName);
        lineItems[idx].item_name = e.target.value;
      });
    });

    document.querySelectorAll('[data-line-qty]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.lineQty);
        lineItems[idx].quantity = Number(e.target.value || 0);
        const totalCell = document.querySelector(`[data-line-total="${idx}"]`);
        if (totalCell) {
          totalCell.textContent = formatINR(
            round2(lineItems[idx].quantity * lineItems[idx].price_per_piece)
          );
        }
        refreshTotalsInDOM();
      });
    });

    document.querySelectorAll('[data-line-price]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.linePrice);
        lineItems[idx].price_per_piece = Number(e.target.value || 0);
        const totalCell = document.querySelector(`[data-line-total="${idx}"]`);
        if (totalCell) {
          totalCell.textContent = formatINR(
            round2(lineItems[idx].quantity * lineItems[idx].price_per_piece)
          );
        }
        refreshTotalsInDOM();
      });
    });

    document.getElementById('split-kachu-input').addEventListener('input', (e) => {
      kachuAmount = e.target.value;
      refreshTotalsInDOM();
    });

    document.getElementById('split-gst-input').addEventListener('input', (e) => {
      gstAmount = e.target.value;
      refreshTotalsInDOM();
    });

    document.getElementById('paid-kachu-input').addEventListener('input', (e) => {
      kachuPaid = e.target.value;
      refreshTotalsInDOM();
    });

    document.getElementById('paid-gst-input').addEventListener('input', (e) => {
      gstPaid = e.target.value;
      refreshTotalsInDOM();
    });

    document.getElementById('kachu-payment-mode-select').addEventListener('change', (e) => {
      kachuPaymentMode = e.target.value;
    });

    document.getElementById('gst-payment-mode-select').addEventListener('change', (e) => {
      gstPaymentMode = e.target.value;
    });

    document.getElementById('bill-notes-input').addEventListener('input', (e) => {
      notes = e.target.value;
    });

    document.getElementById('create-bill-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isBuying && !selectedDealerId) {
        showToast('Please select a Dealer for a Buying bill.', 'error');
        return;
      }

      const grandTotal = getGrandTotal();
      if (grandTotal <= 0) {
        showToast('Grand total must be greater than ₹0.', 'error');
        return;
      }
      const kachuNum = toNum(kachuAmount);
      const gstNum = toNum(gstAmount);
      const kachuPaidNum = toNum(kachuPaid);
      const gstPaidNum = toNum(gstPaid);

      if (Math.abs(round2(kachuNum + gstNum) - grandTotal) > 0.05) {
        showToast('Kachu Amount + GST Amount must equal Grand Total.', 'error');
        return;
      }
      if (kachuPaidNum > kachuNum) {
        showToast('Paid Kachu amount cannot exceed Kachu Bill Amount.', 'error');
        return;
      }
      if (gstPaidNum > gstNum) {
        showToast('Paid GST amount cannot exceed GST Bill Amount.', 'error');
        return;
      }

      const btn = document.getElementById('submit-bill-btn');
      btn.disabled = true;
      btn.textContent = 'Creating...';

      try {
        const separateModes =
          kachuPaidNum > 0 && gstPaidNum > 0 && kachuPaymentMode !== gstPaymentMode;
        const singleMode = kachuPaidNum > 0 ? kachuPaymentMode : gstPaymentMode;

        const result = await createSplitBill(state.businessId, {
          flow_type: flowType,
          dealer_id: selectedDealerId || null,
          party_name: walkInName || 'Walk-in Customer',
          party_firm: walkInFirm,
          party_gst: walkInGst,
          party_phone: walkInPhone,
          party_address: walkInAddress,
          bill_date: billDate,
          items: lineItems.map((row) => ({
            item_name: row.item_name.trim(),
            quantity: Number(row.quantity),
            price_per_piece: Number(row.price_per_piece),
          })),
          kachu_amount: kachuNum,
          gst_amount: gstNum,
          kachu_paid: separateModes ? 0 : kachuPaidNum,
          gst_paid: separateModes ? 0 : gstPaidNum,
          payment_mode: singleMode,
          notes,
        });

        if (separateModes && Array.isArray(result?.bills)) {
          for (const created of result.bills) {
            const amt = created.bill_type === 'kachu' ? kachuPaidNum : gstPaidNum;
            const mode = created.bill_type === 'kachu' ? kachuPaymentMode : gstPaymentMode;
            if (amt > 0) {
              await recordBillPayment({
                bill_id: created.id,
                amount: amt,
                payment_date: billDate,
                payment_mode: mode,
                note: 'Initial payment at bill creation',
              });
            }
          }
        }

        const createdIds = Array.isArray(result?.bills) ? result.bills.map((b) => b.id) : [];
        const count = createdIds.length || 1;
        const billMonth = String(billDate || '').slice(0, 7);
        if (billMonth && state.selectedMonth !== 'all' && state.selectedMonth !== billMonth) {
          state.selectedMonth = billMonth;
        }
        closeModal();
        showToast(
          `${count} ${isBuying ? 'Buying' : 'Selling'} bill${count > 1 ? 's' : ''} created & stock updated`,
          'success'
        );
        await reloadData();
        const freshBills = state.data.bills.filter((b) => createdIds.includes(b.id));
        if (freshBills.length > 0) {
          openCreatedBillsSheet({ state, createdBills: freshBills, flowType, reloadData });
        }
      } catch (err) {
        showToast(err.message || 'Failed to create bill.', 'error');
        btn.disabled = false;
        btn.textContent = `Create ${isBuying ? 'Buying' : 'Selling'} Bill(s)`;
      }
    });
  }

  renderModal();
}

export function openPaymentModal({ state = null, bill, reloadData }) {
  const isBuying = bill.flow_type === 'buying';
  const pending = round2(Number(bill.pending_amount || 0));
  const alreadyPaid = round2(Number(bill.paid_amount || 0));
  const totalAmt = round2(Number(bill.amount || 0));
  const existingPayments = state
    ? (state.data.payments || []).filter((p) => p.bill_id === bill.id)
    : [];

  openModal(`
    <div class="modal">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${isBuying ? 'Pay / Update Amount' : 'Receive Amount'} — ${escapeHtml(bill.bill_no)}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <form id="record-payment-form">
        <div class="modal-body">
          <div class="dealer-preview-box">
            <div><span>Party:</span> <strong>${escapeHtml(bill.party_name)}</strong></div>
            <div><span>Bill Type:</span> <strong>${bill.bill_type === 'gst' ? 'GST Bill' : 'Kachu / Paka Bill'}</strong></div>
            <div><span>Total Bill:</span> <strong class="num">${formatINR(totalAmt)}</strong></div>
            <div><span>${isBuying ? 'Already Paid:' : 'Already Received:'}</span> <strong class="num" style="color: var(--success);">${formatINR(alreadyPaid)}</strong></div>
            <div style="grid-column: 1 / -1;">
              <span>Amount Left:</span>
              <strong class="num" style="color: ${pending > 0 ? 'var(--pending-pay)' : 'var(--success)'};">${formatINR(pending)}</strong>
            </div>
          </div>

          ${
            pending > 0
              ? `
            <div class="form-grid-2">
              <div class="field">
                <label>${isBuying ? 'Amount Paid (₹)' : 'Amount Received (₹)'} <span class="req">*</span></label>
                <input class="input num" type="number" step="0.01" min="0.01" max="${pending}" name="amount" id="pay-entry-amount" value="${pending}" required />
              </div>
              <div class="field">
                <label>Date <span class="req">*</span></label>
                <input class="input" type="date" name="payment_date" value="${todayISO()}" required />
              </div>
            </div>

            <div class="form-grid-2">
              <div class="field">
                <label>Payment Method</label>
                <select class="select" name="payment_mode">
                  ${renderPaymentModeOptions('Cash')}
                </select>
              </div>
              <div class="field">
                <label>Note</label>
                <input class="input" name="note" placeholder="Optional reference / remarks" />
              </div>
            </div>

            <div id="pay-after-preview" style="font-size: 13px; padding: 10px 14px; border-radius: var(--r-control); background: var(--bg-nested); display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
              <span>After this entry · ${isBuying ? 'Total Paid' : 'Total Received'}: <strong class="num">${formatINR(totalAmt)}</strong></span>
              <span>Left: <strong class="num" style="color: var(--success);">${formatINR(0)}</strong></span>
            </div>
          `
              : `
            <div style="font-size: 13px; padding: 12px 14px; border-radius: var(--r-control); background: var(--success-soft); color: var(--success); font-weight: 500;">
              This bill is fully settled (${formatINR(0)} left). Remove an entry below if you need to edit or reopen it.
            </div>
          `
          }

          ${
            existingPayments.length
              ? `
            <div class="dealer-preview-box" style="display: block;">
              <div style="font-size: 13px; font-weight: 600; margin-bottom: 8px;">
                Separate ${isBuying ? 'Payment' : 'Receipt'} Entries (${existingPayments.length})
              </div>
              <div style="display: flex; flex-direction: column; gap: 8px;">
                ${existingPayments
                  .map(
                    (p) => `
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; padding-top: 6px; border-top: var(--hairline);">
                    <div>
                      <div><strong>${formatINR(p.amount)}</strong> · ${escapeHtml(p.payment_mode)} · <span style="color: var(--text-secondary);">${formatDate(p.payment_date)}</span></div>
                      ${p.note ? `<div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(p.note)}</div>` : ''}
                    </div>
                    ${
                      state
                        ? `<button type="button" class="btn btn-danger-text btn-sm" data-modal-del-pay="${p.id}" aria-label="Delete entry">${icons.trash(14)}</button>`
                        : ''
                    }
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-soft" data-close-modal>${pending > 0 ? 'Cancel' : 'Close'}</button>
          ${
            pending > 0
              ? `<button type="submit" class="btn btn-accent" id="pay-submit-btn">
                  ${isBuying ? 'Save Payment Entry' : 'Save Receipt Entry'}
                </button>`
              : ''
          }
        </div>
      </form>
    </div>
  `);

  const amtInput = document.getElementById('pay-entry-amount');
  const previewEl = document.getElementById('pay-after-preview');
  if (amtInput && previewEl) {
    amtInput.addEventListener('input', () => {
      const val = Math.min(Math.max(0, round2(amtInput.value || 0)), pending);
      const nextPaid = round2(alreadyPaid + val);
      const nextLeft = round2(Math.max(0, pending - val));
      previewEl.innerHTML = `
        <span>After this entry · ${isBuying ? 'Total Paid' : 'Total Received'}: <strong class="num">${formatINR(nextPaid)}</strong></span>
        <span>Left: <strong class="num" style="color: ${nextLeft > 0 ? 'var(--pending-pay)' : 'var(--success)'};">${formatINR(nextLeft)}</strong></span>
      `;
    });
  }

  document.querySelectorAll('[data-modal-del-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const payment = existingPayments.find((p) => p.id === btn.dataset.modalDelPay);
      if (!payment || !state) return;
      openConfirmSheet({
        title: `Delete ${isBuying ? 'Payment' : 'Receipt'} Entry`,
        message: `Remove ${formatINR(payment.amount)} (${payment.payment_mode} on ${formatDate(payment.payment_date)}) from ${bill.bill_no}?`,
        confirmLabel: 'Delete entry',
        onConfirm: async () => {
          try {
            await deleteBillPayment(state.businessId, payment, bill);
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

  if (pending > 0) {
    document.getElementById('record-payment-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('pay-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      const fd = new FormData(e.target);

      try {
        await recordBillPayment({
          bill_id: bill.id,
          amount: Number(fd.get('amount')),
          payment_date: fd.get('payment_date'),
          payment_mode: fd.get('payment_mode'),
          note: fd.get('note'),
        });
        closeModal();
        showToast(isBuying ? 'Payment entry added!' : 'Receipt entry added!', 'success');
        await reloadData();
      } catch (err) {
        showToast(err.message || 'Could not record entry.', 'error');
        btn.disabled = false;
        btn.textContent = isBuying ? 'Save Payment Entry' : 'Save Receipt Entry';
      }
    });
  }
}

export function openCreatedBillsSheet({ state, createdBills, flowType, reloadData }) {
  const isBuying = flowType === 'buying';

  openModal(`
    <div class="modal">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${isBuying ? 'Buying' : 'Selling'} Bill${createdBills.length > 1 ? 's' : ''} Created</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <div class="modal-body">
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
          Stock updated. Print or share your created ${createdBills.length > 1 ? 'Kachu & GST bills' : 'bill'} below.
        </p>
        ${createdBills
          .map((b) => {
            const isGst = b.bill_type === 'gst';
            return `
              <div class="dealer-preview-box" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
                <div>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <strong>${escapeHtml(b.bill_no)}</strong>
                    <span class="badge ${isGst ? 'badge-gst' : 'badge-kachu'}">
                      <span class="badge-dot"></span>
                      ${isGst ? 'GST' : 'Kachu'}
                    </span>
                  </div>
                  <div style="font-size: 13px; color: var(--text-secondary); margin-top: 4px;">
                    ${escapeHtml(b.party_name)} · <strong class="num" style="color: var(--text-primary);">${formatINR(b.amount)}</strong>
                  </div>
                </div>
                <div style="display: inline-flex; gap: 8px; flex-wrap: wrap;">
                  <button type="button" class="btn btn-soft btn-sm" data-created-view="${b.id}">${icons.eye(14)}<span>View</span></button>
                  <button type="button" class="btn btn-soft btn-sm" data-created-share="${b.id}">${icons.share(14)}<span>Share ${isGst ? 'GST' : 'Kachu'}</span></button>
                  <button type="button" class="btn btn-accent btn-sm" data-created-print="${b.id}">${icons.printer(14)}<span>Print ${isGst ? 'GST' : 'Kachu'}</span></button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-soft" data-close-modal>Done</button>
      </div>
    </div>
  `);

  document.querySelectorAll('[data-created-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((x) => x.id === btn.dataset.createdView);
      if (bill) openViewBillModal({ state, bill, reloadData });
    });
  });

  document.querySelectorAll('[data-created-print]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((x) => x.id === btn.dataset.createdPrint);
      if (bill) printReport(buildBillInvoiceHtml({ state, bill }));
    });
  });

  document.querySelectorAll('[data-created-share]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = state.data.bills.find((x) => x.id === btn.dataset.createdShare);
      if (bill) {
        const payload = buildBillSharePayload({ state, bill });
        sharePdf({
          filename: `${bill.bill_no}.pdf`,
          ...payload,
        });
      }
    });
  });
}

export function confirmAndDeleteBill({ state, bill, reloadData }) {
  const siblings = bill.batch_id
    ? state.data.bills.filter((b) => b.batch_id === bill.batch_id && b.id !== bill.id)
    : [];

  if (siblings.length === 0) {
    openConfirmSheet({
      title: `Delete ${bill.bill_no}`,
      message: `Delete this ${bill.flow_type} bill (${formatINR(bill.amount)}) and reverse its stock update?`,
      confirmLabel: 'Delete bill',
      onConfirm: async () => {
        try {
          await deleteBillEntry(state.businessId, bill, { deleteWholeBatch: true });
          closeModal();
          showToast('Bill deleted & stock reversed', 'success');
          await reloadData();
        } catch (err) {
          closeModal();
          showToast(err.message || 'Failed to delete bill.', 'error');
        }
      },
    });
    return;
  }

  const siblingNos = siblings.map((s) => s.bill_no).join(', ');
  openModal(`
    <div class="modal" style="max-width: 480px;">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>Delete Split Bill — ${escapeHtml(bill.bill_no)}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <div class="modal-body">
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
          This bill shares stock items with <strong>${escapeHtml(siblingNos)}</strong>. Delete only this bill, or delete the entire order and reverse its stock update?
        </p>
      </div>
      <div class="modal-footer" style="flex-wrap: wrap;">
        <button type="button" class="btn btn-soft" data-close-modal>Cancel</button>
        <button type="button" class="btn btn-soft" id="del-single-bill">Delete only ${escapeHtml(bill.bill_no)}</button>
        <button type="button" class="btn btn-accent" id="del-batch-bill">Delete all &amp; reverse stock</button>
      </div>
    </div>
  `);

  document.getElementById('del-single-bill').addEventListener('click', async () => {
    try {
      await deleteBillEntry(state.businessId, bill, { deleteWholeBatch: false });
      closeModal();
      showToast(`${bill.bill_no} deleted`, 'success');
      await reloadData();
    } catch (err) {
      closeModal();
      showToast(err.message || 'Failed to delete bill.', 'error');
    }
  });

  document.getElementById('del-batch-bill').addEventListener('click', async () => {
    try {
      await deleteBillEntry(state.businessId, bill, { deleteWholeBatch: true });
      closeModal();
      showToast('Order deleted & stock reversed', 'success');
      await reloadData();
    } catch (err) {
      closeModal();
      showToast(err.message || 'Failed to delete order.', 'error');
    }
  });
}

export function openVepariSettlementModal({ state, vepari, flowType, reloadData }) {
  const isBuying = flowType === 'buying';
  const pendingBills = vepari.bills
    .filter((b) => b.flow_type === flowType && Number(b.pending_amount || 0) > 0)
    .sort((a, b) => String(a.bill_date).localeCompare(String(b.bill_date)));

  if (pendingBills.length === 0) {
    showToast(isBuying ? 'No pending bills to pay' : 'No pending bills to receive', 'info');
    return;
  }

  const totalPending = round2(
    pendingBills.reduce((acc, b) => acc + Number(b.pending_amount || 0), 0)
  );

  openModal(`
    <div class="modal">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${isBuying ? 'Pay Money (Give)' : 'Receive Money (Take)'} — ${escapeHtml(vepari.name)}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <form id="vepari-settle-form">
        <div class="modal-body">
          <div class="dealer-preview-box">
            <div><span>Vepari:</span> <strong>${escapeHtml(vepari.name)}</strong></div>
            <div><span>Pending bills:</span> <strong>${pendingBills.length}</strong></div>
            <div style="grid-column: 1 / -1;">
              <span>${isBuying ? 'Total left to give:' : 'Total left to take:'}</span>
              <strong class="num" style="color: ${isBuying ? 'var(--pending-pay)' : 'var(--pending-collect)'};">${formatINR(totalPending)}</strong>
            </div>
          </div>

          <div class="field">
            <label>Apply payment to</label>
            <select class="select" name="target_bill_id" id="vep-target-bill">
              <option value="auto">Auto-apply across oldest pending bills (${formatINR(totalPending)})</option>
              ${pendingBills
                .map(
                  (b) =>
                    `<option value="${b.id}">${escapeHtml(b.bill_no)} · ${
                      b.bill_type === 'gst' ? 'GST' : 'Kachu'
                    } (${formatDate(b.bill_date)}) — Pending ${formatINR(b.pending_amount)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label>Amount (₹) <span class="req">*</span></label>
              <input class="input num" type="number" step="0.01" min="0.01" max="${totalPending}" name="amount" id="vep-settle-amount" value="${totalPending}" required />
            </div>
            <div class="field">
              <label>Date <span class="req">*</span></label>
              <input class="input" type="date" name="payment_date" value="${todayISO()}" required />
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label>Payment Mode</label>
              <select class="select" name="payment_mode">
                ${renderPaymentModeOptions('Cash')}
              </select>
            </div>
            <div class="field">
              <label>Note</label>
              <input class="input" name="note" placeholder="Optional reference / remarks" />
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-soft" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-accent" id="vep-settle-submit">
            ${isBuying ? 'Record Payment' : 'Record Receipt'}
          </button>
        </div>
      </form>
    </div>
  `);

  const targetSel = document.getElementById('vep-target-bill');
  const amtInput = document.getElementById('vep-settle-amount');
  targetSel.addEventListener('change', (e) => {
    if (e.target.value === 'auto') {
      amtInput.max = String(totalPending);
      amtInput.value = String(totalPending);
    } else {
      const b = pendingBills.find((x) => x.id === e.target.value);
      const p = Number(b?.pending_amount || 0);
      amtInput.max = String(p);
      amtInput.value = String(p);
    }
  });

  document.getElementById('vepari-settle-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('vep-settle-submit');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    const fd = new FormData(e.target);

    const targetId = fd.get('target_bill_id');
    let remainingToApply = round2(Number(fd.get('amount')));
    const payDate = fd.get('payment_date');
    const payMode = fd.get('payment_mode');
    const note = fd.get('note');

    try {
      if (targetId === 'auto') {
        for (const b of pendingBills) {
          if (remainingToApply <= 0) break;
          const billPend = round2(Number(b.pending_amount || 0));
          const chunk = round2(Math.min(remainingToApply, billPend));
          if (chunk > 0) {
            await recordBillPayment({
              bill_id: b.id,
              amount: chunk,
              payment_date: payDate,
              payment_mode: payMode,
              note,
            });
            remainingToApply = round2(remainingToApply - chunk);
          }
        }
      } else {
        await recordBillPayment({
          bill_id: targetId,
          amount: remainingToApply,
          payment_date: payDate,
          payment_mode: payMode,
          note,
        });
      }
      closeModal();
      showToast(isBuying ? 'Payment recorded' : 'Receipt recorded', 'success');
      await reloadData();
    } catch (err) {
      showToast(err.message || 'Could not record transaction.', 'error');
      btn.disabled = false;
      btn.textContent = isBuying ? 'Record Payment' : 'Record Receipt';
    }
  });
}

export function openViewBillModal({ state, bill, reloadData = null }) {
  const payments = state.data.payments.filter((p) => p.bill_id === bill.id);
  const isGst = bill.bill_type === 'gst';
  const invoiceHtml = buildBillInvoiceHtml({ state, bill });
  const sibling = bill.batch_id
    ? state.data.bills.find((b) => b.batch_id === bill.batch_id && b.id !== bill.id)
    : null;

  openModal(`
    <div class="modal modal-lg">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <h3>${isGst ? 'GST Bill' : 'Kachu / Paka Bill'} — ${escapeHtml(bill.bill_no)}</h3>
          ${
            sibling
              ? `<button type="button" class="btn btn-soft btn-sm" id="btn-switch-sibling">View ${
                  sibling.bill_type === 'gst' ? 'GST' : 'Kachu'
                } Bill (${escapeHtml(sibling.bill_no)})</button>`
              : ''
          }
        </div>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <div class="modal-body">
        ${invoiceHtml}

        ${
          payments.length && reloadData
            ? `
          <div class="dealer-preview-box" style="display: block; margin-top: 16px;">
            <div style="font-size: 13px; font-weight: 600; margin-bottom: 8px;">Remove a mistaken payment entry</div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              ${payments
                .map(
                  (p) => `
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px;">
                  <span>${formatDate(p.payment_date)} · ${escapeHtml(p.payment_mode)} · <strong class="num">${formatINR(p.amount)}</strong></span>
                  <button type="button" class="btn btn-danger-text btn-sm" data-del-payment="${p.id}">
                    ${icons.trash(14)}
                    <span>Delete</span>
                  </button>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      </div>
      <div class="modal-footer" style="justify-content: space-between; flex-wrap: wrap;">
        <div>
          ${
            reloadData
              ? `<button type="button" class="btn btn-danger-text btn-sm" id="btn-delete-viewed-bill">${icons.trash(15)}<span>Delete bill</span></button>`
              : ''
          }
        </div>
        <div style="display: inline-flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="btn btn-soft" data-close-modal>Close</button>
          <button type="button" class="btn btn-soft" id="btn-share-bill">${icons.share(16)}<span>Share</span></button>
          <button type="button" class="btn btn-accent" id="btn-print-bill">${icons.printer(16)}<span>Print / Save PDF</span></button>
        </div>
      </div>
    </div>
  `);

  document.getElementById('btn-print-bill').addEventListener('click', () => {
    printReport(invoiceHtml);
  });

  const siblingBtn = document.getElementById('btn-switch-sibling');
  if (siblingBtn && sibling) {
    siblingBtn.addEventListener('click', () => {
      openViewBillModal({ state, bill: sibling, reloadData });
    });
  }

  document.getElementById('btn-share-bill').addEventListener('click', () => {
    const payload = buildBillSharePayload({ state, bill });
    sharePdf({
      filename: `${bill.bill_no}.pdf`,
      ...payload,
    });
  });

  const delBillBtn = document.getElementById('btn-delete-viewed-bill');
  if (delBillBtn && reloadData) {
    delBillBtn.addEventListener('click', () => {
      confirmAndDeleteBill({ state, bill, reloadData });
    });
  }

  document.querySelectorAll('[data-del-payment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const payment = payments.find((p) => p.id === btn.dataset.delPayment);
      if (!payment || !reloadData) return;
      openConfirmSheet({
        title: 'Delete Payment Entry',
        message: `Remove ${formatINR(payment.amount)} (${payment.payment_mode}) payment from ${bill.bill_no}?`,
        confirmLabel: 'Delete payment',
        onConfirm: async () => {
          try {
            await deleteBillPayment(state.businessId, payment, bill);
            closeModal();
            showToast('Payment entry deleted', 'success');
            await reloadData();
          } catch (err) {
            closeModal();
            showToast(err.message || 'Failed to delete payment.', 'error');
          }
        },
      });
    });
  });
}
