import { icons } from './icons.js';

export function formatINR(value) {
  const num = Number(value || 0);
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatINRHtml(value) {
  const num = Number(value || 0);
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const hasDecimals = Math.abs(abs % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs);
  const [intPart, decPart] = formatted.split('.');
  return `${sign}<span class="curr-sym">₹</span>${intPart}${
    decPart ? `<span class="curr-dec">.${decPart}</span>` : ''
  }`;
}

export function formatQty(value) {
  const num = Number(value || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + (dateStr.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

export function currentMonthISO() {
  return todayISO().slice(0, 7);
}

export function formatMonthLabel(monthKey) {
  if (!monthKey || monthKey === 'all') return 'All months';
  const [y, m] = String(monthKey).split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function matchesMonth(dateStr, selectedMonth) {
  if (!selectedMonth || selectedMonth === 'all') return true;
  return String(dateStr || '').slice(0, 7) === selectedMonth;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4000);
}

export function openModal(html) {
  const root = document.getElementById('modal-root');
  if (!document.body.classList.contains('modal-open')) {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    document.body.dataset.scrollLockY = String(scrollY);
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
    document.body.style.top = `-${scrollY}px`;
  }
  root.innerHTML = `<div class="modal-backdrop" id="active-modal-backdrop">${html}</div>`;
  const backdrop = document.getElementById('active-modal-backdrop');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  root.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  if (document.body.classList.contains('modal-open')) {
    const savedY = Number(document.body.dataset.scrollLockY || 0);
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
    document.body.style.top = '';
    delete document.body.dataset.scrollLockY;
    window.scrollTo(0, savedY);
  }
}

export function openConfirmSheet({ title, message, confirmLabel = 'Delete', onConfirm }) {
  openModal(`
    <div class="modal" style="max-width: 440px;">
      <div class="sheet-handle"></div>
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button class="modal-close" data-close-modal aria-label="Close">${icons.x(16)}</button>
      </div>
      <div class="modal-body">
        <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">${escapeHtml(message)}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-soft" data-close-modal>Cancel</button>
        <button type="button" class="btn btn-accent" id="confirm-sheet-ok">${escapeHtml(confirmLabel)}</button>
      </div>
    </div>
  `);

  document.getElementById('confirm-sheet-ok').addEventListener('click', async () => {
    const btn = document.getElementById('confirm-sheet-ok');
    btn.disabled = true;
    await onConfirm();
  });
}

export function initSegmentedControls(rootEl = document) {
  rootEl.querySelectorAll('.segmented').forEach((seg) => {
    const thumb = seg.querySelector('.segmented-thumb');
    const active = seg.querySelector('.segmented-btn.active');
    if (!thumb || !active) return;

    const positionThumb = (el, immediate = false) => {
      if (immediate) thumb.style.transition = 'none';
      thumb.style.width = `${el.offsetWidth}px`;
      thumb.style.transform = `translateX(${el.offsetLeft}px)`;
      if (immediate) {
        thumb.getBoundingClientRect();
        thumb.style.transition = '';
      }
    };

    positionThumb(active, true);
  });
}

export function animateSegmentedControl(segEl, targetBtn) {
  if (!segEl || !targetBtn) return;
  const thumb = segEl.querySelector('.segmented-thumb');
  if (!thumb) return;
  segEl.querySelectorAll('.segmented-btn').forEach((b) => b.classList.remove('active'));
  targetBtn.classList.add('active');
  thumb.style.width = `${targetBtn.offsetWidth}px`;
  thumb.style.transform = `translateX(${targetBtn.offsetLeft}px)`;
}

export function printReport(html) {
  const printRoot = document.getElementById('print-root');
  if (!printRoot) {
    window.print();
    return;
  }
  printRoot.innerHTML = html;
  const cleanup = () => {
    printRoot.innerHTML = '';
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

export async function shareText({ title, text }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(`${title}\n\n${text}`);
      showToast('Copied summary to clipboard', 'success');
      return;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = `${title}\n\n${text}`;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  showToast('Copied summary to clipboard', 'success');
}

export async function sharePdf({ html, filename = 'document.pdf', title = 'Document', text = '' }) {
  if (typeof window.html2pdf !== 'function') {
    await shareText({ title, text });
    return;
  }

  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;

  const overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:300;overflow:hidden;pointer-events:auto;';

  const host = document.createElement('div');
  host.style.cssText =
    'position:absolute;left:0;top:0;width:794px;min-height:1px;background:#ffffff;color:#1d1d1f;padding:24px;z-index:1;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",Inter,system-ui,sans-serif;';
  host.innerHTML = html;

  const cover = document.createElement('div');
  cover.style.cssText =
    'position:absolute;inset:0;z-index:2;background:rgba(0,0,0,0.45);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;';
  cover.innerHTML =
    '<div style="background:#ffffff;color:#1d1d1f;padding:12px 20px;border-radius:9999px;font-size:14px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,0.18);">Preparing PDF…</div>';

  overlay.appendChild(host);
  overlay.appendChild(cover);
  document.body.appendChild(overlay);

  // Wait two frames so layout, fonts, and inline SVGs paint completely
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );

  try {
    const worker = window
      .html2pdf()
      .set({
        margin: [10, 10, 10, 10],
        filename: safeName,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          scrollX: 0,
          scrollY: 0,
          windowWidth: 794,
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
      })
      .from(host);

    const blob = await worker.outputPdf('blob');
    const pdfFile = new File([blob], safeName, { type: 'application/pdf' });

    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      try {
        await navigator.share({
          files: [pdfFile],
          title,
          text,
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Downloaded ${safeName}`, 'success');
  } catch (err) {
    showToast(err?.message || 'Could not generate PDF, sharing text instead', 'error');
    await shareText({ title, text });
  } finally {
    overlay.remove();
  }
}
