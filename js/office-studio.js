/**
 * V-SmartApp by VinnerTECH - Office & Code File Studio (Pro Edition)
 * Microsoft Word-like Editor (sticky toolbar, multi-page PDF export, DOCX import/export),
 * Microsoft Excel-like Editor (formula bar, safe 14-function engine, multi-page 500+ row PDF),
 * and VS Code-like IDE (CodeMirror 5, Activity Bar, Project Tree, Tabs, Sandboxed Preview & Full ZIP Export).
 */
window.SPT = window.SPT || {};

window.SPT.OfficeCodeStudio = (() => {
  'use strict';

  const { DB, Utils, StudioCore } = window.SPT;

  let foldersCache = [];
  let filesCache = [];
  let currentFolderId = 'root';
  let fileSearch = '';
  let fileTypeFilter = 'all';
  let fileSort = 'updated';
  let activeFileId = null;

  // Word Editor State
  let docMeta = { pageSize: 'a4', orientation: 'portrait', lineHeight: '1.65', headerText: '', footerText: '' };
  let docMobFormatOpen = false;
  let docMobDrawerOpen = false;
  let docMobDrawerTab = 'home'; // 'home' | 'insert' | 'layout'
  let docMobViewMode = 'mobile'; // 'mobile' | 'print'

  // Excel Editor State
  let activeSheetIdx = 0;
  let activeCell = { r: 0, c: 0 };
  let selState = { mode: 'cells', r1: 0, c1: 0, r2: 0, c2: 0, rowsSet: new Set(), colsSet: new Set(), anchor: { r: 0, c: 0 } };
  let shUndoStack = [];
  let shRedoStack = [];
  let shAnchorHeader = null;
  let shMultiSelectMode = false;
  let shMobDrawerOpen = false;
  let shMobDrawerTab = 'home'; // 'home' | 'insert' | 'formulas' | 'data' | 'view'
  let internalSheetClipboard = null;
  let shPointerCleanup = null;

  function resetSelection(r = 0, c = 0) {
    activeCell = { r, c };
    selState = { mode: 'cells', r1: r, c1: c, r2: r, c2: c, rowsSet: new Set(), colsSet: new Set(), anchor: { r, c } };
  }

  function isCellSelected(r, c, s = selState) {
    if (!s) return r === activeCell.r && c === activeCell.c;
    if (s.mode === 'rows') return s.rowsSet.has(r);
    if (s.mode === 'cols') return s.colsSet.has(c);
    const minR = Math.min(s.r1, s.r2), maxR = Math.max(s.r1, s.r2);
    const minC = Math.min(s.c1, s.c2), maxC = Math.max(s.c1, s.c2);
    return r >= minR && r <= maxR && c >= minC && c <= maxC;
  }

  function getSelectedBounds(rows, s = selState) {
    const maxRowIdx = Math.max(0, rows.length - 1);
    const maxColIdx = Math.max(0, (rows[0]?.length || 1) - 1);
    if (!s) return { minR: activeCell.r, maxR: activeCell.r, minC: activeCell.c, maxC: activeCell.c };
    if (s.mode === 'rows') {
      const list = Array.from(s.rowsSet).sort((a, b) => a - b);
      if (!list.length) return { minR: activeCell.r, maxR: activeCell.r, minC: 0, maxC: maxColIdx };
      return { minR: list[0], maxR: list[list.length - 1], minC: 0, maxC: maxColIdx };
    }
    if (s.mode === 'cols') {
      const list = Array.from(s.colsSet).sort((a, b) => a - b);
      if (!list.length) return { minR: 0, maxR: maxRowIdx, minC: activeCell.c, maxC: activeCell.c };
      return { minR: 0, maxR: maxRowIdx, minC: list[0], maxC: list[list.length - 1] };
    }
    return {
      minR: Math.max(0, Math.min(s.r1, s.r2)),
      maxR: Math.min(maxRowIdx, Math.max(s.r1, s.r2)),
      minC: Math.max(0, Math.min(s.c1, s.c2)),
      maxC: Math.min(maxColIdx, Math.max(s.c1, s.c2))
    };
  }

  function forEachSelectedCell(rows, fn, s = selState) {
    const colLen = rows[0]?.length || 0;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < colLen; c++) {
        if (isCellSelected(r, c, s)) fn(r, c);
      }
    }
  }

  function extractSelectedRows2D(rows, s = selState) {
    const colLen = rows[0]?.length || 0;
    if (s.mode === 'rows') {
      return Array.from(s.rowsSet).sort((a, b) => a - b).filter((r) => rows[r]).map((r) => [...rows[r]]);
    }
    if (s.mode === 'cols') {
      const cols = Array.from(s.colsSet).sort((a, b) => a - b).filter((c) => c < colLen);
      return rows.map((row) => cols.map((c) => row[c] ?? ''));
    }
    const b = getSelectedBounds(rows, s);
    const out = [];
    for (let r = b.minR; r <= b.maxR; r++) {
      const line = [];
      for (let c = b.minC; c <= b.maxC; c++) line.push(rows[r]?.[c] ?? '');
      out.push(line);
    }
    return out;
  }

  function pasteTabularIntoSheet(sheetRows, startR, startC, payload) {
    const matrix = Array.isArray(payload) ? payload : StudioCore.ClipboardService.parseTabularData(payload || {});
    if (!matrix.length) return { rows: sheetRows, pastedRows: 0, pastedCols: 0 };
    const maxPasteCols = Math.max(1, ...matrix.map((r) => r.length));
    const targetRows = Math.max(sheetRows.length, startR + matrix.length);
    const curCols = Math.max(1, ...sheetRows.map((r) => r.length));
    const targetCols = Math.max(curCols, startC + maxPasteCols);
    const next = sheetRows.map((r) => {
      const copy = [...r];
      while (copy.length < targetCols) copy.push('');
      return copy;
    });
    while (next.length < targetRows) next.push(new Array(targetCols).fill(''));
    for (let i = 0; i < matrix.length; i++) {
      for (let j = 0; j < matrix[i].length; j++) {
        next[startR + i][startC + j] = String(matrix[i][j] ?? '');
      }
    }
    return { rows: next, pastedRows: matrix.length, pastedCols: maxPasteCols };
  }

  // VS Code IDE State
  let ideSidebarOpen = true;
  let ideActivity = 'explorer'; // 'explorer' | 'search' | 'settings'
  let ideBottomTab = 'preview'; // 'preview' | 'console'
  let ideBottomOpen = true;
  let idePreviewMode = 'desktop'; // 'desktop' | 'mobile'
  let ideOpenTabs = [];
  let ideActivePath = 'index.html';
  let ideDirtyPaths = new Set();
  let ideConsoleLogs = [];
  let ideDarkTheme = true;
  let ideFontSize = 13;
  let ideWordWrap = true;
  let cmInstance = null;
  let ideLangOverride = '';
  let ideStdin = '';
  let ideLastResult = null;
  let ideIsRunning = false;

  async function init() {
    await reload();
  }

  async function reload() {
    const [folders, files] = await Promise.all([
      DB.getAll(DB.STORES.WORKSPACE_FOLDERS),
      DB.getAll(DB.STORES.WORKSPACE_FILES)
    ]);
    foldersCache = folders || [];
    filesCache = files || [];
  }

  function colLabel(idx) {
    let s = '';
    let n = idx;
    while (n >= 0) {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    }
    return s;
  }

  function parseCellRef(ref) {
    const m = String(ref || '').trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
    if (!m) return null;
    let col = 0;
    for (let i = 0; i < m[1].length; i++) col = col * 26 + (m[1].charCodeAt(i) - 64);
    return { row: Number(m[2]) - 1, col: col - 1 };
  }

  function expandRange(rangeStr, rows) {
    const parts = String(rangeStr || '').trim().split(':');
    if (parts.length === 1) {
      const p = parseCellRef(parts[0]);
      if (!p) return [rangeStr.trim()];
      return [rows[p.row]?.[p.col] ?? ''];
    }
    const a = parseCellRef(parts[0]);
    const b = parseCellRef(parts[1]);
    if (!a || !b) return [];
    const vals = [];
    for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
      for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
        vals.push(rows[r]?.[c] ?? '');
      }
    }
    return vals;
  }

  function splitFormulaArgs(argStr) {
    const args = [];
    let cur = '';
    let inQuotes = false;
    let depth = 0;
    for (const ch of argStr) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === '(') depth++;
      else if (!inQuotes && ch === ')') depth--;
      if (ch === ',' && !inQuotes && depth === 0) {
        args.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim() !== '') args.push(cur.trim());
    return args;
  }

  function matchesCriteria(cellVal, critRaw) {
    const c = String(critRaw || '').trim().replace(/^"|"$/g, '');
    const m = c.match(/^(>=|<=|!=|<>|>|<|=)?(.*)$/);
    const op = m[1] || '=';
    const rhs = m[2].trim();
    const numCell = Number(cellVal);
    const numRhs = Number(rhs);
    if (Number.isFinite(numCell) && Number.isFinite(numRhs) && rhs !== '') {
      if (op === '>') return numCell > numRhs;
      if (op === '<') return numCell < numRhs;
      if (op === '>=') return numCell >= numRhs;
      if (op === '<=') return numCell <= numRhs;
      if (op === '!=' || op === '<>') return numCell !== numRhs;
      return numCell === numRhs;
    }
    const sCell = String(cellVal ?? '').trim().toLowerCase();
    const sRhs = rhs.toLowerCase();
    if (op === '!=' || op === '<>') return sCell !== sRhs;
    return sCell === sRhs;
  }

  // Safe Spreadsheet Formula Engine (14+ Functions, NO eval(), circular-ref safe)
  function evaluateFormula(raw, rows, visited = new Set(), cellKey = '') {
    const s = String(raw ?? '');
    if (!s.startsWith('=')) return s;
    if (cellKey && visited.has(cellKey)) return '#CIRCULAR!';
    const nextVisited = new Set(visited);
    if (cellKey) nextVisited.add(cellKey);

    const resolveVal = (tok) => {
      const t = String(tok || '').trim();
      if (/^".*"$/.test(t)) return t.slice(1, -1);
      const ref = parseCellRef(t);
      if (ref) {
        const rk = `${ref.row},${ref.col}`;
        const v = rows[ref.row]?.[ref.col] ?? '';
        return String(v).startsWith('=') ? evaluateFormula(v, rows, nextVisited, rk) : v;
      }
      return t;
    };

    const evalCondition = (cond) => {
      const m = cond.match(/^(.+?)(>=|<=|!=|<>|>|<|=)(.+)$/);
      if (!m) return Boolean(resolveVal(cond));
      const l = resolveVal(m[1]);
      const r = resolveVal(m[3]);
      const nl = Number(l);
      const nr = Number(r);
      const useNum = Number.isFinite(nl) && Number.isFinite(nr) && String(l).trim() !== '' && String(r).trim() !== '';
      const op = m[2];
      if (op === '>') return useNum ? nl > nr : String(l) > String(r);
      if (op === '<') return useNum ? nl < nr : String(l) < String(r);
      if (op === '>=') return useNum ? nl >= nr : String(l) >= String(r);
      if (op === '<=') return useNum ? nl <= nr : String(l) <= String(r);
      if (op === '!=' || op === '<>') return useNum ? nl !== nr : String(l) !== String(r);
      return useNum ? nl === nr : String(l).toLowerCase() === String(r).toLowerCase();
    };

    const expr = s.slice(1).trim();
    if (parseCellRef(expr)) return String(resolveVal(expr));
    const fnMatch = expr.match(/^([A-Z]+)\((.*)\)$/i);
    if (fnMatch) {
      const fn = fnMatch[1].toUpperCase();
      const rawArgs = splitFormulaArgs(fnMatch[2]);

      const extractNums = (argList) => {
        const cleanNums = [];
        let nonEmpty = 0;
        for (const a of argList) {
          const items = a.includes(':') ? expandRange(a, rows) : [resolveVal(a)];
          for (let item of items) {
            if (String(item).startsWith('=')) item = evaluateFormula(item, rows, nextVisited);
            const str = String(item ?? '').trim();
            if (str !== '') {
              nonEmpty++;
              const n = Number(str);
              if (Number.isFinite(n)) cleanNums.push(n);
            }
          }
        }
        return { cleanNums, nonEmpty };
      };

      if (fn === 'SUM') return String(extractNums(rawArgs).cleanNums.reduce((a, b) => a + b, 0));
      if (fn === 'AVERAGE' || fn === 'AVG') {
        const { cleanNums } = extractNums(rawArgs);
        return cleanNums.length ? String(Number((cleanNums.reduce((a, b) => a + b, 0) / cleanNums.length).toFixed(4))) : '0';
      }
      if (fn === 'MIN') {
        const { cleanNums } = extractNums(rawArgs);
        return cleanNums.length ? String(Math.min(...cleanNums)) : '0';
      }
      if (fn === 'MAX') {
        const { cleanNums } = extractNums(rawArgs);
        return cleanNums.length ? String(Math.max(...cleanNums)) : '0';
      }
      if (fn === 'COUNT') return String(extractNums(rawArgs).cleanNums.length);
      if (fn === 'COUNTA') return String(extractNums(rawArgs).nonEmpty);
      if (fn === 'ABS') return String(Math.abs(Number(resolveVal(rawArgs[0])) || 0));
      if (fn === 'ROUND') {
        const val = Number(resolveVal(rawArgs[0])) || 0;
        const dec = Math.max(0, Math.min(8, Number(resolveVal(rawArgs[1])) || 0));
        return String(Number(val.toFixed(dec)));
      }
      if (fn === 'CONCAT') return rawArgs.map((a) => String(resolveVal(a) ?? '')).join('');
      if (fn === 'IF') {
        const cond = evalCondition(rawArgs[0] || '');
        return String(resolveVal(cond ? (rawArgs[1] || '') : (rawArgs[2] || '')));
      }
      if (fn === 'AND') return rawArgs.every((a) => evalCondition(a)) ? 'TRUE' : 'FALSE';
      if (fn === 'OR') return rawArgs.some((a) => evalCondition(a)) ? 'TRUE' : 'FALSE';
      if (fn === 'COUNTIF') {
        const rangeVals = expandRange(rawArgs[0] || '', rows);
        const crit = rawArgs[1] || '';
        return String(rangeVals.filter((v) => matchesCriteria(String(v).startsWith('=') ? evaluateFormula(v, rows, nextVisited) : v, crit)).length);
      }
      if (fn === 'SUMIF') {
        const condVals = expandRange(rawArgs[0] || '', rows);
        const crit = rawArgs[1] || '';
        const sumVals = rawArgs[2] ? expandRange(rawArgs[2], rows) : condVals;
        let total = 0;
        condVals.forEach((v, idx) => {
          const cv = String(v).startsWith('=') ? evaluateFormula(v, rows, nextVisited) : v;
          if (matchesCriteria(cv, crit)) {
            const sv = sumVals[idx];
            const n = Number(String(sv).startsWith('=') ? evaluateFormula(sv, rows, nextVisited) : sv);
            if (Number.isFinite(n)) total += n;
          }
        });
        return String(total);
      }
      return '#UNSUPPORTED!';
    }

    const arith = expr.match(/^([A-Z]+\d+|\d+(?:\.\d+)?)\s*([+\-*/])\s*([A-Z]+\d+|\d+(?:\.\d+)?)$/i);
    if (arith) {
      const left = Number(resolveVal(arith[1]));
      const right = Number(resolveVal(arith[3]));
      if (!Number.isFinite(left) || !Number.isFinite(right)) return '#VALUE!';
      if (arith[2] === '+') return String(left + right);
      if (arith[2] === '-') return String(left - right);
      if (arith[2] === '*') return String(left * right);
      if (arith[2] === '/') return right === 0 ? '#DIV/0!' : String(Number((left / right).toFixed(4)));
    }
    return '#UNSUPPORTED!';
  }

  async function saveFileRecord(fileRec) {
    fileRec.updatedAt = Date.now();
    fileRec.size = new Blob([typeof fileRec.content === 'string' ? fileRec.content : JSON.stringify(fileRec.content)]).size;
    await DB.put(DB.STORES.WORKSPACE_FILES, fileRec);
    const idx = filesCache.findIndex((f) => f.id === fileRec.id);
    if (idx >= 0) filesCache[idx] = fileRec;
    else filesCache.unshift(fileRec);
  }

  function getFileIcon(type) {
    const map = {
      docx: 'bi-file-earmark-word-fill text-primary',
      xlsx: 'bi-file-earmark-spreadsheet-fill text-success',
      csv: 'bi-filetype-csv text-success',
      project: 'bi-folder-symlink-fill text-warning',
      web: 'bi-code-square text-warning',
      html: 'bi-filetype-html text-danger',
      css: 'bi-filetype-css text-info',
      js: 'bi-filetype-js text-warning',
      json: 'bi-filetype-json text-secondary',
      md: 'bi-filetype-md text-primary',
      sql: 'bi-database text-info',
      php: 'bi-filetype-php text-primary',
      txt: 'bi-file-earmark-text text-secondary'
    };
    return map[type] || 'bi-file-earmark text-secondary';
  }

  function renderView() {
    const container = document.getElementById('view-office-studio');
    if (!container) return;

    if (activeFileId) {
      const file = filesCache.find((f) => f.id === activeFileId);
      if (file) {
        if (file.type === 'docx') renderDocxEditor(container, file);
        else if (file.type === 'xlsx' || file.type === 'csv') renderSheetEditor(container, file);
        else renderCodeEditor(container, file);
        return;
      }
      activeFileId = null;
    }

    renderExplorer(container);
  }

  // ==================== 1. UNIFIED MY FILES EXPLORER ====================
  function renderExplorer(container) {
    const subFolders = foldersCache.filter((d) => (d.parentId || 'root') === currentFolderId);
    const q = fileSearch.toLowerCase().trim();
    const list = filesCache
      .filter((f) => {
        if (!q && (f.folderId || 'root') !== currentFolderId) return false;
        if (q && !f.name.toLowerCase().includes(q)) return false;
        if (fileTypeFilter !== 'all' && f.type !== fileTypeFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (fileSort === 'name') return a.name.localeCompare(b.name);
        if (fileSort === 'type') return a.type.localeCompare(b.type);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });

    const curFolder = foldersCache.find((d) => d.id === currentFolderId);

    container.innerHTML = `
      <div class="spt-card p-3 p-md-4 mb-3 spt-studio-hero" style="background: linear-gradient(135deg, #1e293b 0%, #334155 55%, #0ea5e9 100%);">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div>
            <h5 class="fw-bold mb-0"><i class="bi bi-folder2-open me-2"></i>Office &amp; Code File Studio</h5>
            <small class="opacity-75">Microsoft Word-like Editor, Excel-like Grid, VS Code-like IDE &amp; Project Manager</small>
          </div>
          <span class="badge bg-light text-dark fw-semibold">${filesCache.length} Files / Projects</span>
        </div>
        <div class="d-flex flex-wrap gap-2 mt-2">
          <button type="button" class="btn btn-sm btn-warning fw-bold text-dark" id="osOpenCompilerBtn"><i class="bi bi-terminal-fill me-1"></i>Code Compiler (15 Langs)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewDocxBtn"><i class="bi bi-file-earmark-word text-primary me-1"></i>New Word (.docx)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewXlsxBtn"><i class="bi bi-file-earmark-spreadsheet text-success me-1"></i>New Excel (.xlsx)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewWebBtn"><i class="bi bi-code-square text-warning me-1"></i>New Web Project</button>
          <button type="button" class="btn btn-sm btn-outline-light" id="osNewTxtBtn"><i class="bi bi-file-earmark-plus me-1"></i>New Code File</button>
          <button type="button" class="btn btn-sm btn-outline-light" id="osNewFolderBtn"><i class="bi bi-folder-plus me-1"></i>Folder</button>
          <label class="btn btn-sm btn-outline-light mb-0" style="cursor:pointer;">
            <i class="bi bi-upload me-1"></i>Import File
            <input type="file" id="osImportFile" accept=".docx,.xlsx,.csv,.html,.htm,.css,.js,.ts,.py,.c,.cpp,.cs,.java,.php,.go,.json,.md,.sql,.xml,.txt" hidden>
          </label>
          ${typeof window.showOpenFilePicker === 'function' ? '<button type="button" class="btn btn-sm btn-outline-light" id="osDeviceOpenBtn"><i class="bi bi-hdd me-1"></i>Open from Device</button>' : ''}
        </div>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-4 d-flex align-items-center gap-2">
            ${currentFolderId !== 'root' ? '<button type="button" class="btn btn-sm btn-outline-secondary" id="osUpFolderBtn"><i class="bi bi-arrow-up"></i></button>' : ''}
            <span class="fw-semibold small"><i class="bi bi-folder-fill text-warning me-1"></i>${curFolder ? Utils.escapeHtml(curFolder.name) : 'My Workspace'}</span>
          </div>
          <div class="col-12 col-sm-5 col-md-4"><input type="search" class="form-control form-control-sm" id="osSearchInp" placeholder="Search files..." value="${Utils.escapeHtml(fileSearch)}"></div>
          <div class="col-6 col-sm-3 col-md-2">
            <select class="form-select form-select-sm" id="osTypeFilterSel">
              <option value="all" ${fileTypeFilter === 'all' ? 'selected' : ''}>All Types</option>
              <option value="docx" ${fileTypeFilter === 'docx' ? 'selected' : ''}>Word (.docx)</option>
              <option value="xlsx" ${fileTypeFilter === 'xlsx' ? 'selected' : ''}>Excel (.xlsx)</option>
              <option value="project" ${fileTypeFilter === 'project' ? 'selected' : ''}>Web Projects</option>
            </select>
          </div>
          <div class="col-6 col-sm-4 col-md-2">
            <select class="form-select form-select-sm" id="osSortSel">
              <option value="updated" ${fileSort === 'updated' ? 'selected' : ''}>Recent First</option>
              <option value="name" ${fileSort === 'name' ? 'selected' : ''}>Name (A–Z)</option>
              <option value="type" ${fileSort === 'type' ? 'selected' : ''}>File Type</option>
            </select>
          </div>
        </div>
      </div>

      ${subFolders.length ? `
        <div class="row g-2 mb-3">
          ${subFolders.map((d) => `
            <div class="col-6 col-md-3">
              <div class="spt-card spt-card-hover p-2 d-flex align-items-center justify-content-between gap-2" data-osfolder="${d.id}" role="button">
                <span class="text-truncate small fw-semibold"><i class="bi bi-folder-fill text-warning me-1"></i>${Utils.escapeHtml(d.name)}</span>
                <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" data-osdelfolder="${d.id}">×</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div class="spt-card overflow-hidden">
        ${list.length === 0 ? `
          <div class="spt-empty-state py-5">
            <i class="bi bi-folder2-open"></i>
            <h6 class="fw-bold">No Files in This Folder</h6>
            <p class="small text-muted mb-0">Create a Word document, Excel workbook, Web project, or import an existing file above.</p>
          </div>
        ` : `
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light">
                <tr><th>Name</th><th>Type</th><th class="d-none d-sm-table-cell">Size</th><th class="d-none d-md-table-cell">Modified</th><th class="text-end">Actions</th></tr>
              </thead>
              <tbody>
                ${list.map((f) => `
                  <tr>
                    <td>
                      <button type="button" class="btn btn-link text-decoration-none p-0 fw-semibold text-start" data-osopen="${f.id}">
                        <i class="bi ${getFileIcon(f.type)} me-2"></i>${Utils.escapeHtml(f.name)}
                      </button>
                    </td>
                    <td><span class="badge bg-secondary-subtle text-secondary text-uppercase">${Utils.escapeHtml(f.type)}</span></td>
                    <td class="d-none d-sm-table-cell small text-muted">${Utils.formatBytes(f.size || 0)}</td>
                    <td class="d-none d-md-table-cell small text-muted">${Utils.formatDateTime(f.updatedAt)}</td>
                    <td class="text-end">
                      <div class="d-inline-flex gap-1">
                        <button type="button" class="btn btn-sm btn-outline-primary" data-osopen="${f.id}" title="Open"><i class="bi bi-pencil-square"></i></button>
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-osren="${f.id}" title="Rename"><i class="bi bi-input-cursor-text"></i></button>
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-osdup="${f.id}" title="Duplicate"><i class="bi bi-files"></i></button>
                        <button type="button" class="btn btn-sm btn-outline-danger" data-osdel="${f.id}" title="Delete"><i class="bi bi-trash"></i></button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    bindExplorerEvents(container);
  }

  function bindExplorerEvents(container) {
    const createAndOpen = async (name, type, content) => {
      const rec = {
        id: Utils.generateId('wsf'),
        folderId: currentFolderId,
        name,
        type,
        content,
        size: 0,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await saveFileRecord(rec);
      activeFileId = rec.id;
      activeSheetIdx = 0;
      if (type === 'project') {
        ideOpenTabs = ['index.html', 'css/style.css', 'js/script.js'];
        ideActivePath = 'index.html';
      }
      renderView();
    };

    container.querySelector('#osNewDocxBtn')?.addEventListener('click', () => {
      const name = window.prompt('Document name:', 'Untitled Document.docx');
      if (name && name.trim()) createAndOpen(name.trim(), 'docx', '<h1>Document Title</h1><p>Start typing your Word document here...</p>');
    });
    container.querySelector('#osNewXlsxBtn')?.addEventListener('click', () => {
      const name = window.prompt('Workbook name:', 'Spreadsheet.xlsx');
      if (name && name.trim()) {
        const defaultBook = { sheets: [{ name: 'Sheet1', rows: [['Item', 'Qty', 'Price', 'Total'], ['Product A', '2', '100', '=B2*C2'], ['Product B', '5', '60', '=B3*C3'], ['', '', 'Sum:', '=SUM(D2:D3)']] }] };
        createAndOpen(name.trim(), 'xlsx', JSON.stringify(defaultBook));
      }
    });
    container.querySelector('#osNewWebBtn')?.addEventListener('click', () => {
      const name = window.prompt('Project Folder Name:', 'My Website');
      if (name && name.trim()) {
        const proj = {
          files: {
            'index.html': '<!doctype html>\n<html>\n<head>\n  <meta charset="utf-8">\n  <link rel="stylesheet" href="css/style.css">\n</head>\n<body>\n  <div class="card">\n    <h2>Hello V-SmartApp IDE</h2>\n    <button id="btn">Click Me</button>\n    <p id="out"></p>\n  </div>\n  <script src="js/script.js"></script>\n</body>\n</html>',
            'css/style.css': 'body { font-family: system-ui; padding: 24px; background: #f8fafc; }\n.card { background: #fff; padding: 20px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); }\nbutton { background: #4f46e5; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; cursor: pointer; }',
            'js/script.js': 'document.getElementById("btn")?.addEventListener("click", () => {\n  console.log("Button clicked in sandbox!");\n  document.getElementById("out").textContent = "Working!";\n});',
            'README.md': `# ${name.trim()}\nCreated in V-SmartApp Office & Code Studio.`
          }
        };
        createAndOpen(name.trim(), 'project', JSON.stringify(proj));
      }
    });
    container.querySelector('#osOpenCompilerBtn')?.addEventListener('click', () => openCompilerPlayground());

    container.querySelector('#osNewTxtBtn')?.addEventListener('click', () => {
      const name = window.prompt('Filename (.py, .c, .cpp, .cs, .java, .go, .js, .ts, .php, .sql, .html, .json, .md):', 'main.py');
      if (!name || !name.trim()) return;
      const ext = (name.trim().split('.').pop() || 'txt').toLowerCase();
      const langDef = window.SPT.LanguageRegistry?.detectFromFilename(name.trim());
      const firstTpl = langDef ? Object.values(langDef.templates || {})[0] || '' : '';
      const type = ['html', 'css', 'js', 'ts', 'py', 'c', 'cpp', 'cs', 'java', 'php', 'go', 'json', 'md', 'sql', 'xml', 'txt'].includes(ext) ? ext : 'txt';
      ideBottomTab = ['html', 'css', 'md'].includes(type) ? 'preview' : 'output';
      createAndOpen(name.trim(), type, firstTpl);
    });

    container.querySelector('#osNewFolderBtn')?.addEventListener('click', async () => {
      const name = window.prompt('Folder name:');
      if (!name || !name.trim()) return;
      const folder = { id: Utils.generateId('wsdir'), parentId: currentFolderId, name: name.trim(), createdAt: Date.now() };
      await DB.put(DB.STORES.WORKSPACE_FOLDERS, folder);
      foldersCache.push(folder);
      renderView();
    });

    const handleImportedFile = async (file) => {
      const ext = (file.name.split('.').pop() || 'txt').toLowerCase();
      if (ext === 'docx') {
        const mammoth = await StudioCore.loadMammoth();
        const res = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
        if (res.messages?.length) Utils.showToast(`DOCX imported (${res.messages.length} warning(s))`, 'info');
        await createAndOpen(file.name, 'docx', res.value || '<p></p>');
      } else if (ext === 'xlsx' || ext === 'csv') {
        const XLSX = await StudioCore.loadXLSX();
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const sheets = wb.SheetNames.map((n) => ({
          name: n,
          rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }).map((r) => r.map((c) => String(c ?? '')))
        }));
        await createAndOpen(file.name, ext, JSON.stringify({ sheets }));
      } else {
        const text = await file.text();
        const type = ['html', 'htm', 'css', 'js', 'json', 'md', 'sql', 'php', 'xml', 'txt'].includes(ext) ? (ext === 'htm' ? 'html' : ext) : 'txt';
        await createAndOpen(file.name, type, text);
      }
    };

    container.querySelector('#osImportFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) {
        try { await handleImportedFile(f); } catch (err) { Utils.showToast(err.message, 'danger'); }
      }
    });
    container.querySelector('#osDeviceOpenBtn')?.addEventListener('click', async () => {
      try {
        const [handle] = await window.showOpenFilePicker();
        await handleImportedFile(await handle.getFile());
      } catch (_) {}
    });

    container.querySelector('#osUpFolderBtn')?.addEventListener('click', () => {
      const cur = foldersCache.find((d) => d.id === currentFolderId);
      currentFolderId = cur?.parentId || 'root';
      renderView();
    });
    container.querySelector('#osSearchInp')?.addEventListener('input', (e) => { fileSearch = e.target.value; renderView(); });
    container.querySelector('#osTypeFilterSel')?.addEventListener('change', (e) => { fileTypeFilter = e.target.value; renderView(); });
    container.querySelector('#osSortSel')?.addEventListener('change', (e) => { fileSort = e.target.value; renderView(); });

    container.querySelectorAll('[data-osfolder]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-osdelfolder]')) return;
        currentFolderId = el.getAttribute('data-osfolder');
        renderView();
      });
    });
    container.querySelectorAll('[data-osdelfolder]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.getAttribute('data-osdelfolder');
        await DB.remove(DB.STORES.WORKSPACE_FOLDERS, id);
        foldersCache = foldersCache.filter((d) => d.id !== id);
        renderView();
      });
    });
    container.querySelectorAll('[data-osopen]').forEach((b) => {
      b.addEventListener('click', () => {
        activeFileId = b.getAttribute('data-osopen');
        activeSheetIdx = 0;
        const f = filesCache.find((x) => x.id === activeFileId);
        if (f && f.type === 'project') {
          try {
            const p = JSON.parse(f.content);
            const keys = Object.keys(p.files || {});
            ideOpenTabs = keys.slice(0, 4);
            ideActivePath = keys[0] || '';
          } catch (_) {}
        }
        renderView();
      });
    });
    container.querySelectorAll('[data-osren]').forEach((b) => {
      b.addEventListener('click', async () => {
        const f = filesCache.find((x) => x.id === b.getAttribute('data-osren'));
        if (!f) return;
        const name = window.prompt('Rename file:', f.name);
        if (name && name.trim()) { f.name = name.trim(); await saveFileRecord(f); renderView(); }
      });
    });
    container.querySelectorAll('[data-osdup]').forEach((b) => {
      b.addEventListener('click', async () => {
        const f = filesCache.find((x) => x.id === b.getAttribute('data-osdup'));
        if (!f) return;
        const copy = { ...f, id: Utils.generateId('wsf'), name: `Copy of ${f.name}`, createdAt: Date.now() };
        await saveFileRecord(copy);
        renderView();
      });
    });
    container.querySelectorAll('[data-osdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-osdel');
        await DB.remove(DB.STORES.WORKSPACE_FILES, id);
        filesCache = filesCache.filter((x) => x.id !== id);
        renderView();
      });
    });
  }

  // ==================== 2. MICROSOFT WORD-LIKE EDITOR (STICKY TOOLBAR + MULTI-PAGE PDF) ====================
  function renderDocxEditor(container, file) {
    const pageMaxW = docMeta.pageSize === 'a5' ? '580px' : (docMeta.orientation === 'landscape' ? '1040px' : '794px');

    container.innerHTML = `
      <div class="spt-office-viewport">
        <div class="spt-office-fixed-top no-print">
          <!-- Microsoft 365 Word Android Top File Bar -->
          <div class="d-flex align-items-center justify-content-between gap-1 px-2 py-2 border-bottom spt-ms365-word-hdr">
            <div class="d-flex align-items-center gap-1 flex-grow-1 min-w-0">
              <button type="button" class="btn btn-sm flex-shrink-0" id="docBackBtn" title="Back to Files"><i class="bi bi-arrow-left"></i><span class="d-none d-sm-inline ms-1">Files</span></button>
              <button type="button" class="btn btn-sm btn-light text-primary fw-bold rounded-pill px-2 flex-shrink-0" id="docSaveBtn" title="Save Document"><i class="bi bi-check-lg"></i><span class="d-none d-sm-inline ms-1">Save</span></button>
              <span class="fw-bold text-truncate ms-1 min-w-0">${Utils.escapeHtml(file.name)}</span>
              <span class="badge bg-white bg-opacity-25 text-white d-none d-sm-inline flex-shrink-0" id="docSaveState">Saved</span>
            </div>
            <div class="d-flex align-items-center gap-1 flex-shrink-0">
              <button type="button" class="btn btn-sm d-md-none ${docMobViewMode === 'print' ? 'bg-white text-primary' : ''}" id="docMobViewBtn" title="Toggle Mobile / Print View"><i class="bi ${docMobViewMode === 'print' ? 'bi-file-earmark-text' : 'bi-phone'}"></i></button>
              <button type="button" class="btn btn-sm d-md-none" id="docTopFindBtn" title="Find & Replace"><i class="bi bi-search"></i></button>
              <button type="button" class="btn btn-sm d-md-none" id="docTopUndoBtn" title="Undo"><i class="bi bi-arrow-counterclockwise"></i></button>
              <select class="form-select form-select-sm d-none d-md-block" id="docPageSize" style="width:auto;" title="Page Size">
                <option value="a4" ${docMeta.pageSize === 'a4' ? 'selected' : ''}>A4</option>
                <option value="letter" ${docMeta.pageSize === 'letter' ? 'selected' : ''}>Letter</option>
                <option value="a5" ${docMeta.pageSize === 'a5' ? 'selected' : ''}>A5</option>
              </select>
              <select class="form-select form-select-sm d-none d-md-block" id="docOrient" style="width:auto;" title="Orientation">
                <option value="portrait" ${docMeta.orientation === 'portrait' ? 'selected' : ''}>Portrait</option>
                <option value="landscape" ${docMeta.orientation === 'landscape' ? 'selected' : ''}>Landscape</option>
              </select>
              <button type="button" class="btn btn-sm d-none d-md-inline-flex" id="docExpDocxBtn">.DOCX</button>
              <button type="button" class="btn btn-sm btn-danger d-none d-md-inline-flex" id="docExpPdfBtn"><i class="bi bi-file-earmark-pdf me-1"></i>PDF</button>
              <button type="button" class="btn btn-sm d-none d-md-inline-flex" id="docPrintBtn" title="Print Preview"><i class="bi bi-printer"></i></button>
              <div class="dropdown d-md-none">
                <button class="btn btn-sm" type="button" data-bs-toggle="dropdown" aria-expanded="false" title="Export & Page Setup"><i class="bi bi-three-dots-vertical"></i></button>
                <ul class="dropdown-menu dropdown-menu-end">
                  <li><button class="dropdown-item" type="button" id="docMenuPdf"><i class="bi bi-file-earmark-pdf text-danger me-2"></i>Export Multi-Page PDF</button></li>
                  <li><button class="dropdown-item" type="button" id="docMenuDocx"><i class="bi bi-file-earmark-word text-primary me-2"></i>Download .DOCX</button></li>
                  <li><button class="dropdown-item" type="button" id="docMenuPrint"><i class="bi bi-printer me-2"></i>Print / Preview</button></li>
                  <li><button class="dropdown-item" type="button" id="docMenuHdrFtr"><i class="bi bi-layout-text-window me-2"></i>Header &amp; Footer</button></li>
                  <li><button class="dropdown-item" type="button" id="docMenuRedo"><i class="bi bi-arrow-clockwise me-2"></i>Redo</button></li>
                </ul>
              </div>
            </div>
          </div>

          <!-- Desktop Always-Visible Formatting Toolbar (Toggleable via Aa on Mobile) -->
          <div class="spt-doc-toolbar-scroll ${docMobFormatOpen ? 'd-flex' : 'd-none d-md-flex'}" id="docToolbar">
            <select class="form-select form-select-sm" id="docFontFamily" style="width:auto;" title="Font Family">
              <option value="Georgia, serif">Georgia</option>
              <option value="Calibri, 'Segoe UI', sans-serif">Calibri / Segoe</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="'Times New Roman', serif">Times New Roman</option>
              <option value="Verdana, sans-serif">Verdana</option>
              <option value="'Courier New', monospace">Courier New</option>
            </select>
            <select class="form-select form-select-sm" id="docFontSize" style="width:auto;" title="Font Size">
              <option value="3">12pt (Normal)</option><option value="1">8pt</option><option value="2">10pt</option><option value="4">14pt</option><option value="5">18pt</option><option value="6">24pt</option><option value="7">36pt</option>
            </select>
            <select class="form-select form-select-sm" id="docLineSpacing" style="width:auto;" title="Line Spacing">
              <option value="1.15" ${docMeta.lineHeight === '1.15' ? 'selected' : ''}>1.15×</option>
              <option value="1.0" ${docMeta.lineHeight === '1.0' ? 'selected' : ''}>1.0×</option>
              <option value="1.5" ${docMeta.lineHeight === '1.5' ? 'selected' : ''}>1.5×</option>
              <option value="1.65" ${docMeta.lineHeight === '1.65' ? 'selected' : ''}>1.65×</option>
              <option value="2.0" ${docMeta.lineHeight === '2.0' ? 'selected' : ''}>2.0×</option>
            </select>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="bold" title="Bold"><i class="bi bi-type-bold"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="italic" title="Italic"><i class="bi bi-type-italic"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="underline" title="Underline"><i class="bi bi-type-underline"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="strikeThrough" title="Strike"><i class="bi bi-type-strikethrough"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="superscript" title="Superscript">x²</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="subscript" title="Subscript">x₂</button>
            <input type="color" id="docForeColor" value="#1e293b" title="Text Color" style="width:28px;height:28px;border:0;padding:0;background:transparent;">
            <input type="color" id="docHiliteColor" value="#fef08a" title="Highlight Color" style="width:28px;height:28px;border:0;padding:0;background:transparent;">
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="removeFormat" title="Clear Formatting"><i class="bi bi-eraser"></i></button>
            <span class="vr mx-1"></span>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="formatBlock" data-val="H1">H1</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="formatBlock" data-val="H2">H2</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="formatBlock" data-val="H3">H3</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="formatBlock" data-val="P">P</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="formatBlock" data-val="BLOCKQUOTE" title="Quote"><i class="bi bi-quote"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="justifyLeft" title="Align Left"><i class="bi bi-text-left"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="justifyCenter" title="Center"><i class="bi bi-text-center"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="justifyRight" title="Align Right"><i class="bi bi-text-right"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="justifyFull" title="Justify"><i class="bi bi-justify"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="indent" title="Indent"><i class="bi bi-text-indent-left"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="outdent" title="Outdent"><i class="bi bi-text-indent-right"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="insertUnorderedList" title="Bullets"><i class="bi bi-list-ul"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="insertOrderedList" title="Numbers"><i class="bi bi-list-ol"></i></button>
            <span class="vr mx-1"></span>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docTableBtn" title="Insert Table"><i class="bi bi-table"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docLinkBtn" title="Insert Link"><i class="bi bi-link-45deg"></i></button>
            <label class="btn btn-sm btn-outline-secondary mb-0" title="Insert Image"><i class="bi bi-image"></i><input type="file" id="docImgInp" accept="image/*" hidden></label>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docBreakBtn" title="Insert Page Break"><i class="bi bi-file-break"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="insertHorizontalRule" title="Horizontal Line">—</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docDateBtn" title="Insert Date/Time"><i class="bi bi-calendar-date"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docHdrFtrBtn" title="Header & Footer"><i class="bi bi-layout-text-window"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docFindBtn" title="Find & Replace"><i class="bi bi-search"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="selectAll" title="Select All"><i class="bi bi-check2-all"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="undo" title="Undo"><i class="bi bi-arrow-counterclockwise"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="redo" title="Redo"><i class="bi bi-arrow-clockwise"></i></button>
          </div>
        </div>

        <!-- Independently Scrollable Document Canvas -->
        <div class="spt-office-scroll-body">
          <div class="spt-doc-page-canvas p-3 p-md-5 mb-2" style="max-width:${docMobViewMode === 'mobile' ? '100%' : pageMaxW};">
            ${docMeta.headerText ? `<div class="small text-muted border-bottom pb-1 mb-3">${Utils.escapeHtml(docMeta.headerText)}</div>` : ''}
            <div id="docSurface" contenteditable="true" spellcheck="true" style="outline:none;min-height:660px;line-height:${docMeta.lineHeight};">${file.content || '<p></p>'}</div>
            ${docMeta.footerText ? `<div class="small text-muted border-top pt-1 mt-3">${Utils.escapeHtml(docMeta.footerText)}</div>` : ''}
          </div>
          <div class="d-flex justify-content-between align-items-center small text-muted px-2 pb-2 no-print" style="max-width:${pageMaxW};margin:0 auto;">
            <span id="docCounts">0 words • 0 chars</span>
            <span>${docMeta.pageSize.toUpperCase()} • ${docMeta.orientation}</span>
          </div>
        </div>

        <!-- Microsoft 365 Word Android Expandable Bottom Ribbon Drawer -->
        ${docMobDrawerOpen ? `
          <div class="spt-ms365-drawer d-md-none no-print">
            <div class="spt-ms365-drawer-tabs">
              <button type="button" class="${docMobDrawerTab === 'home' ? 'active-word' : ''}" data-docdtab="home">Home</button>
              <button type="button" class="${docMobDrawerTab === 'insert' ? 'active-word' : ''}" data-docdtab="insert">Insert</button>
              <button type="button" class="${docMobDrawerTab === 'layout' ? 'active-word' : ''}" data-docdtab="layout">Layout</button>
              <button type="button" class="ms-auto text-muted" id="docDrawerClose"><i class="bi bi-chevron-down"></i></button>
            </div>
            ${docMobDrawerTab === 'home' ? `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="bold"><i class="bi bi-type-bold"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="italic"><i class="bi bi-type-italic"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="underline"><i class="bi bi-type-underline"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="strikeThrough"><i class="bi bi-type-strikethrough"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="superscript">x²</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="subscript">x₂</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="insertUnorderedList"><i class="bi bi-list-ul"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="insertOrderedList"><i class="bi bi-list-ol"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="justifyLeft"><i class="bi bi-text-left"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="justifyCenter"><i class="bi bi-text-center"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="justifyRight"><i class="bi bi-text-right"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="justifyFull"><i class="bi bi-justify"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="indent"><i class="bi bi-text-indent-left"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="outdent"><i class="bi bi-text-indent-right"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="formatBlock" data-val="H1">H1</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="formatBlock" data-val="H2">H2</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="formatBlock" data-val="P">Normal</button>
                <button type="button" class="btn btn-sm btn-outline-danger" data-docmob="removeFormat"><i class="bi bi-eraser me-1"></i>Clear</button>
              </div>
            ` : docMobDrawerTab === 'insert' ? `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-outline-primary" id="docMobInsTable"><i class="bi bi-table me-1"></i>Table</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="docMobInsBreak"><i class="bi bi-file-break me-1"></i>Page Break</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="docMobInsLink"><i class="bi bi-link-45deg me-1"></i>Link</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="docMobInsDate"><i class="bi bi-calendar-date me-1"></i>Date</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-docmob="insertHorizontalRule">— Line</button>
              </div>
            ` : `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-danger" id="docMobExpPdf"><i class="bi bi-file-earmark-pdf me-1"></i>Export PDF</button>
                <button type="button" class="btn btn-sm btn-outline-primary" id="docMobExpDocx">.DOCX</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="docMobHdrBtn">Header/Footer</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="docMobPrintBtn"><i class="bi bi-printer me-1"></i>Print</button>
              </div>
            `}
          </div>
        ` : ''}

        <!-- Microsoft 365 Word Android Bottom Quick Strip -->
        <div class="spt-mob-sh-strip border-top d-md-none no-print">
          <button type="button" class="${docMobDrawerOpen ? 'active' : ''}" id="docMobHomeBtn" title="Office Ribbon"><i class="bi ${docMobDrawerOpen ? 'bi-chevron-down' : 'bi-chevron-up'} me-1"></i><span class="small fw-semibold">Home</span></button>
          <button type="button" data-docmob="bold" title="Bold"><i class="bi bi-type-bold"></i></button>
          <button type="button" data-docmob="italic" title="Italic"><i class="bi bi-type-italic"></i></button>
          <button type="button" data-docmob="underline" title="Underline"><i class="bi bi-type-underline"></i></button>
          <button type="button" id="docMobHiliteBtn" title="Highlight"><i class="bi bi-highlighter"></i></button>
          <button type="button" id="docMobColorBtn" title="Font Color"><i class="bi bi-fonts"></i></button>
          <button type="button" data-docmob="insertUnorderedList" title="Bullets"><i class="bi bi-list-ul"></i></button>
          <button type="button" data-docmob="insertOrderedList" title="Numbering"><i class="bi bi-list-ol"></i></button>
        </div>
      </div>
    `;

    const surface = container.querySelector('#docSurface');
    const saveBadge = container.querySelector('#docSaveState');
    const updateCounts = () => {
      const txt = surface.innerText || '';
      const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
      container.querySelector('#docCounts').textContent = `${words} words • ${txt.length} chars`;
    };
    updateCounts();

    const persist = async () => {
      file.content = surface.innerHTML;
      await saveFileRecord(file);
      if (saveBadge) { saveBadge.textContent = 'Saved'; saveBadge.className = 'badge bg-success-subtle text-success'; }
    };

    const debouncedSave = Utils.debounce(persist, 900);
    surface.addEventListener('input', () => {
      if (saveBadge) { saveBadge.textContent = 'Unsaved'; saveBadge.className = 'badge bg-warning-subtle text-warning'; }
      updateCounts();
      debouncedSave();
    });

    // Rich Clipboard Paste: preserve Word/Google Docs/Excel HTML tables cleanly!
    surface.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const html = cd.getData('text/html');
      const text = cd.getData('text/plain');
      if (html && /<(table|tr|td|th|ul|ol|li|h[1-6]|strong|em|p|b|i|u)\b/i.test(html)) {
        e.preventDefault();
        const cleanHtml = StudioCore.ClipboardService.sanitizePastedHtmlForWord(html);
        document.execCommand('insertHTML', false, cleanHtml);
        return;
      }
      if (text && text.includes('\t') && text.includes('\n')) {
        e.preventDefault();
        const rows = StudioCore.ClipboardService.parseTabularData({ text });
        const payload = StudioCore.ClipboardService.buildTableClipboardPayload(rows);
        if (payload.html) document.execCommand('insertHTML', false, payload.html + '<p></p>');
      }
    });

    // Preserve selection on toolbar & mobile pill clicks!
    container.querySelectorAll('#docToolbar button, .spt-mob-doc-pill button').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.preventDefault());
    });
    // Preserve selection on toolbar & MS 365 mobile drawer clicks!
    container.querySelectorAll('#docToolbar button, .spt-mob-sh-strip button, .spt-ms365-drawer button').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.preventDefault());
    });
    container.querySelectorAll('[data-docmob]').forEach((b) => {
      b.addEventListener('click', () => {
        document.execCommand(b.getAttribute('data-docmob'), false, b.getAttribute('data-val') || null);
        surface.focus();
      });
    });
    container.querySelector('#docMobHomeBtn')?.addEventListener('click', () => { docMobDrawerOpen = !docMobDrawerOpen; persist().then(renderView); });
    container.querySelector('#docDrawerClose')?.addEventListener('click', () => { docMobDrawerOpen = false; persist().then(renderView); });
    container.querySelectorAll('[data-docdtab]').forEach((b) => b.addEventListener('click', () => { docMobDrawerTab = b.getAttribute('data-docdtab'); persist().then(renderView); }));
    container.querySelector('#docMobViewBtn')?.addEventListener('click', () => {
      docMobViewMode = docMobViewMode === 'mobile' ? 'print' : 'mobile';
      Utils.showToast(docMobViewMode === 'mobile' ? 'Mobile View' : 'Print Layout View', 'info');
      persist().then(renderView);
    });
    container.querySelector('#docMobExpPdf')?.addEventListener('click', () => container.querySelector('#docExpPdfBtn')?.click());
    container.querySelector('#docMobExpDocx')?.addEventListener('click', () => container.querySelector('#docExpDocxBtn')?.click());
    container.querySelector('#docMobHdrBtn')?.addEventListener('click', () => container.querySelector('#docHdrFtrBtn')?.click());
    container.querySelector('#docMobPrintBtn')?.addEventListener('click', () => container.querySelector('#docPrintBtn')?.click());
    container.querySelector('#docTopFindBtn')?.addEventListener('click', () => container.querySelector('#docFindBtn')?.click());
    container.querySelector('#docTopUndoBtn')?.addEventListener('click', () => { document.execCommand('undo', false, null); surface.focus(); });
    container.querySelector('#docMenuRedo')?.addEventListener('click', () => { document.execCommand('redo', false, null); surface.focus(); });
    container.querySelector('#docMenuPdf')?.addEventListener('click', () => container.querySelector('#docExpPdfBtn')?.click());
    container.querySelector('#docMenuDocx')?.addEventListener('click', () => container.querySelector('#docExpDocxBtn')?.click());
    container.querySelector('#docMenuPrint')?.addEventListener('click', () => container.querySelector('#docPrintBtn')?.click());
    container.querySelector('#docMenuHdrFtr')?.addEventListener('click', () => container.querySelector('#docHdrFtrBtn')?.click());
    container.querySelector('#docMobInsTable')?.addEventListener('click', () => container.querySelector('#docTableBtn')?.click());
    container.querySelector('#docMobInsBreak')?.addEventListener('click', () => container.querySelector('#docBreakBtn')?.click());
    container.querySelector('#docMobInsLink')?.addEventListener('click', () => container.querySelector('#docLinkBtn')?.click());
    container.querySelector('#docMobInsDate')?.addEventListener('click', () => container.querySelector('#docDateBtn')?.click());
    container.querySelector('#docMobHiliteBtn')?.addEventListener('click', () => { document.execCommand('hiliteColor', false, '#fef08a'); surface.focus(); });
    container.querySelector('#docMobColorBtn')?.addEventListener('click', () => { document.execCommand('foreColor', false, '#dc2626'); surface.focus(); });
    container.querySelectorAll('#docToolbar [data-cmd]').forEach((b) => {
      b.addEventListener('click', () => {
        document.execCommand(b.getAttribute('data-cmd'), false, b.getAttribute('data-val') || null);
        surface.focus();
      });
    });
    container.querySelector('#docFontFamily')?.addEventListener('change', (e) => document.execCommand('fontName', false, e.target.value));
    container.querySelector('#docFontSize')?.addEventListener('change', (e) => document.execCommand('fontSize', false, e.target.value));
    container.querySelector('#docLineSpacing')?.addEventListener('change', async (e) => { docMeta.lineHeight = e.target.value; surface.style.lineHeight = e.target.value; await persist(); });
    container.querySelector('#docForeColor')?.addEventListener('input', (e) => document.execCommand('foreColor', false, e.target.value));
    container.querySelector('#docHiliteColor')?.addEventListener('input', (e) => document.execCommand('hiliteColor', false, e.target.value));

    container.querySelector('#docPageSize')?.addEventListener('change', async (e) => { await persist(); docMeta.pageSize = e.target.value; renderView(); });
    container.querySelector('#docOrient')?.addEventListener('change', async (e) => { await persist(); docMeta.orientation = e.target.value; renderView(); });

    container.querySelector('#docBackBtn')?.addEventListener('click', async () => { await persist(); activeFileId = null; renderView(); });
    container.querySelector('#docSaveBtn')?.addEventListener('click', async () => { await persist(); Utils.showToast('Document saved', 'success'); });
    container.querySelector('#docPrintBtn')?.addEventListener('click', () => window.print());

    container.querySelector('#docTableBtn')?.addEventListener('click', () => {
      const dims = window.prompt('Table size (Rows x Columns):', '3x3');
      const m = String(dims || '3x3').match(/(\d+)\s*[xX×,]\s*(\d+)/);
      const rCnt = Math.max(1, Math.min(20, m ? Number(m[1]) : 3));
      const cCnt = Math.max(1, Math.min(12, m ? Number(m[2]) : 3));
      let tbl = '<table class="table table-bordered table-sm my-2"><thead><tr>';
      for (let c = 1; c <= cCnt; c++) tbl += `<th>Col ${c}</th>`;
      tbl += '</tr></thead><tbody>';
      for (let r = 1; r < rCnt; r++) {
        tbl += '<tr>' + Array.from({ length: cCnt }, () => '<td>&nbsp;</td>').join('') + '</tr>';
      }
      tbl += '</tbody></table><p></p>';
      document.execCommand('insertHTML', false, tbl);
    });
    container.querySelector('#docLinkBtn')?.addEventListener('click', () => {
      const url = window.prompt('Enter URL (https://...):', 'https://');
      if (url && Utils.isValidUrl(url)) document.execCommand('createLink', false, url);
    });
    container.querySelector('#docImgInp')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => document.execCommand('insertHTML', false, `<img src="${r.result}" style="max-width:100%;height:auto;" class="my-2 rounded">`);
      r.readAsDataURL(f);
    });
    container.querySelector('#docBreakBtn')?.addEventListener('click', () => {
      document.execCommand('insertHTML', false, '<hr class="spt-page-break"><p></p>');
    });
    container.querySelector('#docDateBtn')?.addEventListener('click', () => {
      document.execCommand('insertText', false, new Date().toLocaleString());
    });
    container.querySelector('#docHdrFtrBtn')?.addEventListener('click', async () => {
      const h = window.prompt('Header text (blank to clear):', docMeta.headerText);
      if (h !== null) docMeta.headerText = h;
      const f = window.prompt('Footer text (blank to clear):', docMeta.footerText);
      if (f !== null) docMeta.footerText = f;
      await persist();
      renderView();
    });
    container.querySelector('#docFindBtn')?.addEventListener('click', () => {
      const find = window.prompt('Find text:');
      if (!find) return;
      const rep = window.prompt('Replace with:', find);
      if (rep === null) return;
      surface.innerHTML = surface.innerHTML.split(find).join(Utils.escapeHtml(rep));
      persist();
    });
    container.querySelector('#docExpDocxBtn')?.addEventListener('click', async () => {
      await persist();
      const blob = await StudioCore.buildDocxBlobFromHtml(surface.innerHTML);
      Utils.downloadFile(file.name.endsWith('.docx') ? file.name : `${file.name}.docx`, blob);
    });
    container.querySelector('#docExpPdfBtn')?.addEventListener('click', async () => {
      await persist();
      const res = await StudioCore.PdfEngine.exportDocumentPdf({
        html: surface.innerHTML,
        title: file.name,
        pageSize: docMeta.pageSize,
        orientation: docMeta.orientation,
        headerText: docMeta.headerText,
        footerText: docMeta.footerText,
        showPageNumbers: true
      });
      Utils.downloadFile(`${file.name.replace(/\.[^.]+$/, '')}.pdf`, res.blob, 'application/pdf');
      Utils.showToast(`Exported ${res.pageCount}-page PDF!`, 'success');
    });
  }

  // ==================== 3. MICROSOFT EXCEL-LIKE EDITOR (500+ ROW MULTI-PAGE PDF) ====================
  function renderSheetEditor(container, file) {
    let book;
    try { book = JSON.parse(file.content); } catch (_) { book = { sheets: [{ name: 'Sheet1', rows: [['', '', '', ''], ['', '', '', '']] }] }; }
    if (!book.sheets?.length) book.sheets = [{ name: 'Sheet1', rows: [['', '', '', '']] }];
    if (activeSheetIdx >= book.sheets.length) activeSheetIdx = 0;
    const sheet = book.sheets[activeSheetIdx];
    if (!sheet.styles || typeof sheet.styles !== 'object') sheet.styles = {};
    if (!Array.isArray(sheet.hiddenRows)) sheet.hiddenRows = [];
    if (!Array.isArray(sheet.hiddenCols)) sheet.hiddenCols = [];
    if (!sheet.colWidths || typeof sheet.colWidths !== 'object') sheet.colWidths = {};

    const colCount = Math.max(6, ...sheet.rows.map((r) => r.length));
    const normRows = sheet.rows.map((r) => {
      const copy = [...r];
      while (copy.length < colCount) copy.push('');
      return copy;
    });
    if (activeCell.r >= normRows.length) activeCell.r = Math.max(0, normRows.length - 1);
    if (activeCell.c >= colCount) activeCell.c = Math.max(0, colCount - 1);

    const hiddenRowSet = new Set(sheet.hiddenRows);
    const hiddenColSet = new Set(sheet.hiddenCols);
    const curRaw = normRows[activeCell.r]?.[activeCell.c] ?? '';

    const formatRangeLabel = () => {
      if (selState.mode === 'rows') {
        const list = Array.from(selState.rowsSet).sort((a, b) => a - b);
        return list.length ? `R${list[0] + 1}${list.length > 1 ? ` (${list.length} rows)` : ''}` : `${colLabel(activeCell.c)}${activeCell.r + 1}`;
      }
      if (selState.mode === 'cols') {
        const list = Array.from(selState.colsSet).sort((a, b) => a - b);
        return list.length ? `${colLabel(list[0])}${list.length > 1 ? ` (${list.length} cols)` : ''}` : `${colLabel(activeCell.c)}${activeCell.r + 1}`;
      }
      const b = getSelectedBounds(normRows, selState);
      if (b.minR === b.maxR && b.minC === b.maxC) return `${colLabel(b.minC)}${b.minR + 1}`;
      return `${colLabel(b.minC)}${b.minR + 1}:${colLabel(b.maxC)}${b.maxR + 1}`;
    };

    const pushUndo = () => {
      shUndoStack.push(JSON.stringify({ rows: normRows, styles: sheet.styles, hiddenRows: sheet.hiddenRows, hiddenCols: sheet.hiddenCols }));
      if (shUndoStack.length > 35) shUndoStack.shift();
      shRedoStack = [];
    };

    if (typeof shPointerCleanup === 'function') { shPointerCleanup(); shPointerCleanup = null; }

    const isMultiSelected = () => {
      if (selState.mode === 'rows') return selState.rowsSet.size >= 1;
      if (selState.mode === 'cols') return selState.colsSet.size >= 1;
      const b = getSelectedBounds(normRows, selState);
      return b.maxR > b.minR || b.maxC > b.minC;
    };

    const getSelectionQuickStats = () => {
      let sum = 0;
      let numCount = 0;
      let cellCount = 0;
      forEachSelectedCell(normRows, (r, c) => {
        cellCount++;
        const raw = normRows[r]?.[c] ?? '';
        const val = String(raw).startsWith('=') ? evaluateFormula(raw, normRows, new Set(), `${r},${c}`) : raw;
        const n = Number(String(val).replace(/[₹,%]/g, '').trim());
        if (String(val).trim() !== '' && Number.isFinite(n)) { sum += n; numCount++; }
      });
      return { cellCount, numCount, sum: Number(sum.toFixed(2)) };
    };

    container.innerHTML = `
      <div class="spt-office-viewport">
        <div class="spt-office-fixed-top no-print">
          <!-- Microsoft 365 Excel Android Top Bar -->
          <div class="d-flex align-items-center justify-content-between gap-1 px-2 py-2 border-bottom spt-ms365-excel-hdr">
            <div class="d-flex align-items-center gap-1 flex-grow-1 min-w-0">
              <button type="button" class="btn btn-sm flex-shrink-0" id="shBackBtn" title="Back to Files"><i class="bi bi-arrow-left"></i><span class="d-none d-sm-inline ms-1">Files</span></button>
              <button type="button" class="btn btn-sm btn-light text-success fw-bold rounded-pill px-2 flex-shrink-0" id="shSaveBtn" title="Save Workbook"><i class="bi bi-check-lg"></i><span class="d-none d-sm-inline ms-1">Save</span></button>
              <span class="fw-bold text-truncate ms-1 min-w-0">${Utils.escapeHtml(file.name)}</span>
              <span class="badge bg-white bg-opacity-25 text-white d-none d-sm-inline flex-shrink-0" id="shSaveBadge">Saved</span>
            </div>
            <div class="d-flex align-items-center gap-1 flex-shrink-0">
              <button type="button" class="btn btn-sm d-md-none" id="shMobUndoTop" ${shUndoStack.length ? '' : 'disabled'} title="Undo"><i class="bi bi-arrow-counterclockwise"></i></button>
              <button type="button" class="btn btn-sm d-md-none" id="shMobRedoTop" ${shRedoStack.length ? '' : 'disabled'} title="Redo"><i class="bi bi-arrow-clockwise"></i></button>
              <button type="button" class="btn btn-sm ${shMultiSelectMode ? 'bg-white text-success fw-bold' : ''} d-md-none" id="shMobMultiBtn" title="Multi-Select Mode"><i class="bi bi-ui-checks-grid"></i></button>
              <button type="button" class="btn btn-sm d-none d-md-inline-flex" id="shExpXlsxBtn">.XLSX</button>
              <button type="button" class="btn btn-sm d-none d-md-inline-flex" id="shExpCsvBtn">.CSV</button>
              <button type="button" class="btn btn-sm btn-danger d-none d-md-inline-flex" id="shExpPdfBtn"><i class="bi bi-file-earmark-pdf me-1"></i>PDF</button>
              <div class="dropdown d-md-none">
                <button class="btn btn-sm" type="button" data-bs-toggle="dropdown" title="More Actions"><i class="bi bi-three-dots-vertical"></i></button>
                <ul class="dropdown-menu dropdown-menu-end">
                  <li><button class="dropdown-item" type="button" id="shMenuPdf"><i class="bi bi-file-earmark-pdf text-danger me-2"></i>Export Multi-Page PDF</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuXlsx"><i class="bi bi-file-earmark-excel text-success me-2"></i>Download .XLSX</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuCsv"><i class="bi bi-filetype-csv me-2"></i>Download .CSV</button></li>
                  <li><hr class="dropdown-divider"></li>
                  <li><button class="dropdown-item" type="button" id="shMenuAddRow"><i class="bi bi-plus-square me-2"></i>Add Row</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuDelRow"><i class="bi bi-dash-square me-2"></i>Delete Selected Row(s)</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuAddCol"><i class="bi bi-layout-three-columns me-2"></i>Add Column</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuDelCol"><i class="bi bi-dash-circle me-2"></i>Delete Selected Col(s)</button></li>
                  <li><hr class="dropdown-divider"></li>
                  <li><button class="dropdown-item" type="button" id="shMenuFillD"><i class="bi bi-arrow-down-square me-2"></i>Fill Down</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuFillR"><i class="bi bi-arrow-right-square me-2"></i>Fill Right</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuSortAsc"><i class="bi bi-sort-alpha-down me-2"></i>Sort A-Z</button></li>
                  <li><button class="dropdown-item" type="button" id="shMenuFind"><i class="bi bi-search me-2"></i>Find &amp; Replace</button></li>
                </ul>
              </div>
            </div>
          </div>

          <!-- Desktop Always-Visible Google Sheets / Excel Toolbar -->
          <div class="spt-doc-toolbar-scroll border-bottom d-none d-md-flex" id="shToolbar">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shUndoBtn" title="Undo (Ctrl+Z)" ${shUndoStack.length ? '' : 'disabled'}><i class="bi bi-arrow-counterclockwise"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shRedoBtn" title="Redo (Ctrl+Y)" ${shRedoStack.length ? '' : 'disabled'}><i class="bi bi-arrow-clockwise"></i></button>
            <button type="button" class="btn btn-sm ${shMultiSelectMode ? 'btn-success' : 'btn-outline-success'}" id="shMultiModeBtn" title="Tap multiple rows/cols/cells without Shift">
              <i class="bi bi-ui-checks-grid me-1"></i>${shMultiSelectMode ? 'Multi-Select: ON' : 'Multi-Select'}
            </button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="shCopyRangeBtn" title="Copy Selected Range"><i class="bi bi-clipboard me-1"></i>Copy</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shCutRangeBtn" title="Cut Selected Range"><i class="bi bi-scissors"></i></button>
            <button type="button" class="btn btn-sm btn-primary" id="shPasteTableBtn" title="Paste Table (Word / Excel / Sheets / CSV)"><i class="bi bi-clipboard-plus me-1"></i>Paste</button>
            <span class="vr mx-1"></span>
            <select class="form-select form-select-sm" id="shFontFamily" style="width:auto;" title="Font Family">
              <option value="inherit">Font</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="Calibri, 'Segoe UI', sans-serif">Calibri</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="ui-monospace, monospace">Monospace</option>
            </select>
            <select class="form-select form-select-sm" id="shFontSize" style="width:auto;" title="Font Size">
              <option value="">Size</option><option value="11px">11</option><option value="13px">13</option><option value="15px">15</option><option value="18px">18</option>
            </select>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shBoldBtn" title="Bold"><i class="bi bi-type-bold"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shItalicBtn" title="Italic"><i class="bi bi-type-italic"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shUnderBtn" title="Underline"><i class="bi bi-type-underline"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shStrikeBtn" title="Strikethrough"><i class="bi bi-type-strikethrough"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shBorderBtn" title="Toggle Thick Cell Border"><i class="bi bi-border-all"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shWrapBtn" title="Wrap Text"><i class="bi bi-text-wrap"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-shalign="left" title="Align Left"><i class="bi bi-text-left"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-shalign="center" title="Align Center"><i class="bi bi-text-center"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-shalign="right" title="Align Right"><i class="bi bi-text-right"></i></button>
            <input type="color" id="shTextColor" value="#1e293b" title="Text Color" style="width:26px;height:26px;border:0;padding:0;background:transparent;">
            <input type="color" id="shBgColor" value="#fef08a" title="Cell Fill Color" style="width:26px;height:26px;border:0;padding:0;background:transparent;">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFmtCurrBtn" title="Currency (Range)">₹</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFmtPctBtn" title="Percent (Range)">%</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFmtCommaBtn" title="Comma Format (1,000.00)">,</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shDecIncBtn" title="Increase Decimal">.00</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shDecDecBtn" title="Round Whole">.0</button>
            <span class="vr mx-1"></span>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shAddRowBtn">+ Row</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shDelRowBtn" title="Delete Selected Row(s)">- Row</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shAddColBtn">+ Col</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shDelColBtn" title="Delete Selected Col(s)">- Col</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shHideSelBtn" title="Hide Selected Rows/Cols"><i class="bi bi-eye-slash"></i></button>
            ${(sheet.hiddenRows.length || sheet.hiddenCols.length) ? '<button type="button" class="btn btn-sm btn-warning" id="shUnhideBtn" title="Unhide All">Unhide</button>' : ''}
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFillDownBtn" title="Fill Down Selection">Fill ↓</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFillRightBtn" title="Fill Right Selection">Fill →</button>
            <button type="button" class="btn btn-sm btn-outline-danger" id="shClearBtn" title="Clear Selected Range">Clear</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shSortAscBtn" title="Sort A-Z"><i class="bi bi-sort-alpha-down"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shSortDescBtn" title="Sort Z-A"><i class="bi bi-sort-alpha-up"></i></button>
            <button type="button" class="btn btn-sm ${sheet.freezeTopRow ? 'btn-info text-white' : 'btn-outline-secondary'}" id="shFreezeRowBtn" title="Freeze Row 1 Header"><i class="bi bi-pin-angle"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shColWidthBtn" title="Resize Column Width"><i class="bi bi-arrows-expand-vertical"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFilterBtn" title="Filter Rows by Active Column"><i class="bi bi-funnel"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shFindBtn" title="Find & Replace"><i class="bi bi-search"></i></button>
          </div>

          <!-- Desktop Formula Bar -->
          <div class="d-none d-md-flex align-items-center gap-1 px-2 py-1 border-bottom">
            <span class="badge bg-success-subtle text-success font-monospace" id="shNameBox">${formatRangeLabel()}</span>
            <span class="small fw-bold text-muted px-1">fx</span>
            <input type="text" class="form-control form-control-sm font-monospace" id="shFormulaBar" value="${Utils.escapeHtml(curRaw)}" placeholder="Value or =SUM(A1:A5), AVERAGE, MIN, MAX, IF, ROUND">
            <button type="button" class="btn btn-sm btn-success px-2" id="shFxOkBtn" title="Apply Formula/Value"><i class="bi bi-check-lg"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary px-2" id="shFxCancelBtn" title="Reset"><i class="bi bi-x-lg"></i></button>
          </div>

          <!-- Contextual Selection Action Bar (shown when rows/cols/range selected) -->
          <div class="spt-sh-sel-pill ${isMultiSelected() ? '' : 'd-none'}" id="shSelPill">
            <span class="fw-bold font-monospace" id="shSelStats"></span>
            <button type="button" class="btn btn-xs btn-sm btn-success py-0 px-2" id="shPillCopy">Copy</button>
            <button type="button" class="btn btn-xs btn-sm btn-outline-success py-0 px-2" id="shPillCut">Cut</button>
            <button type="button" class="btn btn-xs btn-sm btn-primary py-0 px-2" id="shPillPaste">Paste</button>
            <button type="button" class="btn btn-xs btn-sm btn-outline-secondary py-0 px-2" id="shPillFillD">Fill ↓</button>
            <button type="button" class="btn btn-xs btn-sm btn-outline-danger py-0 px-2" id="shPillClear">Clear</button>
          </div>
        </div>

        <!-- Scrollable Spreadsheet Grid -->
        <div class="spt-office-scroll-body p-0" id="shGridWrap">
          <table class="spt-sh-table" id="shGridTable">
            <thead>
              <tr>
                <th class="spt-sh-corner" id="shCornerAll" title="Select All (Ctrl+A)">◢</th>
                ${Array.from({ length: colCount }, (_, c) => {
                  if (hiddenColSet.has(c)) return '';
                  const w = sheet.colWidths[c] ? `style="min-width:${sheet.colWidths[c]}px;width:${sheet.colWidths[c]}px;"` : '';
                  const act = (selState.mode === 'cols' && selState.colsSet.has(c)) ? 'spt-sh-hdr-active' : '';
                  return `<th class="${act}" data-colhdr="${c}" ${w} title="Tap/drag to select column(s)">${colLabel(c)}</th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody id="shGridBody">
              ${normRows.map((row, r) => {
                if (hiddenRowSet.has(r)) return '';
                const rAct = (selState.mode === 'rows' && selState.rowsSet.has(r)) ? 'spt-sh-hdr-active' : '';
                const frozenStyle = (r === 0 && sheet.freezeTopRow) ? 'style="position:sticky;top:29px;z-index:4;background:var(--spt-card-bg);"' : '';
                return `
                  <tr ${frozenStyle}>
                    <td class="spt-sh-row-hdr ${rAct}" data-rowhdr="${r}" title="Tap/drag to select row(s)">${r + 1}</td>
                    ${row.map((val, c) => {
                      if (hiddenColSet.has(c)) return '';
                      const isFormula = String(val).startsWith('=');
                      const display = isFormula ? evaluateFormula(val, normRows, new Set(), `${r},${c}`) : val;
                      const st = sheet.styles[`${r},${c}`] || {};
                      const selCls = isCellSelected(r, c) ? 'spt-sh-cell-selected' : '';
                      const ancCls = (r === activeCell.r && c === activeCell.c) ? 'spt-sh-cell-anchor' : '';
                      const inlineCss = [
                        st.bold ? 'font-weight:700' : '',
                        st.italic ? 'font-style:italic' : '',
                        (st.underline || st.strike) ? `text-decoration:${[st.underline ? 'underline' : '', st.strike ? 'line-through' : ''].filter(Boolean).join(' ')}` : '',
                        st.border ? 'box-shadow:inset 0 0 0 1.5px #334155' : '',
                        st.wrap ? 'white-space:normal;word-break:break-word' : '',
                        st.fontFamily ? `font-family:${st.fontFamily}` : '',
                        st.fontSize ? `font-size:${st.fontSize}` : '',
                        st.align ? `text-align:${st.align}` : '',
                        st.color ? `color:${st.color}` : '',
                        st.bg ? `background-color:${st.bg}` : ''
                      ].filter(Boolean).join(';');
                      return `<td class="spt-sh-cell-td ${selCls} ${ancCls}" data-tdr="${r}" data-tdc="${c}"><input type="text" class="spt-sh-cell-input ${isFormula ? 'text-primary fw-semibold' : ''}" data-r="${r}" data-c="${c}" value="${Utils.escapeHtml(display)}" data-raw="${Utils.escapeHtml(val)}" style="${inlineCss}" title="${isFormula ? `${Utils.escapeHtml(val)} = ${Utils.escapeHtml(display)}` : ''}"></td>`;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <!-- Google Sheets / Excel Bottom Sheet Tab Bar (Desktop) -->
        <div class="spt-sh-sheetbar d-none d-md-flex no-print">
          <button type="button" class="btn btn-sm btn-outline-success py-0 px-2" id="shAddSheetBtn" title="Add Worksheet"><i class="bi bi-plus-lg"></i></button>
          <div class="btn-group btn-group-sm">
            ${book.sheets.map((s, i) => `<button type="button" class="btn ${i === activeSheetIdx ? 'btn-success fw-semibold' : 'btn-outline-secondary'}" data-shtab="${i}">${Utils.escapeHtml(s.name)}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2 ms-auto" id="shRenSheetBtn" title="Rename Sheet"><i class="bi bi-pencil"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" id="shDupSheetBtn" title="Duplicate Sheet"><i class="bi bi-files"></i></button>
          ${book.sheets.length > 1 ? '<button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" id="shDelSheetBtn" title="Delete Sheet"><i class="bi bi-trash"></i></button>' : ''}
        </div>

        <!-- Microsoft 365 Excel Android Formula Chips + Formula Pill + Expandable Ribbon Drawer -->
        <div class="spt-ms365-fx-chips d-md-none no-print">
          <button type="button" data-shfxchip="=SUM(">SUM</button>
          <button type="button" data-shfxchip="=AVERAGE(">AVG</button>
          <button type="button" data-shfxchip="=MIN(">MIN</button>
          <button type="button" data-shfxchip="=MAX(">MAX</button>
          <button type="button" data-shfxchip="=COUNT(">COUNT</button>
          <button type="button" data-shfxchip="=IF(">IF</button>
          <button type="button" data-shfxchip="=ROUND(">ROUND</button>
        </div>
        <div class="spt-mob-fx-wrap d-md-none no-print">
          <div class="spt-mob-fx-pill">
            <span class="badge bg-success-subtle text-success font-monospace" id="shMobNameBox">${formatRangeLabel()}</span>
            <span class="fw-bold small text-muted">fx</span>
            <input type="text" id="shMobFxInput" value="${Utils.escapeHtml(curRaw)}" placeholder="Enter text or formula">
            <button type="button" class="btn btn-sm btn-success rounded-circle p-0" id="shMobFxOkBtn" style="width:26px;height:26px;" title="Apply"><i class="bi bi-check-lg"></i></button>
          </div>
        </div>
        ${shMobDrawerOpen ? `
          <div class="spt-ms365-drawer d-md-none no-print">
            <div class="spt-ms365-drawer-tabs">
              <button type="button" class="${shMobDrawerTab === 'home' ? 'active-excel' : ''}" data-shdtab="home">Home</button>
              <button type="button" class="${shMobDrawerTab === 'insert' ? 'active-excel' : ''}" data-shdtab="insert">Insert</button>
              <button type="button" class="${shMobDrawerTab === 'data' ? 'active-excel' : ''}" data-shdtab="data">Data</button>
              <button type="button" class="${shMobDrawerTab === 'view' ? 'active-excel' : ''}" data-shdtab="view">View</button>
              <button type="button" class="ms-auto text-muted" id="shDrawerClose"><i class="bi bi-chevron-down"></i></button>
            </div>
            ${shMobDrawerTab === 'home' ? `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwBold"><i class="bi bi-type-bold"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwItalic"><i class="bi bi-type-italic"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwUnder"><i class="bi bi-type-underline"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwStrike"><i class="bi bi-type-strikethrough"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwBorder"><i class="bi bi-border-all"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwWrap"><i class="bi bi-text-wrap"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwCurr">₹</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwPct">%</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwComma">,</button>
                <button type="button" class="btn btn-sm btn-outline-danger" id="shDrwClear">Clear</button>
              </div>
            ` : shMobDrawerTab === 'insert' ? `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-outline-success" id="shDrwAddRow">+ Row</button>
                <button type="button" class="btn btn-sm btn-outline-danger" id="shDrwDelRow">- Row</button>
                <button type="button" class="btn btn-sm btn-outline-success" id="shDrwAddCol">+ Col</button>
                <button type="button" class="btn btn-sm btn-outline-danger" id="shDrwDelCol">- Col</button>
                <button type="button" class="btn btn-sm btn-outline-primary" id="shDrwAddSheet">+ Sheet</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwRenSheet">Rename</button>
              </div>
            ` : shMobDrawerTab === 'data' ? `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwSortAsc">Sort A-Z</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwSortDesc">Sort Z-A</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwFilter">Filter</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwFillD">Fill ↓</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwFillR">Fill →</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwHide">Hide</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwFind">Find</button>
              </div>
            ` : `
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-outline-info" id="shDrwFreeze">Freeze Row 1</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwColW">Col Width</button>
                <button type="button" class="btn btn-sm btn-outline-success" id="shDrwXlsx">.XLSX</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="shDrwCsv">.CSV</button>
                <button type="button" class="btn btn-sm btn-danger" id="shDrwPdf">PDF</button>
              </div>
            `}
          </div>
        ` : ''}
        <div class="spt-mob-sh-strip border-top d-md-none no-print">
          <button type="button" class="${shMobDrawerOpen ? 'active' : ''}" id="shMobHomeBtn" title="Office Ribbon"><i class="bi ${shMobDrawerOpen ? 'bi-chevron-down' : 'bi-chevron-up'} me-1"></i><span class="small fw-semibold">Home</span></button>
          <button type="button" id="shMobBoldBtn" title="Bold"><i class="bi bi-type-bold"></i></button>
          <button type="button" id="shMobItalicBtn" title="Italic"><i class="bi bi-type-italic"></i></button>
          <button type="button" id="shMobCopyBtn" title="Copy Range"><i class="bi bi-clipboard"></i></button>
          <button type="button" id="shMobPasteBtn" title="Paste Table"><i class="bi bi-clipboard-plus text-primary"></i></button>
          <button type="button" id="shMobClearBtn" title="Clear Range"><i class="bi bi-eraser text-danger"></i></button>
          <div class="dropup">
            <button type="button" data-bs-toggle="dropdown" title="Sheets"><i class="bi bi-layers me-1"></i><span class="small">${Utils.escapeHtml(sheet.name)}</span></button>
            <ul class="dropdown-menu dropdown-menu-end">
              ${book.sheets.map((s, i) => `<li><button class="dropdown-item ${i === activeSheetIdx ? 'active' : ''}" type="button" data-shtab="${i}">${Utils.escapeHtml(s.name)}</button></li>`).join('')}
              <li><hr class="dropdown-divider"></li>
              <li><button class="dropdown-item text-success" type="button" id="shMobNewSheet"><i class="bi bi-plus-lg me-2"></i>Add Sheet</button></li>
            </ul>
          </div>
        </div>
      </div>

      <!-- Paste Table Modal Fallback (for Mobile & Restricted Clipboard Browsers) -->
      <div class="modal fade" id="shPasteModal" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header py-2">
              <h6 class="modal-title fw-bold"><i class="bi bi-clipboard-plus me-2 text-primary"></i>Paste Table / Excel / Word / CSV</h6>
              <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <p class="small text-muted mb-2">Paste copied table from Word, Google Sheets, Excel, or CSV below. Rows and columns will be placed starting at <strong id="shPasteTargetCell">${colLabel(activeCell.c)}${activeCell.r + 1}</strong>.</p>
              <div id="shPasteRichBox" contenteditable="true" class="form-control mb-2" style="min-height:90px;max-height:180px;overflow:auto;" placeholder="Long-press or Ctrl+V here..."></div>
              <textarea id="shPastePlainBox" class="form-control form-control-sm font-monospace" rows="3" placeholder="Or paste plain TSV / CSV text here..."></textarea>
            </div>
            <div class="modal-footer py-2">
              <button type="button" class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn btn-sm btn-primary" id="shPasteConfirmBtn">Import into Grid</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const nameBox = container.querySelector('#shNameBox');
    const formulaBar = container.querySelector('#shFormulaBar');
    const saveBadge = container.querySelector('#shSaveBadge');

    const persistBook = async () => {
      container.querySelectorAll('.spt-sh-cell-input').forEach((inp) => {
        if (document.activeElement === inp) {
          const ir = Number(inp.dataset.r);
          const ic = Number(inp.dataset.c);
          if (normRows[ir]) normRows[ir][ic] = inp.value;
        }
      });
      book.sheets[activeSheetIdx].rows = normRows;
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      if (saveBadge) { saveBadge.textContent = 'Saved'; saveBadge.className = 'badge bg-success-subtle text-success'; }
    };

    const syncSelectionVisuals = () => {
      const lbl = formatRangeLabel();
      if (nameBox) nameBox.textContent = lbl;
      const mobName = container.querySelector('#shMobNameBox');
      if (mobName) mobName.textContent = lbl;
      container.querySelectorAll('.spt-sh-drag-handle, .spt-sh-drag-handle-tl').forEach((h) => h.remove());
      const b = getSelectedBounds(normRows, selState);

      container.querySelectorAll('.spt-sh-cell-td').forEach((td) => {
        const r = Number(td.dataset.tdr);
        const c = Number(td.dataset.tdc);
        td.classList.toggle('spt-sh-cell-selected', isCellSelected(r, c));
        td.classList.toggle('spt-sh-cell-anchor', r === activeCell.r && c === activeCell.c);
        if (r === b.minR && c === b.minC) {
          const tl = document.createElement('div');
          tl.className = 'spt-sh-drag-handle-tl';
          tl.title = 'Drag corner to adjust range';
          tl.addEventListener('pointerdown', (e) => startCornerHandleDrag(e, 'tl'));
          td.appendChild(tl);
        }
        if (r === b.maxR && c === b.maxC) {
          const handle = document.createElement('div');
          handle.className = 'spt-sh-drag-handle';
          handle.title = 'Drag corner to select range';
          handle.addEventListener('pointerdown', (e) => startCornerHandleDrag(e, 'br'));
          td.appendChild(handle);
        }
      });
      container.querySelectorAll('[data-rowhdr]').forEach((el) => {
        el.classList.toggle('spt-sh-hdr-active', selState.mode === 'rows' && selState.rowsSet.has(Number(el.dataset.rowhdr)));
      });
      container.querySelectorAll('[data-colhdr]').forEach((el) => {
        el.classList.toggle('spt-sh-hdr-active', selState.mode === 'cols' && selState.colsSet.has(Number(el.dataset.colhdr)));
      });

      const pill = container.querySelector('#shSelPill');
      const statsEl = container.querySelector('#shSelStats');
      if (pill && statsEl) {
        const show = isMultiSelected();
        pill.classList.toggle('d-none', !show);
        if (show) {
          const st = getSelectionQuickStats();
          statsEl.textContent = `${formatRangeLabel()} (${st.cellCount} cells${st.numCount ? ` • SUM: ${st.sum}` : ''})`;
        }
      }
    };

    const applyPastePayload = async (payload) => {
      const res = pasteTabularIntoSheet(normRows, activeCell.r, activeCell.c, payload);
      if (!res.pastedRows) { Utils.showToast('No tabular data found to paste', 'warning'); return; }
      pushUndo();
      book.sheets[activeSheetIdx].rows = res.rows;
      selState = {
        mode: 'cells',
        r1: activeCell.r,
        c1: activeCell.c,
        r2: activeCell.r + res.pastedRows - 1,
        c2: activeCell.c + res.pastedCols - 1,
        rowsSet: new Set(),
        colsSet: new Set(),
        anchor: { ...activeCell }
      };
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      Utils.showToast(`Pasted ${res.pastedRows}×${res.pastedCols} table!`, 'success');
      renderView();
    };

    const copySelectedToClipboard = async (isCut = false) => {
      const rows2d = extractSelectedRows2D(normRows, selState);
      const { text, html } = StudioCore.ClipboardService.buildTableClipboardPayload(rows2d);
      if (!rows2d.length) return;
      internalSheetClipboard = { rows2d: rows2d.map((r) => [...r]), text, html };
      if (isCut) {
        pushUndo();
        forEachSelectedCell(normRows, (r, c) => { normRows[r][c] = ''; });
        await persistBook();
      }
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/plain': new Blob([text], { type: 'text/plain' }),
              'text/html': new Blob([html], { type: 'text/html' })
            })
          ]);
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        }
      } catch (_) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        } catch (__) {}
      }
      Utils.showToast(`${isCut ? 'Cut' : 'Copied'} ${rows2d.length}×${rows2d[0]?.length || 1} range`, 'success');
      if (isCut) renderView();
    };

    // Unified Pointer Drag (Desktop Mouse + Android Touch) for Handle, Cells, Rows & Cols
    let dragMode = null; // 'cells' | 'rows' | 'cols'
    let dragStartIdx = 0;

    function startCornerHandleDrag(e, corner = 'br') {
      e.preventDefault();
      e.stopPropagation();
      dragMode = corner === 'tl' ? 'cells-tl' : 'cells';
      selState.mode = 'cells';
    }

    const onGlobalPointerMove = (e) => {
      if (!dragMode || typeof document.elementFromPoint !== 'function') return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el) return;
      if (dragMode === 'cells' || dragMode === 'cells-tl') {
        const td = el.closest?.('.spt-sh-cell-td');
        if (!td) return;
        const r = Number(td.dataset.tdr);
        const c = Number(td.dataset.tdc);
        if (dragMode === 'cells-tl' && (selState.r1 !== r || selState.c1 !== c)) {
          selState.mode = 'cells';
          selState.r1 = r;
          selState.c1 = c;
          syncSelectionVisuals();
        } else if (dragMode === 'cells' && (selState.r2 !== r || selState.c2 !== c)) {
          selState.mode = 'cells';
          selState.r2 = r;
          selState.c2 = c;
          syncSelectionVisuals();
        }
      } else if (dragMode === 'rows') {
        const rh = el.closest?.('[data-rowhdr]');
        if (!rh) return;
        const r = Number(rh.dataset.rowhdr);
        const s = new Set();
        for (let i = Math.min(dragStartIdx, r); i <= Math.max(dragStartIdx, r); i++) s.add(i);
        selState = { mode: 'rows', r1: dragStartIdx, c1: 0, r2: r, c2: colCount - 1, rowsSet: s, colsSet: new Set(), anchor: { r: dragStartIdx, c: 0 } };
        syncSelectionVisuals();
      } else if (dragMode === 'cols') {
        const ch = el.closest?.('[data-colhdr]');
        if (!ch) return;
        const c = Number(ch.dataset.colhdr);
        const s = new Set();
        for (let i = Math.min(dragStartIdx, c); i <= Math.max(dragStartIdx, c); i++) s.add(i);
        selState = { mode: 'cols', r1: 0, c1: dragStartIdx, r2: normRows.length - 1, c2: c, rowsSet: new Set(), colsSet: s, anchor: { r: 0, c: dragStartIdx } };
        syncSelectionVisuals();
      }
    };

    const onGlobalPointerUp = () => { dragMode = null; };
    window.addEventListener('pointermove', onGlobalPointerMove);
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
    shPointerCleanup = () => {
      window.removeEventListener('pointermove', onGlobalPointerMove);
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
    };

    container.querySelectorAll('.spt-sh-cell-input').forEach((inp) => {
      const r = Number(inp.dataset.r);
      const c = Number(inp.dataset.c);
      inp.addEventListener('pointerdown', (e) => {
        if (e.shiftKey || shMultiSelectMode) {
          e.preventDefault();
          selState = {
            mode: 'cells',
            r1: activeCell.r,
            c1: activeCell.c,
            r2: r,
            c2: c,
            rowsSet: new Set(),
            colsSet: new Set(),
            anchor: { ...activeCell }
          };
          syncSelectionVisuals();
          return;
        }
        if (e.pointerType === 'mouse') dragMode = 'cells';
        resetSelection(r, c);
        syncSelectionVisuals();
      });
      inp.addEventListener('focus', () => {
        activeCell = { r, c };
        const raw = normRows[r]?.[c] ?? '';
        formulaBar.value = raw;
        inp.value = raw;
        if (nameBox) nameBox.textContent = formatRangeLabel();
      });
      inp.addEventListener('blur', () => {
        if (normRows[r][c] !== inp.value) {
          pushUndo();
          normRows[r][c] = inp.value;
          if (saveBadge) { saveBadge.textContent = 'Unsaved'; saveBadge.className = 'badge bg-warning-subtle text-warning'; }
        }
        if (String(inp.value).startsWith('=')) {
          inp.value = evaluateFormula(inp.value, normRows, new Set(), `${r},${c}`);
        }
      });
      inp.addEventListener('keydown', async (e) => {
        if (e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          const dr = e.key === 'ArrowDown' ? 1 : (e.key === 'ArrowUp' ? -1 : 0);
          const dc = e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowLeft' ? -1 : 0);
          selState.mode = 'cells';
          selState.r2 = Math.max(0, Math.min(normRows.length - 1, selState.r2 + dr));
          selState.c2 = Math.max(0, Math.min(colCount - 1, selState.c2 + dc));
          syncSelectionVisuals();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          selState = { mode: 'cells', r1: 0, c1: 0, r2: normRows.length - 1, c2: colCount - 1, rowsSet: new Set(), colsSet: new Set(), anchor: { r: 0, c: 0 } };
          syncSelectionVisuals();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && isMultiSelected()) {
          e.preventDefault();
          await copySelectedToClipboard(false);
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && isMultiSelected()) {
          e.preventDefault();
          await copySelectedToClipboard(true);
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          container.querySelector('#shUndoBtn')?.click();
        }
      });
    });

    // Multi-Row Selection (Tap / Drag / Multi-Select / Shift+Click / Ctrl+Click)
    container.querySelectorAll('[data-rowhdr]').forEach((el) => {
      const r = Number(el.dataset.rowhdr);
      el.addEventListener('pointerdown', (e) => {
        if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !shMultiSelectMode) {
          dragMode = 'rows';
          dragStartIdx = r;
        }
      });
      el.addEventListener('click', (e) => {
        if ((e.shiftKey || shMultiSelectMode) && shAnchorHeader?.type === 'row') {
          const s = new Set(e.ctrlKey || e.metaKey ? selState.rowsSet : []);
          for (let i = Math.min(shAnchorHeader.idx, r); i <= Math.max(shAnchorHeader.idx, r); i++) s.add(i);
          selState = { mode: 'rows', r1: r, c1: 0, r2: r, c2: colCount - 1, rowsSet: s, colsSet: new Set(), anchor: { r, c: 0 } };
        } else if (e.ctrlKey || e.metaKey) {
          const s = new Set(selState.mode === 'rows' ? selState.rowsSet : []);
          if (s.has(r)) s.delete(r); else s.add(r);
          selState = { mode: 'rows', r1: r, c1: 0, r2: r, c2: colCount - 1, rowsSet: s, colsSet: new Set(), anchor: { r, c: 0 } };
          shAnchorHeader = { type: 'row', idx: r };
        } else {
          selState = { mode: 'rows', r1: r, c1: 0, r2: r, c2: colCount - 1, rowsSet: new Set([r]), colsSet: new Set(), anchor: { r, c: 0 } };
          shAnchorHeader = { type: 'row', idx: r };
        }
        activeCell = { r, c: 0 };
        syncSelectionVisuals();
      });
    });

    // Multi-Column Selection (Tap / Drag / Multi-Select / Shift+Click / Ctrl+Click)
    container.querySelectorAll('[data-colhdr]').forEach((el) => {
      const c = Number(el.dataset.colhdr);
      el.addEventListener('pointerdown', (e) => {
        if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !shMultiSelectMode) {
          dragMode = 'cols';
          dragStartIdx = c;
        }
      });
      el.addEventListener('click', (e) => {
        if ((e.shiftKey || shMultiSelectMode) && shAnchorHeader?.type === 'col') {
          const s = new Set(e.ctrlKey || e.metaKey ? selState.colsSet : []);
          for (let i = Math.min(shAnchorHeader.idx, c); i <= Math.max(shAnchorHeader.idx, c); i++) s.add(i);
          selState = { mode: 'cols', r1: 0, c1: c, r2: normRows.length - 1, c2: c, rowsSet: new Set(), colsSet: s, anchor: { r: 0, c } };
        } else if (e.ctrlKey || e.metaKey) {
          const s = new Set(selState.mode === 'cols' ? selState.colsSet : []);
          if (s.has(c)) s.delete(c); else s.add(c);
          selState = { mode: 'cols', r1: 0, c1: c, r2: normRows.length - 1, c2: c, rowsSet: new Set(), colsSet: s, anchor: { r: 0, c } };
          shAnchorHeader = { type: 'col', idx: c };
        } else {
          selState = { mode: 'cols', r1: 0, c1: c, r2: normRows.length - 1, c2: c, rowsSet: new Set(), colsSet: new Set([c]), anchor: { r: 0, c } };
          shAnchorHeader = { type: 'col', idx: c };
        }
        activeCell = { r: 0, c };
        syncSelectionVisuals();
      });
    });

    container.querySelector('#shCornerAll')?.addEventListener('click', () => {
      selState = { mode: 'cells', r1: 0, c1: 0, r2: normRows.length - 1, c2: colCount - 1, rowsSet: new Set(), colsSet: new Set(), anchor: { r: 0, c: 0 } };
      syncSelectionVisuals();
    });

    syncSelectionVisuals();

    // Grid Paste Listener (HTML Table / TSV / CSV)
    container.querySelector('#shGridTable')?.addEventListener('paste', async (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const html = cd.getData('text/html');
      const text = cd.getData('text/plain');
      const matrix = StudioCore.ClipboardService.parseTabularData({ html, text });
      if (matrix.length > 1 || (matrix[0] && matrix[0].length > 1) || (html && /<table\b/i.test(html))) {
        e.preventDefault();
        await applyPastePayload(matrix);
      }
    });

    const openPasteModal = () => {
      const mEl = container.querySelector('#shPasteModal');
      if (!mEl || !window.bootstrap?.Modal) return;
      const modal = window.bootstrap.Modal.getOrCreateInstance(mEl);
      container.querySelector('#shPasteTargetCell').textContent = `${colLabel(activeCell.c)}${activeCell.r + 1}`;
      container.querySelector('#shPasteRichBox').innerHTML = '';
      container.querySelector('#shPastePlainBox').value = '';
      modal.show();
    };

    const handlePasteAction = async () => {
      try {
        if (navigator.clipboard?.read) {
          const items = await navigator.clipboard.read();
          let html = '';
          let text = '';
          for (const item of items) {
            if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
            if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
          }
          const m = StudioCore.ClipboardService.parseTabularData({ html, text });
          if (m.length) { await applyPastePayload(m); return; }
        } else if (navigator.clipboard?.readText) {
          const text = await navigator.clipboard.readText();
          const m = StudioCore.ClipboardService.parseTabularData({ text });
          if (m.length) { await applyPastePayload(m); return; }
        }
      } catch (_) {}
      if (internalSheetClipboard?.rows2d?.length) {
        await applyPastePayload(internalSheetClipboard.rows2d);
        return;
      }
      openPasteModal();
    };

    container.querySelector('#shPasteTableBtn')?.addEventListener('click', handlePasteAction);
    container.querySelector('#shPillPaste')?.addEventListener('click', handlePasteAction);

    container.querySelector('#shPasteConfirmBtn')?.addEventListener('click', async () => {
      const richHtml = container.querySelector('#shPasteRichBox')?.innerHTML || '';
      const plain = container.querySelector('#shPastePlainBox')?.value || container.querySelector('#shPasteRichBox')?.innerText || '';
      const m = StudioCore.ClipboardService.parseTabularData({ html: richHtml, text: plain });
      window.bootstrap.Modal.getInstance(container.querySelector('#shPasteModal'))?.hide();
      await applyPastePayload(m);
    });

    container.querySelector('#shCopyRangeBtn')?.addEventListener('click', () => copySelectedToClipboard(false));
    container.querySelector('#shCutRangeBtn')?.addEventListener('click', () => copySelectedToClipboard(true));
    container.querySelector('#shPillCopy')?.addEventListener('click', () => copySelectedToClipboard(false));
    container.querySelector('#shPillCut')?.addEventListener('click', () => copySelectedToClipboard(true));
    container.querySelector('#shPillFillD')?.addEventListener('click', () => container.querySelector('#shFillDownBtn')?.click());
    container.querySelector('#shPillClear')?.addEventListener('click', () => container.querySelector('#shClearBtn')?.click());

    const toggleMultiMode = () => {
      shMultiSelectMode = !shMultiSelectMode;
      Utils.showToast(shMultiSelectMode ? 'Multi-Select ON: tap rows, cols, or cells to extend range' : 'Multi-Select OFF', 'info');
      renderView();
    };
    container.querySelector('#shMultiModeBtn')?.addEventListener('click', toggleMultiMode);
    container.querySelector('#shMobMultiBtn')?.addEventListener('click', toggleMultiMode);

    const applyFormulaBar = async () => {
      pushUndo();
      normRows[activeCell.r][activeCell.c] = formulaBar.value;
      await persistBook();
      renderView();
    };
    formulaBar?.addEventListener('change', applyFormulaBar);
    container.querySelector('#shFxOkBtn')?.addEventListener('click', applyFormulaBar);
    container.querySelector('#shFxCancelBtn')?.addEventListener('click', () => { formulaBar.value = normRows[activeCell.r]?.[activeCell.c] ?? ''; });

    // Undo / Redo
    container.querySelector('#shUndoBtn')?.addEventListener('click', async () => {
      if (!shUndoStack.length) return;
      shRedoStack.push(JSON.stringify({ rows: normRows, styles: sheet.styles, hiddenRows: sheet.hiddenRows, hiddenCols: sheet.hiddenCols }));
      const prev = JSON.parse(shUndoStack.pop());
      book.sheets[activeSheetIdx].rows = prev.rows;
      book.sheets[activeSheetIdx].styles = prev.styles || {};
      book.sheets[activeSheetIdx].hiddenRows = prev.hiddenRows || [];
      book.sheets[activeSheetIdx].hiddenCols = prev.hiddenCols || [];
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });
    container.querySelector('#shRedoBtn')?.addEventListener('click', async () => {
      if (!shRedoStack.length) return;
      shUndoStack.push(JSON.stringify({ rows: normRows, styles: sheet.styles, hiddenRows: sheet.hiddenRows, hiddenCols: sheet.hiddenCols }));
      const nxt = JSON.parse(shRedoStack.pop());
      book.sheets[activeSheetIdx].rows = nxt.rows;
      book.sheets[activeSheetIdx].styles = nxt.styles || {};
      book.sheets[activeSheetIdx].hiddenRows = nxt.hiddenRows || [];
      book.sheets[activeSheetIdx].hiddenCols = nxt.hiddenCols || [];
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });

    // Range Styling Helpers
    const applyStyleToSelection = async (updater) => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => {
        const key = `${r},${c}`;
        sheet.styles[key] = updater({ ...(sheet.styles[key] || {}) });
      });
      await persistBook();
      renderView();
    };
    container.querySelector('#shFontFamily')?.addEventListener('change', (e) => applyStyleToSelection((s) => ({ ...s, fontFamily: e.target.value })));
    container.querySelector('#shFontSize')?.addEventListener('change', (e) => applyStyleToSelection((s) => ({ ...s, fontSize: e.target.value })));
    container.querySelector('#shBoldBtn')?.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, bold: !s.bold })));
    container.querySelector('#shItalicBtn')?.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, italic: !s.italic })));
    container.querySelector('#shUnderBtn')?.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, underline: !s.underline })));
    container.querySelector('#shStrikeBtn')?.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, strike: !s.strike })));
    container.querySelector('#shBorderBtn')?.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, border: !s.border })));
    container.querySelector('#shWrapBtn')?.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, wrap: !s.wrap })));
    container.querySelector('#shFmtCommaBtn')?.addEventListener('click', async () => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => {
        const n = Number(evaluateFormula(normRows[r][c], normRows));
        if (Number.isFinite(n) && String(normRows[r][c]).trim() !== '') normRows[r][c] = n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      });
      await persistBook();
      renderView();
    });
    container.querySelector('#shDecIncBtn')?.addEventListener('click', async () => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => {
        const n = Number(evaluateFormula(normRows[r][c], normRows));
        if (Number.isFinite(n) && String(normRows[r][c]).trim() !== '') normRows[r][c] = n.toFixed(2);
      });
      await persistBook();
      renderView();
    });
    container.querySelector('#shDecDecBtn')?.addEventListener('click', async () => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => {
        const n = Number(evaluateFormula(normRows[r][c], normRows));
        if (Number.isFinite(n) && String(normRows[r][c]).trim() !== '') normRows[r][c] = String(Math.round(n));
      });
      await persistBook();
      renderView();
    });
    container.querySelector('#shFilterBtn')?.addEventListener('click', async () => {
      const term = window.prompt(`Filter Column ${colLabel(activeCell.c)} contains (leave blank to show all rows):`, '');
      if (term === null) return;
      pushUndo();
      const q = term.trim().toLowerCase();
      if (!q) {
        sheet.hiddenRows = [];
      } else {
        const hidden = [];
        for (let r = 1; r < normRows.length; r++) {
          if (!String(normRows[r][activeCell.c] || '').toLowerCase().includes(q)) hidden.push(r);
        }
        sheet.hiddenRows = hidden;
      }
      await persistBook();
      renderView();
    });
    container.querySelectorAll('[data-shalign]').forEach((b) => b.addEventListener('click', () => applyStyleToSelection((s) => ({ ...s, align: b.getAttribute('data-shalign') }))));
    container.querySelector('#shTextColor')?.addEventListener('change', (e) => applyStyleToSelection((s) => ({ ...s, color: e.target.value })));
    container.querySelector('#shBgColor')?.addEventListener('change', (e) => applyStyleToSelection((s) => ({ ...s, bg: e.target.value })));

    // Row / Col / Range Operations
    container.querySelector('#shAddRowBtn')?.addEventListener('click', async () => { pushUndo(); normRows.push(new Array(colCount).fill('')); await persistBook(); renderView(); });
    container.querySelector('#shDelRowBtn')?.addEventListener('click', async () => {
      const targetRows = selState.mode === 'rows' && selState.rowsSet.size
        ? Array.from(selState.rowsSet).sort((a, b) => b - a)
        : [activeCell.r];
      if (normRows.length - targetRows.length < 1) { Utils.showToast('Cannot delete all rows', 'warning'); return; }
      pushUndo();
      targetRows.forEach((ri) => { if (ri >= 0 && ri < normRows.length) normRows.splice(ri, 1); });
      resetSelection(Math.min(activeCell.r, normRows.length - 1), activeCell.c);
      await persistBook();
      renderView();
    });
    container.querySelector('#shAddColBtn')?.addEventListener('click', async () => { pushUndo(); normRows.forEach((r) => r.push('')); await persistBook(); renderView(); });
    container.querySelector('#shDelColBtn')?.addEventListener('click', async () => {
      const targetCols = selState.mode === 'cols' && selState.colsSet.size
        ? Array.from(selState.colsSet).sort((a, b) => b - a)
        : [activeCell.c];
      if (colCount - targetCols.length < 1) { Utils.showToast('Cannot delete all columns', 'warning'); return; }
      pushUndo();
      targetCols.forEach((ci) => { if (ci >= 0 && ci < colCount) normRows.forEach((r) => r.splice(ci, 1)); });
      resetSelection(activeCell.r, Math.min(activeCell.c, Math.max(0, (normRows[0]?.length || 1) - 1)));
      await persistBook();
      renderView();
    });

    container.querySelector('#shHideSelBtn')?.addEventListener('click', async () => {
      pushUndo();
      if (selState.mode === 'cols') {
        selState.colsSet.forEach((c) => { if (!sheet.hiddenCols.includes(c)) sheet.hiddenCols.push(c); });
      } else if (selState.mode === 'rows') {
        selState.rowsSet.forEach((r) => { if (!sheet.hiddenRows.includes(r)) sheet.hiddenRows.push(r); });
      } else {
        if (!sheet.hiddenRows.includes(activeCell.r)) sheet.hiddenRows.push(activeCell.r);
      }
      await persistBook();
      renderView();
    });
    container.querySelector('#shUnhideBtn')?.addEventListener('click', async () => {
      pushUndo();
      sheet.hiddenRows = [];
      sheet.hiddenCols = [];
      await persistBook();
      renderView();
    });

    container.querySelector('#shFillDownBtn')?.addEventListener('click', async () => {
      const b = getSelectedBounds(normRows, selState);
      if (b.maxR <= b.minR) return;
      pushUndo();
      for (let c = b.minC; c <= b.maxC; c++) {
        const src = normRows[b.minR][c];
        for (let r = b.minR + 1; r <= b.maxR; r++) normRows[r][c] = src;
      }
      await persistBook();
      renderView();
    });
    container.querySelector('#shFillRightBtn')?.addEventListener('click', async () => {
      const b = getSelectedBounds(normRows, selState);
      if (b.maxC <= b.minC) return;
      pushUndo();
      for (let r = b.minR; r <= b.maxR; r++) {
        const src = normRows[r][b.minC];
        for (let c = b.minC + 1; c <= b.maxC; c++) normRows[r][c] = src;
      }
      await persistBook();
      renderView();
    });
    container.querySelector('#shClearBtn')?.addEventListener('click', async () => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => { normRows[r][c] = ''; });
      await persistBook();
      renderView();
    });
    container.querySelector('#shFreezeRowBtn')?.addEventListener('click', async () => {
      sheet.freezeTopRow = !sheet.freezeTopRow;
      await persistBook();
      Utils.showToast(sheet.freezeTopRow ? 'Row 1 frozen' : 'Row 1 unfrozen', 'info');
      renderView();
    });
    container.querySelector('#shColWidthBtn')?.addEventListener('click', async () => {
      const curW = sheet.colWidths[activeCell.c] || 96;
      const w = window.prompt(`Column ${colLabel(activeCell.c)} width in px (60-400):`, String(curW));
      if (w === null) return;
      const num = Math.max(60, Math.min(400, Number(w) || 96));
      sheet.colWidths[activeCell.c] = num;
      await persistBook();
      renderView();
    });
    container.querySelector('#shFindBtn')?.addEventListener('click', async () => {
      const find = window.prompt('Find in sheet:');
      if (!find) return;
      const rep = window.prompt('Replace with:', find);
      if (rep === null) return;
      pushUndo();
      let hits = 0;
      for (let r = 0; r < normRows.length; r++) {
        for (let c = 0; c < colCount; c++) {
          if (String(normRows[r][c]).includes(find)) {
            normRows[r][c] = String(normRows[r][c]).split(find).join(rep);
            hits++;
          }
        }
      }
      await persistBook();
      Utils.showToast(`Replaced ${hits} cell(s)`, 'info');
      renderView();
    });

    container.querySelector('#shBackBtn')?.addEventListener('click', async () => { await persistBook(); activeFileId = null; renderView(); });
    container.querySelector('#shSaveBtn')?.addEventListener('click', async () => { await persistBook(); Utils.showToast('Workbook saved', 'success'); });
    container.querySelectorAll('[data-shtab]').forEach((b) => b.addEventListener('click', async () => { await persistBook(); activeSheetIdx = Number(b.getAttribute('data-shtab')); resetSelection(0, 0); renderView(); }));
    container.querySelector('#shAddSheetBtn')?.addEventListener('click', async () => {
      await persistBook();
      const blankRows = Array.from({ length: 12 }, () => new Array(6).fill(''));
      book.sheets.push({ name: `Sheet${book.sheets.length + 1}`, rows: blankRows, styles: {} });
      activeSheetIdx = book.sheets.length - 1;
      resetSelection(0, 0);
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      Utils.showToast(`Added ${book.sheets[activeSheetIdx].name}`, 'success');
      renderView();
    });
    container.querySelector('#shRenSheetBtn')?.addEventListener('click', async () => {
      const n = window.prompt('Rename worksheet:', book.sheets[activeSheetIdx].name);
      if (n && n.trim()) { book.sheets[activeSheetIdx].name = n.trim(); await persistBook(); renderView(); }
    });
    container.querySelector('#shDupSheetBtn')?.addEventListener('click', async () => {
      await persistBook();
      book.sheets.push({ name: `${book.sheets[activeSheetIdx].name} Copy`, rows: normRows.map((r) => [...r]), styles: { ...sheet.styles } });
      activeSheetIdx = book.sheets.length - 1;
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });
    container.querySelector('#shDelSheetBtn')?.addEventListener('click', async () => {
      if (book.sheets.length <= 1) return;
      book.sheets.splice(activeSheetIdx, 1);
      activeSheetIdx = 0;
      resetSelection(0, 0);
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });

    container.querySelector('#shSortAscBtn')?.addEventListener('click', async () => {
      pushUndo();
      const c = activeCell.c;
      const hdr = normRows[0];
      const body = normRows.slice(1).sort((a, b) => String(a[c] || '').localeCompare(String(b[c] || ''), undefined, { numeric: true }));
      book.sheets[activeSheetIdx].rows = [hdr, ...body];
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });
    container.querySelector('#shSortDescBtn')?.addEventListener('click', async () => {
      pushUndo();
      const c = activeCell.c;
      const hdr = normRows[0];
      const body = normRows.slice(1).sort((a, b) => String(b[c] || '').localeCompare(String(a[c] || ''), undefined, { numeric: true }));
      book.sheets[activeSheetIdx].rows = [hdr, ...body];
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });
    container.querySelector('#shFmtCurrBtn')?.addEventListener('click', async () => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => {
        const n = Number(evaluateFormula(normRows[r][c], normRows));
        if (Number.isFinite(n) && String(normRows[r][c]).trim() !== '') normRows[r][c] = `₹${n.toFixed(2)}`;
      });
      await persistBook();
      renderView();
    });
    container.querySelector('#shFmtPctBtn')?.addEventListener('click', async () => {
      pushUndo();
      forEachSelectedCell(normRows, (r, c) => {
        const n = Number(evaluateFormula(normRows[r][c], normRows));
        if (Number.isFinite(n) && String(normRows[r][c]).trim() !== '') normRows[r][c] = `${(n * 100).toFixed(1)}%`;
      });
      await persistBook();
      renderView();
    });

    container.querySelector('#shExpXlsxBtn')?.addEventListener('click', async () => {
      await persistBook();
      const XLSX = await StudioCore.loadXLSX();
      const wb = XLSX.utils.book_new();
      for (const s of book.sheets) {
        const evaluated = s.rows.map((r, ri) => r.map((v, ci) => (String(v).startsWith('=') ? evaluateFormula(v, s.rows, new Set(), `${ri},${ci}`) : v)));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(evaluated), s.name);
      }
      XLSX.writeFile(wb, file.name.endsWith('.xlsx') ? file.name : `${file.name}.xlsx`);
    });
    container.querySelector('#shExpCsvBtn')?.addEventListener('click', async () => {
      await persistBook();
      const evaluated = normRows.map((r, ri) => r.map((v, ci) => (String(v).startsWith('=') ? evaluateFormula(v, normRows, new Set(), `${ri},${ci}`) : v)));
      Utils.downloadFile(`${file.name.replace(/\.[^.]+$/, '')}.csv`, Utils.toCsv(evaluated[0] || [], evaluated.slice(1)), 'text/csv;charset=utf-8');
    });
    container.querySelector('#shExpPdfBtn')?.addEventListener('click', async () => {
      await persistBook();
      const evaluatedSheets = book.sheets.map((s) => ({
        name: s.name,
        rows: s.rows.map((r, ri) => r.map((v, ci) => (String(v).startsWith('=') ? evaluateFormula(v, s.rows, new Set(), `${ri},${ci}`) : v)))
      }));
      const res = await StudioCore.PdfEngine.exportTablePdf({
        sheets: evaluatedSheets,
        pageSize: 'a4',
        orientation: 'landscape',
        repeatHeader: true,
        title: file.name
      });
      Utils.downloadFile(`${file.name.replace(/\.[^.]+$/, '')}.pdf`, res.blob, 'application/pdf');
      Utils.showToast(`Exported complete worksheet across ${res.pageCount} PDF page(s)!`, 'success');
    });

    // Mobile Google Sheets Formula Pill + Strip + Top Menu Wire-up
    const mobFxInp = container.querySelector('#shMobFxInput');
    const mobNameBox = container.querySelector('#shMobNameBox');
    container.querySelectorAll('.spt-sh-cell-input').forEach((inp) => {
      inp.addEventListener('focus', () => {
        const raw = normRows[Number(inp.dataset.r)]?.[Number(inp.dataset.c)] ?? '';
        if (mobFxInp) mobFxInp.value = raw;
        if (mobNameBox) mobNameBox.textContent = formatRangeLabel();
      });
    });
    const applyMobFormula = async () => {
      if (!mobFxInp) return;
      pushUndo();
      normRows[activeCell.r][activeCell.c] = mobFxInp.value;
      await persistBook();
      renderView();
    };
    mobFxInp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyMobFormula(); } });
    container.querySelector('#shMobFxOkBtn')?.addEventListener('click', applyMobFormula);

    container.querySelector('#shMobUndoTop')?.addEventListener('click', () => container.querySelector('#shUndoBtn')?.click());
    container.querySelector('#shMobRedoTop')?.addEventListener('click', () => container.querySelector('#shRedoBtn')?.click());
    container.querySelector('#shMenuAddRow')?.addEventListener('click', () => container.querySelector('#shAddRowBtn')?.click());
    container.querySelector('#shMenuDelRow')?.addEventListener('click', () => container.querySelector('#shDelRowBtn')?.click());
    container.querySelector('#shMenuAddCol')?.addEventListener('click', () => container.querySelector('#shAddColBtn')?.click());
    container.querySelector('#shMenuDelCol')?.addEventListener('click', () => container.querySelector('#shDelColBtn')?.click());
    container.querySelector('#shMenuAddSheet')?.addEventListener('click', () => container.querySelector('#shAddSheetBtn')?.click());
    container.querySelector('#shMobNewSheet')?.addEventListener('click', () => container.querySelector('#shAddSheetBtn')?.click());
    container.querySelector('#shMenuPdf')?.addEventListener('click', () => container.querySelector('#shExpPdfBtn')?.click());
    container.querySelector('#shMenuXlsx')?.addEventListener('click', () => container.querySelector('#shExpXlsxBtn')?.click());
    container.querySelector('#shMenuCsv')?.addEventListener('click', () => container.querySelector('#shExpCsvBtn')?.click());
    container.querySelector('#shMenuFillD')?.addEventListener('click', () => container.querySelector('#shFillDownBtn')?.click());
    container.querySelector('#shMenuFillR')?.addEventListener('click', () => container.querySelector('#shFillRightBtn')?.click());
    container.querySelector('#shMenuSortAsc')?.addEventListener('click', () => container.querySelector('#shSortAscBtn')?.click());
    container.querySelector('#shMenuFind')?.addEventListener('click', () => container.querySelector('#shFindBtn')?.click());

    container.querySelector('#shMobCopyBtn')?.addEventListener('click', () => copySelectedToClipboard(false));
    container.querySelector('#shMobPasteBtn')?.addEventListener('click', () => container.querySelector('#shPasteTableBtn')?.click());
    container.querySelector('#shMobBoldBtn')?.addEventListener('click', () => container.querySelector('#shBoldBtn')?.click());
    container.querySelector('#shMobItalicBtn')?.addEventListener('click', () => container.querySelector('#shItalicBtn')?.click());
    container.querySelector('#shMobClearBtn')?.addEventListener('click', () => container.querySelector('#shClearBtn')?.click());

    // Microsoft 365 Excel Android Drawer + Formula Chips Wire-up
    container.querySelector('#shMobHomeBtn')?.addEventListener('click', () => { shMobDrawerOpen = !shMobDrawerOpen; renderView(); });
    container.querySelector('#shDrawerClose')?.addEventListener('click', () => { shMobDrawerOpen = false; renderView(); });
    container.querySelectorAll('[data-shdtab]').forEach((b) => b.addEventListener('click', () => { shMobDrawerTab = b.getAttribute('data-shdtab'); renderView(); }));
    container.querySelectorAll('[data-shfxchip]').forEach((b) => b.addEventListener('click', () => {
      if (!mobFxInp) return;
      mobFxInp.value = b.getAttribute('data-shfxchip');
      mobFxInp.focus();
    }));

    const mapClick = (srcId, targetId) => container.querySelector(srcId)?.addEventListener('click', () => container.querySelector(targetId)?.click());
    mapClick('#shDrwBold', '#shBoldBtn');
    mapClick('#shDrwItalic', '#shItalicBtn');
    mapClick('#shDrwUnder', '#shUnderBtn');
    mapClick('#shDrwStrike', '#shStrikeBtn');
    mapClick('#shDrwBorder', '#shBorderBtn');
    mapClick('#shDrwWrap', '#shWrapBtn');
    mapClick('#shDrwCurr', '#shFmtCurrBtn');
    mapClick('#shDrwPct', '#shFmtPctBtn');
    mapClick('#shDrwComma', '#shFmtCommaBtn');
    mapClick('#shDrwClear', '#shClearBtn');
    mapClick('#shDrwAddRow', '#shAddRowBtn');
    mapClick('#shDrwDelRow', '#shDelRowBtn');
    mapClick('#shDrwAddCol', '#shAddColBtn');
    mapClick('#shDrwDelCol', '#shDelColBtn');
    mapClick('#shDrwAddSheet', '#shAddSheetBtn');
    mapClick('#shDrwRenSheet', '#shRenSheetBtn');
    mapClick('#shDrwSortAsc', '#shSortAscBtn');
    mapClick('#shDrwSortDesc', '#shSortDescBtn');
    mapClick('#shDrwFilter', '#shFilterBtn');
    mapClick('#shDrwFillD', '#shFillDownBtn');
    mapClick('#shDrwFillR', '#shFillRightBtn');
    mapClick('#shDrwHide', '#shHideSelBtn');
    mapClick('#shDrwFind', '#shFindBtn');
    mapClick('#shDrwFreeze', '#shFreezeRowBtn');
    mapClick('#shDrwColW', '#shColWidthBtn');
    mapClick('#shDrwXlsx', '#shExpXlsxBtn');
    mapClick('#shDrwCsv', '#shExpCsvBtn');
    mapClick('#shDrwPdf', '#shExpPdfBtn');
  }

  // ==================== 4. VS CODE-LIKE CODE IDE & COMPLETE PROJECT ZIP ====================
  function getCmMode(filename) {
    const ext = (filename.split('.').pop() || '').toLowerCase();
    if (ext === 'html' || ext === 'htm') return 'htmlmixed';
    if (ext === 'css') return 'css';
    if (ext === 'js' || ext === 'ts') return 'javascript';
    if (ext === 'json') return 'application/json';
    if (ext === 'md') return 'markdown';
    if (ext === 'sql') return 'text/x-sql';
    if (ext === 'php') return 'application/x-httpd-php';
    if (ext === 'xml') return 'xml';
    return 'text/plain';
  }

  function renderCodeEditor(container, file) {
    const isProject = file.type === 'project';
    let proj = null;
    if (isProject) {
      try { proj = JSON.parse(file.content); } catch (_) { proj = { files: {} }; }
      if (!proj.files) proj.files = {};
    }
    const allPaths = isProject ? Object.keys(proj.files).sort() : [file.name];
    if (!ideActivePath || !allPaths.includes(ideActivePath)) ideActivePath = allPaths[0] || file.name;
    if (!ideOpenTabs.length) ideOpenTabs = [ideActivePath];
    ideOpenTabs = ideOpenTabs.filter((p) => allPaths.includes(p));
    if (!ideOpenTabs.includes(ideActivePath) && ideActivePath) ideOpenTabs.push(ideActivePath);

    const currentText = isProject ? (proj.files[ideActivePath] ?? '') : (file.content || '');
    const LangReg = window.SPT.LanguageRegistry;
    const IdeEng = window.SPT.IdeEngine;
    const detectedLang = LangReg ? LangReg.detectFromFilename(ideActivePath) : { id: 'javascript', name: 'JavaScript', cmMode: getCmMode(ideActivePath), engine: 'worker', offline: true, templates: {} };
    const activeLang = (ideLangOverride && LangReg) ? LangReg.getById(ideLangOverride) : detectedLang;
    const langMode = activeLang.cmMode || getCmMode(ideActivePath);
    const runtimeStatusLabel = IdeEng ? IdeEng.getRuntimeStatus(activeLang.id) : 'Offline';

    const buildProjectPreview = () => {
      if (ideLastResult?.previewHtml) return ideLastResult.previewHtml;
      if (!isProject) {
        if (file.type === 'html' || activeLang.id === 'html') return currentText;
        return `<pre style="font-family:monospace;padding:12px;">${Utils.escapeHtml(currentText)}</pre>`;
      }
      let html = proj.files['index.html'] || allPaths.filter((p) => p.endsWith('.html')).map((p) => proj.files[p])[0] || '<h3>No index.html in project</h3>';
      const cssJoined = allPaths.filter((p) => p.endsWith('.css')).map((p) => proj.files[p]).join('\n');
      const jsJoined = allPaths.filter((p) => p.endsWith('.js')).map((p) => proj.files[p]).join('\n');
      const consoleHook = `<script>(function(){var send=function(t,a){try{parent.postMessage({sptConsole:{type:t,msg:Array.from(a).map(String).join(' ')}},'*');}catch(_){}};var ol=console.log,oe=console.error;console.log=function(){send('log',arguments);ol.apply(console,arguments);};console.error=function(){send('error',arguments);oe.apply(console,arguments);};window.onerror=function(m){send('error',[m]);};})();<\/script>`;
      return `<!doctype html><html><head><meta charset="utf-8"><style>${cssJoined}</style>${consoleHook}</head><body>${html.replace(/<\/?(html|head|body)[^>]*>/gi, '')}<script>try{${jsJoined}}catch(e){console.error(e.message);}<\/script></body></html>`;
    };

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <div class="d-flex align-items-center gap-2 min-w-0">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="cdBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
          <span class="fw-bold text-truncate">${Utils.escapeHtml(file.name)}</span>
          <span class="badge ${activeLang.offline ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'} d-none d-sm-inline">${activeLang.offline === true ? 'Offline' : activeLang.offline === false ? 'Cloud' : 'WASM'}</span>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-1">
          <select class="form-select form-select-sm" id="cdLangSel" style="width:auto;" title="Programming Language">
            ${(LangReg ? LangReg.getAll() : [activeLang]).map((l) => `<option value="${l.id}" ${l.id === activeLang.id ? 'selected' : ''}>${Utils.escapeHtml(l.name)}</option>`).join('')}
          </select>
          <select class="form-select form-select-sm d-none d-md-block" id="cdTplSel" style="width:auto;" title="Insert Starter Template">
            <option value="">Templates...</option>
            ${Object.keys(activeLang.templates || {}).map((t) => `<option value="${Utils.escapeHtml(t)}">${Utils.escapeHtml(t)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-info text-white fw-semibold" id="cdTopNewFileBtn" title="Create New File in Project"><i class="bi bi-file-earmark-plus me-1"></i>+ File</button>
          <button type="button" class="btn btn-sm btn-primary" id="cdSaveBtn"><i class="bi bi-save me-1"></i>Save</button>
          <button type="button" class="btn btn-sm btn-success" id="cdRunBtn" ${ideIsRunning ? 'disabled' : ''}><i class="bi bi-play-fill me-1"></i>${ideIsRunning ? 'Running...' : 'Run'}</button>
          <button type="button" class="btn btn-sm btn-danger" id="cdStopBtn" ${ideIsRunning ? '' : 'disabled'} title="Stop Execution"><i class="bi bi-stop-fill"></i></button>
          <button type="button" class="btn btn-sm btn-warning fw-semibold" id="cdZipBtn"><i class="bi bi-file-earmark-zip me-1"></i>ZIP</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="cdToggleSideBtn" title="Toggle Explorer"><i class="bi bi-layout-sidebar"></i></button>
        </div>
      </div>

      <div class="spt-vscode-shell">
        <!-- VS Code Menu Bar -->
        <div class="spt-vscode-menubar">
          <div class="d-flex align-items-center gap-2">
            <span class="fw-bold text-info"><i class="bi bi-braces me-1"></i>VS Code</span>
            <div class="dropdown">
              <button class="btn btn-sm btn-link text-light text-decoration-none p-0 px-1 dropdown-toggle" type="button" data-bs-toggle="dropdown">File</button>
              <ul class="dropdown-menu dropdown-menu-dark">
                <li><button class="dropdown-item" type="button" id="cdMenuNewFile"><i class="bi bi-file-earmark-plus me-2"></i>New File</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuNewFolder"><i class="bi bi-folder-plus me-2"></i>New Folder</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuSave"><i class="bi bi-save me-2"></i>Save Project</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuZip"><i class="bi bi-file-earmark-zip me-2"></i>Export Project ZIP</button></li>
              </ul>
            </div>
            <div class="dropdown">
              <button class="btn btn-sm btn-link text-light text-decoration-none p-0 px-1 dropdown-toggle" type="button" data-bs-toggle="dropdown">Edit</button>
              <ul class="dropdown-menu dropdown-menu-dark">
                <li><button class="dropdown-item" type="button" id="cdMenuFind"><i class="bi bi-search me-2"></i>Find in Files</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuFormat"><i class="bi bi-code-square me-2"></i>Format JSON / Indent</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuWrap"><i class="bi bi-text-wrap me-2"></i>Toggle Word Wrap</button></li>
              </ul>
            </div>
            <div class="dropdown">
              <button class="btn btn-sm btn-link text-light text-decoration-none p-0 px-1 dropdown-toggle" type="button" data-bs-toggle="dropdown">View</button>
              <ul class="dropdown-menu dropdown-menu-dark">
                <li><button class="dropdown-item" type="button" id="cdMenuToggleSide"><i class="bi bi-layout-sidebar me-2"></i>Toggle Explorer</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuToggleBot"><i class="bi bi-terminal me-2"></i>Toggle Preview/Console</button></li>
                <li><button class="dropdown-item" type="button" id="cdMenuTheme"><i class="bi bi-moon-stars me-2"></i>Toggle Dark/Light</button></li>
              </ul>
            </div>
          </div>
          <span class="text-secondary d-none d-sm-inline font-monospace">${allPaths.length} file(s)</span>
        </div>

        <div class="spt-vscode-main">
          <!-- Activity Bar -->
          <div class="spt-vscode-activity">
            <button type="button" class="spt-vscode-act-btn ${ideActivity === 'explorer' ? 'active' : ''}" data-cdact="explorer" title="Explorer"><i class="bi bi-files"></i></button>
            <button type="button" class="spt-vscode-act-btn ${ideActivity === 'search' ? 'active' : ''}" data-cdact="search" title="Search in Project"><i class="bi bi-search"></i></button>
            <button type="button" class="spt-vscode-act-btn ${ideActivity === 'settings' ? 'active' : ''}" data-cdact="settings" title="Editor Settings"><i class="bi bi-gear"></i></button>
          </div>

          <!-- Collapsible Project Sidebar -->
          ${ideSidebarOpen ? `
            <div class="spt-vscode-sidebar p-2 small">
              ${ideActivity === 'explorer' ? `
                <div class="d-flex justify-content-between align-items-center mb-2 pb-1 border-bottom border-secondary">
                  <span class="fw-bold text-uppercase" style="font-size:0.7rem;">Explorer</span>
                  <div class="d-flex align-items-center gap-2">
                    <button type="button" class="btn btn-sm btn-link text-info p-0" id="cdNewFileBtn" title="New File (e.g. css/app.css)"><i class="bi bi-file-earmark-plus"></i></button>
                    <button type="button" class="btn btn-sm btn-link text-warning p-0" id="cdNewFolderBtn" title="New Folder"><i class="bi bi-folder-plus"></i></button>
                    <label class="btn btn-sm btn-link text-light p-0 mb-0" title="Upload Files into Project"><i class="bi bi-upload"></i><input type="file" id="cdUploadFilesInp" multiple hidden></label>
                  </div>
                </div>

                <!-- Inline New File / Folder Input (no prompt popup needed on Android/Desktop) -->
                <div class="d-none mb-2 p-1 rounded bg-black bg-opacity-50 border border-secondary" id="cdInlineCreateRow">
                  <div class="input-group input-group-sm">
                    <input type="text" class="form-control form-control-sm bg-dark text-light border-secondary" id="cdInlineCreateInp" placeholder="e.g. css/app.css">
                    <button type="button" class="btn btn-success btn-sm px-2" id="cdInlineCreateOk" title="Create"><i class="bi bi-check-lg"></i></button>
                    <button type="button" class="btn btn-outline-secondary btn-sm px-2" id="cdInlineCreateCancel" title="Cancel"><i class="bi bi-x"></i></button>
                  </div>
                  <div class="d-flex flex-wrap gap-1 mt-1">
                    <button type="button" class="btn btn-outline-secondary py-0 px-1" style="font-size:0.65rem;" data-cdtpl="page.html">+HTML</button>
                    <button type="button" class="btn btn-outline-secondary py-0 px-1" style="font-size:0.65rem;" data-cdtpl="css/custom.css">+CSS</button>
                    <button type="button" class="btn btn-outline-secondary py-0 px-1" style="font-size:0.65rem;" data-cdtpl="js/app.js">+JS</button>
                    <button type="button" class="btn btn-outline-secondary py-0 px-1" style="font-size:0.65rem;" data-cdtpl="data/config.json">+JSON</button>
                  </div>
                </div>

                <!-- Hierarchical Folder + File Tree -->
                ${(() => {
                  const seenFolders = new Set();
                  const rowsHtml = [];
                  for (const p of allPaths) {
                    const parts = p.split('/');
                    if (parts.length > 1) {
                      const dir = parts.slice(0, -1).join('/');
                      if (!seenFolders.has(dir)) {
                        seenFolders.add(dir);
                        rowsHtml.push(`
                          <div class="d-flex justify-content-between align-items-center py-1 px-1 text-warning-emphasis fw-semibold" style="font-size:0.78rem;">
                            <span class="text-truncate"><i class="bi bi-folder2-open me-1 text-warning"></i>${Utils.escapeHtml(dir)}/</span>
                            <button type="button" class="btn btn-link text-info p-0 ms-1" data-cdnewindir="${Utils.escapeHtml(dir)}" title="New file in ${Utils.escapeHtml(dir)}"><i class="bi bi-plus-lg"></i></button>
                          </div>
                        `);
                      }
                    }
                    const isKeep = p.endsWith('/.keep');
                    const indent = parts.length > 1 ? 'ps-3' : '';
                    const label = parts[parts.length - 1];
                    if (isKeep) continue;
                    rowsHtml.push(`
                      <div class="d-flex justify-content-between align-items-center py-1 px-1 rounded ${indent} ${p === ideActivePath ? 'bg-primary text-white' : ''}" style="cursor:pointer;" data-cdpath="${Utils.escapeHtml(p)}">
                        <span class="text-truncate"><i class="bi ${getFileIcon((label.split('.').pop() || '').toLowerCase())} me-1"></i>${Utils.escapeHtml(label)}</span>
                        <span class="d-inline-flex gap-1 ms-1">
                          ${isProject ? `<button type="button" class="btn btn-link text-light opacity-75 p-0" data-cdrenfile="${Utils.escapeHtml(p)}" title="Rename"><i class="bi bi-pencil" style="font-size:0.7rem;"></i></button>` : ''}
                          ${isProject && allPaths.length > 1 ? `<button type="button" class="btn btn-link text-danger p-0" data-cddelfile="${Utils.escapeHtml(p)}" title="Delete">×</button>` : ''}
                        </span>
                      </div>
                    `);
                  }
                  return rowsHtml.join('');
                })()}
              ` : ideActivity === 'search' ? `
                <div class="fw-bold text-uppercase mb-2" style="font-size:0.7rem;">Search Project</div>
                <input type="search" class="form-control form-control-sm mb-2 bg-dark text-light border-secondary" id="cdProjSearch" placeholder="Find text...">
                <div id="cdProjSearchRes" class="text-muted"></div>
              ` : `
                <div class="fw-bold text-uppercase mb-2" style="font-size:0.7rem;">Editor Settings</div>
                <label class="d-block mb-2">Font Size: <span id="cdFsVal">${ideFontSize}px</span>
                  <input type="range" class="form-range" min="11" max="20" value="${ideFontSize}" id="cdFsRange">
                </label>
                <label class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="cdThemeChk" ${ideDarkTheme ? 'checked' : ''}><span class="form-check-label">Dark Theme</span></label>
                <label class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" id="cdWrapChk" ${ideWordWrap ? 'checked' : ''}><span class="form-check-label">Word Wrap</span></label>
              `}
            </div>
          ` : ''}

          <!-- Main Editor + Bottom Preview/Console -->
          <div class="flex-grow-1 min-w-0 d-flex flex-column">
            <!-- Tabs + Inline New File Tab Button -->
            <div class="d-flex align-items-center overflow-auto border-bottom border-secondary bg-dark px-1 pt-1 gap-1">
              ${ideOpenTabs.map((tp) => `
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn btn-sm ${tp === ideActivePath ? 'btn-secondary text-white' : 'btn-outline-secondary border-0 text-light'} rounded-top py-1 px-2" data-cdtab="${Utils.escapeHtml(tp)}">
                    ${Utils.escapeHtml(tp.split('/').pop())} ${ideDirtyPaths.has(tp) ? '<span class="text-warning">●</span>' : ''}
                  </button>
                  ${ideOpenTabs.length > 1 ? `<button type="button" class="btn btn-sm ${tp === ideActivePath ? 'btn-secondary text-light' : 'btn-outline-secondary border-0 text-secondary'} rounded-top py-1 px-1" data-cdclosetab="${Utils.escapeHtml(tp)}" title="Close Tab">×</button>` : ''}
                </div>
              `).join('')}
              <button type="button" class="btn btn-sm btn-outline-secondary border-0 text-info py-1 px-2" id="cdTabPlusBtn" title="New File"><i class="bi bi-plus-lg"></i></button>
            </div>

            <!-- VS Code Breadcrumbs -->
            <div class="spt-vscode-breadcrumbs font-monospace">
              <i class="bi bi-folder2 text-warning"></i>
              <span>${Utils.escapeHtml(file.name)}</span>
              ${ideActivePath.split('/').map((seg) => `<i class="bi bi-chevron-right" style="font-size:0.65rem;"></i><span>${Utils.escapeHtml(seg)}</span>`).join('')}
            </div>

            <!-- CodeMirror / Textarea Host -->
            <div class="spt-vscode-cm-wrap" id="cdEditorHost">
              <textarea class="form-control font-monospace border-0 rounded-0" id="cdFallbackEd" rows="14" style="background:${ideDarkTheme ? '#1e1e1e' : '#ffffff'};color:${ideDarkTheme ? '#d4d4d4' : '#1e293b'};font-size:${ideFontSize}px;">${Utils.escapeHtml(currentText)}</textarea>
            </div>

            <!-- Bottom Panel: Output | Input (stdin) | Preview | Console | Runtimes -->
            <div class="border-top border-secondary bg-dark p-2">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-1 ${ideBottomOpen ? 'mb-1' : ''}">
                <div class="btn-group btn-group-sm flex-wrap">
                  <button type="button" class="btn ${ideBottomTab === 'output' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="output">Output</button>
                  <button type="button" class="btn ${ideBottomTab === 'stdin' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="stdin">Input</button>
                  <button type="button" class="btn ${ideBottomTab === 'preview' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="preview">Preview</button>
                  <button type="button" class="btn ${ideBottomTab === 'console' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="console">Console (${ideConsoleLogs.length})</button>
                  <button type="button" class="btn ${ideBottomTab === 'runtimes' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="runtimes">Runtimes</button>
                </div>
                <div class="d-flex align-items-center gap-1">
                  ${ideBottomOpen && ideBottomTab === 'output' ? '<button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" id="cdClearOutBtn">Clear</button>' : ''}
                  ${ideBottomOpen && ideBottomTab === 'preview' ? `
                    <div class="btn-group btn-group-sm">
                      <button type="button" class="btn ${idePreviewMode === 'desktop' ? 'btn-info text-white' : 'btn-outline-secondary'}" data-cdvp="desktop">Desk</button>
                      <button type="button" class="btn ${idePreviewMode === 'mobile' ? 'btn-info text-white' : 'btn-outline-secondary'}" data-cdvp="mobile">Mob</button>
                    </div>
                  ` : ''}
                  <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" id="cdToggleBottomBtn" title="Toggle Bottom Panel"><i class="bi ${ideBottomOpen ? 'bi-chevron-down' : 'bi-chevron-up'}"></i></button>
                </div>
              </div>
              ${ideBottomOpen ? (ideBottomTab === 'output' ? `
                <div id="cdOutputBox" class="font-monospace small p-2 rounded" style="background:#0d1117;min-height:110px;max-height:210px;overflow:auto;">
                  ${ideIsRunning ? '<div class="text-info">Executing code...</div>' : ideLastResult ? `
                    <div class="d-flex flex-wrap gap-2 mb-1 pb-1 border-bottom border-secondary text-secondary" style="font-size:0.72rem;">
                      <span class="badge ${ideLastResult.ok ? 'bg-success' : 'bg-danger'}">Exit: ${ideLastResult.exitCode}</span>
                      <span>${Utils.escapeHtml(ideLastResult.engine || '')} ${ideLastResult.runtimeVersion ? `(${Utils.escapeHtml(ideLastResult.runtimeVersion)})` : ''}</span>
                      <span>${ideLastResult.durationMs}ms • ${Utils.escapeHtml(ideLastResult.mode || '')}</span>
                    </div>
                    ${ideLastResult.stdout ? `<pre class="mb-1 text-light" style="white-space:pre-wrap;">${Utils.escapeHtml(ideLastResult.stdout)}</pre>` : ''}
                    ${ideLastResult.stderr ? `<pre class="mb-0 text-danger" style="white-space:pre-wrap;">${Utils.escapeHtml(ideLastResult.stderr)}</pre>` : ''}
                    ${!ideLastResult.stdout && !ideLastResult.stderr ? '<div class="text-muted">(Program finished with empty output)</div>' : ''}
                  ` : '<div class="text-muted">Click <strong>Run</strong> (or Ctrl+Enter) to execute your program.</div>'}
                </div>
              ` : ideBottomTab === 'stdin' ? `
                <textarea class="form-control form-control-sm font-monospace bg-black text-light border-secondary" id="cdStdinBox" rows="4" placeholder="Enter Standard Input (stdin) lines here before clicking Run...">${Utils.escapeHtml(ideStdin)}</textarea>
              ` : ideBottomTab === 'preview' ? `
                <div class="d-flex justify-content-center bg-secondary-subtle rounded p-1">
                  <iframe id="cdPreviewFrame" sandbox="allow-scripts" style="border:0;border-radius:6px;background:#fff;height:210px;width:${idePreviewMode === 'mobile' ? '375px' : '100%'};"></iframe>
                </div>
              ` : ideBottomTab === 'runtimes' ? `
                <div class="table-responsive" style="max-height:190px;overflow:auto;">
                  <table class="table table-dark table-sm small mb-0">
                    <thead><tr><th>Language</th><th>Engine</th><th>Offline</th><th>Status</th></tr></thead>
                    <tbody>${(LangReg ? LangReg.getAll() : []).map((l) => `<tr><td>${Utils.escapeHtml(l.name)}</td><td>${Utils.escapeHtml(l.engine)}</td><td>${l.offline === true ? 'Yes' : l.offline === false ? 'No (Cloud)' : l.offline}</td><td>${IdeEng ? Utils.escapeHtml(IdeEng.getRuntimeStatus(l.id)) : '-'}</td></tr>`).join('')}</tbody>
                  </table>
                </div>
              ` : `
                <div id="cdConsoleBox" class="font-monospace small p-2 rounded" style="background:#111;max-height:170px;overflow:auto;">
                  ${ideConsoleLogs.map((l) => `<div class="${l.type === 'error' ? 'text-danger' : 'text-light'}">&gt; ${Utils.escapeHtml(l.msg)}</div>`).join('') || '<div class="text-muted">Console clean.</div>'}
                </div>
              `) : ''}
            </div>
          </div>
        </div>

        <!-- VS Code Android Coding Symbol Toolbar (Matches Reference Image 2) -->
        <div class="spt-vscode-mob-keys d-md-none no-print">
          <button type="button" data-cdkey="  ">Tab</button>
          <button type="button" data-cdkey="/">/</button>
          <button type="button" data-cdkey="{}">{}</button>
          <button type="button" data-cdkey="()">()</button>
          <button type="button" data-cdkey="<>">&lt;&gt;</button>
          <button type="button" data-cdkey=";">;</button>
          <button type="button" id="cdKeyLeft">←</button>
          <button type="button" id="cdKeyRight">→</button>
          <button type="button" class="text-success fw-bold" id="cdKeyRun">▶ Run</button>
          <button type="button" class="text-info" id="cdKeySave">Save</button>
        </div>

        <!-- Status Bar -->
        <div class="spt-vscode-statusbar">
          <span><i class="bi bi-code-slash me-1"></i>${Utils.escapeHtml(activeLang.name)} • ${Utils.escapeHtml(ideActivePath)} • ${Utils.escapeHtml(runtimeStatusLabel)}</span>
          <span id="cdCursorPos">Ln 1, Col 1 • UTF-8 • Spaces: 2 • ${ideDirtyPaths.size ? 'Unsaved' : 'Saved'}</span>
        </div>
      </div>

      <!-- Mobile Android-style IDE Action Bar -->
      <div class="spt-office-mobile-bar mt-2 no-print">
        <button type="button" class="btn btn-outline-info" id="cdMobNewFileBtn"><i class="bi bi-file-earmark-plus"></i><span>+File</span></button>
        <button type="button" class="btn btn-outline-secondary" id="cdMobSideBtn"><i class="bi bi-folder2-open"></i><span>Explorer</span></button>
        <button type="button" class="btn btn-success" id="cdMobRunBtn"><i class="bi bi-play-fill"></i><span>Run</span></button>
        <button type="button" class="btn btn-warning" id="cdMobZipBtn"><i class="bi bi-file-earmark-zip"></i><span>ZIP</span></button>
        <button type="button" class="btn btn-primary" id="cdMobSaveBtn"><i class="bi bi-save"></i><span>Save</span></button>
      </div>
    `;

    const fallbackEd = container.querySelector('#cdFallbackEd');
    const frame = container.querySelector('#cdPreviewFrame');
    if (frame) frame.srcdoc = buildProjectPreview();

    const getEditorValue = () => (cmInstance ? cmInstance.getValue() : fallbackEd.value);

    const syncBuffer = () => {
      const val = getEditorValue();
      if (isProject) {
        proj.files[ideActivePath] = val;
        file.content = JSON.stringify(proj);
      } else {
        file.content = val;
      }
    };

    const persist = async () => {
      syncBuffer();
      ideDirtyPaths.clear();
      await saveFileRecord(file);
    };

    // Mount CodeMirror 5 asynchronously (fallback textarea stays usable immediately)
    cmInstance = null;
    StudioCore.loadCodeMirror().then((CodeMirror) => {
      const hostEl = document.getElementById('cdEditorHost');
      if (!hostEl || !document.getElementById('cdFallbackEd')) return;
      cmInstance = CodeMirror.fromTextArea(document.getElementById('cdFallbackEd'), {
        mode: langMode,
        theme: ideDarkTheme ? 'dracula' : 'default',
        lineNumbers: true,
        autoCloseBrackets: true,
        matchBrackets: true,
        foldGutter: true,
        gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
        lineWrapping: ideWordWrap,
        indentUnit: 2,
        tabSize: 2,
        extraKeys: {
          'Ctrl-S': async () => { await persist(); Utils.showToast('Saved', 'success'); renderView(); },
          'Cmd-S': async () => { await persist(); Utils.showToast('Saved', 'success'); renderView(); },
          'Ctrl-Enter': () => container.querySelector('#cdRunBtn')?.click(),
          'Cmd-Enter': () => container.querySelector('#cdRunBtn')?.click()
        }
      });
      const cmWrap = cmInstance.getWrapperElement();
      cmWrap.style.fontSize = `${ideFontSize}px`;
      cmInstance.on('change', Utils.debounce(() => {
        ideDirtyPaths.add(ideActivePath);
        syncBuffer();
        const f = document.getElementById('cdPreviewFrame');
        if (f) f.srcdoc = buildProjectPreview();
      }, 450));
      cmInstance.on('cursorActivity', () => {
        const cur = cmInstance.getCursor();
        const pos = document.getElementById('cdCursorPos');
        if (pos) pos.textContent = `Ln ${cur.line + 1}, Col ${cur.ch + 1} • UTF-8 • Spaces: 2`;
      });
    }).catch(() => {});

    window.onmessage = (ev) => {
      if (ev.data && ev.data.sptConsole) {
        ideConsoleLogs.push(ev.data.sptConsole);
        if (ideConsoleLogs.length > 40) ideConsoleLogs.shift();
      }
    };

    container.querySelector('#cdBackBtn')?.addEventListener('click', async () => { await persist(); activeFileId = null; ideLangOverride = ''; renderView(); });
    container.querySelector('#cdSaveBtn')?.addEventListener('click', async () => { await persist(); Utils.showToast('Saved to workspace', 'success'); renderView(); });
    container.querySelector('#cdStdinBox')?.addEventListener('input', (e) => { ideStdin = e.target.value; });
    container.querySelector('#cdClearOutBtn')?.addEventListener('click', () => { ideLastResult = null; renderView(); });
    container.querySelector('#cdStopBtn')?.addEventListener('click', () => {
      if (IdeEng) IdeEng.stopExecution();
      ideIsRunning = false;
      Utils.showToast('Execution stopped', 'warning');
      renderView();
    });
    container.querySelector('#cdLangSel')?.addEventListener('change', (e) => {
      syncBuffer();
      ideLangOverride = e.target.value;
      renderView();
    });
    container.querySelector('#cdTplSel')?.addEventListener('change', async (e) => {
      const tplKey = e.target.value;
      if (!tplKey) return;
      const tplCode = activeLang.templates?.[tplKey];
      if (!tplCode) return;
      if (getEditorValue().trim() && !window.confirm(`Replace current editor code with "${tplKey}" template?`)) {
        e.target.value = '';
        return;
      }
      if (cmInstance) cmInstance.setValue(tplCode);
      else if (fallbackEd) fallbackEd.value = tplCode;
      syncBuffer();
      ideDirtyPaths.add(ideActivePath);
      renderView();
    });
    container.querySelector('#cdRunBtn')?.addEventListener('click', async () => {
      syncBuffer();
      const code = getEditorValue();
      const isWebHtml = activeLang.id === 'html' || activeLang.id === 'css';
      if (isWebHtml && (isProject || file.type === 'html')) {
        ideConsoleLogs = [];
        ideBottomTab = 'preview';
        ideBottomOpen = true;
        renderView();
        return;
      }
      if (!IdeEng) { Utils.showToast('Execution engine loading...', 'warning'); return; }
      ideIsRunning = true;
      ideBottomTab = 'output';
      ideBottomOpen = true;
      renderView();

      const extraFiles = isProject
        ? Object.entries(proj.files)
            .filter(([p]) => p.endsWith(`.${activeLang.ext}`) || p === ideActivePath)
            .map(([name, content]) => ({ name: name === ideActivePath ? name.split('/').pop() : name, content }))
        : [];
      const res = await IdeEng.execute({
        languageId: activeLang.id,
        code,
        filename: ideActivePath.split('/').pop(),
        files: extraFiles,
        stdin: ideStdin,
        onStatus: (msg) => Utils.showToast(msg, 'info')
      });
      ideIsRunning = false;
      ideLastResult = res;
      if (res.previewHtml) ideBottomTab = 'preview';
      renderView();
    });
    container.querySelector('#cdToggleSideBtn')?.addEventListener('click', () => { syncBuffer(); ideSidebarOpen = !ideSidebarOpen; renderView(); });
    container.querySelectorAll('[data-cdact]').forEach((b) => b.addEventListener('click', () => { syncBuffer(); ideActivity = b.getAttribute('data-cdact'); ideSidebarOpen = true; renderView(); }));
    container.querySelectorAll('[data-cdbot]').forEach((b) => b.addEventListener('click', () => { syncBuffer(); ideBottomTab = b.getAttribute('data-cdbot'); renderView(); }));
    container.querySelectorAll('[data-cdvp]').forEach((b) => b.addEventListener('click', () => { syncBuffer(); idePreviewMode = b.getAttribute('data-cdvp'); renderView(); }));

    container.querySelectorAll('[data-cdpath]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.closest('[data-cddelfile], [data-cdrenfile]')) return;
      syncBuffer();
      ideActivePath = el.getAttribute('data-cdpath');
      if (!ideOpenTabs.includes(ideActivePath)) ideOpenTabs.push(ideActivePath);
      renderView();
    }));
    container.querySelectorAll('[data-cdtab]').forEach((b) => b.addEventListener('click', () => {
      syncBuffer();
      ideActivePath = b.getAttribute('data-cdtab');
      renderView();
    }));
    const ensureProjectMode = () => {
      if (isProject && proj) return;
      const prevContent = getEditorValue();
      const origName = StudioCore.sanitizeEntryName(file.name || 'index.html');
      proj = { files: { [origName]: prevContent } };
      file.type = 'project';
      file.content = JSON.stringify(proj);
      ideActivePath = origName;
      if (!ideOpenTabs.includes(origName)) ideOpenTabs = [origName];
    };

    const addFileToProject = async (rawPath, initialContent = '') => {
      const clean = StudioCore.sanitizeEntryName((rawPath || '').trim());
      if (!clean) return;
      syncBuffer();
      ensureProjectMode();
      if (proj.files[clean] === undefined) proj.files[clean] = initialContent;
      ideActivePath = clean;
      if (!ideOpenTabs.includes(clean)) ideOpenTabs.push(clean);
      file.content = JSON.stringify(proj);
      await saveFileRecord(file);
      Utils.showToast(`Created ${clean}`, 'success');
      renderView();
    };

    const openInlineCreator = (prefill = '', isFolderMode = false) => {
      if (!ideSidebarOpen || ideActivity !== 'explorer') {
        syncBuffer();
        ideSidebarOpen = true;
        ideActivity = 'explorer';
        renderView();
        setTimeout(() => container.querySelector('#cdNewFileBtn')?.click(), 30);
        return;
      }
      const row = container.querySelector('#cdInlineCreateRow');
      const inp = container.querySelector('#cdInlineCreateInp');
      if (!row || !inp) return;
      row.dataset.mode = isFolderMode ? 'folder' : 'file';
      row.classList.remove('d-none');
      inp.placeholder = isFolderMode ? 'Folder name (e.g. components)' : 'File path (e.g. css/app.css)';
      inp.value = prefill;
      inp.focus();
    };

    container.querySelector('#cdNewFileBtn')?.addEventListener('click', () => openInlineCreator('', false));
    container.querySelector('#cdTopNewFileBtn')?.addEventListener('click', () => openInlineCreator('', false));
    container.querySelector('#cdMobNewFileBtn')?.addEventListener('click', () => openInlineCreator('', false));
    container.querySelector('#cdNewFolderBtn')?.addEventListener('click', () => openInlineCreator('', true));
    container.querySelectorAll('[data-cdnewindir]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      openInlineCreator(`${b.getAttribute('data-cdnewindir')}/`, false);
    }));
    container.querySelectorAll('[data-cdtpl]').forEach((b) => b.addEventListener('click', () => {
      addFileToProject(b.getAttribute('data-cdtpl'), '');
    }));

    const submitInlineCreate = async () => {
      const row = container.querySelector('#cdInlineCreateRow');
      const inp = container.querySelector('#cdInlineCreateInp');
      const val = (inp?.value || '').trim();
      if (!val) return;
      if (row?.dataset.mode === 'folder') {
        const dir = StudioCore.sanitizeEntryName(val).replace(/\/+$/, '');
        if (!dir) return;
        await addFileToProject(`${dir}/index.js`, `// ${dir}/index.js\n`);
      } else {
        await addFileToProject(val, '');
      }
    };
    container.querySelector('#cdInlineCreateOk')?.addEventListener('click', submitInlineCreate);
    container.querySelector('#cdInlineCreateCancel')?.addEventListener('click', () => container.querySelector('#cdInlineCreateRow')?.classList.add('d-none'));
    container.querySelector('#cdInlineCreateInp')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitInlineCreate(); }
      else if (e.key === 'Escape') container.querySelector('#cdInlineCreateRow')?.classList.add('d-none');
    });

    container.querySelector('#cdUploadFilesInp')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      syncBuffer();
      ensureProjectMode();
      for (const uf of files) {
        const txt = await uf.text();
        const clean = StudioCore.sanitizeEntryName(uf.name);
        proj.files[clean] = txt;
        ideActivePath = clean;
        if (!ideOpenTabs.includes(clean)) ideOpenTabs.push(clean);
      }
      file.content = JSON.stringify(proj);
      await saveFileRecord(file);
      Utils.showToast(`Added ${files.length} file(s) to project`, 'success');
      renderView();
    });

    container.querySelectorAll('[data-cdrenfile]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const oldPath = b.getAttribute('data-cdrenfile');
      const next = window.prompt('Rename / move file path:', oldPath);
      if (!next || !next.trim() || next.trim() === oldPath) return;
      const clean = StudioCore.sanitizeEntryName(next.trim());
      syncBuffer();
      proj.files[clean] = proj.files[oldPath] ?? '';
      delete proj.files[oldPath];
      ideOpenTabs = ideOpenTabs.map((t) => (t === oldPath ? clean : t));
      if (ideActivePath === oldPath) ideActivePath = clean;
      file.content = JSON.stringify(proj);
      await saveFileRecord(file);
      renderView();
    }));

    container.querySelectorAll('[data-cddelfile]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const target = b.getAttribute('data-cddelfile');
      delete proj.files[target];
      ideOpenTabs = ideOpenTabs.filter((x) => x !== target);
      if (ideActivePath === target) ideActivePath = Object.keys(proj.files)[0] || '';
      file.content = JSON.stringify(proj);
      await saveFileRecord(file);
      renderView();
    }));

    container.querySelector('#cdProjSearch')?.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      const box = container.querySelector('#cdProjSearchRes');
      if (!q) { box.innerHTML = ''; return; }
      const hits = allPaths.filter((p) => (isProject ? proj.files[p] : currentText).toLowerCase().includes(q));
      box.innerHTML = hits.map((h) => `<div class="text-info">${Utils.escapeHtml(h)}</div>`).join('') || 'No matches';
    });
    container.querySelector('#cdFsRange')?.addEventListener('input', (e) => { ideFontSize = Number(e.target.value); syncBuffer(); renderView(); });
    container.querySelector('#cdThemeChk')?.addEventListener('change', (e) => { ideDarkTheme = e.target.checked; syncBuffer(); renderView(); });
    container.querySelector('#cdWrapChk')?.addEventListener('change', (e) => { ideWordWrap = e.target.checked; syncBuffer(); renderView(); });

    container.querySelector('#cdZipBtn')?.addEventListener('click', async () => {
      await persist();
      const JSZip = await StudioCore.loadJSZip();
      const zip = new JSZip();
      if (isProject) {
        for (const [relPath, content] of Object.entries(proj.files)) {
          zip.file(StudioCore.sanitizeEntryName(relPath), String(content ?? ''));
        }
      } else {
        zip.file(StudioCore.sanitizeEntryName(file.name), String(file.content ?? ''));
      }
      const u8 = await zip.generateAsync({ type: 'uint8array' });
      Utils.downloadFile(`${file.name.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}.zip`, new Blob([u8], { type: 'application/zip' }), 'application/zip');
      Utils.showToast(`Exported ${allPaths.length} file(s) with folder structure!`, 'success');
    });

    container.querySelector('#cdTabPlusBtn')?.addEventListener('click', () => openInlineCreator('', false));
    container.querySelector('#cdToggleBottomBtn')?.addEventListener('click', () => { syncBuffer(); ideBottomOpen = !ideBottomOpen; renderView(); });

    const insertCodeSnippet = (snippet) => {
      if (cmInstance) {
        const doc = cmInstance.getDoc();
        doc.replaceSelection(snippet);
        cmInstance.focus();
      } else if (fallbackEd) {
        const s = fallbackEd.selectionStart ?? fallbackEd.value.length;
        const e = fallbackEd.selectionEnd ?? fallbackEd.value.length;
        fallbackEd.value = fallbackEd.value.slice(0, s) + snippet + fallbackEd.value.slice(e);
        fallbackEd.selectionStart = fallbackEd.selectionEnd = s + snippet.length;
        fallbackEd.focus();
      }
    };
    const moveCodeCursor = (delta) => {
      if (cmInstance) {
        const cur = cmInstance.getCursor();
        cmInstance.setCursor({ line: cur.line, ch: Math.max(0, cur.ch + delta) });
        cmInstance.focus();
      } else if (fallbackEd) {
        const pos = Math.max(0, (fallbackEd.selectionStart ?? 0) + delta);
        fallbackEd.selectionStart = fallbackEd.selectionEnd = pos;
        fallbackEd.focus();
      }
    };
    container.querySelectorAll('[data-cdkey]').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => insertCodeSnippet(b.getAttribute('data-cdkey')));
    });
    container.querySelector('#cdKeyLeft')?.addEventListener('click', () => moveCodeCursor(-1));
    container.querySelector('#cdKeyRight')?.addEventListener('click', () => moveCodeCursor(1));
    container.querySelector('#cdKeyRun')?.addEventListener('click', () => { ideBottomOpen = true; container.querySelector('#cdRunBtn')?.click(); });
    container.querySelector('#cdKeySave')?.addEventListener('click', () => container.querySelector('#cdSaveBtn')?.click());

    container.querySelector('#cdMenuNewFile')?.addEventListener('click', () => openInlineCreator('', false));
    container.querySelector('#cdMenuNewFolder')?.addEventListener('click', () => openInlineCreator('', true));
    container.querySelector('#cdMenuSave')?.addEventListener('click', () => container.querySelector('#cdSaveBtn')?.click());
    container.querySelector('#cdMenuZip')?.addEventListener('click', () => container.querySelector('#cdZipBtn')?.click());
    container.querySelector('#cdMenuFind')?.addEventListener('click', () => { syncBuffer(); ideActivity = 'search'; ideSidebarOpen = true; renderView(); });
    container.querySelector('#cdMenuWrap')?.addEventListener('click', () => { ideWordWrap = !ideWordWrap; syncBuffer(); renderView(); });
    container.querySelector('#cdMenuToggleSide')?.addEventListener('click', () => container.querySelector('#cdToggleSideBtn')?.click());
    container.querySelector('#cdMenuToggleBot')?.addEventListener('click', () => container.querySelector('#cdToggleBottomBtn')?.click());
    container.querySelector('#cdMenuTheme')?.addEventListener('click', () => { ideDarkTheme = !ideDarkTheme; syncBuffer(); renderView(); });
    container.querySelector('#cdMenuFormat')?.addEventListener('click', () => {
      if (!ideActivePath.endsWith('.json')) { Utils.showToast('Auto-indent formatted for JSON files', 'info'); return; }
      try {
        const pretty = JSON.stringify(JSON.parse(getEditorValue()), null, 2);
        if (cmInstance) cmInstance.setValue(pretty);
        else if (fallbackEd) fallbackEd.value = pretty;
        syncBuffer();
        Utils.showToast('Formatted JSON', 'success');
      } catch (err) { Utils.showToast(`JSON syntax error: ${err.message}`, 'danger'); }
    });

    container.querySelectorAll('[data-cdclosetab]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      syncBuffer();
      const target = b.getAttribute('data-cdclosetab');
      ideOpenTabs = ideOpenTabs.filter((x) => x !== target);
      if (ideActivePath === target) ideActivePath = ideOpenTabs[0] || allPaths[0] || '';
      renderView();
    }));

    container.querySelector('#cdMobSideBtn')?.addEventListener('click', () => container.querySelector('#cdToggleSideBtn')?.click());
    container.querySelector('#cdMobSearchBtn')?.addEventListener('click', () => { syncBuffer(); ideActivity = 'search'; ideSidebarOpen = true; renderView(); });
    container.querySelector('#cdMobRunBtn')?.addEventListener('click', () => { ideBottomOpen = true; container.querySelector('#cdRunBtn')?.click(); });
    container.querySelector('#cdMobZipBtn')?.addEventListener('click', () => container.querySelector('#cdZipBtn')?.click());
    container.querySelector('#cdMobSaveBtn')?.addEventListener('click', () => container.querySelector('#cdSaveBtn')?.click());
  }

  // ---- Backup / Restore Helpers for Code Snippets & Multi-File Projects ----
  async function exportCodeProjects() {
    await reload();
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      folders: foldersCache,
      files: filesCache.filter((f) => f.type === 'project')
    };
  }

  async function importCodeProjects(payload, { replace = false } = {}) {
    if (!payload || !Array.isArray(payload.files)) throw new Error('Invalid code projects backup format.');
    let imported = 0;
    const existingIds = new Set(filesCache.map((f) => f.id));
    for (const f of payload.files) {
      if (!f || !f.id || !f.name) continue;
      if (existingIds.has(f.id) && !replace) continue;
      await DB.put(DB.STORES.WORKSPACE_FILES, f);
      imported++;
    }
    await reload();
    return { imported };
  }

  async function exportCodeSnippets() {
    await reload();
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      snippets: filesCache.filter((f) => !['docx', 'xlsx', 'csv', 'project'].includes(f.type))
    };
  }

  async function importCodeSnippets(payload, { replace = false } = {}) {
    if (!payload || !Array.isArray(payload.snippets)) throw new Error('Invalid code snippets backup format.');
    let imported = 0;
    const existingIds = new Set(filesCache.map((f) => f.id));
    for (const s of payload.snippets) {
      if (!s || !s.id || !s.name) continue;
      if (existingIds.has(s.id) && !replace) continue;
      await DB.put(DB.STORES.WORKSPACE_FILES, s);
      imported++;
    }
    await reload();
    return { imported };
  }

  async function openCompilerPlayground() {
    let existing = filesCache.find((f) => f.name === 'Code Compiler Playground' && f.type === 'project');
    if (!existing) {
      const LangReg = window.SPT.LanguageRegistry;
      const getTpl = (id) => Object.values(LangReg?.getById(id)?.templates || {})[0] || '';
      const proj = {
        files: {
          'app.js': getTpl('javascript'),
          'main.py': getTpl('python'),
          'main.c': getTpl('c'),
          'main.cpp': getTpl('cpp'),
          'Main.java': getTpl('java'),
          'Program.cs': getTpl('csharp'),
          'main.go': getTpl('go'),
          'index.php': getTpl('php'),
          'query.sql': getTpl('sql')
        }
      };
      existing = {
        id: Utils.generateId('wsf'),
        folderId: 'root',
        name: 'Code Compiler Playground',
        type: 'project',
        content: JSON.stringify(proj),
        size: 0,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await saveFileRecord(existing);
    }
    activeFileId = existing.id;
    ideOpenTabs = ['app.js', 'main.py', 'main.c'];
    ideActivePath = 'app.js';
    ideBottomTab = 'output';
    ideBottomOpen = true;
    ideLangOverride = '';
    renderView();
  }

  return {
    init,
    reload,
    renderView,
    openCompilerPlayground,
    getFiles: () => filesCache,
    getFolders: () => foldersCache,
    evaluateFormula,
    pasteTabularIntoSheet,
    isCellSelected,
    getSelectedBounds,
    extractSelectedRows2D,
    exportCodeProjects,
    importCodeProjects,
    exportCodeSnippets,
    importCodeSnippets
  };
})();
