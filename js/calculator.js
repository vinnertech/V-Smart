/**
 * V-SmartApp by VinnerTECH - Smart Calculator, 22 Financial & Utility Tools & History
 */
window.SPT = window.SPT || {};

window.SPT.Calculator = (() => {
  'use strict';

  const { DB, Utils, CalcEngine } = window.SPT;

  let expression = '';
  let lastResult = '0';
  let memoryValue = 0;
  let justEvaluated = false;
  let angleMode = 'DEG';
  let showScientific = true;
  let activeTab = 'standard'; // 'standard' | 'tools'
  let toolViewMode = 'hub';   // 'hub' | 'tool'
  let toolCategoryFilter = 'all';
  let toolSearchQuery = '';
  let activeTool = 'home-loan';
  let historyCache = [];
  let selectedHistoryIds = new Set();

  const FAV_STORAGE_KEY = 'vsmart_fav_tools';
  const RECENT_STORAGE_KEY = 'vsmart_recent_tools';

  function loadJsonList(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveJsonList(key, arr) {
    try {
      localStorage.setItem(key, JSON.stringify(arr));
    } catch (_) { /* ignore */ }
  }

  function getFavoriteTools() {
    return loadJsonList(FAV_STORAGE_KEY);
  }

  function toggleFavoriteTool(toolId) {
    const favs = getFavoriteTools();
    const idx = favs.indexOf(toolId);
    if (idx >= 0) favs.splice(idx, 1);
    else favs.unshift(toolId);
    saveJsonList(FAV_STORAGE_KEY, favs);
    return idx < 0;
  }

  function getRecentTools() {
    return loadJsonList(RECENT_STORAGE_KEY);
  }

  function recordRecentTool(toolId) {
    const rec = getRecentTools().filter((id) => id !== toolId);
    rec.unshift(toolId);
    saveJsonList(RECENT_STORAGE_KEY, rec.slice(0, 6));
  }

  const TOOL_CATEGORIES = [
    { id: 'all', label: 'All (22)', icon: 'bi-grid-fill' },
    { id: 'loans', label: 'Loans & EMI', icon: 'bi-bank' },
    { id: 'banking', label: 'Banking & Wealth', icon: 'bi-graph-up-arrow' },
    { id: 'business', label: 'Business & Tax', icon: 'bi-receipt' },
    { id: 'daily', label: 'Daily Utilities', icon: 'bi-tools' }
  ];

  const TOOL_LIST = [
    { id: 'home-loan', cat: 'loans', label: 'Home Loan EMI', desc: 'Months/Years EMI, repayment frequency, processing fee & schedule', help: 'Example: ₹20,00,000 at 8.5% for 20 Years (240 Months) = ₹17,356.47/mo EMI.', icon: 'bi-house-heart', color: 'primary' },
    { id: 'car-loan', cat: 'loans', label: 'Car Loan EMI', desc: 'Auto loan EMI in months or years with full amortization', help: 'Example: ₹8,00,000 at 9.2% for 60 Months (5 Years) with opening/closing balances.', icon: 'bi-car-front', color: 'primary' },
    { id: 'personal-loan', cat: 'loans', label: 'Personal Loan EMI', desc: 'Short & medium tenure EMI with monthly breakdown', help: 'Example: ₹3,00,000 at 12.5% for 36 Months (3 Years) or 18 Months.', icon: 'bi-person-badge', color: 'primary' },
    { id: 'emi', cat: 'loans', label: 'EMI Loan (General)', desc: 'Flexible Years, Months, Y+M, frequency & processing fee', help: 'Example: ₹5,00,000 at 8.5% for 60 Months or 5 Years. Supports 0% interest loans.', icon: 'bi-bank', color: 'primary' },

    { id: 'overdraft', cat: 'banking', label: 'Overdraft (OD)', desc: 'Daily OD interest cost, utilization % & annual projection', help: 'Daily interest is charged only on the utilized amount: (Used × Rate%) ÷ 365 × Days.', icon: 'bi-wallet2', color: 'success' },
    { id: 'fd', cat: 'banking', label: 'FD (Fixed Deposit)', desc: 'Maturity & interest in Years, Months or Days', help: 'Formula: A = P × (1 + r/n)^(n×t). Supports Quarterly, Monthly, Half-Yearly & Yearly.', icon: 'bi-safe2', color: 'success' },
    { id: 'rd', cat: 'banking', label: 'RD (Recurring Dep.)', desc: 'Monthly RD maturity in Years or Months + charts', help: 'Calculates maturity for monthly deposits in Years or Months with quarterly compounding.', icon: 'bi-calendar2-plus', color: 'success' },
    { id: 'mutual-fund', cat: 'banking', label: 'Mutual Fund (SIP)', desc: 'SIP (with Step-Up %) & Lumpsum in Years or Months', help: 'Project wealth for Monthly SIP (with optional Annual Step-Up %) or One-Time Lumpsum.', icon: 'bi-graph-up', color: 'success' },

    { id: 'gst', cat: 'business', label: 'GST Calculator', desc: 'Exclusive/Inclusive GST with CGST & SGST split', help: 'Add GST: Total = Base × (1 + rate/100). Remove GST: Base = Total ÷ (1 + rate/100).', icon: 'bi-receipt', color: 'warning' },
    { id: 'discount', cat: 'business', label: 'Discount Calculator', desc: 'Sale price, savings & post-discount tax', help: 'Enter original price, discount %, and optional tax % applied after discount.', icon: 'bi-tag', color: 'warning' },
    { id: 'percentage', cat: 'business', label: 'Percentage', desc: 'X% of Y, % change, increase & decrease', help: 'Supports 5 modes: X% of Y, X is what % of Y, % change, increase & decrease.', icon: 'bi-percent', color: 'warning' },
    { id: 'profit-loss', cat: 'business', label: 'Profit & Loss', desc: 'Margin %, markup %, total profit or loss', help: 'Markup % is calculated on Cost Price (CP); Profit Margin % is calculated on Selling Price (SP).', icon: 'bi-graph-up-arrow', color: 'warning' },
    { id: 'simple-interest', cat: 'business', label: 'Simple Interest', desc: 'Interest & maturity in Years, Months or Days', help: 'Formula: SI = (P × R × T) ÷ 100. Supports Years, Months, or Days.', icon: 'bi-cash-coin', color: 'warning' },
    { id: 'compound-interest', cat: 'business', label: 'Compound Interest', desc: 'Compounding growth & APY in Years or Months', help: 'Formula: A = P × (1 + r/n)^(n×t). Compares extra gain vs Simple Interest.', icon: 'bi-piggy-bank', color: 'warning' },

    { id: 'age', cat: 'daily', label: 'Age Calculator', desc: 'Exact years, months, days & next birthday', help: 'Select Date of Birth and Reference Date to see exact age, total weeks, days & birthday countdown.', icon: 'bi-cake2', color: 'info' },
    { id: 'date-diff', cat: 'daily', label: 'Date Difference', desc: 'Calendar days, weekdays & weekends count', help: 'Counts total calendar days, business weekdays (Mon–Fri), weekend days, and hours.', icon: 'bi-calendar-range', color: 'info' },
    { id: 'unit', cat: 'daily', label: 'Unit Converter', desc: 'Length, Weight, Temp, Area, Volume, Speed, Data, Time', help: 'Select any physical category to convert between units and view all equivalent values.', icon: 'bi-rulers', color: 'info' },
    { id: 'currency', cat: 'daily', label: 'Currency (Manual)', desc: 'Offline custom-rate currency conversion table', help: 'Works 100% offline: enter your exchange rate (1 From = ? To) for instant conversion.', icon: 'bi-currency-exchange', color: 'info' },
    { id: 'tip', cat: 'daily', label: 'Tip Calculator', desc: 'Tip amount, total bill & 10%–20% presets', help: 'Calculates tip and grand total with quick 10%, 15%, 18%, and 20% comparisons.', icon: 'bi-cup-hot', color: 'info' },
    { id: 'split-bill', cat: 'daily', label: 'Split Bill', desc: 'Per-person base, tip & grand total split', help: 'Divides bill + tip equally across any number of people.', icon: 'bi-people', color: 'info' },
    { id: 'bmi', cat: 'daily', label: 'BMI Calculator', desc: 'Body Mass Index, WHO status & healthy range', help: 'Formula: BMI = Weight (kg) ÷ Height (m)². Shows WHO category and healthy weight range.', icon: 'bi-heart-pulse', color: 'info' },
    { id: 'time-duration', cat: 'daily', label: 'Time Duration', desc: 'Hours, minutes & decimal timesheet hours', help: 'Calculates elapsed hours, minutes, decimal hours, and seconds (supports overnight wrap).', icon: 'bi-stopwatch', color: 'info' }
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

  function updateMemoryBadge() {
    const badge = document.getElementById('calcMemBadge');
    if (!badge) return;
    if (memoryValue !== 0) {
      badge.textContent = `M: ${Number(memoryValue.toPrecision(8))}`;
      badge.classList.remove('d-none');
    } else {
      badge.classList.add('d-none');
    }
  }

  function updateDisplay() {
    const exprEl = document.getElementById('calcExprDisplay');
    const resEl = document.getElementById('calcResultDisplay');
    const prevEl = document.getElementById('calcPreviewDisplay');
    if (!exprEl || !resEl || !prevEl) return;

    exprEl.textContent = expression || '0';
    resEl.textContent = lastResult;
    updateMemoryBadge();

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
      renderMiniHistory();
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

  function getCurrentNumericValue() {
    const raw = expression.trim() || lastResult;
    try {
      const { value } = CalcEngine.evaluate(raw, { angleMode, precision: getPrecision(), autoClose: true });
      return Number.isFinite(value) ? value : 0;
    } catch (_) {
      const n = parseFloat(lastResult);
      return Number.isFinite(n) ? n : 0;
    }
  }

  function openToolScreen(toolId) {
    if (!TOOL_LIST.some((t) => t.id === toolId)) toolId = 'home-loan';
    activeTab = 'tools';
    activeTool = toolId;
    toolViewMode = 'tool';
    recordRecentTool(toolId);
    renderCalculatorView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openToolsHub() {
    activeTab = 'tools';
    toolViewMode = 'hub';
    renderCalculatorView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderCurrencySelectHtml(id) {
    const FC = window.SPT.FinanceCharts;
    const cur = FC.getCurrency();
    return `
      <select class="form-select form-select-sm" id="${id}" aria-label="Currency" style="width:auto;">
        ${Object.values(FC.CURRENCIES).map((c) => `<option value="${c.code}" ${c.code === cur ? 'selected' : ''}>${c.label}</option>`).join('')}
      </select>
    `;
  }

  function renderToolsHubHtml() {
    const favIds = getFavoriteTools();
    const recentIds = getRecentTools();
    const favTools = favIds.map((id) => TOOL_LIST.find((t) => t.id === id)).filter(Boolean);
    const recentTools = recentIds.map((id) => TOOL_LIST.find((t) => t.id === id)).filter(Boolean);

    const filtered = TOOL_LIST.filter((t) => {
      if (toolCategoryFilter !== 'all' && t.cat !== toolCategoryFilter) return false;
      if (toolSearchQuery.trim()) {
        const q = toolSearchQuery.toLowerCase().trim();
        return (`${t.label} ${t.desc} ${t.cat}`).toLowerCase().includes(q);
      }
      return true;
    });

    const showQuickStrips = toolCategoryFilter === 'all' && !toolSearchQuery.trim();

    return `
      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-4">
            <div class="input-group">
              <span class="input-group-text bg-transparent"><i class="bi bi-search text-muted"></i></span>
              <input type="search" class="form-control" id="toolSearchInput" placeholder="Search 22 financial & utility tools..." value="${Utils.escapeHtml(toolSearchQuery)}">
            </div>
          </div>
          <div class="col-12 col-md-8 d-flex flex-wrap align-items-center justify-content-md-end gap-2">
            <div class="d-flex flex-wrap gap-1" id="toolCategoryPills">
              ${TOOL_CATEGORIES.map((c) => `
                <button type="button" class="btn btn-sm ${toolCategoryFilter === c.id ? 'btn-primary' : 'btn-outline-secondary'} rounded-pill px-3" data-tool-cat="${c.id}">
                  <i class="bi ${c.icon} me-1"></i>${c.label}
                </button>
              `).join('')}
            </div>
            ${renderCurrencySelectHtml('hubCurrencySelect')}
          </div>
        </div>
      </div>

      ${showQuickStrips && favTools.length > 0 ? `
        <div class="spt-card p-3 mb-3">
          <div class="small fw-bold text-muted text-uppercase mb-2"><i class="bi bi-star-fill text-warning me-1"></i>Favorite Tools</div>
          <div class="d-flex flex-wrap gap-2">
            ${favTools.map((t) => `
              <button type="button" class="btn btn-sm btn-outline-warning text-body d-flex align-items-center gap-2" data-open-tool="${t.id}">
                <i class="bi ${t.icon} text-${t.color}"></i>
                <span class="fw-semibold">${Utils.escapeHtml(t.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${showQuickStrips && recentTools.length > 0 ? `
        <div class="spt-card p-3 mb-3">
          <div class="small fw-bold text-muted text-uppercase mb-2"><i class="bi bi-clock-history text-primary me-1"></i>Recently Used Tools</div>
          <div class="d-flex flex-wrap gap-2">
            ${recentTools.map((t) => `
              <button type="button" class="btn btn-sm btn-outline-secondary d-flex align-items-center gap-2" data-open-tool="${t.id}">
                <i class="bi ${t.icon} text-${t.color}"></i>
                <span>${Utils.escapeHtml(t.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${filtered.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-tools"></i>
          <h6 class="fw-bold">No matching tool found</h6>
          <p class="small text-muted mb-2">Try clearing your search or switching category filter.</p>
          <button type="button" class="btn btn-sm btn-primary" id="toolClearFilterBtn">Show All 22 Tools</button>
        </div>
      ` : `
        <div class="row g-3" id="toolHubGrid">
          ${filtered.map((t) => {
            const catMeta = TOOL_CATEGORIES.find((c) => c.id === t.cat);
            const isFav = favIds.includes(t.id);
            return `
              <div class="col-12 col-sm-6 col-lg-4 col-xl-3">
                <div class="spt-card spt-tool-hub-card p-3 w-100 h-100 border d-flex flex-column justify-content-between" data-open-tool="${t.id}" role="button" tabindex="0">
                  <div>
                    <div class="d-flex align-items-center justify-content-between mb-2">
                      <span class="spt-stat-icon bg-${t.color}-subtle text-${t.color}" style="width:42px;height:42px;font-size:1.2rem;">
                        <i class="bi ${t.icon}"></i>
                      </span>
                      <div class="d-flex align-items-center gap-1">
                        <span class="badge bg-body-secondary text-body-secondary small">${catMeta ? catMeta.label : ''}</span>
                        <button type="button" class="btn btn-sm p-1 border-0 ${isFav ? 'text-warning' : 'text-muted'}" data-fav-tool="${t.id}" title="Toggle Favorite" aria-label="Toggle Favorite">
                          <i class="bi bi-star${isFav ? '-fill' : ''}"></i>
                        </button>
                      </div>
                    </div>
                    <h6 class="fw-bold mb-1">${Utils.escapeHtml(t.label)}</h6>
                    <p class="small text-muted mb-0">${Utils.escapeHtml(t.desc)}</p>
                  </div>
                  <div class="mt-3 pt-2 border-top d-flex align-items-center justify-content-between text-primary small fw-semibold">
                    <span>Open Calculator</span>
                    <i class="bi bi-arrow-right"></i>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  function renderDedicatedToolShellHtml() {
    const currentMeta = TOOL_LIST.find((t) => t.id === activeTool) || TOOL_LIST[0];
    const catMeta = TOOL_CATEGORIES.find((c) => c.id === currentMeta.cat);
    const groups = TOOL_CATEGORIES.filter((c) => c.id !== 'all');
    const isFav = getFavoriteTools().includes(activeTool);

    return `
      <div class="spt-card p-2 p-md-3 mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-outline-secondary btn-sm" id="toolBackToHubBtn">
              <i class="bi bi-arrow-left me-1"></i>All 22 Tools
            </button>
            <span class="badge bg-${currentMeta.color}-subtle text-${currentMeta.color} d-none d-sm-inline">${catMeta ? catMeta.label : ''}</span>
            <button type="button" class="btn btn-sm ${isFav ? 'btn-warning' : 'btn-outline-secondary'}" id="toolShellFavBtn" title="Toggle Favorite">
              <i class="bi bi-star${isFav ? '-fill' : ''}"></i>
            </button>
          </div>
          <div class="d-flex align-items-center gap-2 flex-grow-1 flex-sm-grow-0 justify-content-end">
            ${renderCurrencySelectHtml('toolCurrencySelect')}
            <select class="form-select form-select-sm" id="toolQuickSwitcher" aria-label="Switch Tool" style="max-width: 210px;">
              ${groups.map((g) => `
                <optgroup label="${g.label}">
                  ${TOOL_LIST.filter((t) => t.cat === g.id).map((t) => `
                    <option value="${t.id}" ${t.id === activeTool ? 'selected' : ''}>${Utils.escapeHtml(t.label)}</option>
                  `).join('')}
                </optgroup>
              `).join('')}
            </select>
            <button type="button" class="btn btn-outline-secondary btn-sm" id="toolResetDefaultsBtn" title="Reset Tool Inputs">
              <i class="bi bi-arrow-counterclockwise me-1"></i><span class="d-none d-md-inline">Reset</span>
            </button>
          </div>
        </div>
      </div>
      ${currentMeta.help ? `
        <div class="alert alert-light border small py-2 px-3 mb-3 d-flex align-items-center gap-2">
          <i class="bi bi-lightbulb text-warning flex-shrink-0"></i>
          <span>${Utils.escapeHtml(currentMeta.help)}</span>
        </div>
      ` : ''}
      <div class="spt-card p-3 p-md-4" id="calcToolWorkspace"></div>
    `;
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
            <i class="bi bi-grid-3x3-gap-fill me-1"></i>22 Financial &amp; Utility Tools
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
              <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <div class="d-flex align-items-center gap-2">
                  <button type="button" class="btn btn-sm ${angleMode === 'DEG' ? 'btn-primary' : 'btn-outline-secondary'}" id="calcAngleBtn">${angleMode}</button>
                  <button type="button" class="btn btn-sm ${showScientific ? 'btn-primary' : 'btn-outline-secondary'}" id="calcSciToggleBtn">
                    <i class="bi bi-sliders me-1"></i>Scientific
                  </button>
                  <span class="badge bg-info-subtle text-info d-none" id="calcMemBadge">M: 0</span>
                </div>
                <div class="d-flex align-items-center gap-1">
                  <button type="button" class="btn btn-sm btn-outline-secondary" id="calcCopyResBtn" title="Copy Result">
                    <i class="bi bi-clipboard me-1"></i>Copy
                  </button>
                  <button type="button" class="btn btn-sm btn-outline-primary" id="calcQuickToolsBtn" title="Open 22 Financial & Utility Tools">
                    <i class="bi bi-tools me-1"></i>22 Tools
                  </button>
                </div>
              </div>

              <div class="spt-calc-display mb-2">
                <div class="spt-calc-expr" id="calcExprDisplay">0</div>
                <div class="spt-calc-result" id="calcResultDisplay">0</div>
                <div class="spt-calc-preview" id="calcPreviewDisplay"></div>
              </div>

              <!-- Memory & ANS Row -->
              <div class="d-flex flex-wrap gap-1 mb-2">
                <button type="button" class="btn btn-sm btn-outline-secondary flex-fill fw-semibold" data-mem="mc">MC</button>
                <button type="button" class="btn btn-sm btn-outline-secondary flex-fill fw-semibold" data-mem="mr">MR</button>
                <button type="button" class="btn btn-sm btn-outline-secondary flex-fill fw-semibold" data-mem="m+">M+</button>
                <button type="button" class="btn btn-sm btn-outline-secondary flex-fill fw-semibold" data-mem="m-">M−</button>
                <button type="button" class="btn btn-sm btn-outline-secondary flex-fill fw-semibold" data-mem="ms">MS</button>
                <button type="button" class="btn btn-sm btn-outline-primary flex-fill fw-semibold" id="calcAnsBtn">ANS</button>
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
                <button class="spt-calc-btn danger-soft" style="grid-column: span 2;" data-act="back"><i class="bi bi-backspace me-1"></i>DEL</button>
              </div>
            </div>
          </div>

          <div class="col-12 col-lg-5">
            <div class="spt-card p-3 h-100 d-flex flex-column justify-content-between">
              <div>
                <div class="d-flex align-items-center justify-content-between mb-2">
                  <h6 class="fw-bold mb-0"><i class="bi bi-clock-history me-1 text-primary"></i>Recent Calculations</h6>
                  <button type="button" class="btn btn-sm btn-link text-decoration-none p-0" id="calcSeeAllHistBtn">See All</button>
                </div>
                <div id="calcMiniHistory" class="d-flex flex-column gap-2"></div>
              </div>
              <div class="mt-3 pt-3 border-top">
                <div class="small fw-bold text-muted mb-2">Popular Financial Tools</div>
                <div class="d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-sm btn-outline-primary" data-jump-tool="home-loan">Home Loan EMI</button>
                  <button type="button" class="btn btn-sm btn-outline-primary" data-jump-tool="emi">EMI (Months/Yrs)</button>
                  <button type="button" class="btn btn-sm btn-outline-success" data-jump-tool="fd">FD</button>
                  <button type="button" class="btn btn-sm btn-outline-success" data-jump-tool="mutual-fund">SIP</button>
                  <button type="button" class="btn btn-sm btn-outline-warning" data-jump-tool="gst">GST</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="calcToolsPane" class="${activeTab === 'tools' ? '' : 'd-none'}">
        ${activeTab === 'tools'
          ? (toolViewMode === 'tool' ? renderDedicatedToolShellHtml() : renderToolsHubHtml())
          : ''}
      </div>
    `;

    bindCalculatorEvents(container);
    updateDisplay();
    renderMiniHistory();
    if (activeTab === 'tools' && toolViewMode === 'tool') {
      renderActiveTool();
    }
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
    container.querySelector('#calcQuickToolsBtn')?.addEventListener('click', () => openToolsHub());
    container.querySelector('#calcOpenHistoryBtn')?.addEventListener('click', () => window.SPT.App.navigate('calc-history'));
    container.querySelector('#calcSeeAllHistBtn')?.addEventListener('click', () => window.SPT.App.navigate('calc-history'));

    container.querySelector('#calcAngleBtn')?.addEventListener('click', (e) => {
      angleMode = angleMode === 'DEG' ? 'RAD' : 'DEG';
      const btn = e.currentTarget;
      btn.textContent = angleMode;
      btn.className = `btn btn-sm ${angleMode === 'DEG' ? 'btn-primary' : 'btn-outline-secondary'}`;
      updateDisplay();
    });

    container.querySelector('#calcSciToggleBtn')?.addEventListener('click', (e) => {
      showScientific = !showScientific;
      const btn = e.currentTarget;
      btn.className = `btn btn-sm ${showScientific ? 'btn-primary' : 'btn-outline-secondary'}`;
      container.querySelector('#calcSciGrid')?.classList.toggle('d-none', !showScientific);
    });

    container.querySelector('#calcCopyResBtn')?.addEventListener('click', () => {
      Utils.copyToClipboard(lastResult, 'Result copied');
    });

    container.querySelector('#calcAnsBtn')?.addEventListener('click', () => {
      if (lastResult && lastResult !== 'Error') appendToken(lastResult);
    });

    container.querySelectorAll('[data-mem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const op = btn.getAttribute('data-mem');
        if (op === 'mc') {
          memoryValue = 0;
          Utils.showToast('Memory cleared', 'info');
        } else if (op === 'mr') {
          appendToken(String(Number(memoryValue.toPrecision(10))));
        } else if (op === 'ms') {
          memoryValue = getCurrentNumericValue();
          Utils.showToast(`Saved ${memoryValue} to memory`, 'info');
        } else if (op === 'm+') {
          memoryValue += getCurrentNumericValue();
        } else if (op === 'm-') {
          memoryValue -= getCurrentNumericValue();
        }
        updateMemoryBadge();
      });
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
    container.querySelectorAll('[data-jump-tool]').forEach((btn) => {
      btn.addEventListener('click', () => openToolScreen(btn.getAttribute('data-jump-tool')));
    });

    // Hub events
    const searchInput = container.querySelector('#toolSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        toolSearchQuery = e.target.value;
        const pane = container.querySelector('#calcToolsPane');
        if (pane) {
          pane.innerHTML = renderToolsHubHtml();
          bindCalculatorEvents(container);
          const restored = container.querySelector('#toolSearchInput');
          if (restored) {
            restored.focus();
            restored.setSelectionRange(restored.value.length, restored.value.length);
          }
        }
      });
    }
    bindToolHubEvents(container);

    // Dedicated Tool Shell events
    container.querySelector('#toolBackToHubBtn')?.addEventListener('click', openToolsHub);
    container.querySelector('#toolQuickSwitcher')?.addEventListener('change', (e) => {
      openToolScreen(e.target.value);
    });
    container.querySelector('#toolResetDefaultsBtn')?.addEventListener('click', () => {
      renderActiveTool();
      Utils.showToast('Inputs reset to defaults', 'info');
    });
    container.querySelector('#toolShellFavBtn')?.addEventListener('click', (e) => {
      const added = toggleFavoriteTool(activeTool);
      const btn = e.currentTarget;
      btn.className = `btn btn-sm ${added ? 'btn-warning' : 'btn-outline-secondary'}`;
      btn.innerHTML = `<i class="bi bi-star${added ? '-fill' : ''}"></i>`;
      Utils.showToast(added ? 'Added to Favorite Tools' : 'Removed from Favorite Tools', 'info');
    });
    container.querySelector('#toolCurrencySelect')?.addEventListener('change', (e) => {
      window.SPT.FinanceCharts.setCurrency(e.target.value);
      renderActiveTool();
    });
  }

  function bindToolHubEvents(container) {
    container.querySelector('#hubCurrencySelect')?.addEventListener('change', (e) => {
      window.SPT.FinanceCharts.setCurrency(e.target.value);
      Utils.showToast(`Currency set to ${e.target.value}`, 'info');
    });
    container.querySelectorAll('[data-tool-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toolCategoryFilter = btn.getAttribute('data-tool-cat');
        const pane = container.querySelector('#calcToolsPane');
        if (pane) {
          pane.innerHTML = renderToolsHubHtml();
          bindCalculatorEvents(container);
        }
      });
    });
    container.querySelector('#toolClearFilterBtn')?.addEventListener('click', () => {
      toolCategoryFilter = 'all';
      toolSearchQuery = '';
      const pane = container.querySelector('#calcToolsPane');
      if (pane) {
        pane.innerHTML = renderToolsHubHtml();
        bindCalculatorEvents(container);
      }
    });
    container.querySelectorAll('[data-fav-tool]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-fav-tool');
        toggleFavoriteTool(id);
        const pane = container.querySelector('#calcToolsPane');
        if (pane) {
          pane.innerHTML = renderToolsHubHtml();
          bindCalculatorEvents(container);
        }
      });
    });
    container.querySelectorAll('[data-open-tool]').forEach((card) => {
      card.addEventListener('click', () => openToolScreen(card.getAttribute('data-open-tool')));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openToolScreen(card.getAttribute('data-open-tool'));
        }
      });
    });
  }

  function renderMiniHistory() {
    const el = document.getElementById('calcMiniHistory');
    if (!el) return;
    const recent = historyCache.slice(0, 6);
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

  // ==================== 22 FINANCIAL & UTILITY TOOLS ====================
  function renderActiveTool() {
    const ws = document.getElementById('calcToolWorkspace');
    if (!ws) return;

    const toolRenderers = {
      'home-loan': (w) => renderLoanTool(w, { title: 'Home Loan EMI Calculator', icon: 'bi-house-heart', p: 2000000, r: 8.5, years: 20 }),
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

  function showToolResult(ws, summaryExpr, { metrics = [], formula = '', extraHtml = '', copyText = '', saveHistory = true }, plainResult, typeLabel) {
    const box = ws.querySelector('#toolResultBox');
    if (!box) return;
    const summaryText = copyText || `${typeLabel}: ${plainResult}\n${metrics.map((m) => `${m.label}: ${m.value}`).join(' | ')}\nFormula: ${summaryExpr}`;
    box.className = 'spt-tool-breakdown mt-3';
    box.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <span class="fw-bold text-primary"><i class="bi bi-check2-circle me-1"></i>Detailed Calculation Breakdown</span>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="toolSaveHistBtn"><i class="bi bi-bookmark-plus me-1"></i>Save to History</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="toolCopyBreakdownBtn"><i class="bi bi-clipboard me-1"></i>Copy Result</button>
        </div>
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
      Utils.copyToClipboard(summaryText, 'Calculation result copied');
    });
    box.querySelector('#toolSaveHistBtn')?.addEventListener('click', async () => {
      await saveCalculation(summaryExpr, plainResult, typeLabel);
      Utils.showToast('Saved to calculation history', 'success');
    });
    if (saveHistory) {
      saveCalculation(summaryExpr, plainResult, typeLabel);
    }
  }

  function bindLiveTool(ws, selectorList, fn) {
    let timer = null;
    const trigger = () => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(false), 90);
    };
    selectorList.forEach((sel) => {
      const el = ws.querySelector(sel);
      if (!el) return;
      el.addEventListener('input', trigger);
      el.addEventListener('change', trigger);
    });
  }

  function bindReportButtons(ws, { filename, title, metrics, headers, rows }) {
    const FC = window.SPT.FinanceCharts;
    ws.querySelector('#finDownloadCsvBtn')?.addEventListener('click', () => {
      FC.downloadReportCsv(filename, title, metrics, headers, rows);
    });
    ws.querySelector('#finPrintPdfBtn')?.addEventListener('click', () => {
      FC.printReportPdf(title, metrics, headers, rows);
    });
  }

  // ---- LOAN & EMI TOOL (Months/Years/Y+M, Repayment Frequency, Processing Fee, Full Amortization) ----
  function renderLoanTool(ws, { title, icon, p: defP, r: defR, years: defY }) {
    const FC = window.SPT.FinanceCharts;
    let scheduleMode = 'installments'; // 'installments' | 'yearly'

    ws.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
        <h5 class="fw-bold mb-0"><i class="bi ${icon} me-2 text-primary"></i>${title}</h5>
        <span class="badge bg-primary-subtle text-primary">Months • Years • Y+M • Frequency</span>
      </div>
      <p class="small text-muted mb-3">Accurate EMI in Months or Years, Repayment Frequency (Monthly/Quarterly/Half-Yearly/Yearly), Processing Fee, and full Amortization Schedule.</p>

      <div class="row g-3">
        <div class="col-12 col-md-4">
          <label class="form-label small fw-semibold">Loan Amount (${FC.CURRENCIES[FC.getCurrency()]?.symbol || '₹'})</label>
          <input type="number" step="any" min="1" class="form-control" id="emiP" value="${defP}">
        </div>
        <div class="col-6 col-md-4">
          <label class="form-label small fw-semibold">Annual Interest Rate (% p.a.)</label>
          <input type="number" step="any" min="0" class="form-control" id="emiR" value="${defR}">
        </div>
        <div class="col-6 col-md-4">
          <label class="form-label small fw-semibold">Repayment Frequency</label>
          <select class="form-select" id="emiFreq">
            <option value="12" selected>Monthly (12/yr)</option>
            <option value="4">Quarterly (4/yr)</option>
            <option value="2">Half-Yearly (2/yr)</option>
            <option value="1">Yearly (1/yr)</option>
          </select>
        </div>

        <div class="col-12 col-md-4">
          <label class="form-label small fw-semibold">Tenure Unit</label>
          <div class="btn-group w-100" role="group">
            <input type="radio" class="btn-check" name="emiMode" id="emiModeY" value="years" checked>
            <label class="btn btn-outline-primary btn-sm" for="emiModeY">Years</label>
            <input type="radio" class="btn-check" name="emiMode" id="emiModeM" value="months">
            <label class="btn btn-outline-primary btn-sm" for="emiModeM">Months</label>
            <input type="radio" class="btn-check" name="emiMode" id="emiModeYM" value="ym">
            <label class="btn btn-outline-primary btn-sm" for="emiModeYM">Yrs + Mos</label>
          </div>
        </div>

        <div class="col-12 col-md-4" id="emiSingleTenWrap">
          <label class="form-label small fw-semibold" id="emiTenLabel">Loan Tenure (Years)</label>
          <input type="number" step="any" min="0.1" class="form-control" id="emiTen" value="${defY}">
        </div>

        <div class="col-12 col-md-4 d-none" id="emiYmWrap">
          <label class="form-label small fw-semibold">Loan Tenure (Years + Months)</label>
          <div class="input-group">
            <input type="number" step="1" min="0" class="form-control" id="emiTenY" value="${defY}" placeholder="Yrs">
            <span class="input-group-text">Yrs</span>
            <input type="number" step="1" min="0" max="11" class="form-control" id="emiTenM" value="0" placeholder="Mos">
            <span class="input-group-text">Mos</span>
          </div>
        </div>

        <div class="col-12 col-md-4">
          <label class="form-label small fw-semibold">Processing Fee (Optional)</label>
          <div class="input-group">
            <input type="number" step="any" min="0" class="form-control" id="emiFee" value="0">
            <select class="form-select" id="emiFeeType" style="max-width:95px;">
              <option value="pct" selected>%</option>
              <option value="flat">Flat</option>
            </select>
          </div>
        </div>

        <div class="col-12">
          <div class="small fw-semibold text-muted mb-1">Quick Tenure Presets</div>
          <div class="d-flex flex-wrap gap-1" id="emiPresets">
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="6">6M</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="12">12M (1Y)</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="18">18M</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="24">24M (2Y)</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="36">36M (3Y)</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="60">60M (5Y)</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="120">120M (10Y)</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="180">180M (15Y)</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-preset-m="240">240M (20Y)</button>
          </div>
        </div>
      </div>

      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="emiCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate EMI</button>
        <button class="btn btn-outline-secondary" id="emiResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;

    const getMode = () => ws.querySelector('input[name="emiMode"]:checked')?.value || 'years';
    const singleWrap = ws.querySelector('#emiSingleTenWrap');
    const ymWrap = ws.querySelector('#emiYmWrap');
    const tenInput = ws.querySelector('#emiTen');
    const tenLabel = ws.querySelector('#emiTenLabel');
    const tenYInput = ws.querySelector('#emiTenY');
    const tenMInput = ws.querySelector('#emiTenM');

    const getTenureMonths = () => {
      const mode = getMode();
      if (mode === 'years') {
        const y = parseFloat(tenInput.value);
        return Number.isNaN(y) ? NaN : Math.round(y * 12);
      }
      if (mode === 'months') {
        const m = parseFloat(tenInput.value);
        return Number.isNaN(m) ? NaN : Math.round(m);
      }
      const y = parseInt(tenYInput.value, 10) || 0;
      const m = parseInt(tenMInput.value, 10) || 0;
      return y * 12 + m;
    };

    const runCalc = (saveToHistory = false) => {
      const p = parseFloat(ws.querySelector('#emiP').value);
      const annualR = parseFloat(ws.querySelector('#emiR').value);
      const totalMonths = getTenureMonths();
      const freq = parseInt(ws.querySelector('#emiFreq').value, 10) || 12;
      const feeRaw = parseFloat(ws.querySelector('#emiFee').value) || 0;
      const feeType = ws.querySelector('#emiFeeType').value;

      if (Number.isNaN(p) || Number.isNaN(annualR) || Number.isNaN(totalMonths) || p <= 0 || totalMonths <= 0 || annualR < 0 || feeRaw < 0) {
        if (saveToHistory) Utils.showToast('Enter valid loan amount, interest rate, and tenure (> 0)', 'error');
        return;
      }

      const periods = Math.max(1, Math.round((totalMonths / 12) * freq));
      const rPerPeriod = annualR / freq / 100;
      const instEmi = rPerPeriod === 0
        ? p / periods
        : (p * rPerPeriod * Math.pow(1 + rPerPeriod, periods)) / (Math.pow(1 + rPerPeriod, periods) - 1);

      const monthlyEq = (instEmi * freq) / 12;
      const totalLoanPay = instEmi * periods;
      const totalInt = Math.max(0, totalLoanPay - p);
      const procFee = feeType === 'pct' ? (p * feeRaw) / 100 : feeRaw;
      const grandTotalPay = totalLoanPay + procFee;
      const intToPrinRatio = (totalInt / p) * 100;

      let bal = p;
      const instRows = [];
      const yearRows = [];
      let yrOpen = p, yrPrin = 0, yrInt = 0, yrEmi = 0;

      for (let k = 1; k <= periods; k++) {
        const openBal = bal;
        const mInt = openBal * rPerPeriod;
        let mPrin = instEmi - mInt;
        if (k === periods || mPrin > openBal) mPrin = openBal;
        const closeBal = Math.max(0, openBal - mPrin);
        const actualEmi = mPrin + mInt;
        instRows.push({
          num: k,
          open: openBal,
          prin: mPrin,
          int: mInt,
          emi: actualEmi,
          close: closeBal
        });
        bal = closeBal;

        yrPrin += mPrin;
        yrInt += mInt;
        yrEmi += actualEmi;
        if (k % freq === 0 || k === periods) {
          yearRows.push({
            year: Math.ceil(k / freq),
            open: yrOpen,
            prin: yrPrin,
            int: yrInt,
            emi: yrEmi,
            close: closeBal
          });
          yrOpen = closeBal;
          yrPrin = 0; yrInt = 0; yrEmi = 0;
        }
      }

      const freqLabel = { 12: 'Monthly', 4: 'Quarterly', 2: 'Half-Yearly', 1: 'Yearly' }[freq] || 'Monthly';
      const yrsWhole = Math.floor(totalMonths / 12);
      const mosRem = totalMonths % 12;
      const tenureDisplay = `${totalMonths} Month${totalMonths > 1 ? 's' : ''}${yrsWhole > 0 ? ` (${yrsWhole}y${mosRem ? ` ${mosRem}m` : ''})` : ''}`;

      const metrics = [
        { label: `${freqLabel} EMI`, value: FC.fmtMoney(instEmi), highlight: true },
        ...(freq !== 12 ? [{ label: 'Monthly Equivalent', value: FC.fmtMoney(monthlyEq) }] : []),
        { label: 'Principal Amount', value: FC.fmtMoney(p) },
        { label: 'Total Interest Payable', value: FC.fmtMoney(totalInt) },
        ...(procFee > 0 ? [{ label: 'Processing Fee', value: FC.fmtMoney(procFee) }] : []),
        { label: 'Total Amount Payable', value: FC.fmtMoney(grandTotalPay) },
        { label: 'Loan Tenure', value: tenureDisplay },
        { label: 'Interest-to-Principal', value: `${intToPrinRatio.toFixed(2)}%` }
      ];

      const isInst = scheduleMode === 'installments';
      const tableRowsHtml = isInst
        ? instRows.map((row) => `<tr><td>#${row.num}</td><td>${FC.fmtMoney(row.open)}</td><td>${FC.fmtMoney(row.prin)}</td><td>${FC.fmtMoney(row.int)}</td><td>${FC.fmtMoney(row.emi)}</td><td>${FC.fmtMoney(row.close)}</td></tr>`).join('')
        : yearRows.map((row) => `<tr><td>Year ${row.year}</td><td>${FC.fmtMoney(row.open)}</td><td>${FC.fmtMoney(row.prin)}</td><td>${FC.fmtMoney(row.int)}</td><td>${FC.fmtMoney(row.emi)}</td><td>${FC.fmtMoney(row.close)}</td></tr>`).join('');

      const chartsHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Principal', valA: p, colorA: '#4f46e5', labelB: 'Total Interest', valB: totalInt, colorB: '#f59e0b' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'prin', bKey: 'int', aLabel: 'Principal', bLabel: 'Interest', colorA: '#4f46e5', colorB: '#f59e0b' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <div class="d-flex align-items-center gap-2">
            <strong class="small">Amortization Schedule</strong>
            <div class="btn-group btn-group-sm" role="group">
              <button type="button" class="btn ${isInst ? 'btn-primary' : 'btn-outline-secondary'}" id="emiSchedInstBtn">Installments (${instRows.length})</button>
              <button type="button" class="btn ${!isInst ? 'btn-primary' : 'btn-outline-secondary'}" id="emiSchedYearlyBtn">Yearly (${yearRows.length})</button>
            </div>
          </div>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 340px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>${isInst ? 'Installment' : 'Year'}</th><th>Opening Balance</th><th>Principal</th><th>Interest</th><th>EMI Amount</th><th>Closing Balance</th></tr></thead>
            <tbody>${tableRowsHtml}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `${title}(P=${p}, R=${annualR}%, ${totalMonths}m, ${freqLabel})`, {
        metrics,
        formula: rPerPeriod === 0
          ? `0% Interest: EMI = ${p} ÷ ${periods} installments = ${instEmi.toFixed(2)}`
          : `EMI = P × r × (1+r)^n / ((1+r)^n − 1), r = ${(rPerPeriod * 100).toFixed(4)}%/period, n = ${periods} installments`,
        extraHtml: chartsHtml,
        saveHistory: saveToHistory
      }, `${freqLabel} EMI: ${FC.fmtMoney(instEmi)}`, title);

      ws.querySelector('#emiSchedInstBtn')?.addEventListener('click', () => {
        scheduleMode = 'installments';
        runCalc(false);
      });
      ws.querySelector('#emiSchedYearlyBtn')?.addEventListener('click', () => {
        scheduleMode = 'yearly';
        runCalc(false);
      });

      const exportRows = isInst
        ? instRows.map((r) => [`#${r.num}`, r.open.toFixed(2), r.prin.toFixed(2), r.int.toFixed(2), r.emi.toFixed(2), r.close.toFixed(2)])
        : yearRows.map((r) => [`Year ${r.year}`, r.open.toFixed(2), r.prin.toFixed(2), r.int.toFixed(2), r.emi.toFixed(2), r.close.toFixed(2)]);

      bindReportButtons(ws, {
        filename: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${scheduleMode}.csv`,
        title: `${title} (${isInst ? 'Installment' : 'Yearly'} Schedule)`,
        metrics,
        headers: [isInst ? 'Installment #' : 'Year', 'Opening Balance', 'Principal Component', 'Interest Component', 'EMI Amount', 'Closing Balance'],
        rows: exportRows
      });
    };

    ws.querySelectorAll('input[name="emiMode"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const mode = getMode();
        const prevMonths = Math.max(1, getTenureMonths() || defY * 12);
        if (mode === 'ym') {
          singleWrap.classList.add('d-none');
          ymWrap.classList.remove('d-none');
          tenYInput.value = Math.floor(prevMonths / 12);
          tenMInput.value = prevMonths % 12;
        } else {
          ymWrap.classList.add('d-none');
          singleWrap.classList.remove('d-none');
          if (mode === 'years') {
            tenLabel.textContent = 'Loan Tenure (Years)';
            tenInput.step = 'any';
            tenInput.value = Number((prevMonths / 12).toFixed(2));
          } else {
            tenLabel.textContent = 'Loan Tenure (Months)';
            tenInput.step = '1';
            tenInput.value = prevMonths;
          }
        }
        runCalc(false);
      });
    });

    ws.querySelectorAll('[data-preset-m]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = parseInt(btn.getAttribute('data-preset-m'), 10);
        const mode = getMode();
        if (mode === 'ym') {
          tenYInput.value = Math.floor(m / 12);
          tenMInput.value = m % 12;
        } else if (mode === 'years') {
          tenInput.value = Number((m / 12).toFixed(2));
        } else {
          tenInput.value = m;
        }
        runCalc(false);
      });
    });

    ws.querySelector('#emiCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#emiResetBtn').addEventListener('click', () => renderLoanTool(ws, { title, icon, p: defP, r: defR, years: defY }));
    bindLiveTool(ws, ['#emiP', '#emiR', '#emiTen', '#emiTenY', '#emiTenM', '#emiFreq', '#emiFee', '#emiFeeType'], runCalc);
    runCalc(false);
  }

  // ---- OVERDRAFT (OD) ----
  function renderOverdraftTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-wallet2 me-2 text-primary"></i>Overdraft (OD) Interest Calculator</h5>
      <p class="small text-muted mb-3">Calculates daily overdraft interest cost, utilization ratio, effective annual cost, and 12-month projection.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Sanctioned OD Limit</label><input type="number" step="any" class="form-control" id="odLimit" value="500000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Utilized Amount</label><input type="number" step="any" class="form-control" id="odUsed" value="200000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Annual Interest (%)</label><input type="number" step="any" class="form-control" id="odRate" value="11.5"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Days Utilized</label><input type="number" step="1" class="form-control" id="odDays" value="45"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="odCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="odResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const limit = parseFloat(ws.querySelector('#odLimit').value);
      const used = parseFloat(ws.querySelector('#odUsed').value);
      const r = parseFloat(ws.querySelector('#odRate').value);
      const days = parseInt(ws.querySelector('#odDays').value, 10);
      if ([limit, used, r, days].some(Number.isNaN) || limit <= 0 || used < 0 || r < 0 || days <= 0) {
        if (saveToHistory) Utils.showToast('Enter valid OD details', 'error');
        return;
      }
      const dailyInt = (used * (r / 100)) / 365;
      const periodInt = dailyInt * days;
      const totalRepay = used + periodInt;
      const utilPct = Math.min(100, (used / limit) * 100);
      const avail = Math.max(0, limit - used);

      const monthRows = [];
      for (let m = 1; m <= 12; m++) {
        const cumInt = dailyInt * (m * 30.4167);
        monthRows.push({ label: `M${m}`, used, int: cumInt, total: used + cumInt });
      }
      const metrics = [
        { label: 'Interest for Period', value: FC.fmtMoney(periodInt), highlight: true },
        { label: 'Daily Interest Cost', value: FC.fmtMoney(dailyInt) },
        { label: 'Total Repayment', value: FC.fmtMoney(totalRepay) },
        { label: 'Limit Utilization', value: `${utilPct.toFixed(1)}%` },
        { label: 'Available Credit', value: FC.fmtMoney(avail) }
      ];
      const extraHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Utilized OD', valA: used, colorA: '#4f46e5', labelB: 'Available Limit', valB: avail, colorB: '#10b981' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(monthRows, { labelKey: 'label', aKey: 'used', bKey: 'int', aLabel: 'Principal Used', bLabel: 'Cumulative Interest', colorA: '#4f46e5', colorB: '#f59e0b' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">12-Month Overdraft Interest Projection</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Month</th><th>Utilized Principal</th><th>Cumulative Interest</th><th>Total Payable</th></tr></thead>
            <tbody>${monthRows.map((x) => `<tr><td>${x.label}</td><td>${FC.fmtMoney(x.used)}</td><td>${FC.fmtMoney(x.int)}</td><td>${FC.fmtMoney(x.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `OD(Used=${used}, R=${r}%, ${days}d)`, {
        metrics,
        formula: `Daily Interest = (${used} × ${r}%) ÷ 365 = ${dailyInt.toFixed(2)}/day; ${days} days = ${periodInt.toFixed(2)}`,
        extraHtml,
        saveHistory: saveToHistory
      }, `OD Interest: ${FC.fmtMoney(periodInt)}`, 'Overdraft Calculator');

      bindReportButtons(ws, {
        filename: 'overdraft_interest_report.csv',
        title: 'Overdraft (OD) Interest Report',
        metrics,
        headers: ['Month', 'Utilized Principal', 'Cumulative Interest', 'Total Payable'],
        rows: monthRows.map((x) => [x.label, x.used.toFixed(2), x.int.toFixed(2), x.total.toFixed(2)])
      });
    };
    ws.querySelector('#odCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#odResetBtn').addEventListener('click', () => renderOverdraftTool(ws));
    bindLiveTool(ws, ['#odLimit', '#odUsed', '#odRate', '#odDays'], runCalc);
    runCalc(false);
  }

  // ---- FIXED DEPOSIT (FD) ----
  function renderFdTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-safe2 me-2 text-primary"></i>FD (Fixed Deposit) Calculator</h5>
      <p class="small text-muted mb-3">Compute Fixed Deposit maturity value in Years, Months, or Days with compounding frequency &amp; charts.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Deposit Amount</label><input type="number" step="any" class="form-control" id="fdP" value="100000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Interest Rate (% p.a.)</label><input type="number" step="any" class="form-control" id="fdR" value="7.2"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Tenure</label><input type="number" step="any" class="form-control" id="fdT" value="5"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Unit</label>
          <select class="form-select" id="fdUnit"><option value="years" selected>Years</option><option value="months">Months</option><option value="days">Days</option></select>
        </div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Compounding</label>
          <select class="form-select" id="fdN"><option value="4" selected>Quarterly</option><option value="12">Monthly</option><option value="2">Half-Yearly</option><option value="1">Yearly</option></select>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="fdCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="fdResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const p = parseFloat(ws.querySelector('#fdP').value);
      const rPct = parseFloat(ws.querySelector('#fdR').value);
      const tenVal = parseFloat(ws.querySelector('#fdT').value);
      const unit = ws.querySelector('#fdUnit').value;
      const n = parseInt(ws.querySelector('#fdN').value, 10);
      const t = unit === 'years' ? tenVal : (unit === 'months' ? tenVal / 12 : tenVal / 365);
      if ([p, rPct, t].some(Number.isNaN) || p <= 0 || t <= 0 || rPct < 0) {
        if (saveToHistory) Utils.showToast('Enter valid FD details', 'error');
        return;
      }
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
        { label: 'Absolute Return', value: `${((interest / p) * 100).toFixed(2)}%` },
        { label: 'Tenure', value: `${tenVal} ${unit}` }
      ];
      const extraHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Invested Amount', valA: p, colorA: '#4f46e5', labelB: 'Est. Returns', valB: interest, colorB: '#10b981' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'dep', bKey: 'int', aLabel: 'Principal', bLabel: 'Interest', colorA: '#4f46e5', colorB: '#10b981' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">FD Growth Schedule</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Period</th><th>Principal</th><th>Cumulative Interest</th><th>Maturity Balance</th></tr></thead>
            <tbody>${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.dep)}</td><td>${FC.fmtMoney(y.int)}</td><td>${FC.fmtMoney(y.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;
      showToolResult(ws, `FD(${p}, ${rPct}%, ${tenVal} ${unit})`, {
        metrics,
        formula: `A = ${p} × (1 + ${r.toFixed(4)}/${n})^(${n}×${t.toFixed(3)}) = ${maturity.toFixed(2)}`,
        extraHtml,
        saveHistory: saveToHistory
      }, `Maturity: ${FC.fmtMoney(maturity)}`, 'FD Calculator');

      bindReportButtons(ws, {
        filename: 'fd_maturity_report.csv',
        title: 'Fixed Deposit (FD) Report',
        metrics,
        headers: ['Year', 'Principal', 'Cumulative Interest', 'Maturity Balance'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.dep.toFixed(2), y.int.toFixed(2), y.total.toFixed(2)])
      });
    };
    ws.querySelector('#fdCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#fdResetBtn').addEventListener('click', () => renderFdTool(ws));
    bindLiveTool(ws, ['#fdP', '#fdR', '#fdT', '#fdUnit', '#fdN'], runCalc);
    runCalc(false);
  }

  // ---- RECURRING DEPOSIT (RD) ----
  function renderRdTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-calendar2-plus me-2 text-primary"></i>RD (Recurring Deposit) Calculator</h5>
      <p class="small text-muted mb-3">Calculates monthly Recurring Deposit maturity in Years or Months with standard quarterly compounding.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Monthly Deposit</label><input type="number" step="any" class="form-control" id="rdP" value="5000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Interest Rate (% p.a.)</label><input type="number" step="any" class="form-control" id="rdR" value="6.8"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Tenure</label><input type="number" step="1" class="form-control" id="rdTen" value="5"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Unit</label>
          <select class="form-select" id="rdUnit"><option value="years" selected>Years</option><option value="months">Months</option></select>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="rdCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="rdResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const mAmt = parseFloat(ws.querySelector('#rdP').value);
      const rPct = parseFloat(ws.querySelector('#rdR').value);
      const tenVal = parseInt(ws.querySelector('#rdTen').value, 10);
      const unit = ws.querySelector('#rdUnit').value;
      const months = unit === 'years' ? tenVal * 12 : tenVal;
      if ([mAmt, rPct, months].some(Number.isNaN) || mAmt <= 0 || months <= 0 || rPct < 0) {
        if (saveToHistory) Utils.showToast('Enter valid RD details', 'error');
        return;
      }
      const r = rPct / 100;
      const calcAtMonth = (totalM) => {
        let sum = 0;
        for (let k = 0; k < totalM; k++) {
          const remYears = (totalM - k) / 12;
          sum += mAmt * Math.pow(1 + r / 4, 4 * remYears);
        }
        return sum;
      };

      const yearRows = [];
      for (let m = 12; m <= months; m += 12) {
        const dep = mAmt * m;
        const val = calcAtMonth(m);
        yearRows.push({ year: m / 12, dep, int: val - dep, total: val });
      }
      if (months % 12 !== 0) {
        const dep = mAmt * months;
        const val = calcAtMonth(months);
        yearRows.push({ year: `${Math.ceil(months / 12)} (${months}m)`, dep, int: val - dep, total: val });
      }
      const totalInv = mAmt * months;
      const maturity = yearRows[yearRows.length - 1].total;
      const interest = maturity - totalInv;

      const metrics = [
        { label: 'Maturity Value', value: FC.fmtMoney(maturity), highlight: true },
        { label: 'Total Deposited', value: FC.fmtMoney(totalInv) },
        { label: 'Total Interest', value: FC.fmtMoney(interest) },
        { label: 'Tenure', value: `${months} Months (${(months / 12).toFixed(1)} Yrs)` }
      ];
      const extraHtml = `
        <div class="row g-3 mt-1">
          <div class="col-12 col-xl-5">${FC.renderDonutSvg({ labelA: 'Total Deposited', valA: totalInv, colorA: '#4f46e5', labelB: 'Est. Returns', valB: interest, colorB: '#10b981' })}</div>
          <div class="col-12 col-xl-7">${FC.renderStackedBarSvg(yearRows, { labelKey: 'year', aKey: 'dep', bKey: 'int', aLabel: 'Deposited', bLabel: 'Interest', colorA: '#4f46e5', colorB: '#10b981' })}</div>
        </div>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 mb-2">
          <strong class="small">RD Growth Schedule</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Period</th><th>Total Deposited</th><th>Interest Earned</th><th>Total Value</th></tr></thead>
            <tbody>${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.dep)}</td><td>${FC.fmtMoney(y.int)}</td><td>${FC.fmtMoney(y.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `RD(${mAmt}/mo, ${rPct}%, ${months}m)`, {
        metrics,
        formula: `Quarterly compounded RD across ${months} monthly installments of ${mAmt} at ${rPct}% p.a.`,
        extraHtml,
        saveHistory: saveToHistory
      }, `Maturity: ${FC.fmtMoney(maturity)}`, 'RD Calculator');

      bindReportButtons(ws, {
        filename: 'rd_maturity_report.csv',
        title: 'Recurring Deposit (RD) Report',
        metrics,
        headers: ['Period', 'Total Deposited', 'Interest Earned', 'Total Value'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.dep.toFixed(2), y.int.toFixed(2), y.total.toFixed(2)])
      });
    };
    ws.querySelector('#rdCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#rdResetBtn').addEventListener('click', () => renderRdTool(ws));
    bindLiveTool(ws, ['#rdP', '#rdR', '#rdTen', '#rdUnit'], runCalc);
    runCalc(false);
  }

  // ---- MUTUAL FUND (SIP & Lumpsum) ----
  function renderMutualFundTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-graph-up me-2 text-primary"></i>Mutual Fund (SIP &amp; Lumpsum) Calculator</h5>
      <p class="small text-muted mb-3">Wealth projection for Monthly SIP (with optional Annual Step-Up %) or One-Time Lumpsum in Years or Months.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Investment Type</label>
          <select class="form-select" id="mfMode"><option value="sip" selected>Monthly SIP</option><option value="lumpsum">Lumpsum</option></select>
        </div>
        <div class="col-md-3"><label class="form-label small fw-semibold" id="mfAmtLbl">Monthly Investment</label><input type="number" step="any" class="form-control" id="mfAmt" value="10000"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Exp. Return (% p.a.)</label><input type="number" step="any" class="form-control" id="mfRate" value="12"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Tenure</label>
          <div class="input-group">
            <input type="number" step="1" class="form-control" id="mfTen" value="10">
            <select class="form-select" id="mfUnit" style="max-width:75px;"><option value="years" selected>Yrs</option><option value="months">Mos</option></select>
          </div>
        </div>
        <div class="col-md-2" id="mfStepWrap"><label class="form-label small fw-semibold">Step-Up (%/yr)</label><input type="number" step="any" min="0" class="form-control" id="mfStep" value="0"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="mfCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="mfResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;

    const modeSel = ws.querySelector('#mfMode');
    const amtLbl = ws.querySelector('#mfAmtLbl');
    const stepWrap = ws.querySelector('#mfStepWrap');

    const runCalc = (saveToHistory = false) => {
      const mode = modeSel.value;
      const amt = parseFloat(ws.querySelector('#mfAmt').value);
      const rPct = parseFloat(ws.querySelector('#mfRate').value);
      const tenVal = parseInt(ws.querySelector('#mfTen').value, 10);
      const unit = ws.querySelector('#mfUnit').value;
      const stepPct = parseFloat(ws.querySelector('#mfStep').value) || 0;
      const months = unit === 'years' ? tenVal * 12 : tenVal;
      if ([amt, rPct, months].some(Number.isNaN) || amt <= 0 || months <= 0 || rPct < 0) {
        if (saveToHistory) Utils.showToast('Enter valid investment details', 'error');
        return;
      }

      const monthlyRate = rPct / 12 / 100;
      const yearRows = [];
      let totalInv = 0;
      let totalVal = 0;
      let curSip = amt;

      if (mode === 'sip') {
        for (let m = 1; m <= months; m++) {
          if (m > 1 && (m - 1) % 12 === 0 && stepPct > 0) {
            curSip = curSip * (1 + stepPct / 100);
          }
          totalInv += curSip;
          totalVal = (totalVal + curSip) * (1 + monthlyRate);
          if (m % 12 === 0 || m === months) {
            yearRows.push({
              year: m % 12 === 0 ? m / 12 : `${Math.ceil(m / 12)} (${m}m)`,
              inv: totalInv,
              ret: totalVal - totalInv,
              total: totalVal
            });
          }
        }
      } else {
        const totalYrs = months / 12;
        const ceilY = Math.max(1, Math.ceil(totalYrs));
        for (let y = 1; y <= ceilY; y++) {
          const curY = Math.min(y, totalYrs);
          const val = amt * Math.pow(1 + rPct / 100, curY);
          yearRows.push({ year: y, inv: amt, ret: val - amt, total: val });
        }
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
          <strong class="small">Wealth Projection (${months} Months)</strong>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="finDownloadCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Download CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="finPrintPdfBtn"><i class="bi bi-file-pdf me-1"></i>Print / PDF</button>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 280px; overflow-y: auto;">
          <table class="table table-sm table-bordered mb-0 small">
            <thead class="table-light sticky-top"><tr><th>Period</th><th>Invested</th><th>Est. Returns</th><th>Total Value</th></tr></thead>
            <tbody>${yearRows.map((y) => `<tr><td>Year ${y.year}</td><td>${FC.fmtMoney(y.inv)}</td><td>${FC.fmtMoney(y.ret)}</td><td>${FC.fmtMoney(y.total)}</td></tr>`).join('')}</tbody>
          </table>
        </div>`;

      showToolResult(ws, `MF(${mode.toUpperCase()}, ${amt}, ${rPct}%, ${months}m${stepPct ? `, +${stepPct}%/yr` : ''})`, {
        metrics,
        formula: mode === 'sip'
          ? `Monthly SIP across ${months} months at ${rPct}% p.a.${stepPct ? ` with ${stepPct}% annual step-up` : ''}`
          : `FV = ${amt} × (1 + ${rPct}%)^(${(months / 12).toFixed(2)})`,
        extraHtml,
        saveHistory: saveToHistory
      }, `Total: ${FC.fmtMoney(last.total)}`, `Mutual Fund (${mode.toUpperCase()})`);

      bindReportButtons(ws, {
        filename: `mutual_fund_${mode}_report.csv`,
        title: `Mutual Fund (${mode.toUpperCase()}) Report`,
        metrics,
        headers: ['Period', 'Invested Amount', 'Estimated Returns', 'Total Value'],
        rows: yearRows.map((y) => [`Year ${y.year}`, y.inv.toFixed(2), y.ret.toFixed(2), y.total.toFixed(2)])
      });
    };

    modeSel.addEventListener('change', () => {
      const isSip = modeSel.value === 'sip';
      amtLbl.textContent = isSip ? 'Monthly Investment' : 'Lumpsum Investment';
      ws.querySelector('#mfAmt').value = isSip ? '10000' : '100000';
      stepWrap.classList.toggle('d-none', !isSip);
      runCalc(false);
    });
    ws.querySelector('#mfCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#mfResetBtn').addEventListener('click', () => renderMutualFundTool(ws));
    bindLiveTool(ws, ['#mfAmt', '#mfRate', '#mfTen', '#mfUnit', '#mfStep'], runCalc);
    runCalc(false);
  }

  // ---- GST ----
  function renderGstTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-receipt me-2 text-primary"></i>GST Calculator</h5>
      <p class="small text-muted mb-3">Compute GST-exclusive or GST-inclusive price with CGST &amp; SGST split.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Amount</label><input type="number" step="any" class="form-control" id="gstAmt" value="1000"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">GST Rate (%)</label>
          <input type="number" step="any" class="form-control" id="gstRate" value="18">
          <div class="d-flex flex-wrap gap-1 mt-1">
            ${[3, 5, 12, 18, 28].map((r) => `<button type="button" class="btn btn-outline-secondary btn-sm py-0 px-2" data-gst-rate="${r}">${r}%</button>`).join('')}
          </div>
        </div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Mode</label>
          <select class="form-select" id="gstMode">
            <option value="add">Add GST (Exclusive → Inclusive)</option>
            <option value="remove">Remove GST (Inclusive → Base)</option>
          </select>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="gstCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="gstResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const amt = parseFloat(ws.querySelector('#gstAmt').value);
      const rate = parseFloat(ws.querySelector('#gstRate').value);
      const mode = ws.querySelector('#gstMode').value;
      if (Number.isNaN(amt) || Number.isNaN(rate) || amt < 0 || rate < 0) {
        if (saveToHistory) Utils.showToast('Enter valid amount and GST rate', 'error');
        return;
      }
      let base, gst, total, formula;
      if (mode === 'add') {
        base = amt;
        gst = (amt * rate) / 100;
        total = amt + gst;
        formula = `GST = ${amt} × ${rate}% = ${gst.toFixed(2)}; Total = ${amt} + ${gst.toFixed(2)} = ${total.toFixed(2)}`;
      } else {
        total = amt;
        base = amt / (1 + rate / 100);
        gst = total - base;
        formula = `Base = ${amt} ÷ (1 + ${rate}/100) = ${base.toFixed(2)}; GST = ${amt} − ${base.toFixed(2)} = ${gst.toFixed(2)}`;
      }
      showToolResult(ws, `GST(${amt}, ${rate}%, ${mode})`, {
        metrics: [
          { label: 'Base / Net Amount', value: FC.fmtMoney(base) },
          { label: `Total GST (${rate}%)`, value: FC.fmtMoney(gst) },
          { label: `CGST (${(rate / 2).toFixed(2)}%)`, value: FC.fmtMoney(gst / 2) },
          { label: `SGST (${(rate / 2).toFixed(2)}%)`, value: FC.fmtMoney(gst / 2) },
          { label: 'Gross Total', value: FC.fmtMoney(total), highlight: true }
        ],
        formula,
        saveHistory: saveToHistory
      }, `Total: ${FC.fmtMoney(total)}`, 'GST');
    };
    ws.querySelectorAll('[data-gst-rate]').forEach((b) => {
      b.addEventListener('click', () => {
        ws.querySelector('#gstRate').value = b.getAttribute('data-gst-rate');
        runCalc(false);
      });
    });
    ws.querySelector('#gstCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#gstResetBtn').addEventListener('click', () => renderGstTool(ws));
    bindLiveTool(ws, ['#gstAmt', '#gstRate', '#gstMode'], runCalc);
    runCalc(false);
  }

  // ---- DISCOUNT ----
  function renderDiscountTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-tag me-2 text-primary"></i>Discount Calculator</h5>
      <p class="small text-muted mb-3">Calculate final sale price, total savings, and optional post-discount tax.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Original Price</label><input type="number" step="any" class="form-control" id="discPrice" value="1200"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Discount (%)</label><input type="number" step="any" class="form-control" id="discPct" value="20"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Tax After Discount (%)</label><input type="number" step="any" class="form-control" id="discTax" value="0"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="discCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="discResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const price = parseFloat(ws.querySelector('#discPrice').value);
      const pct = parseFloat(ws.querySelector('#discPct').value);
      const tax = parseFloat(ws.querySelector('#discTax').value) || 0;
      if (Number.isNaN(price) || Number.isNaN(pct) || price < 0 || pct < 0 || tax < 0) {
        if (saveToHistory) Utils.showToast('Enter valid price and discount', 'error');
        return;
      }
      const saved = (price * pct) / 100;
      const afterDisc = price - saved;
      const taxAmt = (afterDisc * tax) / 100;
      const finalPrice = afterDisc + taxAmt;
      showToolResult(ws, `Discount(${price} - ${pct}%)`, {
        metrics: [
          { label: 'Original Price', value: FC.fmtMoney(price) },
          { label: 'You Save', value: FC.fmtMoney(saved) },
          { label: 'Discounted Price', value: FC.fmtMoney(afterDisc) },
          { label: 'Final Payable', value: FC.fmtMoney(finalPrice), highlight: true }
        ],
        formula: `Savings = ${price} × ${pct}% = ${saved.toFixed(2)}; Final = (${price} − ${saved.toFixed(2)}) + ${taxAmt.toFixed(2)} tax = ${finalPrice.toFixed(2)}`,
        saveHistory: saveToHistory
      }, `${FC.fmtMoney(finalPrice)} (Saved ${FC.fmtMoney(saved)})`, 'Discount');
    };
    ws.querySelector('#discCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#discResetBtn').addEventListener('click', () => renderDiscountTool(ws));
    bindLiveTool(ws, ['#discPrice', '#discPct', '#discTax'], runCalc);
    runCalc(false);
  }

  // ---- PERCENTAGE ----
  function renderPercentageTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-percent me-2 text-primary"></i>Percentage Calculator</h5>
      <p class="small text-muted mb-3">Supports X% of Y, X is what % of Y, percentage change, and increase/decrease.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Operation</label>
          <select class="form-select" id="pctMode">
            <option value="of">What is X% of Y?</option>
            <option value="whatpct">X is what % of Y?</option>
            <option value="change">% Change from X to Y</option>
            <option value="inc">Increase Y by X%</option>
            <option value="dec">Decrease Y by X%</option>
          </select>
        </div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Value X</label><input type="number" step="any" class="form-control" id="pctX" value="25"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Value Y</label><input type="number" step="any" class="form-control" id="pctY" value="200"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="pctCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="pctResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const mode = ws.querySelector('#pctMode').value;
      const x = parseFloat(ws.querySelector('#pctX').value);
      const y = parseFloat(ws.querySelector('#pctY').value);
      if (Number.isNaN(x) || Number.isNaN(y)) {
        if (saveToHistory) Utils.showToast('Enter valid numbers', 'error');
        return;
      }
      let res, formula, expr, label = 'Result';
      if (mode === 'of') {
        res = (x / 100) * y;
        formula = `(${x} ÷ 100) × ${y} = ${res}`;
        expr = `${x}% of ${y}`;
      } else if (mode === 'whatpct') {
        if (y === 0) { if (saveToHistory) Utils.showToast('Value Y cannot be 0', 'error'); return; }
        res = (x / y) * 100;
        formula = `(${x} ÷ ${y}) × 100 = ${res.toFixed(4)}%`;
        expr = `${x} is ?% of ${y}`;
        label = 'Percentage';
      } else if (mode === 'change') {
        if (x === 0) { if (saveToHistory) Utils.showToast('Value X cannot be 0', 'error'); return; }
        res = ((y - x) / Math.abs(x)) * 100;
        formula = `((${y} − ${x}) ÷ |${x}|) × 100 = ${res.toFixed(4)}%`;
        expr = `% change ${x} → ${y}`;
        label = 'Change %';
      } else if (mode === 'inc') {
        res = y * (1 + x / 100);
        formula = `${y} × (1 + ${x}/100) = ${res}`;
        expr = `${y} + ${x}%`;
      } else {
        res = y * (1 - x / 100);
        formula = `${y} × (1 − ${x}/100) = ${res}`;
        expr = `${y} - ${x}%`;
      }
      const out = mode === 'whatpct' || mode === 'change' ? `${Number(res.toFixed(4))}%` : String(Number(res.toFixed(6)));
      showToolResult(ws, expr, {
        metrics: [{ label, value: out, highlight: true }],
        formula,
        saveHistory: saveToHistory
      }, out, 'Percentage');
    };
    ws.querySelector('#pctCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#pctResetBtn').addEventListener('click', () => renderPercentageTool(ws));
    bindLiveTool(ws, ['#pctMode', '#pctX', '#pctY'], runCalc);
    runCalc(false);
  }

  // ---- PROFIT & LOSS ----
  function renderProfitLossTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-graph-up-arrow me-2 text-primary"></i>Profit &amp; Loss Calculator</h5>
      <p class="small text-muted mb-3">Computes net profit/loss, profit margin on selling price, and markup on cost price.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Cost Price (CP)</label><input type="number" step="any" class="form-control" id="plCp" value="500"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Selling Price (SP)</label><input type="number" step="any" class="form-control" id="plSp" value="650"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Quantity (Units)</label><input type="number" step="1" class="form-control" id="plQty" value="1"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="plCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="plResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const cp = parseFloat(ws.querySelector('#plCp').value);
      const sp = parseFloat(ws.querySelector('#plSp').value);
      const qty = parseInt(ws.querySelector('#plQty').value, 10) || 1;
      if (Number.isNaN(cp) || Number.isNaN(sp) || cp <= 0 || qty < 1) {
        if (saveToHistory) Utils.showToast('Enter valid positive Cost Price and Quantity', 'error');
        return;
      }
      const diff = (sp - cp) * qty;
      const pctOnCp = ((sp - cp) / cp) * 100;
      const marginOnSp = sp > 0 ? ((sp - cp) / sp) * 100 : 0;
      const status = diff >= 0 ? 'Profit' : 'Loss';
      showToolResult(ws, `P&L(CP=${cp}, SP=${sp}, Qty=${qty})`, {
        metrics: [
          { label: `Total ${status}`, value: FC.fmtMoney(Math.abs(diff)), highlight: true },
          { label: `${status} % (Markup on CP)`, value: `${Math.abs(pctOnCp).toFixed(2)}%` },
          { label: 'Profit Margin (on SP)', value: `${marginOnSp.toFixed(2)}%` },
          { label: 'Total Revenue', value: FC.fmtMoney(sp * qty) }
        ],
        formula: `(${sp} − ${cp}) × ${qty} = ${diff.toFixed(2)}; Markup = ${pctOnCp.toFixed(2)}%`,
        saveHistory: saveToHistory
      }, `${status}: ${FC.fmtMoney(Math.abs(diff))} (${Math.abs(pctOnCp).toFixed(2)}%)`, 'Profit & Loss');
    };
    ws.querySelector('#plCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#plResetBtn').addEventListener('click', () => renderProfitLossTool(ws));
    bindLiveTool(ws, ['#plCp', '#plSp', '#plQty'], runCalc);
    runCalc(false);
  }

  // ---- SIMPLE INTEREST ----
  function renderSimpleInterestTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-cash-coin me-2 text-primary"></i>Simple Interest Calculator</h5>
      <p class="small text-muted mb-3">Calculate total simple interest and maturity in Years, Months, or Days.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Principal (P)</label><input type="number" step="any" class="form-control" id="siP" value="10000"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Annual Rate (R%)</label><input type="number" step="any" class="form-control" id="siR" value="6"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Time</label><input type="number" step="any" class="form-control" id="siT" value="3"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Unit</label>
          <select class="form-select" id="siUnit"><option value="years" selected>Years</option><option value="months">Months</option><option value="days">Days</option></select>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="siCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="siResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const p = parseFloat(ws.querySelector('#siP').value);
      const r = parseFloat(ws.querySelector('#siR').value);
      const rawT = parseFloat(ws.querySelector('#siT').value);
      const unit = ws.querySelector('#siUnit').value;
      const t = unit === 'years' ? rawT : (unit === 'months' ? rawT / 12 : rawT / 365);
      if ([p, r, t].some(Number.isNaN) || p < 0 || r < 0 || t < 0) {
        if (saveToHistory) Utils.showToast('Enter valid numbers', 'error');
        return;
      }
      const si = (p * r * t) / 100;
      const total = p + si;
      const yearlyInt = t > 0 ? si / t : 0;
      const monthlyInt = yearlyInt / 12;
      showToolResult(ws, `SI(${p}, ${r}%, ${rawT} ${unit})`, {
        metrics: [
          { label: 'Total Interest', value: FC.fmtMoney(si) },
          { label: 'Maturity Amount', value: FC.fmtMoney(total), highlight: true },
          { label: 'Yearly Interest', value: FC.fmtMoney(yearlyInt) },
          { label: 'Monthly Interest', value: FC.fmtMoney(monthlyInt) }
        ],
        formula: `SI = (${p} × ${r} × ${t.toFixed(3)}) ÷ 100 = ${si.toFixed(2)}; Total = ${total.toFixed(2)}`,
        saveHistory: saveToHistory
      }, `Total: ${FC.fmtMoney(total)}`, 'Simple Interest');
    };
    ws.querySelector('#siCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#siResetBtn').addEventListener('click', () => renderSimpleInterestTool(ws));
    bindLiveTool(ws, ['#siP', '#siR', '#siT', '#siUnit'], runCalc);
    runCalc(false);
  }

  // ---- COMPOUND INTEREST ----
  function renderCompoundInterestTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-piggy-bank me-2 text-primary"></i>Compound Interest Calculator</h5>
      <p class="small text-muted mb-3">Includes effective annual yield (APY) and compounding growth in Years or Months.</p>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Principal</label><input type="number" step="any" class="form-control" id="ciP" value="10000"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Rate (% p.a.)</label><input type="number" step="any" class="form-control" id="ciR" value="8"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Time</label><input type="number" step="any" class="form-control" id="ciT" value="5"></div>
        <div class="col-md-2"><label class="form-label small fw-semibold">Unit</label>
          <select class="form-select" id="ciUnit"><option value="years" selected>Years</option><option value="months">Months</option></select>
        </div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Compounding</label>
          <select class="form-select" id="ciN"><option value="1">Yearly</option><option value="2">Half-Yearly</option><option value="4" selected>Quarterly</option><option value="12">Monthly</option></select>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="ciCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="ciResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const p = parseFloat(ws.querySelector('#ciP').value);
      const r = parseFloat(ws.querySelector('#ciR').value) / 100;
      const rawT = parseFloat(ws.querySelector('#ciT').value);
      const unit = ws.querySelector('#ciUnit').value;
      const t = unit === 'years' ? rawT : rawT / 12;
      const n = parseInt(ws.querySelector('#ciN').value, 10);
      if ([p, r, t].some(Number.isNaN) || p < 0 || r < 0 || t < 0) {
        if (saveToHistory) Utils.showToast('Enter valid numbers', 'error');
        return;
      }
      const total = p * Math.pow(1 + r / n, n * t);
      const ci = total - p;
      const eay = (Math.pow(1 + r / n, n) - 1) * 100;
      const siCompare = p * r * t;
      const yearsInt = Math.min(15, Math.floor(t));
      let yrHtml = '';
      if (yearsInt >= 1) {
        const rows = [];
        for (let y = 1; y <= yearsInt; y++) {
          const amtY = p * Math.pow(1 + r / n, n * y);
          rows.push(`<tr><td>Year ${y}</td><td>${FC.fmtMoney(amtY - p)}</td><td>${FC.fmtMoney(amtY)}</td></tr>`);
        }
        yrHtml = `<div class="table-responsive mt-2"><table class="table table-sm table-bordered mb-0 small"><thead><tr><th>Year</th><th>Cumulative Interest</th><th>Balance</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
      }
      showToolResult(ws, `CI(${p}, ${(r * 100).toFixed(1)}%, ${rawT} ${unit}, n=${n})`, {
        metrics: [
          { label: 'Maturity Amount', value: FC.fmtMoney(total), highlight: true },
          { label: 'Compound Interest', value: FC.fmtMoney(ci) },
          { label: 'Effective Annual Yield', value: `${eay.toFixed(2)}%` },
          { label: 'Extra vs Simple Int.', value: `+${FC.fmtMoney(ci - siCompare)}` }
        ],
        formula: `A = ${p} × (1 + ${r.toFixed(4)}/${n})^(${n}×${t.toFixed(3)}) = ${total.toFixed(2)}`,
        extraHtml: yrHtml,
        saveHistory: saveToHistory
      }, `Total: ${FC.fmtMoney(total)}`, 'Compound Interest');
    };
    ws.querySelector('#ciCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#ciResetBtn').addEventListener('click', () => renderCompoundInterestTool(ws));
    bindLiveTool(ws, ['#ciP', '#ciR', '#ciT', '#ciUnit', '#ciN'], runCalc);
    runCalc(false);
  }

  // ---- AGE ----
  function renderAgeTool(ws) {
    const todayStr = new Date().toISOString().slice(0, 10);
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-cake2 me-2 text-primary"></i>Age Calculator</h5>
      <p class="small text-muted mb-3">Exact age breakdown in years, months, days, total weeks, hours, and next birthday countdown.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Date of Birth</label><input type="date" class="form-control" id="ageDob" value="1995-05-15"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">As of Date</label><input type="date" class="form-control" id="ageRef" value="${todayStr}"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="ageCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="ageResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const dobVal = ws.querySelector('#ageDob').value;
      const refVal = ws.querySelector('#ageRef').value;
      if (!dobVal || !refVal) return;
      const [dy, dm, dd] = dobVal.split('-').map(Number);
      const [ry, rm, rd] = refVal.split('-').map(Number);
      const dob = new Date(dy, dm - 1, dd);
      const ref = new Date(ry, rm - 1, rd);
      if (Number.isNaN(dob.getTime()) || Number.isNaN(ref.getTime()) || dob > ref) {
        if (saveToHistory) Utils.showToast('Please select a valid Date of Birth before reference date', 'error');
        return;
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

      showToolResult(ws, `Age(${dobVal})`, {
        metrics: [
          { label: 'Exact Age', value: `${years}y ${months}m ${days}d`, highlight: true },
          { label: 'Total Months', value: String(years * 12 + months) },
          { label: 'Total Weeks', value: Math.floor(totalDays / 7).toLocaleString() },
          { label: 'Total Days', value: totalDays.toLocaleString() },
          { label: 'Total Hours', value: (totalDays * 24).toLocaleString() },
          { label: 'Next Birthday', value: daysToNext === 0 ? 'Today!' : `In ${daysToNext} days` }
        ],
        formula: `Born on a ${weekday}. Calculated from ${dobVal} to ${refVal}.`,
        saveHistory: saveToHistory
      }, `${years}y ${months}m ${days}d`, 'Age Calculator');
    };
    ws.querySelector('#ageCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#ageResetBtn').addEventListener('click', () => renderAgeTool(ws));
    bindLiveTool(ws, ['#ageDob', '#ageRef'], runCalc);
    runCalc(false);
  }

  // ---- DATE DIFFERENCE ----
  function renderDateDiffTool(ws) {
    const todayStr = new Date().toISOString().slice(0, 10);
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-calendar-range me-2 text-primary"></i>Date Difference Calculator</h5>
      <p class="small text-muted mb-3">Total calendar days, business weekdays, weekend days, weeks, and hours between two dates.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Start Date</label><input type="date" class="form-control" id="ddStart" value="${todayStr}"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">End Date</label><input type="date" class="form-control" id="ddEnd" value="${todayStr}"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="ddCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="ddResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const sVal = ws.querySelector('#ddStart').value;
      const eVal = ws.querySelector('#ddEnd').value;
      if (!sVal || !eVal) return;
      const [sy, sm, sd] = sVal.split('-').map(Number);
      const [ey, em, ed] = eVal.split('-').map(Number);
      const d1 = new Date(sy, sm - 1, sd);
      const d2 = new Date(ey, em - 1, ed);
      if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return;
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
      showToolResult(ws, `DateDiff(${sVal} to ${eVal})`, {
        metrics: [
          { label: 'Total Days', value: String(days), highlight: true },
          { label: 'Weeks', value: (days / 7).toFixed(2) },
          { label: 'Weekdays (Mon–Fri)', value: String(weekdays) },
          { label: 'Weekend Days', value: String(weekends) },
          { label: 'Total Hours', value: (days * 24).toLocaleString() }
        ],
        formula: `|${eVal} − ${sVal}| = ${days} calendar days`,
        saveHistory: saveToHistory
      }, `${days} days`, 'Date Difference');
    };
    ws.querySelector('#ddCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#ddResetBtn').addEventListener('click', () => renderDateDiffTool(ws));
    bindLiveTool(ws, ['#ddStart', '#ddEnd'], runCalc);
    runCalc(false);
  }

  // ---- UNIT CONVERTER ----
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
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="unitCalcBtn"><i class="bi bi-calculator me-1"></i>Convert</button>
        <button class="btn btn-outline-secondary" id="unitResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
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
    populateUnits();

    const runCalc = (saveToHistory = false) => {
      const cat = catSel.value;
      const val = parseFloat(ws.querySelector('#unitVal').value);
      const from = fromSel.value;
      const to = toSel.value;
      if (Number.isNaN(val)) return;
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
        extraHtml,
        saveHistory: saveToHistory
      }, `${formatted} ${to}`, 'Unit Converter');
    };
    catSel.addEventListener('change', () => { populateUnits(); runCalc(false); });
    ws.querySelector('#unitCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#unitResetBtn').addEventListener('click', () => renderUnitTool(ws));
    bindLiveTool(ws, ['#unitVal', '#unitFrom', '#unitTo'], runCalc);
    runCalc(false);
  }

  // ---- CURRENCY (MANUAL) ----
  function renderCurrencyTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-2"><i class="bi bi-currency-exchange me-2 text-primary"></i>Currency Converter (Manual Exchange Rate)</h5>
      <div class="alert alert-warning py-2 small mb-3">
        <i class="bi bi-info-circle me-1"></i> <strong>Offline Manual Mode:</strong> Enter your own exchange rate below.
      </div>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label small fw-semibold">Amount</label><input type="number" step="any" class="form-control" id="curAmt" value="100"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">From Currency</label><input type="text" class="form-control" id="curFrom" value="USD" maxlength="6"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">To Currency</label><input type="text" class="form-control" id="curTo" value="INR" maxlength="6"></div>
        <div class="col-md-3"><label class="form-label small fw-semibold">Manual Rate (1 From = ? To)</label><input type="number" step="any" class="form-control" id="curRate" value="84.50"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="curCalcBtn"><i class="bi bi-calculator me-1"></i>Convert</button>
        <button class="btn btn-outline-secondary" id="curResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const amt = parseFloat(ws.querySelector('#curAmt').value);
      const rate = parseFloat(ws.querySelector('#curRate').value);
      const from = (ws.querySelector('#curFrom').value.trim().toUpperCase() || 'FROM');
      const to = (ws.querySelector('#curTo').value.trim().toUpperCase() || 'TO');
      if (Number.isNaN(amt) || Number.isNaN(rate) || rate <= 0) return;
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
        formula: `${amt} ${from} × ${rate} = ${res.toFixed(2)} ${to}`,
        extraHtml: tableHtml,
        saveHistory: saveToHistory
      }, `${res.toFixed(2)} ${to}`, 'Currency Converter (Manual)');
    };
    ws.querySelector('#curCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#curResetBtn').addEventListener('click', () => renderCurrencyTool(ws));
    bindLiveTool(ws, ['#curAmt', '#curFrom', '#curTo', '#curRate'], runCalc);
    runCalc(false);
  }

  // ---- TIP ----
  function renderTipTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-cup-hot me-2 text-primary"></i>Tip Calculator</h5>
      <p class="small text-muted mb-3">Calculate tip, grand total, and quick comparison across 10%, 15%, 18%, and 20%.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Bill Amount</label><input type="number" step="any" class="form-control" id="tipBill" value="850"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">Tip (%)</label><input type="number" step="any" class="form-control" id="tipPct" value="15"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="tipCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="tipResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const bill = parseFloat(ws.querySelector('#tipBill').value);
      const pct = parseFloat(ws.querySelector('#tipPct').value);
      if (Number.isNaN(bill) || Number.isNaN(pct) || bill < 0 || pct < 0) return;
      const tip = (bill * pct) / 100;
      const total = bill + tip;
      const presets = [10, 15, 18, 20].map((r) => `<span class="badge bg-secondary-subtle text-secondary p-2">${r}%: Tip ${FC.fmtMoney(bill * r / 100)} / Total ${FC.fmtMoney(bill * (1 + r / 100))}</span>`).join('');
      showToolResult(ws, `Tip(${bill}, ${pct}%)`, {
        metrics: [
          { label: 'Base Bill', value: FC.fmtMoney(bill) },
          { label: `Tip (${pct}%)`, value: FC.fmtMoney(tip) },
          { label: 'Total Bill', value: FC.fmtMoney(total), highlight: true }
        ],
        formula: `Tip = ${bill} × ${pct}% = ${tip.toFixed(2)}; Total = ${total.toFixed(2)}`,
        extraHtml: `<div class="d-flex flex-wrap gap-2 mt-2">${presets}</div>`,
        saveHistory: saveToHistory
      }, `Total: ${FC.fmtMoney(total)}`, 'Tip Calculator');
    };
    ws.querySelector('#tipCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#tipResetBtn').addEventListener('click', () => renderTipTool(ws));
    bindLiveTool(ws, ['#tipBill', '#tipPct'], runCalc);
    runCalc(false);
  }

  // ---- SPLIT BILL ----
  function renderSplitBillTool(ws) {
    const FC = window.SPT.FinanceCharts;
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-people me-2 text-primary"></i>Split Bill Calculator</h5>
      <p class="small text-muted mb-3">Itemized split showing per-person base bill, per-person tip, and per-person total.</p>
      <div class="row g-3">
        <div class="col-md-4"><label class="form-label small fw-semibold">Total Bill</label><input type="number" step="any" class="form-control" id="sbTotal" value="2400"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">Tip (%)</label><input type="number" step="any" class="form-control" id="sbTip" value="10"></div>
        <div class="col-md-4"><label class="form-label small fw-semibold">People</label><input type="number" step="1" class="form-control" id="sbPeople" value="4"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="sbCalcBtn"><i class="bi bi-calculator me-1"></i>Split Bill</button>
        <button class="btn btn-outline-secondary" id="sbResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const bill = parseFloat(ws.querySelector('#sbTotal').value);
      const tip = parseFloat(ws.querySelector('#sbTip').value) || 0;
      const ppl = parseInt(ws.querySelector('#sbPeople').value, 10);
      if (Number.isNaN(bill) || Number.isNaN(ppl) || bill < 0 || ppl < 1) return;
      const tipAmt = (bill * tip) / 100;
      const grand = bill + tipAmt;
      const perPerson = grand / ppl;
      showToolResult(ws, `SplitBill(${bill} + ${tip}% / ${ppl})`, {
        metrics: [
          { label: 'Per Person Total', value: FC.fmtMoney(perPerson), highlight: true },
          { label: 'Per Person Base', value: FC.fmtMoney(bill / ppl) },
          { label: 'Per Person Tip', value: FC.fmtMoney(tipAmt / ppl) },
          { label: 'Grand Total', value: FC.fmtMoney(grand) }
        ],
        formula: `Grand Total = ${bill} + ${tipAmt.toFixed(2)} = ${grand.toFixed(2)}; Divided by ${ppl} = ${perPerson.toFixed(2)} each`,
        saveHistory: saveToHistory
      }, `${FC.fmtMoney(perPerson)} / person`, 'Split Bill');
    };
    ws.querySelector('#sbCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#sbResetBtn').addEventListener('click', () => renderSplitBillTool(ws));
    bindLiveTool(ws, ['#sbTotal', '#sbTip', '#sbPeople'], runCalc);
    runCalc(false);
  }

  // ---- BMI ----
  function renderBmiTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-heart-pulse me-2 text-primary"></i>BMI Calculator</h5>
      <p class="small text-muted mb-3">Body Mass Index, WHO classification, and healthy target weight range for your height.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Weight (kg)</label><input type="number" step="any" class="form-control" id="bmiW" value="70"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">Height (cm)</label><input type="number" step="any" class="form-control" id="bmiH" value="175"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="bmiCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="bmiResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const w = parseFloat(ws.querySelector('#bmiW').value);
      const hCm = parseFloat(ws.querySelector('#bmiH').value);
      if (Number.isNaN(w) || Number.isNaN(hCm) || w <= 0 || hCm <= 0) return;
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
        formula: `BMI = ${w} ÷ (${hM.toFixed(2)})² = ${bmi.toFixed(2)} kg/m²`,
        saveHistory: saveToHistory
      }, `${bmi.toFixed(1)} (${cat})`, 'BMI Calculator');
    };
    ws.querySelector('#bmiCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#bmiResetBtn').addEventListener('click', () => renderBmiTool(ws));
    bindLiveTool(ws, ['#bmiW', '#bmiH'], runCalc);
    runCalc(false);
  }

  // ---- TIME DURATION ----
  function renderTimeDurationTool(ws) {
    ws.innerHTML = `
      <h5 class="fw-bold mb-1"><i class="bi bi-stopwatch me-2 text-primary"></i>Time Duration Calculator</h5>
      <p class="small text-muted mb-3">Calculates hours &amp; minutes, decimal hours (for timesheets), total minutes, and total seconds.</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label small fw-semibold">Start Time</label><input type="time" class="form-control" id="tdStart" value="09:30"></div>
        <div class="col-md-6"><label class="form-label small fw-semibold">End Time</label><input type="time" class="form-control" id="tdEnd" value="17:45"></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary" id="tdCalcBtn"><i class="bi bi-calculator me-1"></i>Calculate</button>
        <button class="btn btn-outline-secondary" id="tdResetBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
      </div>
      <div id="toolResultBox" class="d-none"></div>
    `;
    const runCalc = (saveToHistory = false) => {
      const s = ws.querySelector('#tdStart').value;
      const e = ws.querySelector('#tdEnd').value;
      if (!s || !e) return;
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
        formula: `From ${s} to ${e}${crossedMidnight ? ' (next day)' : ''} = ${diffMin} minutes (${decHours} hours)`,
        saveHistory: saveToHistory
      }, `${hrs}h ${mins}m`, 'Time Duration');
    };
    ws.querySelector('#tdCalcBtn').addEventListener('click', () => runCalc(true));
    ws.querySelector('#tdResetBtn').addEventListener('click', () => renderTimeDurationTool(ws));
    bindLiveTool(ws, ['#tdStart', '#tdEnd'], runCalc);
    runCalc(false);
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
            <p class="text-muted small mb-3">Completed calculations from the Smart Calculator and 22 utility tools appear here.</p>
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
    openToolScreen,
    openToolsHub,
    getHistory: () => historyCache,
    saveCalculation
  };
})();
