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

  // Excel Editor State
  let activeSheetIdx = 0;
  let activeCell = { r: 0, c: 0 };

  // VS Code IDE State
  let ideSidebarOpen = true;
  let ideActivity = 'explorer'; // 'explorer' | 'search' | 'settings'
  let ideBottomTab = 'preview'; // 'preview' | 'console'
  let idePreviewMode = 'desktop'; // 'desktop' | 'mobile'
  let ideOpenTabs = [];
  let ideActivePath = 'index.html';
  let ideDirtyPaths = new Set();
  let ideConsoleLogs = [];
  let ideDarkTheme = true;
  let ideFontSize = 13;
  let ideWordWrap = true;
  let cmInstance = null;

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
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewDocxBtn"><i class="bi bi-file-earmark-word text-primary me-1"></i>New Word (.docx)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewXlsxBtn"><i class="bi bi-file-earmark-spreadsheet text-success me-1"></i>New Excel (.xlsx)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewWebBtn"><i class="bi bi-code-square text-warning me-1"></i>New Web Project</button>
          <button type="button" class="btn btn-sm btn-outline-light" id="osNewTxtBtn"><i class="bi bi-file-earmark-plus me-1"></i>New Code / MD / SQL</button>
          <button type="button" class="btn btn-sm btn-outline-light" id="osNewFolderBtn"><i class="bi bi-folder-plus me-1"></i>Folder</button>
          <label class="btn btn-sm btn-outline-light mb-0" style="cursor:pointer;">
            <i class="bi bi-upload me-1"></i>Import File
            <input type="file" id="osImportFile" accept=".docx,.xlsx,.csv,.html,.htm,.css,.js,.json,.md,.sql,.php,.xml,.txt" hidden>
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
    container.querySelector('#osNewTxtBtn')?.addEventListener('click', () => {
      const name = window.prompt('Filename (.html, .css, .js, .json, .md, .sql, .php, .txt):', 'app.js');
      if (!name || !name.trim()) return;
      const ext = (name.trim().split('.').pop() || 'txt').toLowerCase();
      const type = ['html', 'css', 'js', 'json', 'md', 'sql', 'php', 'xml', 'txt'].includes(ext) ? ext : 'txt';
      createAndOpen(name.trim(), type, type === 'json' ? '{\n  "app": "V-SmartApp"\n}' : '');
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
      <div class="spt-sticky-bar mb-3 no-print">
        <!-- Top File Bar -->
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-2 border-bottom">
          <div class="d-flex align-items-center gap-2 min-w-0">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
            <span class="fw-bold text-truncate">${Utils.escapeHtml(file.name)}</span>
            <span class="badge bg-success-subtle text-success" id="docSaveState">Saved</span>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-1">
            <select class="form-select form-select-sm" id="docPageSize" style="width:auto;" title="Page Size">
              <option value="a4" ${docMeta.pageSize === 'a4' ? 'selected' : ''}>A4</option>
              <option value="letter" ${docMeta.pageSize === 'letter' ? 'selected' : ''}>Letter</option>
              <option value="a5" ${docMeta.pageSize === 'a5' ? 'selected' : ''}>A5</option>
            </select>
            <select class="form-select form-select-sm" id="docOrient" style="width:auto;" title="Orientation">
              <option value="portrait" ${docMeta.orientation === 'portrait' ? 'selected' : ''}>Portrait</option>
              <option value="landscape" ${docMeta.orientation === 'landscape' ? 'selected' : ''}>Landscape</option>
            </select>
            <button type="button" class="btn btn-sm btn-primary" id="docSaveBtn"><i class="bi bi-save me-1"></i>Save</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="docExpDocxBtn">.DOCX</button>
            <button type="button" class="btn btn-sm btn-danger" id="docExpPdfBtn"><i class="bi bi-file-earmark-pdf me-1"></i>Export PDF</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="docPrintBtn" title="Print Preview"><i class="bi bi-printer"></i></button>
          </div>
        </div>

        <!-- Sticky Formatting Toolbar (keeps focus/selection via mousedown preventDefault!) -->
        <div class="spt-doc-toolbar-scroll" id="docToolbar">
          <select class="form-select form-select-sm" id="docFontFamily" style="width:auto;">
            <option value="Georgia, serif">Georgia</option>
            <option value="Arial, sans-serif">Arial</option>
            <option value="'Times New Roman', serif">Times New Roman</option>
            <option value="'Courier New', monospace">Courier New</option>
          </select>
          <select class="form-select form-select-sm" id="docFontSize" style="width:auto;">
            <option value="3">Normal</option><option value="2">Small</option><option value="4">Medium</option><option value="5">Large</option><option value="6">XL</option>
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
          <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="formatBlock" data-val="P">P</button>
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
          <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="undo" title="Undo"><i class="bi bi-arrow-counterclockwise"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-cmd="redo" title="Redo"><i class="bi bi-arrow-clockwise"></i></button>
        </div>
      </div>

      <!-- Document Page Canvas -->
      <div class="spt-doc-page-canvas p-4 p-md-5 mb-2" style="max-width:${pageMaxW};">
        ${docMeta.headerText ? `<div class="small text-muted border-bottom pb-1 mb-3">${Utils.escapeHtml(docMeta.headerText)}</div>` : ''}
        <div id="docSurface" contenteditable="true" spellcheck="true" style="outline:none;min-height:660px;line-height:${docMeta.lineHeight};">${file.content || '<p></p>'}</div>
        ${docMeta.footerText ? `<div class="small text-muted border-top pt-1 mt-3">${Utils.escapeHtml(docMeta.footerText)}</div>` : ''}
      </div>

      <div class="d-flex justify-content-between align-items-center small text-muted px-2 no-print">
        <span id="docCounts">0 words • 0 chars</span>
        <span>${docMeta.pageSize.toUpperCase()} • ${docMeta.orientation}</span>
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

    // Preserve selection on toolbar click!
    container.querySelectorAll('#docToolbar button').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.preventDefault());
    });
    container.querySelectorAll('#docToolbar [data-cmd]').forEach((b) => {
      b.addEventListener('click', () => {
        document.execCommand(b.getAttribute('data-cmd'), false, b.getAttribute('data-val') || null);
        surface.focus();
      });
    });
    container.querySelector('#docFontFamily')?.addEventListener('change', (e) => document.execCommand('fontName', false, e.target.value));
    container.querySelector('#docFontSize')?.addEventListener('change', (e) => document.execCommand('fontSize', false, e.target.value));
    container.querySelector('#docForeColor')?.addEventListener('input', (e) => document.execCommand('foreColor', false, e.target.value));
    container.querySelector('#docHiliteColor')?.addEventListener('input', (e) => document.execCommand('hiliteColor', false, e.target.value));

    container.querySelector('#docPageSize')?.addEventListener('change', async (e) => { await persist(); docMeta.pageSize = e.target.value; renderView(); });
    container.querySelector('#docOrient')?.addEventListener('change', async (e) => { await persist(); docMeta.orientation = e.target.value; renderView(); });

    container.querySelector('#docBackBtn')?.addEventListener('click', async () => { await persist(); activeFileId = null; renderView(); });
    container.querySelector('#docSaveBtn')?.addEventListener('click', async () => { await persist(); Utils.showToast('Document saved', 'success'); });
    container.querySelector('#docPrintBtn')?.addEventListener('click', () => window.print());

    container.querySelector('#docTableBtn')?.addEventListener('click', () => {
      document.execCommand('insertHTML', false, '<table class="table table-bordered table-sm my-2"><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr><tr><td>Row 1</td><td>Value</td><td>Notes</td></tr></table><p></p>');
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
    const colCount = Math.max(6, ...sheet.rows.map((r) => r.length));
    const normRows = sheet.rows.map((r) => {
      const copy = [...r];
      while (copy.length < colCount) copy.push('');
      return copy;
    });

    const curRaw = normRows[activeCell.r]?.[activeCell.c] ?? '';

    container.innerHTML = `
      <div class="spt-sticky-bar mb-2 no-print">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-2 border-bottom">
          <div class="d-flex align-items-center gap-2 min-w-0">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
            <span class="fw-bold text-truncate">${Utils.escapeHtml(file.name)}</span>
          </div>
          <div class="d-flex flex-wrap gap-1">
            <button type="button" class="btn btn-sm btn-success" id="shSaveBtn"><i class="bi bi-save me-1"></i>Save</button>
            <button type="button" class="btn btn-sm btn-outline-success" id="shExpXlsxBtn">.XLSX</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="shExpCsvBtn">.CSV</button>
            <button type="button" class="btn btn-sm btn-danger" id="shExpPdfBtn"><i class="bi bi-file-earmark-pdf me-1"></i>Export PDF</button>
          </div>
        </div>

        <!-- Sticky Spreadsheet Toolbar + Formula Bar -->
        <div class="spt-doc-toolbar-scroll border-bottom">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shAddRowBtn">+ Row</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shDelRowBtn">- Row</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shAddColBtn">+ Col</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shDelColBtn">- Col</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shSortAscBtn" title="Sort A-Z"><i class="bi bi-sort-alpha-down"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shSortDescBtn" title="Sort Z-A"><i class="bi bi-sort-alpha-up"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shFmtCurrBtn" title="Format Currency">₹</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shFmtPctBtn" title="Format Percent">%</button>
          <span class="vr mx-1"></span>
          <div class="btn-group btn-group-sm">
            ${book.sheets.map((s, i) => `<button type="button" class="btn ${i === activeSheetIdx ? 'btn-success' : 'btn-outline-secondary'}" data-shtab="${i}">${Utils.escapeHtml(s.name)}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-sm btn-outline-primary" id="shAddSheetBtn">+ Sheet</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shRenSheetBtn" title="Rename Sheet"><i class="bi bi-pencil"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shDupSheetBtn" title="Duplicate Sheet"><i class="bi bi-files"></i></button>
          ${book.sheets.length > 1 ? '<button type="button" class="btn btn-sm btn-outline-danger" id="shDelSheetBtn" title="Delete Sheet"><i class="bi bi-trash"></i></button>' : ''}
        </div>

        <div class="d-flex align-items-center gap-2 px-2 py-1">
          <span class="badge bg-secondary-subtle text-secondary font-monospace" id="shNameBox">${colLabel(activeCell.c)}${activeCell.r + 1}</span>
          <span class="small fw-bold text-muted">fx</span>
          <input type="text" class="form-control form-control-sm font-monospace" id="shFormulaBar" value="${Utils.escapeHtml(curRaw)}" placeholder="Enter value or formula (SUM, AVERAGE, MIN, MAX, COUNT, IF, ROUND, CONCAT, COUNTIF, SUMIF)">
        </div>
      </div>

      <div class="spt-card overflow-auto" style="max-height:60vh;">
        <table class="table table-bordered table-sm mb-0 align-middle" style="min-width:600px;">
          <thead class="table-light" style="position:sticky;top:0;z-index:5;">
            <tr>
              <th class="text-center text-muted" style="width:44px;">#</th>
              ${Array.from({ length: colCount }, (_, c) => `<th class="text-center small">${colLabel(c)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${normRows.map((row, r) => `
              <tr>
                <td class="text-center small text-muted bg-body-tertiary">${r + 1}</td>
                ${row.map((val, c) => {
                  const isFormula = String(val).startsWith('=');
                  const display = isFormula ? evaluateFormula(val, normRows, new Set(), `${r},${c}`) : val;
                  return `<td class="p-0"><input type="text" class="form-control form-control-sm border-0 rounded-0 sh-cell ${isFormula ? 'text-primary fw-semibold' : ''}" data-r="${r}" data-c="${c}" value="${Utils.escapeHtml(display)}" data-raw="${Utils.escapeHtml(val)}" title="${isFormula ? `${Utils.escapeHtml(val)} = ${Utils.escapeHtml(display)}` : ''}"></td>`;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    const persistBook = async () => {
      book.sheets[activeSheetIdx].rows = normRows;
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
    };

    const nameBox = container.querySelector('#shNameBox');
    const formulaBar = container.querySelector('#shFormulaBar');

    container.querySelectorAll('.sh-cell').forEach((inp) => {
      inp.addEventListener('focus', () => {
        activeCell = { r: Number(inp.dataset.r), c: Number(inp.dataset.c) };
        const raw = normRows[activeCell.r]?.[activeCell.c] ?? '';
        nameBox.textContent = `${colLabel(activeCell.c)}${activeCell.r + 1}`;
        formulaBar.value = raw;
        inp.value = raw;
      });
      inp.addEventListener('blur', () => {
        const r = Number(inp.dataset.r);
        const c = Number(inp.dataset.c);
        normRows[r][c] = inp.value;
        if (String(inp.value).startsWith('=')) {
          inp.value = evaluateFormula(inp.value, normRows, new Set(), `${r},${c}`);
        }
      });
      inp.addEventListener('change', (e) => {
        normRows[Number(inp.dataset.r)][Number(inp.dataset.c)] = e.target.value;
      });
    });

    formulaBar?.addEventListener('change', async (e) => {
      normRows[activeCell.r][activeCell.c] = e.target.value;
      await persistBook();
      renderView();
    });

    container.querySelector('#shBackBtn')?.addEventListener('click', async () => { await persistBook(); activeFileId = null; renderView(); });
    container.querySelector('#shSaveBtn')?.addEventListener('click', async () => { await persistBook(); Utils.showToast('Workbook saved', 'success'); });
    container.querySelectorAll('[data-shtab]').forEach((b) => b.addEventListener('click', async () => { await persistBook(); activeSheetIdx = Number(b.getAttribute('data-shtab')); renderView(); }));
    container.querySelector('#shAddSheetBtn')?.addEventListener('click', async () => {
      await persistBook();
      book.sheets.push({ name: `Sheet${book.sheets.length + 1}`, rows: [['', '', '', ''], ['', '', '', '']] });
      activeSheetIdx = book.sheets.length - 1;
      await persistBook();
      renderView();
    });
    container.querySelector('#shRenSheetBtn')?.addEventListener('click', async () => {
      const n = window.prompt('Rename worksheet:', book.sheets[activeSheetIdx].name);
      if (n && n.trim()) { book.sheets[activeSheetIdx].name = n.trim(); await persistBook(); renderView(); }
    });
    container.querySelector('#shDupSheetBtn')?.addEventListener('click', async () => {
      await persistBook();
      book.sheets.push({ name: `${book.sheets[activeSheetIdx].name} Copy`, rows: normRows.map((r) => [...r]) });
      activeSheetIdx = book.sheets.length - 1;
      await persistBook();
      renderView();
    });
    container.querySelector('#shDelSheetBtn')?.addEventListener('click', async () => {
      if (book.sheets.length <= 1) return;
      book.sheets.splice(activeSheetIdx, 1);
      activeSheetIdx = 0;
      await persistBook();
      renderView();
    });

    container.querySelector('#shAddRowBtn')?.addEventListener('click', async () => { normRows.push(new Array(colCount).fill('')); await persistBook(); renderView(); });
    container.querySelector('#shDelRowBtn')?.addEventListener('click', async () => { if (normRows.length > 1) { normRows.splice(activeCell.r, 1); await persistBook(); renderView(); } });
    container.querySelector('#shAddColBtn')?.addEventListener('click', async () => { normRows.forEach((r) => r.push('')); await persistBook(); renderView(); });
    container.querySelector('#shDelColBtn')?.addEventListener('click', async () => { if (colCount > 1) { normRows.forEach((r) => r.splice(activeCell.c, 1)); await persistBook(); renderView(); } });
    container.querySelector('#shSortAscBtn')?.addEventListener('click', async () => {
      const c = activeCell.c;
      const hdr = normRows[0];
      const body = normRows.slice(1).sort((a, b) => String(a[c] || '').localeCompare(String(b[c] || ''), undefined, { numeric: true }));
      book.sheets[activeSheetIdx].rows = [hdr, ...body];
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });
    container.querySelector('#shSortDescBtn')?.addEventListener('click', async () => {
      const c = activeCell.c;
      const hdr = normRows[0];
      const body = normRows.slice(1).sort((a, b) => String(b[c] || '').localeCompare(String(a[c] || ''), undefined, { numeric: true }));
      book.sheets[activeSheetIdx].rows = [hdr, ...body];
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
      renderView();
    });
    container.querySelector('#shFmtCurrBtn')?.addEventListener('click', async () => {
      const n = Number(evaluateFormula(normRows[activeCell.r][activeCell.c], normRows));
      if (Number.isFinite(n)) { normRows[activeCell.r][activeCell.c] = `₹${n.toFixed(2)}`; await persistBook(); renderView(); }
    });
    container.querySelector('#shFmtPctBtn')?.addEventListener('click', async () => {
      const n = Number(evaluateFormula(normRows[activeCell.r][activeCell.c], normRows));
      if (Number.isFinite(n)) { normRows[activeCell.r][activeCell.c] = `${(n * 100).toFixed(1)}%`; await persistBook(); renderView(); }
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
    const langMode = getCmMode(ideActivePath);

    const buildProjectPreview = () => {
      if (!isProject) {
        if (file.type === 'html') return currentText;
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
        <div class="d-flex align-items-center gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="cdBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
          <span class="fw-bold">${Utils.escapeHtml(file.name)}</span>
        </div>
        <div class="d-flex flex-wrap gap-1">
          <button type="button" class="btn btn-sm btn-primary" id="cdSaveBtn"><i class="bi bi-save me-1"></i>Save (Ctrl+S)</button>
          <button type="button" class="btn btn-sm btn-success" id="cdRunBtn"><i class="bi bi-play-fill me-1"></i>Run Preview</button>
          <button type="button" class="btn btn-sm btn-warning fw-semibold" id="cdZipBtn"><i class="bi bi-file-earmark-zip me-1"></i>Export Project ZIP</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="cdToggleSideBtn" title="Toggle Explorer"><i class="bi bi-layout-sidebar"></i></button>
        </div>
      </div>

      <div class="spt-vscode-shell">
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
                  ${isProject ? `
                    <div class="d-flex gap-1">
                      <button type="button" class="btn btn-sm btn-link text-light p-0" id="cdNewFileBtn" title="New File (e.g. css/app.css)"><i class="bi bi-file-earmark-plus"></i></button>
                    </div>
                  ` : ''}
                </div>
                ${allPaths.map((p) => `
                  <div class="d-flex justify-content-between align-items-center py-1 px-1 rounded ${p === ideActivePath ? 'bg-primary text-white' : ''}" style="cursor:pointer;" data-cdpath="${Utils.escapeHtml(p)}">
                    <span class="text-truncate"><i class="bi ${getFileIcon((p.split('.').pop() || '').toLowerCase())} me-1"></i>${Utils.escapeHtml(p)}</span>
                    ${isProject && allPaths.length > 1 ? `<button type="button" class="btn btn-link text-danger p-0 ms-1" data-cddelfile="${Utils.escapeHtml(p)}" title="Delete">×</button>` : ''}
                  </div>
                `).join('')}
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
            <!-- Tabs -->
            <div class="d-flex overflow-auto border-bottom border-secondary bg-dark px-1 pt-1 gap-1">
              ${ideOpenTabs.map((tp) => `
                <button type="button" class="btn btn-sm ${tp === ideActivePath ? 'btn-secondary text-white' : 'btn-outline-secondary border-0 text-light'} rounded-top py-1 px-2" data-cdtab="${Utils.escapeHtml(tp)}">
                  ${Utils.escapeHtml(tp.split('/').pop())} ${ideDirtyPaths.has(tp) ? '<span class="text-warning">●</span>' : ''}
                </button>
              `).join('')}
            </div>

            <!-- CodeMirror / Textarea Host -->
            <div class="spt-vscode-cm-wrap" id="cdEditorHost">
              <textarea class="form-control font-monospace border-0 rounded-0" id="cdFallbackEd" rows="14" style="background:${ideDarkTheme ? '#1e1e1e' : '#ffffff'};color:${ideDarkTheme ? '#d4d4d4' : '#1e293b'};font-size:${ideFontSize}px;">${Utils.escapeHtml(currentText)}</textarea>
            </div>

            <!-- Bottom Panel: Preview | Console -->
            <div class="border-top border-secondary bg-dark p-2">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn ${ideBottomTab === 'preview' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="preview">Live Preview</button>
                  <button type="button" class="btn ${ideBottomTab === 'console' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdbot="console">Console (${ideConsoleLogs.length})</button>
                </div>
                ${ideBottomTab === 'preview' ? `
                  <div class="btn-group btn-group-sm">
                    <button type="button" class="btn ${idePreviewMode === 'desktop' ? 'btn-info text-white' : 'btn-outline-secondary'}" data-cdvp="desktop">Desktop</button>
                    <button type="button" class="btn ${idePreviewMode === 'mobile' ? 'btn-info text-white' : 'btn-outline-secondary'}" data-cdvp="mobile">Mobile</button>
                  </div>
                ` : ''}
              </div>
              ${ideBottomTab === 'preview' ? `
                <div class="d-flex justify-content-center bg-secondary-subtle rounded p-1">
                  <iframe id="cdPreviewFrame" sandbox="allow-scripts" style="border:0;border-radius:6px;background:#fff;height:250px;width:${idePreviewMode === 'mobile' ? '375px' : '100%'};"></iframe>
                </div>
              ` : `
                <div id="cdConsoleBox" class="font-monospace small p-2 rounded" style="background:#111;max-height:180px;overflow:auto;">
                  ${ideConsoleLogs.map((l) => `<div class="${l.type === 'error' ? 'text-danger' : 'text-light'}">&gt; ${Utils.escapeHtml(l.msg)}</div>`).join('') || '<div class="text-muted">Console clean.</div>'}
                </div>
              `}
            </div>
          </div>
        </div>

        <!-- Status Bar -->
        <div class="spt-vscode-statusbar">
          <span><i class="bi bi-code-slash me-1"></i>${Utils.escapeHtml(langMode)} • ${Utils.escapeHtml(ideActivePath)}</span>
          <span id="cdCursorPos">Ln 1, Col 1 • UTF-8 • Spaces: 2 • ${ideDirtyPaths.size ? 'Unsaved' : 'Saved'}</span>
        </div>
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
          'Cmd-S': async () => { await persist(); Utils.showToast('Saved', 'success'); renderView(); }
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

    container.querySelector('#cdBackBtn')?.addEventListener('click', async () => { await persist(); activeFileId = null; renderView(); });
    container.querySelector('#cdSaveBtn')?.addEventListener('click', async () => { await persist(); Utils.showToast('Saved to workspace', 'success'); renderView(); });
    container.querySelector('#cdRunBtn')?.addEventListener('click', () => { syncBuffer(); ideConsoleLogs = []; if (frame) frame.srcdoc = buildProjectPreview(); });
    container.querySelector('#cdToggleSideBtn')?.addEventListener('click', () => { syncBuffer(); ideSidebarOpen = !ideSidebarOpen; renderView(); });
    container.querySelectorAll('[data-cdact]').forEach((b) => b.addEventListener('click', () => { syncBuffer(); ideActivity = b.getAttribute('data-cdact'); ideSidebarOpen = true; renderView(); }));
    container.querySelectorAll('[data-cdbot]').forEach((b) => b.addEventListener('click', () => { syncBuffer(); ideBottomTab = b.getAttribute('data-cdbot'); renderView(); }));
    container.querySelectorAll('[data-cdvp]').forEach((b) => b.addEventListener('click', () => { syncBuffer(); idePreviewMode = b.getAttribute('data-cdvp'); renderView(); }));

    container.querySelectorAll('[data-cdpath]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.closest('[data-cddelfile]')) return;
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
    container.querySelector('#cdNewFileBtn')?.addEventListener('click', async () => {
      const p = window.prompt('New file path (e.g. css/theme.css or images/note.txt):', 'page.html');
      if (!p || !p.trim()) return;
      const clean = StudioCore.sanitizeEntryName(p.trim());
      syncBuffer();
      proj.files[clean] = '';
      ideActivePath = clean;
      if (!ideOpenTabs.includes(clean)) ideOpenTabs.push(clean);
      file.content = JSON.stringify(proj);
      await saveFileRecord(file);
      renderView();
    });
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
  }

  return {
    init,
    reload,
    renderView,
    getFiles: () => filesCache,
    getFolders: () => foldersCache,
    evaluateFormula
  };
})();
