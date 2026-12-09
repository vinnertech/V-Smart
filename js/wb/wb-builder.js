/**
 * V-SmartApp by VinnerTECH - No-Code Visual Website Builder
 * Dashboard, Creation Wizard, 3-Panel Visual Editor, Inline Editing, Drag & Drop, Media Manager & Code Exporter.
 */
window.SPT = window.SPT || {};

window.SPT.WebsiteBuilder = (() => {
  'use strict';

  const { DB, Utils, WbLibrary, WbCodegen } = window.SPT;

  let projectsCache = [];
  let customComponents = [];
  let activeProjectId = null;
  let activePageId = null;
  let selectedSectionId = null;
  let sectionClipboard = null;

  let leftTab = 'elements'; // 'pages' | 'elements' | 'nav' | 'assets'
  let rightTab = 'content'; // 'content' | 'style' | 'seo' | 'global'
  let mobTab = 'canvas'; // 'left' | 'canvas' | 'right'
  let deviceMode = 'desktop'; // 'desktop' | 'tablet' | 'mobile'
  let canvasZoom = 100;
  let compSearch = '';
  let compCategory = 'All';
  let dashSearch = '';
  let dashCategory = 'All';
  let saveState = 'Saved'; // 'Saved' | 'Saving...' | 'Unsaved'
  let autosaveTimer = null;

  let historyUndo = [];
  let historyRedo = [];

  async function init() {
    await reload();
  }

  async function reload() {
    try {
      projectsCache = await DB.getAll(DB.STORES.WEBSITE_PROJECTS);
      projectsCache.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      customComponents = await DB.getAll(DB.STORES.WEBSITE_TEMPLATES);
    } catch (_) {
      projectsCache = [];
      customComponents = [];
    }
  }

  function getActiveProject() {
    return projectsCache.find((p) => p.id === activeProjectId) || null;
  }

  function getActivePage(proj) {
    if (!proj) return null;
    return proj.pages.find((p) => p.id === activePageId) || proj.pages[0] || null;
  }

  function pushUndo(proj) {
    if (!proj) return;
    historyUndo.push(JSON.stringify(proj));
    if (historyUndo.length > 35) historyUndo.shift();
    historyRedo = [];
  }

  async function saveProjectNow(proj) {
    if (!proj) return;
    saveState = 'Saving...';
    updateSaveBadge();
    try {
      proj.updatedAt = Date.now();
      await DB.put(DB.STORES.WEBSITE_PROJECTS, proj);
      saveState = 'Saved';
    } catch (err) {
      saveState = 'Save Failed';
      Utils.showToast(`Save failed: ${err.message}`, 'error');
    }
    updateSaveBadge();
  }

  function scheduleAutosave(proj) {
    if (!proj) return;
    saveState = 'Unsaved';
    updateSaveBadge();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => saveProjectNow(proj), 700);
  }

  function updateSaveBadge() {
    const el = document.getElementById('wbSaveBadge');
    if (!el) return;
    el.textContent = saveState;
    el.className = `badge ${saveState === 'Saved' ? 'bg-success-subtle text-success' : saveState === 'Save Failed' ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-warning'}`;
  }

  function setNestedValue(obj, path, value) {
    const parts = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = /^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i];
      if (cur[k] === undefined) return;
      cur = cur[k];
    }
    const last = /^\d+$/.test(parts[parts.length - 1]) ? Number(parts[parts.length - 1]) : parts[parts.length - 1];
    cur[last] = value;
  }

  async function readAndOptimizeImageFile(file) {
    const validMime = /^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.type || '');
    const validExt = /\.(png|jpe?g|webp|svg)$/i.test(file.name || '');
    if (!validMime || !validExt) {
      throw new Error('Unsupported image format. Please upload JPG, PNG, WEBP, or SVG.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Image exceeds 5 MB limit.');
    }
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
      const text = await file.text();
      const clean = WbCodegen.sanitizeSvg(text);
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result);
        img.onload = () => {
          const maxDim = 1400;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          resolve(canvas.toDataURL(outMime, 0.86));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---- MAIN ROUTER ----
  function renderView() {
    const container = document.getElementById('view-website-builder');
    if (!container) return;
    const proj = getActiveProject();
    if (!proj) {
      renderDashboard(container);
    } else {
      renderWorkspace(container, proj);
    }
  }

  // ---- 1. WEBSITE BUILDER DASHBOARD ----
  function renderDashboard(container) {
    const totalPages = projectsCache.reduce((sum, p) => sum + (p.pages?.length || 0), 0);
    const exportedCount = projectsCache.filter((p) => p.status === 'exported').length;
    const draftCount = projectsCache.length - exportedCount;

    const filtered = projectsCache.filter((p) => {
      const matchCat = dashCategory === 'All' || p.category === dashCategory;
      const q = dashSearch.trim().toLowerCase();
      const matchQ = !q || (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q);
      return matchCat && matchQ;
    });

    container.innerHTML = `
      <div class="spt-card p-3 p-md-4 mb-3 text-white" style="background: linear-gradient(135deg, #4f46e5 0%, #2563eb 55%, #0ea5e9 100%); border: 0;">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <h4 class="fw-bold mb-1"><i class="bi bi-window-plus me-2"></i>No-Code Visual Website Builder</h4>
            <p class="mb-0 small opacity-75">Build responsive multi-page websites visually, customize themes &amp; SEO, and export clean HTML/CSS/JS or ZIP offline.</p>
          </div>
          <button type="button" class="btn btn-light fw-semibold" id="wbCreateNewBtn"><i class="bi bi-plus-circle me-1 text-primary"></i>Create New Website</button>
        </div>
      </div>

      <div class="row g-2 g-md-3 mb-3">
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Total Websites</div><div class="fs-4 fw-bold">${projectsCache.length}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Total Pages</div><div class="fs-4 fw-bold text-primary">${totalPages}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Exported / Ready</div><div class="fs-4 fw-bold text-success">${exportedCount}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Drafts</div><div class="fs-4 fw-bold text-warning">${draftCount}</div></div></div>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-md-6">
            <input type="search" class="form-control form-control-sm" id="wbDashSearch" placeholder="Search your website projects..." value="${WbCodegen.esc(dashSearch)}">
          </div>
          <div class="col-md-4">
            <select class="form-select form-select-sm" id="wbDashCat">
              <option value="All">All Categories</option>
              ${WbLibrary.CATEGORIES.map((c) => `<option value="${WbCodegen.esc(c)}" ${dashCategory === c ? 'selected' : ''}>${WbCodegen.esc(c)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-2 text-md-end">
            <span class="small text-muted">${filtered.length} project(s)</span>
          </div>
        </div>
      </div>

      ${filtered.length ? `
        <div class="row g-3">
          ${filtered.map((p) => `
            <div class="col-md-6 col-xl-4">
              <div class="spt-card p-3 h-100 d-flex flex-column">
                <div class="wb-project-thumb mb-2" style="background: linear-gradient(135deg, ${p.theme?.primary || '#2563eb'}, ${p.theme?.secondary || '#0f172a'});">
                  <div class="fw-bold fs-5 text-truncate w-100">${WbCodegen.esc(p.globalSettings?.brandName || p.name)}</div>
                  <small class="opacity-75">${WbCodegen.esc(p.category)}</small>
                </div>
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <h6 class="fw-bold mb-0 text-truncate">${WbCodegen.esc(p.name)}</h6>
                  <span class="badge ${p.status === 'exported' ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}">${p.status === 'exported' ? 'Exported' : 'Draft'}</span>
                </div>
                <div class="small text-muted mb-3">${p.pages?.length || 1} page(s) • Updated ${Utils.formatDate(p.updatedAt)}</div>
                <div class="mt-auto d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-sm btn-primary flex-fill" data-wb-open="${WbCodegen.esc(p.id)}"><i class="bi bi-pencil-square me-1"></i>Edit</button>
                  <button type="button" class="btn btn-sm btn-outline-primary" data-wb-preview="${WbCodegen.esc(p.id)}" title="Preview"><i class="bi bi-eye"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-success" data-wb-zip="${WbCodegen.esc(p.id)}" title="Download ZIP"><i class="bi bi-file-earmark-zip"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" data-wb-dup="${WbCodegen.esc(p.id)}" title="Duplicate"><i class="bi bi-files"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" data-wb-ren="${WbCodegen.esc(p.id)}" title="Rename"><i class="bi bi-input-cursor-text"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-danger" data-wb-del="${WbCodegen.esc(p.id)}" title="Delete"><i class="bi bi-trash"></i></button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      ` : `
        <div class="spt-card p-5 text-center">
          <i class="bi bi-globe2 fs-1 text-primary mb-2"></i>
          <h5 class="fw-bold">No Websites Created Yet</h5>
          <p class="text-muted small mb-3">Launch the Website Creation Wizard to start from a ready-made multi-page template or a blank canvas.</p>
          <button type="button" class="btn btn-primary" id="wbEmptyCreateBtn"><i class="bi bi-plus-lg me-1"></i>Create Your First Website</button>
        </div>
      `}
    `;

    container.querySelector('#wbCreateNewBtn')?.addEventListener('click', () => openCreateWizardModal());
    container.querySelector('#wbEmptyCreateBtn')?.addEventListener('click', () => openCreateWizardModal());
    container.querySelector('#wbDashSearch')?.addEventListener('input', (e) => { dashSearch = e.target.value; renderView(); });
    container.querySelector('#wbDashCat')?.addEventListener('change', (e) => { dashCategory = e.target.value; renderView(); });

    container.querySelectorAll('[data-wb-open]').forEach((b) => b.addEventListener('click', () => {
      const id = b.getAttribute('data-wb-open');
      openProjectEditor(id);
    }));
    container.querySelectorAll('[data-wb-preview]').forEach((b) => b.addEventListener('click', () => {
      const p = projectsCache.find((x) => x.id === b.getAttribute('data-wb-preview'));
      if (p) openLivePreviewModal(p, p.pages[0]?.id);
    }));
    container.querySelectorAll('[data-wb-zip]').forEach((b) => b.addEventListener('click', async () => {
      const p = projectsCache.find((x) => x.id === b.getAttribute('data-wb-zip'));
      if (p) await handleExportZip(p);
    }));
    container.querySelectorAll('[data-wb-dup]').forEach((b) => b.addEventListener('click', async () => {
      const orig = projectsCache.find((x) => x.id === b.getAttribute('data-wb-dup'));
      if (!orig) return;
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = WbLibrary.uid('wb');
      copy.name = `${orig.name} (Copy)`;
      copy.status = 'draft';
      copy.createdAt = Date.now();
      copy.updatedAt = Date.now();
      await DB.put(DB.STORES.WEBSITE_PROJECTS, copy);
      projectsCache.unshift(copy);
      Utils.showToast('Website duplicated', 'success');
      renderView();
    }));
    container.querySelectorAll('[data-wb-ren]').forEach((b) => b.addEventListener('click', async () => {
      const p = projectsCache.find((x) => x.id === b.getAttribute('data-wb-ren'));
      if (!p) return;
      const next = window.prompt('Rename website project:', p.name);
      if (!next || !next.trim()) return;
      p.name = next.trim();
      await saveProjectNow(p);
      renderView();
    }));
    container.querySelectorAll('[data-wb-del]').forEach((b) => b.addEventListener('click', async () => {
      const p = projectsCache.find((x) => x.id === b.getAttribute('data-wb-del'));
      if (!p) return;
      const ok = await Utils.confirmDialog({
        title: 'Delete Website Project?',
        message: `Delete "${p.name}" and all its pages & uploaded assets? This cannot be undone.`,
        confirmText: 'Delete',
        confirmVariant: 'danger'
      });
      if (!ok) return;
      await DB.remove(DB.STORES.WEBSITE_PROJECTS, p.id);
      projectsCache = projectsCache.filter((x) => x.id !== p.id);
      Utils.showToast('Website deleted', 'success');
      renderView();
    }));
  }

  function openProjectEditor(id) {
    const p = projectsCache.find((x) => x.id === id);
    if (!p) return;
    activeProjectId = p.id;
    activePageId = p.pages.find((pg) => pg.isHome)?.id || p.pages[0]?.id || null;
    selectedSectionId = p.pages[0]?.sections?.[0]?.id || null;
    historyUndo = [];
    historyRedo = [];
    saveState = 'Saved';
    renderView();
  }

  // ---- CREATION WIZARD MODAL ----
  function openCreateWizardModal() {
    document.getElementById('wbWizardModal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'modal fade';
    modal.id = 'wbWizardModal';
    modal.tabIndex = -1;
    modal.innerHTML = `
      <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content rounded-4">
          <div class="modal-header">
            <h5 class="modal-title fw-bold"><i class="bi bi-magic me-2 text-primary"></i>Website Creation Wizard</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Website Name *</label>
                <input type="text" class="form-control" id="wbWizName" placeholder="e.g. VinnerTECH Solutions" value="My Business Website">
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Brand / Business Name</label>
                <input type="text" class="form-control" id="wbWizBrand" placeholder="e.g. VinnerTECH" value="VinnerTECH">
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Category</label>
                <select class="form-select" id="wbWizCat">
                  ${WbLibrary.CATEGORIES.map((c) => `<option value="${WbCodegen.esc(c)}">${WbCodegen.esc(c)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Theme Preset</label>
                <select class="form-select" id="wbWizTheme">
                  ${WbLibrary.THEME_PRESETS.map((t) => `<option value="${WbCodegen.esc(t.id)}">${WbCodegen.esc(t.name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-12">
                <label class="form-label small fw-semibold">Starting Template</label>
                <select class="form-select" id="wbWizTpl">
                  ${WbLibrary.TEMPLATES.map((t) => `<option value="${WbCodegen.esc(t.id)}">${WbCodegen.esc(t.name)} — ${WbCodegen.esc(t.tagline)}</option>`).join('')}
                </select>
              </div>
              <div class="col-12">
                <label class="form-label small fw-semibold">Website Description</label>
                <input type="text" class="form-control" id="wbWizDesc" value="Professional responsive website built offline with V-SmartApp.">
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold">Primary Color</label>
                <input type="color" class="form-control form-control-color w-100" id="wbWizPrimary" value="#2563eb">
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold">Secondary Color</label>
                <input type="color" class="form-control form-control-color w-100" id="wbWizSecondary" value="#0f172a">
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold">Logo (Optional)</label>
                <input type="file" class="form-control form-control-sm" id="wbWizLogo" accept=".png,.jpg,.jpeg,.webp,.svg">
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
            <button type="button" class="btn btn-primary" id="wbWizSubmitBtn"><i class="bi bi-check2-circle me-1"></i>Create &amp; Open Editor</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const bsModal = window.bootstrap.Modal.getOrCreateInstance(modal);
    bsModal.show();

    modal.querySelector('#wbWizTheme')?.addEventListener('change', (e) => {
      const preset = WbLibrary.THEME_PRESETS.find((t) => t.id === e.target.value);
      if (preset) {
        modal.querySelector('#wbWizPrimary').value = preset.primary;
        modal.querySelector('#wbWizSecondary').value = preset.secondary;
      }
    });

    modal.querySelector('#wbWizSubmitBtn')?.addEventListener('click', async () => {
      const name = modal.querySelector('#wbWizName').value.trim() || 'My Website';
      const brandName = modal.querySelector('#wbWizBrand').value.trim() || name;
      const category = modal.querySelector('#wbWizCat').value;
      const themeId = modal.querySelector('#wbWizTheme').value;
      const templateId = modal.querySelector('#wbWizTpl').value;
      const description = modal.querySelector('#wbWizDesc').value.trim();
      const primaryColor = modal.querySelector('#wbWizPrimary').value;
      const secondaryColor = modal.querySelector('#wbWizSecondary').value;
      const logoFile = modal.querySelector('#wbWizLogo').files?.[0];
      let logoData = '';
      if (logoFile) {
        try {
          logoData = await readAndOptimizeImageFile(logoFile);
        } catch (err) {
          Utils.showToast(err.message, 'warning');
          return;
        }
      }
      const newProj = WbLibrary.createProjectFromTemplate({
        name, category, brandName, description, logo: logoData, primaryColor, secondaryColor, themeId, templateId
      });
      await DB.put(DB.STORES.WEBSITE_PROJECTS, newProj);
      projectsCache.unshift(newProj);
      bsModal.hide();
      openProjectEditor(newProj.id);
      Utils.showToast(`Created "${newProj.name}"`, 'success');
    });
  }

  // ---- 2. THREE-PANEL VISUAL WORKSPACE ----
  function renderWorkspace(container, proj) {
    const page = getActivePage(proj);
    const selSec = page?.sections?.find((s) => s.id === selectedSectionId) || null;
    const widthMap = { desktop: '100%', tablet: '768px', mobile: '375px' };

    const assetsById = new Map((proj.assets || []).map((a) => [a.id, a]));
    const resolveInline = (val) => {
      const s = String(val || '');
      if (s.startsWith('wb_asset:')) return assetsById.get(s.slice(9))?.dataUrl || '';
      return WbCodegen.safeUrl(s, '');
    };
    const canvasCss = WbCodegen.generateCss(proj, resolveInline, true);

    container.innerHTML = `
      <div class="wb-studio-wrap">
        <!-- Top Toolbar -->
        <div class="wb-top-bar">
          <div class="d-flex align-items-center gap-2 flex-wrap">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wbBackDashBtn"><i class="bi bi-arrow-left me-1"></i>Projects</button>
            <strong class="text-truncate" style="max-width:180px;">${WbCodegen.esc(proj.name)}</strong>
            <span class="badge bg-primary-subtle text-primary">${WbCodegen.esc(page?.title || 'Home')} (${WbCodegen.esc(page?.slug || 'index')}.html)</span>
            <span id="wbSaveBadge" class="badge bg-success-subtle text-success">${saveState}</span>
          </div>

          <div class="d-flex align-items-center gap-1 flex-wrap">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wbUndoBtn" ${historyUndo.length ? '' : 'disabled'} title="Undo"><i class="bi bi-arrow-counterclockwise"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wbRedoBtn" ${historyRedo.length ? '' : 'disabled'} title="Redo"><i class="bi bi-arrow-clockwise"></i></button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="wbSaveNowBtn" title="Save Now"><i class="bi bi-save me-1"></i>Save</button>

            <div class="btn-group btn-group-sm ms-1" title="Device Preview">
              <button type="button" class="btn ${deviceMode === 'desktop' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-dev="desktop"><i class="bi bi-display"></i></button>
              <button type="button" class="btn ${deviceMode === 'tablet' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-dev="tablet"><i class="bi bi-tablet"></i></button>
              <button type="button" class="btn ${deviceMode === 'mobile' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-dev="mobile"><i class="bi bi-phone"></i></button>
            </div>

            <div class="btn-group btn-group-sm d-none d-md-inline-flex ms-1">
              <button type="button" class="btn btn-outline-secondary" id="wbZoomOutBtn">-</button>
              <button type="button" class="btn btn-outline-secondary disabled">${canvasZoom}%</button>
              <button type="button" class="btn btn-outline-secondary" id="wbZoomInBtn">+</button>
            </div>

            <button type="button" class="btn btn-sm btn-outline-secondary ms-1" id="wbPreviewBtn"><i class="bi bi-eye me-1"></i>Preview</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wbViewCodeBtn"><i class="bi bi-code-slash me-1"></i>Code</button>
            <button type="button" class="btn btn-sm btn-outline-info" id="wbOpenIdeBtn" title="Open Generated Website in Code Editor"><i class="bi bi-terminal me-1"></i>Open in IDE</button>
            <div class="btn-group btn-group-sm">
              <button type="button" class="btn btn-success dropdown-toggle" data-bs-toggle="dropdown"><i class="bi bi-download me-1"></i>Export</button>
              <ul class="dropdown-menu dropdown-menu-end">
                <li><button class="dropdown-item" type="button" id="wbExportZipBtn"><i class="bi bi-file-earmark-zip me-2 text-success"></i>Download Complete ZIP</button></li>
                <li><button class="dropdown-item" type="button" id="wbExportHtmlBtn"><i class="bi bi-filetype-html me-2 text-primary"></i>Download Standalone HTML</button></li>
              </ul>
            </div>
          </div>
        </div>

        <!-- Mobile Panel Tabs -->
        <div class="wb-mob-panel-tabs">
          <button type="button" class="btn btn-sm flex-fill ${mobTab === 'left' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-mob="left">Pages &amp; Sections</button>
          <button type="button" class="btn btn-sm flex-fill ${mobTab === 'canvas' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-mob="canvas">Canvas</button>
          <button type="button" class="btn btn-sm flex-fill ${mobTab === 'right' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-mob="right">Inspector</button>
        </div>

        <!-- Three-Panel Builder -->
        <div class="wb-workspace" data-mob-tab="${mobTab}">
          <!-- LEFT PANEL -->
          <aside class="wb-panel wb-left-col">
            <div class="btn-group btn-group-sm w-100 p-2 border-bottom">
              <button type="button" class="btn ${leftTab === 'elements' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-ltab="elements">Sections</button>
              <button type="button" class="btn ${leftTab === 'pages' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-ltab="pages">Pages</button>
              <button type="button" class="btn ${leftTab === 'nav' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-ltab="nav">Menu</button>
              <button type="button" class="btn ${leftTab === 'assets' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-ltab="assets">Assets</button>
            </div>
            <div class="wb-panel-body" id="wbLeftBody">
              ${renderLeftPanelBody(proj, page)}
            </div>
          </aside>

          <!-- CENTER VISUAL CANVAS -->
          <main class="wb-canvas-shell wb-center-col" id="wbCanvasShell">
            ${sectionClipboard ? `<div class="mb-2"><button type="button" class="btn btn-sm btn-primary" id="wbPasteSecBtn"><i class="bi bi-clipboard-plus me-1"></i>Paste Copied Section (${WbCodegen.esc(sectionClipboard.label || sectionClipboard.componentType)})</button></div>` : ''}
            <div class="wb-canvas-frame" id="wbCanvasFrame" style="width:${widthMap[deviceMode]};transform:scale(${canvasZoom / 100});">
              <style id="wbCanvasScopedCss">${canvasCss}</style>
              ${WbCodegen.renderNavHtml(proj, page, resolveInline, true)}
              <div id="wbCanvasDropZone">
                ${(page?.sections || []).length
                  ? (page.sections || []).map((s) => WbCodegen.renderSectionHtml(s, proj, resolveInline, { isPreview: true, includeControls: true, isSelected: s.id === selectedSectionId })).join('\n')
                  : `<div class="p-5 text-center text-muted border border-dashed m-4 rounded-3">This page has no sections yet. Drag or click any section from the left panel to add it.</div>`}
              </div>
              ${WbCodegen.renderFooterHtml(proj, true)}
            </div>
          </main>

          <!-- RIGHT INSPECTOR PANEL -->
          <aside class="wb-panel wb-right-col">
            <div class="btn-group btn-group-sm w-100 p-2 border-bottom">
              <button type="button" class="btn ${rightTab === 'content' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-rtab="content">Content</button>
              <button type="button" class="btn ${rightTab === 'style' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-rtab="style">Style</button>
              <button type="button" class="btn ${rightTab === 'seo' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-rtab="seo">SEO</button>
              <button type="button" class="btn ${rightTab === 'global' ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-rtab="global">Design</button>
            </div>
            <div class="wb-panel-body" id="wbRightBody">
              ${renderRightPanelBody(proj, page, selSec)}
            </div>
          </aside>
        </div>
      </div>
    `;

    bindWorkspaceEvents(container, proj, page, selSec);
  }

  function renderLeftPanelBody(proj, page) {
    if (leftTab === 'pages') {
      return `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="small">Website Pages (${proj.pages.length})</strong>
          <button type="button" class="btn btn-sm btn-primary py-0 px-2" id="wbAddPageBtn"><i class="bi bi-plus-lg"></i> Page</button>
        </div>
        <div class="d-grid gap-2">
          ${proj.pages.map((pg, idx) => `
            <div class="p-2 rounded border ${pg.id === page.id ? 'border-primary bg-primary-subtle' : ''}">
              <div class="d-flex justify-content-between align-items-center gap-1">
                <button type="button" class="btn btn-link btn-sm p-0 text-start fw-semibold text-decoration-none flex-fill text-truncate" data-wb-swpage="${WbCodegen.esc(pg.id)}">
                  ${pg.isHome ? '🏠 ' : ''}${WbCodegen.esc(pg.title)} <span class="text-muted fw-normal">(${WbCodegen.esc(pg.slug)}.html)</span>
                </button>
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn btn-outline-secondary py-0 px-1" data-wb-pgren="${WbCodegen.esc(pg.id)}" title="Rename"><i class="bi bi-pencil"></i></button>
                  <button type="button" class="btn btn-outline-secondary py-0 px-1" data-wb-pgdup="${WbCodegen.esc(pg.id)}" title="Duplicate"><i class="bi bi-files"></i></button>
                  ${proj.pages.length > 1 ? `<button type="button" class="btn btn-outline-danger py-0 px-1" data-wb-pgdel="${WbCodegen.esc(pg.id)}" title="Delete"><i class="bi bi-trash"></i></button>` : ''}
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 mt-1 small">
                <input type="text" class="form-control form-control-sm py-0" data-wb-pgslug="${WbCodegen.esc(pg.id)}" value="${WbCodegen.esc(pg.slug)}" title="URL Slug" style="max-width:120px;">
                ${!pg.isHome ? `<button type="button" class="btn btn-outline-secondary btn-sm py-0 px-1" data-wb-pghome="${WbCodegen.esc(pg.id)}">Set Home</button>` : '<span class="badge bg-success-subtle text-success">Home</span>'}
                <span class="text-muted ms-auto">${idx + 1}</span>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }

    if (leftTab === 'nav') {
      return `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="small">Navigation Menu</strong>
          <button type="button" class="btn btn-sm btn-primary py-0 px-2" id="wbAddNavBtn">+ Link</button>
        </div>
        <div class="mb-2">
          <label class="form-label small mb-1">Navbar Style</label>
          <select class="form-select form-select-sm" id="wbNavStyleSel">
            ${['sticky', 'simple', 'transparent', 'centered'].map((s) => `<option value="${s}" ${(proj.globalSettings?.navStyle || 'sticky') === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="d-grid gap-2">
          ${(proj.navigation || []).map((n, i) => `
            <div class="p-2 border rounded small">
              <div class="d-flex gap-1 mb-1">
                <input type="text" class="form-control form-control-sm" data-wb-navlbl="${i}" value="${WbCodegen.esc(n.label)}">
                <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1" data-wb-navup="${i}">↑</button>
                <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" data-wb-navdel="${i}">✕</button>
              </div>
              <div class="d-flex gap-1 align-items-center">
                <select class="form-select form-select-sm" data-wb-navpage="${i}">
                  <option value="__ext" ${n.type === 'external' ? 'selected' : ''}>External URL</option>
                  ${proj.pages.map((p) => `<option value="${WbCodegen.esc(p.id)}" ${n.type === 'page' && n.pageId === p.id ? 'selected' : ''}>Page: ${WbCodegen.esc(p.title)}</option>`).join('')}
                </select>
              </div>
              ${n.type === 'external' ? `<input type="url" class="form-control form-control-sm mt-1" data-wb-navurl="${i}" value="${WbCodegen.esc(n.url)}" placeholder="https://...">` : ''}
            </div>
          `).join('')}
        </div>
      `;
    }

    if (leftTab === 'assets') {
      const assets = proj.assets || [];
      return `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="small">Media Library (${assets.length})</strong>
          <label class="btn btn-sm btn-primary py-0 px-2 mb-0" style="cursor:pointer;">
            <i class="bi bi-upload me-1"></i>Upload
            <input type="file" id="wbAssetUploadInput" accept=".png,.jpg,.jpeg,.webp,.svg" multiple hidden>
          </label>
        </div>
        <div class="d-grid gap-2">
          ${assets.length ? assets.map((a) => `
            <div class="p-2 border rounded d-flex align-items-center gap-2 small">
              <img src="${WbCodegen.esc(a.dataUrl)}" alt="${WbCodegen.esc(a.alt || a.name)}" style="width:44px;height:44px;object-fit:cover;border-radius:6px;">
              <div class="flex-fill min-w-0">
                <div class="fw-semibold text-truncate">${WbCodegen.esc(a.name)}</div>
                <div class="text-muted" style="font-size:0.72rem;">${Utils.formatBytes(a.size || 0)}</div>
              </div>
              <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" data-wb-delasset="${WbCodegen.esc(a.id)}"><i class="bi bi-trash"></i></button>
            </div>
          `).join('') : '<div class="small text-muted text-center py-4">Upload JPG, PNG, WEBP, or SVG images to use across your website.</div>'}
        </div>
      `;
    }

    // Default: Elements / Sections Library
    const cats = ['All', 'Hero', 'Content', 'Forms', 'Elements', ...(customComponents.length ? ['Saved'] : [])];
    const allComps = [
      ...WbLibrary.COMPONENT_DEFINITIONS,
      ...customComponents.map((cc) => ({ type: `__custom:${cc.id}`, category: 'Saved', name: cc.name, icon: 'bi-bookmark-star', description: 'Saved reusable section', raw: cc.section }))
    ];
    const filtered = allComps.filter((c) => {
      const mc = compCategory === 'All' || c.category === compCategory;
      const mq = !compSearch.trim() || c.name.toLowerCase().includes(compSearch.toLowerCase()) || c.description.toLowerCase().includes(compSearch.toLowerCase());
      return mc && mq;
    });

    return `
      <input type="search" class="form-control form-control-sm mb-2" id="wbCompSearch" placeholder="Search sections..." value="${WbCodegen.esc(compSearch)}">
      <div class="d-flex flex-wrap gap-1 mb-2">
        ${cats.map((c) => `<button type="button" class="btn btn-sm py-0 px-2 ${compCategory === c ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-ccat="${c}">${c}</button>`).join('')}
      </div>
      <div class="d-grid gap-2">
        ${filtered.map((c) => `
          <div class="wb-comp-card" draggable="true" data-wb-drag-type="${WbCodegen.esc(c.type)}">
            <div class="d-flex justify-content-between align-items-center gap-2">
              <div class="min-w-0">
                <div class="fw-semibold small text-truncate"><i class="bi ${c.icon || 'bi-box'} me-1 text-primary"></i>${WbCodegen.esc(c.name)}</div>
                <div class="text-muted" style="font-size:0.72rem;">${WbCodegen.esc(c.description)}</div>
              </div>
              <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" data-wb-addsec="${WbCodegen.esc(c.type)}">+</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderRightPanelBody(proj, page, sec) {
    if (rightTab === 'seo') {
      const seo = page.seo || {};
      return `
        <h6 class="fw-bold small mb-2">Page SEO — ${WbCodegen.esc(page.title)}</h6>
        <div class="d-grid gap-2 small">
          <div><label class="form-label mb-1">Page Title</label><input type="text" class="form-control form-control-sm" data-wb-seo="title" value="${WbCodegen.esc(seo.title || '')}"></div>
          <div><label class="form-label mb-1">Meta Description</label><textarea class="form-control form-control-sm" rows="2" data-wb-seo="description">${WbCodegen.esc(seo.description || '')}</textarea></div>
          <div><label class="form-label mb-1">Keywords</label><input type="text" class="form-control form-control-sm" data-wb-seo="keywords" value="${WbCodegen.esc(seo.keywords || '')}"></div>
          <div><label class="form-label mb-1">Canonical URL</label><input type="url" class="form-control form-control-sm" data-wb-seo="canonical" value="${WbCodegen.esc(seo.canonical || '')}" placeholder="https://yourdomain.com/..."></div>
          <div><label class="form-label mb-1">Open Graph Title</label><input type="text" class="form-control form-control-sm" data-wb-seo="ogTitle" value="${WbCodegen.esc(seo.ogTitle || '')}"></div>
          <div><label class="form-label mb-1">Open Graph Description</label><input type="text" class="form-control form-control-sm" data-wb-seo="ogDescription" value="${WbCodegen.esc(seo.ogDescription || '')}"></div>
          <div><label class="form-label mb-1">Robots Meta</label><select class="form-select form-select-sm" data-wb-seo="robots">
            <option value="index,follow" ${seo.robots !== 'noindex,nofollow' ? 'selected' : ''}>index, follow</option>
            <option value="noindex,nofollow" ${seo.robots === 'noindex,nofollow' ? 'selected' : ''}>noindex, nofollow</option>
          </select></div>
        </div>
      `;
    }

    if (rightTab === 'global') {
      const t = proj.theme || {};
      const gs = proj.globalSettings || {};
      return `
        <h6 class="fw-bold small mb-2">Global Design System</h6>
        <div class="d-grid gap-2 small">
          <div>
            <label class="form-label mb-1">Theme Preset</label>
            <select class="form-select form-select-sm" id="wbGlobalPreset">
              ${WbLibrary.THEME_PRESETS.map((pr) => `<option value="${pr.id}" ${t.id === pr.id ? 'selected' : ''}>${WbCodegen.esc(pr.name)}</option>`).join('')}
            </select>
          </div>
          <div class="row g-2">
            <div class="col-6"><label class="form-label mb-1">Primary</label><input type="color" class="form-control form-control-color w-100" data-wb-theme="primary" value="${t.primary || '#2563eb'}"></div>
            <div class="col-6"><label class="form-label mb-1">Secondary</label><input type="color" class="form-control form-control-color w-100" data-wb-theme="secondary" value="${t.secondary || '#0f172a'}"></div>
            <div class="col-6"><label class="form-label mb-1">Accent</label><input type="color" class="form-control form-control-color w-100" data-wb-theme="accent" value="${t.accent || '#0ea5e9'}"></div>
            <div class="col-6"><label class="form-label mb-1">Background</label><input type="color" class="form-control form-control-color w-100" data-wb-theme="bg" value="${t.bg || '#ffffff'}"></div>
          </div>
          <div>
            <label class="form-label mb-1">Heading Font</label>
            <select class="form-select form-select-sm" data-wb-theme="headingFont">
              ${WbLibrary.FONT_OPTIONS.map((f) => `<option value="${f.id}" ${t.headingFont === f.id ? 'selected' : ''}>${WbCodegen.esc(f.label)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="form-label mb-1">Body Font</label>
            <select class="form-select form-select-sm" data-wb-theme="bodyFont">
              ${WbLibrary.FONT_OPTIONS.map((f) => `<option value="${f.id}" ${t.bodyFont === f.id ? 'selected' : ''}>${WbCodegen.esc(f.label)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="form-label mb-1">Button Style</label>
            <select class="form-select form-select-sm" data-wb-theme="buttonStyle">
              ${['rounded', 'pill', 'square', 'outlined'].map((bs) => `<option value="${bs}" ${t.buttonStyle === bs ? 'selected' : ''}>${bs}</option>`).join('')}
            </select>
          </div>
          <hr class="my-1">
          <div><label class="form-label mb-1">Brand Name</label><input type="text" class="form-control form-control-sm" data-wb-gs="brandName" value="${WbCodegen.esc(gs.brandName || '')}"></div>
          <div><label class="form-label mb-1">Announcement Bar</label><input type="text" class="form-control form-control-sm" data-wb-gs="announcementBar" value="${WbCodegen.esc(gs.announcementBar || '')}" placeholder="Optional top banner text"></div>
          <div><label class="form-label mb-1">Public Base URL (for sitemap.xml)</label><input type="url" class="form-control form-control-sm" data-wb-gs="baseUrl" value="${WbCodegen.esc(gs.baseUrl || '')}" placeholder="https://example.com"></div>
          <div><label class="form-label mb-1">Footer Copyright Text</label><input type="text" class="form-control form-control-sm" data-wb-gs="footerText" value="${WbCodegen.esc(gs.footerText || '')}"></div>
          <div><label class="form-label mb-1">Custom CSS (Advanced)</label><textarea class="form-control form-control-sm font-monospace" rows="3" data-wb-gs="customCss" placeholder="/* Custom CSS rules */">${WbCodegen.esc(gs.customCss || '')}</textarea></div>
        </div>
      `;
    }

    if (!sec) {
      return '<div class="small text-muted text-center py-4">Click any section on the canvas to inspect and edit its content &amp; styles.</div>';
    }

    if (rightTab === 'style') {
      const s = sec.styles || {};
      const r = sec.responsive || {};
      const v = sec.visibility || { desktop: true, tablet: true, mobile: true };
      return `
        <h6 class="fw-bold small mb-2">Section Style &amp; Responsive</h6>
        <div class="d-grid gap-2 small">
          <div>
            <label class="form-label mb-1">Background Type</label>
            <select class="form-select form-select-sm" data-wb-sstyle="bgType">
              ${['bg', 'surface', 'solid', 'gradient', 'image'].map((x) => `<option value="${x}" ${s.bgType === x ? 'selected' : ''}>${x}</option>`).join('')}
            </select>
          </div>
          ${s.bgType === 'solid' ? `<div><label class="form-label mb-1">Background Color</label><input type="color" class="form-control form-control-color w-100" data-wb-sstyle="bgColor" value="${s.bgColor || '#ffffff'}"></div>` : ''}
          ${s.bgType === 'gradient' ? `<div><label class="form-label mb-1">Gradient CSS</label><input type="text" class="form-control form-control-sm" data-wb-sstyle="bgGradient" value="${WbCodegen.esc(s.bgGradient || '')}"></div>` : ''}
          <div class="row g-2">
            <div class="col-6"><label class="form-label mb-1">Padding Top (px)</label><input type="number" class="form-control form-control-sm" data-wb-sstyle="paddingTop" value="${Number(s.paddingTop ?? 64)}"></div>
            <div class="col-6"><label class="form-label mb-1">Padding Bottom</label><input type="number" class="form-control form-control-sm" data-wb-sstyle="paddingBottom" value="${Number(s.paddingBottom ?? 64)}"></div>
          </div>
          <div>
            <label class="form-label mb-1">Text Alignment</label>
            <select class="form-select form-select-sm" data-wb-sstyle="align">
              ${['left', 'center', 'right'].map((a) => `<option value="${a}" ${s.align === a ? 'selected' : ''}>${a}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="form-label mb-1">Desktop Grid Columns</label>
            <select class="form-select form-select-sm" data-wb-sresp="columnsDesktop">
              ${[2, 3, 4].map((n) => `<option value="${n}" ${(r.columnsDesktop || 3) == n ? 'selected' : ''}>${n} Columns</option>`).join('')}
            </select>
          </div>
          <div class="border rounded p-2">
            <div class="fw-semibold mb-1">Device Visibility</div>
            <div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="wbVisD" ${v.desktop !== false ? 'checked' : ''}><label class="form-check-label" for="wbVisD">Desktop</label></div>
            <div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="wbVisT" ${v.tablet !== false ? 'checked' : ''}><label class="form-check-label" for="wbVisT">Tablet</label></div>
            <div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="wbVisM" ${v.mobile !== false ? 'checked' : ''}><label class="form-check-label" for="wbVisM">Mobile</label></div>
          </div>
          <button type="button" class="btn btn-sm btn-outline-primary" id="wbSaveCompBtn"><i class="bi bi-bookmark-plus me-1"></i>Save as Reusable Component</button>
        </div>
      `;
    }

    // Default: Content Inspector
    const c = sec.content || {};
    const scalarFields = Object.entries(c).filter(([, val]) => typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean');
    return `
      <div class="d-flex justify-content-between align-items-center mb-2">
        <h6 class="fw-bold small mb-0">${WbCodegen.esc(sec.label || sec.componentType)}</h6>
        <span class="badge bg-secondary-subtle text-secondary">Content</span>
      </div>
      <div class="d-grid gap-2 small">
        ${scalarFields.map(([k, val]) => {
          if (k === 'imageUrl') {
            return `
              <div class="border rounded p-2">
                <label class="form-label fw-semibold mb-1">Image Source</label>
                <div class="d-flex gap-1 mb-1">
                  <label class="btn btn-sm btn-outline-primary flex-fill mb-0" style="cursor:pointer;">
                    <i class="bi bi-upload me-1"></i>Upload Image
                    <input type="file" id="wbSecImgUpload" accept=".png,.jpg,.jpeg,.webp,.svg" hidden>
                  </label>
                  ${(proj.assets || []).length ? `
                    <select class="form-select form-select-sm flex-fill" id="wbSecAssetPick">
                      <option value="">Pick Asset...</option>
                      ${proj.assets.map((a) => `<option value="wb_asset:${WbCodegen.esc(a.id)}" ${val === `wb_asset:${a.id}` ? 'selected' : ''}>${WbCodegen.esc(a.name)}</option>`).join('')}
                    </select>
                  ` : ''}
                </div>
                <input type="text" class="form-control form-control-sm" data-wb-sfield="imageUrl" value="${WbCodegen.esc(val)}" placeholder="URL or asset ref">
              </div>`;
          }
          if (typeof val === 'boolean') {
            return `<div class="form-check"><input class="form-check-input" type="checkbox" data-wb-sbool="${WbCodegen.esc(k)}" ${val ? 'checked' : ''}><label class="form-check-label">${WbCodegen.esc(k)}</label></div>`;
          }
          if (k === 'paragraph' || k === 'subheading' || String(val).length > 80) {
            return `<div><label class="form-label mb-1">${WbCodegen.esc(k)}</label><textarea class="form-control form-control-sm" rows="2" data-wb-sfield="${WbCodegen.esc(k)}">${WbCodegen.esc(val)}</textarea></div>`;
          }
          return `<div><label class="form-label mb-1">${WbCodegen.esc(k)}</label><input type="text" class="form-control form-control-sm" data-wb-sfield="${WbCodegen.esc(k)}" value="${WbCodegen.esc(val)}"></div>`;
        }).join('')}
      </div>
    `;
  }

  // ---- WORKSPACE EVENTS ----
  function bindWorkspaceEvents(container, proj, page, selSec) {
    container.querySelector('#wbBackDashBtn')?.addEventListener('click', async () => {
      await saveProjectNow(proj);
      activeProjectId = null;
      renderView();
    });
    container.querySelector('#wbSaveNowBtn')?.addEventListener('click', () => saveProjectNow(proj));
    container.querySelector('#wbUndoBtn')?.addEventListener('click', () => {
      if (!historyUndo.length) return;
      historyRedo.push(JSON.stringify(proj));
      const prev = JSON.parse(historyUndo.pop());
      const idx = projectsCache.findIndex((x) => x.id === prev.id);
      if (idx >= 0) projectsCache[idx] = prev;
      scheduleAutosave(prev);
      renderView();
    });
    container.querySelector('#wbRedoBtn')?.addEventListener('click', () => {
      if (!historyRedo.length) return;
      historyUndo.push(JSON.stringify(proj));
      const next = JSON.parse(historyRedo.pop());
      const idx = projectsCache.findIndex((x) => x.id === next.id);
      if (idx >= 0) projectsCache[idx] = next;
      scheduleAutosave(next);
      renderView();
    });

    container.querySelectorAll('[data-wb-dev]').forEach((b) => b.addEventListener('click', () => { deviceMode = b.getAttribute('data-wb-dev'); renderView(); }));
    container.querySelectorAll('[data-wb-mob]').forEach((b) => b.addEventListener('click', () => { mobTab = b.getAttribute('data-wb-mob'); renderView(); }));
    container.querySelectorAll('[data-wb-ltab]').forEach((b) => b.addEventListener('click', () => { leftTab = b.getAttribute('data-wb-ltab'); renderView(); }));
    container.querySelectorAll('[data-wb-rtab]').forEach((b) => b.addEventListener('click', () => { rightTab = b.getAttribute('data-wb-rtab'); renderView(); }));
    container.querySelector('#wbZoomInBtn')?.addEventListener('click', () => { canvasZoom = Math.min(125, canvasZoom + 15); renderView(); });
    container.querySelector('#wbZoomOutBtn')?.addEventListener('click', () => { canvasZoom = Math.max(70, canvasZoom - 15); renderView(); });

    container.querySelector('#wbPreviewBtn')?.addEventListener('click', () => openLivePreviewModal(proj, page.id));
    container.querySelector('#wbViewCodeBtn')?.addEventListener('click', () => openCodeViewerModal(proj, page.id));
    container.querySelector('#wbExportZipBtn')?.addEventListener('click', () => handleExportZip(proj));
    container.querySelector('#wbExportHtmlBtn')?.addEventListener('click', () => handleExportStandalone(proj, page.id));
    container.querySelector('#wbOpenIdeBtn')?.addEventListener('click', async () => {
      const files = WbCodegen.buildFilesMap(proj, { mode: 'zip' });
      await window.SPT.OfficeCodeStudio?.openWebsiteInCodeIDE?.(files, proj.name);
    });

    // Canvas Section selection, inline edit & actions
    container.querySelectorAll('.wb-canvas-sec').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-wb-sec-act]')) return;
        const sid = el.getAttribute('data-sec-id');
        if (sid !== selectedSectionId) {
          selectedSectionId = sid;
          renderView();
        }
      });

      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/wb-move-sec', el.getAttribute('data-sec-id'));
      });
      el.addEventListener('dragover', (e) => {
        e.preventDefault();
        el.classList.add('wb-sec-drop-over');
      });
      el.addEventListener('dragleave', () => el.classList.remove('wb-sec-drop-over'));
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        el.classList.remove('wb-sec-drop-over');
        const targetId = el.getAttribute('data-sec-id');
        const addType = e.dataTransfer.getData('text/wb-add-type');
        const moveId = e.dataTransfer.getData('text/wb-move-sec');
        if (addType) {
          insertSectionAt(proj, page, addType, targetId);
        } else if (moveId && moveId !== targetId) {
          pushUndo(proj);
          const fromIdx = page.sections.findIndex((s) => s.id === moveId);
          const toIdx = page.sections.findIndex((s) => s.id === targetId);
          if (fromIdx >= 0 && toIdx >= 0) {
            const [moved] = page.sections.splice(fromIdx, 1);
            page.sections.splice(toIdx, 0, moved);
            selectedSectionId = moved.id;
            scheduleAutosave(proj);
            renderView();
          }
        }
      });
    });

    // Drop on empty canvas
    const dropZone = container.querySelector('#wbCanvasDropZone');
    dropZone?.addEventListener('dragover', (e) => e.preventDefault());
    dropZone?.addEventListener('drop', (e) => {
      if (e.target.closest('.wb-canvas-sec')) return;
      e.preventDefault();
      const addType = e.dataTransfer.getData('text/wb-add-type');
      if (addType) insertSectionAt(proj, page, addType, null);
    });

    // Inline editing (updates structured JSON model safely)
    container.querySelectorAll('[data-wb-edit]').forEach((ed) => {
      ed.addEventListener('input', () => {
        const secEl = ed.closest('.wb-canvas-sec');
        const sec = page.sections.find((s) => s.id === secEl?.getAttribute('data-sec-id'));
        if (!sec) return;
        setNestedValue(sec.content, ed.getAttribute('data-wb-edit'), ed.textContent.trim());
        scheduleAutosave(proj);
      });
    });

    // Section contextual toolbar actions
    container.querySelectorAll('[data-wb-sec-act]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = b.getAttribute('data-wb-sec-act');
      const sid = b.getAttribute('data-sec-id');
      const idx = page.sections.findIndex((s) => s.id === sid);
      if (idx < 0) return;
      pushUndo(proj);
      if (act === 'up' && idx > 0) {
        [page.sections[idx - 1], page.sections[idx]] = [page.sections[idx], page.sections[idx - 1]];
      } else if (act === 'down' && idx < page.sections.length - 1) {
        [page.sections[idx], page.sections[idx + 1]] = [page.sections[idx + 1], page.sections[idx]];
      } else if (act === 'dup') {
        const clone = JSON.parse(JSON.stringify(page.sections[idx]));
        clone.id = WbLibrary.uid('sec');
        page.sections.splice(idx + 1, 0, clone);
        selectedSectionId = clone.id;
      } else if (act === 'copy') {
        sectionClipboard = JSON.parse(JSON.stringify(page.sections[idx]));
        Utils.showToast('Section copied — switch pages or click Paste', 'info');
      } else if (act === 'del') {
        page.sections.splice(idx, 1);
        selectedSectionId = page.sections[0]?.id || null;
      }
      scheduleAutosave(proj);
      renderView();
    }));

    container.querySelector('#wbPasteSecBtn')?.addEventListener('click', () => {
      if (!sectionClipboard) return;
      pushUndo(proj);
      const clone = JSON.parse(JSON.stringify(sectionClipboard));
      clone.id = WbLibrary.uid('sec');
      page.sections.push(clone);
      selectedSectionId = clone.id;
      scheduleAutosave(proj);
      renderView();
    });

    // Left Panel: Elements
    container.querySelector('#wbCompSearch')?.addEventListener('input', (e) => { compSearch = e.target.value; renderView(); });
    container.querySelectorAll('[data-wb-ccat]').forEach((b) => b.addEventListener('click', () => { compCategory = b.getAttribute('data-wb-ccat'); renderView(); }));
    container.querySelectorAll('[data-wb-drag-type]').forEach((card) => {
      card.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/wb-add-type', card.getAttribute('data-wb-drag-type')));
    });
    container.querySelectorAll('[data-wb-addsec]').forEach((b) => b.addEventListener('click', () => {
      insertSectionAt(proj, page, b.getAttribute('data-wb-addsec'), null);
    }));

    // Left Panel: Pages
    container.querySelector('#wbAddPageBtn')?.addEventListener('click', () => {
      const title = window.prompt('New page title (e.g. Portfolio, FAQ, Blog):');
      if (!title || !title.trim()) return;
      const baseSlug = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page';
      const used = new Set(proj.pages.map((p) => p.slug));
      let slug = baseSlug;
      let c = 2;
      while (used.has(slug)) slug = `${baseSlug}-${c++}`;
      pushUndo(proj);
      const newPg = {
        id: WbLibrary.uid('pg'),
        title: title.trim(),
        slug,
        isHome: false,
        showInNav: true,
        seo: { title: `${title.trim()} — ${proj.name}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
        sections: [WbLibrary.createSection('rich-text', { content: { heading: title.trim() } })]
      };
      proj.pages.push(newPg);
      proj.navigation.push({ id: WbLibrary.uid('nav'), label: newPg.title, type: 'page', pageId: newPg.id, url: `${newPg.slug}.html`, visible: true, children: [] });
      activePageId = newPg.id;
      selectedSectionId = newPg.sections[0].id;
      scheduleAutosave(proj);
      renderView();
    });
    container.querySelectorAll('[data-wb-swpage]').forEach((b) => b.addEventListener('click', () => {
      activePageId = b.getAttribute('data-wb-swpage');
      const nextPg = getActivePage(proj);
      selectedSectionId = nextPg?.sections?.[0]?.id || null;
      renderView();
    }));
    container.querySelectorAll('[data-wb-pgren]').forEach((b) => b.addEventListener('click', () => {
      const pg = proj.pages.find((x) => x.id === b.getAttribute('data-wb-pgren'));
      if (!pg) return;
      const next = window.prompt('Rename page:', pg.title);
      if (!next || !next.trim()) return;
      pushUndo(proj);
      pg.title = next.trim();
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-pgslug]').forEach((inp) => inp.addEventListener('change', (e) => {
      const pid = inp.getAttribute('data-wb-pgslug');
      const pg = proj.pages.find((x) => x.id === pid);
      if (!pg) return;
      const clean = e.target.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'page';
      if (proj.pages.some((x) => x.id !== pid && x.slug === clean)) {
        Utils.showToast(`Slug "${clean}" already exists!`, 'warning');
        e.target.value = pg.slug;
        return;
      }
      pushUndo(proj);
      pg.slug = clean;
      (proj.navigation || []).forEach((n) => { if (n.pageId === pid) n.url = `${clean}.html`; });
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-pghome]').forEach((b) => b.addEventListener('click', () => {
      const pid = b.getAttribute('data-wb-pghome');
      pushUndo(proj);
      proj.pages.forEach((p) => { p.isHome = p.id === pid; });
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-pgdup]').forEach((b) => b.addEventListener('click', () => {
      const orig = proj.pages.find((x) => x.id === b.getAttribute('data-wb-pgdup'));
      if (!orig) return;
      pushUndo(proj);
      const clone = JSON.parse(JSON.stringify(orig));
      clone.id = WbLibrary.uid('pg');
      clone.title = `${orig.title} Copy`;
      clone.slug = `${orig.slug}-copy-${Date.now().toString(36).slice(-3)}`;
      clone.isHome = false;
      clone.sections.forEach((s) => { s.id = WbLibrary.uid('sec'); });
      proj.pages.push(clone);
      activePageId = clone.id;
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-pgdel]').forEach((b) => b.addEventListener('click', async () => {
      const pid = b.getAttribute('data-wb-pgdel');
      const pg = proj.pages.find((x) => x.id === pid);
      if (!pg || proj.pages.length <= 1) return;
      const inNav = (proj.navigation || []).some((n) => n.pageId === pid);
      const ok = await Utils.confirmDialog({
        title: 'Delete Page?',
        message: inNav ? `"${pg.title}" is referenced in your Navigation Menu. Deleting it will remove its menu links too.` : `Delete "${pg.title}"?`,
        confirmText: 'Delete Page',
        confirmVariant: 'danger'
      });
      if (!ok) return;
      pushUndo(proj);
      proj.pages = proj.pages.filter((p) => p.id !== pid);
      proj.navigation = (proj.navigation || []).filter((n) => n.pageId !== pid);
      if (activePageId === pid) activePageId = proj.pages[0].id;
      scheduleAutosave(proj);
      renderView();
    }));

    // Left Panel: Navigation & Assets
    container.querySelector('#wbNavStyleSel')?.addEventListener('change', (e) => {
      pushUndo(proj);
      proj.globalSettings.navStyle = e.target.value;
      scheduleAutosave(proj);
      renderView();
    });
    container.querySelector('#wbAddNavBtn')?.addEventListener('click', () => {
      pushUndo(proj);
      proj.navigation.push({ id: WbLibrary.uid('nav'), label: 'New Link', type: 'external', url: 'https://example.com', visible: true, children: [] });
      scheduleAutosave(proj);
      renderView();
    });
    container.querySelectorAll('[data-wb-navlbl]').forEach((el) => el.addEventListener('input', (e) => {
      proj.navigation[Number(el.getAttribute('data-wb-navlbl'))].label = e.target.value;
      scheduleAutosave(proj);
    }));
    container.querySelectorAll('[data-wb-navpage]').forEach((el) => el.addEventListener('change', (e) => {
      const item = proj.navigation[Number(el.getAttribute('data-wb-navpage'))];
      if (e.target.value === '__ext') { item.type = 'external'; item.pageId = ''; }
      else { item.type = 'page'; item.pageId = e.target.value; }
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-navurl]').forEach((el) => el.addEventListener('input', (e) => {
      proj.navigation[Number(el.getAttribute('data-wb-navurl'))].url = e.target.value;
      scheduleAutosave(proj);
    }));
    container.querySelectorAll('[data-wb-navdel]').forEach((el) => el.addEventListener('click', () => {
      proj.navigation.splice(Number(el.getAttribute('data-wb-navdel')), 1);
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-navup]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.getAttribute('data-wb-navup'));
      if (i > 0) {
        [proj.navigation[i - 1], proj.navigation[i]] = [proj.navigation[i], proj.navigation[i - 1]];
        scheduleAutosave(proj);
        renderView();
      }
    }));

    container.querySelector('#wbAssetUploadInput')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      for (const f of files) {
        try {
          const dataUrl = await readAndOptimizeImageFile(f);
          proj.assets = proj.assets || [];
          proj.assets.push({ id: WbLibrary.uid('ast'), name: f.name, type: f.type, size: f.size, dataUrl, alt: f.name });
        } catch (err) {
          Utils.showToast(err.message, 'warning');
        }
      }
      scheduleAutosave(proj);
      renderView();
    });
    container.querySelectorAll('[data-wb-delasset]').forEach((b) => b.addEventListener('click', () => {
      const aid = b.getAttribute('data-wb-delasset');
      proj.assets = (proj.assets || []).filter((a) => a.id !== aid);
      scheduleAutosave(proj);
      renderView();
    }));

    // Right Panel: Section Content / Style / SEO / Global
    if (selSec) {
      container.querySelectorAll('[data-wb-sfield]').forEach((el) => el.addEventListener('input', (e) => {
        selSec.content[el.getAttribute('data-wb-sfield')] = e.target.value;
        scheduleAutosave(proj);
      }));
      container.querySelectorAll('[data-wb-sfield]').forEach((el) => el.addEventListener('change', () => renderView()));
      container.querySelectorAll('[data-wb-sbool]').forEach((el) => el.addEventListener('change', (e) => {
        selSec.content[el.getAttribute('data-wb-sbool')] = e.target.checked;
        scheduleAutosave(proj);
        renderView();
      }));
      container.querySelector('#wbSecAssetPick')?.addEventListener('change', (e) => {
        if (e.target.value) {
          selSec.content.imageUrl = e.target.value;
          scheduleAutosave(proj);
          renderView();
        }
      });
      container.querySelector('#wbSecImgUpload')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const dataUrl = await readAndOptimizeImageFile(f);
          const asset = { id: WbLibrary.uid('ast'), name: f.name, type: f.type, size: f.size, dataUrl, alt: f.name };
          proj.assets = proj.assets || [];
          proj.assets.push(asset);
          selSec.content.imageUrl = `wb_asset:${asset.id}`;
          scheduleAutosave(proj);
          renderView();
        } catch (err) {
          Utils.showToast(err.message, 'warning');
        }
      });
      container.querySelectorAll('[data-wb-sstyle]').forEach((el) => el.addEventListener('change', (e) => {
        pushUndo(proj);
        const key = el.getAttribute('data-wb-sstyle');
        selSec.styles[key] = el.type === 'number' ? Number(e.target.value) : e.target.value;
        scheduleAutosave(proj);
        renderView();
      }));
      container.querySelectorAll('[data-wb-sresp]').forEach((el) => el.addEventListener('change', (e) => {
        selSec.responsive[el.getAttribute('data-wb-sresp')] = Number(e.target.value);
        scheduleAutosave(proj);
        renderView();
      }));
      ['wbVisD', 'wbVisT', 'wbVisM'].forEach((vid, i) => {
        const k = ['desktop', 'tablet', 'mobile'][i];
        container.querySelector(`#${vid}`)?.addEventListener('change', (e) => {
          selSec.visibility = selSec.visibility || { desktop: true, tablet: true, mobile: true };
          selSec.visibility[k] = e.target.checked;
          scheduleAutosave(proj);
          renderView();
        });
      });
      container.querySelector('#wbSaveCompBtn')?.addEventListener('click', async () => {
        const name = window.prompt('Save custom component as:', selSec.label || 'Custom Section');
        if (!name || !name.trim()) return;
        const rec = { id: WbLibrary.uid('cc'), name: name.trim(), category: 'Saved', section: JSON.parse(JSON.stringify(selSec)) };
        await DB.put(DB.STORES.WEBSITE_TEMPLATES, rec);
        customComponents.push(rec);
        Utils.showToast(`Saved "${rec.name}" to Sections -> Saved`, 'success');
      });
    }

    container.querySelectorAll('[data-wb-seo]').forEach((el) => el.addEventListener('input', (e) => {
      page.seo = page.seo || {};
      page.seo[el.getAttribute('data-wb-seo')] = e.target.value;
      scheduleAutosave(proj);
    }));
    container.querySelector('#wbGlobalPreset')?.addEventListener('change', (e) => {
      const pr = WbLibrary.THEME_PRESETS.find((x) => x.id === e.target.value);
      if (!pr) return;
      pushUndo(proj);
      proj.theme = { ...pr };
      scheduleAutosave(proj);
      renderView();
    });
    container.querySelectorAll('[data-wb-theme]').forEach((el) => el.addEventListener('change', (e) => {
      pushUndo(proj);
      proj.theme[el.getAttribute('data-wb-theme')] = e.target.value;
      scheduleAutosave(proj);
      renderView();
    }));
    container.querySelectorAll('[data-wb-gs]').forEach((el) => el.addEventListener('change', (e) => {
      proj.globalSettings[el.getAttribute('data-wb-gs')] = e.target.value;
      scheduleAutosave(proj);
      renderView();
    }));
  }

  function insertSectionAt(proj, page, typeKey, beforeSectionId = null) {
    pushUndo(proj);
    let sec;
    if (String(typeKey).startsWith('__custom:')) {
      const cid = typeKey.slice(9);
      const found = customComponents.find((c) => c.id === cid);
      sec = found ? JSON.parse(JSON.stringify(found.section)) : WbLibrary.createSection('rich-text');
      sec.id = WbLibrary.uid('sec');
    } else {
      sec = WbLibrary.createSection(typeKey);
    }
    if (beforeSectionId) {
      const idx = page.sections.findIndex((s) => s.id === beforeSectionId);
      if (idx >= 0) page.sections.splice(idx, 0, sec);
      else page.sections.push(sec);
    } else {
      page.sections.push(sec);
    }
    selectedSectionId = sec.id;
    scheduleAutosave(proj);
    renderView();
  }

  // ---- CODE VIEWER & LIVE PREVIEW & EXPORT ----
  function openCodeViewerModal(proj, currentPageId) {
    document.getElementById('wbCodeModal')?.remove();
    const files = WbCodegen.buildFilesMap(proj, { mode: 'zip' });
    const fileKeys = Object.keys(files).filter((k) => typeof files[k] === 'string' && !files[k].startsWith('data:'));
    let activeKey = fileKeys.find((k) => k === `${(proj.pages.find((p) => p.id === currentPageId)?.slug || 'index')}.html`) || fileKeys[0];

    const modal = document.createElement('div');
    modal.className = 'modal fade';
    modal.id = 'wbCodeModal';
    modal.tabIndex = -1;
    const renderModalBody = () => `
      <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content rounded-4">
          <div class="modal-header">
            <h5 class="modal-title fw-bold"><i class="bi bi-code-slash me-2 text-primary"></i>Generated Source Code — ${WbCodegen.esc(proj.name)}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="d-flex flex-wrap gap-1 mb-2">
              ${fileKeys.map((k) => `<button type="button" class="btn btn-sm ${k === activeKey ? 'btn-primary' : 'btn-outline-secondary'}" data-wb-cf="${WbCodegen.esc(k)}">${WbCodegen.esc(k)}</button>`).join('')}
            </div>
            <pre class="p-3 rounded bg-dark text-light font-monospace small mb-0" style="max-height:55vh;overflow:auto;"><code>${WbCodegen.esc(files[activeKey] || '')}</code></pre>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-secondary" id="wbCopyCodeBtn"><i class="bi bi-clipboard me-1"></i>Copy</button>
            <button type="button" class="btn btn-outline-primary" id="wbDlSingleFileBtn"><i class="bi bi-download me-1"></i>Download ${WbCodegen.esc(activeKey)}</button>
            <button type="button" class="btn btn-success" id="wbCodeOpenIdeBtn"><i class="bi bi-terminal me-1"></i>Open All in Code Editor</button>
          </div>
        </div>
      </div>
    `;
    modal.innerHTML = renderModalBody();
    document.body.appendChild(modal);
    const bsModal = window.bootstrap.Modal.getOrCreateInstance(modal);
    bsModal.show();

    const bindModalEvents = () => {
      modal.querySelectorAll('[data-wb-cf]').forEach((b) => b.addEventListener('click', () => {
        activeKey = b.getAttribute('data-wb-cf');
        modal.innerHTML = renderModalBody();
        bindModalEvents();
      }));
      modal.querySelector('#wbCopyCodeBtn')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(files[activeKey] || '');
        Utils.showToast(`Copied ${activeKey}`, 'success');
      });
      modal.querySelector('#wbDlSingleFileBtn')?.addEventListener('click', () => {
        Utils.downloadFile(activeKey.split('/').pop(), files[activeKey] || '', 'text/plain;charset=utf-8');
      });
      modal.querySelector('#wbCodeOpenIdeBtn')?.addEventListener('click', async () => {
        bsModal.hide();
        await window.SPT.OfficeCodeStudio?.openWebsiteInCodeIDE?.(files, proj.name);
      });
    };
    bindModalEvents();
  }

  function openLivePreviewModal(proj, pageId) {
    document.getElementById('wbPreviewModal')?.remove();
    const { html } = WbCodegen.exportStandaloneHtml(proj, pageId);
    const modal = document.createElement('div');
    modal.className = 'modal fade';
    modal.id = 'wbPreviewModal';
    modal.tabIndex = -1;
    modal.innerHTML = `
      <div class="modal-dialog modal-fullscreen">
        <div class="modal-content">
          <div class="modal-header py-2">
            <h6 class="modal-title fw-bold">Live Website Preview — ${WbCodegen.esc(proj.name)}</h6>
            <div class="btn-group btn-group-sm ms-3">
              <button type="button" class="btn btn-primary" data-wb-pv="100%">Desktop</button>
              <button type="button" class="btn btn-outline-secondary" data-wb-pv="768px">Tablet</button>
              <button type="button" class="btn btn-outline-secondary" data-wb-pv="375px">Mobile</button>
            </div>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body bg-secondary-subtle d-flex justify-content-center p-2">
            <iframe id="wbPvIframe" sandbox="allow-scripts allow-forms allow-popups" style="width:100%;height:100%;border:0;background:#fff;border-radius:8px;transition:width .2s;"></iframe>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const iframe = modal.querySelector('#wbPvIframe');
    iframe.srcdoc = html;
    modal.querySelectorAll('[data-wb-pv]').forEach((b) => b.addEventListener('click', () => {
      modal.querySelectorAll('[data-wb-pv]').forEach((x) => x.className = 'btn btn-outline-secondary');
      b.className = 'btn btn-primary';
      iframe.style.width = b.getAttribute('data-wb-pv');
    }));
    window.bootstrap.Modal.getOrCreateInstance(modal).show();
  }

  async function handleExportZip(proj) {
    const warnings = WbCodegen.validateProjectForExport(proj);
    if (warnings.length) Utils.showToast(warnings[0], 'warning');
    try {
      const { blob, filename, fileCount } = await WbCodegen.exportProjectZip(proj);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      proj.status = 'exported';
      await saveProjectNow(proj);
      Utils.showToast(`Exported ${filename} (${fileCount} files)`, 'success');
    } catch (err) {
      Utils.showToast(`ZIP export failed: ${err.message}`, 'error');
    }
  }

  function handleExportStandalone(proj, pageId) {
    const { html, filename } = WbCodegen.exportStandaloneHtml(proj, pageId);
    Utils.downloadFile(filename, html, 'text/html;charset=utf-8');
    Utils.showToast(`Downloaded ${filename}`, 'success');
  }

  return {
    init,
    reload,
    renderView,
    openCreateWizardModal,
    getProjects: () => projectsCache
  };
})();
