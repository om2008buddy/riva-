import { icons } from '../icons.js';
import { upsertDealer, deleteDealer } from '../supabase.js';
import { buildDealersReport } from '../reportTemplates.js';
import {
  closeModal,
  escapeHtml,
  formatINRHtml,
  matchesMonth,
  openConfirmSheet,
  openModal,
  printReport,
  sharePdf,
  showToast,
} from '../utils.js';

export function renderDealersView({ state, reloadData }) {
  const query = (state.dealerSearch || '').trim().toLowerCase();
  const dealers = state.data.dealers.filter((d) => {
    if (!query) return true;
    return [d.dealer_name, d.firm_name, d.gst_number, d.phone, d.address]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  const dealerStats = {};
  for (const b of state.data.bills) {
    if (!b.dealer_id || !matchesMonth(b.bill_date, state.selectedMonth)) continue;
    if (!dealerStats[b.dealer_id]) {
      dealerStats[b.dealer_id] = { count: 0, total: 0, pending: 0 };
    }
    dealerStats[b.dealer_id].count += 1;
    dealerStats[b.dealer_id].total += Number(b.amount || 0);
    dealerStats[b.dealer_id].pending += Number(b.pending_amount || 0);
  }

  const rowsHtml = dealers.length
    ? dealers
        .map((d) => {
          const st = dealerStats[d.id] || { count: 0, total: 0, pending: 0 };
          return `
            <tr>
              <td>
                <div style="font-weight: 600;">${escapeHtml(d.dealer_name)}</div>
                <div style="font-size: 12px; color: var(--text-secondary);">${st.count} bill${st.count === 1 ? '' : 's'}</div>
              </td>
              <td>${escapeHtml(d.firm_name)}</td>
              <td><span style="font-family: ui-monospace, SFMono-Regular, monospace; font-size: 13px;">${escapeHtml(d.gst_number || '—')}</span></td>
              <td class="num">${escapeHtml(d.phone)}</td>
              <td style="max-width: 240px; color: var(--text-secondary);">${escapeHtml(d.address || '—')}</td>
              <td class="text-right num">${formatINRHtml(st.total)}</td>
              <td class="text-right num" style="font-weight: 600; color: ${st.pending > 0 ? 'var(--pending-pay)' : 'var(--text-secondary)'};">
                ${formatINRHtml(st.pending)}
              </td>
              <td class="text-right">
                <div style="display: inline-flex; gap: 6px;">
                  <button class="btn btn-soft btn-sm" data-edit-dealer="${d.id}">${icons.edit(14)}<span>Edit</span></button>
                  <button class="btn btn-danger-text btn-sm" data-del-dealer="${d.id}" aria-label="Delete">${icons.trash(14)}</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="8">
          <div class="empty-state">
            <div class="empty-state-icon">${icons.users(22)}</div>
            <p>Add your first dealer with firm name, GST number, phone, and address.</p>
            <button class="btn btn-accent btn-sm" id="empty-add-dealer">${icons.plus(15)}<span>Add Dealer</span></button>
          </div>
        </td>
      </tr>
    `;

  const container = document.getElementById('page-content');
  container.innerHTML = `
    <div class="toolbar">
      <div class="search-wrap">
        ${icons.search(16)}
        <input
          type="search"
          class="input"
          id="dealer-search-input"
          placeholder="Search dealer, firm, GST, phone..."
          value="${escapeHtml(state.dealerSearch || '')}"
        />
      </div>
      <button class="btn btn-accent" id="btn-add-dealer">${icons.plus(16)}<span>Add Dealer</span></button>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Dealers directory (${dealers.length})</h3>
        <div style="display: inline-flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-soft btn-sm" id="dealers-print">${icons.printer(14)}<span>Print</span></button>
          <button class="btn btn-soft btn-sm" id="dealers-share">${icons.share(14)}<span>Share</span></button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Dealer name</th>
              <th>Firm name</th>
              <th>GST number</th>
              <th>Phone no.</th>
              <th>Firm address</th>
              <th class="text-right">Total billed</th>
              <th class="text-right">Pending</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('dealer-search-input').addEventListener('input', (e) => {
    state.dealerSearch = e.target.value;
    renderDealersView({ state, reloadData });
    const el = document.getElementById('dealer-search-input');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });

  const openNew = () => openDealerFormModal({ businessId: state.businessId, dealer: null, reloadData });
  document.getElementById('btn-add-dealer').addEventListener('click', openNew);
  const emptyBtn = document.getElementById('empty-add-dealer');
  if (emptyBtn) emptyBtn.addEventListener('click', openNew);

  document.getElementById('dealers-print').addEventListener('click', () => {
    const { html } = buildDealersReport({ state, dealers, dealerStats });
    printReport(html);
  });

  document.getElementById('dealers-share').addEventListener('click', () => {
    const { pdfSpec, filename, share } = buildDealersReport({ state, dealers, dealerStats });
    sharePdf({ pdfSpec, filename, ...share });
  });

  container.querySelectorAll('[data-edit-dealer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dealer = state.data.dealers.find((x) => x.id === btn.dataset.editDealer);
      if (dealer) openDealerFormModal({ businessId: state.businessId, dealer, reloadData });
    });
  });

  container.querySelectorAll('[data-del-dealer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dealer = state.data.dealers.find((x) => x.id === btn.dataset.delDealer);
      if (!dealer) return;
      openConfirmSheet({
        title: 'Delete Dealer',
        message: `Remove "${dealer.dealer_name}" (${dealer.firm_name}) from dealers? Existing bills keep their saved details.`,
        confirmLabel: 'Delete',
        onConfirm: async () => {
          try {
            await deleteDealer(state.businessId, dealer.id);
            closeModal();
            showToast('Dealer deleted.', 'success');
            await reloadData();
          } catch (err) {
            closeModal();
            showToast(err.message || 'Failed to delete dealer.', 'error');
          }
        },
      });
    });
  });
}

export function openDealerFormModal({ businessId, dealer = null, reloadData, onCreated = null }) {
  const isEdit = Boolean(dealer);
  openModal(`
    <div class="modal">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${isEdit ? 'Edit Dealer' : 'Add New Dealer'}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <form id="dealer-form">
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field">
              <label>1. Dealer Name <span class="req">*</span></label>
              <input class="input" name="dealer_name" required placeholder="e.g. Rajeshbhai Patel" value="${escapeHtml(dealer?.dealer_name || '')}" />
            </div>
            <div class="field">
              <label>2. Firm Name <span class="req">*</span></label>
              <input class="input" name="firm_name" required placeholder="e.g. Shree Textile Mills" value="${escapeHtml(dealer?.firm_name || '')}" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label>3. GST Number of Dealer</label>
              <input class="input" name="gst_number" placeholder="e.g. 24AABCU9603R1ZM" value="${escapeHtml(dealer?.gst_number || '')}" style="text-transform: uppercase;" />
            </div>
            <div class="field">
              <label>4. Phone No. <span class="req">*</span></label>
              <input class="input" name="phone" required placeholder="e.g. 9876543210" value="${escapeHtml(dealer?.phone || '')}" />
            </div>
          </div>
          <div class="field">
            <label>5. Firm Address</label>
            <textarea class="textarea" name="address" rows="2" placeholder="Shop / Market / City address">${escapeHtml(dealer?.address || '')}</textarea>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-soft" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-accent" id="dealer-submit-btn">${isEdit ? 'Save Changes' : 'Save Dealer'}</button>
        </div>
      </form>
    </div>
  `);

  document.getElementById('dealer-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('dealer-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    const fd = new FormData(e.target);
    try {
      const saved = await upsertDealer(
        businessId,
        {
          dealer_name: fd.get('dealer_name'),
          firm_name: fd.get('firm_name'),
          gst_number: fd.get('gst_number'),
          phone: fd.get('phone'),
          address: fd.get('address'),
        },
        dealer?.id || null
      );
      closeModal();
      showToast(isEdit ? 'Dealer updated' : 'Dealer added', 'success');
      await reloadData();
      if (onCreated) onCreated(saved);
    } catch (err) {
      showToast(err.message || 'Could not save dealer.', 'error');
      btn.disabled = false;
      btn.textContent = isEdit ? 'Save Changes' : 'Save Dealer';
    }
  });
}
