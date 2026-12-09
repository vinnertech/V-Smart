/**
 * V-SmartApp by VinnerTECH - ERP Data Store, Atomic Transactions & Business Modes
 */
window.SPT = window.SPT || {};

window.SPT.ErpStore = (() => {
  'use strict';

  const { DB, Utils, ErpTax } = window.SPT;

  const BUSINESS_MODES = {
    retail: {
      id: 'retail',
      label: 'Retail / Wholesale Shop',
      icon: 'bi-shop',
      desc: 'SKU/Barcode search, HSN, decimal units, automatic stock deduction, low-stock alerts & wholesale pricing.',
      defaultLayout: '80mm',
      defaultTrackStock: true,
      strictStockDefault: true
    },
    restaurant: {
      id: 'restaurant',
      label: 'Hotel / Restaurant / Cafe',
      icon: 'bi-cup-hot-fill',
      desc: 'Tables, Tokens, Dine-in/Takeaway/Delivery, KOT printing, Order status & FSSAI.',
      defaultLayout: '80mm',
      defaultTrackStock: false,
      strictStockDefault: false
    },
    service: {
      id: 'service',
      label: 'Service / Repair / Salon',
      icon: 'bi-tools',
      desc: 'Job cards, Technician assignment, decimal labour hours, warranty & parts used.',
      defaultLayout: 'a5',
      defaultTrackStock: false,
      strictStockDefault: false
    },
    pharmacy: {
      id: 'pharmacy',
      label: 'Pharmacy / Clinic',
      icon: 'bi-capsule',
      desc: 'Batch-wise stock, Expiry validation & alerts, Patient/Doctor/Rx fields & manufacturer.',
      defaultLayout: '80mm',
      defaultTrackStock: true,
      strictStockDefault: true
    },
    agency: {
      id: 'agency',
      label: 'Freelancer / B2B / Agency',
      icon: 'bi-briefcase-fill',
      desc: 'Formal A4 tax invoice, SAC codes, PO/Project ref, Due date, Place of Supply & Bank/UPI.',
      defaultLayout: 'a4',
      defaultTrackStock: false,
      strictStockDefault: false
    }
  };

  const SUPPORTED_UNITS = ['pcs', 'kg', 'gm', 'ltr', 'ml', 'box', 'pack', 'dozen', 'meter', 'feet', 'hour', 'day', 'service'];
  const DEFAULT_TAX_RATES = [0, 5, 12, 18, 28];

  const DEFAULT_SETTINGS = {
    key: 'primary',
    businessMode: 'retail',
    businessName: 'My VinnerTECH Store',
    tagline: 'Quality Products & Services',
    ownerName: '',
    businessCategory: 'General Trade',
    gstin: '',
    pan: '',
    fssai: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: 'Gujarat',
    pincode: '',
    stateCode: '24',
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    logoBase64: '',
    logoPosition: 'left',
    showLogo: true,
    invoicePrefix: 'INV-',
    nextInvoiceSeq: 1,
    taxMode: 'exclusive',
    defaultLayout: 'a4',
    defaultPaymentMethod: 'Cash',
    enableRoundOff: true,
    allowNegativeStock: false,
    allowExpiredSale: false,
    trackStockDefault: true,
    upiId: '',
    bankDetails: '',
    footerTerms: 'Thank you for your business! Subject to local jurisdiction.',
    customFields: [
      { label: 'Reference / PO No', type: 'text', required: false, visible: false },
      { label: 'Vehicle / Project ID', type: 'text', required: false, visible: false }
    ]
  };

  let settings = { ...DEFAULT_SETTINGS };
  let categories = [];
  let products = [];
  let customers = [];
  let suppliers = [];
  let invoices = [];
  let payments = [];
  let purchases = [];
  let movements = [];
  let batches = [];
  let expenses = [];
  let kots = [];
  let jobs = [];
  let quotations = [];
  let returns = [];
  let auditLogs = [];

  async function logAudit(entityType, entityId, action, details = '') {
    try {
      await DB.put(DB.STORES.ERP_AUDIT_LOGS, {
        id: Utils.generateId('eaud'),
        timestamp: Date.now(),
        entityType,
        entityId,
        action,
        details
      });
    } catch (_) {}
  }

  async function init() {
    if (window.SPT.ErpAccounting?.init) await window.SPT.ErpAccounting.init();
    await reload();
  }

  async function reload() {
    const [
      savedSet, cats, prods, custs, sups, invs, pays, purchs, movs, bats, exps, kotList, jobList, quoteList, retList, audList
    ] = await Promise.all([
      DB.get(DB.STORES.ERP_SETTINGS, 'primary'),
      DB.getAll(DB.STORES.ERP_CATEGORIES),
      DB.getAll(DB.STORES.ERP_PRODUCTS),
      DB.getAll(DB.STORES.ERP_CUSTOMERS),
      DB.getAll(DB.STORES.ERP_SUPPLIERS),
      DB.getAll(DB.STORES.ERP_INVOICES),
      DB.getAll(DB.STORES.ERP_PAYMENTS),
      DB.getAll(DB.STORES.ERP_PURCHASES),
      DB.getAll(DB.STORES.ERP_MOVEMENTS),
      DB.getAll(DB.STORES.ERP_BATCHES),
      DB.getAll(DB.STORES.ERP_EXPENSES),
      DB.getAll(DB.STORES.ERP_KOTS),
      DB.getAll(DB.STORES.ERP_JOBS),
      DB.getAll(DB.STORES.ERP_QUOTATIONS).catch(() => []),
      DB.getAll(DB.STORES.ERP_RETURNS).catch(() => []),
      DB.getAll(DB.STORES.ERP_AUDIT_LOGS).catch(() => [])
    ]);

    settings = {
      ...DEFAULT_SETTINGS,
      ...(savedSet || {}),
      customFields: Array.isArray(savedSet?.customFields) && savedSet.customFields.length === 2
        ? savedSet.customFields
        : DEFAULT_SETTINGS.customFields.map((f) => ({ ...f }))
    };
    categories = cats.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    products = prods.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    customers = custs.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    suppliers = sups.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    invoices = invs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    payments = pays.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    purchases = purchs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    movements = movs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    batches = bats.sort((a, b) => String(a.expiryDate || '').localeCompare(String(b.expiryDate || '')));
    expenses = exps.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    kots = kotList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    jobs = jobList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    quotations = (quoteList || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    returns = (retList || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    auditLogs = (audList || []).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (window.SPT.ErpAccounting?.reload) await window.SPT.ErpAccounting.reload();
  }

  function getSettings() { return settings; }

  async function saveSettings(patch) {
    settings = { ...settings, ...patch, key: 'primary' };
    await DB.put(DB.STORES.ERP_SETTINGS, settings);
    return settings;
  }

  async function addCustomUnit(unitName) {
    const clean = String(unitName || '').trim();
    if (!clean) return settings.customUnits || [];
    const list = Array.isArray(settings.customUnits) ? [...settings.customUnits] : [];
    if (!list.includes(clean)) {
      list.push(clean);
      await saveSettings({ customUnits: list });
    }
    return list;
  }

  function findProductByBarcodeOrSku(code) {
    const q = String(code || '').trim().toLowerCase();
    if (!q) return null;
    for (const p of products) {
      if (p.active === false) continue;
      if (String(p.barcode || '').trim().toLowerCase() === q || String(p.sku || '').trim().toLowerCase() === q) {
        return { product: p, variation: null };
      }
      for (const v of p.variations || []) {
        if (String(v.barcode || '').trim().toLowerCase() === q || String(v.sku || '').trim().toLowerCase() === q) {
          return { product: p, variation: v };
        }
      }
    }
    return null;
  }

  function formatMoney(n) {
    const sym = settings.currencySymbol || '₹';
    const locale = settings.currency === 'INR' ? 'en-IN' : 'en-US';
    const val = ErpTax.round2(n);
    return `${sym}${val.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function generateNextInvoiceNumber() {
    const prefix = settings.invoicePrefix || 'INV-';
    let seq = Math.max(1, parseInt(settings.nextInvoiceSeq, 10) || 1);
    const existingNums = new Set(invoices.map((i) => i.invoiceNumber));
    let candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    while (existingNums.has(candidate)) {
      seq++;
      candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    }
    return { invoiceNumber: candidate, nextSeq: seq + 1 };
  }

  // ---- Categories ----
  async function saveCategory(cat) {
    const rec = {
      id: cat.id || Utils.generateId('ecat'),
      name: String(cat.name || '').trim(),
      description: String(cat.description || '').trim(),
      createdAt: cat.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (!rec.name) throw new Error('Category name is required');
    await DB.put(DB.STORES.ERP_CATEGORIES, rec);
    await reload();
    return rec;
  }

  async function deleteCategory(id) {
    await DB.remove(DB.STORES.ERP_CATEGORIES, id);
    await reload();
  }

  // ---- Products ----
  async function saveProduct(prod) {
    const isNew = !prod.id;
    const openStock = Number(prod.openingStock) || 0;
    const currStock = isNew ? (prod.currentStock !== undefined ? Number(prod.currentStock) : openStock) : Number(prod.currentStock || 0);
    const rec = {
      id: prod.id || Utils.generateId('eprod'),
      name: String(prod.name || '').trim(),
      description: String(prod.description || '').trim(),
      sku: String(prod.sku || '').trim() || `SKU-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      barcode: String(prod.barcode || '').trim(),
      hsnSac: String(prod.hsnSac || '').trim(),
      category: String(prod.category || 'General').trim(),
      productType: String(prod.productType || 'simple').trim(),
      unit: String(prod.unit || prod.salesUnit || 'pcs').trim(),
      salesUnit: String(prod.salesUnit || prod.unit || 'pcs').trim(),
      purchaseUnit: String(prod.purchaseUnit || prod.unit || 'pcs').trim(),
      conversionFactor: Math.max(1, Number(prod.conversionFactor) || 1),
      decimalPrecision: prod.decimalPrecision !== undefined ? Number(prod.decimalPrecision) : (window.SPT.ErpUnits ? window.SPT.ErpUnits.getDefaultPrecisionForUnit(prod.salesUnit || prod.unit || 'pcs') : 2),
      allowFractional: prod.allowFractional !== undefined ? Boolean(prod.allowFractional) : true,
      allowNegativeStock: prod.allowNegativeStock,
      variations: Array.isArray(prod.variations) ? prod.variations.map((v) => ({
        id: v.id || Utils.generateId('evar'),
        label: String(v.label || '').trim(),
        sku: String(v.sku || '').trim(),
        barcode: String(v.barcode || '').trim(),
        sellingPrice: ErpTax.round2(v.sellingPrice),
        wholesalePrice: ErpTax.round2(v.wholesalePrice || v.sellingPrice),
        currentStock: Number(v.currentStock) || 0
      })) : [],
      purchasePrice: ErpTax.round2(prod.purchasePrice),
      sellingPrice: ErpTax.round2(prod.sellingPrice),
      wholesalePrice: ErpTax.round2(prod.wholesalePrice || prod.sellingPrice),
      taxRate: Number(prod.taxRate) || 0,
      openingStock: openStock,
      currentStock: currStock,
      minStock: Number(prod.minStock) || 0,
      trackStock: prod.trackStock !== undefined ? Boolean(prod.trackStock) : settings.trackStockDefault,
      manufacturer: String(prod.manufacturer || '').trim(),
      imageBase64: prod.imageBase64 || '',
      active: prod.active !== false,
      createdAt: prod.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (!rec.name) throw new Error('Product / Service name is required');

    await DB.put(DB.STORES.ERP_PRODUCTS, rec);
    if (isNew && rec.trackStock && rec.currentStock !== 0) {
      await DB.put(DB.STORES.ERP_MOVEMENTS, {
        id: Utils.generateId('emov'),
        productId: rec.id,
        productName: rec.name,
        type: 'opening',
        qtyChange: rec.currentStock,
        prevQty: 0,
        newQty: rec.currentStock,
        referenceId: rec.id,
        reason: 'Opening stock on creation',
        notes: '',
        createdAt: Date.now()
      });
    }
    await reload();
    return rec;
  }

  async function deleteProduct(id) {
    const used = invoices.some((inv) => (inv.items || []).some((it) => it.productId === id));
    if (used) {
      const p = products.find((x) => x.id === id);
      if (p) {
        p.active = false;
        p.updatedAt = Date.now();
        await DB.put(DB.STORES.ERP_PRODUCTS, p);
        await reload();
        return { archived: true };
      }
    }
    await DB.remove(DB.STORES.ERP_PRODUCTS, id);
    await reload();
    return { archived: false };
  }

  // ---- Customers ----
  async function saveCustomer(cust) {
    const rec = {
      id: cust.id || Utils.generateId('ecust'),
      name: String(cust.name || '').trim(),
      mobile: String(cust.mobile || '').trim(),
      email: String(cust.email || '').trim(),
      billingAddress: String(cust.billingAddress || '').trim(),
      shippingAddress: String(cust.shippingAddress || '').trim(),
      state: String(cust.state || settings.state || '').trim(),
      gstin: String(cust.gstin || '').trim().toUpperCase(),
      customerType: cust.customerType || 'Retail',
      openingBalance: ErpTax.round2(cust.openingBalance),
      outstandingBalance: cust.id ? ErpTax.round2(cust.outstandingBalance) : ErpTax.round2(cust.openingBalance),
      creditLimit: ErpTax.round2(cust.creditLimit),
      notes: String(cust.notes || '').trim(),
      active: cust.active !== false,
      createdAt: cust.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (!rec.name) throw new Error('Customer name is required');
    await DB.put(DB.STORES.ERP_CUSTOMERS, rec);
    await reload();
    return rec;
  }

  async function deleteCustomer(id) {
    const hasTx = invoices.some((i) => i.customerId === id) || payments.some((p) => p.customerId === id);
    if (hasTx) {
      const c = customers.find((x) => x.id === id);
      if (c) {
        c.active = false;
        c.updatedAt = Date.now();
        await DB.put(DB.STORES.ERP_CUSTOMERS, c);
        await reload();
        return { archived: true };
      }
    }
    await DB.remove(DB.STORES.ERP_CUSTOMERS, id);
    await reload();
    return { archived: false };
  }

  // ---- Suppliers ----
  async function saveSupplier(sup) {
    const rec = {
      id: sup.id || Utils.generateId('esup'),
      name: String(sup.name || '').trim(),
      mobile: String(sup.mobile || '').trim(),
      email: String(sup.email || '').trim(),
      address: String(sup.address || '').trim(),
      gstin: String(sup.gstin || '').trim().toUpperCase(),
      openingBalance: ErpTax.round2(sup.openingBalance),
      outstandingBalance: sup.id ? ErpTax.round2(sup.outstandingBalance) : ErpTax.round2(sup.openingBalance),
      notes: String(sup.notes || '').trim(),
      active: sup.active !== false,
      createdAt: sup.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (!rec.name) throw new Error('Supplier name is required');
    await DB.put(DB.STORES.ERP_SUPPLIERS, rec);
    await reload();
    return rec;
  }

  // ---- Batches (Pharmacy) ----
  async function saveBatch(batch) {
    const rec = {
      id: batch.id || Utils.generateId('ebat'),
      productId: batch.productId,
      batchNumber: String(batch.batchNumber || '').trim(),
      mfgDate: String(batch.mfgDate || '').trim(),
      expiryDate: String(batch.expiryDate || '').trim(),
      manufacturer: String(batch.manufacturer || '').trim(),
      purchasePrice: ErpTax.round2(batch.purchasePrice),
      sellingPrice: ErpTax.round2(batch.sellingPrice),
      availableQty: Number(batch.availableQty) || 0,
      createdAt: batch.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (!rec.productId || !rec.batchNumber) throw new Error('Product and Batch Number are required');
    await DB.put(DB.STORES.ERP_BATCHES, rec);
    await reload();
    return rec;
  }

  // ---- Atomic Sale Completion ----
  async function completeSale(payload) {
    const {
      items = [],
      customerId = '',
      customerSnapshot = {},
      date = new Date().toISOString().slice(0, 10),
      taxMode = settings.taxMode,
      placeOfSupply = settings.state,
      forceIgst = false,
      invoiceDiscountType = 'flat',
      invoiceDiscountValue = 0,
      splitPayments = [], // [{ method, amount, reference }]
      modeMeta = {},
      customFieldValues = [],
      layout = settings.defaultLayout,
      notes = ''
    } = payload;

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Add at least one product or service to create an invoice.');
    }

    const calc = ErpTax.calculateInvoice(items, {
      taxMode,
      businessState: settings.state,
      placeOfSupply,
      forceIgst,
      invoiceDiscountType,
      invoiceDiscountValue,
      enableRoundOff: settings.enableRoundOff
    });

    const grandTotal = calc.grandTotal;
    const todayStr = new Date().toISOString().slice(0, 10);

    // Validate stock & pharmacy batch expiry BEFORE writing
    const prodUpdates = new Map();
    const batchUpdates = new Map();
    const movementRecords = [];

    for (const line of calc.items) {
      if (!line.productId) continue;
      const prod = products.find((p) => p.id === line.productId);
      if (!prod) continue;

      if (prod.trackStock) {
        // Convert line quantity from line.saleUnit to product's base salesUnit when a valid conversion exists
        const baseUnit = prod.salesUnit || prod.unit || 'pcs';
        const lineUnit = line.saleUnit || line.unit || baseUnit;
        let deductQty = line.qty;
        if (lineUnit.toLowerCase() !== baseUnit.toLowerCase() && window.SPT.ErpUnits) {
          const converted = window.SPT.ErpUnits.convertQty(line.qty, lineUnit, baseUnit, prod);
          if (converted === null) {
            throw new Error(`No valid conversion factor from "${lineUnit}" to "${baseUnit}" for "${prod.name}".`);
          }
          deductQty = converted;
        }

        const allowNeg = prod.allowNegativeStock !== undefined ? Boolean(prod.allowNegativeStock) : settings.allowNegativeStock;
        const workingProd = prodUpdates.has(prod.id) ? prodUpdates.get(prod.id) : { ...prod, variations: (prod.variations || []).map((v) => ({ ...v })) };

        if (line.variationId && Array.isArray(workingProd.variations)) {
          const vObj = workingProd.variations.find((v) => v.id === line.variationId);
          if (vObj) {
            const curV = Number(vObj.currentStock || 0);
            const nextV = Math.round((curV - deductQty + Number.EPSILON) * 10000) / 10000;
            if (nextV < 0 && !allowNeg && ['retail', 'pharmacy'].includes(settings.businessMode)) {
              throw new Error(`Insufficient stock for "${prod.name} (${vObj.label})". Available: ${curV}, Requested: ${deductQty}`);
            }
            vObj.currentStock = nextV;
            workingProd.currentStock = workingProd.variations.reduce((sum, vv) => sum + Number(vv.currentStock || 0), 0);
            workingProd.updatedAt = Date.now();
            prodUpdates.set(prod.id, workingProd);
            movementRecords.push({
              id: Utils.generateId('emov'),
              productId: prod.id,
              productName: `${prod.name} (${vObj.label})`,
              type: 'sale',
              qtyChange: -deductQty,
              prevQty: curV,
              newQty: nextV,
              referenceId: '',
              reason: 'Invoice Sale (Variation)',
              notes: line.batchNumber ? `Batch: ${line.batchNumber}` : '',
              createdAt: Date.now()
            });
          }
        } else {
          const cur = Number(workingProd.currentStock || 0);
          const nextQty = Math.round((cur - deductQty + Number.EPSILON) * 10000) / 10000;
          if (nextQty < 0 && !allowNeg && ['retail', 'pharmacy'].includes(settings.businessMode)) {
            throw new Error(`Insufficient stock for "${prod.name}". Available: ${cur} ${baseUnit}, Requested: ${deductQty} ${baseUnit}`);
          }
          workingProd.currentStock = nextQty;
          workingProd.updatedAt = Date.now();
          prodUpdates.set(prod.id, workingProd);
          movementRecords.push({
            id: Utils.generateId('emov'),
            productId: prod.id,
            productName: prod.name,
            type: 'sale',
            qtyChange: -deductQty,
            prevQty: cur,
            newQty: nextQty,
            referenceId: '',
            reason: 'Invoice Sale',
            notes: `${line.qty} ${lineUnit}${line.batchNumber ? ` • Batch: ${line.batchNumber}` : ''}`,
            createdAt: Date.now()
          });
        }
      }

      if (line.batchId) {
        const bat = batches.find((b) => b.id === line.batchId);
        if (bat) {
          if (bat.expiryDate && bat.expiryDate < todayStr && !settings.allowExpiredSale) {
            throw new Error(`Batch "${bat.batchNumber}" for "${prod.name}" expired on ${bat.expiryDate}. Sale blocked.`);
          }
          const curB = batchUpdates.has(bat.id) ? batchUpdates.get(bat.id).availableQty : Number(bat.availableQty || 0);
          const nextB = ErpTax.round2(curB - line.qty);
          if (nextB < 0 && !settings.allowNegativeStock) {
            throw new Error(`Insufficient batch stock (${bat.batchNumber}) for "${prod.name}". Available: ${curB}`);
          }
          batchUpdates.set(bat.id, { ...bat, availableQty: nextB, updatedAt: Date.now() });
        }
      }
    }

    // Payment reconciliation
    const cleanPayments = splitPayments
      .map((p) => ({ method: p.method || 'Cash', amount: ErpTax.round2(p.amount), reference: p.reference || '' }))
      .filter((p) => p.amount > 0);

    const creditEntered = cleanPayments.filter((p) => p.method === 'Credit').reduce((s, p) => s + p.amount, 0);
    const nonCreditPaid = ErpTax.round2(cleanPayments.filter((p) => p.method !== 'Credit').reduce((s, p) => s + p.amount, 0));
    const amountReceived = Math.min(grandTotal, nonCreditPaid);
    const pendingBalance = ErpTax.round2(Math.max(0, grandTotal - amountReceived));

    let paymentStatus = 'Paid';
    if (amountReceived <= 0 && grandTotal > 0) {
      paymentStatus = creditEntered > 0 ? 'Credit' : 'Pending';
    } else if (pendingBalance > 0) {
      paymentStatus = 'Partially Paid';
    }

    const { invoiceNumber, nextSeq } = generateNextInvoiceNumber();
    const invoiceId = Utils.generateId('einv');
    const now = Date.now();

    const invoiceRecord = {
      id: invoiceId,
      invoiceNumber,
      date,
      createdAt: now,
      updatedAt: now,
      status: 'completed',
      businessMode: settings.businessMode,
      businessSnapshot: {
        businessName: settings.businessName,
        tagline: settings.tagline,
        gstin: settings.gstin,
        pan: settings.pan,
        fssai: settings.fssai,
        phone: settings.phone,
        email: settings.email,
        address: settings.address,
        city: settings.city,
        state: settings.state,
        pincode: settings.pincode,
        stateCode: settings.stateCode,
        upiId: settings.upiId,
        bankDetails: settings.bankDetails,
        footerTerms: settings.footerTerms,
        logoBase64: settings.showLogo ? settings.logoBase64 : '',
        logoPosition: settings.logoPosition
      },
      customerId: customerId || '',
      customerSnapshot: {
        name: customerSnapshot.name || 'Walk-in Customer',
        mobile: customerSnapshot.mobile || '',
        email: customerSnapshot.email || '',
        billingAddress: customerSnapshot.billingAddress || '',
        state: customerSnapshot.state || placeOfSupply || settings.state,
        gstin: customerSnapshot.gstin || ''
      },
      placeOfSupply,
      taxMode: calc.taxMode,
      supplyType: calc.supplyType,
      items: calc.items,
      grossTotal: calc.grossTotal,
      itemDiscountTotal: calc.itemDiscountTotal,
      invoiceDiscountType,
      invoiceDiscountValue,
      invoiceDiscountTotal: calc.invoiceDiscountTotal,
      totalDiscount: calc.totalDiscount,
      taxableValue: calc.taxableValue,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      taxTotal: calc.taxTotal,
      roundOff: calc.roundOff,
      grandTotal,
      amountReceived,
      pendingBalance,
      paymentStatus,
      paymentsSummary: cleanPayments,
      modeMeta,
      customFieldValues,
      layout,
      notes
    };

    const paymentRecords = cleanPayments
      .filter((p) => p.method !== 'Credit')
      .map((p) => ({
        id: Utils.generateId('epay'),
        invoiceId,
        invoiceNumber,
        customerId: customerId || '',
        customerName: invoiceRecord.customerSnapshot.name,
        type: 'receipt',
        method: p.method,
        amount: p.amount,
        reference: p.reference,
        date,
        createdAt: now
      }));

    movementRecords.forEach((m) => { m.referenceId = invoiceId; m.notes = `${invoiceNumber}${m.notes ? ` • ${m.notes}` : ''}`; });

    let updatedCustomer = null;
    if (customerId && pendingBalance > 0) {
      const cust = customers.find((c) => c.id === customerId);
      if (cust) {
        updatedCustomer = {
          ...cust,
          outstandingBalance: ErpTax.round2((cust.outstandingBalance || 0) + pendingBalance),
          updatedAt: now
        };
      }
    }

    const updatedSettings = { ...settings, nextInvoiceSeq: nextSeq, key: 'primary' };

    // Single atomic multi-store transaction
    await DB.runTransaction([
      DB.STORES.ERP_INVOICES,
      DB.STORES.ERP_PAYMENTS,
      DB.STORES.ERP_PRODUCTS,
      DB.STORES.ERP_BATCHES,
      DB.STORES.ERP_MOVEMENTS,
      DB.STORES.ERP_CUSTOMERS,
      DB.STORES.ERP_SETTINGS
    ], 'readwrite', (tx) => {
      tx.objectStore(DB.STORES.ERP_INVOICES).put(invoiceRecord);
      const payStore = tx.objectStore(DB.STORES.ERP_PAYMENTS);
      paymentRecords.forEach((pr) => payStore.put(pr));
      const prodStore = tx.objectStore(DB.STORES.ERP_PRODUCTS);
      prodUpdates.forEach((pr) => prodStore.put(pr));
      const batStore = tx.objectStore(DB.STORES.ERP_BATCHES);
      batchUpdates.forEach((b) => batStore.put(b));
      const movStore = tx.objectStore(DB.STORES.ERP_MOVEMENTS);
      movementRecords.forEach((m) => movStore.put(m));
      if (updatedCustomer) {
        tx.objectStore(DB.STORES.ERP_CUSTOMERS).put(updatedCustomer);
      }
      tx.objectStore(DB.STORES.ERP_SETTINGS).put(updatedSettings);
    });

    if (window.SPT.ErpAccounting?.postSaleInvoice) {
      try { await window.SPT.ErpAccounting.postSaleInvoice(invoiceRecord); } catch (_) {}
    }
    await logAudit('invoice', invoiceRecord.id, 'created', `${invoiceRecord.invoiceNumber} ₹${invoiceRecord.grandTotal}`);
    await reload();
    return invoiceRecord;
  }

  // ---- Record Additional Payment (Credit / Udhaar Collection) ----
  async function recordAdditionalPayment({ invoiceId, customerId, amount, method = 'Cash', date = new Date().toISOString().slice(0, 10), reference = '' }) {
    const amt = ErpTax.round2(amount);
    if (amt <= 0) throw new Error('Payment amount must be greater than 0');

    const now = Date.now();
    const payRec = {
      id: Utils.generateId('epay'),
      invoiceId: invoiceId || '',
      invoiceNumber: '',
      customerId: customerId || '',
      customerName: '',
      type: 'receipt',
      method,
      amount: amt,
      reference,
      date,
      createdAt: now
    };

    let invToUpdate = null;
    if (invoiceId) {
      const inv = invoices.find((i) => i.id === invoiceId);
      if (inv) {
        const applied = Math.min(amt, inv.pendingBalance || 0);
        const newRec = ErpTax.round2((inv.amountReceived || 0) + applied);
        const newPend = ErpTax.round2(Math.max(0, (inv.grandTotal || 0) - newRec));
        invToUpdate = {
          ...inv,
          amountReceived: newRec,
          pendingBalance: newPend,
          paymentStatus: newPend <= 0 ? 'Paid' : 'Partially Paid',
          updatedAt: now
        };
        payRec.invoiceNumber = inv.invoiceNumber;
        payRec.customerId = payRec.customerId || inv.customerId;
        payRec.customerName = inv.customerSnapshot?.name || '';
      }
    }

    let custToUpdate = null;
    if (payRec.customerId) {
      const cust = customers.find((c) => c.id === payRec.customerId);
      if (cust) {
        payRec.customerName = payRec.customerName || cust.name;
        custToUpdate = {
          ...cust,
          outstandingBalance: ErpTax.round2(Math.max(0, (cust.outstandingBalance || 0) - amt)),
          updatedAt: now
        };
      }
    }

    await DB.runTransaction([DB.STORES.ERP_PAYMENTS, DB.STORES.ERP_INVOICES, DB.STORES.ERP_CUSTOMERS], 'readwrite', (tx) => {
      tx.objectStore(DB.STORES.ERP_PAYMENTS).put(payRec);
      if (invToUpdate) tx.objectStore(DB.STORES.ERP_INVOICES).put(invToUpdate);
      if (custToUpdate) tx.objectStore(DB.STORES.ERP_CUSTOMERS).put(custToUpdate);
    });

    if (window.SPT.ErpAccounting?.postPayment) {
      try {
        await window.SPT.ErpAccounting.postPayment({
          id: payRec.id,
          type: 'in',
          date: payRec.date,
          mode: payRec.method,
          amount: payRec.amount,
          reference: payRec.reference || payRec.invoiceNumber,
          partyName: payRec.customerName
        });
      } catch (_) {}
    }
    await logAudit('payment', payRec.id, 'receipt', `₹${payRec.amount} (${payRec.method})`);
    await reload();
    return payRec;
  }

  // ---- Cancel / Reverse Invoice (Immutable Audit) ----
  async function cancelInvoice(invoiceId, reason = 'Cancelled by user') {
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Invoice not found');
    if (inv.status === 'cancelled') throw new Error('Invoice is already cancelled');

    const now = Date.now();
    const prodUpdates = [];
    const movRecords = [];

    for (const line of inv.items || []) {
      if (!line.productId) continue;
      const prod = products.find((p) => p.id === line.productId);
      if (prod && prod.trackStock) {
        const prev = Number(prod.currentStock || 0);
        const next = ErpTax.round2(prev + Number(line.qty || 0));
        prodUpdates.push({ ...prod, currentStock: next, updatedAt: now });
        movRecords.push({
          id: Utils.generateId('emov'),
          productId: prod.id,
          productName: prod.name,
          type: 'sales_return',
          qtyChange: Number(line.qty || 0),
          prevQty: prev,
          newQty: next,
          referenceId: inv.id,
          reason: `Invoice Cancelled: ${reason}`,
          notes: inv.invoiceNumber,
          createdAt: now
        });
      }
    }

    let custUpdate = null;
    if (inv.customerId && inv.pendingBalance > 0) {
      const cust = customers.find((c) => c.id === inv.customerId);
      if (cust) {
        custUpdate = {
          ...cust,
          outstandingBalance: ErpTax.round2(Math.max(0, (cust.outstandingBalance || 0) - inv.pendingBalance)),
          updatedAt: now
        };
      }
    }

    const updatedInv = { ...inv, status: 'cancelled', cancelReason: reason, updatedAt: now };

    await DB.runTransaction([DB.STORES.ERP_INVOICES, DB.STORES.ERP_PRODUCTS, DB.STORES.ERP_MOVEMENTS, DB.STORES.ERP_CUSTOMERS], 'readwrite', (tx) => {
      tx.objectStore(DB.STORES.ERP_INVOICES).put(updatedInv);
      const ps = tx.objectStore(DB.STORES.ERP_PRODUCTS);
      prodUpdates.forEach((p) => ps.put(p));
      const ms = tx.objectStore(DB.STORES.ERP_MOVEMENTS);
      movRecords.forEach((m) => ms.put(m));
      if (custUpdate) tx.objectStore(DB.STORES.ERP_CUSTOMERS).put(custUpdate);
    });

    if (window.SPT.ErpAccounting?.reverseByRef) {
      try { await window.SPT.ErpAccounting.reverseByRef(inv.id, reason); } catch (_) {}
    }
    await logAudit('invoice', inv.id, 'cancelled', `${inv.invoiceNumber}: ${reason}`);
    await reload();
    return updatedInv;
  }

  // ---- Complete Purchase Entry ----
  async function completePurchase({ supplierId, supplierName, purchaseNumber, date, items = [], paidAmount = 0, paymentMethod = 'Cash', notes = '' }) {
    if (!items.length) throw new Error('Add at least one item to record a purchase.');
    const now = Date.now();
    const pId = Utils.generateId('epur');
    let totalAmount = 0;
    const prodUpdates = [];
    const movRecords = [];
    const batchRecords = [];

    for (const it of items) {
      const qty = Number(it.qty) || 0;
      const price = Number(it.purchasePrice) || 0;
      const taxPct = Number(it.taxRate) || 0;
      const disc = Number(it.discount) || 0;
      const taxable = Math.max(0, qty * price - disc);
      const lineTotal = ErpTax.round2(taxable * (1 + taxPct / 100));
      totalAmount += lineTotal;

      const prod = products.find((p) => p.id === it.productId);
      if (prod) {
        const baseUnit = prod.salesUnit || prod.unit || 'pcs';
        const purUnit = it.purchaseUnit || prod.purchaseUnit || baseUnit;
        let addQty = qty;
        if (purUnit.toLowerCase() !== baseUnit.toLowerCase() && window.SPT.ErpUnits) {
          const conv = window.SPT.ErpUnits.convertQty(qty, purUnit, baseUnit, prod);
          if (conv !== null) addQty = conv;
        }
        const prev = Number(prod.currentStock || 0);
        const next = Math.round((prev + addQty + Number.EPSILON) * 10000) / 10000;
        prodUpdates.push({ ...prod, currentStock: next, purchasePrice: price || prod.purchasePrice, updatedAt: now });
        movRecords.push({
          id: Utils.generateId('emov'),
          productId: prod.id,
          productName: prod.name,
          type: 'purchase',
          qtyChange: addQty,
          prevQty: prev,
          newQty: next,
          referenceId: pId,
          reason: `Purchase ${purchaseNumber || pId}`,
          notes: supplierName || '',
          createdAt: now
        });

        if (it.batchNumber) {
          batchRecords.push({
            id: Utils.generateId('ebat'),
            productId: prod.id,
            batchNumber: it.batchNumber,
            mfgDate: it.mfgDate || '',
            expiryDate: it.expiryDate || '',
            manufacturer: prod.manufacturer || '',
            purchasePrice: price,
            sellingPrice: prod.sellingPrice,
            availableQty: qty,
            createdAt: now,
            updatedAt: now
          });
        }
      }
    }

    totalAmount = ErpTax.round2(totalAmount);
    const paid = Math.min(totalAmount, ErpTax.round2(paidAmount));
    const pending = ErpTax.round2(Math.max(0, totalAmount - paid));
    const paymentStatus = pending <= 0 ? 'Paid' : (paid > 0 ? 'Partially Paid' : 'Credit');

    const purchaseRec = {
      id: pId,
      purchaseNumber: purchaseNumber || `PUR-${String(purchases.length + 1).padStart(4, '0')}`,
      supplierId: supplierId || '',
      supplierName: supplierName || 'Supplier',
      date: date || new Date().toISOString().slice(0, 10),
      items,
      totalAmount,
      paidAmount: paid,
      pendingBalance: pending,
      paymentStatus,
      paymentMethod,
      notes,
      createdAt: now
    };

    let supUpdate = null;
    if (supplierId && pending > 0) {
      const sup = suppliers.find((s) => s.id === supplierId);
      if (sup) {
        supUpdate = { ...sup, outstandingBalance: ErpTax.round2((sup.outstandingBalance || 0) + pending), updatedAt: now };
      }
    }

    await DB.runTransaction([DB.STORES.ERP_PURCHASES, DB.STORES.ERP_PRODUCTS, DB.STORES.ERP_MOVEMENTS, DB.STORES.ERP_BATCHES, DB.STORES.ERP_SUPPLIERS], 'readwrite', (tx) => {
      tx.objectStore(DB.STORES.ERP_PURCHASES).put(purchaseRec);
      const ps = tx.objectStore(DB.STORES.ERP_PRODUCTS);
      prodUpdates.forEach((p) => ps.put(p));
      const ms = tx.objectStore(DB.STORES.ERP_MOVEMENTS);
      movRecords.forEach((m) => ms.put(m));
      const bs = tx.objectStore(DB.STORES.ERP_BATCHES);
      batchRecords.forEach((b) => bs.put(b));
      if (supUpdate) tx.objectStore(DB.STORES.ERP_SUPPLIERS).put(supUpdate);
    });

    if (window.SPT.ErpAccounting?.postPurchaseBill) {
      try { await window.SPT.ErpAccounting.postPurchaseBill(purchaseRec); } catch (_) {}
    }
    await logAudit('purchase', purchaseRec.id, 'created', `${purchaseRec.billNumber || purchaseRec.purchaseNumber} ₹${purchaseRec.grandTotal}`);
    await reload();
    return purchaseRec;
  }

  // ---- Stock Adjustment ----
  async function adjustStock({ productId, deltaQty, type = 'adjustment', reason = 'Manual Adjustment', notes = '' }) {
    const prod = products.find((p) => p.id === productId);
    if (!prod) throw new Error('Product not found');
    const prev = Number(prod.currentStock || 0);
    const next = ErpTax.round2(prev + Number(deltaQty || 0));
    if (next < 0 && !settings.allowNegativeStock) {
      throw new Error(`Stock cannot go below 0 for "${prod.name}". Current: ${prev}`);
    }
    const now = Date.now();
    const updated = { ...prod, currentStock: next, updatedAt: now };
    const mov = {
      id: Utils.generateId('emov'),
      productId: prod.id,
      productName: prod.name,
      type,
      qtyChange: Number(deltaQty || 0),
      prevQty: prev,
      newQty: next,
      referenceId: prod.id,
      reason,
      notes,
      createdAt: now
    };
    await DB.runTransaction([DB.STORES.ERP_PRODUCTS, DB.STORES.ERP_MOVEMENTS], 'readwrite', (tx) => {
      tx.objectStore(DB.STORES.ERP_PRODUCTS).put(updated);
      tx.objectStore(DB.STORES.ERP_MOVEMENTS).put(mov);
    });
    await reload();
    return updated;
  }

  // ---- Expenses ----
  async function saveExpense(exp) {
    const rec = {
      id: exp.id || Utils.generateId('eexp'),
      category: String(exp.category || 'General').trim(),
      description: String(exp.description || '').trim(),
      amount: ErpTax.round2(exp.amount),
      date: exp.date || new Date().toISOString().slice(0, 10),
      paymentMethod: exp.paymentMethod || 'Cash',
      notes: String(exp.notes || '').trim(),
      createdAt: exp.createdAt || Date.now()
    };
    if (rec.amount <= 0) throw new Error('Expense amount must be greater than 0');
    await DB.put(DB.STORES.ERP_EXPENSES, rec);
    if (window.SPT.ErpAccounting?.postExpense) {
      try { await window.SPT.ErpAccounting.postExpense(rec); } catch (_) {}
    }
    await logAudit('expense', rec.id, 'created', `${rec.category} ₹${rec.amount}`);
    await reload();
    return rec;
  }

  async function deleteExpense(id) {
    await DB.remove(DB.STORES.ERP_EXPENSES, id);
    await reload();
  }

  // ---- Restaurant KOT Orders ----
  async function saveKotOrder(kot) {
    const rec = {
      id: kot.id || Utils.generateId('ekot'),
      kotNumber: kot.kotNumber || `KOT-${String(kots.length + 1).padStart(3, '0')}`,
      tableNo: String(kot.tableNo || 'T1').trim(),
      tokenNo: String(kot.tokenNo || '').trim(),
      orderType: kot.orderType || 'Dine-In',
      status: kot.status || 'Pending', // Pending | Preparing | Ready | Served | Billed
      instructions: String(kot.instructions || '').trim(),
      items: Array.isArray(kot.items) ? kot.items : [],
      createdAt: kot.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    await DB.put(DB.STORES.ERP_KOTS, rec);
    await reload();
    return rec;
  }

  // ---- Service / Repair / Salon Jobs ----
  async function saveServiceJob(job) {
    const rec = {
      id: job.id || Utils.generateId('ejob'),
      jobNumber: job.jobNumber || `JOB-${String(jobs.length + 1).padStart(4, '0')}`,
      customerId: job.customerId || '',
      customerName: String(job.customerName || '').trim(),
      customerMobile: String(job.customerMobile || '').trim(),
      technician: String(job.technician || '').trim(),
      complaint: String(job.complaint || '').trim(),
      serviceDescription: String(job.serviceDescription || '').trim(),
      labourHours: Number(job.labourHours) || 0,
      serviceCharge: ErpTax.round2(job.serviceCharge),
      warranty: String(job.warranty || '').trim(),
      status: job.status || 'Open', // Open | In Progress | Completed | Billed
      notes: String(job.notes || '').trim(),
      createdAt: job.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    await DB.put(DB.STORES.ERP_JOBS, rec);
    await reload();
    return rec;
  }

  // ---- Draft Invoices ----
  async function saveDraftInvoice(payload) {
    const now = Date.now();
    const rec = {
      id: payload.id || Utils.generateId('edraft'),
      invoiceNumber: payload.invoiceNumber || `DRAFT-${String(invoices.filter((i) => i.status === 'draft').length + 1).padStart(3, '0')}`,
      date: payload.date || new Date().toISOString().slice(0, 10),
      status: 'draft',
      businessMode: settings.businessMode,
      customerId: payload.customerId || '',
      customerSnapshot: payload.customerSnapshot || { name: 'Walk-in Customer' },
      taxMode: payload.taxMode || settings.taxMode,
      placeOfSupply: payload.placeOfSupply || settings.state,
      items: payload.items || [],
      invoiceDiscountType: payload.invoiceDiscountType || 'flat',
      invoiceDiscountValue: payload.invoiceDiscountValue || 0,
      grandTotal: payload.grandTotal || 0,
      modeMeta: payload.modeMeta || {},
      layout: payload.layout || settings.defaultLayout,
      createdAt: payload.createdAt || now,
      updatedAt: now
    };
    await DB.put(DB.STORES.ERP_INVOICES, rec);
    await reload();
    return rec;
  }

  async function deleteDraftInvoice(id) {
    await DB.remove(DB.STORES.ERP_INVOICES, id);
    await reload();
  }

  // ---- Quotations / Estimates + One-Click Convert to Invoice ----
  async function saveQuotation(payload) {
    const now = Date.now();
    const taxMode = settings.taxMode;
    const calc = ErpTax.calculateInvoice(payload.items || [], {
      taxMode,
      businessState: settings.state,
      placeOfSupply: payload.placeOfSupply || settings.state,
      invoiceDiscountType: payload.invoiceDiscountType || 'flat',
      invoiceDiscountValue: payload.invoiceDiscountValue || 0,
      enableRoundOff: settings.enableRoundOff
    });
    const rec = {
      id: payload.id || Utils.generateId('equote'),
      quoteNumber: payload.quoteNumber || `QTN-${String(quotations.length + 1).padStart(4, '0')}`,
      date: payload.date || new Date().toISOString().slice(0, 10),
      validUntil: payload.validUntil || '',
      customerId: payload.customerId || '',
      customerSnapshot: payload.customerSnapshot || { name: 'Walk-in Customer' },
      placeOfSupply: payload.placeOfSupply || settings.state,
      items: calc.items,
      taxableValue: calc.taxableValue,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      taxTotal: calc.taxTotal,
      grandTotal: calc.grandTotal,
      notes: payload.notes || '',
      status: payload.status || 'open',
      convertedInvoiceId: payload.convertedInvoiceId || '',
      createdAt: payload.createdAt || now,
      updatedAt: now
    };
    await DB.put(DB.STORES.ERP_QUOTATIONS, rec);
    await logAudit('quotation', rec.id, 'saved', `${rec.quoteNumber} ₹${rec.grandTotal}`);
    await reload();
    return rec;
  }

  async function convertQuotationToSale(quoteId, { paidAmount = null, paymentMethod = 'Cash' } = {}) {
    const q = quotations.find((x) => x.id === quoteId);
    if (!q) throw new Error('Quotation not found');
    if (q.status === 'converted' && q.convertedInvoiceId) {
      throw new Error('Quotation is already converted to an invoice.');
    }
    const payAmt = paidAmount === null ? q.grandTotal : Number(paidAmount) || 0;
    const inv = await completeSale({
      customerId: q.customerId,
      customerSnapshot: q.customerSnapshot,
      placeOfSupply: q.placeOfSupply,
      items: q.items,
      splitPayments: payAmt > 0 ? [{ method: paymentMethod, amount: payAmt }] : [],
      notes: `Converted from Quotation ${q.quoteNumber}${q.notes ? ` • ${q.notes}` : ''}`,
      modeMeta: { quotationId: q.id, quoteNumber: q.quoteNumber }
    });
    await DB.put(DB.STORES.ERP_QUOTATIONS, { ...q, status: 'converted', convertedInvoiceId: inv.id, updatedAt: Date.now() });
    await reload();
    return inv;
  }

  // ---- Sales Return (Credit Note) & Purchase Return (Debit Note) ----
  async function createReturn({ returnType = 'sales_return', refId = '', partyId = '', partyName = '', date = new Date().toISOString().slice(0, 10), items = [], refundMode = 'Cash', reason = '' }) {
    if (!items.length) throw new Error('Add at least one item to process a return.');
    const now = Date.now();
    const calc = ErpTax.calculateInvoice(items, {
      taxMode: settings.taxMode,
      businessState: settings.state,
      placeOfSupply: settings.state,
      enableRoundOff: settings.enableRoundOff
    });
    const prefix = returnType === 'sales_return' ? 'CN' : 'DN';
    const retRec = {
      id: Utils.generateId('eret'),
      returnNumber: `${prefix}-${String(returns.length + 1).padStart(4, '0')}`,
      returnType,
      refId,
      partyId,
      partyName: partyName || 'Party',
      date,
      items: calc.items,
      taxableValue: calc.taxableValue,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      taxTotal: calc.taxTotal,
      grandTotal: calc.grandTotal,
      refundMode,
      reason,
      createdAt: now
    };

    const prodUpdates = [];
    const movRecords = [];
    for (const line of calc.items) {
      if (!line.productId) continue;
      const prod = products.find((p) => p.id === line.productId);
      if (prod && prod.trackStock) {
        const delta = returnType === 'sales_return' ? Number(line.qty || 0) : -Number(line.qty || 0);
        const prev = Number(prod.currentStock || 0);
        const next = ErpTax.round2(prev + delta);
        prodUpdates.push({ ...prod, currentStock: next, updatedAt: now });
        movRecords.push({
          id: Utils.generateId('emov'),
          productId: prod.id,
          productName: prod.name,
          type: returnType,
          qtyChange: delta,
          prevQty: prev,
          newQty: next,
          referenceId: retRec.id,
          reason: `${returnType === 'sales_return' ? 'Sales Return' : 'Purchase Return'}: ${reason || retRec.returnNumber}`,
          notes: retRec.returnNumber,
          createdAt: now
        });
      }
    }

    await DB.runTransaction([DB.STORES.ERP_RETURNS, DB.STORES.ERP_PRODUCTS, DB.STORES.ERP_MOVEMENTS], 'readwrite', (tx) => {
      tx.objectStore(DB.STORES.ERP_RETURNS).put(retRec);
      const ps = tx.objectStore(DB.STORES.ERP_PRODUCTS);
      prodUpdates.forEach((p) => ps.put(p));
      const ms = tx.objectStore(DB.STORES.ERP_MOVEMENTS);
      movRecords.forEach((m) => ms.put(m));
    });

    if (window.SPT.ErpAccounting?.postReturn) {
      try { await window.SPT.ErpAccounting.postReturn(retRec); } catch (_) {}
    }
    await logAudit('return', retRec.id, returnType, `${retRec.returnNumber} ₹${retRec.grandTotal}`);
    await reload();
    return retRec;
  }

  // ---- Chronological Party Ledger / Khata Statement ----
  function buildPartyLedger(partyId, partyKind = 'customer') {
    const isCust = partyKind === 'customer';
    const party = (isCust ? customers : suppliers).find((p) => p.id === partyId);
    const opening = Number(party?.openingBalance || 0);
    const entries = [];
    if (opening !== 0) {
      entries.push({
        date: '',
        voucherNo: 'OPENING',
        type: 'Opening Balance',
        debit: opening > 0 ? opening : 0,
        credit: opening < 0 ? Math.abs(opening) : 0,
        status: '-'
      });
    }
    if (isCust) {
      invoices.filter((i) => i.customerId === partyId && i.status !== 'draft' && i.status !== 'cancelled').forEach((i) => {
        entries.push({ date: i.date, voucherNo: i.invoiceNumber, type: 'Sales Invoice', debit: i.grandTotal, credit: 0, status: i.paymentStatus, createdAt: i.createdAt });
      });
      payments.filter((p) => p.customerId === partyId).forEach((p) => {
        entries.push({ date: p.date, voucherNo: p.reference || p.invoiceNumber || 'RCPT', type: `Payment In (${p.method})`, debit: 0, credit: p.amount, status: 'Received', createdAt: p.createdAt });
      });
      returns.filter((r) => r.partyId === partyId && r.returnType === 'sales_return').forEach((r) => {
        entries.push({ date: r.date, voucherNo: r.returnNumber, type: 'Credit Note', debit: 0, credit: r.grandTotal, status: 'Returned', createdAt: r.createdAt });
      });
    } else {
      purchases.filter((p) => p.supplierId === partyId).forEach((p) => {
        entries.push({ date: p.date, voucherNo: p.billNumber || p.purchaseNumber, type: 'Purchase Bill', debit: 0, credit: p.grandTotal, status: p.paymentStatus || 'Recorded', createdAt: p.createdAt });
      });
      returns.filter((r) => r.partyId === partyId && r.returnType === 'purchase_return').forEach((r) => {
        entries.push({ date: r.date, voucherNo: r.returnNumber, type: 'Debit Note', debit: r.grandTotal, credit: 0, status: 'Returned', createdAt: r.createdAt });
      });
    }
    entries.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.createdAt || 0) - (b.createdAt || 0));
    let running = 0;
    const rows = entries.map((e) => {
      running = ErpTax.round2(running + (Number(e.debit) || 0) - (Number(e.credit) || 0));
      return { ...e, runningBalance: running };
    });
    return { party, rows, closingBalance: running };
  }

  return {
    BUSINESS_MODES,
    SUPPORTED_UNITS,
    DEFAULT_TAX_RATES,
    DEFAULT_SETTINGS,
    init,
    reload,
    getSettings,
    saveSettings,
    addCustomUnit,
    findProductByBarcodeOrSku,
    formatMoney,
    generateNextInvoiceNumber,
    getCategories: () => categories,
    saveCategory,
    deleteCategory,
    getProducts: () => products,
    saveProduct,
    deleteProduct,
    getCustomers: () => customers,
    saveCustomer,
    deleteCustomer,
    getSuppliers: () => suppliers,
    saveSupplier,
    getInvoices: () => invoices,
    getPayments: () => payments,
    getPurchases: () => purchases,
    getMovements: () => movements,
    getBatches: () => batches,
    saveBatch,
    getExpenses: () => expenses,
    saveExpense,
    deleteExpense,
    getKots: () => kots,
    saveKotOrder,
    getJobs: () => jobs,
    saveServiceJob,
    getQuotations: () => quotations,
    saveQuotation,
    convertQuotationToSale,
    getReturns: () => returns,
    createReturn,
    getAuditLogs: () => auditLogs,
    buildPartyLedger,
    completeSale,
    saveDraftInvoice,
    deleteDraftInvoice,
    recordAdditionalPayment,
    cancelInvoice,
    completePurchase,
    adjustStock
  };
})();
