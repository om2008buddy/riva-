import { icons } from '../icons.js';
import { adjustStockManual, deleteStockItem } from '../supabase.js';
import { buildStockReport } from '../reportTemplates.js';
import {
  closeModal,
  escapeHtml,
  formatDate,
  formatINRHtml,
  formatMonthLabel,
  formatQty,
  matchesMonth,
  openConfirmSheet,
  openModal,
  printReport,
  sharePdf,
  showToast,
} from '../utils.js';

export function renderStockView({ state, reloadData }) {
  const query = (state.stockSearch || '').trim().toLowerCase();
  const items = state.data.stock.filter((s) =>
    !query ? true : s.item_name.toLowerCase().includes(query)
  );

  const totalUnits = state.data.stock.reduce((acc, s) => acc + Number(s.quantity || 0), 0);
  const totalValue = state.data.stock.reduce(
    (acc, s) => acc + Number(s.quantity || 0) * Number(s.last_buy_price || 0),
    0
  );
  const lowStockCount = state.data.stock.filter((s) => Number(s.quantity || 0) <= 5).length;

  const rowsHtml = items.length
    ? items
        .map((s) => {
          const qty = Number(s.quantity || 0);
          const value = qty * Number(s.last_buy_price || 0);
          const qtyColor = qty <= 0 ? 'var(--pending-pay)' : qty <= 5 ? 'var(--umber)' : 'var(--success)';
          return `
            <tr>
              <td style="font-weight: 500;">${escapeHtml(s.item_name)}</td>
              <td class="text-right num" style="font-weight: 600; color: ${qtyColor};">
                ${formatQty(qty)} ${escapeHtml(s.unit || 'pcs')}
              </td>
              <td class="text-right num">${formatINRHtml(s.last_buy_price)}</td>
              <td class="text-right num">${formatINRHtml(s.default_sell_price)}</td>
              <td class="text-right num" style="font-weight: 600;">${formatINRHtml(value)}</td>
              <td style="color: var(--text-secondary);">${formatDate(String(s.updated_at || '').slice(0, 10))}</td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-adjust-item="${escapeHtml(s.item_name)}">
                    ${icons.sliders(14)}
                    <span>Adjust</span>
                  </button>
                  <button class="btn btn-danger-text btn-sm" data-del-stock="${s.id}" aria-label="Delete stock item">${icons.trash(14)}</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <div class="empty-state-icon">${icons.package(22)}</div>
            <p>Add stock manually or create a Buying bill to populate inventory.</p>
            <button class="btn btn-accent btn-sm" id="empty-add-stock">${icons.plus(15)}<span>Add Stock</span></button>
          </div>
        </td>
      </tr>
    `;

  const monthMovements = state.data.movements.filter((m) =>
    matchesMonth(String(m.created_at || '').slice(0, 10), state.selectedMonth)
  );

  const movementHtml = monthMovements.length
    ? monthMovements
        .slice(0, 30)
        .map((m) => {
          const delta = Number(m.change_qty || 0);
          const srcLabel =
            m.source_type === 'buying'
              ? '<span class="badge badge-buying"><span class="badge-dot"></span>Buying</span>'
              : m.source_type === 'selling'
              ? '<span class="badge badge-selling"><span class="badge-dot"></span>Selling</span>'
              : '<span class="badge badge-kachu"><span class="badge-dot"></span>Manual</span>';
          return `
            <tr>
              <td style="color: var(--text-secondary);">${formatDate(String(m.created_at || '').slice(0, 10))}</td>
              <td style="font-weight: 600;">${escapeHtml(m.item_name)}</td>
              <td>${srcLabel}</td>
              <td class="text-right num" style="font-weight: 600; color: ${delta >= 0 ? 'var(--success)' : 'var(--pending-pay)'};">
                ${delta >= 0 ? '+' : ''}${formatQty(delta)}
              </td>
              <td class="text-right num">${formatINRHtml(m.unit_price)}</td>
              <td style="color: var(--text-secondary);">${escapeHtml(m.note || '—')}</td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="6">
          <div class="empty-state" style="padding: 32px 16px;">
            <p>No stock movements recorded yet.</p>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <section class="group-card" style="margin-bottom: 24px;">
      <div class="group-card-head">
        <h2 class="group-card-title">Inventory summary</h2>
        <span class="group-card-meta">${state.data.stock.length} items</span>
      </div>
      <div class="metrics-row cols-4">
        <div class="metric-cell">
          <span class="metric-label">Stock items</span>
          <div class="metric-val">${state.data.stock.length}</div>
        </div>
        <div class="metric-cell">
          <span class="metric-label">Units available</span>
          <div class="metric-val">${formatQty(totalUnits)}</div>
        </div>
        <div class="metric-cell">
          <span class="metric-label">Stock valuation</span>
          <div class="metric-val">${formatINRHtml(totalValue)}</div>
        </div>
        <div class="metric-cell">
          <span class="metric-label">Low stock (&le; 5)</span>
          <div class="metric-val ${lowStockCount > 0 ? 'pay-pending' : ''}">${lowStockCount}</div>
        </div>
      </div>
    </section>

    <div class="toolbar">
      <div class="search-wrap">
        ${icons.search(16)}
        <input
          type="search"
          class="input"
          id="stock-search-input"
          placeholder="Search stock item name..."
          value="${escapeHtml(state.stockSearch || '')}"
        />
      </div>
      <button class="btn btn-accent" id="btn-add-stock">${icons.plus(16)}<span>Add stock manually</span></button>
    </div>

    <div class="card" style="margin-bottom: 24px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">Current inventory (${items.length})</h3>
          <span style="font-size: 13px; color: var(--text-secondary);">Auto-updates on Buying (+) and Selling (-) bills</span>
        </div>
        <div style="display: inline-flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-soft btn-sm" id="stock-print">${icons.printer(14)}<span>Print</span></button>
          <button class="btn btn-soft btn-sm" id="stock-share">${icons.share(14)}<span>Share</span></button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item name</th>
              <th class="text-right">Available qty</th>
              <th class="text-right">Last buy price</th>
              <th class="text-right">Last sell price</th>
              <th class="text-right">Stock value</th>
              <th>Updated</th>
              <th class="text-right">Action</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Recent stock movements (${monthMovements.length})</h3>
          <span style="font-size: 13px; color: var(--text-secondary);">${escapeHtml(formatMonthLabel(state.selectedMonth))}</span>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Item name</th>
              <th>Source</th>
              <th class="text-right">Qty change</th>
              <th class="text-right">Unit price</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>${movementHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('stock-search-input').addEventListener('input', (e) => {
    state.stockSearch = e.target.value;
    renderStockView({ state, reloadData });
    const el = document.getElementById('stock-search-input');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  const openAdd = () => openManualStockModal({ state, itemName: '', reloadData });
  document.getElementById('btn-add-stock').addEventListener('click', openAdd);
  const emptyBtn = document.getElementById('empty-add-stock');
  if (emptyBtn) emptyBtn.addEventListener('click', openAdd);

  document.getElementById('stock-print').addEventListener('click', () => {
    const { html } = buildStockReport({ state, items });
    printReport(html);
  });

  document.getElementById('stock-share').addEventListener('click', () => {
    const { pdfSpec, filename, share } = buildStockReport({ state, items });
    sharePdf({ pdfSpec, filename, ...share });
  });

  container.querySelectorAll('[data-adjust-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openManualStockModal({ state, itemName: btn.dataset.adjustItem, reloadData });
    });
  });

  container.querySelectorAll('[data-del-stock]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = state.data.stock.find((s) => s.id === btn.dataset.delStock);
      if (!item) return;
      openConfirmSheet({
        title: 'Delete Stock Item',
        message: `Remove "${item.item_name}" (${formatQty(item.quantity)} ${item.unit || 'pcs'}) and its stock movement history?`,
        confirmLabel: 'Delete',
        onConfirm: async () => {
          try {
            await deleteStockItem(state.businessId, item.id);
            closeModal();
            showToast('Stock item deleted', 'success');
            await reloadData();
          } catch (err) {
            closeModal();
            showToast(err.message || 'Failed to delete stock item.', 'error');
          }
        },
      });
    });
  });
}

function openManualStockModal({ state, itemName = '', reloadData }) {
  const existing = state.data.stock.find(
    (s) => s.item_name.toLowerCase() === itemName.toLowerCase()
  );

  openModal(`
    <div class="modal">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${existing ? `Adjust Stock: ${escapeHtml(existing.item_name)}` : 'Add Stock Manually'}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <form id="manual-stock-form">
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field">
              <label>Item Name <span class="req">*</span></label>
              <input
                class="input"
                name="item_name"
                required
                list="stock-datalist"
                placeholder="e.g. Velvet Fancy Lace"
                value="${escapeHtml(existing ? existing.item_name : itemName)}"
              />
              <datalist id="stock-datalist">
                ${state.data.stock.map((s) => `<option value="${escapeHtml(s.item_name)}"></option>`).join('')}
              </datalist>
            </div>
            <div class="field">
              <label>Unit</label>
              <input class="input" name="unit" placeholder="pcs / meter / roll" value="${escapeHtml(existing?.unit || 'pcs')}" />
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label>Qty Change (+ or -) <span class="req">*</span></label>
              <input class="input num" name="qty_delta" type="number" step="0.01" required placeholder="e.g. 50" />
            </div>
            <div class="field">
              <label>Buy Price / Unit (₹)</label>
              <input class="input num" name="buy_price" type="number" step="0.01" min="0" value="${Number(existing?.last_buy_price || 0)}" />
            </div>
            <div class="field">
              <label>Sell Price / Unit (₹)</label>
              <input class="input num" name="sell_price" type="number" step="0.01" min="0" value="${Number(existing?.default_sell_price || 0)}" />
            </div>
          </div>

          ${
            existing
              ? `<div class="dealer-preview-box">
                  <div style="grid-column: 1 / -1;">
                    <span>Current available:</span> <strong>${formatQty(existing.quantity)} ${escapeHtml(existing.unit)}</strong>. Enter positive qty to add or negative (e.g. -5) to reduce.
                  </div>
                </div>`
              : ''
          }

          <div class="field">
            <label>Note</label>
            <input class="input" name="note" placeholder="e.g. Opening stock / Physical count adjustment" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-soft" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-accent" id="stock-submit-btn">Save Stock</button>
        </div>
      </form>
    </div>
  `);

  document.getElementById('manual-stock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('stock-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    const fd = new FormData(e.target);
    try {
      await adjustStockManual(state.businessId, {
        item_name: fd.get('item_name'),
        unit: fd.get('unit'),
        qty_delta: Number(fd.get('qty_delta')),
        buy_price: Number(fd.get('buy_price') || 0),
        sell_price: Number(fd.get('sell_price') || 0),
        note: fd.get('note') || 'Manual stock entry',
      });
      closeModal();
      showToast('Stock updated', 'success');
      await reloadData();
    } catch (err) {
      showToast(err.message || 'Failed to update stock.', 'error');
      btn.disabled = false;
      btn.textContent = 'Save Stock';
    }
  });
}
