/**
 * V-SmartApp by VinnerTECH - Offline Converter Studio
 * PDF Suite, Image Studio, Document/Data/Developer Converters, ZIP Manager, Units, GST & Number-to-Words.
 */
window.SPT = window.SPT || {};

window.SPT.ConverterStudio = (() => {
  'use strict';

  const { DB, Utils, StudioCore } = window.SPT;

  const CATEGORIES = [
    { id: 'all', name: 'All Tools', icon: 'bi-grid-fill' },
    { id: 'pdf', name: 'PDF Tools', icon: 'bi-file-earmark-pdf-fill' },
    { id: 'image', name: 'Image Tools', icon: 'bi-image-fill' },
    { id: 'doc', name: 'Documents', icon: 'bi-file-earmark-word-fill' },
    { id: 'data', name: 'Spreadsheet & Data', icon: 'bi-table' },
    { id: 'dev', name: 'Developer', icon: 'bi-code-slash' },
    { id: 'zip', name: 'ZIP & Archive', icon: 'bi-file-earmark-zip-fill' },
    { id: 'unit', name: 'Units', icon: 'bi-rulers' },
    { id: 'gst', name: 'GST & Words', icon: 'bi-currency-rupee' }
  ];

  const TOOLS = [
    { id: 'img2pdf', cat: 'pdf', name: 'Images to PDF', desc: 'Combine JPG/PNG/WEBP into A4/Letter PDF with reorder & fit', icon: 'bi-images', color: 'danger' },
    { id: 'pdf2img', cat: 'pdf', name: 'PDF to Images', desc: 'Render PDF pages to PNG/JPG & download individual or ZIP', icon: 'bi-file-earmark-image', color: 'danger' },
    { id: 'pdfmerge', cat: 'pdf', name: 'Merge PDF', desc: 'Combine multiple PDFs in custom order', icon: 'bi-files', color: 'danger' },
    { id: 'pdfsplit', cat: 'pdf', name: 'Split & Extract PDF', desc: 'Extract page ranges or split pages into ZIP', icon: 'bi-scissors', color: 'danger' },
    { id: 'pdfrotate', cat: 'pdf', name: 'Rotate PDF', desc: 'Rotate all or selected pages 90°, 180°, 270°', icon: 'bi-arrow-clockwise', color: 'danger' },
    { id: 'pdfinfo', cat: 'pdf', name: 'PDF Text & Metadata', desc: 'Extract readable text, page count & metadata', icon: 'bi-file-text', color: 'danger' },
    { id: 'pdf2word', cat: 'pdf', name: 'PDF to Word (.docx)', desc: 'Convert PDF pages & text into an editable Word (.docx) file', icon: 'bi-file-earmark-word-fill', color: 'primary' },

    { id: 'imgfmt', cat: 'image', name: 'Image Format Converter', desc: 'Batch convert JPG, PNG, WEBP via Canvas', icon: 'bi-arrow-left-right', color: 'primary' },
    { id: 'imgbgrem', cat: 'image', name: 'Image Background Remover', desc: 'Remove photo/logo backgrounds offline with smart flood-fill & color picker', icon: 'bi-magic', color: 'primary' },
    { id: 'imgcomp', cat: 'image', name: 'Smart Image Compressor', desc: 'Compress images with quality presets & before/after size', icon: 'bi-arrows-collapse', color: 'primary' },
    { id: 'imgresize', cat: 'image', name: 'Image Resizer & Rotate', desc: 'Resize (px/%), rotate, flip & batch export ZIP', icon: 'bi-aspect-ratio', color: 'primary' },
    { id: 'imgsvg', cat: 'image', name: 'SVG / Base64 Studio', desc: 'SVG to PNG, Image ↔ Base64 Data URL', icon: 'bi-filetype-svg', color: 'primary' },

    { id: 'docconv', cat: 'doc', name: 'DOCX / HTML / MD / TXT', desc: 'Convert DOCX↔HTML, MD↔HTML, HTML/TXT→DOCX or PDF', icon: 'bi-file-earmark-richtext', color: 'info' },

    { id: 'dataconv', cat: 'data', name: 'XLSX / CSV / JSON', desc: 'Convert spreadsheets & data with delimiter & sheet picker', icon: 'bi-file-earmark-spreadsheet', color: 'success' },

    { id: 'devconv', cat: 'dev', name: 'JSON & Text Dev Tools', desc: 'JSON format/minify, Markdown↔HTML, Base64 text', icon: 'bi-braces', color: 'secondary' },

    { id: 'zipmgr', cat: 'zip', name: 'ZIP Archive Manager', desc: 'Create ZIP from multiple files or inspect & extract ZIP', icon: 'bi-file-earmark-zip', color: 'warning' },

    { id: 'unitconv', cat: 'unit', name: 'Unit & Land Converter', desc: 'Length, Weight, Area (Bigha/Guntha), Temp, Storage', icon: 'bi-rulers', color: 'primary' },

    { id: 'gstconv', cat: 'gst', name: 'GST & Percentage Pro', desc: 'Inclusive/Exclusive GST, CGST/SGST/IGST, Discount & Margin', icon: 'bi-percent', color: 'success' },
    { id: 'numwords', cat: 'gst', name: 'Number to Words', desc: 'Indian (Lakh/Crore) & International currency converter', icon: 'bi-translate', color: 'success' }
  ];

  let activeCat = 'all';
  let searchQuery = '';
  let activeToolId = null;
  let favorites = [];
  let recentTools = [];

  // Tool temporary states (kept clean & memory-safe)
  let img2PdfItems = []; // { id, name, dataUrl, type }
  let mergePdfFiles = []; // { id, name, size, bytes }
  let zipCreateFiles = []; // File[]
  let extractedZipEntries = []; // { name, size, entry }

  async function init() {
    await reload();
  }

  async function reload() {
    const [favRec, recRec] = await Promise.all([
      DB.get(DB.STORES.CONVERTER_PREFS, 'favorites'),
      DB.get(DB.STORES.CONVERTER_PREFS, 'recent')
    ]);
    favorites = Array.isArray(favRec?.value) ? favRec.value : [];
    recentTools = Array.isArray(recRec?.value) ? recRec.value : [];
  }

  async function toggleFavorite(toolId) {
    const idx = favorites.indexOf(toolId);
    if (idx >= 0) favorites.splice(idx, 1);
    else favorites.unshift(toolId);
    await DB.put(DB.STORES.CONVERTER_PREFS, { key: 'favorites', value: favorites });
    renderView();
  }

  async function openTool(toolId) {
    activeToolId = toolId;
    recentTools = [toolId, ...recentTools.filter((id) => id !== toolId)].slice(0, 6);
    await DB.put(DB.STORES.CONVERTER_PREFS, { key: 'recent', value: recentTools });
    renderView();
  }

  function readFileAsArrayBuffer(file) {
    return file.arrayBuffer();
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Failed to read file'));
      r.readAsDataURL(file);
    });
  }

  function loadImageFromUrl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Invalid or corrupted image'));
      img.src = src;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  }

  function renderView() {
    const container = document.getElementById('view-converter-studio');
    if (!container) return;

    if (activeToolId) {
      const tool = TOOLS.find((t) => t.id === activeToolId);
      if (tool) {
        renderToolWorkspace(container, tool);
        return;
      }
      activeToolId = null;
    }

    const q = searchQuery.toLowerCase().trim();
    const list = TOOLS.filter((t) => {
      if (activeCat !== 'all' && t.cat !== activeCat) return false;
      if (q && !`${t.name} ${t.desc} ${t.cat}`.toLowerCase().includes(q)) return false;
      return true;
    });

    container.innerHTML = `
      <div class="spt-card p-3 p-md-4 mb-3 spt-studio-hero">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div>
            <h5 class="fw-bold mb-0"><i class="bi bi-stars me-2"></i>Converter Studio</h5>
            <small class="opacity-75">100% Local Browser Processing • PDF, Image, Office, Data, ZIP, Units &amp; GST</small>
          </div>
          <span class="badge bg-light text-dark fw-semibold">${TOOLS.length} Offline Tools</span>
        </div>
        <div class="input-group input-group-sm mt-2">
          <span class="input-group-text bg-white border-0"><i class="bi bi-search text-primary"></i></span>
          <input type="search" class="form-control border-0" id="csSearchInp" placeholder="Search converters (PDF, Image, DOCX, XLSX, ZIP, GST...)" value="${Utils.escapeHtml(searchQuery)}">
        </div>
      </div>

      ${recentTools.length && !q && activeCat === 'all' ? `
        <div class="mb-3">
          <div class="small fw-bold text-muted text-uppercase mb-2">Recently Used</div>
          <div class="d-flex flex-nowrap overflow-auto gap-2 pb-1">
            ${recentTools.map((rid) => {
              const t = TOOLS.find((x) => x.id === rid);
              if (!t) return '';
              return `<button type="button" class="btn btn-sm btn-outline-primary rounded-pill flex-shrink-0" data-csopen="${t.id}"><i class="bi ${t.icon} me-1"></i>${Utils.escapeHtml(t.name)}</button>`;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <div class="d-flex flex-nowrap overflow-auto gap-1 pb-2 mb-2" style="scrollbar-width:thin;">
        ${CATEGORIES.map((c) => `
          <button type="button" class="btn btn-sm flex-shrink-0 rounded-pill px-3 ${activeCat === c.id ? 'btn-primary' : 'btn-outline-secondary'}" data-cscat="${c.id}">
            <i class="bi ${c.icon} me-1"></i>${Utils.escapeHtml(c.name)}
          </button>
        `).join('')}
      </div>

      <div id="csGridHost" class="row g-2 g-md-3">
        ${renderToolCardsHtml(list)}
      </div>
    `;

    bindHubEvents(container);
  }

  function renderToolCardsHtml(list) {
    if (!list.length) {
      return '<div class="col-12"><div class="spt-empty-state"><i class="bi bi-search"></i><h6>No matching converters</h6></div></div>';
    }
    return list.map((t) => {
      const isFav = favorites.includes(t.id);
      return `
        <div class="col-12 col-sm-6 col-lg-4">
          <div class="spt-card spt-card-hover p-3 h-100 d-flex flex-column justify-content-between" data-csopen="${t.id}" role="button" tabindex="0">
            <div class="d-flex align-items-start justify-content-between gap-2 mb-2">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <span class="spt-stat-icon bg-${t.color}-subtle text-${t.color} flex-shrink-0"><i class="bi ${t.icon}"></i></span>
                <div class="fw-bold text-truncate">${Utils.escapeHtml(t.name)}</div>
              </div>
              <button type="button" class="btn btn-sm p-0 border-0 bg-transparent ${isFav ? 'text-warning' : 'text-muted'}" data-csfav="${t.id}" title="Favorite">
                <i class="bi bi-star${isFav ? '-fill' : ''}"></i>
              </button>
            </div>
            <div class="small text-muted">${Utils.escapeHtml(t.desc)}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  function bindHubEvents(container) {
    container.querySelectorAll('[data-cscat]').forEach((b) => {
      b.addEventListener('click', () => { activeCat = b.getAttribute('data-cscat'); renderView(); });
    });
    const searchInp = container.querySelector('#csSearchInp');
    if (searchInp) {
      searchInp.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        const q = searchQuery.toLowerCase().trim();
        const filtered = TOOLS.filter((t) => (activeCat === 'all' || t.cat === activeCat) && (!q || `${t.name} ${t.desc} ${t.cat}`.toLowerCase().includes(q)));
        const host = container.querySelector('#csGridHost');
        if (host) {
          host.innerHTML = renderToolCardsHtml(filtered);
          bindCardClicks(host);
        }
      });
    }
    bindCardClicks(container);
  }

  function bindCardClicks(rootEl) {
    rootEl.querySelectorAll('[data-csopen]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-csfav]')) return;
        openTool(el.getAttribute('data-csopen'));
      });
    });
    rootEl.querySelectorAll('[data-csfav]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(b.getAttribute('data-csfav'));
      });
    });
  }

  // ==================== INDIVIDUAL TOOL WORKSPACES ====================
  function renderToolWorkspace(container, tool) {
    const isFav = favorites.includes(tool.id);
    container.innerHTML = `
      <div class="spt-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="d-flex align-items-center gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="csBackBtn"><i class="bi bi-arrow-left me-1"></i>Studio</button>
          <div>
            <h6 class="fw-bold mb-0"><i class="bi ${tool.icon} text-${tool.color} me-1"></i>${Utils.escapeHtml(tool.name)}</h6>
            <small class="text-muted">${Utils.escapeHtml(tool.desc)}</small>
          </div>
        </div>
        <button type="button" class="btn btn-sm ${isFav ? 'btn-warning' : 'btn-outline-secondary'}" id="csToolFavBtn"><i class="bi bi-star${isFav ? '-fill' : ''}"></i></button>
      </div>
      <div id="csToolBody"></div>
    `;

    container.querySelector('#csBackBtn')?.addEventListener('click', () => { activeToolId = null; renderView(); });
    container.querySelector('#csToolFavBtn')?.addEventListener('click', () => toggleFavorite(tool.id));

    const host = container.querySelector('#csToolBody');
    const mountMap = {
      img2pdf: mountImg2Pdf,
      pdf2img: mountPdf2Img,
      pdfmerge: mountPdfMerge,
      pdfsplit: mountPdfSplit,
      pdfrotate: mountPdfRotate,
      pdfinfo: mountPdfInfo,
      pdf2word: mountPdf2Word,
      imgfmt: mountImgFmt,
      imgbgrem: mountImgBgRemover,
      imgcomp: mountImgComp,
      imgresize: mountImgResize,
      imgsvg: mountImgSvgBase64,
      docconv: mountDocConv,
      dataconv: mountDataConv,
      devconv: mountDevConv,
      zipmgr: mountZipMgr,
      unitconv: mountUnitConv,
      gstconv: mountGstConv,
      numwords: mountNumWords
    };
    if (mountMap[tool.id]) mountMap[tool.id](host);
  }

  // ---------- 1. IMAGES TO PDF ----------
  function mountImg2Pdf(host) {
    const render = () => {
      host.innerHTML = `
        <div class="spt-card p-3 mb-3">
          <div class="row g-2 align-items-end mb-3">
            <div class="col-12 col-md-4">
              <label class="form-label small fw-semibold mb-1">Upload Images (JPG/PNG/WEBP)</label>
              <input type="file" class="form-control form-control-sm" id="i2pFiles" accept="image/*" multiple>
            </div>
            <div class="col-4 col-md-2">
              <label class="form-label small fw-semibold mb-1">Page Size</label>
              <select class="form-select form-select-sm" id="i2pSize"><option value="a4">A4</option><option value="letter">Letter</option><option value="a5">A5</option></select>
            </div>
            <div class="col-4 col-md-2">
              <label class="form-label small fw-semibold mb-1">Orientation</label>
              <select class="form-select form-select-sm" id="i2pOrient"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select>
            </div>
            <div class="col-4 col-md-2">
              <label class="form-label small fw-semibold mb-1">Margin (pt)</label>
              <input type="number" min="0" max="72" value="24" class="form-control form-control-sm" id="i2pMargin">
            </div>
            <div class="col-12 col-md-2">
              <button type="button" class="btn btn-danger btn-sm w-100 fw-semibold" id="i2pBuildBtn" ${img2PdfItems.length ? '' : 'disabled'}>Create PDF</button>
            </div>
          </div>
          <div class="row g-2" id="i2pThumbs">
            ${img2PdfItems.map((it, idx) => `
              <div class="col-6 col-sm-4 col-md-3">
                <div class="spt-card p-2 text-center">
                  <img src="${it.dataUrl}" alt="${Utils.escapeHtml(it.name)}" class="img-fluid rounded mb-1" style="max-height:110px;object-fit:contain;">
                  <div class="small text-truncate mb-1">${Utils.escapeHtml(it.name)}</div>
                  <div class="btn-group btn-group-sm">
                    <button type="button" class="btn btn-outline-secondary" data-i2p-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="btn btn-outline-secondary" data-i2p-dn="${idx}" ${idx === img2PdfItems.length - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" class="btn btn-outline-danger" data-i2p-del="${idx}">×</button>
                  </div>
                </div>
              </div>
            `).join('') || '<div class="col-12 text-center small text-muted py-4">Upload one or more images to build a PDF.</div>'}
          </div>
        </div>
      `;
      host.querySelector('#i2pFiles')?.addEventListener('change', async (e) => {
        for (const f of e.target.files || []) {
          const dataUrl = await readFileAsDataUrl(f);
          img2PdfItems.push({ id: Utils.generateId('img'), name: f.name, dataUrl, type: f.type });
        }
        render();
      });
      host.querySelectorAll('[data-i2p-up]').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.getAttribute('data-i2p-up'));
        [img2PdfItems[i - 1], img2PdfItems[i]] = [img2PdfItems[i], img2PdfItems[i - 1]];
        render();
      }));
      host.querySelectorAll('[data-i2p-dn]').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.getAttribute('data-i2p-dn'));
        [img2PdfItems[i + 1], img2PdfItems[i]] = [img2PdfItems[i], img2PdfItems[i + 1]];
        render();
      }));
      host.querySelectorAll('[data-i2p-del]').forEach((b) => b.addEventListener('click', () => {
        img2PdfItems.splice(Number(b.getAttribute('data-i2p-del')), 1);
        render();
      }));
      host.querySelector('#i2pBuildBtn')?.addEventListener('click', async () => {
        try {
          const PDFLib = await StudioCore.loadPdfLib();
          const pdfDoc = await PDFLib.PDFDocument.create();
          const sizes = { a4: [595.28, 841.89], letter: [612, 792], a5: [419.53, 595.28] };
          const base = sizes[host.querySelector('#i2pSize').value] || sizes.a4;
          const orient = host.querySelector('#i2pOrient').value;
          const pageW = orient === 'landscape' ? base[1] : base[0];
          const pageH = orient === 'landscape' ? base[0] : base[1];
          const margin = Math.max(0, Number(host.querySelector('#i2pMargin').value) || 24);

          for (const it of img2PdfItems) {
            // Normalize via Canvas to PNG/JPEG so WEBP/other browser formats embed cleanly in pdf-lib
            const imgEl = await loadImageFromUrl(it.dataUrl);
            const c = document.createElement('canvas');
            c.width = imgEl.naturalWidth;
            c.height = imgEl.naturalHeight;
            c.getContext('2d').drawImage(imgEl, 0, 0);
            const pngBlob = await canvasToBlob(c, 'image/png', 1);
            const pngBytes = await pngBlob.arrayBuffer();
            const embedded = await pdfDoc.embedPng(pngBytes);
            const page = pdfDoc.addPage([pageW, pageH]);
            const maxW = Math.max(20, pageW - margin * 2);
            const maxH = Math.max(20, pageH - margin * 2);
            const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
            const w = embedded.width * scale;
            const h = embedded.height * scale;
            page.drawImage(embedded, { x: (pageW - w) / 2, y: (pageH - h) / 2, width: w, height: h });
          }
          const pdfBytes = await pdfDoc.save();
          Utils.downloadFile('images-to-pdf.pdf', new Blob([pdfBytes], { type: 'application/pdf' }), 'application/pdf');
          Utils.showToast('PDF created & downloaded!', 'success');
        } catch (err) {
          Utils.showToast(err.message, 'danger');
        }
      });
    };
    render();
  }

  // ---------- 2. PDF TO IMAGES ----------
  function mountPdf2Img(host) {
    host.innerHTML = `
      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-12 col-md-5"><label class="form-label small fw-semibold mb-1">Select PDF File</label><input type="file" class="form-control form-control-sm" id="p2iFile" accept=".pdf,application/pdf"></div>
          <div class="col-4 col-md-2"><label class="form-label small fw-semibold mb-1">Format</label><select class="form-select form-select-sm" id="p2iFmt"><option value="image/png">PNG</option><option value="image/jpeg">JPG</option></select></div>
          <div class="col-4 col-md-2"><label class="form-label small fw-semibold mb-1">Scale</label><select class="form-select form-select-sm" id="p2iScale"><option value="1.5">1.5x</option><option value="2" selected>2x HD</option><option value="3">3x Print</option></select></div>
          <div class="col-4 col-md-3"><button type="button" class="btn btn-primary btn-sm w-100 d-none" id="p2iZipBtn"><i class="bi bi-file-earmark-zip me-1"></i>Download All ZIP</button></div>
        </div>
        <div id="p2iStatus" class="small text-muted mb-2"></div>
        <div id="p2iGrid" class="row g-2"></div>
      </div>
    `;
    let renderedPages = [];
    host.querySelector('#p2iFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const status = host.querySelector('#p2iStatus');
      const grid = host.querySelector('#p2iGrid');
      const zipBtn = host.querySelector('#p2iZipBtn');
      status.textContent = `Loading ${f.name} (${Utils.formatBytes(f.size)})...`;
      grid.innerHTML = '';
      renderedPages = [];
      try {
        const pdfjsLib = await StudioCore.loadPdfJs();
        const pdf = await pdfjsLib.getDocument({ data: await readFileAsArrayBuffer(f) }).promise;
        const mime = host.querySelector('#p2iFmt').value;
        const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
        const scale = Number(host.querySelector('#p2iScale').value) || 2;
        status.textContent = `Rendering ${pdf.numPages} page(s)...`;
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const vp = page.getViewport({ scale });
          const c = document.createElement('canvas');
          c.width = vp.width;
          c.height = vp.height;
          await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          const blob = await canvasToBlob(c, mime, 0.92);
          const url = URL.createObjectURL(blob);
          renderedPages.push({ page: p, ext, blob, url });
          const col = document.createElement('div');
          col.className = 'col-6 col-md-4';
          col.innerHTML = `<div class="spt-card p-2 text-center"><img src="${url}" class="img-fluid rounded mb-1" style="max-height:180px;"><div class="small mb-1">Page ${p}</div><button type="button" class="btn btn-sm btn-outline-primary w-100">Download .${ext}</button></div>`;
          col.querySelector('button').addEventListener('click', () => Utils.downloadFile(`page-${p}.${ext}`, blob, mime));
          grid.appendChild(col);
        }
        status.textContent = `Rendered ${pdf.numPages} page(s).`;
        zipBtn.classList.remove('d-none');
      } catch (err) {
        status.textContent = `Error: ${err.message}`;
      }
    });
    host.querySelector('#p2iZipBtn')?.addEventListener('click', async () => {
      if (!renderedPages.length) return;
      const JSZip = await StudioCore.loadJSZip();
      const zip = new JSZip();
      for (const p of renderedPages) zip.file(`page-${p.page}.${p.ext}`, p.blob);
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      Utils.downloadFile('pdf-pages-images.zip', zipBlob, 'application/zip');
    });
  }

  // ---------- 3. MERGE PDF ----------
  function mountPdfMerge(host) {
    const render = () => {
      host.innerHTML = `
        <div class="spt-card p-3">
          <div class="d-flex flex-wrap gap-2 mb-3">
            <input type="file" class="form-control form-control-sm" style="max-width:340px;" id="pmFiles" accept=".pdf,application/pdf" multiple>
            <button type="button" class="btn btn-danger btn-sm fw-semibold" id="pmMergeBtn" ${mergePdfFiles.length >= 2 ? '' : 'disabled'}>Merge ${mergePdfFiles.length} PDF(s)</button>
          </div>
          ${mergePdfFiles.map((f, i) => `
            <div class="d-flex align-items-center justify-content-between p-2 border-bottom small">
              <span><strong>${i + 1}.</strong> ${Utils.escapeHtml(f.name)} (${Utils.formatBytes(f.size)})</span>
              <div class="btn-group btn-group-sm">
                <button type="button" class="btn btn-outline-secondary" data-pm-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-outline-secondary" data-pm-dn="${i}" ${i === mergePdfFiles.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="btn btn-outline-danger" data-pm-del="${i}">×</button>
              </div>
            </div>
          `).join('') || '<div class="small text-muted py-3 text-center">Upload 2 or more PDF files to merge them.</div>'}
        </div>
      `;
      host.querySelector('#pmFiles')?.addEventListener('change', async (e) => {
        for (const f of e.target.files || []) {
          mergePdfFiles.push({ id: Utils.generateId('pdf'), name: f.name, size: f.size, bytes: await readFileAsArrayBuffer(f) });
        }
        render();
      });
      host.querySelectorAll('[data-pm-up]').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.getAttribute('data-pm-up'));
        [mergePdfFiles[i - 1], mergePdfFiles[i]] = [mergePdfFiles[i], mergePdfFiles[i - 1]];
        render();
      }));
      host.querySelectorAll('[data-pm-dn]').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.getAttribute('data-pm-dn'));
        [mergePdfFiles[i + 1], mergePdfFiles[i]] = [mergePdfFiles[i], mergePdfFiles[i + 1]];
        render();
      }));
      host.querySelectorAll('[data-pm-del]').forEach((b) => b.addEventListener('click', () => {
        mergePdfFiles.splice(Number(b.getAttribute('data-pm-del')), 1);
        render();
      }));
      host.querySelector('#pmMergeBtn')?.addEventListener('click', async () => {
        try {
          const PDFLib = await StudioCore.loadPdfLib();
          const merged = await PDFLib.PDFDocument.create();
          for (const item of mergePdfFiles) {
            const doc = await PDFLib.PDFDocument.load(item.bytes);
            const copied = await merged.copyPages(doc, doc.getPageIndices());
            copied.forEach((p) => merged.addPage(p));
          }
          const out = await merged.save();
          Utils.downloadFile('merged.pdf', new Blob([out], { type: 'application/pdf' }), 'application/pdf');
          Utils.showToast('Merged PDF downloaded!', 'success');
        } catch (err) { Utils.showToast(err.message, 'danger'); }
      });
    };
    render();
  }

  // ---------- 4. SPLIT & EXTRACT PDF ----------
  function mountPdfSplit(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-12 col-md-5"><label class="form-label small fw-semibold mb-1">Select PDF</label><input type="file" class="form-control form-control-sm" id="psFile" accept=".pdf,application/pdf"></div>
          <div class="col-12 col-md-4"><label class="form-label small fw-semibold mb-1">Page Range (e.g. 1-3, 5)</label><input type="text" class="form-control form-control-sm" id="psRange" placeholder="Leave blank to split every page"></div>
          <div class="col-12 col-md-3"><button type="button" class="btn btn-danger btn-sm w-100 fw-semibold" id="psRunBtn">Split / Extract</button></div>
        </div>
        <div id="psStatus" class="small text-muted"></div>
      </div>
    `;
    host.querySelector('#psRunBtn')?.addEventListener('click', async () => {
      const f = host.querySelector('#psFile').files?.[0];
      if (!f) return Utils.showToast('Select a PDF file first', 'warning');
      const status = host.querySelector('#psStatus');
      try {
        const PDFLib = await StudioCore.loadPdfLib();
        const src = await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(f));
        const total = src.getPageCount();
        const rangeStr = host.querySelector('#psRange').value.trim();

        if (rangeStr) {
          const indices = [];
          for (const part of rangeStr.split(',')) {
            const m = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
            if (m) {
              for (let i = Math.max(1, Number(m[1])); i <= Math.min(total, Number(m[2])); i++) indices.push(i - 1);
            } else if (/^\d+$/.test(part.trim())) {
              const idx = Number(part.trim()) - 1;
              if (idx >= 0 && idx < total) indices.push(idx);
            }
          }
          if (!indices.length) return Utils.showToast('No valid pages in range (1–' + total + ')', 'warning');
          const outDoc = await PDFLib.PDFDocument.create();
          const copied = await outDoc.copyPages(src, indices);
          copied.forEach((p) => outDoc.addPage(p));
          Utils.downloadFile('extracted-pages.pdf', new Blob([await outDoc.save()], { type: 'application/pdf' }), 'application/pdf');
          status.textContent = `Extracted ${indices.length} page(s) from ${total}-page PDF.`;
        } else {
          const JSZip = await StudioCore.loadJSZip();
          const zip = new JSZip();
          for (let i = 0; i < total; i++) {
            const single = await PDFLib.PDFDocument.create();
            const [pg] = await single.copyPages(src, [i]);
            single.addPage(pg);
            zip.file(`page-${i + 1}.pdf`, await single.save());
          }
          Utils.downloadFile('split-pages.zip', await zip.generateAsync({ type: 'blob' }), 'application/zip');
          status.textContent = `Split all ${total} pages into split-pages.zip.`;
        }
      } catch (err) { Utils.showToast(err.message, 'danger'); }
    });
  }

  // ---------- 5. ROTATE PDF ----------
  function mountPdfRotate(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-5"><label class="form-label small fw-semibold mb-1">Select PDF</label><input type="file" class="form-control form-control-sm" id="prFile" accept=".pdf,application/pdf"></div>
          <div class="col-6 col-md-3"><label class="form-label small fw-semibold mb-1">Rotation Angle</label><select class="form-select form-select-sm" id="prAngle"><option value="90">90° Clockwise</option><option value="180">180°</option><option value="270">270° (90° CCW)</option></select></div>
          <div class="col-6 col-md-4"><button type="button" class="btn btn-danger btn-sm w-100 fw-semibold" id="prRunBtn">Rotate &amp; Download</button></div>
        </div>
      </div>
    `;
    host.querySelector('#prRunBtn')?.addEventListener('click', async () => {
      const f = host.querySelector('#prFile').files?.[0];
      if (!f) return Utils.showToast('Select a PDF file first', 'warning');
      try {
        const PDFLib = await StudioCore.loadPdfLib();
        const doc = await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(f));
        const angle = Number(host.querySelector('#prAngle').value) || 90;
        doc.getPages().forEach((pg) => pg.setRotation(PDFLib.degrees((pg.getRotation().angle + angle) % 360)));
        Utils.downloadFile(`rotated-${f.name}`, new Blob([await doc.save()], { type: 'application/pdf' }), 'application/pdf');
        Utils.showToast('Rotated PDF downloaded!', 'success');
      } catch (err) { Utils.showToast(err.message, 'danger'); }
    });
  }

  // ---------- 6. PDF TO WORD / EXCEL / TEXT & METADATA ----------
  function mountPdfInfo(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <input type="file" class="form-control form-control-sm mb-3" id="piFile" accept=".pdf,application/pdf">
        <div id="piMeta" class="small text-muted mb-2"></div>
        <textarea class="form-control form-control-sm" id="piText" rows="10" placeholder="Extracted selectable PDF text will appear here (scanned image PDFs require OCR)..."></textarea>
        <div class="d-flex flex-wrap gap-2 mt-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="piCopyBtn">Copy Text</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="piDlTxtBtn">Download .TXT</button>
          <button type="button" class="btn btn-sm btn-primary" id="piToDocxBtn">Convert to Word (.DOCX)</button>
          <button type="button" class="btn btn-sm btn-success" id="piToXlsxBtn">Convert to Excel (.XLSX)</button>
        </div>
        <div class="small text-muted mt-2">Note: PDF-to-Word &amp; PDF-to-Excel extract selectable text per page; scanned image PDFs require OCR.</div>
      </div>
    `;
    let pageTexts = [];
    host.querySelector('#piFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const meta = host.querySelector('#piMeta');
      const txtEl = host.querySelector('#piText');
      pageTexts = [];
      try {
        const pdfjsLib = await StudioCore.loadPdfJs();
        const pdf = await pdfjsLib.getDocument({ data: await readFileAsArrayBuffer(f) }).promise;
        const info = await pdf.getMetadata().catch(() => ({}));
        meta.innerHTML = `<strong>Pages:</strong> ${pdf.numPages} • <strong>Size:</strong> ${Utils.formatBytes(f.size)} • <strong>Title:</strong> ${Utils.escapeHtml(info?.info?.Title || '—')}`;
        let full = '';
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          const pt = content.items.map((i) => i.str).join(' ');
          pageTexts.push({ page: p, text: pt });
          full += `--- Page ${p} ---\n${pt}\n\n`;
        }
        txtEl.value = full.trim() || '(No selectable text found — this may be a scanned/image PDF.)';
      } catch (err) { Utils.showToast(err.message, 'danger'); }
    });
    host.querySelector('#piCopyBtn')?.addEventListener('click', () => Utils.copyToClipboard(host.querySelector('#piText').value, 'Text copied'));
    host.querySelector('#piDlTxtBtn')?.addEventListener('click', () => Utils.downloadFile('pdf-extracted.txt', host.querySelector('#piText').value, 'text/plain;charset=utf-8'));
    host.querySelector('#piToDocxBtn')?.addEventListener('click', async () => {
      const txt = host.querySelector('#piText').value.trim();
      if (!txt) return Utils.showToast('Extract PDF text first', 'warning');
      const html = (pageTexts.length ? pageTexts.map((p) => `<h3>Page ${p.page}</h3><p>${Utils.escapeHtml(p.text)}</p>`).join('') : `<p>${Utils.escapeHtml(txt)}</p>`);
      Utils.downloadFile('pdf-to-word.docx', await StudioCore.buildDocxBlobFromHtml(html));
    });
    host.querySelector('#piToXlsxBtn')?.addEventListener('click', async () => {
      const txt = host.querySelector('#piText').value.trim();
      if (!txt) return Utils.showToast('Extract PDF text first', 'warning');
      const XLSX = await StudioCore.loadXLSX();
      const wb = XLSX.utils.book_new();
      const rows = [['Page', 'Extracted Text'], ...(pageTexts.length ? pageTexts.map((p) => [p.page, p.text]) : [[1, txt]])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'PDF_Data');
      XLSX.writeFile(wb, 'pdf-to-excel.xlsx');
    });
  }

  // ---------- 7. IMAGE FORMAT CONVERTER ----------
  function mountImgFmt(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-12 col-md-5"><label class="form-label small fw-semibold mb-1">Upload Images</label><input type="file" class="form-control form-control-sm" id="ifFiles" accept="image/*" multiple></div>
          <div class="col-6 col-md-3"><label class="form-label small fw-semibold mb-1">Output Format</label><select class="form-select form-select-sm" id="ifTarget"><option value="image/png">PNG</option><option value="image/jpeg">JPG / JPEG</option><option value="image/webp">WEBP</option></select></div>
          <div class="col-6 col-md-4"><button type="button" class="btn btn-primary btn-sm w-100 fw-semibold" id="ifRunBtn">Convert &amp; Download</button></div>
        </div>
        <div id="ifOut" class="small text-muted"></div>
      </div>
    `;
    host.querySelector('#ifRunBtn')?.addEventListener('click', async () => {
      const files = Array.from(host.querySelector('#ifFiles').files || []);
      if (!files.length) return Utils.showToast('Upload at least one image', 'warning');
      const mime = host.querySelector('#ifTarget').value;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      const JSZip = files.length > 1 ? await StudioCore.loadJSZip() : null;
      const zip = JSZip ? new JSZip() : null;
      for (const f of files) {
        const img = await loadImageFromUrl(await readFileAsDataUrl(f));
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0);
        const blob = await canvasToBlob(c, mime, 0.92);
        const outName = `${f.name.replace(/\.[^.]+$/, '')}.${ext}`;
        if (zip) zip.file(outName, blob);
        else Utils.downloadFile(outName, blob, mime);
      }
      if (zip) Utils.downloadFile(`converted-${ext}.zip`, await zip.generateAsync({ type: 'blob' }), 'application/zip');
      host.querySelector('#ifOut').textContent = `Converted ${files.length} image(s) to ${ext.toUpperCase()}.`;
    });
  }

  // ---------- 8. SMART IMAGE COMPRESSOR ----------
  function mountImgComp(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-12 col-md-4"><label class="form-label small fw-semibold mb-1">Upload Image</label><input type="file" class="form-control form-control-sm" id="icFile" accept="image/*"></div>
          <div class="col-6 col-md-3"><label class="form-label small fw-semibold mb-1">Preset / Quality (<span id="icQVal">75</span>%)</label><input type="range" class="form-range" min="10" max="95" value="75" id="icQuality"></div>
          <div class="col-6 col-md-2"><label class="form-label small fw-semibold mb-1">Format</label><select class="form-select form-select-sm" id="icFmt"><option value="image/jpeg">JPG</option><option value="image/webp">WEBP</option></select></div>
          <div class="col-12 col-md-3"><button type="button" class="btn btn-primary btn-sm w-100 fw-semibold" id="icDlBtn" disabled>Download Compressed</button></div>
        </div>
        <div id="icStats" class="small text-muted mb-2"></div>
        <div id="icPreview" class="text-center"></div>
      </div>
    `;
    let outBlob = null;
    let outName = 'compressed.jpg';
    const compress = async () => {
      const f = host.querySelector('#icFile').files?.[0];
      if (!f) return;
      const q = Number(host.querySelector('#icQuality').value) / 100;
      host.querySelector('#icQVal').textContent = Math.round(q * 100);
      const mime = host.querySelector('#icFmt').value;
      const ext = mime === 'image/webp' ? 'webp' : 'jpg';
      const img = await loadImageFromUrl(await readFileAsDataUrl(f));
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0);
      outBlob = await canvasToBlob(c, mime, q);
      outName = `${f.name.replace(/\.[^.]+$/, '')}-compressed.${ext}`;
      const savedPct = Math.round(((f.size - outBlob.size) / Math.max(1, f.size)) * 100);
      host.querySelector('#icStats').innerHTML = `Original: <strong>${Utils.formatBytes(f.size)}</strong> → Compressed: <strong>${Utils.formatBytes(outBlob.size)}</strong> (${savedPct >= 0 ? `${savedPct}% smaller` : `${Math.abs(savedPct)}% larger`})`;
      const url = URL.createObjectURL(outBlob);
      host.querySelector('#icPreview').innerHTML = `<img src="${url}" class="img-fluid rounded border" style="max-height:240px;">`;
      host.querySelector('#icDlBtn').disabled = false;
    };
    host.querySelector('#icFile')?.addEventListener('change', compress);
    host.querySelector('#icQuality')?.addEventListener('input', compress);
    host.querySelector('#icFmt')?.addEventListener('change', compress);
    host.querySelector('#icDlBtn')?.addEventListener('click', () => outBlob && Utils.downloadFile(outName, outBlob, outBlob.type));
  }

  // ---------- 9. IMAGE RESIZER & ROTATE ----------
  function mountImgResize(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-2">
          <div class="col-12 col-md-4"><label class="form-label small fw-semibold mb-1">Upload Image</label><input type="file" class="form-control form-control-sm" id="irFile" accept="image/*"></div>
          <div class="col-4 col-md-2"><label class="form-label small fw-semibold mb-1">Width (px)</label><input type="number" class="form-control form-control-sm" id="irW"></div>
          <div class="col-4 col-md-2"><label class="form-label small fw-semibold mb-1">Height (px)</label><input type="number" class="form-control form-control-sm" id="irH"></div>
          <div class="col-4 col-md-2"><label class="form-label small fw-semibold mb-1">Rotate</label><select class="form-select form-select-sm" id="irRot"><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></div>
          <div class="col-12 col-md-2"><button type="button" class="btn btn-primary btn-sm w-100 fw-semibold" id="irDlBtn">Resize &amp; Save</button></div>
        </div>
        <label class="form-check form-switch small"><input class="form-check-input" type="checkbox" id="irFlipH"><span class="form-check-label">Flip Horizontal</span></label>
      </div>
    `;
    let origRatio = 1;
    host.querySelector('#irFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const img = await loadImageFromUrl(await readFileAsDataUrl(f));
      origRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
      host.querySelector('#irW').value = img.naturalWidth;
      host.querySelector('#irH').value = img.naturalHeight;
    });
    host.querySelector('#irW')?.addEventListener('input', (e) => {
      const w = Number(e.target.value);
      if (w > 0) host.querySelector('#irH').value = Math.round(w / origRatio);
    });
    host.querySelector('#irDlBtn')?.addEventListener('click', async () => {
      const f = host.querySelector('#irFile').files?.[0];
      if (!f) return Utils.showToast('Upload an image first', 'warning');
      const img = await loadImageFromUrl(await readFileAsDataUrl(f));
      const w = Math.max(1, Number(host.querySelector('#irW').value) || img.naturalWidth);
      const h = Math.max(1, Number(host.querySelector('#irH').value) || img.naturalHeight);
      const rot = Number(host.querySelector('#irRot').value) || 0;
      const flipH = host.querySelector('#irFlipH').checked;
      const c = document.createElement('canvas');
      c.width = (rot === 90 || rot === 270) ? h : w;
      c.height = (rot === 90 || rot === 270) ? w : h;
      const ctx = c.getContext('2d');
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      if (flipH) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      const blob = await canvasToBlob(c, 'image/png', 1);
      Utils.downloadFile(`resized-${f.name.replace(/\.[^.]+$/, '')}.png`, blob, 'image/png');
    });
  }

  // ---------- 10. SVG TO PNG & IMAGE <-> BASE64 ----------
  function mountImgSvgBase64(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-3">
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Image / SVG → Base64 Data URL (or SVG → PNG)</label>
            <input type="file" class="form-control form-control-sm mb-2" id="isbFile" accept="image/*,.svg">
            <button type="button" class="btn btn-sm btn-outline-primary mb-2" id="isbSvgPngBtn">Download SVG as PNG</button>
            <textarea class="form-control form-control-sm" id="isbOut" rows="5" placeholder="Base64 Data URL..."></textarea>
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Base64 Data URL → Image</label>
            <textarea class="form-control form-control-sm mb-2" id="isbIn" rows="4" placeholder="Paste data:image/png;base64,..."></textarea>
            <button type="button" class="btn btn-sm btn-primary mb-2" id="isbRenderBtn">Preview &amp; Download PNG</button>
            <div id="isbPrev" class="text-center"></div>
          </div>
        </div>
      </div>
    `;
    host.querySelector('#isbFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) host.querySelector('#isbOut').value = await readFileAsDataUrl(f);
    });
    host.querySelector('#isbSvgPngBtn')?.addEventListener('click', async () => {
      const f = host.querySelector('#isbFile').files?.[0];
      if (!f) return Utils.showToast('Upload an SVG/Image file first', 'warning');
      const img = await loadImageFromUrl(await readFileAsDataUrl(f));
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 512; c.height = img.naturalHeight || 512;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await canvasToBlob(c, 'image/png', 1);
      Utils.downloadFile(`${f.name.replace(/\.[^.]+$/, '')}.png`, blob, 'image/png');
    });
    host.querySelector('#isbRenderBtn')?.addEventListener('click', async () => {
      const src = host.querySelector('#isbIn').value.trim();
      if (!src.startsWith('data:image/')) return Utils.showToast('Paste a valid data:image/... URL', 'warning');
      const img = await loadImageFromUrl(src);
      host.querySelector('#isbPrev').innerHTML = `<img src="${src}" class="img-fluid rounded border" style="max-height:140px;">`;
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      Utils.downloadFile('decoded-image.png', await canvasToBlob(c, 'image/png', 1), 'image/png');
    });
  }

  // ---------- 11. DOCUMENT CONVERTERS (DOCX / HTML / MD / TXT / PDF) ----------
  function mountDocConv(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-2">
          <div class="col-12 col-md-5"><label class="form-label small fw-semibold mb-1">Import .docx, .html, .md, or .txt</label><input type="file" class="form-control form-control-sm" id="dcFile" accept=".docx,.html,.htm,.md,.txt"></div>
          <div class="col-12 col-md-7 d-flex flex-wrap gap-1">
            <button type="button" class="btn btn-sm btn-primary" id="dcToDocxBtn">Export .DOCX</button>
            <button type="button" class="btn btn-sm btn-danger" id="dcToPdfBtn">Export Multi-Page .PDF</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="dcToHtmlBtn">Export .HTML</button>
            <button type="button" class="btn btn-sm btn-outline-success" id="dcSaveWsBtn"><i class="bi bi-folder-plus me-1"></i>Save to My Files</button>
          </div>
        </div>
        <textarea class="form-control form-control-sm mb-2" id="dcInput" rows="8" placeholder="Paste Markdown, HTML, or Plain Text, or import a .docx file above..."></textarea>
        <div class="small text-muted">Note: DOCX-to-HTML preserves text, headings, lists, and tables; complex Word floating layouts may simplify.</div>
      </div>
    `;
    host.querySelector('#dcFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const ext = f.name.split('.').pop().toLowerCase();
      if (ext === 'docx') {
        const mammoth = await StudioCore.loadMammoth();
        const res = await mammoth.convertToHtml({ arrayBuffer: await readFileAsArrayBuffer(f) });
        host.querySelector('#dcInput').value = res.value;
        Utils.showToast('DOCX extracted to HTML', 'success');
      } else {
        host.querySelector('#dcInput').value = await f.text();
      }
    });
    const getHtmlContent = async () => {
      const raw = host.querySelector('#dcInput').value;
      if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
      const marked = await StudioCore.loadMarked();
      return marked.parse(raw);
    };
    host.querySelector('#dcToDocxBtn')?.addEventListener('click', async () => {
      const blob = await StudioCore.buildDocxBlobFromHtml(await getHtmlContent());
      Utils.downloadFile('converted-document.docx', blob);
    });
    host.querySelector('#dcToHtmlBtn')?.addEventListener('click', async () => {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Document</title></head><body>${await getHtmlContent()}</body></html>`;
      Utils.downloadFile('converted-document.html', html, 'text/html;charset=utf-8');
    });
    host.querySelector('#dcToPdfBtn')?.addEventListener('click', async () => {
      const res = await StudioCore.PdfEngine.exportDocumentPdf({
        html: await getHtmlContent(),
        title: 'Converted Document',
        pageSize: 'a4',
        orientation: 'portrait',
        showPageNumbers: true
      });
      Utils.downloadFile('converted-document.pdf', res.blob, 'application/pdf');
      Utils.showToast(`Exported ${res.pageCount}-page PDF!`, 'success');
    });
    host.querySelector('#dcSaveWsBtn')?.addEventListener('click', async () => {
      const html = await getHtmlContent();
      const rec = {
        id: Utils.generateId('wsf'),
        folderId: 'root',
        name: `Converted-${Date.now().toString().slice(-4)}.docx`,
        type: 'docx',
        content: html,
        size: new Blob([html]).size,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await DB.put(DB.STORES.WORKSPACE_FILES, rec);
      if (window.SPT.OfficeCodeStudio) await window.SPT.OfficeCodeStudio.reload();
      Utils.showToast('Saved to My Files workspace!', 'success');
    });
  }

  // ---------- 12. SPREADSHEET & DATA CONVERTER ----------
  function mountDataConv(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-2">
          <div class="col-12 col-md-5"><label class="form-label small fw-semibold mb-1">Import XLSX, XLS, CSV, JSON, or TXT</label><input type="file" class="form-control form-control-sm" id="dtcFile" accept=".xlsx,.xls,.csv,.json,.txt"></div>
          <div class="col-6 col-md-3"><label class="form-label small fw-semibold mb-1">Sheet</label><select class="form-select form-select-sm" id="dtcSheet"></select></div>
          <div class="col-6 col-md-4 d-flex gap-1">
            <button type="button" class="btn btn-sm btn-success flex-fill" id="dtcXlsxBtn">→ XLSX</button>
            <button type="button" class="btn btn-sm btn-primary flex-fill" id="dtcCsvBtn">→ CSV</button>
            <button type="button" class="btn btn-sm btn-secondary flex-fill" id="dtcJsonBtn">→ JSON</button>
            <button type="button" class="btn btn-sm btn-danger flex-fill" id="dtcPdfBtn">→ PDF</button>
          </div>
        </div>
        <textarea class="form-control form-control-sm" id="dtcData" rows="8" placeholder="Preview or paste CSV / JSON array..."></textarea>
      </div>
    `;
    let workbook = null;
    host.querySelector('#dtcFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const XLSX = await StudioCore.loadXLSX();
      const ext = f.name.split('.').pop().toLowerCase();
      if (ext === 'json') {
        const arr = JSON.parse(await f.text());
        const ws = XLSX.utils.json_to_sheet(Array.isArray(arr) ? arr : [arr]);
        workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, ws, 'Sheet1');
      } else {
        workbook = XLSX.read(await readFileAsArrayBuffer(f), { type: 'array' });
      }
      const sel = host.querySelector('#dtcSheet');
      sel.innerHTML = workbook.SheetNames.map((n) => `<option value="${Utils.escapeHtml(n)}">${Utils.escapeHtml(n)}</option>`).join('');
      const ws = workbook.Sheets[workbook.SheetNames[0]];
      host.querySelector('#dtcData').value = JSON.stringify(XLSX.utils.sheet_to_json(ws, { defval: '' }), null, 2);
    });
    const getActiveWorkbook = async () => {
      const XLSX = await StudioCore.loadXLSX();
      if (workbook) return workbook;
      const txt = host.querySelector('#dtcData').value.trim();
      const wb = XLSX.utils.book_new();
      let ws;
      if (txt.startsWith('[') || txt.startsWith('{')) {
        const parsed = JSON.parse(txt);
        ws = XLSX.utils.json_to_sheet(Array.isArray(parsed) ? parsed : [parsed]);
      } else {
        ws = XLSX.utils.aoa_to_sheet(Utils.parseCsv(txt));
      }
      XLSX.utils.book_append_sheet(wb, ws, 'Data');
      return wb;
    };
    host.querySelector('#dtcXlsxBtn')?.addEventListener('click', async () => {
      const XLSX = await StudioCore.loadXLSX();
      const wb = await getActiveWorkbook();
      XLSX.writeFile(wb, 'converted-data.xlsx');
    });
    host.querySelector('#dtcCsvBtn')?.addEventListener('click', async () => {
      const XLSX = await StudioCore.loadXLSX();
      const wb = await getActiveWorkbook();
      const name = host.querySelector('#dtcSheet').value || wb.SheetNames[0];
      Utils.downloadFile('converted-data.csv', XLSX.utils.sheet_to_csv(wb.Sheets[name]), 'text/csv;charset=utf-8');
    });
    host.querySelector('#dtcJsonBtn')?.addEventListener('click', async () => {
      const XLSX = await StudioCore.loadXLSX();
      const wb = await getActiveWorkbook();
      const name = host.querySelector('#dtcSheet').value || wb.SheetNames[0];
      Utils.downloadFile('converted-data.json', JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }), null, 2), 'application/json;charset=utf-8');
    });
    host.querySelector('#dtcPdfBtn')?.addEventListener('click', async () => {
      const XLSX = await StudioCore.loadXLSX();
      const wb = await getActiveWorkbook();
      const sheets = wb.SheetNames.map((n) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) }));
      const res = await StudioCore.PdfEngine.exportTablePdf({ sheets, pageSize: 'a4', orientation: 'landscape', repeatHeader: true, title: 'Data Export' });
      Utils.downloadFile('converted-data.pdf', res.blob, 'application/pdf');
      Utils.showToast(`Exported ${res.pageCount}-page PDF!`, 'success');
    });
  }

  // ---------- 13. DEVELOPER CONVERTERS ----------
  function mountDevConv(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="d-flex flex-wrap gap-1 mb-2">
          <button type="button" class="btn btn-sm btn-primary" id="dvJsonFmt">Format JSON</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="dvJsonMin">Minify JSON</button>
          <button type="button" class="btn btn-sm btn-outline-success" id="dvMdHtml">Markdown → HTML</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="dvB64Enc">Text → Base64</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="dvB64Dec">Base64 → Text</button>
        </div>
        <div class="row g-2">
          <div class="col-12 col-md-6"><textarea class="form-control form-control-sm font-monospace" id="dvIn" rows="9" placeholder="Input JSON / Markdown / Text..."></textarea></div>
          <div class="col-12 col-md-6"><textarea class="form-control form-control-sm font-monospace" id="dvOut" rows="9" placeholder="Output..."></textarea></div>
        </div>
      </div>
    `;
    const inp = host.querySelector('#dvIn');
    const out = host.querySelector('#dvOut');
    host.querySelector('#dvJsonFmt')?.addEventListener('click', () => {
      try { out.value = JSON.stringify(JSON.parse(inp.value), null, 2); } catch (e) { Utils.showToast(e.message, 'danger'); }
    });
    host.querySelector('#dvJsonMin')?.addEventListener('click', () => {
      try { out.value = JSON.stringify(JSON.parse(inp.value)); } catch (e) { Utils.showToast(e.message, 'danger'); }
    });
    host.querySelector('#dvMdHtml')?.addEventListener('click', async () => {
      const marked = await StudioCore.loadMarked();
      out.value = marked.parse(inp.value || '');
    });
    host.querySelector('#dvB64Enc')?.addEventListener('click', () => {
      out.value = btoa(unescape(encodeURIComponent(inp.value || '')));
    });
    host.querySelector('#dvB64Dec')?.addEventListener('click', () => {
      try { out.value = decodeURIComponent(escape(atob(inp.value.trim()))); } catch (_) { Utils.showToast('Invalid Base64 input', 'danger'); }
    });
  }

  // ---------- 14. ZIP ARCHIVE MANAGER ----------
  function mountZipMgr(host) {
    host.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-md-6">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2">Create ZIP Archive</h6>
            <input type="file" class="form-control form-control-sm mb-2" id="zcFiles" multiple>
            <div id="zcList" class="small text-muted mb-2"></div>
            <button type="button" class="btn btn-warning btn-sm fw-semibold" id="zcBuildBtn">Create &amp; Download .ZIP</button>
          </div>
        </div>
        <div class="col-12 col-md-6">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2">Inspect &amp; Extract ZIP</h6>
            <input type="file" class="form-control form-control-sm mb-2" id="zeFile" accept=".zip,application/zip">
            <div id="zeEntries" class="small"></div>
          </div>
        </div>
      </div>
    `;
    host.querySelector('#zcFiles')?.addEventListener('change', (e) => {
      zipCreateFiles = Array.from(e.target.files || []);
      host.querySelector('#zcList').textContent = `${zipCreateFiles.length} file(s) selected.`;
    });
    host.querySelector('#zcBuildBtn')?.addEventListener('click', async () => {
      if (!zipCreateFiles.length) return Utils.showToast('Select files first', 'warning');
      const JSZip = await StudioCore.loadJSZip();
      const zip = new JSZip();
      for (const f of zipCreateFiles) zip.file(StudioCore.sanitizeEntryName(f.name), await readFileAsArrayBuffer(f));
      Utils.downloadFile('archive.zip', await zip.generateAsync({ type: 'blob' }), 'application/zip');
    });
    host.querySelector('#zeFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const JSZip = await StudioCore.loadJSZip();
      const zip = await JSZip.loadAsync(await readFileAsArrayBuffer(f));
      const box = host.querySelector('#zeEntries');
      extractedZipEntries = [];
      zip.forEach((relPath, entry) => {
        if (!entry.dir) extractedZipEntries.push({ name: StudioCore.sanitizeEntryName(relPath), entry });
      });
      box.innerHTML = extractedZipEntries.map((x, idx) => `
        <div class="d-flex justify-content-between align-items-center py-1 border-bottom">
          <span class="text-truncate me-2">${Utils.escapeHtml(x.name)}</span>
          <button type="button" class="btn btn-sm btn-outline-primary py-0" data-zedl="${idx}">Extract</button>
        </div>
      `).join('') || '<div class="text-muted">Archive is empty.</div>';
      box.querySelectorAll('[data-zedl]').forEach((b) => b.addEventListener('click', async () => {
        const item = extractedZipEntries[Number(b.getAttribute('data-zedl'))];
        const blob = await item.entry.async('blob');
        Utils.downloadFile(item.name.split('/').pop(), blob);
      }));
    });
  }

  // ---------- 15. UNIT & REGIONAL LAND CONVERTER ----------
  function mountUnitConv(host) {
    const cats = Object.keys(StudioCore.UNIT_DEFS);
    let curCat = 'length';
    const render = () => {
      const def = StudioCore.UNIT_DEFS[curCat];
      const uKeys = Object.keys(def.units);
      host.innerHTML = `
        <div class="spt-card p-3">
          <div class="row g-2 mb-3">
            <div class="col-12 col-md-4"><label class="form-label small fw-semibold mb-1">Category</label><select class="form-select form-select-sm" id="ucCat">${cats.map((c) => `<option value="${c}" ${c === curCat ? 'selected' : ''}>${StudioCore.UNIT_DEFS[c].label}</option>`).join('')}</select></div>
            <div class="col-6 col-md-4"><label class="form-label small fw-semibold mb-1">From</label><select class="form-select form-select-sm" id="ucFrom">${uKeys.map((u) => `<option value="${u}">${def.units[u].name}</option>`).join('')}</select></div>
            <div class="col-6 col-md-4"><label class="form-label small fw-semibold mb-1">To</label><select class="form-select form-select-sm" id="ucTo">${uKeys.map((u, i) => `<option value="${u}" ${i === 1 ? 'selected' : ''}>${def.units[u].name}</option>`).join('')}</select></div>
            <div class="col-12 col-md-6"><label class="form-label small fw-semibold mb-1">Value</label><input type="number" step="any" value="1" class="form-control form-control-sm" id="ucVal"></div>
            ${curCat === 'area' ? '<div class="col-12 col-md-6"><label class="form-label small fw-semibold mb-1">1 Bigha (sq.ft, regional)</label><input type="number" value="27225" class="form-control form-control-sm" id="ucBigha"></div>' : ''}
          </div>
          <div class="p-3 rounded-3 bg-body-tertiary text-center"><div class="small text-muted">Converted Result</div><div class="fs-4 fw-bold text-primary" id="ucRes">—</div></div>
        </div>
      `;
      const calc = () => {
        const val = host.querySelector('#ucVal').value;
        const from = host.querySelector('#ucFrom').value;
        const to = host.querySelector('#ucTo').value;
        const bigha = host.querySelector('#ucBigha')?.value || 27225;
        const res = StudioCore.convertUnit(curCat, val, from, to, bigha);
        host.querySelector('#ucRes').textContent = Number.isFinite(res) ? `${Number(res.toFixed(6))} ${to}` : '—';
      };
      host.querySelector('#ucCat').addEventListener('change', (e) => { curCat = e.target.value; render(); });
      ['#ucFrom', '#ucTo', '#ucVal', '#ucBigha'].forEach((s) => host.querySelector(s)?.addEventListener('input', calc));
      calc();
    };
    render();
  }

  // ---------- 16. GST & PERCENTAGE PRO ----------
  function mountGstConv(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 mb-3">
          <div class="col-12 col-md-4"><label class="form-label small fw-semibold mb-1">Amount (₹)</label><input type="number" step="any" value="1180" class="form-control form-control-sm" id="gcAmt"></div>
          <div class="col-6 col-md-4"><label class="form-label small fw-semibold mb-1">GST Rate (%)</label><select class="form-select form-select-sm" id="gcRate"><option value="0">0%</option><option value="5">5%</option><option value="12">12%</option><option value="18" selected>18%</option><option value="28">28%</option></select></div>
          <div class="col-6 col-md-4"><label class="form-label small fw-semibold mb-1">Mode</label><select class="form-select form-select-sm" id="gcMode"><option value="inclusive">GST Inclusive</option><option value="exclusive">GST Exclusive</option></select></div>
        </div>
        <div class="row g-2 text-center" id="gcOut"></div>
      </div>
    `;
    const calc = () => {
      const r = StudioCore.calculateGst({
        amount: host.querySelector('#gcAmt').value,
        rate: host.querySelector('#gcRate').value,
        mode: host.querySelector('#gcMode').value
      });
      host.querySelector('#gcOut').innerHTML = `
        <div class="col-6 col-md-3"><div class="p-2 rounded bg-body-tertiary"><small class="text-muted">Taxable</small><div class="fw-bold">₹${r.taxable.toLocaleString('en-IN')}</div></div></div>
        <div class="col-6 col-md-3"><div class="p-2 rounded bg-body-tertiary"><small class="text-muted">Total GST</small><div class="fw-bold text-primary">₹${r.gst.toLocaleString('en-IN')}</div></div></div>
        <div class="col-6 col-md-3"><div class="p-2 rounded bg-body-tertiary"><small class="text-muted">CGST / SGST</small><div class="fw-bold">₹${r.cgst} / ₹${r.sgst}</div></div></div>
        <div class="col-6 col-md-3"><div class="p-2 rounded bg-body-tertiary"><small class="text-muted">Final Total</small><div class="fw-bold text-success">₹${r.total.toLocaleString('en-IN')}</div></div></div>
      `;
    };
    ['#gcAmt', '#gcRate', '#gcMode'].forEach((s) => host.querySelector(s)?.addEventListener('input', calc));
    calc();
  }

  // ---------- 17. NUMBER TO WORDS ----------
  function mountNumWords(host) {
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 mb-3">
          <div class="col-12 col-md-6"><label class="form-label small fw-semibold mb-1">Number / Amount</label><input type="number" step="any" value="125450" class="form-control form-control-sm" id="nwAmt"></div>
          <div class="col-6 col-md-3"><label class="form-label small fw-semibold mb-1">System</label><select class="form-select form-select-sm" id="nwSys"><option value="indian">Indian (Lakh / Crore)</option><option value="intl">International (Million / Billion)</option></select></div>
          <div class="col-6 col-md-3"><label class="form-label small fw-semibold mb-1">Format</label><select class="form-select form-select-sm" id="nwCur"><option value="1">Currency (Rupees)</option><option value="0">Plain Number</option></select></div>
        </div>
        <div class="p-3 rounded-3 bg-body-tertiary mb-2 fw-semibold" id="nwOut"></div>
        <button type="button" class="btn btn-sm btn-outline-primary" id="nwCopyBtn"><i class="bi bi-clipboard me-1"></i>Copy Words</button>
      </div>
    `;
    const calc = () => {
      host.querySelector('#nwOut').textContent = StudioCore.numberToWords(host.querySelector('#nwAmt').value, {
        system: host.querySelector('#nwSys').value,
        currency: host.querySelector('#nwCur').value === '1'
      });
    };
    ['#nwAmt', '#nwSys', '#nwCur'].forEach((s) => host.querySelector(s)?.addEventListener('input', calc));
    host.querySelector('#nwCopyBtn')?.addEventListener('click', () => Utils.copyToClipboard(host.querySelector('#nwOut').textContent, 'Copied to clipboard'));
    calc();
  }

  // ---------- 6B. PDF TO WORD (.DOCX) ----------
  function mountPdf2Word(host) {
    let extractedPages = [];
    let fileNameBase = 'converted-document';
    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold mb-1">Select PDF File</label>
            <input type="file" class="form-control form-control-sm" id="p2wFile" accept=".pdf,application/pdf">
          </div>
          <div class="col-6 col-md-3">
            <div class="form-check mt-2">
              <input class="form-check-input" type="checkbox" id="p2wPageHeaders" checked>
              <label class="form-check-label small" for="p2wPageHeaders">Include Page Headers</label>
            </div>
          </div>
          <div class="col-6 col-md-3 text-md-end">
            <button type="button" class="btn btn-sm btn-primary w-100" id="p2wDownloadBtn" disabled><i class="bi bi-file-earmark-word me-1"></i>Download .docx</button>
          </div>
        </div>
        <div class="small text-muted mb-2" id="p2wStatus">Upload a text-based PDF to extract paragraphs and download an editable Microsoft Word (.docx) file offline.</div>
        <textarea class="form-control form-control-sm mb-2" id="p2wPreview" rows="10" placeholder="Extracted document text will appear here for review/editing before export..."></textarea>
        <div class="d-flex justify-content-end">
          <button type="button" class="btn btn-sm btn-outline-success" id="p2wOpenEditorBtn" disabled><i class="bi bi-pencil-square me-1"></i>Open in Office Word Editor</button>
        </div>
      </div>
    `;

    const buildHtmlFromText = () => {
      const lines = (host.querySelector('#p2wPreview').value || '').split(/\r?\n/);
      return lines.map((l) => {
        const t = l.trim();
        if (!t) return '';
        if (/^--- Page \d+ ---$/.test(t)) return `<h3>${Utils.escapeHtml(t.replace(/---/g, '').trim())}</h3>`;
        return `<p>${Utils.escapeHtml(t)}</p>`;
      }).filter(Boolean).join('');
    };

    host.querySelector('#p2wFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      fileNameBase = f.name.replace(/\.pdf$/i, '') || 'document';
      host.querySelector('#p2wStatus').textContent = 'Reading PDF pages...';
      try {
        const pdfjsLib = await StudioCore.loadPdfJs();
        const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
        extractedPages = [];
        const includeHdr = host.querySelector('#p2wPageHeaders').checked;
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const tc = await page.getTextContent();
          // Group text items by vertical line Y-coordinate
          const rowsMap = new Map();
          for (const it of tc.items) {
            const y = Math.round((it.transform?.[5] || 0) / 4) * 4;
            if (!rowsMap.has(y)) rowsMap.set(y, []);
            rowsMap.get(y).push({ x: it.transform?.[4] || 0, str: it.str });
          }
          const sortedYs = Array.from(rowsMap.keys()).sort((a, b) => b - a);
          const pageLines = sortedYs.map((y) => rowsMap.get(y).sort((a, b) => a.x - b.x).map((x) => x.str).join(' ').trim()).filter(Boolean);
          extractedPages.push((includeHdr ? `--- Page ${i} ---\n` : '') + pageLines.join('\n'));
        }
        host.querySelector('#p2wPreview').value = extractedPages.join('\n\n');
        host.querySelector('#p2wStatus').textContent = `Extracted ${pdf.numPages} page(s) from "${f.name}". Ready to export as .docx.`;
        host.querySelector('#p2wDownloadBtn').disabled = false;
        host.querySelector('#p2wOpenEditorBtn').disabled = false;
      } catch (err) {
        host.querySelector('#p2wStatus').textContent = `Failed to parse PDF: ${err.message}`;
      }
    });

    host.querySelector('#p2wDownloadBtn')?.addEventListener('click', async () => {
      const html = buildHtmlFromText();
      if (!html) return Utils.showToast('No text to export', 'warning');
      const blob = await StudioCore.buildDocxBlobFromHtml(html);
      Utils.downloadFile(`${fileNameBase}.docx`, blob);
      Utils.showToast(`Downloaded ${fileNameBase}.docx`, 'success');
    });

    host.querySelector('#p2wOpenEditorBtn')?.addEventListener('click', async () => {
      const html = buildHtmlFromText();
      if (!html) return;
      const rec = {
        id: Utils.generateId('wsf'),
        folderId: 'root',
        name: `${fileNameBase}.docx`,
        type: 'docx',
        content: html,
        size: new Blob([html]).size,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await DB.put(DB.STORES.WORKSPACE_FILES, rec);
      if (window.SPT.OfficeCodeStudio) {
        await window.SPT.OfficeCodeStudio.reload();
        await window.SPT.App.navigate('office-studio');
      }
      Utils.showToast(`Saved "${rec.name}" to Office & Code Studio`, 'success');
    });
  }

  // ---------- 7B. IMAGE BACKGROUND REMOVER (OFFLINE CANVAS) ----------
  function mountImgBgRemover(host) {
    let loadedImg = null;
    let pickedRgb = null; // null = auto corner detection
    let fileBase = 'cutout';

    host.innerHTML = `
      <div class="spt-card p-3">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold mb-1">Upload Image (JPG/PNG/WEBP)</label>
            <input type="file" class="form-control form-control-sm" id="bgrFile" accept="image/*">
          </div>
          <div class="col-6 col-md-2">
            <label class="form-label small fw-semibold mb-1">Tolerance: <span id="bgrTolVal">38</span></label>
            <input type="range" class="form-range" id="bgrTol" min="5" max="120" value="38">
          </div>
          <div class="col-6 col-md-2">
            <label class="form-label small fw-semibold mb-1">Mode</label>
            <select class="form-select form-select-sm" id="bgrMode">
              <option value="flood">Edge Flood-Fill</option>
              <option value="global">All Matching Pixels</option>
            </select>
          </div>
          <div class="col-6 col-md-2">
            <label class="form-label small fw-semibold mb-1">New Background</label>
            <select class="form-select form-select-sm" id="bgrFillMode">
              <option value="transparent">Transparent</option>
              <option value="white">Solid White</option>
              <option value="color">Custom Color</option>
            </select>
          </div>
          <div class="col-6 col-md-2 d-flex gap-1 align-items-center">
            <input type="color" class="form-control form-control-color d-none" id="bgrFillColor" value="#ffffff">
            <button type="button" class="btn btn-sm btn-success w-100" id="bgrDownloadBtn" disabled><i class="bi bi-download me-1"></i>PNG</button>
          </div>
        </div>
        <div class="small text-muted mb-2" id="bgrHint">Upload an image. Tap/click on the Original preview to pick a specific background color, or use automatic corner sampling.</div>
        <div class="row g-3">
          <div class="col-12 col-md-6">
            <div class="small fw-semibold mb-1">Original (Click to pick BG color)</div>
            <div class="border rounded-3 p-2 text-center bg-body-tertiary" style="min-height:200px;">
              <canvas id="bgrSrcCanvas" style="max-width:100%;max-height:340px;cursor:crosshair;"></canvas>
            </div>
          </div>
          <div class="col-12 col-md-6">
            <div class="small fw-semibold mb-1">Result Preview</div>
            <div class="border rounded-3 p-2 text-center" style="min-height:200px;background:repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%) 50% / 16px 16px;">
              <canvas id="bgrOutCanvas" style="max-width:100%;max-height:340px;"></canvas>
            </div>
          </div>
        </div>
      </div>
    `;

    const srcCanvas = host.querySelector('#bgrSrcCanvas');
    const outCanvas = host.querySelector('#bgrOutCanvas');

    const processImage = () => {
      if (!loadedImg) return;
      const w = loadedImg.naturalWidth || loadedImg.width;
      const h = loadedImg.naturalHeight || loadedImg.height;
      srcCanvas.width = w; srcCanvas.height = h;
      outCanvas.width = w; outCanvas.height = h;
      const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
      const octx = outCanvas.getContext('2d', { willReadFrequently: true });
      sctx.drawImage(loadedImg, 0, 0, w, h);
      const imgData = sctx.getImageData(0, 0, w, h);
      const d = imgData.data;

      // Sample corner pixel if user hasn't picked a color
      const target = pickedRgb || [d[0], d[1], d[2]];
      const tol = Number(host.querySelector('#bgrTol').value || 38);
      const tolSq = tol * tol * 3;
      const softSq = (tol + 14) * (tol + 14) * 3;
      const mode = host.querySelector('#bgrMode').value;

      const distSq = (idx) => {
        const dr = d[idx] - target[0];
        const dg = d[idx + 1] - target[1];
        const db = d[idx + 2] - target[2];
        return dr * dr + dg * dg + db * db;
      };

      if (mode === 'global') {
        for (let i = 0; i < d.length; i += 4) {
          const ds = distSq(i);
          if (ds <= tolSq) d[i + 3] = 0;
          else if (ds <= softSq) d[i + 3] = Math.round(d[i + 3] * ((ds - tolSq) / (softSq - tolSq)));
        }
      } else {
        // BFS flood-fill from image border edges
        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0, tail = 0;
        const push = (px, py) => {
          const p = py * w + px;
          if (!visited[p]) {
            visited[p] = 1;
            queue[tail++] = p;
          }
        };
        for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
        for (let y = 1; y < h - 1; y++) { push(0, y); push(w - 1, y); }

        while (head < tail) {
          const p = queue[head++];
          const i = p * 4;
          const ds = distSq(i);
          if (ds <= softSq) {
            d[i + 3] = ds <= tolSq ? 0 : Math.round(d[i + 3] * ((ds - tolSq) / (softSq - tolSq)));
            const px = p % w;
            const py = (p / w) | 0;
            if (px > 0) push(px - 1, py);
            if (px < w - 1) push(px + 1, py);
            if (py > 0) push(px, py - 1);
            if (py < h - 1) push(px, py + 1);
          }
        }
      }

      const fillMode = host.querySelector('#bgrFillMode').value;
      octx.clearRect(0, 0, w, h);
      if (fillMode === 'white' || fillMode === 'color') {
        const tmp = document.createElement('canvas');
        tmp.width = w; tmp.height = h;
        tmp.getContext('2d').putImageData(imgData, 0, 0);
        octx.fillStyle = fillMode === 'white' ? '#ffffff' : host.querySelector('#bgrFillColor').value;
        octx.fillRect(0, 0, w, h);
        octx.drawImage(tmp, 0, 0);
      } else {
        octx.putImageData(imgData, 0, 0);
      }
      host.querySelector('#bgrDownloadBtn').disabled = false;
    };

    host.querySelector('#bgrFile')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      fileBase = f.name.replace(/\.[^.]+$/, '') || 'cutout';
      pickedRgb = null;
      const img = new Image();
      img.onload = () => { loadedImg = img; processImage(); };
      img.src = URL.createObjectURL(f);
    });

    srcCanvas.addEventListener('click', (e) => {
      if (!loadedImg) return;
      const rect = srcCanvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(srcCanvas.width - 1, Math.round((e.clientX - rect.left) * (srcCanvas.width / rect.width))));
      const y = Math.max(0, Math.min(srcCanvas.height - 1, Math.round((e.clientY - rect.top) * (srcCanvas.height / rect.height))));
      const px = srcCanvas.getContext('2d').getImageData(x, y, 1, 1).data;
      pickedRgb = [px[0], px[1], px[2]];
      host.querySelector('#bgrHint').textContent = `Picked color RGB(${px[0]}, ${px[1]}, ${px[2]}). Adjust Tolerance if needed.`;
      processImage();
    });

    host.querySelector('#bgrTol')?.addEventListener('input', (e) => {
      host.querySelector('#bgrTolVal').textContent = e.target.value;
      processImage();
    });
    host.querySelector('#bgrMode')?.addEventListener('change', processImage);
    host.querySelector('#bgrFillMode')?.addEventListener('change', (e) => {
      host.querySelector('#bgrFillColor').classList.toggle('d-none', e.target.value !== 'color');
      processImage();
    });
    host.querySelector('#bgrFillColor')?.addEventListener('input', processImage);
    host.querySelector('#bgrDownloadBtn')?.addEventListener('click', () => {
      outCanvas.toBlob((blob) => {
        if (blob) Utils.downloadFile(`${fileBase}-no-bg.png`, blob);
      }, 'image/png');
    });
  }

  return {
    init,
    reload,
    renderView,
    openTool,
    isToolOpen: () => Boolean(activeToolId),
    closeTool: () => { activeToolId = null; renderView(); },
    getToolsMeta: () => TOOLS
  };
})();
