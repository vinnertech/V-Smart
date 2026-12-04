/**
 * V-SmartApp by VinnerTECH - Offline SVG Financial Charts & Report Exporter
 */
window.SPT = window.SPT || {};

window.SPT.FinanceCharts = (() => {
  'use strict';

  const { Utils } = window.SPT;

  const CURRENCIES = {
    INR: { code: 'INR', symbol: '₹', locale: 'en-IN', label: 'INR (₹)' },
    USD: { code: 'USD', symbol: '$', locale: 'en-US', label: 'USD ($)' },
    EUR: { code: 'EUR', symbol: '€', locale: 'de-DE', label: 'EUR (€)' },
    GBP: { code: 'GBP', symbol: '£', locale: 'en-GB', label: 'GBP (£)' },
    AED: { code: 'AED', symbol: 'AED ', locale: 'en-AE', label: 'AED' }
  };

  function getCurrency() {
    try {
      const saved = localStorage.getItem('vsmart_currency');
      if (saved && CURRENCIES[saved]) return saved;
    } catch (_) { /* ignore storage restrictions */ }
    return 'INR';
  }

  function setCurrency(code) {
    if (!CURRENCIES[code]) return;
    try {
      localStorage.setItem('vsmart_currency', code);
    } catch (_) { /* ignore */ }
  }

  function fmtMoney(n, code) {
    const cur = CURRENCIES[code || getCurrency()] || CURRENCIES.INR;
    const val = Number.isFinite(Number(n)) ? Number(n) : 0;
    const formatted = val.toLocaleString(cur.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${cur.symbol}${formatted}`;
  }

  function renderDonutSvg({ labelA, valA, colorA = '#4f46e5', labelB, valB, colorB = '#10b981' }) {
    const a = Math.max(0, Number(valA) || 0);
    const b = Math.max(0, Number(valB) || 0);
    const total = a + b || 1;
    const pctA = (a / total) * 100;
    const pctB = 100 - pctA;

    const r = 54;
    const c = 2 * Math.PI * r;
    const dashA = (pctA / 100) * c;
    const dashB = c - dashA;

    return `
      <div class="d-flex flex-wrap align-items-center justify-content-center gap-3 p-3 rounded-3 border bg-body">
        <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Breakdown Chart">
          <circle cx="70" cy="70" r="${r}" fill="none" stroke="${colorB}" stroke-width="18" />
          <circle cx="70" cy="70" r="${r}" fill="none" stroke="${colorA}" stroke-width="18"
            stroke-dasharray="${dashA.toFixed(2)} ${dashB.toFixed(2)}"
            transform="rotate(-90 70 70)" />
          <text x="70" y="66" text-anchor="middle" font-size="11" fill="currentColor" opacity="0.7">Total</text>
          <text x="70" y="83" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${pctA.toFixed(0)}% / ${pctB.toFixed(0)}%</text>
        </svg>
        <div class="d-flex flex-column gap-2 small">
          <div class="d-flex align-items-center gap-2">
            <span style="width:12px;height:12px;border-radius:3px;background:${colorA};display:inline-block;"></span>
            <span>${Utils.escapeHtml(labelA)}: <strong>${fmtMoney(a)}</strong> (${pctA.toFixed(1)}%)</span>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span style="width:12px;height:12px;border-radius:3px;background:${colorB};display:inline-block;"></span>
            <span>${Utils.escapeHtml(labelB)}: <strong>${fmtMoney(b)}</strong> (${pctB.toFixed(1)}%)</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderStackedBarSvg(rows, { labelKey = 'year', aKey = 'a', bKey = 'b', aLabel = 'Principal', bLabel = 'Interest', colorA = '#4f46e5', colorB = '#10b981' }) {
    if (!Array.isArray(rows) || rows.length === 0) return '';
    const maxTotal = Math.max(...rows.map((r) => (Number(r[aKey]) || 0) + (Number(r[bKey]) || 0)), 1);
    const w = Math.max(320, rows.length * 36);
    const h = 150;
    const padB = 22;
    const chartH = h - padB - 10;
    const barW = Math.min(24, Math.max(10, Math.floor((w - 20) / rows.length) - 6));

    const bars = rows.map((r, idx) => {
      const va = Math.max(0, Number(r[aKey]) || 0);
      const vb = Math.max(0, Number(r[bKey]) || 0);
      const hA = (va / maxTotal) * chartH;
      const hB = (vb / maxTotal) * chartH;
      const x = 14 + idx * ((w - 20) / rows.length);
      const yA = h - padB - hA;
      const yB = yA - hB;
      const rawLbl = r[labelKey];
      const lbl = typeof rawLbl === 'number' ? `Y${rawLbl}` : String(rawLbl);
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${yA.toFixed(1)}" width="${barW}" height="${hA.toFixed(1)}" fill="${colorA}" rx="2"><title>${aLabel}: ${fmtMoney(va)}</title></rect>
          <rect x="${x.toFixed(1)}" y="${yB.toFixed(1)}" width="${barW}" height="${hB.toFixed(1)}" fill="${colorB}" rx="2"><title>${bLabel}: ${fmtMoney(vb)}</title></rect>
          <text x="${(x + barW / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.7">${Utils.escapeHtml(lbl)}</text>
        </g>
      `;
    }).join('');

    return `
      <div class="p-3 rounded-3 border bg-body overflow-auto">
        <div class="small fw-semibold mb-2">Breakdown (${Utils.escapeHtml(aLabel)} vs ${Utils.escapeHtml(bLabel)})</div>
        <svg width="100%" viewBox="0 0 ${w} ${h}" style="min-width:${Math.min(w, 420)}px; max-height:180px;">
          ${bars}
        </svg>
      </div>
    `;
  }

  function downloadReportCsv(filename, title, summaryMetrics, headers, rows) {
    const lines = [
      [title, `Generated by V-SmartApp by VinnerTECH (${new Date().toLocaleDateString()})`],
      [],
      ['Summary Metric', 'Value'],
      ...summaryMetrics.map((m) => [m.label, m.value]),
      [],
      headers,
      ...rows
    ];
    const csv = Utils.toCsv(lines[0], lines.slice(1));
    Utils.downloadFile(filename, csv, 'text/csv;charset=utf-8');
    Utils.showToast('Financial report CSV downloaded', 'success');
  }

  function printReportPdf(title, summaryMetrics, headers, rows) {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      Utils.showToast('Popup blocked — allow popups to print/save PDF report', 'warning');
      return;
    }
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>${Utils.escapeHtml(title)} — V-SmartApp by VinnerTECH</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
    h1 { font-size: 20px; margin-bottom: 4px; color: #4f46e5; }
    .sub { font-size: 12px; color: #64748b; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
    .card .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; }
    .card .val { font-size: 15px; font-weight: bold; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: right; }
    th:first-child, td:first-child { text-align: left; }
    th { background: #f1f5f9; }
  </style>
</head>
<body>
  <h1>${Utils.escapeHtml(title)}</h1>
  <div class="sub">Generated by V-SmartApp by VinnerTECH • ${new Date().toLocaleString()}</div>
  <div class="grid">
    ${summaryMetrics.map((m) => `<div class="card"><div class="lbl">${Utils.escapeHtml(m.label)}</div><div class="val">${Utils.escapeHtml(m.value)}</div></div>`).join('')}
  </div>
  <table>
    <thead><tr>${headers.map((h) => `<th>${Utils.escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${Utils.escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  return {
    CURRENCIES,
    getCurrency,
    setCurrency,
    fmtMoney,
    renderDonutSvg,
    renderStackedBarSvg,
    downloadReportCsv,
    downloadCsvReport: downloadReportCsv,
    printReportPdf,
    openPrintableReport: printReportPdf
  };
})();
