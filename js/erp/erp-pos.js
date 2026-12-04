/**
 * V-SmartApp by VinnerTECH - Smart POS Billing, Continuous Barcode Scanning & Mixed-Unit Invoicing
 */
window.SPT = window.SPT || {};

window.SPT.ErpPos = (() => {
  'use strict';

  const { Utils, ErpStore, ErpTax, ErpInvoicePrint, ErpUnits, ErpBarcode } = window.SPT;

  let cart = [];
  let selectedCustomerId = '';
  let prodSearch = '';
  let catFilter = 'all';
  let priceTier = 'retail';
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
  let editingDraftId = '';
  let kbBound = false;

  function resetDraft() {
    const s = ErpStore.getSettings();
    cart = [];
    selectedCustomerId = '';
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
    editingDraftId = '';
  }

  function addProductToCart(prod, variation = null) {
    const s = ErpStore.getSettings();
    const todayStr = new Date().toISOString().slice(0, 10);
    let batchId = '';
    let batchNumber = '';
    let expiryDate = '';

    if (s.businessMode === 'pharmacy' || prod.productType === 'batch') {
      const availBatches = ErpStore.getBatches()
        .filter((b) => b.productId === prod.id && Number(b.availableQty) > 0 && (s.allowExpiredSale || !b.expiryDate || b.expiryDate >= todayStr));
      if (availBatches.length > 0) {
        const b = availBatches[0];
        batchId = b.id;
        batchNumber = b.batchNumber;
        expiryDate = b.expiryDate;
      }
    }

    const baseUnit = prod.salesUnit || prod.unit || 'pcs';
    const basePrice = variation
      ? (priceTier === 'wholesale' && variation.wholesalePrice > 0 ? variation.wholesalePrice : variation.sellingPrice)
      : (priceTier === 'wholesale' && prod.wholesalePrice > 0 ? prod.wholesalePrice : prod.sellingPrice);

    const varId = variation ? variation.id : '';
    const displayName = variation ? `${prod.name} (${variation.label})` : prod.name;
    const existing = cart.find((c) => c.productId === prod.id && (c.variationId || '') === varId && c.batchId === batchId && (c.saleUnit || c.unit) === baseUnit);

    if (existing) {
      existing.qty = Math.round((existing.qty + 1 + Number.EPSILON) * 1000) / 1000;
    } else {
      cart.push({
        productId: prod.id,
        variationId: varId,
        name: displayName,
        sku: variation?.sku || prod.sku,
        hsnSac: prod.hsnSac || '',
        unit: baseUnit,
        saleUnit: baseUnit,
        baseUnit,
        baseUnitPrice: basePrice,
        qty: 1,
        unitPrice: basePrice,
        discountType: 'flat',
        discountValue: 0,
        taxRate: Number(prod.taxRate) || 0,
        batchId,
        batchNumber,
        expiryDate
      });
    }
  }

  function handleBarcodeScan(code, hostEl, opts, onMissingBarcode) {
    const clean = String(code || '').trim();
    if (!clean) return;
    const match = ErpStore.findProductByBarcodeOrSku(clean);
    if (match) {
      addProductToCart(match.product, match.variation);
      Utils.showToast(`Added: ${match.variation ? `${match.product.name} (${match.variation.label})` : match.product.name}`, 'success');
      renderPosScreen(hostEl, { ...opts, focusBarcode: true });
    } else {
      Utils.showToast(`Barcode "${clean}" not found in catalog`, 'warning');
      if (typeof onMissingBarcode === 'function') onMissingBarcode(clean);
    }
  }

  function addCustomLine() {
    cart.push({
      productId: '',
      variationId: '',
      name: 'Custom Service / Item',
      sku: '',
      hsnSac: '',
      unit: ErpStore.getSettings().businessMode === 'service' ? 'hour' : 'service',
      saleUnit: ErpStore.getSettings().businessMode === 'service' ? 'hour' : 'service',
      baseUnit: 'service',
      baseUnitPrice: 0,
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

  function getFrequentProducts(limit = 6) {
    const counts = new Map();
    ErpStore.getInvoices().slice(0, 40).forEach((inv) => {
      (inv.items || []).forEach((it) => {
        if (it.productId) counts.set(it.productId, (counts.get(it.productId) || 0) + 1);
      });
    });
    const prods = ErpStore.getProducts().filter((p) => p.active !== false);
    return prods
      .filter((p) => counts.has(p.id))
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))
      .slice(0, limit);
  }

  function loadJobIntoPos(job) {
    resetDraft();
    selectedCustomerId = job.customerId || '';
    modeMeta = { jobNumber: job.jobNumber, technician: job.technician, complaint: job.complaint, warranty: job.warranty };
    cart.push({
      productId: '', name: job.serviceDescription || `Service (${job.jobNumber})`, sku: job.jobNumber,
      hsnSac: '9987', unit: 'hour', saleUnit: 'hour', baseUnit: 'hour', baseUnitPrice: job.serviceCharge || 0,
      qty: job.labourHours || 1, unitPrice: job.serviceCharge || 0, discountType: 'flat', discountValue: 0, taxRate: 18
    });
  }

  function loadKotIntoPos(kot) {
    resetDraft();
    modeMeta = { orderType: kot.orderType, tableNo: kot.tableNo, tokenNo: kot.tokenNo, instructions: kot.instructions, kotNumber: kot.kotNumber };
    const prods = ErpStore.getProducts();
    (kot.items || []).forEach((ki) => {
      const p = prods.find((x) => x.id === ki.productId);
      const u = p?.salesUnit || p?.unit || 'pcs';
      cart.push({
        productId: ki.productId || '', name: ki.name, sku: p?.sku || '', hsnSac: p?.hsnSac || '',
        unit: u, saleUnit: u, baseUnit: u, baseUnitPrice: ki.unitPrice || p?.sellingPrice || 0,
        qty: ki.qty || 1, unitPrice: ki.unitPrice || p?.sellingPrice || 0, discountType: 'flat', discountValue: 0,
        taxRate: p ? Number(p.taxRate || 0) : 5
      });
    });
  }

  function loadDraftIntoPos(draft) {
    resetDraft();
    editingDraftId = draft.id;
    selectedCustomerId = draft.customerId || '';
    invDate = draft.date || new Date().toISOString().slice(0, 10);
    taxMode = draft.taxMode || ErpStore.getSettings().taxMode;
    placeOfSupply = draft.placeOfSupply || ErpStore.getSettings().state;
    invDiscType = draft.invoiceDiscountType || 'flat';
    invDiscVal = draft.invoiceDiscountValue || 0;
    invLayout = draft.layout || ErpStore.getSettings().defaultLayout;
    modeMeta = { ...(draft.modeMeta || {}) };
    cart = (draft.items || []).map((i) => ({ ...i }));
  }

  function renderPosScreen(hostEl, opts = {}) {
    if (!hostEl) return;
    const { isPosQuick = true, focusBarcode = false } = opts;
    const s = ErpStore.getSettings();
    if (!taxMode) taxMode = s.taxMode || 'exclusive';
    if (!invLayout) invLayout = s.defaultLayout || 'a4';
    if (!placeOfSupply) placeOfSupply = s.state || '';
    if (customFieldValues.length === 0 && s.customFields) {
      customFieldValues = s.customFields.map((cf) => ({ ...cf, value: '' }));
    }

    const mode = s.businessMode || 'retail';
    const prods = ErpStore.getProducts().filter((p) => p.active !== false);
    const frequentProds = getFrequentProducts(6);
    const cats = ['all', ...Array.from(new Set(prods.map((p) => p.category || 'General')))];
    const custs = ErpStore.getCustomers().filter((c) => c.active !== false);
    const fmt = (n) => ErpStore.formatMoney(n);
    const calc = computeCurrentTotals();

    if (splitPayments.length === 1 && splitPayments[0].amount === '' && calc.grandTotal > 0) {
      splitPayments[0].amount = String(calc.grandTotal);
    }

    const filteredProds = prods.filter((p) => {
      if (catFilter !== 'all' && (p.category || 'General') !== catFilter) return false;
      if (prodSearch.trim()) {
        const q = prodSearch.toLowerCase().trim();
        const varMatch = (p.variations || []).some((v) => (`${v.label} ${v.sku} ${v.barcode}`).toLowerCase().includes(q));
        return varMatch || (`${p.name} ${p.sku} ${p.barcode || ''} ${p.hsnSac || ''}`).toLowerCase().includes(q);
      }
      return true;
    });

    const { invoiceNumber } = ErpStore.generateNextInvoiceNumber();

    hostEl.innerHTML = `
      <!-- Top Continuous Barcode Scanner Bar -->
      <div class="spt-card p-2 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-7">
            <div class="input-group">
              <span class="input-group-text bg-primary text-white"><i class="bi bi-upc-scan"></i></span>
              <input type="text" class="form-control" id="posBarcodeInput" placeholder="Scan USB / Bluetooth Barcode or enter code + Enter (F2)..." autocomplete="off">
              <button type="button" class="btn btn-outline-primary" id="posCamScanBtn" title="Scan with Camera"><i class="bi bi-camera-video me-1"></i><span class="d-none d-sm-inline">Camera</span></button>
            </div>
          </div>
          <div class="col-12 col-md-5 d-flex flex-wrap align-items-center justify-content-md-end gap-2 small text-muted">
            <span><kbd>F2</kbd> Scan</span>
            <span><kbd>F4</kbd> Search</span>
            <span><kbd>F8</kbd> Complete Sale</span>
          </div>
        </div>
        <div id="posMissingBarcodeAlert" class="d-none mt-2"></div>
      </div>

      <div class="row g-3">
        <!-- Left: Product / Service Catalog Picker -->
        <div class="col-12 col-lg-5 ${isPosQuick ? '' : 'order-lg-1'}">
          <div class="spt-card p-3 h-100">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-grid-3x3-gap text-primary me-1"></i>Catalog &amp; Quick Add</h6>
              <div class="d-flex gap-1">
                ${mode === 'retail' ? `
                  <select class="form-select form-select-sm" id="posPriceTier" style="width:auto;">
                    <option value="retail" ${priceTier === 'retail' ? 'selected' : ''}>Retail</option>
                    <option value="wholesale" ${priceTier === 'wholesale' ? 'selected' : ''}>Wholesale</option>
                  </select>
                ` : ''}
                <button type="button" class="btn btn-sm btn-outline-primary" id="posAddCustomLineBtn"><i class="bi bi-plus-circle me-1"></i>Custom</button>
              </div>
            </div>

            <div class="input-group input-group-sm mb-2">
              <span class="input-group-text"><i class="bi bi-search"></i></span>
              <input type="search" class="form-control" id="posProdSearch" placeholder="Search product, variation, SKU (F4)..." value="${Utils.escapeHtml(prodSearch)}">
            </div>

            ${frequentProds.length > 0 ? `
              <div class="mb-2">
                <div class="text-muted fw-semibold mb-1" style="font-size:0.7rem;">FREQUENTLY SOLD</div>
                <div class="d-flex flex-wrap gap-1">
                  ${frequentProds.map((fp) => `<button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" data-pos-add="${fp.id}">${Utils.escapeHtml(fp.name)}</button>`).join('')}
                </div>
              </div>
            ` : ''}

            <div class="d-flex flex-wrap gap-1 mb-2">
              ${cats.map((c) => `
                <button type="button" class="btn btn-sm py-0 px-2 ${catFilter === c ? 'btn-primary' : 'btn-outline-secondary'} rounded-pill" data-pos-cat="${Utils.escapeHtml(c)}">${c === 'all' ? 'All' : Utils.escapeHtml(c)}</button>
              `).join('')}
            </div>

            <div class="row g-2" style="max-height: 440px; overflow-y: auto;">
              ${filteredProds.length === 0 ? `
                <div class="col-12 text-center text-muted small py-4">No products found. Add in <strong>Products &amp; Services</strong> or click <strong>Custom</strong>.</div>
              ` : filteredProds.slice(0, 60).map((p) => {
                const price = priceTier === 'wholesale' && p.wholesalePrice > 0 ? p.wholesalePrice : p.sellingPrice;
                const low = p.trackStock && Number(p.currentStock) <= Number(p.minStock || 0);
                const hasVars = Array.isArray(p.variations) && p.variations.length > 0;
                return `
                  <div class="col-6 col-sm-4 col-lg-6">
                    <div class="p-2 rounded-3 border bg-body-tertiary h-100 d-flex flex-column justify-content-between">
                      <button type="button" class="btn btn-link text-start p-0 text-decoration-none text-body w-100" data-pos-add="${p.id}">
                        <div class="fw-semibold small text-truncate">${Utils.escapeHtml(p.name)}</div>
                        <div class="d-flex justify-content-between align-items-center mt-1">
                          <span class="text-primary fw-bold small">${fmt(price)}/${Utils.escapeHtml(p.salesUnit || p.unit)}</span>
                          ${p.trackStock ? `<span class="badge ${low ? 'bg-danger-subtle text-danger' : 'bg-secondary-subtle text-secondary'}" style="font-size:0.65rem;">${p.currentStock}</span>` : `<span class="badge bg-info-subtle text-info" style="font-size:0.65rem;">${Utils.escapeHtml(p.unit)}</span>`}
                        </div>
                      </button>
                      ${hasVars ? `
                        <div class="d-flex flex-wrap gap-1 mt-1 pt-1 border-top">
                          ${p.variations.map((v) => `<button type="button" class="btn btn-outline-secondary py-0 px-1" style="font-size:0.68rem;" data-pos-add="${p.id}" data-pos-var="${v.id}">${Utils.escapeHtml(v.label)}</button>`).join('')}
                        </div>
                      ` : ''}
                    </div>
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
                <strong class="small">${editingDraftId ? 'Editing Draft' : `Next Invoice: #${Utils.escapeHtml(invoiceNumber)}`}</strong>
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

            <div class="row g-2 mb-2">
              <div class="col-12 col-md-6">
                <label class="form-label small fw-semibold mb-1">Customer</label>
                <div class="input-group input-group-sm">
                  <select class="form-select" id="posCustSel">
                    <option value="">Walk-in Customer</option>
                    ${custs.map((c) => `<option value="${c.id}" ${selectedCustomerId === c.id ? 'selected' : ''}>${Utils.escapeHtml(c.name)}${c.mobile ? ` (${c.mobile})` : ''}</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-outline-primary" id="posQuickCustBtn" title="Quick Add Customer"><i class="bi bi-person-plus"></i></button>
                </div>
              </div>
              <div class="col-6 col-md-3">
                <label class="form-label small fw-semibold mb-1">Tax Mode</label>
                <select class="form-select form-select-sm" id="posTaxMode">
                  <option value="exclusive" ${taxMode === 'exclusive' ? 'selected' : ''}>GST Exclusive</option>
                  <option value="inclusive" ${taxMode === 'inclusive' ? 'selected' : ''}>GST Inclusive</option>
                  <option value="none" ${taxMode === 'none' ? 'selected' : ''}>Bill of Supply</option>
                </select>
              </div>
              <div class="col-6 col-md-3">
                <label class="form-label small fw-semibold mb-1">Place of Supply</label>
                <input type="text" class="form-control form-control-sm" id="posPosState" value="${Utils.escapeHtml(placeOfSupply)}" placeholder="State">
              </div>
            </div>

            ${renderModeFieldsHtml(mode)}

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

            <div class="table-responsive mb-2" style="max-height: 270px; overflow-y: auto;">
              <table class="table table-sm table-bordered align-middle mb-0 small">
                <thead class="table-light sticky-top">
                  <tr>
                    <th>Item</th>
                    <th style="width:82px;">Qty</th>
                    <th style="width:84px;">Unit</th>
                    <th style="width:86px;">Rate</th>
                    <th style="width:65px;">Disc</th>
                    <th style="width:58px;">Tax%</th>
                    <th class="text-end">Total</th>
                    <th style="width:28px;"></th>
                  </tr>
                </thead>
                <tbody>
                  ${calc.items.length === 0 ? `
                    <tr><td colspan="8" class="text-center text-muted py-3">Scan a barcode or tap any product/service to begin billing.</td></tr>
                  ` : calc.items.map((it, idx) => {
                    const prod = it.productId ? ErpStore.getProducts().find((x) => x.id === it.productId) : null;
                    const compatUnits = prod && ErpUnits ? ErpUnits.getCompatibleSaleUnits(prod) : [it.saleUnit || it.unit || 'pcs'];
                    const itemBatches = (mode === 'pharmacy' || prod?.productType === 'batch') && it.productId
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
                        <td><input type="number" step="any" min="0.001" class="form-control form-control-sm pos-item-qty" data-idx="${idx}" value="${it.qty}"></td>
                        <td>
                          <select class="form-select form-select-sm pos-item-unit" data-idx="${idx}">
                            ${compatUnits.map((u) => `<option value="${Utils.escapeHtml(u)}" ${(it.saleUnit || it.unit) === u ? 'selected' : ''}>${Utils.escapeHtml(u)}</option>`).join('')}
                          </select>
                        </td>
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

            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-success flex-fill fw-bold" id="posCompleteSaleBtn">
                <i class="bi bi-check2-circle me-1"></i>Complete Sale (F8)
              </button>
              <button type="button" class="btn btn-outline-primary" id="posSaveDraftBtn">
                <i class="bi bi-file-earmark me-1"></i>Save Draft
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

    bindPosEvents(hostEl, opts);
    if (focusBarcode) {
      hostEl.querySelector('#posBarcodeInput')?.focus();
    }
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

  function showMissingBarcodePrompt(hostEl, code, opts) {
    const box = hostEl.querySelector('#posMissingBarcodeAlert');
    if (!box) return;
    box.className = 'alert alert-warning py-2 px-3 small d-flex flex-wrap align-items-center justify-content-between gap-2 mt-2 mb-0';
    box.innerHTML = `
      <span>Barcode <strong>${Utils.escapeHtml(code)}</strong> not found in catalog.</span>
      <button type="button" class="btn btn-sm btn-primary" id="posQuickRegBarBtn"><i class="bi bi-plus-circle me-1"></i>Register Product with this Barcode</button>
    `;
    box.querySelector('#posQuickRegBarBtn')?.addEventListener('click', () => {
      if (window.SPT.ErpUi && typeof window.SPT.ErpUi.openNewProductWithBarcode === 'function') {
        window.SPT.ErpUi.openNewProductWithBarcode(code);
      }
    });
  }

  function bindPosEvents(hostEl, opts) {
    const rerender = (focusBc = false) => renderPosScreen(hostEl, { ...opts, focusBarcode: focusBc });

    const barInput = hostEl.querySelector('#posBarcodeInput');
    barInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const val = barInput.value;
        barInput.value = '';
        handleBarcodeScan(val, hostEl, opts, (missing) => showMissingBarcodePrompt(hostEl, missing, opts));
      }
    });

    hostEl.querySelector('#posCamScanBtn')?.addEventListener('click', () => {
      ErpBarcode.openCameraScanner((detected) => {
        handleBarcodeScan(detected, hostEl, opts, (missing) => showMissingBarcodePrompt(hostEl, missing, opts));
      });
    });

    if (!kbBound) {
      kbBound = true;
      document.addEventListener('keydown', (e) => {
        if (window.SPT.State?.currentView !== 'billing-erp') return;
        if (e.key === 'F2') {
          e.preventDefault();
          document.getElementById('posBarcodeInput')?.focus();
        } else if (e.key === 'F4') {
          e.preventDefault();
          document.getElementById('posProdSearch')?.focus();
        } else if (e.key === 'F8') {
          e.preventDefault();
          document.getElementById('posCompleteSaleBtn')?.click();
        }
      });
    }

    const searchEl = hostEl.querySelector('#posProdSearch');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        prodSearch = e.target.value;
        rerender(false);
        const r = hostEl.querySelector('#posProdSearch');
        if (r) { r.focus(); r.setSelectionRange(r.value.length, r.value.length); }
      });
    }

    hostEl.querySelectorAll('[data-pos-cat]').forEach((b) => {
      b.addEventListener('click', () => { catFilter = b.getAttribute('data-pos-cat'); rerender(false); });
    });
    hostEl.querySelector('#posPriceTier')?.addEventListener('change', (e) => { priceTier = e.target.value; rerender(false); });
    hostEl.querySelector('#posAddCustomLineBtn')?.addEventListener('click', () => { addCustomLine(); rerender(false); });
    hostEl.querySelectorAll('[data-pos-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = ErpStore.getProducts().find((x) => x.id === b.getAttribute('data-pos-add'));
        const vId = b.getAttribute('data-pos-var');
        const v = vId && p ? (p.variations || []).find((vx) => vx.id === vId) : null;
        if (p) { addProductToCart(p, v); rerender(false); }
      });
    });

    hostEl.querySelector('#posInvDate')?.addEventListener('change', (e) => { invDate = e.target.value; });
    hostEl.querySelector('#posLayoutSel')?.addEventListener('change', (e) => { invLayout = e.target.value; });
    hostEl.querySelector('#posCustSel')?.addEventListener('change', (e) => {
      selectedCustomerId = e.target.value;
      const cust = ErpStore.getCustomers().find((c) => c.id === selectedCustomerId);
      if (cust && cust.state) placeOfSupply = cust.state;
      rerender(false);
    });
    hostEl.querySelector('#posQuickCustBtn')?.addEventListener('click', async () => {
      const name = window.prompt('Customer Name:');
      if (!name || !name.trim()) return;
      const mobile = window.prompt('Mobile Number (optional):') || '';
      const saved = await ErpStore.saveCustomer({ name: name.trim(), mobile: mobile.trim() });
      selectedCustomerId = saved.id;
      Utils.showToast('Customer added', 'success');
      rerender(false);
    });

    hostEl.querySelector('#posTaxMode')?.addEventListener('change', (e) => { taxMode = e.target.value; rerender(false); });
    hostEl.querySelector('#posPosState')?.addEventListener('change', (e) => { placeOfSupply = e.target.value; rerender(false); });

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
          rerender(false);
        }
      });
    });
    hostEl.querySelectorAll('.pos-item-qty').forEach((inp) => {
      inp.addEventListener('change', () => {
        cart[Number(inp.getAttribute('data-idx'))].qty = Math.max(0.001, Number(inp.value) || 1);
        rerender(false);
      });
    });
    hostEl.querySelectorAll('.pos-item-unit').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.getAttribute('data-idx'));
        const item = cart[idx];
        const prod = item?.productId ? ErpStore.getProducts().find((x) => x.id === item.productId) : null;
        const newUnit = sel.value;
        const baseU = item.baseUnit || item.unit || 'pcs';
        const baseP = item.baseUnitPrice !== undefined ? item.baseUnitPrice : item.unitPrice;
        if (prod && ErpUnits) {
          // 1 newUnit equals X baseU -> price per newUnit = baseP * X
          const factor = ErpUnits.convertQty(1, newUnit, baseU, prod);
          if (factor !== null) {
            item.unitPrice = ErpTax.round2(baseP * factor);
          }
        }
        item.saleUnit = newUnit;
        item.unit = newUnit;
        rerender(false);
      });
    });
    hostEl.querySelectorAll('.pos-item-price').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].unitPrice = Math.max(0, Number(inp.value) || 0); rerender(false); });
    });
    hostEl.querySelectorAll('.pos-item-disc').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].discountValue = Math.max(0, Number(inp.value) || 0); rerender(false); });
    });
    hostEl.querySelectorAll('.pos-item-tax').forEach((inp) => {
      inp.addEventListener('change', () => { cart[Number(inp.getAttribute('data-idx'))].taxRate = Math.max(0, Number(inp.value) || 0); rerender(false); });
    });
    hostEl.querySelectorAll('.pos-item-del').forEach((b) => {
      b.addEventListener('click', () => { cart.splice(Number(b.getAttribute('data-idx')), 1); rerender(false); });
    });

    hostEl.querySelector('#posInvDiscVal')?.addEventListener('change', (e) => { invDiscVal = Math.max(0, Number(e.target.value) || 0); rerender(false); });
    hostEl.querySelector('#posInvDiscType')?.addEventListener('change', (e) => { invDiscType = e.target.value; rerender(false); });

    hostEl.querySelector('#posAddPayRowBtn')?.addEventListener('click', () => {
      splitPayments.push({ method: 'UPI', amount: '' });
      rerender(false);
    });
    hostEl.querySelectorAll('.pos-pay-method').forEach((sel) => {
      sel.addEventListener('change', () => { splitPayments[Number(sel.getAttribute('data-idx'))].method = sel.value; });
    });
    hostEl.querySelectorAll('.pos-pay-amt').forEach((inp) => {
      inp.addEventListener('input', () => { splitPayments[Number(inp.getAttribute('data-idx'))].amount = inp.value; });
    });
    hostEl.querySelectorAll('.pos-pay-del').forEach((b) => {
      b.addEventListener('click', () => { splitPayments.splice(Number(b.getAttribute('data-idx')), 1); rerender(false); });
    });

    hostEl.querySelector('#posClearCartBtn')?.addEventListener('click', () => { resetDraft(); rerender(false); });

    hostEl.querySelector('#posSaveDraftBtn')?.addEventListener('click', async () => {
      if (cart.length === 0) return Utils.showToast('Add at least one item to save draft', 'warning');
      const cust = ErpStore.getCustomers().find((c) => c.id === selectedCustomerId);
      const calcNow = computeCurrentTotals();
      const draft = await ErpStore.saveDraftInvoice({
        id: editingDraftId || undefined,
        customerId: selectedCustomerId,
        customerSnapshot: cust || { name: 'Walk-in Customer' },
        date: invDate,
        taxMode,
        placeOfSupply,
        items: cart,
        invoiceDiscountType: invDiscType,
        invoiceDiscountValue: invDiscVal,
        grandTotal: calcNow.grandTotal,
        modeMeta: { ...modeMeta },
        layout: invLayout
      });
      Utils.showToast(`Draft ${draft.invoiceNumber} saved`, 'success');
      resetDraft();
      rerender(false);
    });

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

        if (editingDraftId) {
          await ErpStore.deleteDraftInvoice(editingDraftId);
        }

        Utils.showToast(`Invoice #${inv.invoiceNumber} completed!`, 'success');
        resetDraft();
        rerender(false);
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
    loadDraftIntoPos,
    renderPosScreen
  };
})();
