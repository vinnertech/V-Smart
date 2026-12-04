/**
 * V-SmartApp by VinnerTECH - Decimal-Safe GST & Tax Calculation Engine
 * Supports GST Exclusive, GST Inclusive, CGST+SGST, IGST, and Non-GST / Bill of Supply.
 */
window.SPT = window.SPT || {};

window.SPT.ErpTax = (() => {
  'use strict';

  function round2(n) {
    const val = Number(n || 0);
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  function toPaise(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 100);
  }

  function fromPaise(p) {
    return round2(p / 100);
  }

  function determineSupplyType({ taxMode = 'exclusive', businessState = '', placeOfSupply = '', forceIgst = false }) {
    if (taxMode === 'none' || taxMode === 'bill_of_supply') return 'NONE';
    if (forceIgst) return 'IGST';
    const bState = String(businessState || '').trim().toLowerCase();
    const pos = String(placeOfSupply || '').trim().toLowerCase();
    if (bState && pos && bState !== pos) return 'IGST';
    return 'CGST_SGST';
  }

  /**
   * Computes full invoice totals using integer-paise arithmetic to avoid floating-point drift.
   * @param {Array} rawItems - [{ name, sku, hsnSac, qty, unit, unitPrice, discountType, discountValue, taxRate }]
   * @param {Object} opts - { taxMode: 'exclusive'|'inclusive'|'none', businessState, placeOfSupply, forceIgst, invoiceDiscountType: 'pct'|'flat', invoiceDiscountValue: 0, enableRoundOff: true }
   */
  function calculateInvoice(rawItems = [], opts = {}) {
    const taxMode = opts.taxMode || 'exclusive';
    const supplyType = determineSupplyType(opts);
    const invDiscType = opts.invoiceDiscountType || 'flat';
    const invDiscVal = Math.max(0, Number(opts.invoiceDiscountValue) || 0);
    const enableRoundOff = opts.enableRoundOff !== false;

    // Step 1: Compute per-line base & item discount
    const prelim = rawItems.map((it) => {
      const qty = Math.max(0, Number(it.qty) || 0);
      const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
      const taxRate = supplyType === 'NONE' ? 0 : Math.max(0, Number(it.taxRate) || 0);
      const grossPaise = toPaise(qty * unitPrice);

      let itemDiscPaise = 0;
      const dVal = Math.max(0, Number(it.discountValue) || 0);
      if (it.discountType === 'pct') {
        itemDiscPaise = Math.round(grossPaise * (Math.min(100, dVal) / 100));
      } else {
        itemDiscPaise = Math.min(grossPaise, toPaise(dVal));
      }

      const netAfterItemDiscPaise = Math.max(0, grossPaise - itemDiscPaise);
      return {
        ...it,
        qty,
        unitPrice: round2(unitPrice),
        taxRate,
        grossPaise,
        itemDiscPaise,
        netAfterItemDiscPaise
      };
    });

    const sumAfterItemDiscPaise = prelim.reduce((s, r) => s + r.netAfterItemDiscPaise, 0);

    // Step 2: Invoice-level discount distributed proportionally before tax
    let totalInvDiscPaise = 0;
    if (invDiscVal > 0 && sumAfterItemDiscPaise > 0) {
      if (invDiscType === 'pct') {
        totalInvDiscPaise = Math.round(sumAfterItemDiscPaise * (Math.min(100, invDiscVal) / 100));
      } else {
        totalInvDiscPaise = Math.min(sumAfterItemDiscPaise, toPaise(invDiscVal));
      }
    }

    let remainingInvDisc = totalInvDiscPaise;
    let totalTaxablePaise = 0;
    let totalCgstPaise = 0;
    let totalSgstPaise = 0;
    let totalIgstPaise = 0;
    let totalGrossPaise = 0;
    let totalItemDiscPaise = 0;

    const taxSummaryMap = new Map();

    const items = prelim.map((r, idx) => {
      let lineInvDiscPaise = 0;
      if (totalInvDiscPaise > 0 && sumAfterItemDiscPaise > 0) {
        if (idx === prelim.length - 1) {
          lineInvDiscPaise = remainingInvDisc;
        } else {
          lineInvDiscPaise = Math.round((r.netAfterItemDiscPaise / sumAfterItemDiscPaise) * totalInvDiscPaise);
          remainingInvDisc -= lineInvDiscPaise;
        }
      }

      const effectiveNetPaise = Math.max(0, r.netAfterItemDiscPaise - lineInvDiscPaise);
      let taxablePaise = effectiveNetPaise;
      let taxPaise = 0;
      let lineTotalPaise = effectiveNetPaise;

      if (supplyType !== 'NONE' && r.taxRate > 0) {
        if (taxMode === 'inclusive') {
          // Extract tax from inclusive price: taxable = total / (1 + rate/100)
          taxablePaise = Math.round(effectiveNetPaise / (1 + r.taxRate / 100));
          taxPaise = effectiveNetPaise - taxablePaise;
          lineTotalPaise = effectiveNetPaise;
        } else {
          // Exclusive: tax = taxable * rate / 100
          taxablePaise = effectiveNetPaise;
          taxPaise = Math.round(taxablePaise * (r.taxRate / 100));
          lineTotalPaise = taxablePaise + taxPaise;
        }
      }

      let cgstPaise = 0;
      let sgstPaise = 0;
      let igstPaise = 0;
      if (supplyType === 'IGST') {
        igstPaise = taxPaise;
      } else if (supplyType === 'CGST_SGST') {
        cgstPaise = Math.floor(taxPaise / 2);
        sgstPaise = taxPaise - cgstPaise;
      }

      totalGrossPaise += r.grossPaise;
      totalItemDiscPaise += r.itemDiscPaise;
      totalTaxablePaise += taxablePaise;
      totalCgstPaise += cgstPaise;
      totalSgstPaise += sgstPaise;
      totalIgstPaise += igstPaise;

      const summaryKey = `${r.hsnSac || 'NA'}__${r.taxRate}`;
      const prevSum = taxSummaryMap.get(summaryKey) || {
        hsnSac: r.hsnSac || '-',
        taxRate: r.taxRate,
        taxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        taxPaise: 0
      };
      prevSum.taxablePaise += taxablePaise;
      prevSum.cgstPaise += cgstPaise;
      prevSum.sgstPaise += sgstPaise;
      prevSum.igstPaise += igstPaise;
      prevSum.taxPaise += taxPaise;
      taxSummaryMap.set(summaryKey, prevSum);

      return {
        ...r,
        grossAmount: fromPaise(r.grossPaise),
        itemDiscount: fromPaise(r.itemDiscPaise),
        invoiceDiscountShare: fromPaise(lineInvDiscPaise),
        taxableValue: fromPaise(taxablePaise),
        cgst: fromPaise(cgstPaise),
        sgst: fromPaise(sgstPaise),
        igst: fromPaise(igstPaise),
        taxAmount: fromPaise(taxPaise),
        lineTotal: fromPaise(lineTotalPaise)
      };
    });

    const totalTaxPaise = totalCgstPaise + totalSgstPaise + totalIgstPaise;
    const preRoundTotalPaise = totalTaxablePaise + totalTaxPaise;
    const roundedTotalPaise = enableRoundOff ? Math.round(preRoundTotalPaise / 100) * 100 : preRoundTotalPaise;
    const roundOffPaise = roundedTotalPaise - preRoundTotalPaise;

    const taxSummary = Array.from(taxSummaryMap.values()).map((s) => ({
      hsnSac: s.hsnSac,
      taxRate: s.taxRate,
      taxableValue: fromPaise(s.taxablePaise),
      cgst: fromPaise(s.cgstPaise),
      sgst: fromPaise(s.sgstPaise),
      igst: fromPaise(s.igstPaise),
      taxAmount: fromPaise(s.taxPaise)
    }));

    return {
      taxMode,
      supplyType,
      items,
      grossTotal: fromPaise(totalGrossPaise),
      itemDiscountTotal: fromPaise(totalItemDiscPaise),
      invoiceDiscountTotal: fromPaise(totalInvDiscPaise),
      totalDiscount: fromPaise(totalItemDiscPaise + totalInvDiscPaise),
      taxableValue: fromPaise(totalTaxablePaise),
      cgstTotal: fromPaise(totalCgstPaise),
      sgstTotal: fromPaise(totalSgstPaise),
      igstTotal: fromPaise(totalIgstPaise),
      taxTotal: fromPaise(totalTaxPaise),
      preRoundTotal: fromPaise(preRoundTotalPaise),
      roundOff: fromPaise(roundOffPaise),
      grandTotal: fromPaise(roundedTotalPaise),
      taxSummary
    };
  }

  return {
    round2,
    toPaise,
    fromPaise,
    determineSupplyType,
    calculateInvoice
  };
})();
