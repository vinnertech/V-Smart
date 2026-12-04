/**
 * V-SmartApp by VinnerTECH - Smart POS Billing & Multi-Mode Invoice Creation
 */
window.SPT = window.SPT || {};

window.SPT.ErpPos = (() => {
  'use strict';

  const { Utils, ErpStore, ErpTax, ErpInvoicePrint } = window.SPT;

  let cart = [];
  let selectedCustomerId = '';
  let custSearch = '';
  let prodSearch = '';
  let catFilter = 'all';
  let priceTier = 'retail'; // 'retail' | 'wholesale'
  let taxMode = '';
  let placeOfSupply = '';
  let forceIgst = false;
  let invDiscType = 'flat';
  let invDiscVal = 0;
  let invLayout = '';
  let invDate = new Date().toISOString().slice(0, 10);
  let splitPayments = [{ method: 'Cash', amount: '' }];
  let modeMeta = {};
  let customFieldValues = [];

  function resetDraft() {
    const s = ErpStore.getSettings();
    cart = [];
    selectedCustomerId = '';
    custSearch = '';
    prodSearch = '';
    catFilter = 'all';
    taxMode = s.taxMode || 'exclusive';
    placeOfSupply = s.state || '';
    forceIgst = false;
    invDiscType = 'flat';
    invDiscVal = 0;
    invLayout = s.defaultLayout || 'a4';
    invDate = new Date().toISOString().slice(0, 10);
    splitPayments = [{ method: s.defaultPaymentMethod || 'Cash', amount: '' }];
    modeMeta = { orderType: 'Dine-In', tableNo: 'T1', tokenNo: '', instructions: '' };
    customFieldValues = (s.customFields || []).map((cf) => ({ ...cf, value: '' }));
  }

  function addProductToCart(prod) {
    const s = ErpStore.getSettings();
    const todayStr = new Date().toISOString().slice(0, 10);
    let batchId = '';
    let batchNumber = '';
    let expiryDate = '';

    if (s.businessMode === 'pharmacy') {
      const availBatches = ErpStore.getBatches()
        .filter((b) => b.productId === prod.id && Number(b.availableQty) > 0 && (s.allowExpiredSale || !b.expiryDate || b.expiryDate >= todayStr));
      if (availBatches.length > 0) {
        const b = availBatches[0];
        batchId = b.id;
        batchNumber = b.batchNumber;
        expiryDate = b.expiryDate;
      }
    }

    const unitPrice = priceTier === 'wholesale' && prod.wholesalePrice > 0 ? prod.wholesalePrice : prod.sellingPrice;
    const existing = cart.find((c) => c.productId === prod.id && c.batchId === batchId);
    if (existing) {
      existing.qty = ErpTax.round2(existing.qty + 1);
    } else {
      cart.push({
        productId: prod.id,
        name: prod.name,
        sku: prod.sku,
        hsnSac: prod.hsnSac || '',
        unit: prod.unit || 'pcs',
        qty: 1,
        unitPrice,
        discountType: 'flat',
        discountValue: 0,
        taxRate: Number(prod.taxRate) || 0,
        batchId,
        batchNumber,
        expiryDate
      });
    }
  }

  function addCustomLine() {
    cart.push({
      productId: '',
      name: 'Custom Service / Item',
      sku: '',
      hsnSac: '',
      unit: ErpStore.getSettings().businessMode === 'service' ? 'hour' : 'service',
      qty: 1,
      unitPrice: 0,
      discountType: 'flat',
      discountValue: 0,
      taxRate: 18,
      batchId: '',
      batchNumber: '',
      expiryDate: ''
    });
  }

  function computeCurrentTotals() {
    const s = ErpStore.getSettings();
    if (!taxMode) taxMode = s.taxMode || 'exclusive';
    if (!placeOfSupply) placeOfSupply = s.state || '';
    return ErpTax.calculateInvoice(cart, {
      taxMode,
      businessState: s.state,
      placeOfSupply,
      forceIgst,
      invoiceDiscountType: invDiscType,
      invoiceDiscountValue: invDiscVal,
      enableRoundOff: s.enableRoundOff
    });
  }

  function loadJobIntoPos(job) {
    resetDraft();
    selectedCustomerId = job.customerId || '';
    modeMeta = {
      jobNumber: job.jobNumber,
      technician: job.technician,
      complaint: job.complaint,
      warranty: job.warranty
    };
    cart.push({
      productId: '',
      name: job.serviceDescription || `Service (${job.jobNumber})`,
      sku: job.jobNumber,
      hsnSac: '9987',
      unit: 'hour',
      qty: job.labourHours || 1,
      unitPrice: job.serviceCharge || 0,
      discountType: 'flat',
      discountValue: 0,
      taxRate: 18
    });
  }

  function loadKotIntoPos(kot) {
    resetDraft();
    modeMeta = {
      orderType: kot.orderType,
      tableNo: kot.tableNo,
      tokenNo: kot.tokenNo,
      instructions: kot.instructions,
      kotNumber: kot.kotNumber
    };
    const prods = ErpStore.getProducts();
    (kot.items || []).forEach((ki) => {
      const p = prods.find((x) => x.id === ki.productId);
      cart.push({
        productId: ki.productId || '',
        name: ki.name,
        sku: p?.sku || '',
        hsnSac: p?.hsnSac || '',
        unit: p?.unit || 'pcs',
        qty: ki.qty || 1,
        unitPrice: ki.unitPrice || p?.sellingPrice || 0,
        discountType: 'flat',
        discountValue: 0,
        taxRate: p ? Number(p.taxRate || 0) : 5
      });
    });
  }

  function renderPosScreen(hostEl, { isPosQuick = true, onSaleCompleted } = {}) {
    if (!hostEl) return;
    const s = ErpStore.getSettings();
    if (!taxMode) taxMode = s.taxMode || 'exclusive';
    if (!invLayout) invLayout = s.defaultLayout || 'a4';
    if (!placeOfSupply) placeOfSupply = s.state || '';
    if (customFieldValues.length === 0 && s.customFields) {
      customFieldValues = s.customFields.map((cf) => ({ ...cf, value: '' }));
    }

    const mode = s.businessMode || 'retail';
    const prods = ErpStore.getProducts().filter((p) => p.active !== false);
    const cats = ['all', ...Array.from(new Set(prods.map((p) => p.category || 'General')))];
    const custs = ErpStore.getCustomers().filter((c) => c.active !== false);
    const fmt = (n) => ErpStore.formatMoney(n);
    const calc = computeCurrentTotals();

    // Auto-fill single payment amount if empty
    if (splitPayments.length === 1 && splitPayments[0].amount === '' && calc.grandTotal > 0) {
      splitPayments[0].amount = String(calc.grandTotal);
    }

    const filteredProds = prods.filter((p) => {
      if (catFilter !== 'all' && (p.category || 'General') !== catFilter) return false;
      if (prodSearch.trim()) {
        const q = prodSearch.toLowerCase().trim();
        return (`${p.name} ${p.sku} ${p.barcode || ''} ${p.hsnSac || ''}`).toLowerCase().includes(q);
      }
      return true;
    });

    const filteredCusts = custSearch.trim()
      ? custs.filter((c) => (`${c.name} ${c.mobile}`).toLowerCase().includes(custSearch.toLowerCase().trim()))
      : custs;

    const { invoiceNumber } = ErpStore.generateNextInvoiceNumber();

    hostEl.innerHTML = `
      <div class="row g-3">
        <!-- Left: Product / Service Catalog Picker -->
        <div class="col-12 col-lg-5 ${isPosQuick ? '' : 'order-lg-1'}">
          <div class="spt-card p-3 h-100">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-grid-3x3-gap text-primary me-1"></i>Catalog &amp; Quick Add</h6>
              <div class="d-flex gap-1">
                ${mode === 'retail' ? `
                  <select class="form-select form-select-sm" id="posPriceTier" style="width:auto;">
                    <option value="retail" ${priceTier === 'retail' ? 'selected' : ''}>Retail Price</option>
                    <option value="wholesale" ${priceTier === 'wholesale' ? 'selected' : ''}>Wholesale</option>
                  </select>
                ` : ''}
                <button type="button" class="btn btn-sm btn-outline-primary" id="posAddCustomLineBtn"><i class="bi bi-plus-circle me-1"></i>Custom Line</button>
              </div>
            </div>

            <div class="input-group input-group-sm mb-2">
              <span class="input-group-text"><i class="bi bi-upc-scan"></i></span>
              <input type="search" class="form-control" id="posProdSearch" placeholder="Search name, SKU, barcode (Enter to add)..." value="${Utils.escapeHtml(prodSearch)}">
            </div>

            <div class="d-flex flex-wrap gap-1 mb-2">
              ${cats.map((c) => `
                <button type="button" class="btn btn-sm py-0 px-2 ${catFilter === c ? 'btn-primary' : 'btn-outline-secondary'} rounded-pill" data-pos-cat="${Utils.escapeHtml(c)}">${c === 'all' ? 'All' : Utils.escapeHtml(c)}</button>
              `).join('')}
            </div>

            <div class="row g-2" style="max-height: 460px; overflow-y: auto;">
              ${filteredProds.length === 0 ? `
                <div class="col-12 text-center text-muted small py-4">
                  No products found. Add products in <strong>Products &amp; Services</strong> or click <strong>Custom Line</strong>.
                </div>
              ` : filteredProds.slice(0, 60).map((p) => {
                const price = priceTier === 'wholesale' && p.wholesalePrice > 0 ? p.wholesalePrice : p.sellingPrice;
                const low = p.trackStock && Number(p.currentStock) <= Number(p.minStock || 0);
                return `
                  <div class="col-6 col-sm-4 col-lg-6">
                    <button type="button" class="btn btn-outline-secondary w-100 h-100 text-start p-2 rounded-3 bg-body-tertiary text-body" data-pos-add="${p.id}">
                      <div class="fw-semibold small text-truncate">${Utils.escapeHtml(p.name)}</div>
                      <div class="d-flex justify-content-between align-items-center mt-1">
                        <span class="text-primary fw-bold small">${fmt(price)}</span>
                        ${p.trackStock ? `<span class="badge ${low ? 'bg-danger-subtle text-danger' : 'bg-secondary-subtle text-secondary'}" style="font-size:0.65rem;">${p.currentStock} ${Utils.escapeHtml(p.unit)}</span>` : `<span class="badge bg-info-subtle text-info" style="font-size:0.65rem;">${Utils.escapeHtml(p.unit)}</span>`}
                      </div>
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <!-- Right: Invoice Header, Items Table, Mode Fields, Totals & Payment -->
        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 pb-2 border-bottom">
              <div>
                <span class="badge bg-primary-subtle text-primary me-1">${Utils.escapeHtml(ErpStore.BUSINESS_MODES[mode]?.label || mode)}</span>
                <strong class="small">Next Invoice: #${Utils.escapeHtml(invoiceNumber)}</strong>
              </div>
              <div class="d-flex gap-2 align-items-center">
                <input type="date" class="form-control form-control-sm" id="posInvDate" value="${invDate}" style="width:auto;">
                <select class="form-select form-select-sm" id="posLayoutSel" style="width:auto;">
                  <option value="58mm" ${invLayout === '58mm' ? 'selected' : ''}>58mm</option>
                  <option value="80mm" ${invLayout === '80mm' ? 'selected' : ''}>80mm</option>
                  <option value="a5" ${invLayout === 'a5' ? 'selected' : ''}>A5</option>
                  <option value="a4" ${invLayout === 'a4' ? 'selected' : ''}>A4</option>
                </select>
              </div>
            </div>

            <!-- Customer + Tax Config -->
            <div class="row g-2 mb-2">
              <div class="col-12 col-md-6">
                <label class="form-label small fw-semibold mb-1">Customer</label>
                <div class="input-group input-group-sm">
                  <select class="form-select" id="posCustSel">
                    <option value="">Walk-in Customer</option>
                    ${filteredCusts.map((c) => `<option value="${c.id}" ${selectedCustomerId === c.id ? 'selected' : ''}>${Utils.escapeHtml(c.name)}${c.mobile ? ` (${c.mobile})` : ''}</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-outline-primary" id="posQuickCustBtn" title="Quick Add Customer"><i class="bi bi-person-plus"></i></button>
                </div>
              </div>
              <div class="col-6 col-md-3">
                <label class="form-label small fw-semibold mb-1">Tax Mode</label>
                <select class="form-select form-select-sm" id="posTaxMode">
                  <option value="exclusive" ${taxMode === 'exclusive' ? 'selected' : ''}>GST Exclusive</option>
                  <option value="inclusive" ${taxMode === 'inclusive' ? 'selected' : ''}>GST Inclusive</option>
                  <option value="none" ${taxMode === 'none' ? 'selected' : ''}>Bill of Supply (No GST)</option>
                </select>
              </div>
              <div class="col-6 col-md-3">
                <label class="form-label small fw-semibold mb-1">Place of Supply</label>
                <input type="text" class="form-control form-control-sm" id="posPosState" value="${Utils.escapeHtml(placeOfSupply)}" placeholder="State">
              </div>
            </div>

            <!-- Business Mode-Specific Fields -->
            ${renderModeFieldsHtml(mode)}

            <!-- Custom Invoice Fields -->
            ${(customFieldValues || []).some((cf) => cf.visible) ? `
              <div class="row g-2 mb-2">
                ${customFieldValues.map((cf, idx) => cf.visible ? `
                  <div class="col-6">
                    <label class="form-label small fw-semibold mb-1">${Utils.escapeHtml(cf.label)}${cf.required ? ' *' : ''}</label>
                    <input type="${cf.type === 'number' ? 'number' : (cf.type === 'date' ? 'date' : 'text')}" class="form-control form-control-sm pos-cf-inp" data-cf-idx="${idx}" value="${Utils.escapeHtml(cf.value || '')}">
                  </div>
                ` : '').join('')}
              </div>
            ` : ''}

            <!-- Cart Items Table -->
            <div class="table-responsive mb-2" style="max-height: 260px; overflow-y: auto;">
              <table class="table table-sm table-bordered align-middle mb-0 small">
                <thead class="table-light sticky-top">
                  <tr>
                    <th>Item</th>
                    <th style="width:90px;">Qty</th>
                    <th style="width:95px;">Rate</th>
                    <th style="width:75px;">Disc</th>
                    <th style="width:65px;">Tax%</th>
                    <th class="text-end">Total</th>
                    <th style="width:32px;"></th>
                  </tr>
                </thead>
                <tbody>
                  ${calc.items.length === 0 ? `
                    <tr><td colspan="7" class="text-center text-muted py-3">Tap any product on the left or click Custom Line to begin billing.</td></tr>
                  ` : calc.items.map((it, idx) => {
                    const itemBatches = mode === 'pharmacy' && it.productId
                      ? ErpStore.getBatches().filter((b) => b.productId === it.productId && Number(b.availableQty) > 0)
                      : [];
                    return `
                      <tr>
                        <td>
                          <input type="text" class="form-control form-control-sm border-0 p-0 fw-semibold pos-item-name" data-idx="${idx}" value="${Utils.escapeHtml(it.name)}">
                          ${itemBatches.length ? `
                            <select class="form-select form-select-sm mt-1 pos-item-batch" data-idx="${idx}" style="font-size:0.72rem;">
                              ${itemBatches.map((b) => `<option value="${b.id}" ${it.batchId === b.id ? 'selected' : ''}>${Utils.escapeHtml(b.batchNumber)} (Exp:${b.expiryDate || '-'}, Q:${b.availableQty})</option>`).join('')}
                            </select>
                          ` : ''}
                        </td>
                        <td><input type="number" step="any" min="0.01" class="form-control form-control-sm pos-item-qty" data-idx="${idx}" value="${it.qty}"></td>
                        <td><input type="number" step="any" min="0" class="form-control form-control-sm pos-item-price" data-idx="${idx}" value="${it.unitPrice}"></td>
                        <td><input type="number" step="any" min="0" class="form-control form-control-sm pos-item-disc" data-idx="${idx}" value="${it.discountValue}"></td>
                        <td><input type="number" step="any" min="0" class="form-control form-control-sm pos-item-tax" data-idx="${idx}" value="${it.taxRate}"></td>
                        <td class="text-end fw-bold">${fmt(it.lineTotal)}</td>
                        <td><button type="button" class="btn btn-sm btn-link text-danger p-0 pos-item-del" data-idx="${idx}"><i class="bi bi-x-lg"></i></button></td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- Totals & Discount -->
            <div class="row g-2 align-items-center p-2 rounded-3 bg-body-tertiary border mb-2 small">
              <div class="col-12 col-md-5">
                <label class="form-label small fw-semibold mb-1">Overall Invoice Discount</label>
                <div class="input-group input-group-sm">
                  <input type="number" step="any" min="0" class="form-control" id="posInvDiscVal" value="${invDiscVal}">
                  <select class="form-select" id="posInvDiscType" style="max-width:75px;">
                    <option value="flat" ${invDiscType === 'flat' ? 'selected' : ''}>Flat</option>
                    <option value="pct" ${invDiscType === 'pct' ? 'selected' : ''}>%</option>
                  </select>
                </div>
              </div>
              <div class="col-12 col-md-7">
                <div class="d-flex justify-content-between"><span>Taxable:</span><strong>${fmt(calc.taxableValue)}</strong></div>
                ${calc.supplyType === 'IGST'
                  ? `<div class="d-flex justify-content-between"><span>IGST:</span><span>${fmt(calc.igstTotal)}</span></div>`
                  : (calc.supplyType === 'CGST_SGST' ? `<div class="d-flex justify-content-between"><span>CGST + SGST:</span><span>${fmt(calc.cgstTotal)} + ${fmt(calc.sgstTotal)}</span></div>` : '')}
                <div class="d-flex justify-content-between fs-6 fw-bold text-primary border-top pt-1 mt-1">
                  <span>Grand Total:</span><span>${fmt(calc.grandTotal)}</span>
                </div>
              </div>
            </div>

            <!-- Split Payment Section -->
            <div class="mb-3">
              <div class="d-flex align-items-center justify-content-between mb-1">
                <span class="small fw-bold">Payment (Split Supported)</span>
                <button type="button" class="btn btn-sm btn-link p-0 text-decoration-none" id="posAddPayRowBtn">+ Add Split Method</button>
              </div>
              <div class="d-flex flex-column gap-1">
                ${splitPayments.map((sp, idx) => `
                  <div class="input-group input-group-sm">
                    <select class="form-select pos-pay-method" data-idx="${idx}" style="max-width:140px;">
                      ${['Cash', 'UPI', 'Card', 'Bank Transfer', 'Credit', 'Other'].map((m) => `<option ${sp.method === m ? 'selected' : ''}>${m}</option>`).join('')}
                    </select>
                    <input type="number" step="any" min="0" class="form-control pos-pay-amt" data-idx="${idx}" value="${sp.amount}" placeholder="Amount">
                    ${splitPayments.length > 1 ? `<button type="button" class="btn btn-outline-danger pos-pay-del" data-idx="${idx}"><i class="bi bi-trash"></i></button>` : ''}
                  </div>
                `).join('')}
              </div>
            </div>

            <!-- Actions -->
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-success flex-fill fw-bold" id="posCompleteSaleBtn">
                <i class="bi bi-check2-circle me-1"></i>Complete Sale &amp; Print/Share
              </button>
              ${mode === 'restaurant' ? `
                <button type="button" class="btn btn-warning fw-semibold" id="posSaveKotBtn">
                  <i class="bi bi-receipt me-1"></i>Save &amp; Print KOT
                </button>
              ` : ''}
              <button type="button" class="btn btn-outline-secondary" id="posClearCartBtn">Clear</button>
            </div>
          </div>
        </div>
      </div>
    `;

    bindPosEvents(hostEl, { isPosQuick, onSaleCompleted });
  }

  function renderModeFieldsHtml(mode) {
    if (mode === 'restaurant') {
      return `
        <div class="row g-2 mb-2 p-2 rounded-3 bg-warning-subtle border">
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Order Type</label>
            <select class="form-select form-select-sm pos-meta" data-meta="orderType">
              ${['Dine-In', 'Takeaway', 'Delivery'].map((o) => `<option ${modeMeta.orderType === o ? 'selected' : ''}>${o}</option>`).join('')}
            </select>
          </div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Table No</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="tableNo" value="${Utils.escapeHtml(modeMeta.tableNo || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Token No</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="tokenNo" value="${Utils.escapeHtml(modeMeta.tokenNo || '')}"></div>
          <div class="col-12"><input type="text" class="form-control form-control-sm pos-meta" data-meta="instructions" value="${Utils.escapeHtml(modeMeta.instructions || '')}" placeholder="Special kitchen instructions..."></div>
        </div>
      `;
    }
    if (mode === 'service') {
      return `
        <div class="row g-2 mb-2 p-2 rounded-3 bg-info-subtle border">
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Job Card No</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="jobNumber" value="${Utils.escapeHtml(modeMeta.jobNumber || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Technician</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="technician" value="${Utils.escapeHtml(modeMeta.technician || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Warranty</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="warranty" value="${Utils.escapeHtml(modeMeta.warranty || '')}" placeholder="e.g. 6 Months"></div>
          <div class="col-12"><input type="text" class="form-control form-control-sm pos-meta" data-meta="complaint" value="${Utils.escapeHtml(modeMeta.complaint || '')}" placeholder="Customer complaint / service notes..."></div>
        </div>
      `;
    }
    if (mode === 'pharmacy') {
      return `
        <div class="row g-2 mb-2 p-2 rounded-3 bg-success-subtle border">
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Patient Name</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="patientName" value="${Utils.escapeHtml(modeMeta.patientName || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Doctor Name</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="doctorName" value="${Utils.escapeHtml(modeMeta.doctorName || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Rx / Ref No</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="rxNo" value="${Utils.escapeHtml(modeMeta.rxNo || '')}"></div>
        </div>
      `;
    }
    if (mode === 'agency') {
      return `
        <div class="row g-2 mb-2 p-2 rounded-3 bg-primary-subtle border">
          <div class="col-4"><label class="form-label small fw-semibold mb-1">PO Number</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="poNumber" value="${Utils.escapeHtml(modeMeta.poNumber || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Project Ref</label><input type="text" class="form-control form-control-sm pos-meta" data-meta="projectRef" value="${Utils.escapeHtml(modeMeta.projectRef || '')}"></div>
          <div class="col-4"><label class="form-label small fw-semibold mb-1">Due Date</label><input type="date" class="form-control form-control-sm pos-meta" data-meta="dueDate" value="${Utils.escapeHtml(modeMeta.dueDate || '')}"></div>
        </div>
      `;
    }
    return '';
  }

  function bindPosEvents(hostEl, opts) {
    const rerender = () => renderPosScreen(hostEl, opts);

    const searchEl = hostEl.querySelector('#posProdSearch');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        prodSearch = e.target.value;
        rerender();
        const r = hostEl.querySelector('#posProdSearch');
        if (r) { r.focus(); r.setSelectionRange(r.value.length, r.value.length); }
      });
      searchEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && prodSearch.trim()) {
          e.preventDefault();
          const q = prodSearch.trim().toLowerCase();
          const exact = ErpStore.getProducts().find((p) => p.active !== false && (String(p.barcode).toLowerCase() === q || String(p.sku).toLowerCase() === q));
          if (exact) {
            addProductToCart(exact);
            prodSearch = '';
            rerender();
          }
        }
      });
    }

    hostEl.querySelectorAll('[data-pos-cat]').forEach((b) => {
      b.addEventListener('click', () => { catFilter = b.getAttribute('data-pos-cat'); rerender(); });
    });
    hostEl.querySelector('#posPriceTier')?.addEventListener('change', (e) => { priceTier = e.target.value; rerender(); });
    hostEl.querySelector('#posAddCustomLineBtn')?.addEventListener('click', () => { addCustomLine(); rerender(); });
    hostEl.querySelectorAll('[data-pos-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = ErpStore.getProducts().find((x) => x.id === b.getAttribute('data-pos-add'));
        if (p) { addProductToCart(p); rerender(); }
      });
    });

    hostEl.querySelector('#posInvDate')?.addEventListener('change', (e) => { invDate = e.target.value; });
    hostEl.querySelector('#posLayoutSel')?.addEventListener('change', (e) => { invLayout = e.target.value; });
    hostEl.querySelector('#posCustSel')?.addEventListener('change', (e) => {
      selectedCustomerId = e.target.value;
      const cust = ErpStore.getCustomers().find((c) => c.id === selectedCustomerId);
      if (cust && cust.state) placeOfSupply = cust.state;
      rerender();
    });
    hostEl.querySelector('#posQuickCustBtn')?.addEventListener('click', async () => {
      const name = window.prompt('Customer Name:');
      if (!name || !name.trim()) return;
      const mobile = window.prompt('Mobile Number (optional):') || '';
      const saved = await ErpStore.saveCustomer({ name: name.trim(), mobile: mobile.trim() });
      selectedCustomerId = saved.id;
      Utils.showToast('Customer added', 'success');
      rerender();
    });

    hostEl.querySelector('#posTaxMode')?.addEventListener('change', (e) => { taxMode = e.target.value; rerender(); });
    hostEl.querySelector('#posPosState')?.addEventListener('change', (e) => { placeOfSupply = e.target.value; rerender(); });

    hostEl.querySelectorAll('.pos-meta').forEach((inp) => {
      inp.addEventListener('input', () => { modeMeta[inp.getAttribute('data-meta')] = inp.value; });
    });
    hostEl.querySelectorAll('.pos-cf-inp').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.getAttribute('data-cf-idx'));
        if (customFieldValues[idx]) customFieldValues[idx].value = inp.value;
      });
    });

    hostEl.querySelectorAll('.pos-item-name').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].name = inp.value; });
    });
    hostEl.querySelectorAll('.pos-item-batch').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.getAttribute('data-idx'));
        const b = ErpStore.getBatches().find((x) => x.id === sel.value);
        if (b && cart[idx]) {
          cart[idx].batchId = b.id;
          cart[idx].batchNumber = b.batchNumber;
          cart[idx].expiryDate = b.expiryDate;
          if (b.sellingPrice > 0) cart[idx].unitPrice = b.sellingPrice;
          rerender();
        }
      });
    });
    hostEl.querySelectorAll('.pos-item-qty').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].qty = Math.max(0.01, Number(inp.value) || 1); rerender(); });
    });
    hostEl.querySelectorAll('.pos-item-price').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].unitPrice = Math.max(0, Number(inp.value) || 0); rerender(); });
    });
    hostEl.querySelectorAll('.pos-item-disc').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].discountValue = Math.max(0, Number(inp.value) || 0); rerender(); });
    });
    hostEl.querySelectorAll('.pos-item-tax').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].taxRate = Math.max(0, Number(inp.value) || 0); rerender(); });
    });
    hostEl.querySelectorAll('.pos-item-del').forEach((b) => {
      b.addEventListener('click', () => { cart.splice(Number(b.getAttribute('data-idx')), 1); rerender(); });
    });

    hostEl.querySelector('#posInvDiscVal')?.addEventListener('change', (e) => { invDiscVal = Math.max(0, Number(e.target.value) || 0); rerender(); });
    hostEl.querySelector('#posInvDiscType')?.addEventListener('change', (e) => { invDiscType = e.target.value; rerender(); });

    hostEl.querySelector('#posAddPayRowBtn')?.addEventListener('click', () => {
      splitPayments.push({ method: 'UPI', amount: '' });
      rerender();
    });
    hostEl.querySelectorAll('.pos-pay-method').forEach((sel) => {
      sel.addEventListener('change', () => { splitPayments[Number(sel.getAttribute('data-idx'))].method = sel.value; });
    });
    hostEl.querySelectorAll('.pos-pay-amt').forEach((inp) => {
      inp.addEventListener('input', () => { splitPayments[Number(inp.getAttribute('data-idx'))].amount = inp.value; });
    });
    hostEl.querySelectorAll('.pos-pay-del').forEach((b) => {
      b.addEventListener('click', () => { splitPayments.splice(Number(b.getAttribute('data-idx')), 1); rerender(); });
    });

    hostEl.querySelector('#posClearCartBtn')?.addEventListener('click', () => { resetDraft(); rerender(); });

    hostEl.querySelector('#posSaveKotBtn')?.addEventListener('click', async () => {
      if (cart.length === 0) return Utils.showToast('Add items before saving KOT', 'warning');
      const kot = await ErpStore.saveKotOrder({
        tableNo: modeMeta.tableNo || 'T1',
        tokenNo: modeMeta.tokenNo || '',
        orderType: modeMeta.orderType || 'Dine-In',
        instructions: modeMeta.instructions || '',
        items: cart.map((c) => ({ productId: c.productId, name: c.name, qty: c.qty, unitPrice: c.unitPrice }))
      });
      Utils.showToast(`KOT ${kot.kotNumber} saved`, 'success');
      ErpInvoicePrint.printKotTicket(kot);
    });

    hostEl.querySelector('#posCompleteSaleBtn')?.addEventListener('click', async () => {
      try {
        for (const cf of customFieldValues) {
          if (cf.visible && cf.required && !String(cf.value || '').trim()) {
            return Utils.showToast(`Please enter required field: ${cf.label}`, 'error');
          }
        }
        const cust = ErpStore.getCustomers().find((c) => c.id === selectedCustomerId);
        const calcNow = computeCurrentTotals();
        const normalizedPayments = splitPayments.map((sp) => ({
          method: sp.method,
          amount: sp.amount === '' && splitPayments.length === 1 ? calcNow.grandTotal : (Number(sp.amount) || 0)
        }));

        const inv = await ErpStore.completeSale({
          items: cart,
          customerId: selectedCustomerId,
          customerSnapshot: cust || { name: modeMeta.patientName || 'Walk-in Customer' },
          date: invDate,
          taxMode,
          placeOfSupply,
          forceIgst,
          invoiceDiscountType: invDiscType,
          invoiceDiscountValue: invDiscVal,
          splitPayments: normalizedPayments,
          modeMeta: { ...modeMeta },
          customFieldValues: customFieldValues.map((cf) => ({ ...cf })),
          layout: invLayout
        });

        Utils.showToast(`Invoice #${inv.invoiceNumber} completed!`, 'success');
        resetDraft();
        rerender();
        ErpInvoicePrint.openInvoicePreviewModal(inv);
        if (typeof opts.onSaleCompleted === 'function') opts.onSaleCompleted(inv);
      } catch (err) {
        Utils.showToast(err.message || 'Could not complete sale', 'error');
      }
    });
  }

  return {
    resetDraft,
    loadJobIntoPos,
    loadKotIntoPos,
    renderPosScreen
  };
})();
