/**
 * V-SmartApp by VinnerTECH - Universal Product Units, Conversions, Precision & Product Types
 */
window.SPT = window.SPT || {};

window.SPT.ErpUnits = (() => {
  'use strict';

  const UNIT_GROUPS = {
    Count: {
      defaultPrecision: 0,
      units: ['pcs', 'unit', 'nos', 'pair', 'dozen', 'set', 'pack', 'box', 'carton', 'bundle', 'bottle', 'strip']
    },
    Weight: {
      defaultPrecision: 3,
      units: ['kg', 'gm', 'mg', 'quintal', 'ton']
    },
    Volume: {
      defaultPrecision: 3,
      units: ['litre', 'ml', 'gallon']
    },
    Length: {
      defaultPrecision: 3,
      units: ['meter', 'cm', 'feet', 'inch', 'kilometer']
    },
    Area: {
      defaultPrecision: 2,
      units: ['sq.ft.', 'sq.m.', 'acre', 'hectare']
    },
    Time: {
      defaultPrecision: 2,
      units: ['hour', 'minute', 'day', 'month']
    },
    Service: {
      defaultPrecision: 2,
      units: ['service', 'visit', 'session', 'job', 'consultation', 'labour']
    }
  };

  // Base-unit multipliers within each physical dimension
  const STANDARD_FACTORS = {
    // Weight (base: gm)
    mg: { dim: 'weight', factor: 0.001 },
    gm: { dim: 'weight', factor: 1 },
    kg: { dim: 'weight', factor: 1000 },
    quintal: { dim: 'weight', factor: 100000 },
    ton: { dim: 'weight', factor: 1000000 },
    // Volume (base: ml)
    ml: { dim: 'volume', factor: 1 },
    litre: { dim: 'volume', factor: 1000 },
    ltr: { dim: 'volume', factor: 1000 },
    gallon: { dim: 'volume', factor: 3785.41 },
    // Length (base: cm)
    cm: { dim: 'length', factor: 1 },
    meter: { dim: 'length', factor: 100 },
    kilometer: { dim: 'length', factor: 100000 },
    inch: { dim: 'length', factor: 2.54 },
    feet: { dim: 'length', factor: 30.48 },
    // Count (base: pcs)
    pcs: { dim: 'count', factor: 1 },
    unit: { dim: 'count', factor: 1 },
    nos: { dim: 'count', factor: 1 },
    dozen: { dim: 'count', factor: 12 },
    // Time (base: minute)
    minute: { dim: 'time', factor: 1 },
    hour: { dim: 'time', factor: 60 },
    day: { dim: 'time', factor: 1440 }
  };

  const PRODUCT_TYPES = {
    simple: { id: 'simple', label: 'Simple Retail Product', trackStock: true, showWeight: false, showBatch: false, showVariations: false, showService: false },
    variable: { id: 'variable', label: 'Variable Product (Sizes/Colors)', trackStock: true, showWeight: false, showBatch: false, showVariations: true, showService: false },
    weight: { id: 'weight', label: 'Weight-Based Product (kg/gm)', trackStock: true, showWeight: true, showBatch: false, showVariations: false, showService: false, defaultUnit: 'kg', defaultPrecision: 3 },
    volume: { id: 'volume', label: 'Volume-Based Product (litre/ml)', trackStock: true, showWeight: true, showBatch: false, showVariations: false, showService: false, defaultUnit: 'litre', defaultPrecision: 3 },
    length: { id: 'length', label: 'Length-Based Product (meter/ft)', trackStock: true, showWeight: true, showBatch: false, showVariations: false, showService: false, defaultUnit: 'meter', defaultPrecision: 2 },
    area: { id: 'area', label: 'Area-Based Product (sq.ft/sq.m)', trackStock: true, showWeight: true, showBatch: false, showVariations: false, showService: false, defaultUnit: 'sq.ft.', defaultPrecision: 2 },
    packaged: { id: 'packaged', label: 'Packaged / Carton Conversion', trackStock: true, showWeight: false, showBatch: false, showVariations: false, showService: false, showConversion: true },
    bundle: { id: 'bundle', label: 'Bundle / Combo Product', trackStock: true, showWeight: false, showBatch: false, showVariations: false, showService: false },
    service: { id: 'service', label: 'Service Item (SAC / Fixed)', trackStock: false, showWeight: false, showBatch: false, showVariations: false, showService: true, defaultUnit: 'service', defaultPrecision: 2 },
    time: { id: 'time', label: 'Time-Based Service (Hour/Day)', trackStock: false, showWeight: false, showBatch: false, showVariations: false, showService: true, defaultUnit: 'hour', defaultPrecision: 2 },
    batch: { id: 'batch', label: 'Batch & Expiry Controlled', trackStock: true, showWeight: false, showBatch: true, showVariations: false, showService: false },
    digital: { id: 'digital', label: 'Digital / Non-Stock Item', trackStock: false, showWeight: false, showBatch: false, showVariations: false, showService: false }
  };

  function getAllUnits(customUnits = []) {
    const list = [];
    for (const [group, meta] of Object.entries(UNIT_GROUPS)) {
      meta.units.forEach((u) => list.push({ unit: u, group, defaultPrecision: meta.defaultPrecision }));
    }
    (customUnits || []).forEach((u) => {
      if (u && !list.some((x) => x.unit === u)) {
        list.push({ unit: u, group: 'Custom', defaultPrecision: 2 });
      }
    });
    return list;
  }

  function getDefaultPrecisionForUnit(unit) {
    const u = String(unit || '').toLowerCase();
    for (const meta of Object.values(UNIT_GROUPS)) {
      if (meta.units.includes(u)) return meta.defaultPrecision;
    }
    return 2;
  }

  function getCompatibleSaleUnits(product) {
    const base = String(product?.salesUnit || product?.unit || 'pcs').trim();
    const out = [base];
    const info = STANDARD_FACTORS[base.toLowerCase()];
    if (info) {
      for (const [u, meta] of Object.entries(STANDARD_FACTORS)) {
        if (meta.dim === info.dim && !out.includes(u) && u !== 'ltr') {
          out.push(u);
        }
      }
    }
    if (product?.purchaseUnit && !out.includes(product.purchaseUnit) && Number(product.conversionFactor) > 0) {
      out.push(product.purchaseUnit);
    }
    return out;
  }

  /**
   * Converts qty from `fromUnit` into `toUnit` using explicit product conversion or standard physical factors.
   * Returns null if no valid conversion exists.
   */
  function convertQty(qty, fromUnit, toUnit, product = null) {
    const q = Number(qty);
    if (!Number.isFinite(q)) return null;
    const f = String(fromUnit || '').trim();
    const t = String(toUnit || '').trim();
    if (!f || !t || f.toLowerCase() === t.toLowerCase()) return q;

    // 1. Check product-configured purchaseUnit <-> salesUnit conversion
    if (product && Number(product.conversionFactor) > 0) {
      const pu = String(product.purchaseUnit || '').toLowerCase();
      const su = String(product.salesUnit || product.unit || '').toLowerCase();
      const cf = Number(product.conversionFactor);
      if (f.toLowerCase() === pu && t.toLowerCase() === su) {
        return Math.round((q * cf + Number.EPSILON) * 10000) / 10000;
      }
      if (f.toLowerCase() === su && t.toLowerCase() === pu) {
        return Math.round((q / cf + Number.EPSILON) * 10000) / 10000;
      }
    }

    // 2. Check standard physical dimension factors
    const sf = STANDARD_FACTORS[f.toLowerCase()];
    const st = STANDARD_FACTORS[t.toLowerCase()];
    if (sf && st && sf.dim === st.dim) {
      return Math.round(((q * sf.factor) / st.factor + Number.EPSILON) * 10000) / 10000;
    }

    return null;
  }

  function formatStockDisplay(qty, product) {
    const baseUnit = product?.salesUnit || product?.unit || 'pcs';
    const val = Number(qty || 0);
    const cf = Number(product?.conversionFactor || 0);
    if (product?.purchaseUnit && cf > 1 && product.purchaseUnit.toLowerCase() !== baseUnit.toLowerCase()) {
      const wholePacks = Math.floor(Math.abs(val) / cf);
      const rem = Math.round((Math.abs(val) - wholePacks * cf) * 1000) / 1000;
      const sign = val < 0 ? '-' : '';
      return `${val} ${baseUnit} (${sign}${wholePacks} ${product.purchaseUnit}${rem > 0 ? ` + ${rem} ${baseUnit}` : ''})`;
    }
    return `${val} ${baseUnit}`;
  }

  return {
    UNIT_GROUPS,
    PRODUCT_TYPES,
    STANDARD_FACTORS,
    getAllUnits,
    getDefaultPrecisionForUnit,
    getCompatibleSaleUnits,
    convertQty,
    formatStockDisplay
  };
})();
