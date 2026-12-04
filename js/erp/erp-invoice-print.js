/**
 * V-SmartApp by VinnerTECH - Multi-Format Invoice Preview, Print (58mm/80mm/A5/A4), PDF, PNG & WhatsApp Share
 */
window.SPT = window.SPT || {};

window.SPT.ErpInvoicePrint = (() => {
  'use strict';

  const { Utils, ErpStore } = window.SPT;

  function getFormatPageCss(layout) {
    if (layout === '58mm') return '@page { size: 58mm auto; margin: 2mm; } .inv-doc { width: 54mm; font-size: 10px; }';
    if (layout === '80mm') return '@page { size: 80mm auto; margin: 3mm; } .inv-doc { width: 74mm; font-size: 11px; }';
    if (layout === 'a5') return '@page { size: A5 portrait; margin: 8mm; } .inv-doc { width: 100%; max-width: 148mm; font-size: 11.5px; }';
    return '@page { size: A4 portrait; margin: 10mm; } .inv-doc { width: 100%; max-width: 190mm; font-size: 12.5px; }';
  }

  function renderInvoiceHtml(inv, layoutOverride) {
    const layout = layoutOverride || inv.layout || 'a4';
    const isThermal = layout === '58mm' || layout === '80mm';
    const b = inv.businessSnapshot || {};
    const c = inv.customerSnapshot || {};
    const fmt = (n) => ErpStore.formatMoney(n);
    const isBillOfSupply = inv.supplyType === 'NONE';
    const title = isBillOfSupply ? 'BILL OF SUPPLY' : (inv.businessMode === 'restaurant' ? 'ORDER BILL / RECEIPT' : 'TAX INVOICE');
    const m = inv.modeMeta || {};

    const logoHtml = b.logoBase64
      ? `<img src="${b.logoBase64}" alt="Logo" style="max-height:${isThermal ? '42px' : '58px'};max-width:140px;object-fit:contain;display:block;${b.logoPosition === 'center' ? 'margin:0 auto 6px;' : ''}">`
      : '';

    const modeMetaLines = [];
    if (inv.businessMode === 'restaurant') {
      if (m.orderType) modeMetaLines.push(`Order: ${m.orderType}`);
      if (m.tableNo) modeMetaLines.push(`Table: ${m.tableNo}`);
      if (m.tokenNo) modeMetaLines.push(`Token: #${m.tokenNo}`);
    } else if (inv.businessMode === 'service') {
      if (m.jobNumber) modeMetaLines.push(`Job No: ${m.jobNumber}`);
      if (m.technician) modeMetaLines.push(`Technician: ${m.technician}`);
      if (m.warranty) modeMetaLines.push(`Warranty: ${m.warranty}`);
      if (m.complaint) modeMetaLines.push(`Service/Issue: ${m.complaint}`);
    } else if (inv.businessMode === 'pharmacy') {
      if (m.patientName) modeMetaLines.push(`Patient: ${m.patientName}`);
      if (m.doctorName) modeMetaLines.push(`Dr: ${m.doctorName}`);
      if (m.rxNo) modeMetaLines.push(`Rx No: ${m.rxNo}`);
    } else if (inv.businessMode === 'agency') {
      if (m.poNumber) modeMetaLines.push(`PO No: ${m.poNumber}`);
      if (m.projectRef) modeMetaLines.push(`Project: ${m.projectRef}`);
      if (m.dueDate) modeMetaLines.push(`Due Date: ${m.dueDate}`);
    }

    const customLines = (inv.customFieldValues || [])
      .filter((cf) => cf && cf.visible && cf.value)
      .map((cf) => `${cf.label}: ${cf.value}`);

    const addrLine = [b.address, b.city, b.state, b.pincode].filter(Boolean).join(', ');

    return `
      <div class="inv-doc inv-${layout}" style="background:#ffffff;color:#0f172a;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:${isThermal ? '8px' : '18px'};margin:0 auto;border:1px solid #e2e8f0;box-sizing:border-box;">
        <!-- Header -->
        <div style="text-align:${isThermal || b.logoPosition === 'center' ? 'center' : 'left'};border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:8px;${!isThermal && b.logoPosition !== 'center' ? 'display:flex;justify-content:space-between;align-items:flex-start;gap:12px;' : ''}">
          <div>
            ${logoHtml}
            <div style="font-size:${isThermal ? '14px' : '18px'};font-weight:800;letter-spacing:-0.2px;">${Utils.escapeHtml(b.businessName || 'V-SmartApp Business')}</div>
            ${b.tagline ? `<div style="font-size:${isThermal ? '9.5px' : '11px'};color:#475569;">${Utils.escapeHtml(b.tagline)}</div>` : ''}
            ${addrLine ? `<div style="font-size:${isThermal ? '9.5px' : '11px'};color:#334155;margin-top:2px;">${Utils.escapeHtml(addrLine)}</div>` : ''}
            ${b.phone || b.email ? `<div style="font-size:${isThermal ? '9.5px' : '11px'};color:#334155;">${[b.phone ? `Ph: ${b.phone}` : '', b.email].filter(Boolean).join(' | ')}</div>` : ''}
            ${b.gstin ? `<div style="font-size:${isThermal ? '9.5px' : '11px'};font-weight:700;">GSTIN: ${Utils.escapeHtml(b.gstin)}${b.stateCode ? ` (State ${Utils.escapeHtml(b.stateCode)})` : ''}</div>` : ''}
            ${b.fssai ? `<div style="font-size:${isThermal ? '9.5px' : '11px'};">FSSAI: ${Utils.escapeHtml(b.fssai)}</div>` : ''}
          </div>
          <div style="text-align:${isThermal ? 'center' : 'right'};margin-top:${isThermal ? '6px' : '0'};">
            <div style="font-weight:800;font-size:${isThermal ? '12px' : '15px'};color:#4f46e5;">${title}</div>
            <div style="font-weight:700;">#${Utils.escapeHtml(inv.invoiceNumber)}</div>
            <div style="font-size:${isThermal ? '9.5px' : '11px'};color:#475569;">Date: ${Utils.escapeHtml(inv.date)}</div>
            ${inv.status === 'cancelled' ? '<div style="color:#dc2626;font-weight:800;">CANCELLED</div>' : ''}
          </div>
        </div>

        <!-- Customer & Mode Info -->
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;padding-bottom:8px;margin-bottom:8px;border-bottom:1px dashed #cbd5e1;font-size:${isThermal ? '10px' : '11.5px'};">
          <div>
            <strong>Bill To:</strong> ${Utils.escapeHtml(c.name || 'Walk-in Customer')}
            ${c.mobile ? `<div>Ph: ${Utils.escapeHtml(c.mobile)}</div>` : ''}
            ${c.billingAddress ? `<div style="max-width:260px;">${Utils.escapeHtml(c.billingAddress)}</div>` : ''}
            ${c.gstin ? `<div>GSTIN: ${Utils.escapeHtml(c.gstin)}</div>` : ''}
            ${inv.placeOfSupply ? `<div>Place of Supply: ${Utils.escapeHtml(inv.placeOfSupply)}</div>` : ''}
          </div>
          ${(modeMetaLines.length || customLines.length) ? `
            <div style="text-align:${isThermal ? 'left' : 'right'};">
              ${modeMetaLines.map((l) => `<div>${Utils.escapeHtml(l)}</div>`).join('')}
              ${customLines.map((l) => `<div>${Utils.escapeHtml(l)}</div>`).join('')}
            </div>
          ` : ''}
        </div>

        <!-- Items Table -->
        <table style="width:100%;border-collapse:collapse;margin-bottom:8px;font-size:${isThermal ? '9.5px' : '11.5px'};">
          <thead>
            <tr style="background:#f1f5f9;border-top:1px solid #94a3b8;border-bottom:1px solid #94a3b8;">
              <th style="text-align:left;padding:4px 3px;">Item</th>
              ${!isThermal ? '<th style="text-align:left;padding:4px 3px;">HSN/SAC</th>' : ''}
              <th style="text-align:right;padding:4px 3px;">Qty</th>
              <th style="text-align:right;padding:4px 3px;">Rate</th>
              ${!isThermal && !isBillOfSupply ? '<th style="text-align:right;padding:4px 3px;">Tax</th>' : ''}
              <th style="text-align:right;padding:4px 3px;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${(inv.items || []).map((it) => `
              <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:4px 3px;word-break:break-word;">
                  <div style="font-weight:600;">${Utils.escapeHtml(it.name)}</div>
                  ${it.batchNumber ? `<div style="font-size:9px;color:#64748b;">Batch: ${Utils.escapeHtml(it.batchNumber)}${it.expiryDate ? ` | Exp: ${Utils.escapeHtml(it.expiryDate)}` : ''}</div>` : ''}
                  ${it.itemDiscount > 0 ? `<div style="font-size:9px;color:#16a34a;">Disc: -${fmt(it.itemDiscount)}</div>` : ''}
                </td>
                ${!isThermal ? `<td style="padding:4px 3px;">${Utils.escapeHtml(it.hsnSac || '-')}</td>` : ''}
                <td style="text-align:right;padding:4px 3px;white-space:nowrap;">${it.qty} ${Utils.escapeHtml(it.unit || '')}</td>
                <td style="text-align:right;padding:4px 3px;white-space:nowrap;">${fmt(it.unitPrice)}</td>
                ${!isThermal && !isBillOfSupply ? `<td style="text-align:right;padding:4px 3px;white-space:nowrap;">${it.taxRate}% (${fmt(it.taxAmount)})</td>` : ''}
                <td style="text-align:right;padding:4px 3px;font-weight:600;white-space:nowrap;">${fmt(it.lineTotal)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <!-- Totals & Tax Breakdown -->
        <div style="border-top:1px solid #0f172a;padding-top:6px;font-size:${isThermal ? '10px' : '12px'};">
          <div style="display:flex;justify-content:space-between;"><span>Taxable / Subtotal:</span><span>${fmt(inv.taxableValue)}</span></div>
          ${inv.totalDiscount > 0 ? `<div style="display:flex;justify-content:space-between;color:#16a34a;"><span>Total Discount:</span><span>-${fmt(inv.totalDiscount)}</span></div>` : ''}
          ${!isBillOfSupply && inv.cgstTotal > 0 ? `<div style="display:flex;justify-content:space-between;"><span>CGST:</span><span>${fmt(inv.cgstTotal)}</span></div>` : ''}
          ${!isBillOfSupply && inv.sgstTotal > 0 ? `<div style="display:flex;justify-content:space-between;"><span>SGST:</span><span>${fmt(inv.sgstTotal)}</span></div>` : ''}
          ${!isBillOfSupply && inv.igstTotal > 0 ? `<div style="display:flex;justify-content:space-between;"><span>IGST:</span><span>${fmt(inv.igstTotal)}</span></div>` : ''}
          ${inv.roundOff !== 0 ? `<div style="display:flex;justify-content:space-between;"><span>Round Off:</span><span>${inv.roundOff > 0 ? '+' : ''}${fmt(inv.roundOff)}</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;font-size:${isThermal ? '13px' : '15px'};font-weight:800;border-top:1px solid #cbd5e1;margin-top:4px;padding-top:4px;">
            <span>Grand Total:</span><span>${fmt(inv.grandTotal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;margin-top:3px;"><span>Received (${Utils.escapeHtml((inv.paymentsSummary || []).map((p) => p.method).join(', ') || inv.paymentStatus)}):</span><span>${fmt(inv.amountReceived)}</span></div>
          ${inv.pendingBalance > 0 ? `<div style="display:flex;justify-content:space-between;color:#dc2626;font-weight:700;"><span>Balance Due:</span><span>${fmt(inv.pendingBalance)}</span></div>` : ''}
        </div>

        ${(b.upiId || b.bankDetails) && !isThermal ? `
          <div style="margin-top:10px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:10.5px;">
            ${b.upiId ? `<div><strong>UPI ID:</strong> ${Utils.escapeHtml(b.upiId)}</div>` : ''}
            ${b.bankDetails ? `<div><strong>Bank:</strong> ${Utils.escapeHtml(b.bankDetails)}</div>` : ''}
          </div>
        ` : ''}

        <div style="margin-top:10px;padding-top:6px;border-top:1px dashed #cbd5e1;text-align:center;font-size:${isThermal ? '9px' : '10.5px'};color:#64748b;">
          ${b.footerTerms ? `<div>${Utils.escapeHtml(b.footerTerms)}</div>` : ''}
          <div style="margin-top:2px;">Powered by <strong>V-SmartApp by VinnerTECH</strong></div>
        </div>
      </div>
    `;
  }

  function printInvoice(inv, layoutOverride) {
    const layout = layoutOverride || inv.layout || 'a4';
    const win = window.open('', '_blank', 'width=850,height=750');
    if (!win) {
      Utils.showToast('Popup blocked — allow popups to print invoice', 'warning');
      return;
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${Utils.escapeHtml(inv.invoiceNumber)}</title>
      <style>
        body { margin: 0; padding: 10px; background: #fff; }
        ${getFormatPageCss(layout)}
        @media print {
          body { padding: 0; }
          .inv-doc { border: none !important; }
          thead { display: table-header-group; }
          tr { page-break-inside: avoid; }
        }
      </style>
    </head><body>${renderInvoiceHtml(inv, layout)}<script>window.onload=function(){window.print();};</script></body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function printKotTicket(kot) {
    const b = ErpStore.getSettings();
    const win = window.open('', '_blank', 'width=420,height=600');
    if (!win) return Utils.showToast('Popup blocked — allow popups to print KOT', 'warning');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${Utils.escapeHtml(kot.kotNumber)}</title>
      <style>@page { size: 80mm auto; margin: 3mm; } body { font-family: monospace; width: 74mm; margin: 0 auto; padding: 6px; font-size: 12px; }</style>
    </head><body>
      <div style="text-align:center;font-weight:bold;font-size:14px;">KITCHEN ORDER TICKET (KOT)</div>
      <div style="text-align:center;">${Utils.escapeHtml(b.businessName)}</div>
      <hr>
      <div><strong>KOT:</strong> ${Utils.escapeHtml(kot.kotNumber)} | <strong>${Utils.escapeHtml(kot.orderType)}</strong></div>
      <div><strong>Table:</strong> ${Utils.escapeHtml(kot.tableNo)} ${kot.tokenNo ? `| <strong>Token:</strong> #${Utils.escapeHtml(kot.tokenNo)}` : ''}</div>
      <div>Time: ${new Date(kot.createdAt).toLocaleTimeString()}</div>
      <hr>
      ${(kot.items || []).map((i) => `<div style="display:flex;justify-content:space-between;"><span>${Utils.escapeHtml(i.name)}</span><strong>x${i.qty}</strong></div>`).join('')}
      ${kot.instructions ? `<hr><div><strong>Note:</strong> ${Utils.escapeHtml(kot.instructions)}</div>` : ''}
      <hr><div style="text-align:center;font-size:10px;">Status: ${Utils.escapeHtml(kot.status)}</div>
      <script>window.onload=function(){window.print();};</script>
    </body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  async function exportInvoicePng(inv, layout) {
    if (typeof window.html2canvas !== 'function') {
      Utils.showToast('Image export library unavailable offline — use Print instead.', 'warning');
      return;
    }
    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-9999px';
    host.style.top = '0';
    host.style.width = layout === '58mm' ? '260px' : (layout === '80mm' ? '340px' : '760px');
    host.innerHTML = renderInvoiceHtml(inv, layout);
    document.body.appendChild(host);
    try {
      const canvas = await window.html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.invoiceNumber}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      Utils.showToast('Invoice PNG image downloaded', 'success');
    } finally {
      host.remove();
    }
  }

  async function exportInvoicePdf(inv, layout) {
    const jspdfNs = window.jspdf;
    if (!jspdfNs || typeof jspdfNs.jsPDF !== 'function' || typeof window.html2canvas !== 'function') {
      Utils.showToast('PDF library unavailable offline — opening Print-to-PDF fallback.', 'info');
      printInvoice(inv, layout);
      return;
    }
    const fmt = layout === 'a5' ? 'a5' : 'a4';
    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-9999px';
    host.style.width = layout === 'a5' ? '560px' : '790px';
    host.innerHTML = renderInvoiceHtml(inv, layout);
    document.body.appendChild(host);
    try {
      const canvas = await window.html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jspdfNs.jsPDF({ orientation: 'portrait', unit: 'mm', format: fmt });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const imgW = pageW - margin * 2;
      const imgH = (canvas.height * imgW) / canvas.width;
      let heightLeft = imgH;
      let pos = margin;
      pdf.addImage(imgData, 'PNG', margin, pos, imgW, imgH);
      heightLeft -= (pageH - margin * 2);
      while (heightLeft > 0) {
        pos = heightLeft - imgH + margin;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', margin, pos, imgW, imgH);
        heightLeft -= (pageH - margin * 2);
      }
      pdf.save(`${inv.invoiceNumber}.pdf`);
      Utils.showToast('Invoice PDF downloaded', 'success');
    } catch (_) {
      printInvoice(inv, layout);
    } finally {
      host.remove();
    }
  }

  function buildWhatsAppShareUrl(inv, mobileOverride) {
    const b = inv.businessSnapshot || {};
    const c = inv.customerSnapshot || {};
    const fmt = (n) => ErpStore.formatMoney(n);
    const itemsSummary = (inv.items || []).slice(0, 8).map((i) => `• ${i.name} (${i.qty} ${i.unit || ''}) = ${fmt(i.lineTotal)}`).join('\n');
    const msg = [
      `*${b.businessName || 'V-SmartApp'}*`,
      `Invoice: *#${inv.invoiceNumber}* | Date: ${inv.date}`,
      `Customer: ${c.name || 'Customer'}`,
      '',
      itemsSummary,
      (inv.items || []).length > 8 ? `...and ${(inv.items || []).length - 8} more item(s)` : '',
      '',
      `*Grand Total:* ${fmt(inv.grandTotal)}`,
      `*Received:* ${fmt(inv.amountReceived)}`,
      inv.pendingBalance > 0 ? `*Pending Balance:* ${fmt(inv.pendingBalance)}` : '',
      `*Status:* ${inv.paymentStatus}`,
      b.upiId ? `UPI: ${b.upiId}` : ''
    ].filter(Boolean).join('\n');

    const digits = String(mobileOverride || c.mobile || '').replace(/[^\d]/g, '');
    const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
    return `${base}?text=${encodeURIComponent(msg)}`;
  }

  function openInvoicePreviewModal(inv) {
    let modalEl = document.getElementById('erpInvPreviewModal');
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.className = 'modal fade';
      modalEl.id = 'erpInvPreviewModal';
      modalEl.tabIndex = -1;
      modalEl.innerHTML = `
        <div class="modal-dialog modal-xl modal-dialog-scrollable">
          <div class="modal-content rounded-4">
            <div class="modal-header flex-wrap gap-2">
              <h5 class="modal-title fw-bold" id="erpInvModalTitle">Invoice Preview</h5>
              <div class="d-flex flex-wrap align-items-center gap-2 ms-auto">
                <select class="form-select form-select-sm" id="erpPrevLayoutSel" style="width:auto;">
                  <option value="58mm">58mm Thermal</option>
                  <option value="80mm">80mm Thermal</option>
                  <option value="a5">A5 Half-Page</option>
                  <option value="a4">A4 Tax Invoice</option>
                </select>
                <button type="button" class="btn btn-sm btn-primary" id="erpPrevPrintBtn"><i class="bi bi-printer me-1"></i>Print</button>
                <button type="button" class="btn btn-sm btn-outline-danger" id="erpPrevPdfBtn"><i class="bi bi-file-pdf me-1"></i>PDF</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="erpPrevPngBtn"><i class="bi bi-image me-1"></i>PNG</button>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
              </div>
            </div>
            <div class="modal-body bg-body-tertiary">
              <div class="d-flex flex-wrap align-items-center gap-2 mb-3 p-2 rounded-3 bg-body border">
                <span class="small fw-semibold"><i class="bi bi-whatsapp text-success me-1"></i>Send Bill on WhatsApp:</span>
                <input type="text" class="form-control form-control-sm" id="erpPrevWaPhone" placeholder="Mobile with country code (e.g. 919876543210)" style="max-width:260px;">
                <button type="button" class="btn btn-sm btn-success" id="erpPrevWaBtn"><i class="bi bi-whatsapp me-1"></i>Send on WhatsApp</button>
              </div>
              <div id="erpPrevBodyHost"></div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modalEl);
    }

    const layoutSel = modalEl.querySelector('#erpPrevLayoutSel');
    layoutSel.value = inv.layout || ErpStore.getSettings().defaultLayout || 'a4';
    modalEl.querySelector('#erpInvModalTitle').textContent = `Invoice #${inv.invoiceNumber}`;
    modalEl.querySelector('#erpPrevWaPhone').value = inv.customerSnapshot?.mobile || '';

    const renderBody = () => {
      modalEl.querySelector('#erpPrevBodyHost').innerHTML = renderInvoiceHtml(inv, layoutSel.value);
    };
    renderBody();

    layoutSel.onchange = renderBody;
    modalEl.querySelector('#erpPrevPrintBtn').onclick = () => printInvoice(inv, layoutSel.value);
    modalEl.querySelector('#erpPrevPdfBtn').onclick = () => exportInvoicePdf(inv, layoutSel.value);
    modalEl.querySelector('#erpPrevPngBtn').onclick = () => exportInvoicePng(inv, layoutSel.value);
    modalEl.querySelector('#erpPrevWaBtn').onclick = () => {
      const phone = modalEl.querySelector('#erpPrevWaPhone').value;
      window.open(buildWhatsAppShareUrl(inv, phone), '_blank', 'noopener,noreferrer');
    };

    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }

  return {
    renderInvoiceHtml,
    printInvoice,
    printKotTicket,
    exportInvoicePng,
    exportInvoicePdf,
    buildWhatsAppShareUrl,
    openInvoicePreviewModal
  };
})();
