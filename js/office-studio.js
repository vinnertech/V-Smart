/**
 * V-SmartApp by VinnerTECH - Office & Code File Studio
 * Unified My Files Explorer, DOCX Rich-Text Editor, Multi-Sheet Spreadsheet Editor (with Safe Formula Engine),
 * and HTML/CSS/JS Code Editor with Sandboxed Live Preview & ZIP Export.
 */
window.SPT = window.SPT || {};

window.SPT.OfficeCodeStudio = (() => {
  'use strict';

  const { DB, Utils, StudioCore } = window.SPT;

  let foldersCache = [];
  let filesCache = [];
  let currentFolderId = 'root';
  let fileSearch = '';
  let fileSort = 'updated'; // 'updated' | 'name' | 'type'
  let activeFileId = null;

  // Spreadsheet active sheet index
  let activeSheetIdx = 0;
  // Code preview viewport mode ('desktop' | 'mobile') & active code file tab ('html' | 'css' | 'js')
  let codePreviewMode = 'desktop';
  let codeActivePane = 'html';
  let codeDarkTheme = true;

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
    const parts = rangeStr.split(':');
    if (parts.length === 1) {
      const p = parseCellRef(parts[0]);
      if (!p) return [];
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

  // Safe Spreadsheet Formula Engine (NO eval())
  function evaluateFormula(raw, rows) {
    const s = String(raw ?? '');
    if (!s.startsWith('=')) return s;
    const expr = s.slice(1).trim();

    const fnMatch = expr.match(/^([A-Z]+)\(([^()]+)\)$/i);
    if (fnMatch) {
      const fn = fnMatch[1].toUpperCase();
      const args = fnMatch[2].split(',').flatMap((arg) => expandRange(arg, rows));
      const nums = args.map((v) => Number(String(v).trim())).filter((n) => Number.isFinite(n) && String(vOrEmpty(args)) !== '');
      // Proper numeric extraction per item:
      const cleanNums = [];
      let nonEmptyCount = 0;
      for (const v of args) {
        const str = String(v ?? '').trim();
        if (str !== '') {
          nonEmptyCount++;
          const n = Number(str);
          if (Number.isFinite(n)) cleanNums.push(n);
        }
      }
      if (fn === 'SUM') return String(cleanNums.reduce((a, b) => a + b, 0));
      if (fn === 'AVERAGE' || fn === 'AVG') return cleanNums.length ? String(Number((cleanNums.reduce((a, b) => a + b, 0) / cleanNums.length).toFixed(4))) : '0';
      if (fn === 'MIN') return cleanNums.length ? String(Math.min(...cleanNums)) : '0';
      if (fn === 'MAX') return cleanNums.length ? String(Math.max(...cleanNums)) : '0';
      if (fn === 'COUNT') return String(cleanNums.length);
      if (fn === 'COUNTA') return String(nonEmptyCount);
      return '#UNSUPPORTED!';
    }

    // Simple binary arithmetic with cell refs (e.g. A1+B1, A2*10)
    const arith = expr.match(/^([A-Z]+\d+|\d+(?:\.\d+)?)\s*([+\-*/])\s*([A-Z]+\d+|\d+(?:\.\d+)?)$/i);
    if (arith) {
      const resolveOperand = (tok) => {
        if (/^\d/.test(tok)) return Number(tok);
        const ref = parseCellRef(tok);
        if (!ref) return NaN;
        const val = rows[ref.row]?.[ref.col];
        return Number(val || 0);
      };
      const left = resolveOperand(arith[1]);
      const right = resolveOperand(arith[3]);
      if (!Number.isFinite(left) || !Number.isFinite(right)) return '#VALUE!';
      if (arith[2] === '+') return String(left + right);
      if (arith[2] === '-') return String(left - right);
      if (arith[2] === '*') return String(left * right);
      if (arith[2] === '/') return right === 0 ? '#DIV/0!' : String(Number((left / right).toFixed(4)));
    }

    return '#UNSUPPORTED!';
  }

  function vOrEmpty(x) { return x; }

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
      web: 'bi-code-square text-warning',
      html: 'bi-filetype-html text-danger',
      css: 'bi-filetype-css text-info',
      js: 'bi-filetype-js text-warning',
      json: 'bi-filetype-json text-secondary',
      md: 'bi-filetype-md text-primary',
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

  // ==================== 1. MY FILES EXPLORER ====================
  function renderExplorer(container) {
    const subFolders = foldersCache.filter((d) => (d.parentId || 'root') === currentFolderId);
    const q = fileSearch.toLowerCase().trim();
    const list = filesCache
      .filter((f) => (q ? f.name.toLowerCase().includes(q) : (f.folderId || 'root') === currentFolderId))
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
            <small class="opacity-75">Word (.docx), Excel (.xlsx/.csv), HTML/CSS/JS IDE &amp; Local File Workspace</small>
          </div>
          <span class="badge bg-light text-dark fw-semibold">${filesCache.length} Saved Files</span>
        </div>
        <div class="d-flex flex-wrap gap-2 mt-2">
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewDocxBtn"><i class="bi bi-file-earmark-word text-primary me-1"></i>New Word (.docx)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewXlsxBtn"><i class="bi bi-file-earmark-spreadsheet text-success me-1"></i>New Excel (.xlsx)</button>
          <button type="button" class="btn btn-sm btn-light fw-semibold" id="osNewWebBtn"><i class="bi bi-code-square text-warning me-1"></i>New Web Project</button>
          <button type="button" class="btn btn-sm btn-outline-light" id="osNewTxtBtn"><i class="bi bi-file-earmark-plus me-1"></i>New Code / MD / TXT</button>
          <button type="button" class="btn btn-sm btn-outline-light" id="osNewFolderBtn"><i class="bi bi-folder-plus me-1"></i>Folder</button>
          <label class="btn btn-sm btn-outline-light mb-0" style="cursor:pointer;">
            <i class="bi bi-upload me-1"></i>Import File
            <input type="file" id="osImportFile" accept=".docx,.xlsx,.csv,.html,.htm,.css,.js,.json,.md,.txt" hidden>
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
          <div class="col-7 col-md-5"><input type="search" class="form-control form-control-sm" id="osSearchInp" placeholder="Search workspace files..." value="${Utils.escapeHtml(fileSearch)}"></div>
          <div class="col-5 col-md-3">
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
      renderView();
    };

    container.querySelector('#osNewDocxBtn')?.addEventListener('click', () => {
      const name = window.prompt('Document name:', 'Untitled Document.docx');
      if (name && name.trim()) createAndOpen(name.trim(), 'docx', '<h2>Document Title</h2><p>Start typing your Word document here...</p>');
    });
    container.querySelector('#osNewXlsxBtn')?.addEventListener('click', () => {
      const name = window.prompt('Workbook name:', 'Spreadsheet.xlsx');
      if (name && name.trim()) {
        const defaultBook = { sheets: [{ name: 'Sheet1', rows: [['Item', 'Qty', 'Price', 'Total'], ['Sample A', '2', '100', '=B2*C2'], ['', '', 'Sum:', '=SUM(D2:D2)']] }] };
        createAndOpen(name.trim(), 'xlsx', JSON.stringify(defaultBook));
      }
    });
    container.querySelector('#osNewWebBtn')?.addEventListener('click', () => {
      const name = window.prompt('Web Project name:', 'My Web App');
      if (name && name.trim()) {
        const proj = {
          html: '<div class="card">\n  <h2>Hello V-SmartApp</h2>\n  <button id="btn">Click Me</button>\n  <p id="out"></p>\n</div>',
          css: 'body { font-family: system-ui; padding: 20px; background: #f8fafc; }\n.card { background: #fff; padding: 20px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); }\nbutton { background: #4f46e5; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; cursor: pointer; }',
          js: 'document.getElementById("btn").addEventListener("click", () => {\n  document.getElementById("out").textContent = "Running safely inside sandbox!";\n});'
        };
        createAndOpen(name.trim(), 'web', JSON.stringify(proj));
      }
    });
    container.querySelector('#osNewTxtBtn')?.addEventListener('click', () => {
      const name = window.prompt('Filename (.html, .css, .js, .json, .md, .txt):', 'notes.md');
      if (!name || !name.trim()) return;
      const ext = (name.trim().split('.').pop() || 'txt').toLowerCase();
      const type = ['html', 'css', 'js', 'json', 'md', 'txt'].includes(ext) ? ext : 'txt';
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
        const type = ['html', 'htm', 'css', 'js', 'json', 'md', 'txt'].includes(ext) ? (ext === 'htm' ? 'html' : ext) : 'txt';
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
        const f = await handle.getFile();
        await handleImportedFile(f);
      } catch (_) {}
    });

    container.querySelector('#osUpFolderBtn')?.addEventListener('click', () => {
      const cur = foldersCache.find((d) => d.id === currentFolderId);
      currentFolderId = cur?.parentId || 'root';
      renderView();
    });
    container.querySelector('#osSearchInp')?.addEventListener('input', (e) => { fileSearch = e.target.value; renderView(); });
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
      b.addEventListener('click', () => { activeFileId = b.getAttribute('data-osopen'); activeSheetIdx = 0; renderView(); });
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

  // ==================== 2. WORD DOCUMENT EDITOR (DOCX) ====================
  function renderDocxEditor(container, file) {
    container.innerHTML = `
      <div class="spt-card p-2 p-md-3 mb-2 no-print d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="d-flex align-items-center gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="docBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
          <span class="fw-bold text-truncate">${Utils.escapeHtml(file.name)}</span>
        </div>
        <div class="d-flex flex-wrap gap-1">
          <button type="button" class="btn btn-sm btn-primary" id="docSaveBtn"><i class="bi bi-save me-1"></i>Save</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="docExpDocxBtn">Export .DOCX</button>
          <button type="button" class="btn btn-sm btn-outline-danger" id="docExpPdfBtn">Export .PDF</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="docPrintBtn"><i class="bi bi-printer"></i></button>
        </div>
      </div>

      <div class="spt-editor-toolbar no-print mb-2" id="docToolbar">
        <button type="button" data-cmd="bold" title="Bold"><i class="bi bi-type-bold"></i></button>
        <button type="button" data-cmd="italic" title="Italic"><i class="bi bi-type-italic"></i></button>
        <button type="button" data-cmd="underline" title="Underline"><i class="bi bi-type-underline"></i></button>
        <button type="button" data-cmd="strikeThrough" title="Strikethrough"><i class="bi bi-type-strikethrough"></i></button>
        <button type="button" data-cmd="formatBlock" data-val="H1">H1</button>
        <button type="button" data-cmd="formatBlock" data-val="H2">H2</button>
        <button type="button" data-cmd="formatBlock" data-val="P">P</button>
        <button type="button" data-cmd="justifyLeft"><i class="bi bi-text-left"></i></button>
        <button type="button" data-cmd="justifyCenter"><i class="bi bi-text-center"></i></button>
        <button type="button" data-cmd="justifyRight"><i class="bi bi-text-right"></i></button>
        <button type="button" data-cmd="insertUnorderedList"><i class="bi bi-list-ul"></i></button>
        <button type="button" data-cmd="insertOrderedList"><i class="bi bi-list-ol"></i></button>
        <button type="button" id="docTableBtn" title="Insert Table"><i class="bi bi-table"></i></button>
        <button type="button" id="docFindBtn" title="Find & Replace"><i class="bi bi-search"></i></button>
        <button type="button" data-cmd="undo" title="Undo"><i class="bi bi-arrow-counterclockwise"></i></button>
        <button type="button" data-cmd="redo" title="Redo"><i class="bi bi-arrow-clockwise"></i></button>
      </div>

      <div class="spt-card p-4 mx-auto" style="max-width:820px;min-height:420px;">
        <div id="docSurface" contenteditable="true" style="outline:none;min-height:380px;line-height:1.7;">${file.content || '<p></p>'}</div>
      </div>
    `;

    const surface = container.querySelector('#docSurface');
    const persist = async () => {
      file.content = surface.innerHTML;
      await saveFileRecord(file);
    };

    container.querySelector('#docBackBtn')?.addEventListener('click', async () => { await persist(); activeFileId = null; renderView(); });
    container.querySelector('#docSaveBtn')?.addEventListener('click', async () => { await persist(); Utils.showToast('Document saved', 'success'); });
    container.querySelector('#docPrintBtn')?.addEventListener('click', () => window.print());

    container.querySelectorAll('#docToolbar [data-cmd]').forEach((b) => {
      b.addEventListener('click', () => {
        document.execCommand(b.getAttribute('data-cmd'), false, b.getAttribute('data-val') || null);
        surface.focus();
      });
    });
    container.querySelector('#docTableBtn')?.addEventListener('click', () => {
      document.execCommand('insertHTML', false, '<table class="table table-bordered table-sm my-2"><tr><th>Col 1</th><th>Col 2</th></tr><tr><td>Data 1</td><td>Data 2</td></tr></table>');
    });
    container.querySelector('#docFindBtn')?.addEventListener('click', () => {
      const find = window.prompt('Find text:');
      if (!find) return;
      const rep = window.prompt('Replace with:', find);
      if (rep === null) return;
      surface.innerHTML = surface.innerHTML.split(find).join(Utils.escapeHtml(rep));
    });
    container.querySelector('#docExpDocxBtn')?.addEventListener('click', async () => {
      await persist();
      const blob = await StudioCore.buildDocxBlobFromHtml(surface.innerHTML);
      Utils.downloadFile(file.name.endsWith('.docx') ? file.name : `${file.name}.docx`, blob);
    });
    container.querySelector('#docExpPdfBtn')?.addEventListener('click', async () => {
      const PDFLib = await StudioCore.loadPdfLib();
      const pdf = await PDFLib.PDFDocument.create();
      const page = pdf.addPage([595.28, 841.89]);
      const lines = (surface.innerText || '').split(/\r?\n/);
      let y = 800;
      for (const ln of lines) {
        if (y < 40) break;
        page.drawText(ln.slice(0, 90), { x: 40, y, size: 11 });
        y -= 16;
      }
      Utils.downloadFile(`${file.name.replace(/\.[^.]+$/, '')}.pdf`, new Blob([await pdf.save()], { type: 'application/pdf' }), 'application/pdf');
    });
  }

  // ==================== 3. EXCEL SPREADSHEET EDITOR (XLSX / CSV) ====================
  function renderSheetEditor(container, file) {
    let book;
    try { book = JSON.parse(file.content); } catch (_) { book = { sheets: [{ name: 'Sheet1', rows: [['', '', ''], ['', '', ''], ['', '', '']] }] }; }
    if (!book.sheets?.length) book.sheets = [{ name: 'Sheet1', rows: [['', '', '']] }];
    if (activeSheetIdx >= book.sheets.length) activeSheetIdx = 0;
    const sheet = book.sheets[activeSheetIdx];
    const colCount = Math.max(4, ...sheet.rows.map((r) => r.length));
    const normRows = sheet.rows.map((r) => {
      const copy = [...r];
      while (copy.length < colCount) copy.push('');
      return copy;
    });

    container.innerHTML = `
      <div class="spt-card p-2 p-md-3 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="d-flex align-items-center gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
          <span class="fw-bold text-truncate">${Utils.escapeHtml(file.name)}</span>
        </div>
        <div class="d-flex flex-wrap gap-1">
          <button type="button" class="btn btn-sm btn-success" id="shSaveBtn"><i class="bi bi-save me-1"></i>Save</button>
          <button type="button" class="btn btn-sm btn-outline-success" id="shExpXlsxBtn">Export .XLSX</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="shExpCsvBtn">Export .CSV</button>
        </div>
      </div>

      <div class="spt-card p-2 mb-2 d-flex flex-wrap align-items-center gap-2">
        <div class="btn-group btn-group-sm">
          ${book.sheets.map((s, i) => `<button type="button" class="btn ${i === activeSheetIdx ? 'btn-success' : 'btn-outline-secondary'}" data-shtab="${i}">${Utils.escapeHtml(s.name)}</button>`).join('')}
        </div>
        <button type="button" class="btn btn-sm btn-outline-primary" id="shAddSheetBtn">+ Sheet</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" id="shAddRowBtn">+ Row</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" id="shAddColBtn">+ Col</button>
        <span class="small text-muted ms-auto">Formulas: <code>=SUM(A1:A5)</code>, <code>AVERAGE</code>, <code>MIN</code>, <code>MAX</code>, <code>COUNT</code>, <code>=A1+B1</code></span>
      </div>

      <div class="spt-card overflow-auto" style="max-height:62vh;">
        <table class="table table-bordered table-sm mb-0 align-middle" style="min-width:520px;">
          <thead class="table-light">
            <tr>
              <th class="text-center text-muted" style="width:42px;">#</th>
              ${Array.from({ length: colCount }, (_, c) => `<th class="text-center small">${colLabel(c)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${normRows.map((row, r) => `
              <tr>
                <td class="text-center small text-muted bg-body-tertiary">${r + 1}</td>
                ${row.map((val, c) => {
                  const computed = String(val).startsWith('=') ? evaluateFormula(val, normRows) : val;
                  return `<td class="p-0"><input type="text" class="form-control form-control-sm border-0 rounded-0 sh-cell" data-r="${r}" data-c="${c}" value="${Utils.escapeHtml(val)}" title="${String(val).startsWith('=') ? `Result: ${Utils.escapeHtml(computed)}` : ''}"></td>`;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="small text-muted mt-2" id="shFormulaReadout">Select a formula cell to see evaluated result.</div>
    `;

    const persistBook = async () => {
      book.sheets[activeSheetIdx].rows = normRows;
      file.content = JSON.stringify(book);
      await saveFileRecord(file);
    };

    container.querySelectorAll('.sh-cell').forEach((inp) => {
      inp.addEventListener('focus', () => {
        const val = inp.value;
        const readout = container.querySelector('#shFormulaReadout');
        if (String(val).startsWith('=')) readout.textContent = `Formula ${val} → ${evaluateFormula(val, normRows)}`;
        else readout.textContent = `Cell ${colLabel(Number(inp.dataset.c))}${Number(inp.dataset.r) + 1}`;
      });
      inp.addEventListener('change', (e) => {
        normRows[Number(inp.dataset.r)][Number(inp.dataset.c)] = e.target.value;
      });
    });

    container.querySelector('#shBackBtn')?.addEventListener('click', async () => { await persistBook(); activeFileId = null; renderView(); });
    container.querySelector('#shSaveBtn')?.addEventListener('click', async () => { await persistBook(); Utils.showToast('Workbook saved', 'success'); });
    container.querySelectorAll('[data-shtab]').forEach((b) => b.addEventListener('click', async () => { await persistBook(); activeSheetIdx = Number(b.getAttribute('data-shtab')); renderView(); }));
    container.querySelector('#shAddSheetBtn')?.addEventListener('click', async () => {
      await persistBook();
      book.sheets.push({ name: `Sheet${book.sheets.length + 1}`, rows: [['', '', ''], ['', '', '']] });
      activeSheetIdx = book.sheets.length - 1;
      await persistBook();
      renderView();
    });
    container.querySelector('#shAddRowBtn')?.addEventListener('click', async () => { normRows.push(new Array(colCount).fill('')); await persistBook(); renderView(); });
    container.querySelector('#shAddColBtn')?.addEventListener('click', async () => { normRows.forEach((r) => r.push('')); await persistBook(); renderView(); });

    container.querySelector('#shExpXlsxBtn')?.addEventListener('click', async () => {
      await persistBook();
      const XLSX = await StudioCore.loadXLSX();
      const wb = XLSX.utils.book_new();
      for (const s of book.sheets) {
        const evaluated = s.rows.map((r) => r.map((v) => (String(v).startsWith('=') ? evaluateFormula(v, s.rows) : v)));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(evaluated), s.name);
      }
      XLSX.writeFile(wb, file.name.endsWith('.xlsx') ? file.name : `${file.name}.xlsx`);
    });
    container.querySelector('#shExpCsvBtn')?.addEventListener('click', async () => {
      await persistBook();
      const evaluated = normRows.map((r) => r.map((v) => (String(v).startsWith('=') ? evaluateFormula(v, normRows) : v)));
      Utils.downloadFile(`${file.name.replace(/\.[^.]+$/, '')}.csv`, Utils.toCsv(evaluated[0] || [], evaluated.slice(1)), 'text/csv;charset=utf-8');
    });
  }

  // ==================== 4. HTML / CSS / JS CODE IDE & SANDBOXED PREVIEW ====================
  function renderCodeEditor(container, file) {
    const isWebProj = file.type === 'web';
    let proj = isWebProj ? (() => { try { return JSON.parse(file.content); } catch (_) { return { html: '', css: '', js: '' }; } })() : null;
    const editorValue = isWebProj ? (proj[codeActivePane] || '') : (file.content || '');
    const themeStyle = codeDarkTheme ? 'background:#0f172a;color:#e2e8f0;' : 'background:#ffffff;color:#0f172a;';

    const buildPreviewSrcDoc = () => {
      if (!isWebProj) {
        if (file.type === 'html') return file.content || '';
        return `<pre style="font-family:monospace;white-space:pre-wrap;padding:12px;">${Utils.escapeHtml(file.content || '')}</pre>`;
      }
      return `<!doctype html><html><head><meta charset="utf-8"><style>${proj.css || ''}</style></head><body>${proj.html || ''}<script>
        window.onerror = function(msg){ parent.postMessage({ sptSandboxErr: String(msg) }, '*'); };
        try { ${proj.js || ''} } catch(e) { parent.postMessage({ sptSandboxErr: e.message }, '*'); }
      <\/script></body></html>`;
    };

    container.innerHTML = `
      <div class="spt-card p-2 p-md-3 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="d-flex align-items-center gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="cdBackBtn"><i class="bi bi-arrow-left me-1"></i>Files</button>
          <span class="fw-bold text-truncate">${Utils.escapeHtml(file.name)}</span>
        </div>
        <div class="d-flex flex-wrap gap-1">
          <button type="button" class="btn btn-sm btn-primary" id="cdSaveBtn"><i class="bi bi-save me-1"></i>Save (Ctrl+S)</button>
          <button type="button" class="btn btn-sm btn-success" id="cdRunBtn"><i class="bi bi-play-fill me-1"></i>Run Preview</button>
          ${isWebProj ? '<button type="button" class="btn btn-sm btn-warning" id="cdZipBtn"><i class="bi bi-file-earmark-zip me-1"></i>ZIP</button>' : ''}
          <button type="button" class="btn btn-sm btn-outline-secondary" id="cdThemeBtn">${codeDarkTheme ? 'Light' : 'Dark'}</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="cdDlBtn"><i class="bi bi-download"></i></button>
        </div>
      </div>

      ${isWebProj ? `
        <div class="btn-group btn-group-sm mb-2">
          <button type="button" class="btn ${codeActivePane === 'html' ? 'btn-danger' : 'btn-outline-secondary'}" data-cdpane="html">index.html</button>
          <button type="button" class="btn ${codeActivePane === 'css' ? 'btn-info text-white' : 'btn-outline-secondary'}" data-cdpane="css">style.css</button>
          <button type="button" class="btn ${codeActivePane === 'js' ? 'btn-warning' : 'btn-outline-secondary'}" data-cdpane="js">script.js</button>
        </div>
      ` : ''}

      <div class="alert alert-warning py-1 px-2 small mb-2">
        <i class="bi bi-shield-lock me-1"></i>Sandboxed preview (<code>sandbox="allow-scripts"</code>): untrusted HTML/JS cannot access parent app storage.
      </div>

      <div class="row g-2">
        <div class="col-12 col-lg-6">
          <textarea class="form-control font-monospace small" id="cdEditor" rows="16" style="${themeStyle}tab-size:2;line-height:1.5;">${Utils.escapeHtml(editorValue)}</textarea>
        </div>
        <div class="col-12 col-lg-6">
          <div class="spt-card p-2 h-100 d-flex flex-column">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="small fw-bold">Live Preview</span>
              <div class="btn-group btn-group-sm">
                <button type="button" class="btn ${codePreviewMode === 'desktop' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdvp="desktop">Desktop</button>
                <button type="button" class="btn ${codePreviewMode === 'mobile' ? 'btn-primary' : 'btn-outline-secondary'}" data-cdvp="mobile">Mobile</button>
              </div>
            </div>
            <div class="flex-grow-1 d-flex justify-content-center bg-body-tertiary rounded p-1">
              <iframe id="cdPreviewFrame" sandbox="allow-scripts" style="border:1px solid #cbd5e1;border-radius:8px;background:#fff;height:360px;width:${codePreviewMode === 'mobile' ? '375px' : '100%'};"></iframe>
            </div>
            <div class="small text-danger mt-1 d-none" id="cdConsoleErr"></div>
          </div>
        </div>
      </div>
    `;

    const ed = container.querySelector('#cdEditor');
    const frame = container.querySelector('#cdPreviewFrame');
    frame.srcdoc = buildPreviewSrcDoc();

    const syncCurrentBuffer = () => {
      if (isWebProj) {
        proj[codeActivePane] = ed.value;
        file.content = JSON.stringify(proj);
      } else {
        file.content = ed.value;
      }
    };

    container.querySelector('#cdBackBtn')?.addEventListener('click', async () => { syncCurrentBuffer(); await saveFileRecord(file); activeFileId = null; renderView(); });
    container.querySelector('#cdSaveBtn')?.addEventListener('click', async () => { syncCurrentBuffer(); await saveFileRecord(file); Utils.showToast('Saved to workspace', 'success'); });
    container.querySelector('#cdRunBtn')?.addEventListener('click', () => { syncCurrentBuffer(); frame.srcdoc = buildPreviewSrcDoc(); });
    container.querySelector('#cdThemeBtn')?.addEventListener('click', () => { syncCurrentBuffer(); codeDarkTheme = !codeDarkTheme; renderView(); });
    container.querySelectorAll('[data-cdpane]').forEach((b) => b.addEventListener('click', () => { syncCurrentBuffer(); codeActivePane = b.getAttribute('data-cdpane'); renderView(); }));
    container.querySelectorAll('[data-cdvp]').forEach((b) => b.addEventListener('click', () => { syncCurrentBuffer(); codePreviewMode = b.getAttribute('data-cdvp'); renderView(); }));
    container.querySelector('#cdDlBtn')?.addEventListener('click', async () => {
      syncCurrentBuffer();
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({ suggestedName: file.name });
          const w = await handle.createWritable();
          await w.write(isWebProj ? proj[codeActivePane] : file.content);
          await w.close();
          Utils.showToast('Saved to device', 'success');
          return;
        } catch (_) {}
      }
      Utils.downloadFile(isWebProj ? (codeActivePane === 'html' ? 'index.html' : codeActivePane === 'css' ? 'style.css' : 'script.js') : file.name, isWebProj ? proj[codeActivePane] : file.content);
    });
    container.querySelector('#cdZipBtn')?.addEventListener('click', async () => {
      syncCurrentBuffer();
      const JSZip = await StudioCore.loadJSZip();
      const zip = new JSZip();
      zip.file('index.html', `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="style.css"></head><body>${proj.html || ''}<script src="script.js"><\/script></body></html>`);
      zip.file('style.css', proj.css || '');
      zip.file('script.js', proj.js || '');
      Utils.downloadFile(`${file.name.replace(/\s+/g, '-').toLowerCase()}.zip`, await zip.generateAsync({ type: 'blob' }), 'application/zip');
    });
    ed.addEventListener('keydown', async (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        syncCurrentBuffer();
        await saveFileRecord(file);
        Utils.showToast('Saved', 'success');
      }
    });
  }

  return {
    init,
    reload,
    renderView,
    getFiles: () => filesCache,
    getFolders: () => foldersCache
  };
})();
