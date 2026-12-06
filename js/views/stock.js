import { adjustStockManual } from '../supabase.js';
import { escapeHtml, formatDate, formatINR, formatQty, openModal, closeModal, showToast } from '../utils.js';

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
          return `
            <tr>
              <td style="font-weight: 600; color: var(--bg-sidebar);">${escapeHtml(s.item_name)}</td>
              <td class="text-right num" style="font-weight: 700; color: ${qty <= 0 ? 'var(--crimson)' : qty <= 5 ? 'var(--umber)' : 'var(--emerald)'};">
                ${formatQty(qty)} ${escapeHtml(s.unit || 'pcs')}
              </td>
              <td class="text-right num">${formatINR(s.last_buy_price)}</td>
              <td class="text-right num">${formatINR(s.default_sell_price)}</td>
              <td class="text-right num" style="font-weight: 600;">${formatINR(value)}</td>
              <td>${formatDate(String(s.updated_at || '').slice(0, 10))}</td>
              <td class="text-right">
                <button class="btn btn-outline btn-sm" data-adjust-item="${escapeHtml(s.item_name)}">+ / - Adjust</button>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <h4>No stock items yet</h4>
            <p>Add stock manually or create a Buying Bill — purchased quantities are automatically added here.</p>
          </div>
        </td>
      </tr>
    `;

  const movementHtml = state.data.movements.length
    ? state.data.movements
        .slice(0, 20)
        .map((m) => {
          const delta = Number(m.change_qty || 0);
          const srcLabel =
            m.source_type === 'buying'
              ? '<span class="badge badge-buying">Buying Bill</span>'
              : m.source_type === 'selling'
              ? '<span class="badge badge-selling">Selling Bill</span>'
              : '<span class="badge badge-kachu">Manual</span>';
          return `
            <tr>
              <td>${formatDate(String(m.created_at || '').slice(0, 10))}</td>
              <td style="font-weight: 600;">${escapeHtml(m.item_name)}</td>
              <td>${srcLabel}</td>
              <td class="text-right num" style="font-weight: 700; color: ${delta >= 0 ? 'var(--emerald)' : 'var(--crimson)'};">
                ${delta >= 0 ? '+' : ''}${formatQty(delta)}
              </td>
              <td class="text-right num">${formatINR(m.unit_price)}</td>
              <td style="color: var(--text-secondary);">${escapeHtml(m.note || '—')}</td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="6" style="text-align: center; padding: 24px; color: var(--text-muted);">
          No stock movements recorded yet.
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card highlight-dark">
        <div class="kpi-label">Distinct Stock Items</div>
        <div class="kpi-value num">${state.data.stock.length}</div>
      </div>
      <div class="kpi-card highlight-gold">
        <div class="kpi-label">Total Units Available</div>
        <div class="kpi-value num">${formatQty(totalUnits)}</div>
      </div>
      <div class="kpi-card highlight-emerald">
        <div class="kpi-label">Estimated Stock Value</div>
        <div class="kpi-value emerald num">${formatINR(totalValue)}</div>
      </div>
      <div class="kpi-card highlight-crimson">
        <div class="kpi-label">Low / Zero Stock Alerts (&le; 5)</div>
        <div class="kpi-value crimson num">${lowStockCount}</div>
      </div>
    </div>

    <div class="toolbar">
      <input
        type="search"
        class="input search-box"
        id="stock-search-input"
        placeholder="Search stock item name..."
        value="${escapeHtml(state.stockSearch || '')}"
      />
      <button class="btn btn-accent" id="btn-add-stock">+ Add Stock Manually</button>
    </div>

    <div class="card" style="margin-bottom: 22px;">
      <div class="card-header">
        <h3 class="card-title">Current Inventory (${items.length})</h3>
        <span style="font-size: 12px; color: var(--text-muted);">Auto-updates on Buying (+) and Selling (-) bills</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item Name</th>
              <th class="text-right">Available Qty</th>
              <th class="text-right">Last Buy Price</th>
              <th class="text-right">Last Sell Price</th>
              <th class="text-right">Stock Value</th>
              <th>Last Updated</th>
              <th class="text-right">Action</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Recent Stock Movements</h3>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Item Name</th>
              <th>Source</th>
              <th class="text-right">Qty Change</th>
              <th class="text-right">Unit Price</th>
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

  document.getElementById('btn-add-stock').addEventListener('click', () => {
    openManualStockModal({ state, itemName: '', reloadData });
  });

  container.querySelectorAll('[data-adjust-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openManualStockModal({ state, itemName: btn.dataset.adjustItem, reloadData });
    });
  });
}

function openManualStockModal({ state, itemName = '', reloadData }) {
  const existing = state.data.stock.find(
    (s) => s.item_name.toLowerCase() === itemName.toLowerCase()
  );

  openModal(`
    <div class="modal">
      <div class="modal-header">
        <h3>${existing ? `Adjust Stock: ${escapeHtml(existing.item_name)}` : 'Add Stock Manually'}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">&times;</button>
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
              <label>Quantity to Add (+ or -) <span class="req">*</span></label>
              <input class="input" name="qty_delta" type="number" step="0.01" required placeholder="e.g. 50" />
            </div>
            <div class="field">
              <label>Buy Price / Unit (₹)</label>
              <input class="input" name="buy_price" type="number" step="0.01" min="0" value="${Number(existing?.last_buy_price || 0)}" />
            </div>
            <div class="field">
              <label>Sell Price / Unit (₹)</label>
              <input class="input" name="sell_price" type="number" step="0.01" min="0" value="${Number(existing?.default_sell_price || 0)}" />
            </div>
          </div>

          ${
            existing
              ? `<div style="font-size: 12.5px; color: var(--text-secondary); background: var(--bg-subtle); padding: 10px 12px; border-radius: 8px;">
                  Current available stock: <strong>${formatQty(existing.quantity)} ${escapeHtml(existing.unit)}</strong>. Enter positive qty to add or negative qty (e.g. -5) to reduce.
                </div>`
              : ''
          }

          <div class="field">
            <label>Note</label>
            <input class="input" name="note" placeholder="e.g. Opening stock / Physical count adjustment" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" data-close-modal>Cancel</button>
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
      showToast('Stock updated!', 'success');
      await reloadData();
    } catch (err) {
      showToast(err.message || 'Failed to update stock.', 'error');
      btn.disabled = false;
      btn.textContent = 'Save Stock';
    }
  });
}
