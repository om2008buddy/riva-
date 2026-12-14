import { BUSINESSES } from './config.js';

const logoDataCache = {};

async function loadLogoAsDataUrl(url) {
  if (!url) return null;
  if (logoDataCache[url]) return logoDataCache[url];
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (dataUrl) logoDataCache[url] = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

export function preloadLogos() {
  Object.values(BUSINESSES).forEach((b) => {
    if (b.logoUrl) loadLogoAsDataUrl(b.logoUrl);
  });
}

export function pdfMoney(value) {
  const num = Number(value || 0);
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const hasDecimals = Math.abs(abs % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}Rs. ${formatted}`;
}

export async function generateVectorPdfBlob(spec) {
  const jsPDFCtor = window.jspdf?.jsPDF;
  if (!jsPDFCtor) {
    throw new Error('PDF library is still loading. Please try again.');
  }

  const doc = new jsPDFCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // 1. Letterhead Header
  const logoData = await loadLogoAsDataUrl(spec.logoUrl);
  if (logoData) {
    try {
      doc.addImage(logoData, 'JPEG', margin, y, 14, 14);
    } catch {
      // Continue even if image decode fails
    }
  }

  const textStartX = logoData ? margin + 18 : margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(29, 29, 31);
  doc.text(String(spec.businessName || ''), textStartX, y + 6);

  if (spec.businessTagline) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(110, 110, 115);
    doc.text(String(spec.businessTagline), textStartX, y + 11.5);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(29, 29, 31);
  doc.text(String(spec.title || 'Report'), pageWidth - margin, y + 5, { align: 'right' });

  if (spec.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(110, 110, 115);
    doc.text(String(spec.subtitle), pageWidth - margin, y + 10.5, { align: 'right' });
  }
  if (spec.metaRight) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(110, 110, 115);
    doc.text(String(spec.metaRight), pageWidth - margin, y + 15, { align: 'right' });
  }

  y += 19;
  doc.setDrawColor(215, 215, 220);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // 2. Summary / Party Info Boxes
  if (Array.isArray(spec.infoSections)) {
    for (const section of spec.infoSections) {
      const cols = section.columns || [];
      if (cols.length === 0) continue;

      const colWidth = contentWidth / cols.length;
      let maxLines = 1;
      const wrappedCols = cols.map((col) => {
        const lines = [];
        if (col.heading) {
          lines.push({ text: String(col.heading), bold: true, color: [110, 110, 115], size: 8.5 });
        }
        for (const row of col.rows || []) {
          const split = doc.splitTextToSize(String(row.text || ''), colWidth - 6);
          for (const s of split) {
            lines.push({
              text: s,
              bold: Boolean(row.bold),
              color: row.color || [29, 29, 31],
              size: row.size || 9.5,
            });
          }
        }
        if (lines.length > maxLines) maxLines = lines.length;
        return lines;
      });

      const boxHeight = maxLines * 4.8 + 6;
      if (y + boxHeight > 275) {
        doc.addPage();
        y = 16;
      }

      doc.setFillColor(245, 245, 247);
      doc.roundedRect(margin, y, contentWidth, boxHeight, 2.5, 2.5, 'F');

      wrappedCols.forEach((lines, idx) => {
        const cx = margin + idx * colWidth + 3.5;
        let cy = y + 5.5;
        for (const ln of lines) {
          doc.setFont('helvetica', ln.bold ? 'bold' : 'normal');
          doc.setFontSize(ln.size);
          doc.setTextColor(...ln.color);
          doc.text(ln.text, cx, cy);
          cy += 4.6;
        }
      });

      y += boxHeight + 5;
    }
  }

  // 3. Tables
  if (Array.isArray(spec.tables)) {
    for (const tbl of spec.tables) {
      if (tbl.heading) {
        if (y + 16 > 275) {
          doc.addPage();
          y = 16;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(29, 29, 31);
        doc.text(String(tbl.heading), margin, y + 3);
        y += 6;
      }

      const columnStyles = {};
      if (Array.isArray(tbl.rightAlignCols)) {
        for (const colIdx of tbl.rightAlignCols) {
          columnStyles[colIdx] = { halign: 'right' };
        }
      }

      doc.autoTable({
        startY: y,
        margin: { left: margin, right: margin },
        head: [tbl.head || []],
        body: tbl.body || [],
        theme: 'plain',
        styles: {
          font: 'helvetica',
          fontSize: 9,
          textColor: [29, 29, 31],
          cellPadding: { top: 2.8, right: 3, bottom: 2.8, left: 3 },
          lineColor: [232, 232, 237],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [245, 245, 247],
          textColor: [110, 110, 115],
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        columnStyles,
        didDrawCell: (data) => {
          if (data.section === 'body' || data.section === 'head') {
            doc.setDrawColor(232, 232, 237);
            doc.setLineWidth(0.2);
            doc.line(
              data.cell.x,
              data.cell.y + data.cell.height,
              data.cell.x + data.cell.width,
              data.cell.y + data.cell.height
            );
          }
        },
      });

      y = (doc.lastAutoTable?.finalY || y) + 6;
    }
  }

  // 4. Right-aligned Boxed Totals
  if (Array.isArray(spec.totalsBox) && spec.totalsBox.length > 0) {
    const boxW = 78;
    const boxH = spec.totalsBox.length * 6.2 + 6;
    if (y + boxH > 280) {
      doc.addPage();
      y = 16;
    }

    const bx = pageWidth - margin - boxW;
    doc.setDrawColor(200, 200, 206);
    doc.setLineWidth(0.3);
    doc.roundedRect(bx, y, boxW, boxH, 2.5, 2.5, 'S');

    let ty = y + 6;
    spec.totalsBox.forEach((row, idx) => {
      if (row.dividerAbove && idx > 0) {
        doc.setDrawColor(220, 220, 226);
        doc.line(bx + 3, ty - 4.2, bx + boxW - 3, ty - 4.2);
      }
      doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
      doc.setFontSize(row.bold ? 10 : 9);
      doc.setTextColor(...(row.color || [29, 29, 31]));
      doc.text(String(row.label), bx + 4, ty);
      doc.text(String(row.value), bx + boxW - 4, ty, { align: 'right' });
      ty += 6;
    });
  }

  return doc.output('blob');
}
