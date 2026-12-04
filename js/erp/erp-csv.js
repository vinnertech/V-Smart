/**
 * V-SmartApp by VinnerTECH - ERP CSV Import/Export & Sample Template Engine
 */
window.SPT = window.SPT || {};

window.SPT.ErpCsv = (() => {
  'use strict';

  const { Utils, ErpStore } = window.SPT;

  const PRODUCT_FIELDS = [
    { key: 'name', label: 'Product Name *', required: true },
    { key: 'sku', label: 'SKU / Code', required: false },
    { key: 'barcode', label: 'Barcode', required: false },
    { key: 'hsnSac', label: 'HSN / SAC', required: false },
    { key: 'category', label: 'Category', required: false },
    { key: 'unit', label: 'Unit', required: false },
    { key: 'purchasePrice', label: 'Purchase Price', required: false },
    { key: 'sellingPrice', label: 'Selling Price *', required: true },
    { key: 'wholesalePrice', label: 'Wholesale Price', required: false },
    { key: 'taxRate', label: 'Tax Rate (%)', required: false },
    { key: 'openingStock', label: 'Opening Stock', required: false },
    { key: 'minStock', label: 'Min Stock Alert', required: false },
    { key: 'description', label: 'Description', required: false }
  ];

  function downloadSampleProductCsv() {
    const headers = ['name', 'sku', 'barcode', 'hsnSac', 'category', 'unit', 'purchasePrice', 'sellingPrice', 'wholesalePrice', 'taxRate', 'openingStock', 'minStock', 'description'];
    const rows = [
      ['Basmati Rice 5kg', 'RICE-5K', '8901001001', '1006', 'Groceries', 'bag', '420', '520', '480', '5', '40', '5', 'Premium long grain rice'],
      ['USB-C Fast Charger 25W', 'CHG-25W', '8902002002', '8504', 'Electronics', 'pcs', '450', '799', '650', '18', '25', '5', 'PD fast wall adapter']
    ];
    const csv = Utils.toCsv(headers, rows);
    Utils.downloadFile('vsmart-erp-products-sample.csv', `\uFEFF${csv}`, 'text/csv;charset=utf-8');
    Utils.showToast('Sample product CSV template downloaded', 'success');
  }

  function exportProductsCsv(list, filename = 'vsmart-products.csv') {
    const headers = ['ID', 'Name', 'SKU', 'Barcode', 'HSN/SAC', 'Category', 'Unit', 'Purchase Price', 'Selling Price', 'Wholesale Price', 'Tax %', 'Current Stock', 'Min Stock', 'Status'];
    const rows = list.map((p) => [
      p.id, p.name, p.sku, p.barcode || '', p.hsnSac || '', p.category, p.unit,
      p.purchasePrice, p.sellingPrice, p.wholesalePrice, p.taxRate,
      p.currentStock, p.minStock, p.active !== false ? 'Active' : 'Inactive'
    ]);
    Utils.downloadFile(filename, `\uFEFF${Utils.toCsv(headers, rows)}`, 'text/csv;charset=utf-8');
    Utils.showToast(`Exported ${list.length} product(s) to CSV`, 'success');
  }

  function exportBatchesCsv(batches, products) {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const headers = ['Product Name', 'Batch No', 'Mfg Date', 'Expiry Date', 'Manufacturer', 'Purchase Price', 'Selling Price', 'Available Qty'];
    const rows = batches.map((b) => [
      prodMap.get(b.productId)?.name || 'Unknown',
      b.batchNumber, b.mfgDate || '', b.expiryDate || '', b.manufacturer || '',
      b.purchasePrice, b.sellingPrice, b.availableQty
    ]);
    Utils.downloadFile('vsmart-pharmacy-batches.csv', `\uFEFF${Utils.toCsv(headers, rows)}`, 'text/csv;charset=utf-8');
    Utils.showToast('Batches CSV exported', 'success');
  }

  function parseProductCsvPreview(csvText) {
    const parsed = Utils.parseCsv(csvText);
    if (!parsed || parsed.length < 2) {
      throw new Error('CSV must include a header row and at least one data row.');
    }
    const headers = parsed[0].map((h) => String(h || '').trim());
    const rows = parsed.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));

    // Auto-guess column mapping
    const autoMap = {};
    PRODUCT_FIELDS.forEach((f) => {
      const idx = headers.findIndex((h) => h.toLowerCase().replace(/[^a-z0-9]/g, '') === f.key.toLowerCase());
      if (idx >= 0) autoMap[f.key] = idx;
      else {
        const fuzzy = headers.findIndex((h) => h.toLowerCase().includes(f.key.toLowerCase().slice(0, 4)));
        autoMap[f.key] = fuzzy >= 0 ? fuzzy : -1;
      }
    });

    return { headers, rows, autoMap };
  }

  function validateMappedRows(rows, colMap) {
    const existingBySku = new Map(
      ErpStore.getProducts()
        .filter((p) => p.sku)
        .map((p) => [String(p.sku).toLowerCase(), p])
    );

    const validItems = [];
    const invalidRows = [];
    const seenSkus = new Set();

    rows.forEach((row, idx) => {
      const getVal = (key) => {
        const colIdx = colMap[key];
        return colIdx >= 0 && colIdx < row.length ? String(row[colIdx] || '').trim() : '';
      };
      const name = getVal('name');
      const spRaw = getVal('sellingPrice');
      const sellingPrice = spRaw === '' ? 0 : Number(spRaw);

      if (!name) {
        invalidRows.push({ rowNum: idx + 2, reason: 'Missing Product Name' });
        return;
      }
      if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
        invalidRows.push({ rowNum: idx + 2, reason: `Invalid Selling Price: "${spRaw}"` });
        return;
      }

      const sku = getVal('sku');
      const skuLower = sku.toLowerCase();
      if (skuLower && seenSkus.has(skuLower)) {
        invalidRows.push({ rowNum: idx + 2, reason: `Duplicate SKU in CSV: "${sku}"` });
        return;
      }
      if (skuLower) seenSkus.add(skuLower);

      const existing = skuLower ? existingBySku.get(skuLower) : null;
      validItems.push({
        isUpdate: Boolean(existing),
        existingId: existing?.id || '',
        name,
        sku: sku || existing?.sku || '',
        barcode: getVal('barcode'),
        hsnSac: getVal('hsnSac'),
        category: getVal('category') || 'General',
        unit: getVal('unit') || 'pcs',
        purchasePrice: Number(getVal('purchasePrice')) || 0,
        sellingPrice,
        wholesalePrice: Number(getVal('wholesalePrice')) || sellingPrice,
        taxRate: Number(getVal('taxRate')) || 0,
        openingStock: Number(getVal('openingStock')) || 0,
        minStock: Number(getVal('minStock')) || 0,
        description: getVal('description')
      });
    });

    return { validItems, invalidRows };
  }

  async function commitProductImport(validItems, updateExisting = true) {
    let created = 0;
    let updated = 0;
    const catNames = new Set(ErpStore.getCategories().map((c) => c.name.toLowerCase()));

    for (const item of validItems) {
      if (item.category && !catNames.has(item.category.toLowerCase())) {
        await ErpStore.saveCategory({ name: item.category });
        catNames.add(item.category.toLowerCase());
      }
      if (item.isUpdate && updateExisting) {
        await ErpStore.saveProduct({
          id: item.existingId,
          ...item,
          currentStock: item.openingStock || undefined
        });
        updated++;
      } else if (!item.isUpdate) {
        await ErpStore.saveProduct(item);
        created++;
      }
    }
    return { created, updated };
  }

  return {
    PRODUCT_FIELDS,
    downloadSampleProductCsv,
    exportProductsCsv,
    exportBatchesCsv,
    parseProductCsvPreview,
    validateMappedRows,
    commitProductImport
  };
})();
