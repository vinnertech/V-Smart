/**
 * Smart Productivity Toolkit - Advanced Calculator, 15 Utility Tools & History
 */
window.SPT = window.SPT || {};

window.SPT.Calculator = (() => {
  'use strict';

  const { DB, Utils, CalcEngine } = window.SPT;

  let expression = '';
  let lastResult = '0';
  let justEvaluated = false;
  let angleMode = 'DEG';
  let showScientific = true;
  let activeTab = 'standard'; // 'standard' | 'tools'
  let activeTool = 'gst';
  let historyCache = [];
  let selectedHistoryIds = new Set();

  const TOOL_LIST = [
    { id: 'home-loan', label: 'Home Loan EMI', icon: 'bi-house-heart' },
    { id: 'car-loan', label: 'Car Loan EMI', icon: 'bi-car-front' },
    { id: 'personal-loan', label: 'Personal Loan EMI', icon: 'bi-person-badge' },
    { id: 'overdraft', label: 'Overdraft (OD)', icon: 'bi-wallet2' },
    { id: 'fd', label: 'FD (Fixed Deposit)', icon: 'bi-safe2' },
    { id: 'rd', label: 'RD (Recurring Dep.)', icon: 'bi-calendar2-plus' },
    { id: 'mutual-fund', label: 'Mutual Fund (SIP)', icon: 'bi-graph-up' },
    { id: 'emi', label: 'EMI Loan (General)', icon: 'bi-bank' },
    { id: 'gst', label: 'GST Calculator', icon: 'bi-receipt' },
    { id: 'discount', label: 'Discount', icon: 'bi-tag' },
    { id: 'percentage', label: 'Percentage', icon: 'bi-percent' },
    { id: 'profit-loss', label: 'Profit & Loss', icon: 'bi-graph-up-arrow' },
    { id: 'simple-interest', label: 'Simple Interest', icon: 'bi-cash-coin' },
    { id: 'compound-interest', label: 'Compound Interest', icon: 'bi-piggy-bank' },
    { id: 'age', label: 'Age Calculator', icon: 'bi-cake2' },
    { id: 'date-diff', label: 'Date Difference', icon: 'bi-calendar-range' },
    { id: 'unit', label: 'Unit Converter', icon: 'bi-rulers' },
    { id: 'currency', label: 'Currency (Manual)', icon: 'bi-currency-exchange' },
    { id: 'tip', label: 'Tip Calculator', icon: 'bi-cup-hot' },
    { id: 'split-bill', label: 'Split Bill', icon: 'bi-people' },
    { id: 'bmi', label: 'BMI Calculator', icon: 'bi-heart-pulse' },
    { id: 'time-duration', label: 'Time Duration', icon: 'bi-stopwatch' }
  ];

  async function saveCalculation(exprText, resultText, type = 'Standard') {
    const now = Date.now();
    const record = {
      id: Utils.generateId('calc'),
      expression: String(exprText),
      result: String(resultText),
      type,
      favorite: false,
      createdAt: now
    };
    await DB.put(DB.STORES.CALCULATIONS, record);
    historyCache.unshift(record);
    if (window.SPT.App && typeof window.SPT.App.recordRecent === 'function') {
      window.SPT.App.recordRecent('calculation', record.id, `${exprText} = ${resultText}`);
    }
    return record;
  }

  function getPrecision() {
    return window.SPT.State?.settings?.calcPrecision || 10;
  }

  function updateDisplay() {
    const exprEl = document.getElementById('calcExprDisplay');
    const resEl = document.getElementById('calcResultDisplay');
    const prevEl = document.getElementById('calcPreviewDisplay');
    if (!exprEl || !resEl || !prevEl) return;

    exprEl.textContent = expression || '0';
    resEl.textContent = lastResult;

    if (expression.trim()) {
      try {
        const { formatted } = CalcEngine.evaluate(expression, { angleMode, precision: getPrecision(), autoClose: true });
        prevEl.textContent = `= ${formatted}`;
        prevEl.classList.remove('text-danger');
      } catch (_) {
        prevEl.textContent = '';
      }
    } else {
      prevEl.textContent = '';
    }
  }

  function appendToken(token) {
    if (expression === 'Error') expression = '';
    if (justEvaluated) {
      const isContinuationOp = /^(\+|-|×|÷|\^|%| mod )/.test(token);
      if (!isContinuationOp) {
        expression = '';
      }
      justEvaluated = false;
    }
    expression += token;
    updateDisplay();
  }

  function backspace() {
    justEvaluated = false;
    if (!expression) return;
    expression = expression.slice(0, -1);
    updateDisplay();
  }

  function clearAll() {
    justEvaluated = false;
    expression = '';
    lastResult = '0';
    updateDisplay();
  }

  function toggleSign() {
    if (!expression) {
      if (lastResult !== '0' && lastResult !== 'Error') {
        expression = lastResult.startsWith('-') ? lastResult.slice(1) : `-${lastResult}`;
      } else {
        expression = '-';
      }
    } else if (expression.startsWith('-(') && expression.endsWith(')')) {
      expression = expression.slice(2, -1);
    } else {
      expression = `-(${expression})`;
    }
    updateDisplay();
  }

  async function evaluateCurrent() {
    const toEval = expression.trim() || lastResult;
    if (!toEval) return;
    try {
      const { formatted } = CalcEngine.evaluate(toEval, { angleMode, precision: getPrecision(), autoClose: true });
      const type = /[a-zA-Zπ^!]/.test(toEval) ? 'Scientific' : 'Standard';
      await saveCalculation(toEval, formatted, type);
      lastResult = formatted;
      expression = formatted;
      justEvaluated = true;
      updateDisplay();
      if (window.SPT.Dashboard) window.SPT.Dashboard.refreshIfVisible();
    } catch (err) {
      const prevEl = document.getElementById('calcPreviewDisplay');
      if (prevEl) {
        prevEl.textContent = err.message || 'Invalid expression';
        prevEl.classList.add('text-danger');
      }
      Utils.showToast(err.message || 'Invalid expression', 'error');
    }
  }

  function renderCalculatorView() {
    const container = document.getElementById('view-calculator');
    if (!container) return;

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="btn-group" role="group" aria-label="Calculator Mode">
          <button type="button" class="btn ${activeTab === 'standard' ? 'btn-primary' : 'btn-outline-primary'}" id="calcTabStandard">
            <i class="bi bi-calculator me-1"></i>Smart Calculator
          </button>
          <button type="button" class="btn ${activeTab === 'tools' ? 'btn-primary' : 'btn-outline-primary'}" id="calcTabTools">
            <i class="bi bi-tools me-1"></i>22 Financial &amp; Utility Tools
          </button>
        </div>
        <button type="button" class="btn btn-outline-secondary btn-sm" id="calcOpenHistoryBtn">
          <i class="bi bi-clock-history me-1"></i>View History
        </button>
      </div>

      <div id="calcStandardPane" class="${activeTab === 'standard' ? '' : 'd-none'}">
        <div class="row g-3">
          <div class="col-12 col-lg-7">
            <div class="spt-card p-3">
              <div class="d-flex align-items-center justify-content-between mb-2">
                <div class="d-flex align-items-center gap-2">
                  <button type="button" class="btn btn-sm ${angleMode === 'DEG' ? 'btn-primary' : 'btn-outline-secondary'}" id="calcAngleBtn">${angleMode}</button>
                  <button type="button" class="btn btn-sm ${showScientific ? 'btn-primary' : 'btn-outline-secondary'}" id="calcSciToggleBtn">
                    <i class="bi bi-sliders me-1"></i>Scientific
                  </button>
                </div>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="calcCopyResBtn" title="Copy Result">
                  <i class="bi bi-clipboard me-1"></i>Copy
                </button>
              </div>

              <div class="spt-calc-display mb-3">
                <div class="spt-calc-expr" id="calcExprDisplay">0</div>
                <div class="spt-calc-result" id="calcResultDisplay">0</div>
                <div class="spt-calc-preview" id="calcPreviewDisplay"></div>
              </div>

              <div class="spt-calc-sci-grid mb-2 ${showScientific ? '' : 'd-none'}" id="calcSciGrid">
                <button class="spt-calc-btn sci" data-ins="sin(">sin</button>
                <button class="spt-calc-btn sci" data-ins="cos(">cos</button>
                <button class="spt-calc-btn sci" data-ins="tan(">tan</button>
                <button class="spt-calc-btn sci" data-ins="log(">log</button>
                <button class="spt-calc-btn sci" data-ins="ln(">ln</button>
                <button class="spt-calc-btn sci" data-ins="sqrt(">√</button>
                <button class="spt-calc-btn sci" data-ins="sq(">x²</button>
                <button class="spt-calc-btn sci" data-ins="^">xʸ</button>
                <button class="spt-calc-btn sci" data-ins="inv(">1/x</button>
                <button class="spt-calc-btn sci" data-ins="exp(">eˣ</button>
                <button class="spt-calc-btn sci" data-ins="π">π</button>
                <button class="spt-calc-btn sci" data-ins="e">e</button>
                <button class="spt-calc-btn sci" data-ins="!">n!</button>
                <button class="spt-calc-btn sci" data-ins=" mod ">mod</button>
                <button class="spt-calc-btn sci" data-ins="e+">EXP</button>
              </div>

              <div class="spt-calc-grid">
                <button class="spt-calc-btn danger-soft" data-act="clear">AC</button>
                <button class="spt-calc-btn op" data-ins="(">(</button>
                <button class="spt-calc-btn op" data-ins=")">)</button>
                <button class="spt-calc-btn op" data-ins="÷">÷</button>

                <button class="spt-calc-btn" data-ins="7">7</button>
                <button class="spt-calc-btn" data-ins="8">8</button>
                <button class="spt-calc-btn" data-ins="9">9</button>
                <button class="spt-calc-btn op" data-ins="×">×</button>

                <button class="spt-calc-btn" data-ins="4">4</button>
                <button class="spt-calc-btn" data-ins="5">5</button>
                <button class="spt-calc-btn" data-ins="6">6</button>
                <button class="spt-calc-btn op" data-ins="-">−</button>

                <button class="spt-calc-btn" data-ins="1">1</button>
                <button class="spt-calc-btn" data-ins="2">2</button>
                <button class="spt-calc-btn" data-ins="3">3</button>
                <button class="spt-calc-btn op" data-ins="+">+</button>

                <button class="spt-calc-btn" data-act="sign">+/−</button>
                <button class="spt-calc-btn" data-ins="0">0</button>
                <button class="spt-calc-btn" data-ins=".">.</button>
                <button class="spt-calc-btn eq" data-act="eval">=</button>

                <button class="spt-calc-btn op" data-ins="%">%</button>
                <button class="spt-calc-btn op" data-ins="abs(">|x|</button>
                <button class="spt-calc-btn danger-soft" style="grid-column: span 2;" data-act="back"><i class="bi bi-backspace me-1"></i>Backspace</button>
              </div>
            </div>
          </div>

          <div class="col-12 col-lg-5">
            <div class="spt-card p-3 h-100">
              <div class="d-flex align-items-center justify-content-between mb-2">
                <h6 class="fw-bold mb-0"><i class="bi bi-clock-history me-1 text-primary"></i>Recent Calculations</h6>
                <button type="button" class="btn btn-sm btn-link text-decoration-none p-0" id="calcSeeAllHistBtn">See All</button>
              </div>
              <div id="calcMiniHistory" class="d-flex flex-column gap-2"></div>
            </div>
          </div>
        </div>
      </div>

      <div id="calcToolsPane" class="${activeTab === 'tools' ? '' : 'd-none'}">
        <div class="row g-3">
          <div class="col-12 col-md-4 col-lg-3">
            <div class="spt-card p-2">
              <div class="list-group list-group-flush" id="calcToolMenu">
                ${TOOL_LIST.map((t) => `
                  <button type="button" class="list-group-item list-group-item-action rounded-3 border-0 mb-1 d-flex align-items-center gap-2 ${activeTool === t.id ? 'active' : ''}" data-tool="${t.id}">
                    <i class="bi ${t.icon}"></i>
                    <span class="small fw-semibold">${t.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
          <div class="col-12 col-md-8 col-lg-9">
            <div class="spt-card p-3 p-md-4" id="calcToolWorkspace"></div>
          </div>
        </div>
      </div>
    `;

    bindCalculatorEvents(container);
    updateDisplay();
    renderMiniHistory();
    if (activeTab === 'tools') renderActiveTool();
  }

  function bindCalculatorEvents(container) {
    container.querySelector('#calcTabStandard')?.addEventListener('click', () => {
      activeTab = 'standard';
      renderCalculatorView();
    });
    container.querySelector('#calcTabTools')?.addEventListener('click', () => {
      activeTab = 'tools';
      renderCalculatorView();
    });
    container.querySelector('#calcOpenHistoryBtn')?.addEventListener('click', () => window.SPT.App.navigate('calc-history'));
    container.querySelector('#calcSeeAllHistBtn')?.addEventListener('click', () => window.SPT.App.navigate('calc-history'));

    container.querySelector('#calcAngleBtn')?.addEventListener('click', () => {
      angleMode = angleMode === 'DEG' ? 'RAD' : 'DEG';
      renderCalculatorView();
    });
    container.querySelector('#calcSciToggleBtn')?.addEventListener('click', () => {
      showScientific = !showScientific;
      renderCalculatorView();
    });
    container.querySelector('#calcCopyResBtn')?.addEventListener('click', () => {
      Utils.copyToClipboard(lastResult, 'Result copied');
    });

    container.querySelectorAll('[data-ins]').forEach((btn) => {
      btn.addEventListener('click', () => appendToken(btn.getAttribute('data-ins')));
    });
    container.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        if (act === 'clear') clearAll();
        else if (act === 'back') backspace();
        else if (act === 'sign') toggleSign();
        else if (act === 'eval') evaluateCurrent();
      });
    });

    container.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTool = btn.getAttribute('data-tool');
        container.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b === btn));
        renderActiveTool();
      });
    });
  }

  function renderMiniHistory() {
    const el = document.getElementById('calcMiniHistory');
    if (!el) return;
    const recent = historyCache.slice(0, 8);
    if (recent.length === 0) {
      el.innerHTML = `<div class="text-muted small py-4 text-center">No calculations yet. Try an expression!</div>`;
      return;
    }
    el.innerHTML = recent.map((item) => `
      <div class="p-2 rounded-3 border bg-body-tertiary d-flex align-items-center justify-content-between gap-2">
        <div class="min-w-0">
          <div class="small text-muted text-truncate">${Utils.escapeHtml(item.expression)}</div>
          <div class="fw-bold text-truncate">= ${Utils.escapeHtml(item.result)}</div>
        </div>
        <div class="d-flex gap-1 flex-shrink-0">
          <button type="button" class="btn btn-sm btn-outline-secondary" data-mini-reuse="${item.id}" title="Reuse"><i class="bi bi-arrow-up-left"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-mini-copy="${item.id}" title="Copy Result"><i class="bi bi-clipboard"></i></button>
        </div>
      </div>
    `).join('');

    el.querySelectorAll('[data-mini-reuse]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = historyCache.find((x) => x.id === b.getAttribute('data-mini-reuse'));
        if (item) {
          expression = item.result;
          lastResult = item.result;
          updateDisplay();
        }
      });
    });
    el.querySelectorAll('[data-mini-copy]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = historyCache.find((x) => x.id === b.getAttribute('data-mini-copy'));
        if (item) Utils.copyToClipboard(item.result, 'Result copied');
      });
    });
  }

  // ==================== 15 UTILITY CALCULATOR TOOLS ====================
  function renderActiveTool() {
    const ws = document.getElementById('calcToolWorkspace');
    if (!ws) return;

    const toolRenderers = {
      'home-loan': (w) => renderLoanTool(w, { title: 'Home Loan EMI Calculator', icon: 'bi-house-heart', p: 3000000, r: 8.5, years: 20 }),
      'car-loan': (w) => renderLoanTool(w, { title: 'Car Loan EMI Calculator', icon: 'bi-car-front', p: 800000, r: 9.2, years: 5 }),
      'personal-loan': (w) => renderLoanTool(w, { title: 'Personal Loan EMI Calculator', icon: 'bi-person-badge', p: 300000, r: 12.5, years: 3 }),
      'overdraft': renderOverdraftTool,
      'fd': renderFdTool,
      'rd': renderRdTool,
      'mutual-fund': renderMutualFundTool,
      'emi': (w) => renderLoanTool(w, { title: 'EMI Loan Calculator', icon: 'bi-bank', p: 500000, r: 8.5, years: 5 }),
      'gst': renderGstTool,
      'discount': renderDiscountTool,
      'percentage': renderPercentageTool,
      'profit-loss': renderProfitLossTool,
      'simple-interest': renderSimpleInterestTool,
      'compound-interest': renderCompoundInterestTool,
      'age': renderAgeTool,
      'date-diff': renderDateDiffTool,
      'unit': renderUnitTool,
      'currency': renderCurrencyTool,
      'tip': renderTipTool,
      'split-bill': renderSplitBillTool,
      'bmi': renderBmiTool,
      'time-duration': renderTimeDurationTool
    };

    const renderer = toolRenderers[activeTool] || renderGstTool;
    renderer(ws);
  }

  function showToolResult(ws, summaryExpr, { metrics = [], formula = '', extraHtml = '', copyText = '' }, plainResult, typeLabel) {
    const box = ws.querySelector('#toolResultBox');
    if (!box) return;
    const summaryText = copyText || `${typeLabel}: ${plainResult}\nFormula/Input: ${summaryExpr}`;
    box.className = 'spt-tool-breakdown mt-3';
    box.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <span class="fw-bold text-primary"><i class="bi bi-check2-circle me-1"></i>Detailed Calculation Breakdown</span>
        <button type="button" class="btn btn-sm btn-outline-primary" id="toolCopyBreakdownBtn"><i class="bi bi-clipboard me-1"></i>Copy Breakdown</button>
      </div>
      <div class="spt-breakdown-grid mb-2">
        ${metrics.map((m) => `
          <div class="spt-breakdown-item">
            <div class="label">${Utils.escapeHtml(m.label)}</div>
            <div class="value ${m.highlight ? 'text-primary' : ''}">${Utils.escapeHtml(m.value)}</div>
          </div>
        `).join('')}
      </div>
      ${formula ? `<div class="small text-muted mb-1"><strong>Formula / Steps:</strong> ${Utils.escapeHtml(formula)}</div>` : ''}
      ${extraHtml ? `<div class="mt-2">${extraHtml}</div>` : ''}
    `;
    box.classList.remove('d-none');
    box.querySelector('#toolCopyBreakdownBtn')?.addEventListener('click', () => {
      Utils.copyToClipboard(summaryText, 'Calculation breakdown copied');
    });
    saveCalculation(summaryExpr, plainResult, typeLabel);
  }

  function renderGstTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-receipt me-2 text-primary"></i>GST Calculator</h5>
      <p class="small text-muted mb-3">Compute Exclusive or Inclusive GST with CGST/SGST (intra-state) and IGST (inter-state) breakdown.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Amount</label><input type="number" step="any" class="form-control" id="gstAmt" value="1000"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">GST Rate (%)</label><input type="number" step="any" class="form-control" id="gstRate" value="18"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Mode</label>
          <select class="form-select" id="gstMode"><option value="exclusive">Exclusive (Add GST)</option><option value="inclusive">Inclusive (Extract GST)</option></select>
        </div>
      </div>
      <button class="btn btn-primary mt-3" id="gstCalcBtn">Calculate GST</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#gstCalcBtn').addEventListener('click', () => {
      const amt = parseFloat(ws.querySelector('#gstAmt').value);
      const rate = parseFloat(ws.querySelector('#gstRate').value);
      const mode = ws.querySelector('#gstMode').value;
      if (Number.isNaN(amt) || Number.isNaN(rate) || amt < 0 || rate < 0) return Utils.showToast('Enter valid non-negative numbers', 'error');
      let net, gst, total, formula;
      if (mode === 'exclusive') {
        net = amt;
        gst = (amt * rate) / 100;
        total = net + gst;
        formula = `GST = ${amt} × (${rate}/100) = ${gst.toFixed(2)}; Total = ${net.toFixed(2)} + ${gst.toFixed(2)} = ${total.toFixed(2)}`;
      } else {
        total = amt;
        net = amt / (1 + rate / 100);
        gst = total - net;
        formula = `Net = ${amt} / (1 + ${rate}/100) = ${net.toFixed(2)}; GST = ${amt} − ${net.toFixed(2)} = ${gst.toFixed(2)}`;
      }
      const cgst = gst / 2;
      showToolResult(ws, `GST(${amt}, ${rate}%, ${mode})`, {
        metrics: [
          { label: 'Net Base Amount', value: net.toFixed(2) },
          { label: `Total GST (${rate}%)`, value: gst.toFixed(2) },
          { label: `CGST (${rate / 2}%)`, value: cgst.toFixed(2) },
          { label: `SGST (${rate / 2}%)`, value: cgst.toFixed(2) },
          { label: 'IGST (Inter-state)', value: gst.toFixed(2) },
          { label: 'Gross Total', value: total.toFixed(2), highlight: true }
        ],
        formula,
        copyText: `GST Calculation (${mode})\nNet Amount: ${net.toFixed(2)}\nTotal GST (${rate}%): ${gst.toFixed(2)} (CGST ${cgst.toFixed(2)} + SGST ${cgst.toFixed(2)})\nGross Total: ${total.toFixed(2)}`
      }, `Total: ${total.toFixed(2)} (GST: ${gst.toFixed(2)})`, 'GST Calculator');
    });
  }

  function renderDiscountTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-tag me-2 text-primary"></i>Discount Calculator</h5>
      <p class="small text-muted mb-3">Calculate savings, final payable price, and optional extra tax after discount.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Original Price</label><input type="number" step="any" class="form-control" id="discPrice" value="1200"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Discount (%)</label><input type="number" step="any" class="form-control" id="discPct" value="20"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Tax After Discount (%)</label><input type="number" step="any" class="form-control" id="discTax" value="0"></div>
      </div>
      <button class="btn btn-primary mt-3" id="discCalcBtn">Calculate Discount</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#discCalcBtn').addEventListener('click', () => {
      const p = parseFloat(ws.querySelector('#discPrice').value);
      const d = parseFloat(ws.querySelector('#discPct').value);
      const tax = parseFloat(ws.querySelector('#discTax').value) || 0;
      if (Number.isNaN(p) || Number.isNaN(d) || p < 0 || d < 0 || tax < 0) return Utils.showToast('Enter valid non-negative numbers', 'error');
      const saved = (p * d) / 100;
      const discounted = p - saved;
      const taxAmt = (discounted * tax) / 100;
      const finalPay = discounted + taxAmt;
      showToolResult(ws, `Discount(${p} - ${d}% + ${tax}% tax)`, {
        metrics: [
          { label: 'Original Price', value: p.toFixed(2) },
          { label: `You Save (${d}%)`, value: saved.toFixed(2) },
          { label: 'Discounted Price', value: discounted.toFixed(2) },
          { label: `Tax (${tax}%)`, value: taxAmt.toFixed(2) },
          { label: 'Final Payable', value: finalPay.toFixed(2), highlight: true }
        ],
        formula: `Savings = ${p} × ${d}% = ${saved.toFixed(2)}; Discounted = ${p} − ${saved.toFixed(2)} = ${discounted.toFixed(2)}; Tax = ${taxAmt.toFixed(2)}`
      }, `${finalPay.toFixed(2)} (Saved ${saved.toFixed(2)})`, 'Discount Calculator');
    });
  }

  function renderPercentageTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-percent me-2 text-primary"></i>Percentage Calculator</h5>
      <p class="small text-muted mb-3">Compute percentage of a value, percentage share, or percentage increase/decrease.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Operation</label>
          <select class="form-select" id="pctOp">
            <option value="of">What is X% of Y?</option>
            <option value="whatpct">X is what % of Y?</option>
            <option value="change">% Change from X to Y</option>
          </select>
        </div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Value X</label><input type="number" step="any" class="form-control" id="pctX" value="25"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Value Y</label><input type="number" step="any" class="form-control" id="pctY" value="200"></div>
      </div>
      <button class="btn btn-primary mt-3" id="pctCalcBtn">Calculate</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#pctCalcBtn').addEventListener('click', () => {
      const op = ws.querySelector('#pctOp').value;
      const x = parseFloat(ws.querySelector('#pctX').value);
      const y = parseFloat(ws.querySelector('#pctY').value);
      if (Number.isNaN(x) || Number.isNaN(y)) return Utils.showToast('Enter valid numbers', 'error');
      let res, expr, formula, metrics;
      if (op === 'of') {
        res = (x / 100) * y;
        expr = `${x}% of ${y}`;
        formula = `(${x} ÷ 100) × ${y} = ${res.toFixed(4).replace(/\.?0+$/, '')}`;
        metrics = [
          { label: 'Percentage Result', value: res.toFixed(4).replace(/\.?0+$/, ''), highlight: true },
          { label: 'Y + X%', value: (y + res).toFixed(2) },
          { label: 'Y − X%', value: (y - res).toFixed(2) }
        ];
      } else if (op === 'whatpct') {
        if (y === 0) return Utils.showToast('Y cannot be zero', 'error');
        res = (x / y) * 100;
        expr = `${x} of ${y} (%)`;
        formula = `(${x} ÷ ${y}) × 100 = ${res.toFixed(2)}%`;
        metrics = [
          { label: 'Percentage Share', value: `${res.toFixed(2)}%`, highlight: true },
          { label: 'Remaining Share', value: `${(100 - res).toFixed(2)}%` },
          { label: 'Ratio (X : Y)', value: `${x} : ${y}` }
        ];
      } else {
        if (x === 0) return Utils.showToast('Initial value X cannot be zero', 'error');
        res = ((y - x) / x) * 100;
        expr = `% Change(${x} -> ${y})`;
        const diff = y - x;
        formula = `((${y} − ${x}) ÷ ${x}) × 100 = ${res.toFixed(2)}%`;
        metrics = [
          { label: diff >= 0 ? 'Percentage Increase' : 'Percentage Decrease', value: `${res.toFixed(2)}%`, highlight: true },
          { label: 'Absolute Difference', value: diff.toFixed(2) },
          { label: 'Multiplier', value: `${(y / x).toFixed(4)}×` }
        ];
      }
      const formatted = op === 'of' ? res.toFixed(4).replace(/\.?0+$/, '') : `${res.toFixed(2)}%`;
      showToolResult(ws, expr, { metrics, formula }, formatted, 'Percentage Calculator');
    });
  }

  function renderProfitLossTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-graph-up-arrow me-2 text-primary"></i>Profit &amp; Loss Calculator</h5>
      <p class="small text-muted mb-3">Analyze profit/loss amount, markup percentage (on CP), and profit margin (on SP).</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Cost Price (CP)</label><input type="number" step="any" class="form-control" id="plCp" value="500"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Selling Price (SP)</label><input type="number" step="any" class="form-control" id="plSp" value="650"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Quantity (Units)</label><input type="number" step="1" class="form-control" id="plQty" value="1"></div>
      </div>
      <button class="btn btn-primary mt-3" id="plCalcBtn">Calculate</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#plCalcBtn').addEventListener('click', () => {
      const cp = parseFloat(ws.querySelector('#plCp').value);
      const sp = parseFloat(ws.querySelector('#plSp').value);
      const qty = Math.max(1, parseInt(ws.querySelector('#plQty').value, 10) || 1);
      if (Number.isNaN(cp) || Number.isNaN(sp) || cp <= 0) return Utils.showToast('Enter valid prices (CP > 0)', 'error');
      const diff = sp - cp;
      const pctOnCp = (Math.abs(diff) / cp) * 100;
      const marginOnSp = sp > 0 ? (diff / sp) * 100 : 0;
      const label = diff >= 0 ? 'Profit' : 'Loss';
      showToolResult(ws, `P&L(CP=${cp}, SP=${sp}, Qty=${qty})`, {
        metrics: [
          { label: `${label} / Unit`, value: Math.abs(diff).toFixed(2), highlight: true },
          { label: `Total ${label} (${qty} units)`, value: (Math.abs(diff) * qty).toFixed(2) },
          { label: `${label} % (Markup on CP)`, value: `${pctOnCp.toFixed(2)}%` },
          { label: 'Gross Margin (on SP)', value: `${marginOnSp.toFixed(2)}%` }
        ],
        formula: `${label} = |${sp} − ${cp}| = ${Math.abs(diff).toFixed(2)}; Markup % = (${Math.abs(diff).toFixed(2)} ÷ ${cp}) × 100 = ${pctOnCp.toFixed(2)}%`
      }, `${label}: ${Math.abs(diff).toFixed(2)} (${pctOnCp.toFixed(2)}%)`, 'Profit & Loss');
    });
  }

  function bindReportButtons(ws, { filename, title, metrics, headers, rows }) {
    const FC = window.SPT.FinanceCharts;
    if (!FC) return;
    ws.querySelector('#finDownloadCsvBtn')?.addEventListener('click', () => {
      FC.downloadReportCsv(filename, title, metrics, headers, rows);
    });
    ws.querySelector('#finPrintPdfBtn')?.addEventListener('click', () => {
      FC.printReportPdf(title, metrics, headers, rows);
    });
  }

  function renderLoanTool(ws, { title, icon, p: defP, r: defR, years: defY }) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi ${icon} me-2 text-primary"></i>${title}</h5>
      <p class="small text-muted mb-3">Interactive Donut &amp; Yearly Charts, full-duration EMI schedule, and downloadable CSV / PDF report.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Loan Amount</label><input type="number" step="any" class="form-control" id="emiP" value="${defP}"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Interest Rate (% p.a.)</label><input type="number" step="any" class="form-control" id="emiR" value="${defR}"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Tenure</label><input type="number" step="1" class="form-control" id="emiTen" value="${defY}"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Unit</label>
          <select class="form-select" id="emiUnit"><option value="years" selected>Years</option><option value="months">Months</option></select>
        </div>
      </div>
      <button class="btn btn-primary mt-3" id="emiCalcBtn">Calculate EMI &amp; Chart</button>
      <div id="toolResultBox" class="d-none"></div>
    `;

    ws.querySelector('#emiCalcBtn').addEventListener('click', () => {
      const p = parseFloat(ws.querySelector('#emiP').value);
      const annualR = parseFloat(ws.querySelector('#emiR').value);
      const tenVal = parseInt(ws.querySelector('#emiTen').value, 10);
      const unit = ws.querySelector('#emiUnit').value;
      const n = unit === 'years' ? tenVal * 12 : tenVal;
      if (Number.isNaN(p) || Number.isNaN(annualR) || Number.isNaN(n) || p <= 0 || n <= 0 || annualR < 0) {
        return Utils.showToast('Enter valid loan details', 'error');
      }
      const r = annualR / 12 / 100;
      const emi = r === 0 ? p / n : (p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      const totalPay = emi * n;
      const totalInt = totalPay - p;

      let bal = p;
      const yearRows = [];
      let yrPrin = 0, yrInt = 0;
      for (let m = 1; m <= n; m++) {
        const mInt = bal * r;
        const mPrin = emi - mInt;
        bal = Math.max(0, bal - mPrin);
        yrPrin += mPrin;
        yrInt += mInt;
        if (m % 12 === 0 || m === n) {
          yearRows.push({ year: Math.ceil(m / 12), prin: yrPrin, int: yrInt, total: yrPrin + yrInt, bal });
          yrPrin = 0; yrInt = 0;
        }
      }

      const metrics = [
        { label: 'Monthly EMI', value: FC.fmtMoney(emi), highlight: true },
        { label: 'Principal Amount', value: FC.fmtMoney(p) },
        { label: 'Total Interest', value: FC.fmtMoney(totalInt) },
        { label: 'Total Payable', value: FC.fmtMoney(totalPay) },
        { label: 'Tenure', value: `${n} Months (${(n / 12).toFixed(1)} Yrs)` }
      ];

      const chartsHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Principal', valA: p, colorA: '#4f46e5', labelB: 'Total Interest', valB: totalInt, colorB: '#f59e0b' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'prin', bKey: 'int', aLabel: 'Principal', bLabel: 'Interest', colorA: '#4f46e5', colorB: '#f59e0b' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">Complete Full-Duration Amortization Schedule (${yearRows.length} Year${yearRows.length > 1 ? 's' : ''})</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 320px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Year</th><th>Principal Paid</th><th>Interest Paid</th><th>Total Paid</th><th>Ending Balance</th></tr></thead>
            <tbody>
              ${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.prin)}</td><td>${FC.fmtMoney(y.int)}</td><td>${FC.fmtMoney(y.total)}</td><td>${FC.fmtMoney(y.bal)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      showToolResult(ws, `${title}(P=${p}, R=${annualR}%, N=${n}m)`, {
        metrics,
        formula: `EMI = P × r × (1+r)^n / ((1+r)^n − 1), where r = ${(r * 100).toFixed(4)}%/mo`,
        extraHtml: chartsHtml
      }, `EMI: ${emi.toFixed(2)}`, title);

      bindReportButtons(ws, {
        filename: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_report.csv`,
        title,
        metrics,
        headers: ['Year', 'Principal Paid', 'Interest Paid', 'Total Paid', 'Ending Balance'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.prin.toFixed(2), y.int.toFixed(2), y.total.toFixed(2), y.bal.toFixed(2)])
      });
    });
  }

  function renderOverdraftTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-wallet2 me-2 text-primary"></i>Overdraft (OD) Interest Calculator</h5>
      <p class="small text-muted mb-3">Overdraft charges interest only on the utilized amount for exact days used, saving interest vs. a full term loan.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Sanctioned OD Limit</label><input type="number" step="any" class="form-control" id="odLimit" value="500000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Utilized Amount</label><input type="number" step="any" class="form-control" id="odUsed" value="200000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Annual Interest (%)</label><input type="number" step="any" class="form-control" id="odRate" value="11.5"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Days Utilized</label><input type="number" step="1" class="form-control" id="odDays" value="45"></div>
      </div>
      <button class="btn btn-primary mt-3" id="odCalcBtn">Calculate OD Interest</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#odCalcBtn').addEventListener('click', () => {
      const limit = parseFloat(ws.querySelector('#odLimit').value);
      const used = parseFloat(ws.querySelector('#odUsed').value);
      const rate = parseFloat(ws.querySelector('#odRate').value);
      const days = parseInt(ws.querySelector('#odDays').value, 10);
      if ([limit, used, rate, days].some(Number.isNaN) || used < 0 || rate < 0 || days < 1 || limit <= 0) {
        return Utils.showToast('Enter valid OD details', 'error');
      }
      const dailyInterest = (used * (rate / 100)) / 365;
      const totalOdInterest = dailyInterest * days;
      const totalRepayable = used + totalOdInterest;
      const fullLimitInterest = ((limit * (rate / 100)) / 365) * days;
      const interestSaved = Math.max(0, fullLimitInterest - totalOdInterest);
      const utilPct = Math.min(100, (used / limit) * 100);

      const metrics = [
        { label: 'OD Interest Payable', value: FC.fmtMoney(totalOdInterest), highlight: true },
        { label: 'Total Repayable (Prin + Int)', value: FC.fmtMoney(totalRepayable) },
        { label: 'Daily Interest Cost', value: FC.fmtMoney(dailyInterest) },
        { label: 'Limit Utilization', value: `${utilPct.toFixed(1)}%` },
        { label: 'Saved vs Full Limit', value: FC.fmtMoney(interestSaved) }
      ];

      const scheduleRows = [
        { label: '7 Days', days: 7, int: dailyInterest * 7, tot: used + dailyInterest * 7 },
        { label: '15 Days', days: 15, int: dailyInterest * 15, tot: used + dailyInterest * 15 },
        { label: '30 Days', days: 30, int: dailyInterest * 30, tot: used + dailyInterest * 30 },
        { label: `${days} Days (Selected)`, days, int: totalOdInterest, tot: totalRepayable },
        { label: '90 Days', days: 90, int: dailyInterest * 90, tot: used + dailyInterest * 90 },
        { label: '180 Days', days: 180, int: dailyInterest * 180, tot: used + dailyInterest * 180 },
        { label: '365 Days', days: 365, int: dailyInterest * 365, tot: used + dailyInterest * 365 }
      ];

      const extraHtml = `
        <div class="mt-2">${FC.renderDonutSvg({ labelA: 'Utilized Principal', valA: used, colorA: '#4f46e5', labelB: 'OD Interest', valB: totalOdInterest, colorB: '#ef4444' })}</div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">Duration Cost Comparison</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light"><tr><th>Duration</th><th>Days</th><th>OD Interest</th><th>Total Payback</th></tr></thead>
            <tbody>${scheduleRows.map((r) => `<tr><td>${r.label}</td><td>${r.days}</td><td>${FC.fmtMoney(r.int)}</td><td>${FC.fmtMoney(r.tot)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `OD(Used=${used}, Rate=${rate}%, Days=${days})`, {
        metrics,
        formula: `OD Interest = (${used} × ${rate}% ÷ 365) × ${days} days = ${totalOdInterest.toFixed(2)}`,
        extraHtml
      }, `OD Int: ${totalOdInterest.toFixed(2)}`, 'Overdraft Calculator');

      bindReportButtons(ws, {
        filename: 'overdraft_interest_report.csv',
        title: 'Overdraft (OD) Interest Report',
        metrics,
        headers: ['Duration', 'Days', 'OD Interest', 'Total Payback'],
        rows: scheduleRows.map((r) => [r.label, r.days, r.int.toFixed(2), r.tot.toFixed(2)])
      });
    });
  }

  function renderFdTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-safe2 me-2 text-primary"></i>FD (Fixed Deposit) Calculator</h5>
      <p class="small text-muted mb-3">Compute Fixed Deposit maturity value, interest earned, effective yield, and year-by-year growth.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Deposit Amount</label><input type="number" step="any" class="form-control" id="fdP" value="100000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Interest Rate (% p.a.)</label><input type="number" step="any" class="form-control" id="fdR" value="7.2"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Tenure (Years)</label><input type="number" step="any" class="form-control" id="fdT" value="5"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Compounding</label>
          <select class="form-select" id="fdN"><option value="4" selected>Quarterly</option><option value="12">Monthly</option><option value="2">Half-Yearly</option><option value="1">Yearly</option></select>
        </div>
      </div>
      <button class="btn btn-primary mt-3" id="fdCalcBtn">Calculate FD</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#fdCalcBtn').addEventListener('click', () => {
      const p = parseFloat(ws.querySelector('#fdP').value);
      const rPct = parseFloat(ws.querySelector('#fdR').value);
      const t = parseFloat(ws.querySelector('#fdT').value);
      const n = parseInt(ws.querySelector('#fdN').value, 10);
      if ([p, rPct, t].some(Number.isNaN) || p <= 0 || t <= 0 || rPct < 0) return Utils.showToast('Enter valid FD details', 'error');
      const r = rPct / 100;
      const maturity = p * Math.pow(1 + r / n, n * t);
      const interest = maturity - p;
      const totalYears = Math.max(1, Math.ceil(t));
      const yearRows = [];
      for (let y = 1; y <= totalYears; y++) {
        const curT = Math.min(y, t);
        const val = p * Math.pow(1 + r / n, n * curT);
        yearRows.push({ year: y, dep: p, int: val - p, total: val });
      }
      const metrics = [
        { label: 'Maturity Value', value: FC.fmtMoney(maturity), highlight: true },
        { label: 'Invested Amount', value: FC.fmtMoney(p) },
        { label: 'Total Interest Earned', value: FC.fmtMoney(interest) },
        { label: 'Absolute Return', value: `${((interest / p) * 100).toFixed(2)}%` }
      ];
      const extraHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Invested Amount', valA: p, colorA: '#4f46e5', labelB: 'Est. Returns', valB: interest, colorB: '#10b981' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'dep', bKey: 'int', aLabel: 'Principal', bLabel: 'Interest', colorA: '#4f46e5', colorB: '#10b981' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">Year-by-Year FD Growth</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Year</th><th>Principal</th><th>Cumulative Interest</th><th>Maturity Balance</th></tr></thead>
            <tbody>${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.dep)}</td><td>${FC.fmtMoney(y.int)}</td><td>${FC.fmtMoney(y.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;
      showToolResult(ws, `FD(${p}, ${rPct}%, ${t}y)`, {
        metrics,
        formula: `A = ${p} × (1 + ${r.toFixed(4)}/${n})^(${n}×${t}) = ${maturity.toFixed(2)}`,
        extraHtml
      }, `Maturity: ${maturity.toFixed(2)}`, 'FD Calculator');

      bindReportButtons(ws, {
        filename: 'fd_maturity_report.csv',
        title: 'Fixed Deposit (FD) Report',
        metrics,
        headers: ['Year', 'Principal', 'Cumulative Interest', 'Maturity Balance'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.dep.toFixed(2), y.int.toFixed(2), y.total.toFixed(2)])
      });
    });
  }

  function renderRdTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-calendar2-plus me-2 text-primary"></i>RD (Recurring Deposit) Calculator</h5>
      <p class="small text-muted mb-3">Calculates monthly Recurring Deposit maturity with standard quarterly compounding.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Monthly Deposit</label><input type="number" step="any" class="form-control" id="rdP" value="5000"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Interest Rate (% p.a.)</label><input type="number" step="any" class="form-control" id="rdR" value="6.8"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Tenure (Years)</label><input type="number" step="1" class="form-control" id="rdY" value="5"></div>
      </div>
      <button class="btn btn-primary mt-3" id="rdCalcBtn">Calculate RD</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#rdCalcBtn').addEventListener('click', () => {
      const mAmt = parseFloat(ws.querySelector('#rdP').value);
      const rPct = parseFloat(ws.querySelector('#rdR').value);
      const years = parseInt(ws.querySelector('#rdY').value, 10);
      if ([mAmt, rPct, years].some(Number.isNaN) || mAmt <= 0 || years <= 0 || rPct < 0) return Utils.showToast('Enter valid RD details', 'error');

      const r = rPct / 100;
      const months = years * 12;
      const calcAtMonth = (totalM) => {
        let sum = 0;
        for (let k = 0; k < totalM; k++) {
          const remYears = (totalM - k) / 12;
          sum += mAmt * Math.pow(1 + r / 4, 4 * remYears);
        }
        return sum;
      };

      const yearRows = [];
      for (let y = 1; y <= years; y++) {
        const dep = mAmt * y * 12;
        const val = calcAtMonth(y * 12);
        yearRows.push({ year: y, dep, int: val - dep, total: val });
      }
      const totalInv = mAmt * months;
      const maturity = yearRows[yearRows.length - 1].total;
      const interest = maturity - totalInv;

      const metrics = [
        { label: 'Maturity Value', value: FC.fmtMoney(maturity), highlight: true },
        { label: 'Total Deposited', value: FC.fmtMoney(totalInv) },
        { label: 'Total Interest', value: FC.fmtMoney(interest) },
        { label: 'Tenure', value: `${months} Months (${years} Yrs)` }
      ];
      const extraHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Total Deposited', valA: totalInv, colorA: '#4f46e5', labelB: 'Est. Returns', valB: interest, colorB: '#10b981' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'dep', bKey: 'int', aLabel: 'Deposited', bLabel: 'Interest', colorA: '#4f46e5', colorB: '#10b981' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">Year-by-Year RD Schedule</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Year</th><th>Total Deposited</th><th>Interest Earned</th><th>Total Value</th></tr></thead>
            <tbody>${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.dep)}</td><td>${FC.fmtMoney(y.int)}</td><td>${FC.fmtMoney(y.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `RD(${mAmt}/mo, ${rPct}%, ${years}y)`, {
        metrics,
        formula: `Quarterly compounded RD across ${months} monthly installments of ${mAmt} at ${rPct}% p.a.`,
        extraHtml
      }, `Maturity: ${maturity.toFixed(2)}`, 'RD Calculator');

      bindReportButtons(ws, {
        filename: 'rd_maturity_report.csv',
        title: 'Recurring Deposit (RD) Report',
        metrics,
        headers: ['Year', 'Total Deposited', 'Interest Earned', 'Total Value'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.dep.toFixed(2), y.int.toFixed(2), y.total.toFixed(2)])
      });
    });
  }

  function renderMutualFundTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-graph-up me-2 text-primary"></i>Mutual Fund (SIP &amp; Lumpsum) Calculator</h5>
      <p class="small text-muted mb-3">Groww-style wealth projection for Monthly SIP or One-Time Lumpsum investments.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Investment Type</label>
          <select class="form-select" id="mfMode"><option value="sip" selected>Monthly SIP</option><option value="lumpsum">Lumpsum</option></select>
        </div>
        <div class="col-md-3"><label class="form-label small fw-semibold" id="mfAmtLbl">Monthly Investment</label><input type="number" step="any" class="form-control" id="mfAmt" value="10000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Expected Return (% p.a.)</label><input type="number" step="any" class="form-control" id="mfRate" value="12"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Time Period (Years)</label><input type="number" step="1" class="form-control" id="mfYears" value="10"></div>
      </div>
      <button class="btn btn-primary mt-3" id="mfCalcBtn">Calculate Wealth</button>
      <div id="toolResultBox" class="d-none"></div>
    `;

    const modeSel = ws.querySelector('#mfMode');
    const amtLbl = ws.querySelector('#mfAmtLbl');
    modeSel.addEventListener('change', () => {
      amtLbl.textContent = modeSel.value === 'sip' ? 'Monthly Investment' : 'Lumpsum Investment';
      ws.querySelector('#mfAmt').value = modeSel.value === 'sip' ? '10000' : '100000';
    });

    ws.querySelector('#mfCalcBtn').addEventListener('click', () => {
      const mode = modeSel.value;
      const amt = parseFloat(ws.querySelector('#mfAmt').value);
      const rPct = parseFloat(ws.querySelector('#mfRate').value);
      const years = parseInt(ws.querySelector('#mfYears').value, 10);
      if ([amt, rPct, years].some(Number.isNaN) || amt <= 0 || years <= 0 || rPct < 0) return Utils.showToast('Enter valid investment details', 'error');

      const yearRows = [];
      const monthlyRate = rPct / 12 / 100;
      for (let y = 1; y <= years; y++) {
        let inv, val;
        if (mode === 'sip') {
          const m = y * 12;
          inv = amt * m;
          val = monthlyRate === 0 ? inv : amt * ((Math.pow(1 + monthlyRate, m) - 1) / monthlyRate) * (1 + monthlyRate);
        } else {
          inv = amt;
          val = amt * Math.pow(1 + rPct / 100, y);
        }
        yearRows.push({ year: y, inv, ret: val - inv, total: val });
      }
      const last = yearRows[yearRows.length - 1];
      const metrics = [
        { label: 'Total Wealth', value: FC.fmtMoney(last.total), highlight: true },
        { label: 'Invested Amount', value: FC.fmtMoney(last.inv) },
        { label: 'Est. Returns', value: FC.fmtMoney(last.ret) },
        { label: 'Wealth Gain', value: `${((last.ret / last.inv) * 100).toFixed(1)}%` }
      ];
      const extraHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Invested Amount', valA: last.inv, colorA: '#4f46e5', labelB: 'Est. Returns', valB: last.ret, colorB: '#10b981' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'inv', bKey: 'ret', aLabel: 'Invested', bLabel: 'Returns', colorA: '#4f46e5', colorB: '#10b981' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">Year-by-Year Wealth Projection (${years} Years)</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Year</th><th>Invested</th><th>Est. Returns</th><th>Total Value</th></tr></thead>
            <tbody>${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.inv)}</td><td>${FC.fmtMoney(y.ret)}</td><td>${FC.fmtMoney(y.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `MF(${mode.toUpperCase()}, ${amt}, ${rPct}%, ${years}y)`, {
        metrics,
        formula: mode === 'sip'
          ? `FV = P × [((1+i)^n − 1) / i] × (1+i), i = ${rPct}%/12`
          : `FV = ${amt} × (1 + ${rPct}%)^${years}`,
        extraHtml
      }, `Total: ${last.total.toFixed(2)}`, `Mutual Fund (${mode.toUpperCase()})`);

      bindReportButtons(ws, {
        filename: `mutual_fund_${mode}_report.csv`,
        title: `Mutual Fund (${mode.toUpperCase()}) Report`,
        metrics,
        headers: ['Year', 'Invested Amount', 'Estimated Returns', 'Total Value'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.inv.toFixed(2), y.ret.toFixed(2), y.total.toFixed(2)])
      });
    });
  }

  function renderSimpleInterestTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-cash-coin me-2 text-primary"></i>Simple Interest Calculator</h5>
      <p class="small text-muted mb-3">Calculate total simple interest, monthly interest, and final maturity amount.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Principal (P)</label><input type="number" step="any" class="form-control" id="siP" value="10000"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Annual Rate (R%)</label><input type="number" step="any" class="form-control" id="siR" value="6"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Time (Years)</label><input type="number" step="any" class="form-control" id="siT" value="3"></div>
      </div>
      <button class="btn btn-primary mt-3" id="siCalcBtn">Calculate</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#siCalcBtn').addEventListener('click', () => {
      const p = parseFloat(ws.querySelector('#siP').value);
      const r = parseFloat(ws.querySelector('#siR').value);
      const t = parseFloat(ws.querySelector('#siT').value);
      if ([p, r, t].some(Number.isNaN) || p < 0 || r < 0 || t < 0) return Utils.showToast('Enter valid numbers', 'error');
      const si = (p * r * t) / 100;
      const total = p + si;
      const yearlyInt = t > 0 ? si / t : 0;
      const monthlyInt = yearlyInt / 12;
      showToolResult(ws, `SI(${p}, ${r}%, ${t}y)`, {
        metrics: [
          { label: 'Total Interest', value: si.toFixed(2) },
          { label: 'Maturity Amount', value: total.toFixed(2), highlight: true },
          { label: 'Yearly Interest', value: yearlyInt.toFixed(2) },
          { label: 'Monthly Interest', value: monthlyInt.toFixed(2) }
        ],
        formula: `SI = (${p} × ${r} × ${t}) ÷ 100 = ${si.toFixed(2)}; Total = ${p} + ${si.toFixed(2)} = ${total.toFixed(2)}`
      }, `Total: ${total.toFixed(2)} (Interest: ${si.toFixed(2)})`, 'Simple Interest');
    });
  }

  function renderCompoundInterestTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-piggy-bank me-2 text-primary"></i>Compound Interest Calculator</h5>
      <p class="small text-muted mb-3">Includes effective annual yield (APY) and year-by-year compounding growth.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Principal</label><input type="number" step="any" class="form-control" id="ciP" value="10000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Annual Rate (%)</label><input type="number" step="any" class="form-control" id="ciR" value="8"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Time (Years)</label><input type="number" step="any" class="form-control" id="ciT" value="5"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Compounding</label>
          <select class="form-select" id="ciN"><option value="1">Yearly</option><option value="2">Half-Yearly</option><option value="4" selected>Quarterly</option><option value="12">Monthly</option></select>
        </div>
      </div>
      <button class="btn btn-primary mt-3" id="ciCalcBtn">Calculate</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#ciCalcBtn').addEventListener('click', () => {
      const p = parseFloat(ws.querySelector('#ciP').value);
      const r = parseFloat(ws.querySelector('#ciR').value) / 100;
      const t = parseFloat(ws.querySelector('#ciT').value);
      const n = parseInt(ws.querySelector('#ciN').value, 10);
      if ([p, r, t].some(Number.isNaN) || p < 0 || r < 0 || t < 0) return Utils.showToast('Enter valid numbers', 'error');
      const total = p * Math.pow(1 + r / n, n * t);
      const ci = total - p;
      const eay = (Math.pow(1 + r / n, n) - 1) * 100;
      const siCompare = p * r * t;
      const yearsInt = Math.min(10, Math.floor(t));
      let yrHtml = '';
      if (yearsInt >= 1) {
        const rows = [];
        for (let y = 1; y <= yearsInt; y++) {
          const amtY = p * Math.pow(1 + r / n, n * y);
          rows.push(`<tr><td>Year ${y}</td><td>${(amtY - p).toFixed(2)}</td><td>${amtY.toFixed(2)}</td></tr>`);
        }
        yrHtml = `<div class="table-responsive mt-2"><table class="table table-sm table-bordered mb-0 small"><thead><tr><th>Year</th><th>Cumulative Interest</th><th>Balance</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
      }
      showToolResult(ws, `CI(${p}, ${(r * 100).toFixed(1)}%, ${t}y, n=${n})`, {
        metrics: [
          { label: 'Maturity Amount', value: total.toFixed(2), highlight: true },
          { label: 'Compound Interest', value: ci.toFixed(2) },
          { label: 'Effective Annual Yield', value: `${eay.toFixed(2)}%` },
          { label: 'Extra vs Simple Int.', value: `+${(ci - siCompare).toFixed(2)}` }
        ],
        formula: `A = ${p} × (1 + ${r.toFixed(4)}/${n})^(${n}×${t}) = ${total.toFixed(2)}`,
        extraHtml: yrHtml
      }, `Total: ${total.toFixed(2)} (CI: ${ci.toFixed(2)})`, 'Compound Interest');
    });
  }

  function renderAgeTool(ws) {
    const todayStr = new Date().toISOString().slice(0, 10);
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-cake2 me-2 text-primary"></i>Age Calculator</h5>
      <p class="small text-muted mb-3">Exact age breakdown in years, months, days, total weeks, hours, and next birthday countdown.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Date of Birth</label><input type="date" class="form-control" id="ageDob" value="1995-05-15"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">As of Date</label><input type="date" class="form-control" id="ageRef" value="${todayStr}"></div>
      </div>
      <button class="btn btn-primary mt-3" id="ageCalcBtn">Calculate Age</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#ageCalcBtn').addEventListener('click', () => {
      const dobVal = ws.querySelector('#ageDob').value;
      const refVal = ws.querySelector('#ageRef').value;
      if (!dobVal || !refVal) return Utils.showToast('Select both dates', 'error');
      const [dy, dm, dd] = dobVal.split('-').map(Number);
      const [ry, rm, rd] = refVal.split('-').map(Number);
      const dob = new Date(dy, dm - 1, dd);
      const ref = new Date(ry, rm - 1, rd);
      if (Number.isNaN(dob.getTime()) || Number.isNaN(ref.getTime()) || dob > ref) {
        return Utils.showToast('Please select a valid Date of Birth before reference date', 'error');
      }
      let years = ref.getFullYear() - dob.getFullYear();
      let months = ref.getMonth() - dob.getMonth();
      let days = ref.getDate() - dob.getDate();
      if (days < 0) {
        months--;
        days += new Date(ref.getFullYear(), ref.getMonth(), 0).getDate();
      }
      if (months < 0) {
        years--;
        months += 12;
      }
      const totalDays = Math.floor((ref - dob) / 86400000);
      const nextBday = new Date(ref.getFullYear(), dob.getMonth(), dob.getDate());
      if (nextBday < ref) nextBday.setFullYear(ref.getFullYear() + 1);
      const daysToNext = Math.ceil((nextBday - ref) / 86400000);
      const weekday = dob.toLocaleDateString('en-US', { weekday: 'long' });

      showToolResult(ws, `Age(${ws.querySelector('#ageDob').value})`, {
        metrics: [
          { label: 'Exact Age', value: `${years}y ${months}m ${days}d`, highlight: true },
          { label: 'Total Months', value: String(years * 12 + months) },
          { label: 'Total Weeks', value: Math.floor(totalDays / 7).toLocaleString() },
          { label: 'Total Days', value: totalDays.toLocaleString() },
          { label: 'Total Hours', value: (totalDays * 24).toLocaleString() },
          { label: 'Next Birthday', value: daysToNext === 0 ? 'Today!' : `In ${daysToNext} days` }
        ],
        formula: `Born on a ${weekday}. Calculated from ${ws.querySelector('#ageDob').value} to ${ws.querySelector('#ageRef').value}.`
      }, `${years}y ${months}m ${days}d`, 'Age Calculator');
    });
  }

  function renderDateDiffTool(ws) {
    const todayStr = new Date().toISOString().slice(0, 10);
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-calendar-range me-2 text-primary"></i>Date Difference Calculator</h5>
      <p class="small text-muted mb-3">Total calendar days, business weekdays, weekend days, weeks, and hours between two dates.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Start Date</label><input type="date" class="form-control" id="ddStart" value="${todayStr}"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">End Date</label><input type="date" class="form-control" id="ddEnd" value="${todayStr}"></div>
      </div>
      <button class="btn btn-primary mt-3" id="ddCalcBtn">Calculate Difference</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#ddCalcBtn').addEventListener('click', () => {
      const sVal = ws.querySelector('#ddStart').value;
      const eVal = ws.querySelector('#ddEnd').value;
      if (!sVal || !eVal) return Utils.showToast('Select both dates', 'error');
      const [sy, sm, sd] = sVal.split('-').map(Number);
      const [ey, em, ed] = eVal.split('-').map(Number);
      const d1 = new Date(sy, sm - 1, sd);
      const d2 = new Date(ey, em - 1, ed);
      if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return Utils.showToast('Select both dates', 'error');
      const start = d1 <= d2 ? d1 : d2;
      const end = d1 <= d2 ? d2 : d1;
      const days = Math.round((end - start) / 86400000);
      let weekdays = 0, weekends = 0;
      const cur = new Date(start);
      for (let i = 0; i < days && i < 40000; i++) {
        const day = cur.getDay();
        if (day === 0 || day === 6) weekends++;
        else weekdays++;
        cur.setDate(cur.getDate() + 1);
      }
      showToolResult(ws, `DateDiff(${ws.querySelector('#ddStart').value} to ${ws.querySelector('#ddEnd').value})`, {
        metrics: [
          { label: 'Total Days', value: String(days), highlight: true },
          { label: 'Weeks', value: (days / 7).toFixed(2) },
          { label: 'Weekdays (Mon–Fri)', value: String(weekdays) },
          { label: 'Weekend Days', value: String(weekends) },
          { label: 'Total Hours', value: (days * 24).toLocaleString() }
        ],
        formula: `|${ws.querySelector('#ddEnd').value} − ${ws.querySelector('#ddStart').value}| = ${days} calendar days`
      }, `${days} days`, 'Date Difference');
    });
  }

  function renderUnitTool(ws) {
    const categories = {
      Length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 },
      Weight: { kg: 1, g: 0.001, mg: 0.000001, lb: 0.45359237, oz: 0.0283495, ton: 1000 },
      Temperature: { C: 'C', F: 'F', K: 'K' },
      Area: { sqm: 1, sqkm: 1e6, sqft: 0.092903, acre: 4046.856, hectare: 10000 },
      Volume: { L: 1, mL: 0.001, gal: 3.78541, m3: 1000 },
      Speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knot: 0.514444 },
      Data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776 },
      Time: { sec: 1, min: 60, hr: 3600, day: 86400, week: 604800 }
    };
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-rulers me-2 text-primary"></i>Unit Converter</h5>
      <p class="small text-muted mb-3">Convert across 8 physical categories with a full multi-unit comparison table.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Category</label>
          <select class="form-select" id="unitCat">${Object.keys(categories).map((c) => `<option>${c}</option>`).join('')}</select>
        </div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Value</label><input type="number" step="any" class="form-control" id="unitVal" value="1"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">From</label><select class="form-select" id="unitFrom"></select></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">To</label><select class="form-select" id="unitTo"></select></div>
      </div>
      <button class="btn btn-primary mt-3" id="unitCalcBtn">Convert</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const catSel = ws.querySelector('#unitCat');
    const fromSel = ws.querySelector('#unitFrom');
    const toSel = ws.querySelector('#unitTo');
    const populateUnits = () => {
      const units = Object.keys(categories[catSel.value]);
      fromSel.innerHTML = units.map((u) => `<option>${u}</option>`).join('');
      toSel.innerHTML = units.map((u, idx) => `<option ${idx === 1 ? 'selected' : ''}>${u}</option>`).join('');
    };
    catSel.addEventListener('change', populateUnits);
    populateUnits();

    ws.querySelector('#unitCalcBtn').addEventListener('click', () => {
      const cat = catSel.value;
      const val = parseFloat(ws.querySelector('#unitVal').value);
      const from = fromSel.value;
      const to = toSel.value;
      if (Number.isNaN(val)) return Utils.showToast('Enter a valid number', 'error');
      let out, formula;
      const allEquiv = [];
      if (cat === 'Temperature') {
        let c = val;
        if (from === 'F') c = (val - 32) * 5 / 9;
        else if (from === 'K') c = val - 273.15;
        const f = (c * 9 / 5) + 32;
        const k = c + 273.15;
        out = to === 'C' ? c : (to === 'F' ? f : k);
        formula = `Celsius = ${c.toFixed(2)}°C | Fahrenheit = ${f.toFixed(2)}°F | Kelvin = ${k.toFixed(2)}K`;
        allEquiv.push({ unit: '°C', val: c.toFixed(4) }, { unit: '°F', val: f.toFixed(4) }, { unit: 'K', val: k.toFixed(4) });
      } else {
        const base = val * categories[cat][from];
        out = base / categories[cat][to];
        const factor = categories[cat][from] / categories[cat][to];
        formula = `1 ${from} = ${Number(factor.toPrecision(6))} ${to}; ${val} × ${Number(factor.toPrecision(6))} = ${Number(out.toPrecision(8))}`;
        for (const [u, mult] of Object.entries(categories[cat])) {
          allEquiv.push({ unit: u, val: Number((base / mult).toPrecision(7)).toString() });
        }
      }
      const formatted = Number(out.toPrecision(8)).toString();
      const extraHtml = `<div class="d-flex flex-wrap gap-2 mt-2">${allEquiv.map((e) => `<span class="badge bg-secondary-subtle text-secondary p-2">${Utils.escapeHtml(e.val)} ${Utils.escapeHtml(e.unit)}</span>`).join('')}</div>`;
      showToolResult(ws, `${val} ${from} to ${to}`, {
        metrics: [
          { label: `Input (${from})`, value: String(val) },
          { label: `Converted (${to})`, value: `${formatted} ${to}`, highlight: true }
        ],
        formula,
        extraHtml
      }, `${formatted} ${to}`, 'Unit Converter');
    });
  }

  function renderCurrencyTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-2"><i class="bi bi-currency-exchange me-2 text-primary"></i>Currency Converter (Manual Exchange Rate)</h5>
      <div class="alert alert-warning py-2 small mb-3">
        <i class="bi bi-info-circle me-1"></i> <strong>Offline Manual Mode:</strong> Enter your own exchange rate below. This tool does not fetch live market exchange rates.
      </div>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Amount</label><input type="number" step="any" class="form-control" id="curAmt" value="100"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">From Currency</label><input type="text" class="form-control" id="curFrom" value="USD" maxlength="6"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">To Currency</label><input type="text" class="form-control" id="curTo" value="INR" maxlength="6"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Manual Rate (1 From = ? To)</label><input type="number" step="any" class="form-control" id="curRate" value="84.50"></div>
      </div>
      <button class="btn btn-primary mt-3" id="curCalcBtn">Convert Currency</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#curCalcBtn').addEventListener('click', () => {
      const amt = parseFloat(ws.querySelector('#curAmt').value);
      const rate = parseFloat(ws.querySelector('#curRate').value);
      const from = (ws.querySelector('#curFrom').value.trim().toUpperCase() || 'FROM');
      const to = (ws.querySelector('#curTo').value.trim().toUpperCase() || 'TO');
      if (Number.isNaN(amt) || Number.isNaN(rate) || rate <= 0) return Utils.showToast('Enter valid amount and positive manual rate', 'error');
      const res = amt * rate;
      const inverseRate = 1 / rate;
      const presets = [1, 10, 50, 100, 500, 1000];
      const tableHtml = `
        <div class="table-responsive mt-2">
          <table class="table table-sm table-bordered mb-0 small">
            <thead><tr><th>${Utils.escapeHtml(from)}</th><th>${Utils.escapeHtml(to)} (at manual rate)</th></tr></thead>
            <tbody>${presets.map((p) => `<tr><td>${p} ${Utils.escapeHtml(from)}</td><td>${(p * rate).toFixed(2)} ${Utils.escapeHtml(to)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;
      showToolResult(ws, `${amt} ${from} @ ${rate} ${to}`, {
        metrics: [
          { label: `Converted (${to})`, value: `${res.toFixed(2)} ${to}`, highlight: true },
          { label: 'Manual Rate', value: `1 ${from} = ${rate} ${to}` },
          { label: 'Inverse Rate', value: `1 ${to} = ${inverseRate.toFixed(6)} ${from}` }
        ],
        formula: `${amt} ${from} × ${rate} (user-entered manual rate) = ${res.toFixed(2)} ${to}`,
        extraHtml: tableHtml
      }, `${res.toFixed(2)} ${to}`, 'Currency Converter (Manual)');
    });
  }

  function renderTipTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-cup-hot me-2 text-primary"></i>Tip Calculator</h5>
      <p class="small text-muted mb-3">Calculate tip, grand total, and quick comparison across 10%, 15%, 18%, and 20%.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Bill Amount</label><input type="number" step="any" class="form-control" id="tipBill" value="85"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">Tip (%)</label><input type="number" step="any" class="form-control" id="tipPct" value="15"></div>
      </div>
      <button class="btn btn-primary mt-3" id="tipCalcBtn">Calculate Tip</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#tipCalcBtn').addEventListener('click', () => {
      const bill = parseFloat(ws.querySelector('#tipBill').value);
      const pct = parseFloat(ws.querySelector('#tipPct').value);
      if (Number.isNaN(bill) || Number.isNaN(pct) || bill < 0 || pct < 0) return Utils.showToast('Enter valid numbers', 'error');
      const tip = (bill * pct) / 100;
      const total = bill + tip;
      const presets = [10, 15, 18, 20].map((r) => `<span class="badge bg-secondary-subtle text-secondary p-2">${r}%: Tip ${(bill * r / 100).toFixed(2)} / Total ${(bill * (1 + r / 100)).toFixed(2)}</span>`).join('');
      showToolResult(ws, `Tip(${bill}, ${pct}%)`, {
        metrics: [
          { label: 'Base Bill', value: bill.toFixed(2) },
          { label: `Tip (${pct}%)`, value: tip.toFixed(2) },
          { label: 'Total Bill', value: total.toFixed(2), highlight: true }
        ],
        formula: `Tip = ${bill} × ${pct}% = ${tip.toFixed(2)}; Total = ${bill} + ${tip.toFixed(2)} = ${total.toFixed(2)}`,
        extraHtml: `<div class="d-flex flex-wrap gap-2 mt-2">${presets}</div>`
      }, `Total: ${total.toFixed(2)} (Tip: ${tip.toFixed(2)})`, 'Tip Calculator');
    });
  }

  function renderSplitBillTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-people me-2 text-primary"></i>Split Bill Calculator</h5>
      <p class="small text-muted mb-3">Itemized split showing per-person base bill, per-person tip, and per-person total.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Total Bill</label><input type="number" step="any" class="form-control" id="sbTotal" value="240"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Tip (%)</label><input type="number" step="any" class="form-control" id="sbTip" value="10"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">People</label><input type="number" step="1" class="form-control" id="sbPeople" value="4"></div>
      </div>
      <button class="btn btn-primary mt-3" id="sbCalcBtn">Split Bill</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#sbCalcBtn').addEventListener('click', () => {
      const bill = parseFloat(ws.querySelector('#sbTotal').value);
      const tip = parseFloat(ws.querySelector('#sbTip').value) || 0;
      const ppl = parseInt(ws.querySelector('#sbPeople').value, 10);
      if (Number.isNaN(bill) || Number.isNaN(ppl) || bill < 0 || ppl < 1) return Utils.showToast('Enter valid bill and at least 1 person', 'error');
      const tipAmt = (bill * tip) / 100;
      const grand = bill + tipAmt;
      const perPerson = grand / ppl;
      showToolResult(ws, `SplitBill(${bill} + ${tip}% / ${ppl})`, {
        metrics: [
          { label: 'Per Person Total', value: perPerson.toFixed(2), highlight: true },
          { label: 'Per Person Base', value: (bill / ppl).toFixed(2) },
          { label: 'Per Person Tip', value: (tipAmt / ppl).toFixed(2) },
          { label: 'Grand Total', value: grand.toFixed(2) }
        ],
        formula: `Grand Total = ${bill} + ${tipAmt.toFixed(2)} = ${grand.toFixed(2)}; Divided by ${ppl} = ${perPerson.toFixed(2)} each`
      }, `${perPerson.toFixed(2)} / person`, 'Split Bill');
    });
  }

  function renderBmiTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-heart-pulse me-2 text-primary"></i>BMI Calculator</h5>
      <p class="small text-muted mb-3">Body Mass Index, WHO classification, and healthy target weight range for your height.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Weight (kg)</label><input type="number" step="any" class="form-control" id="bmiW" value="70"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">Height (cm)</label><input type="number" step="any" class="form-control" id="bmiH" value="175"></div>
      </div>
      <button class="btn btn-primary mt-3" id="bmiCalcBtn">Calculate BMI</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#bmiCalcBtn').addEventListener('click', () => {
      const w = parseFloat(ws.querySelector('#bmiW').value);
      const hCm = parseFloat(ws.querySelector('#bmiH').value);
      if (Number.isNaN(w) || Number.isNaN(hCm) || w <= 0 || hCm <= 0) return Utils.showToast('Enter positive weight and height', 'error');
      const hM = hCm / 100;
      const bmi = w / (hM * hM);
      let cat = 'Normal weight';
      if (bmi < 18.5) cat = 'Underweight';
      else if (bmi >= 25 && bmi < 30) cat = 'Overweight';
      else if (bmi >= 30) cat = 'Obese';
      const minHealthy = 18.5 * hM * hM;
      const maxHealthy = 24.9 * hM * hM;
      showToolResult(ws, `BMI(${w}kg, ${hCm}cm)`, {
        metrics: [
          { label: 'BMI Score', value: bmi.toFixed(1), highlight: true },
          { label: 'WHO Category', value: cat },
          { label: 'Healthy Weight Range', value: `${minHealthy.toFixed(1)} – ${maxHealthy.toFixed(1)} kg` }
        ],
        formula: `BMI = ${w} ÷ (${hM.toFixed(2)})² = ${bmi.toFixed(2)} kg/m²`
      }, `${bmi.toFixed(1)} (${cat})`, 'BMI Calculator');
    });
  }

  function renderTimeDurationTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-stopwatch me-2 text-primary"></i>Time Duration Calculator</h5>
      <p class="small text-muted mb-3">Calculates hours &amp; minutes, decimal hours (for timesheets), total minutes, and total seconds.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Start Time</label><input type="time" class="form-control" id="tdStart" value="09:30"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">End Time</label><input type="time" class="form-control" id="tdEnd" value="17:45"></div>
      </div>
      <button class="btn btn-primary mt-3" id="tdCalcBtn">Calculate Duration</button>
      <div id="toolResultBox" class="d-none"></div>
    `;
    ws.querySelector('#tdCalcBtn').addEventListener('click', () => {
      const s = ws.querySelector('#tdStart').value;
      const e = ws.querySelector('#tdEnd').value;
      if (!s || !e) return Utils.showToast('Select both start and end times', 'error');
      const [sh, sm] = s.split(':').map(Number);
      const [eh, em] = e.split(':').map(Number);
      let diffMin = (eh * 60 + em) - (sh * 60 + sm);
      const crossedMidnight = diffMin < 0;
      if (crossedMidnight) diffMin += 1440;
      const hrs = Math.floor(diffMin / 60);
      const mins = diffMin % 60;
      const decHours = (diffMin / 60).toFixed(2);
      showToolResult(ws, `Duration(${s} - ${e})`, {
        metrics: [
          { label: 'Duration', value: `${hrs}h ${mins}m`, highlight: true },
          { label: 'Decimal Hours', value: `${decHours} hrs` },
          { label: 'Total Minutes', value: String(diffMin) },
          { label: 'Total Seconds', value: (diffMin * 60).toLocaleString() }
        ],
        formula: `From ${s} to ${e}${crossedMidnight ? ' (next day)' : ''} = ${diffMin} minutes (${decHours} hours)`
      }, `${hrs}h ${mins}m`, 'Time Duration');
    });
  }

  // ==================== CALCULATION HISTORY VIEW ====================
  function renderHistoryView() {
    const container = document.getElementById('view-calc-history');
    if (!container) return;

    const types = Array.from(new Set(historyCache.map((h) => h.type))).sort();

    container.innerHTML = `
      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold mb-1">Search History</label>
            <input type="search" class="form-control" id="histSearchInput" placeholder="Search expression or result...">
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-semibold mb-1">Type</label>
            <select class="form-select" id="histTypeFilter">
              <option value="">All Types</option>
              ${types.map((t) => `<option value="${Utils.escapeHtml(t)}">${Utils.escapeHtml(t)}</option>`).join('')}
            </select>
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-semibold mb-1">Date</label>
            <input type="date" class="form-control" id="histDateFilter">
          </div>
          <div class="col-12 col-md-2 d-flex gap-2">
            <button type="button" class="btn btn-outline-danger w-100" id="histClearAllBtn"><i class="bi bi-trash me-1"></i>Clear All</button>
          </div>
        </div>
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3 pt-2 border-top">
          <div class="small text-muted" id="histCountLabel">${historyCache.length} calculations</div>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-danger d-none" id="histDeleteSelBtn">Delete Selected</button>
          </div>
        </div>
      </div>

      <div id="histListContainer"></div>
    `;

    const applyFilter = () => {
      const q = (container.querySelector('#histSearchInput')?.value || '').toLowerCase().trim();
      const typeF = container.querySelector('#histTypeFilter')?.value || '';
      const dateF = container.querySelector('#histDateFilter')?.value || '';

      const filtered = historyCache.filter((item) => {
        if (typeF && item.type !== typeF) return false;
        if (dateF) {
          const itemDate = new Date(item.createdAt).toISOString().slice(0, 10);
          if (itemDate !== dateF) return false;
        }
        if (q) {
          const hay = `${item.expression} ${item.result} ${item.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const countLbl = container.querySelector('#histCountLabel');
      if (countLbl) countLbl.textContent = `${filtered.length} of ${historyCache.length} calculations`;

      const listEl = container.querySelector('#histListContainer');
      if (!listEl) return;

      if (filtered.length === 0) {
        listEl.innerHTML = `
          <div class="spt-empty-state">
            <i class="bi bi-clock-history"></i>
            <h6 class="fw-bold">No Calculation History Found</h6>
            <p class="text-muted small mb-3">Completed calculations from the Smart Calculator and 15 utility tools appear here automatically.</p>
            <button type="button" class="btn btn-primary btn-sm" id="histGoCalcBtn">Open Calculator</button>
          </div>`;
        listEl.querySelector('#histGoCalcBtn')?.addEventListener('click', () => window.SPT.App.navigate('calculator'));
        return;
      }

      listEl.innerHTML = filtered.map((item) => `
        <div class="spt-card p-3 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div class="d-flex align-items-center gap-3 min-w-0 flex-grow-1">
            <input type="checkbox" class="form-check-input hist-sel-cb" data-id="${item.id}" ${selectedHistoryIds.has(item.id) ? 'checked' : ''}>
            <div class="min-w-0">
              <div class="d-flex align-items-center gap-2 mb-1">
                <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(item.type)}</span>
                <small class="text-muted">${Utils.formatDateTime(item.createdAt)}</small>
              </div>
              <div class="text-muted small text-break">${Utils.escapeHtml(item.expression)}</div>
              <div class="fs-5 fw-bold text-break">= ${Utils.escapeHtml(item.result)}</div>
            </div>
          </div>
          <div class="d-flex flex-wrap gap-1">
            <button type="button" class="btn btn-sm ${item.favorite ? 'btn-warning' : 'btn-outline-secondary'}" data-hfav="${item.id}" title="Favorite"><i class="bi bi-star${item.favorite ? '-fill' : ''}"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-hreuse="${item.id}" title="Reuse in Calculator"><i class="bi bi-arrow-up-left"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-hcopyexpr="${item.id}" title="Copy Expression"><i class="bi bi-code"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-hcopyres="${item.id}" title="Copy Result"><i class="bi bi-clipboard"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-hdel="${item.id}" title="Delete"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      `).join('');

      const delSelBtn = container.querySelector('#histDeleteSelBtn');
      const updateSelBtn = () => {
        if (delSelBtn) {
          delSelBtn.classList.toggle('d-none', selectedHistoryIds.size === 0);
          delSelBtn.textContent = `Delete Selected (${selectedHistoryIds.size})`;
        }
      };
      updateSelBtn();

      listEl.querySelectorAll('.hist-sel-cb').forEach((cb) => {
        cb.addEventListener('change', () => {
          const id = cb.getAttribute('data-id');
          if (cb.checked) selectedHistoryIds.add(id);
          else selectedHistoryIds.delete(id);
          updateSelBtn();
        });
      });

      listEl.querySelectorAll('[data-hfav]').forEach((b) => {
        b.addEventListener('click', async () => {
          const item = historyCache.find((x) => x.id === b.getAttribute('data-hfav'));
          if (!item) return;
          item.favorite = !item.favorite;
          await DB.put(DB.STORES.CALCULATIONS, item);
          applyFilter();
        });
      });

      listEl.querySelectorAll('[data-hreuse]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = historyCache.find((x) => x.id === b.getAttribute('data-hreuse'));
          if (!item) return;
          expression = item.result;
          lastResult = item.result;
          activeTab = 'standard';
          window.SPT.App.navigate('calculator');
        });
      });

      listEl.querySelectorAll('[data-hcopyexpr]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = historyCache.find((x) => x.id === b.getAttribute('data-hcopyexpr'));
          if (item) Utils.copyToClipboard(item.expression, 'Expression copied');
        });
      });

      listEl.querySelectorAll('[data-hcopyres]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = historyCache.find((x) => x.id === b.getAttribute('data-hcopyres'));
          if (item) Utils.copyToClipboard(item.result, 'Result copied');
        });
      });

      listEl.querySelectorAll('[data-hdel]').forEach((b) => {
        b.addEventListener('click', async () => {
          const id = b.getAttribute('data-hdel');
          await DB.remove(DB.STORES.CALCULATIONS, id);
          historyCache = historyCache.filter((x) => x.id !== id);
          selectedHistoryIds.delete(id);
          Utils.showToast('Calculation deleted', 'success');
          applyFilter();
        });
      });
    };

    container.querySelector('#histSearchInput')?.addEventListener('input', applyFilter);
    container.querySelector('#histTypeFilter')?.addEventListener('change', applyFilter);
    container.querySelector('#histDateFilter')?.addEventListener('change', applyFilter);

    container.querySelector('#histDeleteSelBtn')?.addEventListener('click', async () => {
      if (selectedHistoryIds.size === 0) return;
      const ok = await Utils.confirmDialog({
        title: 'Delete Selected History',
        message: `Delete ${selectedHistoryIds.size} selected calculation record(s)?`,
        confirmText: 'Delete'
      });
      if (!ok) return;
      for (const id of selectedHistoryIds) {
        await DB.remove(DB.STORES.CALCULATIONS, id);
      }
      historyCache = historyCache.filter((x) => !selectedHistoryIds.has(x.id));
      selectedHistoryIds.clear();
      Utils.showToast('Selected calculations deleted', 'success');
      applyFilter();
    });

    container.querySelector('#histClearAllBtn')?.addEventListener('click', async () => {
      if (historyCache.length === 0) return;
      const ok = await Utils.confirmDialog({
        title: 'Clear All Calculation History',
        message: 'This will permanently delete all saved calculation history. Continue?',
        confirmText: 'Clear All'
      });
      if (!ok) return;
      await DB.clearStore(DB.STORES.CALCULATIONS);
      historyCache = [];
      selectedHistoryIds.clear();
      Utils.showToast('Calculation history cleared', 'success');
      applyFilter();
    });

    applyFilter();
  }

  function handleKeyboard(e) {
    if (window.SPT.State?.currentView !== 'calculator' || activeTab !== 'standard') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

    if (/^[0-9.()+\-*/%^]$/.test(e.key)) {
      e.preventDefault();
      const map = { '*': '×', '/': '÷' };
      appendToken(map[e.key] || e.key);
    } else if (e.key === 'Enter' || e.key === '=') {
      e.preventDefault();
      evaluateCurrent();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      backspace();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      clearAll();
    }
  }

  async function init() {
    const all = await DB.getAll(DB.STORES.CALCULATIONS);
    historyCache = all.sort((a, b) => b.createdAt - a.createdAt);
    document.addEventListener('keydown', handleKeyboard);
  }

  async function reload() {
    const all = await DB.getAll(DB.STORES.CALCULATIONS);
    historyCache = all.sort((a, b) => b.createdAt - a.createdAt);
  }

  return {
    init,
    reload,
    renderCalculatorView,
    renderHistoryView,
    getHistory: () => historyCache,
    saveCalculation
  };
})();
