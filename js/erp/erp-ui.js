/**
 * V-SmartApp by VinnerTECH - Universal Multi-Business Billing, POS & Inventory ERP UI
 */
window.SPT = window.SPT || {};

window.SPT.ErpUi = (() => {
  'use strict';

  const { Utils, ErpStore, ErpPos, ErpReports, ErpInvoicePrint, ErpCsv, ErpUnits, ErpBarcode } = window.SPT;

  let activeSection = 'dashboard';
  let editingProductId = '';
  let prefillBarcode = '';
  let draftVariations = [];
  let editingCustomerId = '';
  let editingSupplierId = '';
  let csvImportState = null;
  let reportFilters = { fromDate: '', toDate: '', invoiceNo: '', customerId: '', mode: '', method: '', status: '' };

  function getNavSections() {
    const mode = ErpStore.getSettings().businessMode || 'retail';
    const base = [
      { id: 'dashboard', label: 'Overview', icon: 'bi-speedometer2' },
      { id: 'pos', label: 'POS Billing', icon: 'bi-cart-check-fill' },
      { id: 'new-sale', label: 'Create Invoice', icon: 'bi-file-earmark-plus' },
      ...(mode === 'restaurant' ? [{ id: 'kots', label: 'KOT Orders', icon: 'bi-cup-hot' }] : []),
      ...(mode === 'service' ? [{ id: 'jobs', label: 'Service Jobs', icon: 'bi-wrench-adjustable' }] : []),
      { id: 'invoices', label: 'Invoice History', icon: 'bi-receipt-cutoff' },
      { id: 'quotations', label: 'Quotations / Estimates', icon: 'bi-file-earmark-text' },
      { id: 'returns', label: 'Returns (CN/DN)', icon: 'bi-arrow-return-left' },
      { id: 'products', label: 'Products & Services', icon: 'bi-box-seam' },
      { id: 'barcodes', label: 'Barcode Labels', icon: 'bi-upc-scan' },
      { id: 'categories', label: 'Categories', icon: 'bi-tags' },
      { id: 'inventory', label: 'Inventory', icon: 'bi-boxes' },
      { id: 'customers', label: 'Customers', icon: 'bi-people' },
      { id: 'suppliers', label: 'Suppliers', icon: 'bi-truck' },
      { id: 'purchases', label: 'Purchases', icon: 'bi-bag-plus' },
      { id: 'expenses', label: 'Expenses', icon: 'bi-wallet2' },
      { id: 'khata', label: 'Credit / Khata', icon: 'bi-journal-check' },
      { id: 'accounting', label: 'Accounting & Books', icon: 'bi-bank' },
      { id: 'sales-reports', label: 'Sales Reports', icon: 'bi-bar-chart' },
      { id: 'gst-reports', label: 'GST Reports', icon: 'bi-percent' },
      { id: 'payment-reports', label: 'Payment Reports', icon: 'bi-credit-card' },
      { id: 'settings', label: 'Business Settings', icon: 'bi-building-gear' },
      { id: 'invoice-settings', label: 'Invoice Settings', icon: 'bi-sliders' },
      { id: 'import-export', label: 'Import / Export', icon: 'bi-file-earmark-spreadsheet' },
      { id: 'more', label: 'More', icon: 'bi-grid' }
    ];
    return base;
  }

  function renderVyaparHome(body) {
    const s = ErpStore.getSettings();
    const kpis = ErpReports.computeDashboardKpis();
    const fmt = (n) => ErpStore.formatMoney(n);
    const Acc = window.SPT.ErpAccounting;
    const cb = Acc ? Acc.getCashBankSummary() : { cash: 0, bank: 0, upi: 0 };
    const cashBankTotal = ErpTax.round2((cb.cash || 0) + (cb.bank || 0) + (cb.upi || 0));

    // Recent transactions feed across Invoices, Payments, Purchases, Expenses
    const feed = [
      ...ErpStore.getInvoices().slice(0, 12).map((i) => ({
        id: i.id,
        kind: 'invoice',
        title: i.customerSnapshot?.name || 'Walk-in Customer',
        sub: `SALE • ${i.invoiceNumber} • ${i.date}`,
        amount: i.grandTotal,
        badge: i.paymentStatus || 'Paid',
        badgeCls: i.pendingBalance > 0 ? 'bg-warning-subtle text-warning' : 'bg-success-subtle text-success',
        pending: i.pendingBalance || 0,
        createdAt: i.createdAt || 0
      })),
      ...ErpStore.getPayments().slice(0, 8).map((p) => ({
        id: p.id,
        kind: 'payment',
        title: p.customerName || 'Customer',
        sub: `PAYMENT IN (${p.method}) • ${p.date}`,
        amount: p.amount,
        badge: 'Received',
        badgeCls: 'bg-info-subtle text-info',
        pending: 0,
        createdAt: p.createdAt || 0
      })),
      ...ErpStore.getPurchases().slice(0, 8).map((p) => ({
        id: p.id,
        kind: 'purchase',
        title: p.supplierName || 'Supplier',
        sub: `PURCHASE • ${p.billNumber || p.purchaseNumber} • ${p.date}`,
        amount: p.grandTotal,
        badge: 'Purchase',
        badgeCls: 'bg-secondary-subtle text-secondary',
        pending: 0,
        createdAt: p.createdAt || 0
      })),
      ...ErpStore.getExpenses().slice(0, 6).map((e) => ({
        id: e.id,
        kind: 'expense',
        title: e.category || 'Expense',
        sub: `EXPENSE (${e.paymentMethod || 'Cash'}) • ${e.date}`,
        amount: e.amount,
        badge: 'Expense',
        badgeCls: 'bg-danger-subtle text-danger',
        pending: 0,
        createdAt: e.createdAt || 0
      }))
    ].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 15);

    body.innerHTML = `
      <!-- Vyapar 2x2 KPI Summary -->
      <div class="row g-2 mb-3">
        <div class="col-6 col-lg-3">
          <div class="spt-vyapar-kpi" style="border-left-color:#16a34a;" data-erp-go="khata">
            <div class="small text-muted">You'll Get (Receivable)</div>
            <div class="fs-5 fw-bold text-success">${fmt(kpis.totalReceivable || 0)}</div>
          </div>
        </div>
        <div class="col-6 col-lg-3">
          <div class="spt-vyapar-kpi" style="border-left-color:#dc2626;" data-erp-go="suppliers">
            <div class="small text-muted">You'll Pay (Payable)</div>
            <div class="fs-5 fw-bold text-danger">${fmt(kpis.totalPayable || 0)}</div>
          </div>
        </div>
        <div class="col-6 col-lg-3">
          <div class="spt-vyapar-kpi" style="border-left-color:#2563eb;" data-erp-go="sales-reports">
            <div class="small text-muted">This Month Sale</div>
            <div class="fs-5 fw-bold text-primary">${fmt(kpis.monthSales || 0)}</div>
          </div>
        </div>
        <div class="col-6 col-lg-3">
          <div class="spt-vyapar-kpi" style="border-left-color:#0d9488;" data-erp-go="accounting">
            <div class="small text-muted">Cash &amp; Bank</div>
            <div class="fs-5 fw-bold text-info">${fmt(cashBankTotal)}</div>
          </div>
        </div>
      </div>

      <!-- Vyapar Quick Create Grid -->
      <div class="spt-vyapar-quick-grid mb-3">
        <button type="button" class="spt-vyapar-tile" data-erp-go="new-sale"><span class="spt-vyapar-tile-ico bg-danger-subtle text-danger"><i class="bi bi-receipt"></i></span><span>+ Add Sale</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="pos"><span class="spt-vyapar-tile-ico bg-primary-subtle text-primary"><i class="bi bi-upc-scan"></i></span><span>POS Bill</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="khata"><span class="spt-vyapar-tile-ico bg-success-subtle text-success"><i class="bi bi-arrow-down-left-circle"></i></span><span>Payment In</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="purchases"><span class="spt-vyapar-tile-ico bg-warning-subtle text-warning"><i class="bi bi-bag-plus"></i></span><span>Purchase</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="expenses"><span class="spt-vyapar-tile-ico bg-info-subtle text-info"><i class="bi bi-wallet2"></i></span><span>Expense</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="quotations"><span class="spt-vyapar-tile-ico bg-secondary-subtle text-secondary"><i class="bi bi-file-earmark-text"></i></span><span>Quotation</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="returns"><span class="spt-vyapar-tile-ico bg-danger-subtle text-danger"><i class="bi bi-arrow-return-left"></i></span><span>Sale Return</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="products"><span class="spt-vyapar-tile-ico bg-success-subtle text-success"><i class="bi bi-box-seam"></i></span><span>Items (${ErpStore.getProducts().length})</span></button>
        <button type="button" class="spt-vyapar-tile" data-erp-go="accounting"><span class="spt-vyapar-tile-ico bg-primary-subtle text-primary"><i class="bi bi-bank"></i></span><span>Reports/Books</span></button>
      </div>

      <!-- Vyapar Transaction Details Feed -->
      <div class="spt-card p-3">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <h6 class="fw-bold mb-0"><i class="bi bi-clock-history text-primary me-1"></i>Recent Transactions</h6>
          <button type="button" class="btn btn-sm btn-outline-primary" data-erp-go="invoices">All Invoices</button>
        </div>
        ${feed.length === 0 ? `
          <div class="text-center text-muted py-4 small">
            No transactions yet for <strong>${Utils.escapeHtml(s.businessName)}</strong>. Tap <strong>+ Add Sale</strong> or <strong>POS Bill</strong> to create your first bill!
          </div>
        ` : `
          <div class="d-flex flex-column gap-2">
            ${feed.map((tx) => `
              <div class="p-2 rounded-3 border d-flex align-items-center justify-content-between gap-2">
                <div class="min-w-0">
                  <div class="fw-semibold text-truncate">${Utils.escapeHtml(tx.title)}</div>
                  <div class="small text-muted text-truncate">${Utils.escapeHtml(tx.sub)}</div>
                </div>
                <div class="text-end flex-shrink-0">
                  <div class="fw-bold">${fmt(tx.amount)}</div>
                  <span class="badge ${tx.badgeCls}">${Utils.escapeHtml(tx.badge)}</span>
                  ${tx.kind === 'invoice' ? `<button type="button" class="btn btn-sm btn-link p-0 ms-1" data-vy-print="${tx.id}" title="Print"><i class="bi bi-printer"></i></button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

    body.querySelectorAll('[data-erp-go]').forEach((el) => el.addEventListener('click', () => {
      activeSection = el.getAttribute('data-erp-go');
      renderErpView();
    }));
    body.querySelectorAll('[data-vy-print]').forEach((b) => b.addEventListener('click', () => {
      const inv = ErpStore.getInvoices().find((i) => i.id === b.getAttribute('data-vy-print'));
      if (inv) ErpInvoicePrint.openPrintWindow(inv);
    }));
  }

  function renderVyaparMoreHub(body) {
    const items = [
      { id: 'pos', label: 'POS Barcode Billing', icon: 'bi-upc-scan', cls: 'text-primary' },
      { id: 'invoices', label: 'Sale Invoices', icon: 'bi-receipt-cutoff', cls: 'text-danger' },
      { id: 'quotations', label: 'Estimates / Quotations', icon: 'bi-file-earmark-text', cls: 'text-info' },
      { id: 'returns', label: 'Credit / Debit Notes', icon: 'bi-arrow-return-left', cls: 'text-warning' },
      { id: 'purchases', label: 'Purchase Bills', icon: 'bi-bag-plus', cls: 'text-success' },
      { id: 'expenses', label: 'Business Expenses', icon: 'bi-wallet2', cls: 'text-danger' },
      { id: 'khata', label: 'Party Khata & Credit', icon: 'bi-journal-check', cls: 'text-success' },
      { id: 'accounting', label: 'P&L, Trial Bal, CashBook', icon: 'bi-bank', cls: 'text-primary' },
      { id: 'barcodes', label: 'Barcode Labels Print', icon: 'bi-upc', cls: 'text-dark' },
      { id: 'inventory', label: 'Stock Movements & Low', icon: 'bi-boxes', cls: 'text-warning' },
      { id: 'sales-reports', label: 'Sales Reports', icon: 'bi-bar-chart', cls: 'text-primary' },
      { id: 'gst-reports', label: 'GSTR-1 / GST Summary', icon: 'bi-percent', cls: 'text-success' },
      { id: 'payment-reports', label: 'Payment Reports', icon: 'bi-credit-card', cls: 'text-info' },
      { id: 'settings', label: 'Business & GST Setup', icon: 'bi-building-gear', cls: 'text-secondary' },
      { id: 'invoice-settings', label: 'Invoice Themes & UPI', icon: 'bi-sliders', cls: 'text-secondary' },
      { id: 'import-export', label: 'Excel / CSV Import-Export', icon: 'bi-file-earmark-spreadsheet', cls: 'text-success' }
    ];
    body.innerHTML = `
      <div class="spt-card p-3">
        <h6 class="fw-bold mb-3"><i class="bi bi-grid-fill text-danger me-2"></i>All Business &amp; Accounting Tools</h6>
        <div class="row g-2">
          ${items.map((it) => `
            <div class="col-6 col-md-4 col-lg-3">
              <button type="button" class="btn btn-outline-secondary w-100 text-start p-2 d-flex align-items-center gap-2 rounded-3" data-erp-go="${it.id}">
                <i class="bi ${it.icon} fs-5 ${it.cls}"></i>
                <span class="small fw-semibold text-truncate">${it.label}</span>
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    body.querySelectorAll('[data-erp-go]').forEach((b) => b.addEventListener('click', () => {
      activeSection = b.getAttribute('data-erp-go');
      renderErpView();
    }));
  }

  function renderErpView() {
    const container = document.getElementById('view-billing-erp');
    if (!container) return;

    const sections = getNavSections();
    if (!sections.some((s) => s.id === activeSection)) activeSection = 'dashboard';
    const s = ErpStore.getSettings();
    const isPartiesTab = ['khata', 'customers', 'suppliers'].includes(activeSection);
    const isItemsTab = ['products', 'barcodes', 'categories', 'inventory'].includes(activeSection);
    const isHomeTab = activeSection === 'dashboard';
    const isMoreTab = !isHomeTab && !isPartiesTab && !isItemsTab;

    container.innerHTML = `
      <!-- Vyapar Top Business Bar -->
      <div class="spt-vyapar-hdr mb-3 d-flex align-items-center justify-content-between gap-2">
        <div class="min-w-0">
          <div class="fw-bold text-truncate"><i class="bi bi-shop me-1"></i>${Utils.escapeHtml(s.businessName)}</div>
          <div class="small opacity-75 text-truncate">${Utils.escapeHtml(ErpStore.BUSINESS_MODES[s.businessMode]?.label || s.businessMode)} • ${Utils.escapeHtml(s.state || 'India')}</div>
        </div>
        <div class="d-flex align-items-center gap-1 flex-shrink-0">
          <button type="button" class="btn btn-sm btn-light text-primary fw-semibold" data-erp-sec="pos" title="Open POS"><i class="bi bi-upc-scan me-1"></i>POS</button>
          <button type="button" class="btn btn-sm btn-outline-light" data-erp-sec="settings" title="Business Settings"><i class="bi bi-gear"></i></button>
        </div>
      </div>

      <!-- Desktop Full Section Pills -->
      <div class="spt-card p-2 mb-3 d-none d-md-block">
        <div class="d-flex flex-wrap gap-1" id="erpSubNav">
          ${sections.filter((sec) => sec.id !== 'more').map((sec) => `
            <button type="button" class="btn btn-sm ${activeSection === sec.id ? 'btn-primary' : 'btn-outline-secondary'} rounded-pill px-3" data-erp-sec="${sec.id}">
              <i class="bi ${sec.icon} me-1"></i>${sec.label}
            </button>
          `).join('')}
        </div>
      </div>

      <div id="erpSectionBody" class="pb-5"></div>

      <!-- Vyapar Floating "+ Add Sale" Pill FAB -->
      ${activeSection !== 'pos' && activeSection !== 'new-sale' ? `
        <button type="button" class="spt-vyapar-fab" id="vyaparFabSaleBtn">
          <i class="bi bi-plus-circle-fill"></i><span>Add Sale</span>
        </button>
      ` : ''}

      <!-- Vyapar 4-Tab Bottom Navigation Bar -->
      <div class="spt-vyapar-tabbar">
        <button type="button" class="${isHomeTab ? 'active' : ''}" data-erp-sec="dashboard"><i class="bi bi-house-door-fill fs-5"></i><span>Home</span></button>
        <button type="button" class="${isPartiesTab ? 'active' : ''}" data-erp-sec="khata"><i class="bi bi-people-fill fs-5"></i><span>Parties</span></button>
        <button type="button" class="${isItemsTab ? 'active' : ''}" data-erp-sec="products"><i class="bi bi-box-seam-fill fs-5"></i><span>Items</span></button>
        <button type="button" class="${isMoreTab ? 'active' : ''}" data-erp-sec="more"><i class="bi bi-grid-fill fs-5"></i><span>More</span></button>
      </div>
    `;

    container.querySelectorAll('[data-erp-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSection = btn.getAttribute('data-erp-sec');
        renderErpView();
      });
    });
    container.querySelector('#vyaparFabSaleBtn')?.addEventListener('click', () => {
      activeSection = 'new-sale';
      renderErpView();
    });

    const body = container.querySelector('#erpSectionBody');
    renderActiveSection(body);
  }

  function renderActiveSection(body) {
    if (!body) return;
    switch (activeSection) {
      case 'dashboard':
        renderVyaparHome(body);
        break;
      case 'more':
        renderVyaparMoreHub(body);
        break;
      case 'pos':
        ErpPos.renderPosScreen(body, { isPosQuick: true });
        break;
      case 'new-sale':
        ErpPos.renderPosScreen(body, { isPosQuick: false });
        break;
      case 'kots': renderKotSection(body); break;
      case 'jobs': renderJobsSection(body); break;
      case 'invoices': renderInvoicesSection(body); break;
      case 'quotations': renderQuotationsSection(body); break;
      case 'returns': renderReturnsSection(body); break;
      case 'products': renderProductsSection(body); break;
      case 'barcodes': renderBarcodesSection(body); break;
      case 'categories': renderCategoriesSection(body); break;
      case 'inventory': renderInventorySection(body); break;
      case 'customers': renderCustomersSection(body); break;
      case 'suppliers': renderSuppliersSection(body); break;
      case 'purchases': renderPurchasesSection(body); break;
      case 'expenses': renderExpensesSection(body); break;
      case 'khata': renderKhataSection(body); break;
      case 'accounting': renderAccountingSection(body); break;
      case 'sales-reports': renderSalesReportsSection(body); break;
      case 'gst-reports': renderGstReportsSection(body); break;
      case 'payment-reports': renderPaymentReportsSection(body); break;
      case 'settings': renderBusinessSettingsSection(body); break;
      case 'invoice-settings': renderInvoiceSettingsSection(body); break;
      case 'import-export': renderImportExportSection(body); break;
    }
  }

  // ---- INVOICE HISTORY ----
  function renderInvoicesSection(body) {
    const invs = ErpStore.getInvoices();
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="spt-card p-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 class="fw-bold mb-0"><i class="bi bi-receipt-cutoff text-primary me-2"></i>Invoice History (${invs.length})</h5>
          <input type="search" class="form-control form-control-sm" id="erpInvHistSearch" placeholder="Search invoice # or customer..." style="max-width:260px;">
        </div>
        <div class="table-responsive">
          <table class="table table-sm table-hover align-middle small mb-0">
            <thead class="table-light">
              <tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Mode</th><th class="text-end">Total</th><th class="text-end">Pending</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody id="erpInvHistRows"></tbody>
          </table>
        </div>
      </div>
    `;

    const draw = (q = '') => {
      const list = q.trim()
        ? invs.filter((i) => (`${i.invoiceNumber} ${i.customerSnapshot?.name || ''}`).toLowerCase().includes(q.toLowerCase().trim()))
        : invs;
      const tbody = body.querySelector('#erpInvHistRows');
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No invoices found.</td></tr>';
        return;
      }
      tbody.innerHTML = list.map((inv) => `
        <tr class="${inv.status === 'cancelled' ? 'opacity-50' : ''}">
          <td class="fw-bold">#${Utils.escapeHtml(inv.invoiceNumber)}</td>
          <td>${Utils.escapeHtml(inv.date)}</td>
          <td>${Utils.escapeHtml(inv.customerSnapshot?.name || 'Walk-in')}</td>
          <td><span class="badge bg-secondary-subtle text-secondary">${Utils.escapeHtml(inv.businessMode)}</span></td>
          <td class="text-end fw-semibold">${fmt(inv.grandTotal)}</td>
          <td class="text-end ${inv.pendingBalance > 0 ? 'text-danger fw-bold' : ''}">${fmt(inv.pendingBalance)}</td>
          <td><span class="badge ${inv.status === 'cancelled' ? 'bg-danger' : (inv.status === 'draft' ? 'bg-secondary' : (inv.paymentStatus === 'Paid' ? 'bg-success' : 'bg-warning text-dark'))}">${inv.status === 'cancelled' ? 'Cancelled' : (inv.status === 'draft' ? 'Draft' : inv.paymentStatus)}</span></td>
          <td>
            <div class="btn-group btn-group-sm">
              ${inv.status === 'draft' ? `
                <button type="button" class="btn btn-outline-primary" data-inv-draft-edit="${inv.id}" title="Edit Draft"><i class="bi bi-pencil"></i></button>
                <button type="button" class="btn btn-outline-danger" data-inv-draft-del="${inv.id}" title="Delete Draft"><i class="bi bi-trash"></i></button>
              ` : `
                <button type="button" class="btn btn-outline-primary" data-inv-view="${inv.id}" title="Preview / Print / PDF / WA"><i class="bi bi-eye"></i></button>
                ${inv.pendingBalance > 0 && inv.status !== 'cancelled' ? `<button type="button" class="btn btn-outline-success" data-inv-pay="${inv.id}" title="Collect Payment"><i class="bi bi-cash"></i></button>` : ''}
                ${inv.status !== 'cancelled' ? `<button type="button" class="btn btn-outline-danger" data-inv-cancel="${inv.id}" title="Cancel / Return"><i class="bi bi-x-circle"></i></button>` : ''}
              `}
            </div>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-inv-draft-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const d = invs.find((x) => x.id === b.getAttribute('data-inv-draft-edit'));
          if (d) { ErpPos.loadDraftIntoPos(d); activeSection = 'pos'; renderErpView(); }
        });
      });
      tbody.querySelectorAll('[data-inv-draft-del]').forEach((b) => {
        b.addEventListener('click', async () => {
          await ErpStore.deleteDraftInvoice(b.getAttribute('data-inv-draft-del'));
          Utils.showToast('Draft deleted', 'info');
          renderErpView();
        });
      });
      tbody.querySelectorAll('[data-inv-view]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = invs.find((x) => x.id === b.getAttribute('data-inv-view'));
          if (inv) ErpInvoicePrint.openInvoicePreviewModal(inv);
        });
      });
      tbody.querySelectorAll('[data-inv-pay]').forEach((b) => {
        b.addEventListener('click', async () => {
          const inv = invs.find((x) => x.id === b.getAttribute('data-inv-pay'));
          if (!inv) return;
          const raw = window.prompt(`Collect payment for #${inv.invoiceNumber} (Pending: ${inv.pendingBalance}):`, String(inv.pendingBalance));
          if (!raw) return;
          const amt = Number(raw);
          if (Number.isNaN(amt) || amt <= 0) return Utils.showToast('Invalid amount', 'error');
          const method = window.prompt('Payment method (Cash / UPI / Card / Bank Transfer):', 'Cash') || 'Cash';
          await ErpStore.recordAdditionalPayment({ invoiceId: inv.id, customerId: inv.customerId, amount: amt, method });
          Utils.showToast('Payment recorded', 'success');
          renderErpView();
        });
      });
      tbody.querySelectorAll('[data-inv-cancel]').forEach((b) => {
        b.addEventListener('click', async () => {
          const id = b.getAttribute('data-inv-cancel');
          const ok = await Utils.confirmDialog({ title: 'Cancel Invoice?', message: 'This will mark the invoice cancelled and reverse stock & customer balance.', confirmText: 'Cancel Invoice', confirmVariant: 'danger' });
          if (!ok) return;
          await ErpStore.cancelInvoice(id, 'User requested cancellation');
          Utils.showToast('Invoice cancelled & stock reversed', 'info');
          renderErpView();
        });
      });
    };

    draw('');
    body.querySelector('#erpInvHistSearch')?.addEventListener('input', (e) => draw(e.target.value));
  }

  // ---- PRODUCTS & SERVICES (Universal Types, Units, Conversions, Variations & Barcodes) ----
  function renderProductsSection(body) {
    const prods = ErpStore.getProducts();
    const cats = ErpStore.getCategories();
    const s = ErpStore.getSettings();
    const editing = prods.find((p) => p.id === editingProductId) || null;
    if (editing && draftVariations.length === 0 && Array.isArray(editing.variations)) {
      draftVariations = editing.variations.map((v) => ({ ...v }));
    }
    const fmt = (n) => ErpStore.formatMoney(n);
    const allUnits = ErpUnits.getAllUnits(s.customUnits || []);
    const pType = editing?.productType || (s.businessMode === 'service' ? 'service' : (s.businessMode === 'pharmacy' ? 'batch' : 'simple'));
    const pTypeMeta = ErpUnits.PRODUCT_TYPES[pType] || ErpUnits.PRODUCT_TYPES.simple;
    const initBarcode = editing ? (editing.barcode || '') : prefillBarcode;

    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-5">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">${editing ? 'Edit Product / Service' : 'Register Product / Service'}</h6>
            <div class="row g-2 small">
              <div class="col-12">
                <label class="form-label mb-0 fw-semibold">Product / Service Type</label>
                <select class="form-select form-select-sm" id="epType">
                  ${Object.values(ErpUnits.PRODUCT_TYPES).map((t) => `<option value="${t.id}" ${pType === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
                </select>
              </div>
              <div class="col-12"><label class="form-label mb-0 fw-semibold">Name *</label><input type="text" class="form-control form-control-sm" id="epName" value="${Utils.escapeHtml(editing?.name || '')}"></div>
              <div class="col-6"><label class="form-label mb-0 fw-semibold">SKU / Code</label><input type="text" class="form-control form-control-sm" id="epSku" value="${Utils.escapeHtml(editing?.sku || '')}"></div>
              <div class="col-6"><label class="form-label mb-0 fw-semibold">HSN / SAC</label><input type="text" class="form-control form-control-sm" id="epHsn" value="${Utils.escapeHtml(editing?.hsnSac || '')}"></div>

              <div class="col-12">
                <label class="form-label mb-0 fw-semibold">Barcode</label>
                <div class="input-group input-group-sm">
                  <input type="text" class="form-control" id="epBar" value="${Utils.escapeHtml(initBarcode)}" placeholder="Scan or generate internal barcode...">
                  <button type="button" class="btn btn-outline-primary" id="epGenEanBtn" title="Generate Internal EAN-13">EAN-13</button>
                  <button type="button" class="btn btn-outline-secondary" id="epGenC128Btn" title="Generate Code 128">C128</button>
                </div>
                <div id="epBarPreview" class="mt-1 p-2 rounded border bg-white text-center d-none"></div>
              </div>

              <div class="col-6"><label class="form-label mb-0 fw-semibold">Category</label>
                <input type="text" list="epCatList" class="form-control form-control-sm" id="epCat" value="${Utils.escapeHtml(editing?.category || 'General')}">
                <datalist id="epCatList">${cats.map((c) => `<option value="${Utils.escapeHtml(c.name)}">`).join('')}</datalist>
              </div>
              <div class="col-6">
                <label class="form-label mb-0 fw-semibold">Sales Unit</label>
                <div class="input-group input-group-sm">
                  <select class="form-select" id="epUnit">
                    ${allUnits.map((u) => `<option value="${Utils.escapeHtml(u.unit)}" ${(editing?.salesUnit || editing?.unit || pTypeMeta.defaultUnit || 'pcs') === u.unit ? 'selected' : ''}>${Utils.escapeHtml(u.unit)} (${u.group})</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-outline-secondary" id="epAddUnitBtn" title="Add Custom Unit">+</button>
                </div>
              </div>

              <div class="col-4"><label class="form-label mb-0 fw-semibold">Selling Price *</label><input type="number" step="any" class="form-control form-control-sm" id="epSel" value="${editing ? editing.sellingPrice : 0}"></div>
              <div class="col-4"><label class="form-label mb-0 fw-semibold">Wholesale</label><input type="number" step="any" class="form-control form-control-sm" id="epWho" value="${editing ? editing.wholesalePrice : 0}"></div>
              <div class="col-4"><label class="form-label mb-0 fw-semibold">Tax %</label><input type="number" step="any" class="form-control form-control-sm" id="epTax" value="${editing ? editing.taxRate : 18}"></div>

              <div class="col-4"><label class="form-label mb-0 fw-semibold">Purchase Price</label><input type="number" step="any" class="form-control form-control-sm" id="epPur" value="${editing ? editing.purchasePrice : 0}"></div>
              <div class="col-4"><label class="form-label mb-0 fw-semibold">Opening Stock</label><input type="number" step="any" class="form-control form-control-sm" id="epOpen" value="${editing ? editing.openingStock : 0}" ${editing ? 'disabled' : ''}></div>
              <div class="col-4"><label class="form-label mb-0 fw-semibold">Min Stock</label><input type="number" step="any" class="form-control form-control-sm" id="epMin" value="${editing ? editing.minStock : 5}"></div>

              <!-- Purchase/Sales Unit Conversion -->
              <div class="col-12 p-2 rounded bg-body-tertiary border" id="epConvBox">
                <div class="fw-semibold mb-1">Unit Conversion (Optional — e.g. 1 carton = 24 pcs)</div>
                <div class="row g-1">
                  <div class="col-5">
                    <select class="form-select form-select-sm" id="epPurUnit">
                      ${allUnits.map((u) => `<option value="${Utils.escapeHtml(u.unit)}" ${(editing?.purchaseUnit || editing?.unit || 'pcs') === u.unit ? 'selected' : ''}>Buy: ${Utils.escapeHtml(u.unit)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="col-3"><input type="number" step="any" min="1" class="form-control form-control-sm" id="epConvFactor" value="${editing?.conversionFactor || 1}" title="How many sales units per 1 purchase unit"></div>
                  <div class="col-4"><input type="number" min="0" max="4" class="form-control form-control-sm" id="epPrec" value="${editing?.decimalPrecision ?? pTypeMeta.defaultPrecision ?? 2}" title="Decimal precision"></div>
                </div>
              </div>

              <!-- Variations Builder (Sizes/Colors) -->
              <div class="col-12 p-2 rounded bg-body-tertiary border ${pType === 'variable' ? '' : 'd-none'}" id="epVarBox">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="fw-semibold">Product Variations (Size / Color)</span>
                  <button type="button" class="btn btn-sm btn-outline-primary py-0" id="epAddVarBtn">+ Add Variant</button>
                </div>
                <div id="epVarList" class="d-flex flex-column gap-1"></div>
              </div>

              <div class="col-12 d-flex flex-wrap gap-3 mt-1">
                <div class="form-check form-switch">
                  <input class="form-check-input" type="checkbox" id="epTrack" ${(editing ? editing.trackStock : pTypeMeta.trackStock) ? 'checked' : ''}>
                  <label class="form-check-label">Track Stock</label>
                </div>
                <div class="form-check form-switch">
                  <input class="form-check-input" type="checkbox" id="epFrac" ${(editing ? editing.allowFractional !== false : true) ? 'checked' : ''}>
                  <label class="form-check-label">Allow Decimals</label>
                </div>
              </div>
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="epDesc" placeholder="Description / Notes" value="${Utils.escapeHtml(editing?.description || '')}"></div>
            </div>
            <div class="d-flex gap-2 mt-3">
              <button type="button" class="btn btn-primary btn-sm flex-fill" id="epSaveBtn">${editing ? 'Update Product' : 'Save Product'}</button>
              ${editing ? '<button type="button" class="btn btn-outline-secondary btn-sm" id="epCancelEditBtn">Cancel</button>' : ''}
            </div>
          </div>

          ${s.businessMode === 'pharmacy' || pType === 'batch' ? `
            <div class="spt-card p-3 mt-3">
              <h6 class="fw-bold mb-2"><i class="bi bi-capsule text-success me-1"></i>Add Medicine Batch</h6>
              <div class="row g-2 small">
                <div class="col-12"><select class="form-select form-select-sm" id="ebProd">${prods.map((p) => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join('')}</select></div>
                <div class="col-6"><input type="text" class="form-control form-control-sm" id="ebNo" placeholder="Batch No *"></div>
                <div class="col-6"><input type="date" class="form-control form-control-sm" id="ebExp" title="Expiry Date"></div>
                <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="ebQty" placeholder="Qty"></div>
                <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="ebSp" placeholder="Selling Price"></div>
              </div>
              <button type="button" class="btn btn-success btn-sm mt-2 w-100" id="ebSaveBtn">Save Batch</button>
            </div>
          ` : ''}
        </div>

        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <h6 class="fw-bold mb-0">Catalog (${prods.length})</h6>
              <input type="search" class="form-control form-control-sm" id="epSearch" placeholder="Search name, SKU, barcode..." style="max-width:220px;">
            </div>
            <div class="table-responsive" style="max-height:560px;overflow-y:auto;">
              <table class="table table-sm table-hover align-middle small mb-0">
                <thead class="table-light sticky-top"><tr><th>Product</th><th>SKU / Barcode</th><th class="text-end">Price</th><th class="text-end">Tax</th><th class="text-end">Stock</th><th>Actions</th></tr></thead>
                <tbody id="epRows"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const renderVarList = () => {
      const box = body.querySelector('#epVarList');
      if (!box) return;
      box.innerHTML = draftVariations.length === 0
        ? '<div class="text-muted" style="font-size:0.75rem;">Click + Add Variant for S/M/L/Colors.</div>'
        : draftVariations.map((v, idx) => `
          <div class="row g-1 align-items-center">
            <div class="col-3"><input type="text" class="form-control form-control-sm ep-var-f" data-vi="${idx}" data-vf="label" placeholder="Size/Color" value="${Utils.escapeHtml(v.label || '')}"></div>
            <div class="col-3"><input type="text" class="form-control form-control-sm ep-var-f" data-vi="${idx}" data-vf="barcode" placeholder="Barcode" value="${Utils.escapeHtml(v.barcode || '')}"></div>
            <div class="col-2"><input type="number" step="any" class="form-control form-control-sm ep-var-f" data-vi="${idx}" data-vf="sellingPrice" placeholder="Price" value="${v.sellingPrice || 0}"></div>
            <div class="col-2"><input type="number" step="any" class="form-control form-control-sm ep-var-f" data-vi="${idx}" data-vf="currentStock" placeholder="Stock" value="${v.currentStock || 0}"></div>
            <div class="col-2 d-flex gap-1">
              <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1 ep-var-gen" data-vi="${idx}" title="Gen Barcode"><i class="bi bi-upc"></i></button>
              <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1 ep-var-del" data-vi="${idx}"><i class="bi bi-x"></i></button>
            </div>
          </div>
        `).join('');
      box.querySelectorAll('.ep-var-f').forEach((inp) => {
        inp.addEventListener('input', () => {
          const i = Number(inp.getAttribute('data-vi'));
          const f = inp.getAttribute('data-vf');
          draftVariations[i][f] = f === 'sellingPrice' || f === 'currentStock' ? Number(inp.value) || 0 : inp.value;
        });
      });
      box.querySelectorAll('.ep-var-gen').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.getAttribute('data-vi'));
        draftVariations[i].barcode = ErpBarcode.generateInternalBarcode('EAN13');
        renderVarList();
      }));
      box.querySelectorAll('.ep-var-del').forEach((b) => b.addEventListener('click', () => {
        draftVariations.splice(Number(b.getAttribute('data-vi')), 1);
        renderVarList();
      }));
    };
    renderVarList();

    const updateBarcodePreview = () => {
      const code = body.querySelector('#epBar')?.value || '';
      const prev = body.querySelector('#epBarPreview');
      if (!prev) return;
      if (code.trim()) {
        prev.classList.remove('d-none');
        ErpBarcode.renderBarcodeInto(prev, code.trim(), /^\d{13}$/.test(code.trim()) ? 'EAN13' : 'CODE128', { height: 38 });
      } else {
        prev.classList.add('d-none');
      }
    };
    updateBarcodePreview();

    body.querySelector('#epBar')?.addEventListener('input', updateBarcodePreview);
    body.querySelector('#epGenEanBtn')?.addEventListener('click', () => {
      body.querySelector('#epBar').value = ErpBarcode.generateInternalBarcode('EAN13');
      updateBarcodePreview();
    });
    body.querySelector('#epGenC128Btn')?.addEventListener('click', () => {
      body.querySelector('#epBar').value = ErpBarcode.generateInternalBarcode('CODE128', body.querySelector('#epSku').value);
      updateBarcodePreview();
    });

    body.querySelector('#epType')?.addEventListener('change', (e) => {
      const meta = ErpUnits.PRODUCT_TYPES[e.target.value];
      if (!meta) return;
      body.querySelector('#epTrack').checked = meta.trackStock;
      if (meta.defaultUnit) body.querySelector('#epUnit').value = meta.defaultUnit;
      if (meta.defaultPrecision !== undefined) body.querySelector('#epPrec').value = meta.defaultPrecision;
      body.querySelector('#epVarBox')?.classList.toggle('d-none', e.target.value !== 'variable');
    });

    body.querySelector('#epAddVarBtn')?.addEventListener('click', () => {
      draftVariations.push({ id: Utils.generateId('evar'), label: '', sku: '', barcode: ErpBarcode.generateInternalBarcode('EAN13'), sellingPrice: Number(body.querySelector('#epSel').value) || 0, currentStock: 0 });
      renderVarList();
    });

    body.querySelector('#epAddUnitBtn')?.addEventListener('click', async () => {
      const u = window.prompt('Enter Custom Unit Name (e.g. plate, jar, sheet):');
      if (!u || !u.trim()) return;
      await ErpStore.addCustomUnit(u.trim());
      Utils.showToast(`Custom unit "${u.trim()}" added`, 'success');
      renderErpView();
    });

    const draw = (q = '') => {
      const filtered = q.trim()
        ? prods.filter((p) => (`${p.name} ${p.sku} ${p.barcode} ${p.category}`).toLowerCase().includes(q.toLowerCase().trim()))
        : prods;
      const tbody = body.querySelector('#epRows');
      tbody.innerHTML = filtered.length === 0
        ? '<tr><td colspan="6" class="text-center text-muted py-4">No products added yet.</td></tr>'
        : filtered.map((p) => `
          <tr class="${p.active === false ? 'opacity-50' : ''}">
            <td>
              <div class="fw-semibold">${Utils.escapeHtml(p.name)}</div>
              <div class="text-muted" style="font-size:0.72rem;">${Utils.escapeHtml(p.category)} • ${Utils.escapeHtml(p.salesUnit || p.unit)}${p.variations?.length ? ` • ${p.variations.length} vars` : ''}</div>
            </td>
            <td><div>${Utils.escapeHtml(p.sku)}</div><div class="text-muted" style="font-size:0.7rem;">${Utils.escapeHtml(p.barcode || '')}</div></td>
            <td class="text-end fw-semibold">${fmt(p.sellingPrice)}</td>
            <td class="text-end">${p.taxRate}%</td>
            <td class="text-end">${p.trackStock ? Utils.escapeHtml(ErpUnits.formatStockDisplay(p.currentStock, p)) : '<span class="text-muted">N/A</span>'}</td>
            <td>
              <div class="btn-group btn-group-sm">
                <button type="button" class="btn btn-outline-primary" data-ep-edit="${p.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                <button type="button" class="btn btn-outline-secondary" data-ep-dup="${p.id}" title="Duplicate"><i class="bi bi-copy"></i></button>
                <button type="button" class="btn btn-outline-danger" data-ep-del="${p.id}" title="Delete / Archive"><i class="bi bi-trash"></i></button>
              </div>
            </td>
          </tr>
        `).join('');

      tbody.querySelectorAll('[data-ep-edit]').forEach((b) => b.addEventListener('click', () => {
        editingProductId = b.getAttribute('data-ep-edit');
        draftVariations = [];
        renderErpView();
      }));
      tbody.querySelectorAll('[data-ep-dup]').forEach((b) => b.addEventListener('click', async () => {
        const src = prods.find((x) => x.id === b.getAttribute('data-ep-dup'));
        if (!src) return;
        await ErpStore.saveProduct({ ...src, id: undefined, name: `${src.name} (Copy)`, sku: `${src.sku}-COPY`, barcode: '' });
        Utils.showToast('Product duplicated', 'success');
        renderErpView();
      }));
      tbody.querySelectorAll('[data-ep-del]').forEach((b) => b.addEventListener('click', async () => {
        const res = await ErpStore.deleteProduct(b.getAttribute('data-ep-del'));
        Utils.showToast(res.archived ? 'Product archived (used in invoices)' : 'Product deleted', 'info');
        editingProductId = '';
        draftVariations = [];
        renderErpView();
      }));
    };

    draw('');
    body.querySelector('#epSearch')?.addEventListener('input', (e) => draw(e.target.value));
    body.querySelector('#epCancelEditBtn')?.addEventListener('click', () => { editingProductId = ''; prefillBarcode = ''; draftVariations = []; renderErpView(); });
    body.querySelector('#epSaveBtn')?.addEventListener('click', async () => {
      try {
        const barcodeVal = body.querySelector('#epBar').value.trim();
        if (barcodeVal && ErpBarcode.isBarcodeDuplicate(barcodeVal, editing?.id || '')) {
          return Utils.showToast(`Barcode "${barcodeVal}" is already assigned to another product.`, 'error');
        }
        const selectedType = body.querySelector('#epType').value;
        const unitVal = body.querySelector('#epUnit').value;
        const varsToSave = selectedType === 'variable' ? draftVariations.filter((v) => v.label.trim()) : [];
        const varStockTotal = varsToSave.reduce((sum, v) => sum + (Number(v.currentStock) || 0), 0);

        await ErpStore.saveProduct({
          ...(editing || {}),
          productType: selectedType,
          name: body.querySelector('#epName').value,
          sku: body.querySelector('#epSku').value,
          barcode: barcodeVal,
          hsnSac: body.querySelector('#epHsn').value,
          category: body.querySelector('#epCat').value,
          unit: unitVal,
          salesUnit: unitVal,
          purchaseUnit: body.querySelector('#epPurUnit').value || unitVal,
          conversionFactor: Math.max(1, Number(body.querySelector('#epConvFactor').value) || 1),
          decimalPrecision: Number(body.querySelector('#epPrec').value) || 0,
          allowFractional: body.querySelector('#epFrac').checked,
          variations: varsToSave,
          taxRate: Number(body.querySelector('#epTax').value),
          purchasePrice: Number(body.querySelector('#epPur').value),
          sellingPrice: Number(body.querySelector('#epSel').value),
          wholesalePrice: Number(body.querySelector('#epWho').value),
          openingStock: varsToSave.length ? varStockTotal : Number(body.querySelector('#epOpen').value),
          currentStock: varsToSave.length ? varStockTotal : (editing ? editing.currentStock : Number(body.querySelector('#epOpen').value)),
          minStock: Number(body.querySelector('#epMin').value),
          trackStock: body.querySelector('#epTrack').checked,
          description: body.querySelector('#epDesc').value
        });
        editingProductId = '';
        prefillBarcode = '';
        draftVariations = [];
        Utils.showToast('Product saved', 'success');
        renderErpView();
      } catch (err) {
        Utils.showToast(err.message, 'error');
      }
    });

    body.querySelector('#ebSaveBtn')?.addEventListener('click', async () => {
      try {
        await ErpStore.saveBatch({
          productId: body.querySelector('#ebProd').value,
          batchNumber: body.querySelector('#ebNo').value,
          expiryDate: body.querySelector('#ebExp').value,
          availableQty: Number(body.querySelector('#ebQty').value),
          sellingPrice: Number(body.querySelector('#ebSp').value)
        });
        Utils.showToast('Medicine batch saved', 'success');
        renderErpView();
      } catch (err) {
        Utils.showToast(err.message, 'error');
      }
    });
  }

  // ---- BARCODE GENERATOR & LABEL PRINTER ----
  function renderBarcodesSection(body) {
    const prods = ErpStore.getProducts().filter((p) => p.active !== false);
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-5">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-upc-scan text-primary me-1"></i>Barcode Generator &amp; Preview</h6>
            <div class="row g-2 small">
              <div class="col-12">
                <label class="form-label mb-0 fw-semibold">Format</label>
                <select class="form-select form-select-sm" id="bcFmt">
                  ${ErpBarcode.SUPPORTED_FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}
                </select>
              </div>
              <div class="col-12">
                <label class="form-label mb-0 fw-semibold">Barcode Value</label>
                <div class="input-group input-group-sm">
                  <input type="text" class="form-control" id="bcVal" value="${prods[0]?.barcode || '2001234567893'}">
                  <button type="button" class="btn btn-outline-primary" id="bcGenBtn">Auto Generate</button>
                </div>
              </div>
            </div>
            <div id="bcPreviewBox" class="mt-3 p-3 rounded border bg-white text-center"></div>
            <div class="d-flex gap-2 mt-2">
              <button type="button" class="btn btn-sm btn-outline-primary flex-fill" id="bcDlPngBtn"><i class="bi bi-download me-1"></i>Download PNG</button>
              <button type="button" class="btn btn-sm btn-primary flex-fill" id="bcPrintSingleBtn"><i class="bi bi-printer me-1"></i>Print Single Label</button>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <h6 class="fw-bold mb-0">Multi-Label Barcode Sheet Printer</h6>
              <div class="d-flex flex-wrap gap-2 align-items-center small">
                <select class="form-select form-select-sm" id="bcLblSize" style="width:auto;">
                  <option value="50x25">50 × 25 mm</option>
                  <option value="38x25">38 × 25 mm</option>
                  <option value="a4-grid">A4 Sheet Grid</option>
                </select>
                <label class="form-check-label"><input type="checkbox" class="form-check-input" id="bcOptName" checked> Name</label>
                <label class="form-check-label"><input type="checkbox" class="form-check-input" id="bcOptSku" checked> SKU</label>
                <label class="form-check-label"><input type="checkbox" class="form-check-input" id="bcOptPrice" checked> Price</label>
              </div>
            </div>
            <div class="table-responsive" style="max-height:360px;overflow-y:auto;">
              <table class="table table-sm align-middle small mb-0">
                <thead class="table-light sticky-top"><tr><th>Select</th><th>Product</th><th>Barcode</th><th class="text-end">Price</th><th style="width:70px;">Copies</th></tr></thead>
                <tbody>
                  ${prods.length === 0 ? '<tr><td colspan="5" class="text-center text-muted py-3">Add products first to print barcode sheets.</td></tr>' : prods.map((p) => `
                    <tr>
                      <td><input type="checkbox" class="form-check-input bc-sel" data-id="${p.id}" ${p.barcode ? '' : 'disabled'}></td>
                      <td>${Utils.escapeHtml(p.name)}</td>
                      <td>${p.barcode ? Utils.escapeHtml(p.barcode) : '<span class="text-muted">No barcode</span>'}</td>
                      <td class="text-end">${fmt(p.sellingPrice)}</td>
                      <td><input type="number" min="1" max="200" class="form-control form-control-sm bc-copies" data-id="${p.id}" value="1"></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
            <button type="button" class="btn btn-success btn-sm mt-3" id="bcPrintSheetBtn"><i class="bi bi-printer me-1"></i>Print Selected Label Sheet</button>
          </div>
        </div>
      </div>
    `;

    const drawPreview = () => {
      ErpBarcode.renderBarcodeInto(body.querySelector('#bcPreviewBox'), body.querySelector('#bcVal').value, body.querySelector('#bcFmt').value);
    };
    drawPreview();
    body.querySelector('#bcVal')?.addEventListener('input', drawPreview);
    body.querySelector('#bcFmt')?.addEventListener('change', drawPreview);
    body.querySelector('#bcGenBtn')?.addEventListener('click', () => {
      body.querySelector('#bcVal').value = ErpBarcode.generateInternalBarcode(body.querySelector('#bcFmt').value);
      drawPreview();
    });
    body.querySelector('#bcDlPngBtn')?.addEventListener('click', () => ErpBarcode.downloadBarcodePng(body.querySelector('#bcPreviewBox')));
    body.querySelector('#bcPrintSingleBtn')?.addEventListener('click', () => {
      const code = body.querySelector('#bcVal').value.trim();
      if (!code) return;
      ErpBarcode.printBarcodeLabels({
        items: [{ name: ErpStore.getSettings().businessName, sku: code, barcode: code, price: 0, copies: 1 }],
        format: body.querySelector('#bcFmt').value,
        labelSize: body.querySelector('#bcLblSize').value,
        showName: body.querySelector('#bcOptName').checked,
        showSku: false,
        showPrice: false
      });
    });
    body.querySelector('#bcPrintSheetBtn')?.addEventListener('click', () => {
      const selected = [];
      body.querySelectorAll('.bc-sel:checked').forEach((cb) => {
        const id = cb.getAttribute('data-id');
        const p = prods.find((x) => x.id === id);
        const copies = Number(body.querySelector(`.bc-copies[data-id="${id}"]`)?.value) || 1;
        if (p && p.barcode) selected.push({ name: p.name, sku: p.sku, barcode: p.barcode, price: p.sellingPrice, copies });
      });
      ErpBarcode.printBarcodeLabels({
        items: selected,
        format: body.querySelector('#bcFmt').value,
        labelSize: body.querySelector('#bcLblSize').value,
        showName: body.querySelector('#bcOptName').checked,
        showSku: body.querySelector('#bcOptSku').checked,
        showPrice: body.querySelector('#bcOptPrice').checked
      });
    });
  }

  // ---- CATEGORIES ----
  function renderCategoriesSection(body) {
    const cats = ErpStore.getCategories();
    body.innerHTML = `
      <div class="spt-card p-3">
        <h6 class="fw-bold mb-2">Product &amp; Service Categories</h6>
        <div class="input-group input-group-sm mb-3" style="max-width:420px;">
          <input type="text" class="form-control" id="ecNewName" placeholder="New category name...">
          <button type="button" class="btn btn-primary" id="ecAddBtn">Add Category</button>
        </div>
        <div class="d-flex flex-wrap gap-2">
          ${cats.length === 0 ? '<span class="small text-muted">No custom categories yet.</span>' : cats.map((c) => `
            <span class="badge bg-body-secondary text-body p-2 d-inline-flex align-items-center gap-2">
              ${Utils.escapeHtml(c.name)}
              <button type="button" class="btn-close btn-close-sm" style="font-size:0.6rem;" data-ec-del="${c.id}"></button>
            </span>
          `).join('')}
        </div>
      </div>
    `;
    body.querySelector('#ecAddBtn')?.addEventListener('click', async () => {
      try {
        await ErpStore.saveCategory({ name: body.querySelector('#ecNewName').value });
        Utils.showToast('Category added', 'success');
        renderErpView();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
    body.querySelectorAll('[data-ec-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        await ErpStore.deleteCategory(b.getAttribute('data-ec-del'));
        renderErpView();
      });
    });
  }

  // ---- INVENTORY MANAGEMENT ----
  function renderInventorySection(body) {
    const prods = ErpStore.getProducts().filter((p) => p.trackStock);
    const movs = ErpStore.getMovements().slice(0, 50);
    const bats = ErpStore.getBatches();
    const todayStr = new Date().toISOString().slice(0, 10);
    const fmt = (n) => ErpStore.formatMoney(n);
    const valuation = prods.reduce((s, p) => s + (Number(p.currentStock || 0) * Number(p.purchasePrice || p.sellingPrice || 0)), 0);

    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-5">
          <div class="spt-card p-3 mb-3">
            <h6 class="fw-bold mb-1">Inventory Valuation</h6>
            <div class="fs-4 fw-bold text-primary mb-2">${fmt(valuation)}</div>
            <h6 class="fw-bold mt-3 mb-2">Stock Adjustment</h6>
            <div class="row g-2 small">
              <div class="col-12"><select class="form-select form-select-sm" id="adjProd">${prods.map((p) => `<option value="${p.id}">${Utils.escapeHtml(p.name)} (Cur: ${p.currentStock})</option>`).join('')}</select></div>
              <div class="col-6"><select class="form-select form-select-sm" id="adjType"><option value="adjustment">Stock Add (+)</option><option value="damaged">Damaged / Loss (-)</option><option value="deduction">Manual Deduct (-)</option></select></div>
              <div class="col-6"><input type="number" step="any" min="0.01" class="form-control form-control-sm" id="adjQty" placeholder="Quantity"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="adjReason" placeholder="Reason / Notes"></div>
            </div>
            <button type="button" class="btn btn-primary btn-sm mt-2 w-100" id="adjSaveBtn">Apply Stock Adjustment</button>
          </div>

          ${bats.length > 0 ? `
            <div class="spt-card p-3">
              <h6 class="fw-bold mb-2"><i class="bi bi-calendar-x text-danger me-1"></i>Batch &amp; Expiry Status</h6>
              <div class="table-responsive" style="max-height:220px;overflow-y:auto;">
                <table class="table table-sm small mb-0">
                  <thead><tr><th>Batch</th><th>Expiry</th><th class="text-end">Qty</th></tr></thead>
                  <tbody>${bats.map((b) => {
                    const exp = b.expiryDate && b.expiryDate < todayStr;
                    return `<tr class="${exp ? 'table-danger' : ''}"><td>${Utils.escapeHtml(b.batchNumber)}</td><td>${Utils.escapeHtml(b.expiryDate || '-')} ${exp ? '<span class="badge bg-danger">Expired</span>' : ''}</td><td class="text-end">${b.availableQty}</td></tr>`;
                  }).join('')}</tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>

        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Recent Stock Movement History (${movs.length})</h6>
            <div class="table-responsive" style="max-height:420px;overflow-y:auto;">
              <table class="table table-sm table-bordered small mb-0">
                <thead class="table-light sticky-top"><tr><th>Product</th><th>Type</th><th class="text-end">Change</th><th class="text-end">New Qty</th><th>Reason</th></tr></thead>
                <tbody>${movs.length === 0 ? '<tr><td colspan="5" class="text-center text-muted py-3">No stock movements yet.</td></tr>' : movs.map((m) => `
                  <tr>
                    <td>${Utils.escapeHtml(m.productName)}</td>
                    <td><span class="badge bg-secondary-subtle text-secondary">${Utils.escapeHtml(m.type)}</span></td>
                    <td class="text-end fw-bold ${m.qtyChange >= 0 ? 'text-success' : 'text-danger'}">${m.qtyChange >= 0 ? '+' : ''}${m.qtyChange}</td>
                    <td class="text-end">${m.newQty}</td>
                    <td>${Utils.escapeHtml(m.reason || m.notes || '-')}</td>
                  </tr>
                `).join('')}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#adjSaveBtn')?.addEventListener('click', async () => {
      try {
        const pid = body.querySelector('#adjProd').value;
        const type = body.querySelector('#adjType').value;
        const qty = Number(body.querySelector('#adjQty').value);
        if (!pid || Number.isNaN(qty) || qty <= 0) return Utils.showToast('Enter valid quantity', 'error');
        const delta = type === 'adjustment' ? qty : -qty;
        await ErpStore.adjustStock({ productId: pid, deltaQty: delta, type, reason: body.querySelector('#adjReason').value || type });
        Utils.showToast('Stock updated & movement logged', 'success');
        renderErpView();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
  }

  // ---- CUSTOMERS ----
  function renderCustomersSection(body) {
    const custs = ErpStore.getCustomers();
    const editing = custs.find((c) => c.id === editingCustomerId) || null;
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-4">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">${editing ? 'Edit Customer' : 'Add Customer'}</h6>
            <div class="row g-2 small">
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="ecName" placeholder="Customer Name *" value="${Utils.escapeHtml(editing?.name || '')}"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="ecMob" placeholder="Mobile" value="${Utils.escapeHtml(editing?.mobile || '')}"></div>
              <div class="col-6"><input type="email" class="form-control form-control-sm" id="ecEmail" placeholder="Email" value="${Utils.escapeHtml(editing?.email || '')}"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="ecState" placeholder="State" value="${Utils.escapeHtml(editing?.state || ErpStore.getSettings().state || '')}"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="ecGstin" placeholder="GSTIN" value="${Utils.escapeHtml(editing?.gstin || '')}"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="ecAddr" placeholder="Billing Address" value="${Utils.escapeHtml(editing?.billingAddress || '')}"></div>
              <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="ecOpen" placeholder="Opening Bal" value="${editing ? editing.openingBalance : 0}" ${editing ? 'disabled' : ''}></div>
              <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="ecLim" placeholder="Credit Limit" value="${editing ? editing.creditLimit : 0}"></div>
            </div>
            <div class="d-flex gap-2 mt-3">
              <button type="button" class="btn btn-primary btn-sm flex-fill" id="ecSaveBtn">${editing ? 'Update' : 'Add Customer'}</button>
              ${editing ? '<button type="button" class="btn btn-outline-secondary btn-sm" id="ecCancelBtn">Cancel</button>' : ''}
            </div>
          </div>
        </div>
        <div class="col-12 col-lg-8">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Customer Directory (${custs.length})</h6>
            <div class="table-responsive">
              <table class="table table-sm table-hover small mb-0">
                <thead class="table-light"><tr><th>Name</th><th>Mobile</th><th class="text-end">Outstanding</th><th>Actions</th></tr></thead>
                <tbody>${custs.length === 0 ? '<tr><td colspan="4" class="text-center text-muted py-3">No customers added yet.</td></tr>' : custs.map((c) => `
                  <tr class="${c.active === false ? 'opacity-50' : ''}">
                    <td class="fw-semibold">${Utils.escapeHtml(c.name)}</td>
                    <td>${Utils.escapeHtml(c.mobile || '-')}</td>
                    <td class="text-end ${c.outstandingBalance > 0 ? 'text-danger fw-bold' : ''}">${fmt(c.outstandingBalance)}</td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-primary" data-ec-edit="${c.id}"><i class="bi bi-pencil"></i></button>
                        <button type="button" class="btn btn-outline-danger" data-ec-del="${c.id}"><i class="bi bi-trash"></i></button>
                      </div>
                    </td>
                  </tr>
                `).join('')}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#ecCancelBtn')?.addEventListener('click', () => { editingCustomerId = ''; renderErpView(); });
    body.querySelector('#ecSaveBtn')?.addEventListener('click', async () => {
      try {
        await ErpStore.saveCustomer({
          ...(editing || {}),
          name: body.querySelector('#ecName').value,
          mobile: body.querySelector('#ecMob').value,
          email: body.querySelector('#ecEmail').value,
          state: body.querySelector('#ecState').value,
          gstin: body.querySelector('#ecGstin').value,
          billingAddress: body.querySelector('#ecAddr').value,
          openingBalance: Number(body.querySelector('#ecOpen').value),
          creditLimit: Number(body.querySelector('#ecLim').value)
        });
        editingCustomerId = '';
        Utils.showToast('Customer saved', 'success');
        renderErpView();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
    body.querySelectorAll('[data-ec-edit]').forEach((b) => b.addEventListener('click', () => { editingCustomerId = b.getAttribute('data-ec-edit'); renderErpView(); }));
    body.querySelectorAll('[data-ec-del]').forEach((b) => b.addEventListener('click', async () => {
      const r = await ErpStore.deleteCustomer(b.getAttribute('data-ec-del'));
      Utils.showToast(r.archived ? 'Customer archived (has financial history)' : 'Customer deleted', 'info');
      renderErpView();
    }));
  }

  // ---- SUPPLIERS ----
  function renderSuppliersSection(body) {
    const sups = ErpStore.getSuppliers();
    const editing = sups.find((s) => s.id === editingSupplierId) || null;
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-4">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">${editing ? 'Edit Supplier' : 'Add Supplier'}</h6>
            <div class="row g-2 small">
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="esName" placeholder="Supplier Name *" value="${Utils.escapeHtml(editing?.name || '')}"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="esMob" placeholder="Contact" value="${Utils.escapeHtml(editing?.mobile || '')}"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="esGstin" placeholder="GSTIN" value="${Utils.escapeHtml(editing?.gstin || '')}"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="esAddr" placeholder="Address" value="${Utils.escapeHtml(editing?.address || '')}"></div>
            </div>
            <button type="button" class="btn btn-primary btn-sm mt-3 w-100" id="esSaveBtn">${editing ? 'Update' : 'Add Supplier'}</button>
          </div>
        </div>
        <div class="col-12 col-lg-8">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Suppliers (${sups.length})</h6>
            <table class="table table-sm small mb-0">
              <thead class="table-light"><tr><th>Supplier</th><th>Mobile</th><th class="text-end">Payable</th><th></th></tr></thead>
              <tbody>${sups.length === 0 ? '<tr><td colspan="4" class="text-center text-muted py-3">No suppliers yet.</td></tr>' : sups.map((s) => `
                <tr><td>${Utils.escapeHtml(s.name)}</td><td>${Utils.escapeHtml(s.mobile || '-')}</td><td class="text-end">${fmt(s.outstandingBalance)}</td>
                <td><button type="button" class="btn btn-sm btn-outline-primary" data-es-edit="${s.id}"><i class="bi bi-pencil"></i></button></td></tr>
              `).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#esSaveBtn')?.addEventListener('click', async () => {
      try {
        await ErpStore.saveSupplier({ ...(editing || {}), name: body.querySelector('#esName').value, mobile: body.querySelector('#esMob').value, gstin: body.querySelector('#esGstin').value, address: body.querySelector('#esAddr').value });
        editingSupplierId = '';
        Utils.showToast('Supplier saved', 'success');
        renderErpView();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
    body.querySelectorAll('[data-es-edit]').forEach((b) => b.addEventListener('click', () => { editingSupplierId = b.getAttribute('data-es-edit'); renderErpView(); }));
  }

  // ---- PURCHASES ----
  function renderPurchasesSection(body) {
    const prods = ErpStore.getProducts();
    const sups = ErpStore.getSuppliers();
    const purs = ErpStore.getPurchases();
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-5">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Record Purchase Entry</h6>
            <div class="row g-2 small">
              <div class="col-6"><select class="form-select form-select-sm" id="purSup"><option value="">Direct Supplier</option>${sups.map((s) => `<option value="${s.id}">${Utils.escapeHtml(s.name)}</option>`).join('')}</select></div>
              <div class="col-6"><input type="date" class="form-control form-control-sm" id="purDate" value="${new Date().toISOString().slice(0, 10)}"></div>
              <div class="col-12"><select class="form-select form-select-sm" id="purProd">${prods.map((p) => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join('')}</select></div>
              <div class="col-4"><input type="number" step="any" class="form-control form-control-sm" id="purQty" placeholder="Qty" value="10"></div>
              <div class="col-4"><input type="number" step="any" class="form-control form-control-sm" id="purPrice" placeholder="Cost/Unit" value="100"></div>
              <div class="col-4"><input type="number" step="any" class="form-control form-control-sm" id="purTax" placeholder="Tax %" value="18"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="purBatch" placeholder="Batch No (Opt)"></div>
              <div class="col-6"><input type="date" class="form-control form-control-sm" id="purExp" title="Expiry Date"></div>
            </div>
            <button type="button" class="btn btn-primary btn-sm mt-3 w-100" id="purSaveBtn">Complete Purchase &amp; Add Stock</button>
          </div>
        </div>
        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Purchase History (${purs.length})</h6>
            <table class="table table-sm small mb-0">
              <thead class="table-light"><tr><th>Purchase #</th><th>Date</th><th>Supplier</th><th class="text-end">Total</th><th>Status</th></tr></thead>
              <tbody>${purs.length === 0 ? '<tr><td colspan="5" class="text-center text-muted py-3">No purchases recorded.</td></tr>' : purs.map((p) => `
                <tr><td class="fw-bold">${Utils.escapeHtml(p.purchaseNumber)}</td><td>${p.date}</td><td>${Utils.escapeHtml(p.supplierName)}</td><td class="text-end">${fmt(p.totalAmount)}</td><td><span class="badge bg-success">${p.paymentStatus}</span></td></tr>
              `).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#purSaveBtn')?.addEventListener('click', async () => {
      try {
        const pid = body.querySelector('#purProd').value;
        if (!pid) return Utils.showToast('Add a product first', 'warning');
        const qty = Number(body.querySelector('#purQty').value);
        const price = Number(body.querySelector('#purPrice').value);
        const taxRate = Number(body.querySelector('#purTax').value) || 0;
        const supId = body.querySelector('#purSup').value;
        const sup = sups.find((s) => s.id === supId);
        const total = qty * price * (1 + taxRate / 100);
        await ErpStore.completePurchase({
          supplierId: supId,
          supplierName: sup?.name || 'Direct Supplier',
          date: body.querySelector('#purDate').value,
          items: [{ productId: pid, qty, purchasePrice: price, taxRate, batchNumber: body.querySelector('#purBatch').value, expiryDate: body.querySelector('#purExp').value }],
          paidAmount: total
        });
        Utils.showToast('Purchase saved & stock updated', 'success');
        renderErpView();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
  }

  // ---- EXPENSES ----
  function renderExpensesSection(body) {
    const exps = ErpStore.getExpenses();
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-4">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Add Business Expense</h6>
            <div class="row g-2 small">
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="exCat" value="Rent / Utilities" placeholder="Category"></div>
              <div class="col-6"><input type="date" class="form-control form-control-sm" id="exDate" value="${new Date().toISOString().slice(0, 10)}"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="exDesc" placeholder="Description *"></div>
              <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="exAmt" placeholder="Amount *"></div>
              <div class="col-6"><select class="form-select form-select-sm" id="exMethod"><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Card</option></select></div>
            </div>
            <button type="button" class="btn btn-primary btn-sm mt-3 w-100" id="exSaveBtn">Save Expense</button>
          </div>
        </div>
        <div class="col-12 col-lg-8">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Expenses (${exps.length})</h6>
            <table class="table table-sm small mb-0">
              <thead class="table-light"><tr><th>Date</th><th>Category</th><th>Description</th><th class="text-end">Amount</th><th></th></tr></thead>
              <tbody>${exps.length === 0 ? '<tr><td colspan="5" class="text-center text-muted py-3">No expenses recorded.</td></tr>' : exps.map((e) => `
                <tr><td>${e.date}</td><td>${Utils.escapeHtml(e.category)}</td><td>${Utils.escapeHtml(e.description)}</td><td class="text-end fw-semibold">${fmt(e.amount)}</td>
                <td><button type="button" class="btn btn-sm btn-outline-danger" data-ex-del="${e.id}"><i class="bi bi-trash"></i></button></td></tr>
              `).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#exSaveBtn')?.addEventListener('click', async () => {
      try {
        await ErpStore.saveExpense({
          category: body.querySelector('#exCat').value,
          date: body.querySelector('#exDate').value,
          description: body.querySelector('#exDesc').value,
          amount: Number(body.querySelector('#exAmt').value),
          paymentMethod: body.querySelector('#exMethod').value
        });
        Utils.showToast('Expense recorded', 'success');
        renderErpView();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
    body.querySelectorAll('[data-ex-del]').forEach((b) => b.addEventListener('click', async () => {
      await ErpStore.deleteExpense(b.getAttribute('data-ex-del'));
      renderErpView();
    }));
  }

  // ---- KHATA / CREDIT & PARTY LEDGER ----
  let activeKhataCustId = '';

  function renderKhataSection(body) {
    const custs = ErpStore.getCustomers();
    const withDue = custs.filter((c) => (c.outstandingBalance || 0) > 0);
    const fmt = (n) => ErpStore.formatMoney(n);
    const biz = ErpStore.getSettings().businessName || 'VinnerTECH Store';
    const ledger = activeKhataCustId ? ErpStore.buildPartyLedger(activeKhataCustId, 'customer') : null;

    body.innerHTML = `
      <div class="spt-card p-3 mb-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <h5 class="fw-bold mb-0"><i class="bi bi-journal-check text-danger me-2"></i>Party Khata &amp; Credit Ledger</h5>
          <span class="badge bg-danger-subtle text-danger">${withDue.length} Pending</span>
        </div>
        <div class="table-responsive">
          <table class="table table-sm align-middle small mb-0">
            <thead class="table-light"><tr><th>Customer</th><th>Mobile</th><th class="text-end">Outstanding</th><th>Actions</th></tr></thead>
            <tbody>${custs.length === 0 ? '<tr><td colspan="4" class="text-center text-muted py-4">No customers yet.</td></tr>' : custs.map((c) => {
              const due = Number(c.outstandingBalance || 0);
              const waNum = String(c.whatsapp || c.mobile || '').replace(/\D/g, '');
              const waText = encodeURIComponent(`Hello ${c.name}, gentle payment reminder from ${biz}. Outstanding balance: ${fmt(due)}. Thank you.`);
              return `
                <tr>
                  <td class="fw-semibold">${Utils.escapeHtml(c.name)}</td>
                  <td>${Utils.escapeHtml(c.mobile || '-')}</td>
                  <td class="text-end ${due > 0 ? 'text-danger fw-bold' : 'text-success'}">${fmt(due)}</td>
                  <td>
                    <div class="d-flex flex-wrap gap-1">
                      <button type="button" class="btn btn-sm btn-outline-primary" data-kh-ledger="${c.id}">Ledger</button>
                      ${due > 0 ? `<button type="button" class="btn btn-sm btn-success" data-kh-pay="${c.id}">Collect</button>` : ''}
                      ${due > 0 && waNum ? `<a class="btn btn-sm btn-outline-success" href="https://wa.me/${waNum}?text=${waText}" target="_blank" rel="noopener"><i class="bi bi-whatsapp"></i></a>` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}</tbody>
          </table>
        </div>
      </div>

      ${ledger ? `
        <div class="spt-card p-3">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <div>
              <h6 class="fw-bold mb-0">Ledger Statement: ${Utils.escapeHtml(ledger.party?.name || '')}</h6>
              <small class="text-muted">Closing Balance: <strong class="${ledger.closingBalance > 0 ? 'text-danger' : 'text-success'}">${fmt(ledger.closingBalance)}</strong></small>
            </div>
            <div class="d-flex gap-1">
              <button type="button" class="btn btn-sm btn-outline-secondary" id="khExpLedgerCsv">Export CSV</button>
              <button type="button" class="btn btn-sm btn-outline-dark" id="khCloseLedger">Close</button>
            </div>
          </div>
          <div class="table-responsive">
            <table class="table table-bordered table-sm small mb-0">
              <thead class="table-light"><tr><th>Date</th><th>Voucher #</th><th>Type</th><th class="text-end">Debit</th><th class="text-end">Credit</th><th class="text-end">Running Bal</th></tr></thead>
              <tbody>${ledger.rows.map((r) => `
                <tr>
                  <td>${Utils.escapeHtml(r.date || '-')}</td>
                  <td class="font-monospace">${Utils.escapeHtml(r.voucherNo)}</td>
                  <td>${Utils.escapeHtml(r.type)}</td>
                  <td class="text-end">${r.debit ? fmt(r.debit) : '-'}</td>
                  <td class="text-end">${r.credit ? fmt(r.credit) : '-'}</td>
                  <td class="text-end fw-bold">${fmt(r.runningBalance)}</td>
                </tr>
              `).join('') || '<tr><td colspan="6" class="text-center text-muted">No ledger entries yet.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      ` : ''}
    `;

    body.querySelectorAll('[data-kh-ledger]').forEach((b) => b.addEventListener('click', () => {
      activeKhataCustId = b.getAttribute('data-kh-ledger');
      renderErpView();
    }));
    body.querySelector('#khCloseLedger')?.addEventListener('click', () => { activeKhataCustId = ''; renderErpView(); });
    body.querySelector('#khExpLedgerCsv')?.addEventListener('click', () => {
      if (!ledger) return;
      const csv = Utils.toCsv(['Date', 'Voucher', 'Type', 'Debit', 'Credit', 'Balance'], ledger.rows.map((r) => [r.date || '', r.voucherNo, r.type, r.debit, r.credit, r.runningBalance]));
      Utils.downloadFile(`khata-${(ledger.party?.name || 'party').replace(/\s+/g, '-').toLowerCase()}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
    });
    body.querySelectorAll('[data-kh-pay]').forEach((b) => {
      b.addEventListener('click', async () => {
        const c = custs.find((x) => x.id === b.getAttribute('data-kh-pay'));
        if (!c) return;
        const amt = Number(window.prompt(`Collect payment from ${c.name} (Due: ${c.outstandingBalance}):`, String(c.outstandingBalance)));
        if (Number.isNaN(amt) || amt <= 0) return;
        await ErpStore.recordAdditionalPayment({ customerId: c.id, amount: amt, method: 'Cash' });
        Utils.showToast('Credit payment collected & posted to ledger', 'success');
        renderErpView();
      });
    });
  }

  // ---- QUOTATIONS / ESTIMATES + ONE-CLICK CONVERT TO INVOICE ----
  function renderQuotationsSection(body) {
    const quotes = ErpStore.getQuotations();
    const custs = ErpStore.getCustomers();
    const prods = ErpStore.getProducts();
    const fmt = (n) => ErpStore.formatMoney(n);

    body.innerHTML = `
      <div class="spt-card p-3 mb-3">
        <h5 class="fw-bold mb-3"><i class="bi bi-file-earmark-text text-primary me-2"></i>Create Quotation / Estimate</h5>
        <div class="row g-2">
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold">Customer</label>
            <select class="form-select form-select-sm" id="qtnCustSel">
              <option value="">Walk-in Customer</option>
              ${custs.map((c) => `<option value="${c.id}">${Utils.escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold">Product / Item</label>
            <select class="form-select form-select-sm" id="qtnProdSel">
              <option value="">-- Custom Item --</option>
              ${prods.map((p) => `<option value="${p.id}" data-price="${p.sellingPrice}" data-gst="${p.gstRate}" data-unit="${p.unit}">${Utils.escapeHtml(p.name)} (${fmt(p.sellingPrice)})</option>`).join('')}
            </select>
          </div>
          <div class="col-6 col-md-2">
            <label class="form-label small fw-semibold">Qty</label>
            <input type="number" step="0.01" class="form-control form-control-sm" id="qtnQty" value="1">
          </div>
          <div class="col-6 col-md-2">
            <label class="form-label small fw-semibold">Rate (₹)</label>
            <input type="number" step="0.01" class="form-control form-control-sm" id="qtnRate" value="0">
          </div>
          <div class="col-6 col-md-4">
            <input type="text" class="form-control form-control-sm" id="qtnItemName" placeholder="Item / Service description">
          </div>
          <div class="col-3 col-md-2">
            <input type="number" class="form-control form-control-sm" id="qtnGst" value="18" placeholder="GST %">
          </div>
          <div class="col-3 col-md-2">
            <input type="date" class="form-control form-control-sm" id="qtnValid" title="Valid Until">
          </div>
          <div class="col-12 col-md-4 d-grid">
            <button type="button" class="btn btn-sm btn-primary" id="qtnSaveBtn"><i class="bi bi-plus-circle me-1"></i>Save Quotation</button>
          </div>
        </div>
      </div>

      <div class="spt-card p-3">
        <h6 class="fw-bold mb-2">Saved Quotations &amp; Estimates (${quotes.length})</h6>
        <div class="table-responsive">
          <table class="table table-sm align-middle small mb-0">
            <thead class="table-light"><tr><th>Quote #</th><th>Date</th><th>Customer</th><th class="text-end">Total</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>${quotes.length === 0 ? '<tr><td colspan="6" class="text-center text-muted py-3">No quotations yet.</td></tr>' : quotes.map((q) => `
              <tr>
                <td class="fw-semibold font-monospace">${Utils.escapeHtml(q.quoteNumber)}</td>
                <td>${Utils.escapeHtml(q.date)}</td>
                <td>${Utils.escapeHtml(q.customerSnapshot?.name || 'Walk-in')}</td>
                <td class="text-end fw-bold">${fmt(q.grandTotal)}</td>
                <td><span class="badge ${q.status === 'converted' ? 'bg-success' : 'bg-info'}">${Utils.escapeHtml(q.status)}</span></td>
                <td>
                  ${q.status !== 'converted' ? `<button type="button" class="btn btn-sm btn-success" data-qtn-conv="${q.id}">Convert to Invoice</button>` : '<span class="text-muted">Converted</span>'}
                </td>
              </tr>
            `).join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelector('#qtnProdSel')?.addEventListener('change', (e) => {
      const opt = e.target.selectedOptions?.[0];
      if (!opt || !opt.value) return;
      const p = prods.find((x) => x.id === opt.value);
      if (!p) return;
      body.querySelector('#qtnItemName').value = p.name;
      body.querySelector('#qtnRate').value = p.sellingPrice;
      body.querySelector('#qtnGst').value = p.gstRate;
    });

    body.querySelector('#qtnSaveBtn')?.addEventListener('click', async () => {
      const cid = body.querySelector('#qtnCustSel').value;
      const pid = body.querySelector('#qtnProdSel').value;
      const p = prods.find((x) => x.id === pid);
      const cust = custs.find((x) => x.id === cid);
      const name = body.querySelector('#qtnItemName').value.trim() || p?.name || 'Item';
      const qty = Number(body.querySelector('#qtnQty').value) || 1;
      const unitPrice = Number(body.querySelector('#qtnRate').value) || 0;
      const taxRate = Number(body.querySelector('#qtnGst').value) || 0;
      await ErpStore.saveQuotation({
        customerId: cid,
        customerSnapshot: cust || { name: 'Walk-in Customer' },
        validUntil: body.querySelector('#qtnValid').value,
        items: [{ productId: pid, name, qty, unit: p?.unit || 'pcs', unitPrice, taxRate }]
      });
      Utils.showToast('Quotation saved', 'success');
      renderErpView();
    });

    body.querySelectorAll('[data-qtn-conv]').forEach((b) => b.addEventListener('click', async () => {
      try {
        const inv = await ErpStore.convertQuotationToSale(b.getAttribute('data-qtn-conv'));
        Utils.showToast(`Converted to Invoice ${inv.invoiceNumber}!`, 'success');
        renderErpView();
      } catch (err) {
        Utils.showToast(err.message, 'danger');
      }
    }));
  }

  // ---- SALES & PURCHASE RETURNS (CREDIT / DEBIT NOTES) ----
  function renderReturnsSection(body) {
    const rets = ErpStore.getReturns();
    const prods = ErpStore.getProducts();
    const custs = ErpStore.getCustomers();
    const fmt = (n) => ErpStore.formatMoney(n);

    body.innerHTML = `
      <div class="spt-card p-3 mb-3">
        <h5 class="fw-bold mb-3"><i class="bi bi-arrow-return-left text-warning me-2"></i>Sales Return (Credit Note) / Purchase Return (Debit Note)</h5>
        <div class="row g-2">
          <div class="col-6 col-md-3">
            <label class="form-label small fw-semibold">Return Type</label>
            <select class="form-select form-select-sm" id="retTypeSel">
              <option value="sales_return">Sales Return (Credit Note)</option>
              <option value="purchase_return">Purchase Return (Debit Note)</option>
            </select>
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-semibold">Party</label>
            <select class="form-select form-select-sm" id="retPartySel">
              <option value="">Walk-in / Cash</option>
              ${custs.map((c) => `<option value="${c.id}">${Utils.escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-12 col-md-3">
            <label class="form-label small fw-semibold">Product</label>
            <select class="form-select form-select-sm" id="retProdSel">
              ${prods.map((p) => `<option value="${p.id}">${Utils.escapeHtml(p.name)} (${fmt(p.sellingPrice)})</option>`).join('')}
            </select>
          </div>
          <div class="col-4 col-md-1">
            <label class="form-label small fw-semibold">Qty</label>
            <input type="number" step="0.01" class="form-control form-control-sm" id="retQty" value="1">
          </div>
          <div class="col-4 col-md-2">
            <label class="form-label small fw-semibold">Refund Mode</label>
            <select class="form-select form-select-sm" id="retModeSel">
              <option value="Cash">Cash</option><option value="UPI">UPI</option><option value="Bank">Bank</option><option value="Credit">Party Credit</option>
            </select>
          </div>
          <div class="col-8 col-md-9">
            <input type="text" class="form-control form-control-sm" id="retReason" placeholder="Reason for return (optional)">
          </div>
          <div class="col-4 col-md-3 d-grid">
            <button type="button" class="btn btn-sm btn-warning fw-semibold" id="retSaveBtn">Record Return</button>
          </div>
        </div>
      </div>

      <div class="spt-card p-3">
        <h6 class="fw-bold mb-2">Credit &amp; Debit Notes (${rets.length})</h6>
        <div class="table-responsive">
          <table class="table table-sm align-middle small mb-0">
            <thead class="table-light"><tr><th>Note #</th><th>Date</th><th>Type</th><th>Party</th><th class="text-end">Amount</th><th>Reason</th></tr></thead>
            <tbody>${rets.length === 0 ? '<tr><td colspan="6" class="text-center text-muted py-3">No returns recorded yet.</td></tr>' : rets.map((r) => `
              <tr>
                <td class="font-monospace fw-semibold">${Utils.escapeHtml(r.returnNumber)}</td>
                <td>${Utils.escapeHtml(r.date)}</td>
                <td><span class="badge ${r.returnType === 'sales_return' ? 'bg-info' : 'bg-secondary'}">${r.returnType === 'sales_return' ? 'Credit Note' : 'Debit Note'}</span></td>
                <td>${Utils.escapeHtml(r.partyName)}</td>
                <td class="text-end fw-bold">${fmt(r.grandTotal)}</td>
                <td>${Utils.escapeHtml(r.reason || '-')}</td>
              </tr>
            `).join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelector('#retSaveBtn')?.addEventListener('click', async () => {
      const pid = body.querySelector('#retProdSel').value;
      const p = prods.find((x) => x.id === pid);
      if (!p) { Utils.showToast('Add a product first', 'warning'); return; }
      const partyId = body.querySelector('#retPartySel').value;
      const party = custs.find((x) => x.id === partyId);
      const qty = Number(body.querySelector('#retQty').value) || 1;
      const returnType = body.querySelector('#retTypeSel').value;
      await ErpStore.createReturn({
        returnType,
        partyId,
        partyName: party?.name || 'Walk-in / Cash',
        refundMode: body.querySelector('#retModeSel').value,
        reason: body.querySelector('#retReason').value.trim(),
        items: [{
          productId: p.id,
          name: p.name,
          qty,
          unit: p.unit,
          unitPrice: returnType === 'sales_return' ? p.sellingPrice : p.purchasePrice,
          taxRate: p.gstRate
        }]
      });
      Utils.showToast('Return recorded & stock/accounting updated!', 'success');
      renderErpView();
    });
  }

  // ---- DOUBLE-ENTRY ACCOUNTING & FINANCIAL STATEMENTS ----
  let accSubTab = 'pnl';
  let accBookId = 'acc_cash';

  function renderAccountingSection(body) {
    const Acc = window.SPT.ErpAccounting;
    if (!Acc) { body.innerHTML = '<div class="alert alert-warning">Accounting engine loading...</div>'; return; }
    const fmt = (n) => ErpStore.formatMoney(n);
    const cb = Acc.getCashBankSummary();
    const tb = Acc.buildTrialBalance();
    const pnl = Acc.buildProfitAndLoss();
    const bs = Acc.buildBalanceSheet();
    const book = Acc.buildCashBankBook({ accountId: accBookId });
    const recAge = Acc.buildAgeingReport(ErpStore.getInvoices());

    body.innerHTML = `
      <div class="row g-2 mb-3">
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Cash in Hand</div><div class="fs-5 fw-bold text-success">${fmt(cb.cash)}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Bank Balance</div><div class="fs-5 fw-bold text-primary">${fmt(cb.bank)}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">UPI Balance</div><div class="fs-5 fw-bold text-info">${fmt(cb.upi)}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Net Profit (P&amp;L)</div><div class="fs-5 fw-bold ${pnl.netProfit >= 0 ? 'text-success' : 'text-danger'}">${fmt(pnl.netProfit)}</div></div></div>
      </div>

      <div class="spt-card p-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div class="btn-group btn-group-sm flex-wrap">
            <button type="button" class="btn ${accSubTab === 'pnl' ? 'btn-primary' : 'btn-outline-secondary'}" data-acctab="pnl">P&amp;L</button>
            <button type="button" class="btn ${accSubTab === 'tb' ? 'btn-primary' : 'btn-outline-secondary'}" data-acctab="tb">Trial Balance</button>
            <button type="button" class="btn ${accSubTab === 'bs' ? 'btn-primary' : 'btn-outline-secondary'}" data-acctab="bs">Balance Sheet</button>
            <button type="button" class="btn ${accSubTab === 'cashbook' ? 'btn-primary' : 'btn-outline-secondary'}" data-acctab="cashbook">Cash/Bank Book</button>
            <button type="button" class="btn ${accSubTab === 'ageing' ? 'btn-primary' : 'btn-outline-secondary'}" data-acctab="ageing">Ageing</button>
            <button type="button" class="btn ${accSubTab === 'journals' ? 'btn-primary' : 'btn-outline-secondary'}" data-acctab="journals">Day Book (${Acc.getJournals().length})</button>
          </div>
          <button type="button" class="btn btn-sm btn-success" id="accExpXlsxBtn"><i class="bi bi-file-earmark-excel me-1"></i>Export Accounting .XLSX</button>
        </div>

        ${accSubTab === 'pnl' ? `
          <div class="row g-3">
            <div class="col-12 col-md-6">
              <h6 class="fw-bold text-success">Income (${fmt(pnl.totalIncome)})</h6>
              <table class="table table-sm small"><tbody>${pnl.incomeRows.map((r) => `<tr><td>${Utils.escapeHtml(r.name)}</td><td class="text-end fw-semibold">${fmt(r.amount)}</td></tr>`).join('') || '<tr><td class="text-muted">No income entries</td></tr>'}</tbody></table>
            </div>
            <div class="col-12 col-md-6">
              <h6 class="fw-bold text-danger">Expenses (${fmt(pnl.totalExpense)})</h6>
              <table class="table table-sm small"><tbody>${pnl.expenseRows.map((r) => `<tr><td>${Utils.escapeHtml(r.name)}</td><td class="text-end fw-semibold">${fmt(r.amount)}</td></tr>`).join('') || '<tr><td class="text-muted">No expense entries</td></tr>'}</tbody></table>
            </div>
          </div>
        ` : accSubTab === 'tb' ? `
          <div class="mb-2"><span class="badge ${tb.isBalanced ? 'bg-success' : 'bg-danger'}">${tb.isBalanced ? 'Balanced: Debit = Credit' : 'Unbalanced'}</span></div>
          <table class="table table-sm small mb-0"><thead class="table-light"><tr><th>Code</th><th>Account</th><th class="text-end">Debit</th><th class="text-end">Credit</th></tr></thead>
            <tbody>${tb.rows.map((r) => `<tr><td>${r.code}</td><td>${Utils.escapeHtml(r.name)}</td><td class="text-end">${r.debit ? fmt(r.debit) : '-'}</td><td class="text-end">${r.credit ? fmt(r.credit) : '-'}</td></tr>`).join('')}</tbody>
            <tfoot class="table-light fw-bold"><tr><td colspan="2">Total</td><td class="text-end">${fmt(tb.totalDebit)}</td><td class="text-end">${fmt(tb.totalCredit)}</td></tr></tfoot>
          </table>
        ` : accSubTab === 'bs' ? `
          <div class="row g-3">
            <div class="col-12 col-md-6"><h6 class="fw-bold">Assets (${fmt(bs.totalAssets)})</h6><table class="table table-sm small"><tbody>${bs.assetRows.map((r) => `<tr><td>${Utils.escapeHtml(r.name)}</td><td class="text-end">${fmt(r.amount)}</td></tr>`).join('')}</tbody></table></div>
            <div class="col-12 col-md-6"><h6 class="fw-bold">Liabilities &amp; Equity (${fmt(bs.totalLiabilitiesAndEquity)})</h6><table class="table table-sm small"><tbody>${[...bs.liabilityRows, ...bs.equityRows].map((r) => `<tr><td>${Utils.escapeHtml(r.name)}</td><td class="text-end">${fmt(r.amount)}</td></tr>`).join('')}</tbody></table></div>
          </div>
        ` : accSubTab === 'cashbook' ? `
          <div class="d-flex gap-2 mb-2">
            <select class="form-select form-select-sm w-auto" id="accBookSel">
              <option value="acc_cash" ${accBookId === 'acc_cash' ? 'selected' : ''}>Cash in Hand</option>
              <option value="acc_bank" ${accBookId === 'acc_bank' ? 'selected' : ''}>Bank Account</option>
              <option value="acc_upi" ${accBookId === 'acc_upi' ? 'selected' : ''}>UPI Account</option>
            </select>
            <span class="badge bg-primary align-self-center">Closing: ${fmt(book.closingBalance)}</span>
          </div>
          <div class="table-responsive"><table class="table table-sm small mb-0"><thead class="table-light"><tr><th>Date</th><th>Voucher</th><th>Narration</th><th class="text-end">In (Dr)</th><th class="text-end">Out (Cr)</th><th class="text-end">Balance</th></tr></thead>
            <tbody>${book.entries.map((e) => `<tr><td>${e.date}</td><td class="font-monospace">${Utils.escapeHtml(e.voucherNo)}</td><td>${Utils.escapeHtml(e.narration)}</td><td class="text-end text-success">${e.debit ? fmt(e.debit) : '-'}</td><td class="text-end text-danger">${e.credit ? fmt(e.credit) : '-'}</td><td class="text-end fw-bold">${fmt(e.balance)}</td></tr>`).join('') || '<tr><td colspan="6" class="text-center text-muted">No entries</td></tr>'}</tbody>
          </table></div>
        ` : accSubTab === 'ageing' ? `
          <div class="row g-2 mb-2">
            ${Object.entries(recAge.buckets).map(([b, v]) => `<div class="col-6 col-md-3"><div class="p-2 border rounded small"><strong>${b} Days:</strong> ${fmt(v)}</div></div>`).join('')}
          </div>
          <table class="table table-sm small mb-0"><thead class="table-light"><tr><th>Invoice</th><th>Party</th><th>Due Date</th><th>Age</th><th class="text-end">Pending</th></tr></thead>
            <tbody>${recAge.rows.map((r) => `<tr><td class="font-monospace">${Utils.escapeHtml(r.number)}</td><td>${Utils.escapeHtml(r.party)}</td><td>${r.dueDate}</td><td>${r.days}d (${r.bucket})</td><td class="text-end fw-bold text-danger">${fmt(r.pending)}</td></tr>`).join('') || '<tr><td colspan="5" class="text-center text-muted">Zero overdue receivables</td></tr>'}</tbody>
          </table>
        ` : `
          <div class="table-responsive"><table class="table table-sm small mb-0"><thead class="table-light"><tr><th>Date</th><th>Type</th><th>Voucher #</th><th>Narration</th><th class="text-end">Amount</th></tr></thead>
            <tbody>${Acc.getJournals().map((j) => `<tr><td>${j.date}</td><td><span class="badge bg-secondary">${Utils.escapeHtml(j.voucherType)}</span></td><td class="font-monospace">${Utils.escapeHtml(j.voucherNo)}</td><td>${Utils.escapeHtml(j.narration)}</td><td class="text-end fw-bold">${fmt(j.totalAmount)}</td></tr>`).join('') || '<tr><td colspan="5" class="text-center text-muted">No journal entries yet</td></tr>'}</tbody>
          </table></div>
        `}
      </div>
    `;

    body.querySelectorAll('[data-acctab]').forEach((b) => b.addEventListener('click', () => { accSubTab = b.getAttribute('data-acctab'); renderErpView(); }));
    body.querySelector('#accBookSel')?.addEventListener('change', (e) => { accBookId = e.target.value; renderErpView(); });
    body.querySelector('#accExpXlsxBtn')?.addEventListener('click', async () => {
      const XLSX = window.SPT.StudioCore ? await window.SPT.StudioCore.loadXLSX() : window.XLSX;
      if (!XLSX) { Utils.showToast('SheetJS not loaded', 'warning'); return; }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Code', 'Account', 'Debit', 'Credit'], ...tb.rows.map((r) => [r.code, r.name, r.debit, r.credit]), ['', 'TOTAL', tb.totalDebit, tb.totalCredit]]), 'Trial Balance');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Type', 'Account', 'Amount'], ...pnl.incomeRows.map((r) => ['Income', r.name, r.amount]), ...pnl.expenseRows.map((r) => ['Expense', r.name, r.amount]), ['Net Profit', '', pnl.netProfit]]), 'Profit & Loss');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Date', 'Type', 'Voucher #', 'Narration', 'Amount'], ...Acc.getJournals().map((j) => [j.date, j.voucherType, j.voucherNo, j.narration, j.totalAmount])]), 'Day Book');
      XLSX.writeFile(wb, 'vsmart-accounting-reports.xlsx');
      Utils.showToast('Exported Accounting Reports (.xlsx)', 'success');
    });
  }

  // ---- KOT & SERVICE JOBS ----
  function renderKotSection(body) {
    const kots = ErpStore.getKots();
    body.innerHTML = `
      <div class="spt-card p-3">
        <h5 class="fw-bold mb-3"><i class="bi bi-cup-hot text-warning me-2"></i>Restaurant KOT Orders</h5>
        <div class="row g-2">
          ${kots.length === 0 ? '<div class="col-12 text-muted small">No KOTs yet. Create one from POS Billing.</div>' : kots.map((k) => `
            <div class="col-12 col-md-6 col-lg-4">
              <div class="p-3 rounded-3 border bg-body-tertiary">
                <div class="d-flex justify-content-between fw-bold"><span>${Utils.escapeHtml(k.kotNumber)} (Table ${Utils.escapeHtml(k.tableNo)})</span><span class="badge bg-primary">${Utils.escapeHtml(k.status)}</span></div>
                <div class="small text-muted mb-2">${Utils.escapeHtml(k.orderType)} ${k.tokenNo ? `• Token #${k.tokenNo}` : ''}</div>
                <ul class="small ps-3 mb-2">${(k.items || []).map((i) => `<li>${Utils.escapeHtml(i.name)} × ${i.qty}</li>`).join('')}</ul>
                <div class="d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-sm btn-outline-secondary" data-kot-print="${k.id}">Print KOT</button>
                  <button type="button" class="btn btn-sm btn-success" data-kot-bill="${k.id}">Convert to Bill</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    body.querySelectorAll('[data-kot-print]').forEach((b) => b.addEventListener('click', () => {
      const k = kots.find((x) => x.id === b.getAttribute('data-kot-print'));
      if (k) ErpInvoicePrint.printKotTicket(k);
    }));
    body.querySelectorAll('[data-kot-bill]').forEach((b) => b.addEventListener('click', () => {
      const k = kots.find((x) => x.id === b.getAttribute('data-kot-bill'));
      if (k) { ErpPos.loadKotIntoPos(k); activeSection = 'pos'; renderErpView(); }
    }));
  }

  function renderJobsSection(body) {
    const jobs = ErpStore.getJobs();
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-4">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">New Service / Repair Job Card</h6>
            <div class="row g-2 small">
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="jbCust" placeholder="Customer Name *"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="jbTech" placeholder="Technician"></div>
              <div class="col-6"><input type="text" class="form-control form-control-sm" id="jbWar" placeholder="Warranty"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm" id="jbDesc" placeholder="Service Description *"></div>
              <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="jbHrs" value="1" placeholder="Hours"></div>
              <div class="col-6"><input type="number" step="any" class="form-control form-control-sm" id="jbFee" value="500" placeholder="Rate/Hr"></div>
            </div>
            <button type="button" class="btn btn-primary btn-sm mt-3 w-100" id="jbSaveBtn">Save Job Card</button>
          </div>
        </div>
        <div class="col-12 col-lg-8">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Service Jobs (${jobs.length})</h6>
            <div class="d-flex flex-column gap-2">
              ${jobs.length === 0 ? '<div class="small text-muted">No service jobs yet.</div>' : jobs.map((j) => `
                <div class="p-2 rounded-3 border d-flex justify-content-between align-items-center">
                  <div class="small"><strong>${Utils.escapeHtml(j.jobNumber)}</strong> — ${Utils.escapeHtml(j.customerName)} (${Utils.escapeHtml(j.serviceDescription)})</div>
                  <button type="button" class="btn btn-sm btn-success" data-jb-bill="${j.id}">Bill Job</button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#jbSaveBtn')?.addEventListener('click', async () => {
      await ErpStore.saveServiceJob({
        customerName: body.querySelector('#jbCust').value || 'Customer',
        technician: body.querySelector('#jbTech').value,
        warranty: body.querySelector('#jbWar').value,
        serviceDescription: body.querySelector('#jbDesc').value || 'Service Charge',
        labourHours: Number(body.querySelector('#jbHrs').value) || 1,
        serviceCharge: Number(body.querySelector('#jbFee').value) || 0
      });
      Utils.showToast('Job card saved', 'success');
      renderErpView();
    });
    body.querySelectorAll('[data-jb-bill]').forEach((b) => b.addEventListener('click', () => {
      const j = jobs.find((x) => x.id === b.getAttribute('data-jb-bill'));
      if (j) { ErpPos.loadJobIntoPos(j); activeSection = 'pos'; renderErpView(); }
    }));
  }

  // ---- REPORTS ----
  function renderSalesReportsSection(body) {
    const invs = ErpReports.filterInvoices(reportFilters);
    const fmt = (n) => ErpStore.formatMoney(n);
    const totSales = invs.reduce((s, i) => s + i.grandTotal, 0);
    const totGst = invs.reduce((s, i) => s + i.taxTotal, 0);
    const totColl = invs.reduce((s, i) => s + i.amountReceived, 0);
    body.innerHTML = `
      <div class="spt-card p-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 class="fw-bold mb-0">Sales Reports (${invs.length} Invoices)</h5>
          <button type="button" class="btn btn-sm btn-outline-success" id="srCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Export CSV</button>
        </div>
        <div class="row g-2 mb-3 small">
          <div class="col-6 col-md-3"><input type="date" class="form-control form-control-sm" id="srFrom" value="${reportFilters.fromDate}"></div>
          <div class="col-6 col-md-3"><input type="date" class="form-control form-control-sm" id="srTo" value="${reportFilters.toDate}"></div>
          <div class="col-6 col-md-3"><select class="form-select form-select-sm" id="srStatus"><option value="">All Status</option><option ${reportFilters.status === 'Paid' ? 'selected' : ''}>Paid</option><option ${reportFilters.status === 'Partially Paid' ? 'selected' : ''}>Partially Paid</option><option ${reportFilters.status === 'Credit' ? 'selected' : ''}>Credit</option></select></div>
          <div class="col-6 col-md-3"><button type="button" class="btn btn-sm btn-primary w-100" id="srApplyBtn">Apply Filter</button></div>
        </div>
        <div class="d-flex flex-wrap gap-3 mb-3 small">
          <span>Sales: <strong>${fmt(totSales)}</strong></span>
          <span>GST: <strong>${fmt(totGst)}</strong></span>
          <span>Collected: <strong class="text-success">${fmt(totColl)}</strong></span>
        </div>
        <div class="table-responsive"><table class="table table-sm small mb-0"><thead class="table-light"><tr><th>Invoice #</th><th>Date</th><th>Customer</th><th class="text-end">Total</th><th>Status</th></tr></thead>
          <tbody>${invs.map((i) => `<tr><td>#${i.invoiceNumber}</td><td>${i.date}</td><td>${Utils.escapeHtml(i.customerSnapshot?.name || '')}</td><td class="text-end">${fmt(i.grandTotal)}</td><td>${i.paymentStatus}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
    body.querySelector('#srApplyBtn')?.addEventListener('click', () => {
      reportFilters.fromDate = body.querySelector('#srFrom').value;
      reportFilters.toDate = body.querySelector('#srTo').value;
      reportFilters.status = body.querySelector('#srStatus').value;
      renderErpView();
    });
    body.querySelector('#srCsvBtn')?.addEventListener('click', () => ErpReports.exportSalesCsv(invs));
  }

  function renderGstReportsSection(body) {
    const invs = ErpReports.filterInvoices(reportFilters);
    const gst = ErpReports.buildGstSummary(invs);
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="spt-card p-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 class="fw-bold mb-0">GST Reports &amp; Tax Summary</h5>
          <button type="button" class="btn btn-sm btn-outline-success" id="grCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Export GSTR-1-Oriented CSV</button>
        </div>
        <h6 class="fw-bold small">By Tax Rate</h6>
        <table class="table table-sm table-bordered small mb-3"><thead class="table-light"><tr><th>Rate</th><th class="text-end">Taxable</th><th class="text-end">CGST</th><th class="text-end">SGST</th><th class="text-end">IGST</th><th class="text-end">Total Tax</th></tr></thead>
          <tbody>${gst.byRate.map((r) => `<tr><td>${r.rate}</td><td class="text-end">${fmt(r.taxable)}</td><td class="text-end">${fmt(r.cgst)}</td><td class="text-end">${fmt(r.sgst)}</td><td class="text-end">${fmt(r.igst)}</td><td class="text-end fw-bold">${fmt(r.tax)}</td></tr>`).join('')}</tbody>
        </table>
        <h6 class="fw-bold small">By HSN / SAC</h6>
        <table class="table table-sm table-bordered small mb-0"><thead class="table-light"><tr><th>HSN/SAC</th><th class="text-end">Qty</th><th class="text-end">Taxable</th><th class="text-end">Total Tax</th></tr></thead>
          <tbody>${gst.byHsn.map((h) => `<tr><td>${Utils.escapeHtml(h.hsn)}</td><td class="text-end">${h.qty}</td><td class="text-end">${fmt(h.taxable)}</td><td class="text-end fw-bold">${fmt(h.tax)}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    `;
    body.querySelector('#grCsvBtn')?.addEventListener('click', () => ErpReports.exportGstr1Csv(invs));
  }

  function renderPaymentReportsSection(body) {
    const pays = ErpStore.getPayments();
    const fmt = (n) => ErpStore.formatMoney(n);
    body.innerHTML = `
      <div class="spt-card p-3">
        <h5 class="fw-bold mb-3">Payment Receipts (${pays.length})</h5>
        <table class="table table-sm small mb-0"><thead class="table-light"><tr><th>Date</th><th>Invoice #</th><th>Customer</th><th>Method</th><th class="text-end">Amount</th></tr></thead>
          <tbody>${pays.length === 0 ? '<tr><td colspan="5" class="text-center text-muted py-3">No payments recorded.</td></tr>' : pays.map((p) => `<tr><td>${p.date}</td><td>${Utils.escapeHtml(p.invoiceNumber || '-')}</td><td>${Utils.escapeHtml(p.customerName || 'Walk-in')}</td><td><span class="badge bg-primary-subtle text-primary">${p.method}</span></td><td class="text-end fw-bold">${fmt(p.amount)}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    `;
  }

  // ---- BUSINESS SETTINGS & MODE SWITCHER ----
  function renderBusinessSettingsSection(body) {
    const s = ErpStore.getSettings();
    body.innerHTML = `
      <div class="spt-card p-3 p-md-4">
        <h5 class="fw-bold mb-3"><i class="bi bi-building-gear text-primary me-2"></i>Business Mode &amp; Profile</h5>
        <div class="row g-2 mb-3">
          ${Object.values(ErpStore.BUSINESS_MODES).map((m) => `
            <div class="col-12 col-md-6 col-xl-4">
              <button type="button" class="btn w-100 h-100 text-start p-3 rounded-3 border ${s.businessMode === m.id ? 'btn-primary' : 'btn-outline-secondary text-body'}" data-set-mode="${m.id}">
                <div class="fw-bold"><i class="bi ${m.icon} me-1"></i>${m.label}</div>
                <div class="small ${s.businessMode === m.id ? 'opacity-75' : 'text-muted'} mt-1">${m.desc}</div>
              </button>
            </div>
          `).join('')}
        </div>
        <div class="row g-2 small">
          <div class="col-md-4"><label class="form-label mb-0 fw-semibold">Business Name</label><input type="text" class="form-control form-control-sm" id="bsName" value="${Utils.escapeHtml(s.businessName)}"></div>
          <div class="col-md-4"><label class="form-label mb-0 fw-semibold">Tagline</label><input type="text" class="form-control form-control-sm" id="bsTag" value="${Utils.escapeHtml(s.tagline)}"></div>
          <div class="col-md-4"><label class="form-label mb-0 fw-semibold">GSTIN</label><input type="text" class="form-control form-control-sm" id="bsGstin" value="${Utils.escapeHtml(s.gstin)}"></div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">Phone</label><input type="text" class="form-control form-control-sm" id="bsPhone" value="${Utils.escapeHtml(s.phone)}"></div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">Email</label><input type="email" class="form-control form-control-sm" id="bsEmail" value="${Utils.escapeHtml(s.email)}"></div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">State</label><input type="text" class="form-control form-control-sm" id="bsState" value="${Utils.escapeHtml(s.state)}"></div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">FSSAI (Restaurant)</label><input type="text" class="form-control form-control-sm" id="bsFssai" value="${Utils.escapeHtml(s.fssai)}"></div>
          <div class="col-md-8"><label class="form-label mb-0 fw-semibold">Address</label><input type="text" class="form-control form-control-sm" id="bsAddr" value="${Utils.escapeHtml(s.address)}"></div>
          <div class="col-md-4"><label class="form-label mb-0 fw-semibold">Business Logo</label><input type="file" accept="image/*" class="form-control form-control-sm" id="bsLogoFile"></div>
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" id="bsSaveBtn">Save Business Profile</button>
      </div>
    `;
    body.querySelectorAll('[data-set-mode]').forEach((b) => b.addEventListener('click', async () => {
      const mId = b.getAttribute('data-set-mode');
      const mMeta = ErpStore.BUSINESS_MODES[mId];
      await ErpStore.saveSettings({
        businessMode: mId,
        defaultLayout: mMeta.defaultLayout,
        trackStockDefault: mMeta.defaultTrackStock
      });
      Utils.showToast(`Switched to ${mMeta.label}`, 'success');
      renderErpView();
    }));
    body.querySelector('#bsLogoFile')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = async () => {
          const maxDim = 240;
          const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          await ErpStore.saveSettings({ logoBase64: canvas.toDataURL('image/png') });
          Utils.showToast('Business logo compressed & saved', 'success');
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    body.querySelector('#bsSaveBtn')?.addEventListener('click', async () => {
      await ErpStore.saveSettings({
        businessName: body.querySelector('#bsName').value,
        tagline: body.querySelector('#bsTag').value,
        gstin: body.querySelector('#bsGstin').value.toUpperCase(),
        phone: body.querySelector('#bsPhone').value,
        email: body.querySelector('#bsEmail').value,
        state: body.querySelector('#bsState').value,
        fssai: body.querySelector('#bsFssai').value,
        address: body.querySelector('#bsAddr').value
      });
      Utils.showToast('Business profile saved', 'success');
    });
  }

  // ---- INVOICE SETTINGS ----
  function renderInvoiceSettingsSection(body) {
    const s = ErpStore.getSettings();
    body.innerHTML = `
      <div class="spt-card p-3 p-md-4">
        <h5 class="fw-bold mb-3">Invoice, Tax &amp; Stock Configuration</h5>
        <div class="row g-2 small">
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">Invoice Prefix</label><input type="text" class="form-control form-control-sm" id="isPref" value="${Utils.escapeHtml(s.invoicePrefix)}"></div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">Next Seq #</label><input type="number" class="form-control form-control-sm" id="isSeq" value="${s.nextInvoiceSeq}"></div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">Default Layout</label>
            <select class="form-select form-select-sm" id="isLay"><option value="58mm" ${s.defaultLayout === '58mm' ? 'selected' : ''}>58mm</option><option value="80mm" ${s.defaultLayout === '80mm' ? 'selected' : ''}>80mm</option><option value="a5" ${s.defaultLayout === 'a5' ? 'selected' : ''}>A5</option><option value="a4" ${s.defaultLayout === 'a4' ? 'selected' : ''}>A4</option></select>
          </div>
          <div class="col-md-3"><label class="form-label mb-0 fw-semibold">Default Tax Mode</label>
            <select class="form-select form-select-sm" id="isTax"><option value="exclusive" ${s.taxMode === 'exclusive' ? 'selected' : ''}>GST Exclusive</option><option value="inclusive" ${s.taxMode === 'inclusive' ? 'selected' : ''}>GST Inclusive</option><option value="none" ${s.taxMode === 'none' ? 'selected' : ''}>Bill of Supply</option></select>
          </div>
          <div class="col-md-4"><label class="form-label mb-0 fw-semibold">UPI ID</label><input type="text" class="form-control form-control-sm" id="isUpi" value="${Utils.escapeHtml(s.upiId)}"></div>
          <div class="col-md-8"><label class="form-label mb-0 fw-semibold">Bank Details</label><input type="text" class="form-control form-control-sm" id="isBank" value="${Utils.escapeHtml(s.bankDetails)}"></div>
          <div class="col-12"><label class="form-label mb-0 fw-semibold">Footer Terms</label><input type="text" class="form-control form-control-sm" id="isTerms" value="${Utils.escapeHtml(s.footerTerms)}"></div>
          <div class="col-12 d-flex flex-wrap gap-3 mt-2">
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="isRound" ${s.enableRoundOff ? 'checked' : ''}><label class="form-check-label">Enable Round-Off</label></div>
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="isNeg" ${s.allowNegativeStock ? 'checked' : ''}><label class="form-check-label">Allow Negative Stock</label></div>
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="isExp" ${s.allowExpiredSale ? 'checked' : ''}><label class="form-check-label">Allow Expired Batch Sale</label></div>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" id="isSaveBtn">Save Invoice Settings</button>
      </div>
    `;
    body.querySelector('#isSaveBtn')?.addEventListener('click', async () => {
      await ErpStore.saveSettings({
        invoicePrefix: body.querySelector('#isPref').value,
        nextInvoiceSeq: Math.max(1, parseInt(body.querySelector('#isSeq').value, 10) || 1),
        defaultLayout: body.querySelector('#isLay').value,
        taxMode: body.querySelector('#isTax').value,
        upiId: body.querySelector('#isUpi').value,
        bankDetails: body.querySelector('#isBank').value,
        footerTerms: body.querySelector('#isTerms').value,
        enableRoundOff: body.querySelector('#isRound').checked,
        allowNegativeStock: body.querySelector('#isNeg').checked,
        allowExpiredSale: body.querySelector('#isExp').checked
      });
      Utils.showToast('Invoice settings saved', 'success');
    });
  }

  // ---- DATA IMPORT / EXPORT ----
  function renderImportExportSection(body) {
    const prods = ErpStore.getProducts();
    const bats = ErpStore.getBatches();
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Bulk Product CSV Import</h6>
            <div class="d-flex flex-wrap gap-2 mb-2">
              <button type="button" class="btn btn-sm btn-outline-primary" id="ieSampleBtn"><i class="bi bi-download me-1"></i>Download Sample CSV</button>
              <input type="file" accept=".csv,text/csv" class="form-control form-control-sm" id="ieFileInp" style="max-width:260px;">
            </div>
            <div id="iePreviewHost"></div>
          </div>
        </div>
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">CSV &amp; Backup Exports</h6>
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-sm btn-outline-success" id="ieExpAllBtn">Export All Products CSV</button>
              <button type="button" class="btn btn-sm btn-outline-warning" id="ieExpLowBtn">Export Low-Stock CSV</button>
              <button type="button" class="btn btn-sm btn-outline-info" id="ieExpBatBtn">Export Batches CSV</button>
              <button type="button" class="btn btn-sm btn-primary" id="ieGlobalBkpBtn">Open Global JSON Backup</button>
            </div>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#ieSampleBtn')?.addEventListener('click', () => ErpCsv.downloadSampleProductCsv());
    body.querySelector('#ieExpAllBtn')?.addEventListener('click', () => ErpCsv.exportProductsCsv(prods, 'vsmart-all-products.csv'));
    body.querySelector('#ieExpLowBtn')?.addEventListener('click', () => ErpCsv.exportProductsCsv(prods.filter((p) => p.trackStock && p.currentStock <= p.minStock), 'vsmart-low-stock.csv'));
    body.querySelector('#ieExpBatBtn')?.addEventListener('click', () => ErpCsv.exportBatchesCsv(bats, prods));
    body.querySelector('#ieGlobalBkpBtn')?.addEventListener('click', () => window.SPT.App.navigate('backup'));

    body.querySelector('#ieFileInp')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          csvImportState = ErpCsv.parseProductCsvPreview(reader.result);
          const { validItems, invalidRows } = ErpCsv.validateMappedRows(csvImportState.rows, csvImportState.autoMap);
          const host = body.querySelector('#iePreviewHost');
          host.innerHTML = `
            <div class="alert alert-info small py-2">Valid rows: <strong>${validItems.length}</strong> | Invalid rows: <strong>${invalidRows.length}</strong></div>
            <button type="button" class="btn btn-success btn-sm" id="ieConfirmImpBtn">Confirm &amp; Import ${validItems.length} Products</button>
          `;
          host.querySelector('#ieConfirmImpBtn')?.addEventListener('click', async () => {
            const res = await ErpCsv.commitProductImport(validItems, true);
            Utils.showToast(`Imported ${res.created} new, updated ${res.updated} existing`, 'success');
            renderErpView();
          });
        } catch (err) { Utils.showToast(err.message, 'error'); }
      };
      reader.readAsText(file);
    });
  }

  return {
    renderErpView,
    openSection: (sec) => { activeSection = sec; renderErpView(); },
    openNewProductWithBarcode: (code) => {
      editingProductId = '';
      draftVariations = [];
      prefillBarcode = code || '';
      activeSection = 'products';
      renderErpView();
    }
  };
})();
