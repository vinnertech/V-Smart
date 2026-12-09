/**
 * V-SmartApp by VinnerTECH - Double-Entry Accounting Engine
 * Enforces balanced Debit = Credit journal entries (paise-precision),
 * automatic transaction postings, reversals, Trial Balance, P&L, Balance Sheet,
 * Cash/Bank/UPI Books, Day Book, and Ageing Reports.
 */
window.SPT = window.SPT || {};

window.SPT.ErpAccounting = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  const DEFAULT_ACCOUNTS = [
    { id: 'acc_cash', code: '1001', name: 'Cash in Hand', type: 'Asset', group: 'Cash & Bank' },
    { id: 'acc_bank', code: '1002', name: 'Bank Account', type: 'Asset', group: 'Cash & Bank' },
    { id: 'acc_upi', code: '1003', name: 'UPI Account', type: 'Asset', group: 'Cash & Bank' },
    { id: 'acc_ar', code: '1100', name: 'Accounts Receivable', type: 'Asset', group: 'Current Assets' },
    { id: 'acc_inv', code: '1200', name: 'Inventory / Stock', type: 'Asset', group: 'Current Assets' },
    { id: 'acc_in_cgst', code: '1301', name: 'Input CGST', type: 'Asset', group: 'GST Input Credit' },
    { id: 'acc_in_sgst', code: '1302', name: 'Input SGST', type: 'Asset', group: 'GST Input Credit' },
    { id: 'acc_in_igst', code: '1303', name: 'Input IGST', type: 'Asset', group: 'GST Input Credit' },
    { id: 'acc_ap', code: '2001', name: 'Accounts Payable', type: 'Liability', group: 'Current Liabilities' },
    { id: 'acc_out_cgst', code: '2101', name: 'CGST Payable', type: 'Liability', group: 'GST Payable' },
    { id: 'acc_out_sgst', code: '2102', name: 'SGST Payable', type: 'Liability', group: 'GST Payable' },
    { id: 'acc_out_igst', code: '2103', name: 'IGST Payable', type: 'Liability', group: 'GST Payable' },
    { id: 'acc_cap', code: '3001', name: 'Owner Capital', type: 'Equity', group: 'Capital' },
    { id: 'acc_draw', code: '3002', name: 'Drawings', type: 'Equity', group: 'Capital' },
    { id: 'acc_sales', code: '4001', name: 'Sales Account', type: 'Income', group: 'Direct Income' },
    { id: 'acc_sales_ret', code: '4002', name: 'Sales Return', type: 'Income', group: 'Direct Income' },
    { id: 'acc_disc_rec', code: '4003', name: 'Discount Received', type: 'Income', group: 'Indirect Income' },
    { id: 'acc_pur', code: '5001', name: 'Purchase Account', type: 'Expense', group: 'Direct Expense' },
    { id: 'acc_pur_ret', code: '5002', name: 'Purchase Return', type: 'Expense', group: 'Direct Expense' },
    { id: 'acc_exp', code: '5003', name: 'Operating Expenses', type: 'Expense', group: 'Indirect Expense' },
    { id: 'acc_disc_all', code: '5004', name: 'Discount Allowed', type: 'Expense', group: 'Indirect Expense' }
  ];

  let accountsCache = [];
  let journalsCache = [];

  const toPaise = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100);
  const fromPaise = (p) => Math.round(p) / 100;

  function resolvePaymentAccountId(mode = 'Cash') {
    const m = String(mode || '').toLowerCase();
    if (m.includes('upi')) return 'acc_upi';
    if (m.includes('bank') || m.includes('card') || m.includes('neft') || m.includes('cheque')) return 'acc_bank';
    return 'acc_cash';
  }

  async function init() {
    await reload();
    if (!accountsCache.length) {
      const now = Date.now();
      for (const acc of DEFAULT_ACCOUNTS) {
        await DB.put(DB.STORES.ERP_ACCOUNTS, { ...acc, createdAt: now, updatedAt: now });
      }
      await reload();
    } else {
      // Ensure any newly added default accounts exist
      const existingIds = new Set(accountsCache.map((a) => a.id));
      const now = Date.now();
      let added = false;
      for (const acc of DEFAULT_ACCOUNTS) {
        if (!existingIds.has(acc.id)) {
          await DB.put(DB.STORES.ERP_ACCOUNTS, { ...acc, createdAt: now, updatedAt: now });
          added = true;
        }
      }
      if (added) await reload();
    }
  }

  async function reload() {
    const [accs, jnls] = await Promise.all([
      DB.getAll(DB.STORES.ERP_ACCOUNTS),
      DB.getAll(DB.STORES.ERP_JOURNAL_ENTRIES)
    ]);
    accountsCache = (accs || []).sort((a, b) => String(a.code).localeCompare(String(b.code)));
    journalsCache = (jnls || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  function getAccountName(id) {
    return accountsCache.find((a) => a.id === id)?.name || DEFAULT_ACCOUNTS.find((a) => a.id === id)?.name || id;
  }

  async function postJournalEntry({ date, voucherType, voucherNo, refId = '', narration = '', lines = [] }) {
    const cleanLines = lines
      .map((l) => ({
        accountId: l.accountId,
        accountName: l.accountName || getAccountName(l.accountId),
        debit: fromPaise(toPaise(l.debit || 0)),
        credit: fromPaise(toPaise(l.credit || 0))
      }))
      .filter((l) => l.debit > 0 || l.credit > 0);

    if (cleanLines.length < 2) {
      throw new Error('Journal entry requires at least 2 non-zero lines.');
    }

    const totalDrPaise = cleanLines.reduce((s, l) => s + toPaise(l.debit), 0);
    const totalCrPaise = cleanLines.reduce((s, l) => s + toPaise(l.credit), 0);
    if (totalDrPaise !== totalCrPaise || totalDrPaise <= 0) {
      throw new Error(`Unbalanced journal entry: Debit ₹${fromPaise(totalDrPaise)} ≠ Credit ₹${fromPaise(totalCrPaise)}`);
    }

    // Prevent duplicate posting for same refId + voucherType
    if (refId && voucherType !== 'Reversal') {
      const dup = journalsCache.find((j) => j.refId === refId && j.voucherType === voucherType && j.status === 'posted');
      if (dup) return dup;
    }

    const now = Date.now();
    const entry = {
      id: Utils.generateId('jrn'),
      date: date || new Date().toISOString().slice(0, 10),
      voucherType: voucherType || 'Journal',
      voucherNo: voucherNo || `JV-${String(journalsCache.length + 1).padStart(4, '0')}`,
      refId,
      narration,
      status: 'posted',
      totalAmount: fromPaise(totalDrPaise),
      lines: cleanLines,
      createdAt: now,
      updatedAt: now
    };
    await DB.put(DB.STORES.ERP_JOURNAL_ENTRIES, entry);
    journalsCache.unshift(entry);
    return entry;
  }

  async function reverseByRef(refId, reason = 'Cancelled') {
    if (!refId) return null;
    const originals = journalsCache.filter((j) => j.refId === refId && j.status === 'posted' && j.voucherType !== 'Reversal');
    const created = [];
    for (const orig of originals) {
      const alreadyRev = journalsCache.find((j) => j.refId === orig.id && j.voucherType === 'Reversal');
      if (alreadyRev) continue;
      const revLines = orig.lines.map((l) => ({
        accountId: l.accountId,
        accountName: l.accountName,
        debit: l.credit,
        credit: l.debit
      }));
      const rev = await postJournalEntry({
        date: new Date().toISOString().slice(0, 10),
        voucherType: 'Reversal',
        voucherNo: `REV-${orig.voucherNo}`,
        refId: orig.id,
        narration: `Reversal (${reason}): ${orig.narration}`,
        lines: revLines
      });
      created.push(rev);
    }
    return created;
  }

  async function postSaleInvoice(inv) {
    if (!inv || inv.status === 'draft' || inv.status === 'cancelled') return null;
    const grand = toPaise(inv.grandTotal);
    if (grand <= 0) return null;
    const received = Math.min(grand, Math.max(0, toPaise(inv.amountReceived)));
    const pending = grand - received;

    const cgst = toPaise(inv.cgstTotal);
    const sgst = toPaise(inv.sgstTotal);
    const igst = toPaise(inv.igstTotal);
    const salesCr = grand - cgst - sgst - igst;

    const lines = [];
    if (received > 0) {
      lines.push({ accountId: resolvePaymentAccountId(inv.paymentMethod), debit: fromPaise(received), credit: 0 });
    }
    if (pending > 0) {
      lines.push({ accountId: 'acc_ar', debit: fromPaise(pending), credit: 0 });
    }
    if (salesCr > 0) lines.push({ accountId: 'acc_sales', debit: 0, credit: fromPaise(salesCr) });
    if (cgst > 0) lines.push({ accountId: 'acc_out_cgst', debit: 0, credit: fromPaise(cgst) });
    if (sgst > 0) lines.push({ accountId: 'acc_out_sgst', debit: 0, credit: fromPaise(sgst) });
    if (igst > 0) lines.push({ accountId: 'acc_out_igst', debit: 0, credit: fromPaise(igst) });

    return postJournalEntry({
      date: inv.date,
      voucherType: 'Sales',
      voucherNo: inv.invoiceNumber,
      refId: inv.id,
      narration: `Sales Invoice ${inv.invoiceNumber} - ${inv.customerSnapshot?.name || 'Customer'}`,
      lines
    });
  }

  async function postPurchaseBill(pur) {
    if (!pur) return null;
    const total = toPaise(pur.grandTotal);
    if (total <= 0) return null;
    const paid = Math.min(total, Math.max(0, toPaise(pur.amountPaid)));
    const pending = total - paid;
    const tax = toPaise(pur.taxTotal);
    const purDr = total - tax;

    const lines = [
      { accountId: 'acc_pur', debit: fromPaise(purDr), credit: 0 }
    ];
    if (tax > 0) {
      const half = Math.floor(tax / 2);
      lines.push({ accountId: 'acc_in_cgst', debit: fromPaise(half), credit: 0 });
      lines.push({ accountId: 'acc_in_sgst', debit: fromPaise(tax - half), credit: 0 });
    }
    if (paid > 0) lines.push({ accountId: resolvePaymentAccountId(pur.paymentMode), debit: 0, credit: fromPaise(paid) });
    if (pending > 0) lines.push({ accountId: 'acc_ap', debit: 0, credit: fromPaise(pending) });

    return postJournalEntry({
      date: pur.date,
      voucherType: 'Purchase',
      voucherNo: pur.billNumber,
      refId: pur.id,
      narration: `Purchase Bill ${pur.billNumber} - ${pur.supplierName || 'Supplier'}`,
      lines
    });
  }

  async function postPayment(pay) {
    const amt = fromPaise(toPaise(pay.amount));
    if (amt <= 0) return null;
    const cashAcc = resolvePaymentAccountId(pay.mode);
    const isIn = pay.type === 'in';
    const lines = isIn
      ? [
          { accountId: cashAcc, debit: amt, credit: 0 },
          { accountId: 'acc_ar', debit: 0, credit: amt }
        ]
      : [
          { accountId: 'acc_ap', debit: amt, credit: 0 },
          { accountId: cashAcc, debit: 0, credit: amt }
        ];
    return postJournalEntry({
      date: pay.date,
      voucherType: isIn ? 'Receipt' : 'Payment',
      voucherNo: pay.reference || pay.id,
      refId: pay.id,
      narration: `${isIn ? 'Payment In' : 'Payment Out'} (${pay.mode}) - ${pay.partyName || ''}`,
      lines
    });
  }

  async function postExpense(exp) {
    const amt = fromPaise(toPaise(exp.amount));
    if (amt <= 0) return null;
    const cashAcc = resolvePaymentAccountId(exp.paymentMode);
    return postJournalEntry({
      date: exp.date,
      voucherType: 'Expense',
      voucherNo: exp.voucherNo || exp.id,
      refId: exp.id,
      narration: `Expense: ${exp.category}${exp.note ? ` - ${exp.note}` : ''}`,
      lines: [
        { accountId: 'acc_exp', debit: amt, credit: 0 },
        { accountId: cashAcc, debit: 0, credit: amt }
      ]
    });
  }

  async function postReturn(ret) {
    const amt = toPaise(ret.grandTotal);
    if (amt <= 0) return null;
    const cgst = toPaise(ret.cgstTotal);
    const sgst = toPaise(ret.sgstTotal);
    const igst = toPaise(ret.igstTotal);
    const net = amt - cgst - sgst - igst;
    const cashAcc = ret.refundMode === 'Credit' ? (ret.returnType === 'sales_return' ? 'acc_ar' : 'acc_ap') : resolvePaymentAccountId(ret.refundMode);

    if (ret.returnType === 'sales_return') {
      const lines = [{ accountId: 'acc_sales_ret', debit: fromPaise(net), credit: 0 }];
      if (cgst > 0) lines.push({ accountId: 'acc_out_cgst', debit: fromPaise(cgst), credit: 0 });
      if (sgst > 0) lines.push({ accountId: 'acc_out_sgst', debit: fromPaise(sgst), credit: 0 });
      if (igst > 0) lines.push({ accountId: 'acc_out_igst', debit: fromPaise(igst), credit: 0 });
      lines.push({ accountId: cashAcc, debit: 0, credit: fromPaise(amt) });
      return postJournalEntry({
        date: ret.date,
        voucherType: 'Credit Note',
        voucherNo: ret.returnNumber,
        refId: ret.id,
        narration: `Sales Return ${ret.returnNumber} - ${ret.partyName || ''}`,
        lines
      });
    }

    const lines = [{ accountId: cashAcc, debit: fromPaise(amt), credit: 0 }];
    lines.push({ accountId: 'acc_pur_ret', debit: 0, credit: fromPaise(net) });
    if (cgst > 0) lines.push({ accountId: 'acc_in_cgst', debit: 0, credit: fromPaise(cgst) });
    if (sgst > 0) lines.push({ accountId: 'acc_in_sgst', debit: 0, credit: fromPaise(sgst) });
    if (igst > 0) lines.push({ accountId: 'acc_in_igst', debit: 0, credit: fromPaise(igst) });
    return postJournalEntry({
      date: ret.date,
      voucherType: 'Debit Note',
      voucherNo: ret.returnNumber,
      refId: ret.id,
      narration: `Purchase Return ${ret.returnNumber} - ${ret.partyName || ''}`,
      lines
    });
  }

  function filterJournals(fromDate = '', toDate = '') {
    return journalsCache.filter((j) => {
      if (j.status !== 'posted') return false;
      if (fromDate && j.date < fromDate) return false;
      if (toDate && j.date > toDate) return false;
      return true;
    });
  }

  function buildTrialBalance(fromDate = '', toDate = '') {
    const map = new Map();
    accountsCache.forEach((a) => map.set(a.id, { ...a, debitPaise: 0, creditPaise: 0 }));
    for (const j of filterJournals(fromDate, toDate)) {
      for (const l of j.lines || []) {
        const cur = map.get(l.accountId) || { id: l.accountId, code: '9999', name: l.accountName, type: 'Asset', debitPaise: 0, creditPaise: 0 };
        cur.debitPaise += toPaise(l.debit);
        cur.creditPaise += toPaise(l.credit);
        map.set(l.accountId, cur);
      }
    }
    const rows = Array.from(map.values())
      .map((r) => {
        const net = r.debitPaise - r.creditPaise;
        return {
          ...r,
          debit: net > 0 ? fromPaise(net) : 0,
          credit: net < 0 ? fromPaise(-net) : 0,
          rawDebit: fromPaise(r.debitPaise),
          rawCredit: fromPaise(r.creditPaise)
        };
      })
      .filter((r) => r.debit > 0 || r.credit > 0);
    const totalDebit = fromPaise(rows.reduce((s, r) => s + toPaise(r.debit), 0));
    const totalCredit = fromPaise(rows.reduce((s, r) => s + toPaise(r.credit), 0));
    return { rows, totalDebit, totalCredit, isBalanced: toPaise(totalDebit) === toPaise(totalCredit) };
  }

  function buildProfitAndLoss(fromDate = '', toDate = '') {
    const tb = buildTrialBalance(fromDate, toDate);
    const incomeRows = tb.rows.filter((r) => r.type === 'Income').map((r) => ({ ...r, amount: fromPaise(toPaise(r.credit) - toPaise(r.debit)) }));
    const expenseRows = tb.rows.filter((r) => r.type === 'Expense').map((r) => ({ ...r, amount: fromPaise(toPaise(r.debit) - toPaise(r.credit)) }));
    const totalIncome = fromPaise(incomeRows.reduce((s, r) => s + toPaise(r.amount), 0));
    const totalExpense = fromPaise(expenseRows.reduce((s, r) => s + toPaise(r.amount), 0));
    return { incomeRows, expenseRows, totalIncome, totalExpense, netProfit: fromPaise(toPaise(totalIncome) - toPaise(totalExpense)) };
  }

  function buildBalanceSheet(asOfDate = '') {
    const tb = buildTrialBalance('', asOfDate);
    const pnl = buildProfitAndLoss('', asOfDate);
    const assetRows = tb.rows.filter((r) => r.type === 'Asset').map((r) => ({ ...r, amount: fromPaise(toPaise(r.debit) - toPaise(r.credit)) }));
    const liabilityRows = tb.rows.filter((r) => r.type === 'Liability').map((r) => ({ ...r, amount: fromPaise(toPaise(r.credit) - toPaise(r.debit)) }));
    const equityRows = tb.rows.filter((r) => r.type === 'Equity').map((r) => ({ ...r, amount: fromPaise(toPaise(r.credit) - toPaise(r.debit)) }));
    equityRows.push({ id: 'pnl_net', code: '3999', name: 'Current Period Net Profit / (Loss)', type: 'Equity', amount: pnl.netProfit });
    const totalAssets = fromPaise(assetRows.reduce((s, r) => s + toPaise(r.amount), 0));
    const totalLiab = fromPaise(liabilityRows.reduce((s, r) => s + toPaise(r.amount), 0));
    const totalEq = fromPaise(equityRows.reduce((s, r) => s + toPaise(r.amount), 0));
    return {
      assetRows,
      liabilityRows,
      equityRows,
      totalAssets,
      totalLiabilitiesAndEquity: fromPaise(toPaise(totalLiab) + toPaise(totalEq))
    };
  }

  function buildCashBankBook({ accountId = 'acc_cash', fromDate = '', toDate = '' } = {}) {
    const jnls = filterJournals(fromDate, toDate).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
    let runningPaise = 0;
    const entries = [];
    for (const j of jnls) {
      for (const l of j.lines || []) {
        if (l.accountId !== accountId) continue;
        runningPaise += toPaise(l.debit) - toPaise(l.credit);
        entries.push({
          date: j.date,
          voucherNo: j.voucherNo,
          voucherType: j.voucherType,
          narration: j.narration,
          debit: l.debit,
          credit: l.credit,
          balance: fromPaise(runningPaise)
        });
      }
    }
    return { accountId, accountName: getAccountName(accountId), entries, closingBalance: fromPaise(runningPaise) };
  }

  function getCashBankSummary() {
    return {
      cash: buildCashBankBook({ accountId: 'acc_cash' }).closingBalance,
      bank: buildCashBankBook({ accountId: 'acc_bank' }).closingBalance,
      upi: buildCashBankBook({ accountId: 'acc_upi' }).closingBalance
    };
  }

  function buildAgeingReport(records = [], asOf = new Date().toISOString().slice(0, 10)) {
    const refMs = new Date(asOf).getTime() || Date.now();
    const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    const rows = [];
    for (const r of records) {
      const pending = Number(r.pendingBalance ?? r.pending ?? 0);
      if (pending <= 0 || r.status === 'cancelled' || r.status === 'draft') continue;
      const dMs = new Date(r.dueDate || r.date || asOf).getTime() || refMs;
      const days = Math.max(0, Math.floor((refMs - dMs) / 86400000));
      const bucket = days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
      buckets[bucket] = fromPaise(toPaise(buckets[bucket]) + toPaise(pending));
      rows.push({
        number: r.invoiceNumber || r.billNumber || '',
        party: r.customerSnapshot?.name || r.supplierName || '',
        date: r.date,
        dueDate: r.dueDate || r.date,
        days,
        bucket,
        pending
      });
    }
    return { buckets, rows };
  }

  return {
    DEFAULT_ACCOUNTS,
    init,
    reload,
    getAccounts: () => accountsCache,
    getJournals: () => journalsCache,
    postJournalEntry,
    reverseByRef,
    postSaleInvoice,
    postPurchaseBill,
    postPayment,
    postExpense,
    postReturn,
    buildTrialBalance,
    buildProfitAndLoss,
    buildBalanceSheet,
    buildCashBankBook,
    getCashBankSummary,
    buildAgeingReport
  };
})();
