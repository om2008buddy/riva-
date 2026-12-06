import { BUSINESSES, PAYMENT_MODES } from '../config.js';
import { icons } from '../icons.js';
import { createSplitBill, recordBillPayment } from '../supabase.js';
import { openDealerFormModal } from '../views/dealers.js';
import {
  escapeHtml,
  formatDate,
  formatINR,
  formatQty,
  todayISO,
  round2,
  openModal,
  closeModal,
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

        const count = result?.bills?.length || 1;
        closeModal();
        showToast(
          `${count} ${isBuying ? 'Buying' : 'Selling'} bill${count > 1 ? 's' : ''} created & stock updated!`,
          'success'
        );
        await reloadData();
      } catch (err) {
        showToast(err.message || 'Failed to create bill.', 'error');
        btn.disabled = false;
        btn.textContent = `Create ${isBuying ? 'Buying' : 'Selling'} Bill(s)`;
      }
    });
  }

  renderModal();
}

export function openPaymentModal({ bill, reloadData }) {
  const isBuying = bill.flow_type === 'buying';
  const pending = Number(bill.pending_amount || 0);

  openModal(`
    <div class="modal">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${isBuying ? 'Pay Bill Amount' : 'Collect Pending Payment'} — ${escapeHtml(bill.bill_no)}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <form id="record-payment-form">
        <div class="modal-body">
          <div class="dealer-preview-box">
            <div><span>Party:</span> <strong>${escapeHtml(bill.party_name)}</strong></div>
            <div><span>Bill Type:</span> <strong>${bill.bill_type === 'gst' ? 'GST Bill' : 'Kachu / Paka Bill'}</strong></div>
            <div><span>Bill Amount:</span> <strong class="num">${formatINR(bill.amount)}</strong></div>
            <div><span>Pending:</span> <strong class="num" style="color: var(--pending-pay);">${formatINR(pending)}</strong></div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label>${isBuying ? 'Amount to Pay (₹)' : 'Amount Collected (₹)'} <span class="req">*</span></label>
              <input class="input num" type="number" step="0.01" min="0.01" max="${pending}" name="amount" value="${pending}" required />
            </div>
            <div class="field">
              <label>Payment Date <span class="req">*</span></label>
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
          <button type="submit" class="btn btn-accent" id="pay-submit-btn">
            ${isBuying ? 'Record Payment' : 'Record Collection'}
          </button>
        </div>
      </form>
    </div>
  `);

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
      showToast('Payment recorded!', 'success');
      await reloadData();
    } catch (err) {
      showToast(err.message || 'Could not record payment.', 'error');
      btn.disabled = false;
      btn.textContent = isBuying ? 'Record Payment' : 'Record Collection';
    }
  });
}

export function openViewBillModal({ state, bill }) {
  const biz = BUSINESSES[state.businessId];
  const batch = state.data.batches.find((b) => b.id === bill.batch_id);
  const items = state.data.billItems.filter((it) => it.batch_id === bill.batch_id);
  const payments = state.data.payments.filter((p) => p.bill_id === bill.id);
  const isGst = bill.bill_type === 'gst';

  openModal(`
    <div class="modal modal-lg">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${isGst ? 'GST Bill' : 'Kachu / Paka Bill'} — ${escapeHtml(bill.bill_no)}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <div class="modal-body">
        <div class="invoice-sheet" id="print-area">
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
              ${bill.party_gst ? `<div>GSTIN: ${escapeHtml(bill.party_gst)}</div>` : ''}
              ${bill.party_phone ? `<div>Phone: ${escapeHtml(bill.party_phone)}</div>` : ''}
              ${bill.party_address ? `<div>Address: ${escapeHtml(bill.party_address)}</div>` : ''}
            </div>
            <div>
              <div style="font-size: 12px; color: #6e6e73; font-weight: 500; margin-bottom: 4px;">
                Split summary
              </div>
              ${
                batch
                  ? `
                <div>Combined order total: <strong class="num">${formatINR(batch.total_amount)}</strong></div>
                <div>Kachu portion: <strong class="num">${formatINR(batch.kachu_amount)}</strong></div>
                <div>GST portion: <strong class="num">${formatINR(batch.gst_amount)}</strong></div>
              `
                  : ''
              }
              <div style="margin-top: 4px;">
                Status: <strong>${escapeHtml(bill.status.charAt(0).toUpperCase() + bill.status.slice(1))}</strong>
              </div>
            </div>
          </div>

          <div class="table-wrap" style="border: 0.5px solid rgba(0, 0, 0, 0.14); border-radius: 10px;">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item name</th>
                  <th class="text-right">Qty</th>
                  <th class="text-right">Price / piece</th>
                  <th class="text-right">Order line total</th>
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
                <span>This ${isGst ? 'GST' : 'Kachu'} Bill Amount</span>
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
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-soft" data-close-modal>Close</button>
        <button type="button" class="btn btn-accent" id="btn-print-bill">${icons.printer(16)}<span>Print / Save PDF</span></button>
      </div>
    </div>
  `);

  document.getElementById('btn-print-bill').addEventListener('click', () => {
    window.print();
  });
}
