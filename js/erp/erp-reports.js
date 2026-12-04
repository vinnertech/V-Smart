/**
 * V-SmartApp by VinnerTECH - ERP Dashboard KPIs, Sales, GST, Payment, Inventory & Khata Reports
 */
window.SPT = window.SPT || {};

window.SPT.ErpReports = (() => {
  'use strict';

  const { Utils, ErpStore, ErpTax } = window.SPT;

  function getActiveInvoices() {
    return ErpStore.getInvoices().filter((i) => i.status !== 'cancelled');
  }

  function computeDashboardKpis() {
    const today = new Date().toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);
    const invs = getActiveInvoices();
    const pays = ErpStore.getPayments();
    const prods = ErpStore.getProducts();
    const custs = ErpStore.getCustomers();
    const exps = ErpStore.getExpenses();

    let todayRev = 0, monthRev = 0, totalSales = 0, totalGst = 0, pendingCredit = 0;
    const itemTotals = new Map();

    for (const inv of invs) {
      const gt = Number(inv.grandTotal) || 0;
      totalSales += gt;
      totalGst += Number(inv.taxTotal) || 0;
      pendingCredit += Number(inv.pendingBalance) || 0;
      if (inv.date === today) todayRev += gt;
      if (String(inv.date || '').startsWith(monthPrefix)) monthRev += gt;

      for (const it of inv.items || []) {
        const key = it.name || 'Item';
        const prev = itemTotals.get(key) || { name: key, qty: 0, revenue: 0 };
        prev.qty += Number(it.qty) || 0;
        prev.revenue += Number(it.lineTotal) || 0;
        itemTotals.set(key, prev);
      }
    }

    let cashRec = 0, upiRec = 0, cardRec = 0;
    for (const p of pays) {
      const m = String(p.method || '').toLowerCase();
      const a = Number(p.amount) || 0;
      if (m === 'cash') cashRec += a;
      else if (m === 'upi') upiRec += a;
      else if (m === 'card') cardRec += a;
    }

    const lowStockProducts = prods.filter((p) => p.active !== false && p.trackStock && Number(p.currentStock) <= Number(p.minStock || 0));
    const totalOutstanding = custs.reduce((s, c) => s + (Number(c.outstandingBalance) || 0), 0);
    const totalExpenses = exps.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const topSelling = Array.from(itemTotals.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6);

    return {
      todayRev: ErpTax.round2(todayRev),
      monthRev: ErpTax.round2(monthRev),
      totalSales: ErpTax.round2(totalSales),
      totalGst: ErpTax.round2(totalGst),
      cashRec: ErpTax.round2(cashRec),
      upiRec: ErpTax.round2(upiRec),
      cardRec: ErpTax.round2(cardRec),
      pendingCredit: ErpTax.round2(pendingCredit),
      totalOutstanding: ErpTax.round2(totalOutstanding),
      totalExpenses: ErpTax.round2(totalExpenses),
      lowStockProducts,
      topSelling,
      invoiceCount: invs.length
    };
  }

  function renderDashboardHtml() {
    const k = computeDashboardKpis();
    const fmt = (n) => ErpStore.formatMoney(n);
    const s = ErpStore.getSettings();
    const modeMeta = ErpStore.BUSINESS_MODES[s.businessMode] || ErpStore.BUSINESS_MODES.retail;

    const cards = [
      { label: "Today's Revenue", val: fmt(k.todayRev), icon: 'bi-currency-rupee', color: 'primary' },
      { label: 'Monthly Revenue', val: fmt(k.monthRev), icon: 'bi-calendar-check', color: 'success' },
      { label: 'Total Sales', val: `${fmt(k.totalSales)} (${k.invoiceCount})`, icon: 'bi-receipt', color: 'info' },
      { label: 'Total GST', val: fmt(k.totalGst), icon: 'bi-percent', color: 'warning' },
      { label: 'Cash Received', val: fmt(k.cashRec), icon: 'bi-cash-stack', color: 'success' },
      { label: 'UPI Received', val: fmt(k.upiRec), icon: 'bi-qr-code-scan', color: 'primary' },
      { label: 'Card Payments', val: fmt(k.cardRec), icon: 'bi-credit-card', color: 'info' },
      { label: 'Pending Udhaar', val: fmt(k.totalOutstanding || k.pendingCredit), icon: 'bi-exclamation-circle', color: 'danger' },
      { label: 'Total Expenses', val: fmt(k.totalExpenses), icon: 'bi-wallet2', color: 'secondary' },
      { label: 'Low Stock Items', val: String(k.lowStockProducts.length), icon: 'bi-box-seam', color: 'warning' }
    ];

    return `
      <div class="spt-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="d-flex align-items-center gap-3">
          <span class="spt-stat-icon bg-primary-subtle text-primary"><i class="bi ${modeMeta.icon}"></i></span>
          <div>
            <div class="fw-bold">${Utils.escapeHtml(s.businessName)} <span class="badge bg-primary-subtle text-primary ms-1">${Utils.escapeHtml(modeMeta.label)}</span></div>
            <div class="small text-muted">${Utils.escapeHtml(modeMeta.desc)}</div>
          </div>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-primary btn-sm" data-erp-go="pos"><i class="bi bi-cart-plus me-1"></i>POS Billing</button>
          <button type="button" class="btn btn-outline-primary btn-sm" data-erp-go="new-sale"><i class="bi bi-file-earmark-plus me-1"></i>New Invoice</button>
          <button type="button" class="btn btn-outline-secondary btn-sm" data-erp-go="settings"><i class="bi bi-sliders me-1"></i>Switch Mode</button>
        </div>
      </div>

      <div class="row g-2 mb-3">
        ${cards.map((c) => `
          <div class="col-6 col-md-4 col-xl-3">
            <div class="spt-card p-3 h-100">
              <div class="d-flex align-items-center gap-2 mb-1">
                <i class="bi ${c.icon} text-${c.color}"></i>
                <span class="small text-muted">${c.label}</span>
              </div>
              <div class="fw-bold fs-6 text-truncate">${Utils.escapeHtml(c.val)}</div>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-trophy text-warning me-1"></i>Top Selling Items</h6>
            ${k.topSelling.length === 0 ? '<div class="small text-muted">No sales recorded yet.</div>' : `
              <div class="table-responsive">
                <table class="table table-sm mb-0 small">
                  <thead><tr><th>Item</th><th class="text-end">Qty</th><th class="text-end">Revenue</th></tr></thead>
                  <tbody>${k.topSelling.map((t) => `<tr><td>${Utils.escapeHtml(t.name)}</td><td class="text-end">${ErpTax.round2(t.qty)}</td><td class="text-end fw-semibold">${fmt(t.revenue)}</td></tr>`).join('')}</tbody>
                </table>
              </div>
            `}
          </div>
        </div>
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-exclamation-triangle text-danger me-1"></i>Low Stock Alerts</h6>
            ${k.lowStockProducts.length === 0 ? '<div class="small text-success">All tracked products are above minimum stock levels.</div>' : `
              <div class="table-responsive">
                <table class="table table-sm mb-0 small">
                  <thead><tr><th>Product</th><th class="text-end">Stock</th><th class="text-end">Min</th></tr></thead>
                  <tbody>${k.lowStockProducts.slice(0, 8).map((p) => `<tr><td>${Utils.escapeHtml(p.name)}</td><td class="text-end text-danger fw-bold">${p.currentStock} ${Utils.escapeHtml(p.unit)}</td><td class="text-end">${p.minStock}</td></tr>`).join('')}</tbody>
                </table>
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  function filterInvoices({ fromDate = '', toDate = '', invoiceNo = '', customerId = '', mode = '', method = '', status = '' }) {
    return getActiveInvoices().filter((inv) => {
      if (fromDate && inv.date < fromDate) return false;
      if (toDate && inv.date > toDate) return false;
      if (invoiceNo && !String(inv.invoiceNumber).toLowerCase().includes(invoiceNo.toLowerCase())) return false;
      if (customerId && inv.customerId !== customerId) return false;
      if (mode && inv.businessMode !== mode) return false;
      if (status && inv.paymentStatus !== status) return false;
      if (method && !(inv.paymentsSummary || []).some((p) => p.method === method)) return false;
      return true;
    });
  }

  function buildGstSummary(invs) {
    const byRate = new Map();
    const byHsn = new Map();
    const byPos = new Map();

    for (const inv of invs) {
      const pos = inv.placeOfSupply || 'Local';
      const pEntry = byPos.get(pos) || { pos, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 };
      pEntry.taxable += Number(inv.taxableValue) || 0;
      pEntry.cgst += Number(inv.cgstTotal) || 0;
      pEntry.sgst += Number(inv.sgstTotal) || 0;
      pEntry.igst += Number(inv.igstTotal) || 0;
      pEntry.totalTax += Number(inv.taxTotal) || 0;
      byPos.set(pos, pEntry);

      for (const it of inv.items || []) {
        const rKey = `${it.taxRate || 0}%`;
        const rEntry = byRate.get(rKey) || { rate: rKey, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 };
        rEntry.taxable += Number(it.taxableValue) || 0;
        rEntry.cgst += Number(it.cgst) || 0;
        rEntry.sgst += Number(it.sgst) || 0;
        rEntry.igst += Number(it.igst) || 0;
        rEntry.tax += Number(it.taxAmount) || 0;
        byRate.set(rKey, rEntry);

        const hKey = it.hsnSac || 'NA';
        const hEntry = byHsn.get(hKey) || { hsn: hKey, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 };
        hEntry.qty += Number(it.qty) || 0;
        hEntry.taxable += Number(it.taxableValue) || 0;
        hEntry.cgst += Number(it.cgst) || 0;
        hEntry.sgst += Number(it.sgst) || 0;
        hEntry.igst += Number(it.igst) || 0;
        hEntry.tax += Number(it.taxAmount) || 0;
        byHsn.set(hKey, hEntry);
      }
    }

    return {
      byRate: Array.from(byRate.values()),
      byHsn: Array.from(byHsn.values()),
      byPos: Array.from(byPos.values())
    };
  }

  function exportSalesCsv(invs) {
    const headers = ['Invoice #', 'Date', 'Customer', 'Mode', 'Taxable', 'Discount', 'CGST', 'SGST', 'IGST', 'Grand Total', 'Received', 'Pending', 'Status'];
    const rows = invs.map((i) => [
      i.invoiceNumber, i.date, i.customerSnapshot?.name || '', i.businessMode,
      i.taxableValue, i.totalDiscount, i.cgstTotal, i.sgstTotal, i.igstTotal,
      i.grandTotal, i.amountReceived, i.pendingBalance, i.paymentStatus
    ]);
    Utils.downloadFile('vsmart-sales-report.csv', `\uFEFF${Utils.toCsv(headers, rows)}`, 'text/csv;charset=utf-8');
    Utils.showToast('Sales report CSV exported', 'success');
  }

  function exportGstr1Csv(invs) {
    // GSTR-1-oriented invoice summary CSV (reference format; validate against GST portal schema before filing)
    const headers = ['Invoice Number', 'Invoice Date', 'Customer Name', 'Customer GSTIN', 'Place of Supply', 'Supply Type', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Invoice Value'];
    const rows = invs.map((i) => [
      i.invoiceNumber, i.date, i.customerSnapshot?.name || '', i.customerSnapshot?.gstin || '',
      i.placeOfSupply || '', i.supplyType, i.taxableValue, i.cgstTotal, i.sgstTotal, i.igstTotal, i.taxTotal, i.grandTotal
    ]);
    Utils.downloadFile('vsmart-gstr1-oriented-report.csv', `\uFEFF${Utils.toCsv(headers, rows)}`, 'text/csv;charset=utf-8');
    Utils.showToast('GSTR-1-oriented CSV exported (verify against GST portal rules before filing)', 'info');
  }

  return {
    computeDashboardKpis,
    renderDashboardHtml,
    filterInvoices,
    buildGstSummary,
    exportSalesCsv,
    exportGstr1Csv
  };
})();
