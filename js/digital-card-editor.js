/**
 * VinnerTECH - Digital Visiting Card Editor, My Cards & Category/Template Admin
 */
window.SPT = window.SPT || {};

window.SPT.VisitingCard = (() => {
  'use strict';

  const {
    Utils,
    DigitalCardStorage,
    DigitalCardTemplates,
    DigitalCardRenderer,
    DigitalCardQR,
    DigitalCardExport,
    DigitalCardShare,
    DigitalCardVCard
  } = window.SPT;

  let cardsCache = [];
  let categoriesCache = [];
  let templatesCache = [];

  let activeSection = 'my-cards'; // 'my-cards' | 'editor' | 'admin'
  let mobileEditorTab = 'form'; // 'form' | 'preview'
  let myCardsSearch = '';
  let activeCard = null;
  let adminCatDraft = null;
  let adminTplDraft = null;

  function createBlankCard(catId = 'it-software') {
    const tpl = getTemplatesForCategory(catId)[0] || templatesCache[0];
    return {
      id: null,
      cardTitle: '',
      isDefault: cardsCache.length === 0,
      businessCategory: catId,
      templateId: tpl ? tpl.id : '',
      layout: tpl ? tpl.layout : 'geometric',
      gradient: tpl ? tpl.defaultGradient : DigitalCardTemplates.PALETTE_GROUPS.tech[0],
      buttonStyle: tpl ? tpl.buttonStyle : 'pill',
      iconStyle: tpl ? tpl.iconStyle : 'circle',
      logoStyle: 'square',
      logoSize: 'md',
      logoAlign: 'left',
      logoBg: 'white',
      logoPadding: 4,
      profileShape: 'circle',
      profileZoom: 1,
      profilePosX: 50,
      profilePosY: 50,
      qrEnabled: true,
      qrPosition: 'top-right',
      qrSize: 86,
      fontFamily: tpl ? tpl.fontFamily : 'system-ui, -apple-system, sans-serif',
      profilePhotoBase64: '',
      companyLogoBase64: '',
      fullName: '',
      jobTitle: '',
      shortBio: '',
      companyName: '',
      businessAddress: '',
      officeAddress: '',
      website: '',
      mapsUrl: '',
      mobile: '',
      whatsapp: '',
      email: '',
      altPhone: '',
      linkedinUrl: '',
      instagramUrl: '',
      facebookUrl: '',
      youtubeUrl: '',
      twitterUrl: '',
      pinterestUrl: '',
      otherSocialUrl: ''
    };
  }

  function getActiveCategories() {
    return categoriesCache.filter((c) => c.active !== false);
  }

  function getTemplatesForCategory(catId) {
    return templatesCache.filter((t) => t.categoryId === catId && t.active !== false);
  }

  function resizeImageToBase64(file, { maxW = 320, maxH = 180, cropSquare = false } = {}) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (cropSquare) {
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) / 2;
            const sy = (img.height - side) / 2;
            canvas.width = maxW;
            canvas.height = maxW;
            ctx.drawImage(img, sx, sy, side, side, 0, 0, maxW, maxW);
          } else {
            const scale = Math.min(1, maxW / img.width, maxH / img.height);
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(img, 0, 0, w, h);
          }
          resolve(canvas.toDataURL('image/png', 0.92));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderCardHtml(card, qrId = 'dvcQrMain') {
    const cat = categoriesCache.find((c) => c.id === card.businessCategory) || { name: 'Business' };
    const company = card.companyName.trim() || 'YOUR COMPANY';
    const name = card.fullName.trim() || 'Your Full Name';
    const role = card.jobTitle.trim() || 'Your Designation';
    const waDigits = (card.whatsapp || card.mobile || '').replace(/\D/g, '');
    const telHref = card.mobile ? `tel:${card.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = card.email && Utils.isValidEmail(card.email) ? `mailto:${card.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(card.website);
    const addr = card.officeAddress || card.businessAddress || '';
    const mapsUrl = Utils.normalizeUrl(card.mapsUrl) || (addr.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr.trim())}` : '');

    const socials = [
      { url: Utils.normalizeUrl(card.linkedinUrl), icon: 'bi-linkedin', bg: '#0a66c2', title: 'LinkedIn' },
      { url: Utils.normalizeUrl(card.instagramUrl), icon: 'bi-instagram', bg: '#e1306c', title: 'Instagram' },
      { url: Utils.normalizeUrl(card.facebookUrl), icon: 'bi-facebook', bg: '#1877f2', title: 'Facebook' },
      { url: Utils.normalizeUrl(card.youtubeUrl), icon: 'bi-youtube', bg: '#ff0000', title: 'YouTube' },
      { url: Utils.normalizeUrl(card.twitterUrl), icon: 'bi-twitter-x', bg: '#000000', title: 'X / Twitter' },
      { url: Utils.normalizeUrl(card.pinterestUrl), icon: 'bi-pinterest', bg: '#bd081c', title: 'Pinterest' },
      { url: Utils.normalizeUrl(card.otherSocialUrl), icon: 'bi-link-45deg', bg: '#0ea5e9', title: 'Link' }
    ].filter((s) => Boolean(s.url));

    const logoStyle = card.logoStyle || 'square';
    const logoCls = logoStyle === 'circle' ? 'dvc-logo-box dvc-logo-circle' : (logoStyle === 'rectangle' ? 'dvc-logo-box dvc-logo-rectangle' : 'dvc-logo-box');
    const logoHtml = logoStyle === 'none'
      ? ''
      : (card.companyLogoBase64
        ? `<img src="${Utils.escapeHtml(card.companyLogoBase64)}" alt="Logo" class="${logoCls}">`
        : `<div class="${logoCls}">${Utils.escapeHtml(company.charAt(0).toUpperCase())}</div>`);
    const photoHtml = card.profilePhotoBase64
      ? `<img src="${Utils.escapeHtml(card.profilePhotoBase64)}" alt="Profile" class="dvc-profile-photo">`
      : '';

    const isCentered = card.layout === 'centered';
    const btnCls = `dvc-btn-${card.buttonStyle || 'pill'}`;
    const iconCls = `dvc-icon-${card.iconStyle || 'circle'}`;

    return `
      <div class="dvc-card-canvas dvc-light-text ${btnCls} ${iconCls}" style="background: ${card.gradient}; font-family: ${card.fontFamily || 'system-ui, sans-serif'};">
        ${card.layout === 'geometric' ? '<div class="dvc-decor-shape dvc-decor-ribbon"></div><div class="dvc-decor-shape dvc-decor-orb"></div>' : ''}
        <div class="dvc-card-inner">
          <!-- Row 1: Logo + Profile Photo (Left) & QR Code (Right) -->
          <div class="d-flex ${isCentered ? 'flex-column align-items-center' : 'align-items-center justify-content-between'} gap-3 mb-3">
            ${(logoHtml || photoHtml) ? `
              <div class="d-flex align-items-center gap-2 flex-wrap">
                ${logoHtml}
                ${photoHtml}
              </div>
            ` : '<div></div>'}
            <div class="dvc-qr-box flex-shrink-0" id="${qrId}" title="Scan to save vCard"></div>
          </div>

          <!-- Row 2: Full-width Company, Name, Designation (never squeezed by Logo/QR) -->
          <div class="${isCentered ? 'text-center' : ''} mb-3">
            <span class="badge bg-white bg-opacity-25 text-white mb-1" style="font-size:0.7rem;">${Utils.escapeHtml(cat.name)}</span>
            <h5 class="fw-bold mb-1 text-uppercase text-break">${Utils.escapeHtml(company)}</h5>
            <div class="fw-semibold text-break">${Utils.escapeHtml(name)}</div>
            <div class="small opacity-75 text-break">${Utils.escapeHtml(role)}</div>
          </div>

          ${card.shortBio ? `<div class="small p-2 rounded-3 bg-white bg-opacity-10 mb-3">${Utils.escapeHtml(card.shortBio)}</div>` : ''}

          <div class="d-flex flex-wrap ${isCentered ? 'justify-content-center' : ''} gap-2 mb-3">
            ${telHref ? `<a href="${Utils.escapeHtml(telHref)}" class="dvc-action-pill"><i class="bi bi-telephone-fill"></i>Call</a>` : ''}
            ${waDigits.length >= 7 ? `<a href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer" class="dvc-action-pill"><i class="bi bi-whatsapp"></i>WhatsApp</a>` : ''}
            ${mailHref ? `<a href="${Utils.escapeHtml(mailHref)}" class="dvc-action-pill"><i class="bi bi-envelope-fill"></i>Mail</a>` : ''}
            ${webUrl ? `<a href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer" class="dvc-action-pill"><i class="bi bi-globe"></i>Website</a>` : ''}
            ${mapsUrl ? `<a href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="dvc-action-pill"><i class="bi bi-geo-alt-fill"></i>Maps</a>` : ''}
          </div>

          <div class="d-flex flex-column gap-2 small mb-3">
            ${card.mobile ? `<div class="d-flex align-items-center gap-2"><span class="dvc-contact-icon"><i class="bi bi-telephone-fill"></i></span><span class="text-break">${Utils.escapeHtml(card.mobile)}${card.altPhone ? ' / ' + Utils.escapeHtml(card.altPhone) : ''}</span></div>` : ''}
            ${card.email ? `<div class="d-flex align-items-center gap-2"><span class="dvc-contact-icon"><i class="bi bi-envelope-fill"></i></span><span class="text-break">${Utils.escapeHtml(card.email)}</span></div>` : ''}
            ${addr ? `<div class="d-flex align-items-center gap-2"><span class="dvc-contact-icon"><i class="bi bi-geo-alt-fill"></i></span><span class="text-break">${Utils.escapeHtml(addr)}</span></div>` : ''}
            ${webUrl ? `<div class="d-flex align-items-center gap-2"><span class="dvc-contact-icon"><i class="bi bi-globe"></i></span><span class="text-break">${Utils.escapeHtml(webUrl)}</span></div>` : ''}
          </div>

          ${socials.length ? `
            <div class="d-flex flex-wrap justify-content-center gap-2 pt-2 border-top border-white border-opacity-25">
              ${socials.map((s) => `<a href="${Utils.escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" class="dvc-social-btn" style="background:${s.bg};" title="${s.title}"><i class="bi ${s.icon}"></i></a>`).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  function ensureSharedCssInjected() {
    if (document.getElementById('dvcSharedStyleTag')) return;
    const style = document.createElement('style');
    style.id = 'dvcSharedStyleTag';
    style.textContent = DigitalCardRenderer.getSharedCardCss();
    document.head.appendChild(style);
  }

  function updateLivePreview() {
    const host = document.getElementById('dvcPreviewHost');
    if (!host || !activeCard) return;
    ensureSharedCssInjected();
    const cat = categoriesCache.find((c) => c.id === activeCard.businessCategory);
    host.innerHTML = `<div id="dvcLiveCardCapture">${DigitalCardRenderer.renderCardMarkup(activeCard, { categoryName: cat ? cat.name : 'Business', qrId: 'dvcQrMain' })}</div>`;
    if (activeCard.qrEnabled !== false) {
      DigitalCardQR.renderInto(document.getElementById('dvcQrMain'), activeCard, Number(activeCard.qrSize || 86));
    }
  }

  // ==================== MAIN VIEW ====================
  function renderVisitingCardView() {
    const container = document.getElementById('view-visiting-card');
    if (!container) return;

    if (!activeCard) {
      activeCard = cardsCache[0] ? { ...cardsCache[0] } : createBlankCard();
    }

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="btn-group flex-wrap" role="group">
          <button type="button" class="btn btn-sm ${activeSection === 'my-cards' ? 'btn-primary' : 'btn-outline-primary'}" data-dvcsec="my-cards"><i class="bi bi-collection me-1"></i>My Cards (${cardsCache.length})</button>
          <button type="button" class="btn btn-sm ${activeSection === 'editor' ? 'btn-primary' : 'btn-outline-primary'}" data-dvcsec="editor"><i class="bi bi-pencil-square me-1"></i>Card Editor</button>
          <button type="button" class="btn btn-sm ${activeSection === 'admin' ? 'btn-primary' : 'btn-outline-primary'}" data-dvcsec="admin"><i class="bi bi-sliders me-1"></i>Categories &amp; Templates</button>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="dvcExportJsonBtn"><i class="bi bi-download me-1"></i>Backup JSON</button>
          <label class="btn btn-sm btn-outline-secondary mb-0">
            <i class="bi bi-upload me-1"></i>Import JSON
            <input type="file" id="dvcImportJsonInput" accept=".json,application/json" hidden>
          </label>
          <button type="button" class="btn btn-sm btn-primary" id="dvcCreateNewBtn"><i class="bi bi-plus-lg me-1"></i>New Card</button>
        </div>
      </div>

      ${activeSection === 'my-cards' ? renderMyCardsHtml() : ''}
      ${activeSection === 'editor' ? renderEditorHtml() : ''}
      ${activeSection === 'admin' ? renderAdminHtml() : ''}
    `;

    bindEvents(container);
    if (activeSection === 'editor') updateLivePreview();
  }

  function renderMyCardsHtml() {
    const filtered = cardsCache.filter((c) => {
      if (!myCardsSearch.trim()) return true;
      const q = myCardsSearch.toLowerCase().trim();
      return `${c.cardTitle} ${c.companyName} ${c.fullName} ${c.jobTitle}`.toLowerCase().includes(q);
    });

    return `
      <div class="spt-card p-3 mb-3">
        <input type="search" class="form-control form-control-sm" id="dvcMyCardsSearch" placeholder="Search your saved visiting cards..." value="${Utils.escapeHtml(myCardsSearch)}">
      </div>
      ${filtered.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-credit-card-2-front"></i>
          <h6 class="fw-bold">No Saved Digital Visiting Cards Yet</h6>
          <p class="text-muted small mb-3">Create unlimited multi-category digital visiting cards with QR codes, clickable actions, PNG &amp; HTML export.</p>
          <button type="button" class="btn btn-primary btn-sm" id="dvcEmptyCreateBtn"><i class="bi bi-plus-lg me-1"></i>Create First Card</button>
        </div>
      ` : `
        <div class="row g-3">
          ${filtered.map((c) => {
            const cat = categoriesCache.find((x) => x.id === c.businessCategory);
            return `
              <div class="col-12 col-md-6 col-xl-4">
                <div class="spt-card spt-card-hover p-3 h-100 d-flex flex-column">
                  <div class="p-3 rounded-3 text-white mb-2" style="background: ${c.gradient};">
                    <div class="d-flex justify-content-between align-items-start">
                      <div class="min-w-0">
                        <span class="badge bg-white bg-opacity-25 text-white mb-1">${Utils.escapeHtml(cat ? cat.name : 'Business')}</span>
                        <h6 class="fw-bold mb-0 text-truncate">${Utils.escapeHtml(c.companyName || c.cardTitle || 'Company')}</h6>
                        <div class="small text-truncate">${Utils.escapeHtml(c.fullName || 'Name')} • ${Utils.escapeHtml(c.jobTitle || '')}</div>
                      </div>
                      ${c.isDefault ? '<span class="badge bg-warning text-dark">Primary</span>' : ''}
                    </div>
                  </div>
                  <div class="small text-muted mb-2 flex-grow-1">
                    ${c.mobile ? `<div><i class="bi bi-telephone me-1"></i>${Utils.escapeHtml(c.mobile)}</div>` : ''}
                    ${c.email ? `<div class="text-truncate"><i class="bi bi-envelope me-1"></i>${Utils.escapeHtml(c.email)}</div>` : ''}
                  </div>
                  <div class="d-flex flex-wrap gap-1 pt-2 border-top">
                    <button class="btn btn-sm btn-primary flex-grow-1" data-dvcedit="${c.id}"><i class="bi bi-pencil me-1"></i>Edit / Preview</button>
                    <button class="btn btn-sm btn-outline-warning" data-dvcdef="${c.id}" title="Set as Primary"><i class="bi bi-star${c.isDefault ? '-fill' : ''}"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-dvcdup="${c.id}" title="Duplicate"><i class="bi bi-files"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-dvcvcf="${c.id}" title="Download .VCF"><i class="bi bi-person-vcard"></i></button>
                    <button class="btn btn-sm btn-outline-danger" data-dvcdel="${c.id}" title="Delete"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  function renderEditorHtml() {
    const activeCats = getActiveCategories();
    const catTemplates = getTemplatesForCategory(activeCard.businessCategory);
    const currentTpl = templatesCache.find((t) => t.id === activeCard.templateId) || catTemplates[0];
    const presets = currentTpl && Array.isArray(currentTpl.presets) ? currentTpl.presets : DigitalCardTemplates.PALETTE_GROUPS.tech;

    return `
      <div class="d-flex justify-content-between align-items-center mb-2 d-lg-none">
        <div class="btn-group w-100">
          <button type="button" class="btn btn-sm ${mobileEditorTab === 'form' ? 'btn-primary' : 'btn-outline-primary'}" id="dvcMobFormBtn">Editor Form</button>
          <button type="button" class="btn btn-sm ${mobileEditorTab === 'preview' ? 'btn-primary' : 'btn-outline-primary'}" id="dvcMobPrevBtn">Live Preview &amp; Export</button>
        </div>
      </div>

      <div class="row g-3">
        <!-- Form Column -->
        <div class="col-12 col-lg-6 ${mobileEditorTab === 'form' ? '' : 'd-none d-lg-block'}">
          <div class="spt-card p-3 p-md-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h6 class="fw-bold mb-0">${activeCard.id ? 'Edit Digital Card' : 'Create Digital Card'}</h6>
              <button type="button" class="btn btn-sm btn-success" id="dvcSaveCardBtn"><i class="bi bi-check2-circle me-1"></i>${activeCard.id ? 'Update Card' : 'Save Card'}</button>
            </div>

            <!-- Category & Template Selector -->
            <div class="mb-3 p-3 rounded-3 bg-body-tertiary border">
              <label class="form-label small fw-bold">1. Business Category</label>
              <select class="form-select form-select-sm mb-2" id="dvcCatSelect">
                ${activeCats.map((c) => `<option value="${c.id}" ${activeCard.businessCategory === c.id ? 'selected' : ''}>${Utils.escapeHtml(c.name)}</option>`).join('')}
              </select>

              <label class="form-label small fw-bold">2. Category Templates (${catTemplates.length})</label>
              <div class="row g-2 mb-2">
                ${catTemplates.map((t) => `
                  <div class="col-6 col-sm-3">
                    <div class="dvc-tpl-thumb ${activeCard.templateId === t.id ? 'active' : ''}" style="background:${t.defaultGradient};" data-dvctpl="${t.id}" title="${Utils.escapeHtml(t.name)}">
                      <span class="badge bg-dark bg-opacity-75 position-absolute bottom-0 start-0 m-1" style="font-size:0.62rem;">${Utils.escapeHtml(t.layout)}</span>
                    </div>
                  </div>
                `).join('')}
              </div>

              <label class="form-label small fw-bold">3. Color Presets &amp; Customization</label>
              <div class="d-flex flex-wrap gap-2 mb-2">
                ${presets.map((grad) => `<button type="button" class="btn btn-sm p-0 rounded-circle border" style="width:28px;height:28px;background:${grad};" data-dvcgrad="${Utils.escapeHtml(grad)}" title="Apply Color Preset"></button>`).join('')}
              </div>
              <div class="row g-2">
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="layout" title="Card Layout">
                    <option value="geometric" ${activeCard.layout === 'geometric' ? 'selected' : ''}>Geometric</option>
                    <option value="left-corporate" ${activeCard.layout === 'left-corporate' ? 'selected' : ''}>Left Corporate</option>
                    <option value="centered" ${activeCard.layout === 'centered' ? 'selected' : ''}>Centered</option>
                    <option value="minimal" ${activeCard.layout === 'minimal' ? 'selected' : ''}>Minimal</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="logoStyle" title="Logo Display Type">
                    <option value="square" ${(activeCard.logoStyle || 'square') === 'square' ? 'selected' : ''}>Square Logo</option>
                    <option value="circle" ${activeCard.logoStyle === 'circle' ? 'selected' : ''}>Circular Logo</option>
                    <option value="rectangle" ${activeCard.logoStyle === 'rectangle' ? 'selected' : ''}>Wide / Landscape</option>
                    <option value="vertical" ${activeCard.logoStyle === 'vertical' ? 'selected' : ''}>Vertical / Portrait</option>
                    <option value="company-text" ${activeCard.logoStyle === 'company-text' ? 'selected' : ''}>Company Name Only</option>
                    <option value="none" ${activeCard.logoStyle === 'none' ? 'selected' : ''}>No Logo</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="logoSize" title="Logo Size">
                    <option value="sm" ${activeCard.logoSize === 'sm' ? 'selected' : ''}>Logo Small</option>
                    <option value="md" ${(activeCard.logoSize || 'md') === 'md' ? 'selected' : ''}>Logo Medium</option>
                    <option value="lg" ${activeCard.logoSize === 'lg' ? 'selected' : ''}>Logo Large</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="logoBg" title="Logo Background">
                    <option value="white" ${(activeCard.logoBg || 'white') === 'white' ? 'selected' : ''}>White Bg</option>
                    <option value="glass" ${activeCard.logoBg === 'glass' ? 'selected' : ''}>Glass Bg</option>
                    <option value="transparent" ${activeCard.logoBg === 'transparent' ? 'selected' : ''}>Transparent</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="logoAlign" title="Logo Alignment">
                    <option value="left" ${(activeCard.logoAlign || 'left') === 'left' ? 'selected' : ''}>Align Left</option>
                    <option value="center" ${activeCard.logoAlign === 'center' ? 'selected' : ''}>Align Center</option>
                    <option value="right" ${activeCard.logoAlign === 'right' ? 'selected' : ''}>Align Right</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="buttonStyle" title="Button Style">
                    <option value="pill" ${activeCard.buttonStyle === 'pill' ? 'selected' : ''}>Pill Buttons</option>
                    <option value="rounded" ${activeCard.buttonStyle === 'rounded' ? 'selected' : ''}>Rounded</option>
                    <option value="square" ${activeCard.buttonStyle === 'square' ? 'selected' : ''}>Square</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="iconStyle" title="Icon Style">
                    <option value="circle" ${activeCard.iconStyle === 'circle' ? 'selected' : ''}>Circle Icons</option>
                    <option value="square" ${activeCard.iconStyle === 'square' ? 'selected' : ''}>Square Icons</option>
                    <option value="outline" ${activeCard.iconStyle === 'outline' ? 'selected' : ''}>Outline</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <select class="form-select form-select-sm dvc-input" data-field="fontFamily" title="Font">
                    <option value="system-ui, -apple-system, sans-serif">Modern Sans</option>
                    <option value="Georgia, serif" ${activeCard.fontFamily === 'Georgia, serif' ? 'selected' : ''}>Classic Serif</option>
                    <option value="'Trebuchet MS', sans-serif" ${activeCard.fontFamily === "'Trebuchet MS', sans-serif" ? 'selected' : ''}>Geometric</option>
                  </select>
                </div>
                <div class="col-6 col-sm-3">
                  <button type="button" class="btn btn-sm btn-outline-secondary w-100" id="dvcResetTplBtn" title="Reset Design to Template Defaults">Reset Style</button>
                </div>
              </div>

              <!-- Profile Photo & QR Code Fine-Tuning -->
              <div class="row g-2 mt-2 pt-2 border-top">
                <div class="col-4">
                  <label class="form-label small mb-0">Photo Shape</label>
                  <select class="form-select form-select-sm dvc-input" data-field="profileShape">
                    <option value="circle" ${(activeCard.profileShape || 'circle') === 'circle' ? 'selected' : ''}>Circle</option>
                    <option value="square" ${activeCard.profileShape === 'square' ? 'selected' : ''}>Square</option>
                    <option value="rectangle" ${activeCard.profileShape === 'rectangle' ? 'selected' : ''}>Rectangle</option>
                  </select>
                </div>
                <div class="col-4">
                  <label class="form-label small mb-0">QR Position</label>
                  <select class="form-select form-select-sm dvc-input" data-field="qrPosition">
                    <option value="top-right" ${(activeCard.qrPosition || 'top-right') === 'top-right' ? 'selected' : ''}>Top Right</option>
                    <option value="bottom-center" ${activeCard.qrPosition === 'bottom-center' ? 'selected' : ''}>Bottom Center</option>
                    <option value="bottom-right" ${activeCard.qrPosition === 'bottom-right' ? 'selected' : ''}>Bottom Right</option>
                  </select>
                </div>
                <div class="col-4 d-flex align-items-end">
                  <div class="form-check form-switch mb-1">
                    <input class="form-check-input" type="checkbox" id="dvcQrEnabledCb" ${activeCard.qrEnabled !== false ? 'checked' : ''}>
                    <label class="form-check-label small" for="dvcQrEnabledCb">Show QR</label>
                  </div>
                </div>
                ${activeCard.profilePhotoBase64 ? `
                  <div class="col-4"><label class="form-label small mb-0">Photo Zoom</label><input type="range" class="form-range dvc-input" data-field="profileZoom" min="1" max="2.2" step="0.1" value="${activeCard.profileZoom || 1}"></div>
                  <div class="col-4"><label class="form-label small mb-0">Pos X%</label><input type="range" class="form-range dvc-input" data-field="profilePosX" min="0" max="100" step="5" value="${activeCard.profilePosX ?? 50}"></div>
                  <div class="col-4"><label class="form-label small mb-0">Pos Y%</label><input type="range" class="form-range dvc-input" data-field="profilePosY" min="0" max="100" step="5" value="${activeCard.profilePosY ?? 50}"></div>
                ` : ''}
              </div>
            </div>

            <!-- Accordion / Grouped Fields -->
            <div class="row g-2">
              <div class="col-12"><small class="fw-bold text-primary text-uppercase">Personal &amp; Business Info</small></div>
              <div class="col-md-6">
                <label class="form-label small mb-0">Profile Photo</label>
                <div class="d-flex gap-1">
                  <input type="file" class="form-control form-control-sm" id="dvcPhotoUpload" accept="image/*">
                  ${activeCard.profilePhotoBase64 ? '<button type="button" class="btn btn-sm btn-outline-danger" id="dvcClearPhotoBtn" title="Remove Photo"><i class="bi bi-x"></i></button>' : ''}
                </div>
              </div>
              <div class="col-md-6">
                <label class="form-label small mb-0">Company Logo</label>
                <div class="d-flex gap-1">
                  <input type="file" class="form-control form-control-sm" id="dvcLogoUpload" accept="image/*">
                  ${activeCard.companyLogoBase64 ? '<button type="button" class="btn btn-sm btn-outline-danger" id="dvcClearLogoBtn" title="Remove Logo"><i class="bi bi-x"></i></button>' : ''}
                </div>
              </div>
              <div class="col-md-6"><input type="text" class="form-control form-control-sm dvc-input" data-field="cardTitle" placeholder="Card Label (e.g. Main Office)" value="${Utils.escapeHtml(activeCard.cardTitle)}"></div>
              <div class="col-md-6"><input type="text" class="form-control form-control-sm dvc-input" data-field="companyName" placeholder="Company / Business Name *" value="${Utils.escapeHtml(activeCard.companyName)}"></div>
              <div class="col-md-6"><input type="text" class="form-control form-control-sm dvc-input" data-field="fullName" placeholder="Full Name *" value="${Utils.escapeHtml(activeCard.fullName)}"></div>
              <div class="col-md-6"><input type="text" class="form-control form-control-sm dvc-input" data-field="jobTitle" placeholder="Job Title / Designation" value="${Utils.escapeHtml(activeCard.jobTitle)}"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm dvc-input" data-field="shortBio" placeholder="Short Professional Description / Tagline" value="${Utils.escapeHtml(activeCard.shortBio)}"></div>

              <div class="col-12 mt-2"><small class="fw-bold text-primary text-uppercase">Contact &amp; Location</small></div>
              <div class="col-md-6"><input type="tel" class="form-control form-control-sm dvc-input" data-field="mobile" placeholder="Mobile Number (+91...)" value="${Utils.escapeHtml(activeCard.mobile)}"></div>
              <div class="col-md-6"><input type="tel" class="form-control form-control-sm dvc-input" data-field="whatsapp" placeholder="WhatsApp Number (+91...)" value="${Utils.escapeHtml(activeCard.whatsapp)}"></div>
              <div class="col-md-6"><input type="email" class="form-control form-control-sm dvc-input" data-field="email" placeholder="Email Address" value="${Utils.escapeHtml(activeCard.email)}"></div>
              <div class="col-md-6"><input type="tel" class="form-control form-control-sm dvc-input" data-field="altPhone" placeholder="Alternate Contact Number" value="${Utils.escapeHtml(activeCard.altPhone)}"></div>
              <div class="col-md-6"><input type="url" class="form-control form-control-sm dvc-input" data-field="website" placeholder="Website URL (https://...)" value="${Utils.escapeHtml(activeCard.website)}"></div>
              <div class="col-md-6"><input type="url" class="form-control form-control-sm dvc-input" data-field="mapsUrl" placeholder="Google Maps URL (optional)" value="${Utils.escapeHtml(activeCard.mapsUrl)}"></div>
              <div class="col-12"><input type="text" class="form-control form-control-sm dvc-input" data-field="officeAddress" placeholder="Office / Business Address" value="${Utils.escapeHtml(activeCard.officeAddress)}"></div>

              <div class="col-12 mt-2"><small class="fw-bold text-primary text-uppercase">Social Media Links</small></div>
              <div class="col-md-6"><input type="url" class="form-control form-control-sm dvc-input" data-field="linkedinUrl" placeholder="LinkedIn URL" value="${Utils.escapeHtml(activeCard.linkedinUrl)}"></div>
              <div class="col-md-6"><input type="url" class="form-control form-control-sm dvc-input" data-field="instagramUrl" placeholder="Instagram URL" value="${Utils.escapeHtml(activeCard.instagramUrl)}"></div>
              <div class="col-md-6"><input type="url" class="form-control form-control-sm dvc-input" data-field="facebookUrl" placeholder="Facebook URL" value="${Utils.escapeHtml(activeCard.facebookUrl)}"></div>
              <div class="col-md-6"><input type="url" class="form-control form-control-sm dvc-input" data-field="youtubeUrl" placeholder="YouTube URL" value="${Utils.escapeHtml(activeCard.youtubeUrl)}"></div>
              <div class="col-md-4"><input type="url" class="form-control form-control-sm dvc-input" data-field="twitterUrl" placeholder="X / Twitter URL" value="${Utils.escapeHtml(activeCard.twitterUrl)}"></div>
              <div class="col-md-4"><input type="url" class="form-control form-control-sm dvc-input" data-field="pinterestUrl" placeholder="Pinterest URL" value="${Utils.escapeHtml(activeCard.pinterestUrl)}"></div>
              <div class="col-md-4"><input type="url" class="form-control form-control-sm dvc-input" data-field="otherSocialUrl" placeholder="Other Link" value="${Utils.escapeHtml(activeCard.otherSocialUrl)}"></div>
            </div>
          </div>
        </div>

        <!-- Live Preview Column -->
        <div class="col-12 col-lg-6 ${mobileEditorTab === 'preview' ? '' : 'd-none d-lg-block'}">
          <div class="spt-card p-3 p-md-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h6 class="fw-bold mb-0">Live Visiting Card Preview</h6>
              <button type="button" class="btn btn-sm btn-outline-secondary" id="dvcDownloadQrBtn"><i class="bi bi-qr-code me-1"></i>Download QR</button>
            </div>

            <div id="dvcPreviewHost" class="mb-3"></div>

            <!-- WhatsApp Direct Share -->
            <div class="input-group input-group-sm mb-3">
              <span class="input-group-text">WhatsApp To</span>
              <input type="tel" class="form-control" id="dvcWaPhoneInput" placeholder="+919876543210">
              <button class="btn btn-whatsapp" type="button" id="dvcWaShareBtn"><i class="bi bi-whatsapp me-1"></i>Share</button>
            </div>

            <div class="row g-2">
              <div class="col-12 col-sm-6"><button type="button" class="btn btn-primary w-100 btn-sm" id="dvcDownloadPngBtn"><i class="bi bi-image me-1"></i>Download PNG (2x)</button></div>
              <div class="col-12 col-sm-6"><button type="button" class="btn btn-outline-primary w-100 btn-sm" id="dvcSharePngBtn"><i class="bi bi-share me-1"></i>Share PNG Image</button></div>
              <div class="col-12"><button type="button" class="btn btn-success w-100 btn-sm" id="dvcShareHtmlBtn"><i class="bi bi-filetype-html me-1"></i>Download / Share Clickable HTML Card</button></div>
              <div class="col-12 col-sm-6"><button type="button" class="btn btn-outline-secondary w-100 btn-sm" id="dvcDownloadVcfBtn"><i class="bi bi-person-vcard me-1"></i>Save Contact (.vcf)</button></div>
              <div class="col-12 col-sm-6"><button type="button" class="btn btn-outline-secondary w-100 btn-sm" id="dvcShareTextBtn"><i class="bi bi-clipboard me-1"></i>Share / Copy Details</button></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderAdminHtml() {
    return `
      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0">Business Categories (${categoriesCache.length})</h6>
              <button class="btn btn-sm btn-primary" id="dvcAdminAddCatBtn"><i class="bi bi-plus-lg me-1"></i>Add Category</button>
            </div>
            <div style="max-height: 420px; overflow-y: auto;">
              ${categoriesCache.map((c) => `
                <div class="d-flex justify-content-between align-items-center p-2 border-bottom small">
                  <div>
                    <span class="fw-semibold ${c.active === false ? 'text-decoration-line-through text-muted' : ''}">${Utils.escapeHtml(c.name)}</span>
                  </div>
                  <div class="d-flex gap-1">
                    <button class="btn btn-sm ${c.active !== false ? 'btn-outline-success' : 'btn-outline-secondary'}" data-admcat-toggle="${c.id}">${c.active !== false ? 'Active' : 'Inactive'}</button>
                    <button class="btn btn-sm btn-outline-danger" data-admcat-del="${c.id}"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="spt-card p-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0">Category Templates (${templatesCache.length})</h6>
              <button class="btn btn-sm btn-primary" id="dvcAdminAddTplBtn"><i class="bi bi-plus-lg me-1"></i>Add Template</button>
            </div>
            <div style="max-height: 420px; overflow-y: auto;">
              ${templatesCache.slice(0, 60).map((t) => `
                <div class="d-flex justify-content-between align-items-center p-2 border-bottom small">
                  <div class="d-flex align-items-center gap-2 min-w-0">
                    <span style="width:22px;height:22px;border-radius:6px;background:${t.defaultGradient};flex-shrink:0;"></span>
                    <div class="text-truncate">
                      <div class="fw-semibold text-truncate">${Utils.escapeHtml(t.name)}</div>
                      <div class="text-muted" style="font-size:0.72rem;">${Utils.escapeHtml(t.categoryId)} • ${t.layout}</div>
                    </div>
                  </div>
                  <div class="d-flex gap-1 flex-shrink-0">
                    <button class="btn btn-sm ${t.active !== false ? 'btn-outline-success' : 'btn-outline-secondary'}" data-admtpl-toggle="${t.id}">${t.active !== false ? 'On' : 'Off'}</button>
                    <button class="btn btn-sm btn-outline-danger" data-admtpl-del="${t.id}"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function bindEvents(container) {
    container.querySelectorAll('[data-dvcsec]').forEach((b) => {
      b.addEventListener('click', () => { activeSection = b.getAttribute('data-dvcsec'); renderVisitingCardView(); });
    });

    const startNew = () => {
      activeCard = createBlankCard();
      activeSection = 'editor';
      renderVisitingCardView();
    };
    container.querySelector('#dvcCreateNewBtn')?.addEventListener('click', startNew);
    container.querySelector('#dvcEmptyCreateBtn')?.addEventListener('click', startNew);

    container.querySelector('#dvcExportJsonBtn')?.addEventListener('click', async () => {
      const payload = await DigitalCardStorage.exportCardData();
      Utils.downloadFile(`vinnertech-cards-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), 'application/json');
      Utils.showToast('Digital visiting cards JSON backup downloaded', 'success');
    });

    container.querySelector('#dvcImportJsonInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const replace = cardsCache.length > 0 ? await Utils.confirmDialog({
          title: 'Import Visiting Cards Backup',
          message: 'Replace existing cards, or Cancel to merge without duplicates?',
          confirmText: 'Replace',
          confirmVariant: 'warning',
          cancelText: 'Merge'
        }) : false;
        const count = await DigitalCardStorage.importCardData(parsed, replace ? 'replace' : 'merge');
        await reload();
        Utils.showToast(`Imported ${count} visiting card(s)`, 'success');
        renderVisitingCardView();
      } catch (err) {
        Utils.showToast(err.message || 'Invalid JSON backup file', 'error');
      }
      e.target.value = '';
    });

    // My Cards events
    container.querySelector('#dvcMyCardsSearch')?.addEventListener('input', (e) => { myCardsSearch = e.target.value; renderVisitingCardView(); });
    container.querySelectorAll('[data-dvcedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const found = cardsCache.find((c) => c.id === b.getAttribute('data-dvcedit'));
        if (found) { activeCard = { ...found }; activeSection = 'editor'; renderVisitingCardView(); }
      });
    });
    container.querySelectorAll('[data-dvcdef]').forEach((b) => {
      b.addEventListener('click', async () => {
        await DigitalCardStorage.setDefaultCard(b.getAttribute('data-dvcdef'), cardsCache);
        renderVisitingCardView();
      });
    });
    container.querySelectorAll('[data-dvcdup]').forEach((b) => {
      b.addEventListener('click', async () => {
        const src = cardsCache.find((c) => c.id === b.getAttribute('data-dvcdup'));
        if (!src) return;
        const copy = await DigitalCardStorage.saveCard({ ...src, id: null, isDefault: false, cardTitle: `${src.cardTitle || src.companyName} (Copy)` });
        cardsCache.unshift(copy);
        renderVisitingCardView();
        Utils.showToast('Card duplicated', 'success');
      });
    });
    container.querySelectorAll('[data-dvcvcf]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = cardsCache.find((x) => x.id === b.getAttribute('data-dvcvcf'));
        if (c) DigitalCardVCard.downloadVCard(c);
      });
    });
    container.querySelectorAll('[data-dvcdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-dvcdel');
        const ok = await Utils.confirmDialog({ title: 'Delete Visiting Card', message: 'Permanently delete this digital visiting card?', confirmText: 'Delete' });
        if (!ok) return;
        await DigitalCardStorage.deleteCard(id);
        cardsCache = cardsCache.filter((c) => c.id !== id);
        if (activeCard && activeCard.id === id) activeCard = cardsCache[0] ? { ...cardsCache[0] } : createBlankCard();
        renderVisitingCardView();
      });
    });

    // Editor events
    container.querySelector('#dvcMobFormBtn')?.addEventListener('click', () => { mobileEditorTab = 'form'; renderVisitingCardView(); });
    container.querySelector('#dvcMobPrevBtn')?.addEventListener('click', () => { mobileEditorTab = 'preview'; renderVisitingCardView(); });

    container.querySelector('#dvcCatSelect')?.addEventListener('change', (e) => {
      const catId = e.target.value;
      activeCard.businessCategory = catId;
      const tpl = getTemplatesForCategory(catId)[0];
      if (tpl) {
        activeCard.templateId = tpl.id;
        activeCard.layout = tpl.layout;
        activeCard.gradient = tpl.defaultGradient;
        activeCard.buttonStyle = tpl.buttonStyle;
        activeCard.iconStyle = tpl.iconStyle;
      }
      renderVisitingCardView();
    });

    container.querySelectorAll('[data-dvctpl]').forEach((el) => {
      el.addEventListener('click', () => {
        const tpl = templatesCache.find((t) => t.id === el.getAttribute('data-dvctpl'));
        if (!tpl) return;
        activeCard.templateId = tpl.id;
        activeCard.layout = tpl.layout;
        activeCard.gradient = tpl.defaultGradient;
        activeCard.buttonStyle = tpl.buttonStyle;
        activeCard.iconStyle = tpl.iconStyle;
        renderVisitingCardView();
      });
    });

    container.querySelectorAll('[data-dvcgrad]').forEach((b) => {
      b.addEventListener('click', () => {
        activeCard.gradient = b.getAttribute('data-dvcgrad');
        updateLivePreview();
      });
    });

    container.querySelectorAll('.dvc-input').forEach((el) => {
      const evName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        activeCard[el.getAttribute('data-field')] = el.value;
        updateLivePreview();
      });
    });

    const handleImg = async (file, key) => {
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) return Utils.showToast('Image too large (max 5 MB)', 'error');
      const opts = key === 'profilePhotoBase64'
        ? { maxW: 220, maxH: 220, cropSquare: true }
        : { maxW: 320, maxH: 160, cropSquare: false };
      activeCard[key] = await resizeImageToBase64(file, opts);
      renderVisitingCardView();
      Utils.showToast('Image uploaded & resized', 'success');
    };
    container.querySelector('#dvcPhotoUpload')?.addEventListener('change', (e) => handleImg(e.target.files?.[0], 'profilePhotoBase64'));
    container.querySelector('#dvcLogoUpload')?.addEventListener('change', (e) => handleImg(e.target.files?.[0], 'companyLogoBase64'));
    container.querySelector('#dvcClearPhotoBtn')?.addEventListener('click', () => { activeCard.profilePhotoBase64 = ''; renderVisitingCardView(); });
    container.querySelector('#dvcClearLogoBtn')?.addEventListener('click', () => { activeCard.companyLogoBase64 = ''; renderVisitingCardView(); });

    container.querySelector('#dvcSaveCardBtn')?.addEventListener('click', async () => {
      if (!activeCard.companyName.trim() && !activeCard.fullName.trim()) {
        return Utils.showToast('Please enter a Company Name or Full Name before saving', 'error');
      }
      if (activeCard.email && !Utils.isValidEmail(activeCard.email)) {
        return Utils.showToast('Please enter a valid Email Address', 'error');
      }
      if (!activeCard.cardTitle.trim()) {
        activeCard.cardTitle = activeCard.companyName.trim() || activeCard.fullName.trim();
      }
      const saved = await DigitalCardStorage.saveCard(activeCard);
      activeCard = { ...saved };
      const idx = cardsCache.findIndex((c) => c.id === saved.id);
      if (idx !== -1) cardsCache[idx] = saved;
      else cardsCache.unshift(saved);
      Utils.showToast(`Saved "${saved.cardTitle}"`, 'success');
      renderVisitingCardView();
    });

    container.querySelector('#dvcQrEnabledCb')?.addEventListener('change', (e) => {
      activeCard.qrEnabled = e.target.checked;
      updateLivePreview();
    });

    container.querySelector('#dvcResetTplBtn')?.addEventListener('click', () => {
      const tpl = getTemplatesForCategory(activeCard.businessCategory)[0] || templatesCache[0];
      if (!tpl) return;
      activeCard.templateId = tpl.id;
      activeCard.layout = tpl.layout;
      activeCard.gradient = tpl.defaultGradient;
      activeCard.buttonStyle = tpl.buttonStyle;
      activeCard.iconStyle = tpl.iconStyle;
      activeCard.logoStyle = 'square';
      activeCard.logoSize = 'md';
      activeCard.logoAlign = 'left';
      activeCard.logoBg = 'white';
      activeCard.profileShape = 'circle';
      activeCard.profileZoom = 1;
      activeCard.profilePosX = 50;
      activeCard.profilePosY = 50;
      activeCard.qrEnabled = true;
      activeCard.qrPosition = 'top-right';
      renderVisitingCardView();
      Utils.showToast('Reset design to template defaults', 'info');
    });

    // Export & Share events
    container.querySelector('#dvcDownloadQrBtn')?.addEventListener('click', () => DigitalCardQR.downloadQrPng(document.getElementById('dvcQrMain'), activeCard, 240));
    container.querySelector('#dvcDownloadPngBtn')?.addEventListener('click', () => {
      const cat = categoriesCache.find((c) => c.id === activeCard.businessCategory);
      const qrDataUrl = activeCard.qrEnabled !== false ? DigitalCardQR.getDataUrl(document.getElementById('dvcQrMain'), activeCard, Number(activeCard.qrSize || 86)) : '';
      DigitalCardExport.downloadPng(activeCard, cat ? cat.name : 'Business', qrDataUrl);
    });
    container.querySelector('#dvcSharePngBtn')?.addEventListener('click', () => {
      const cat = categoriesCache.find((c) => c.id === activeCard.businessCategory);
      const qrDataUrl = activeCard.qrEnabled !== false ? DigitalCardQR.getDataUrl(document.getElementById('dvcQrMain'), activeCard, Number(activeCard.qrSize || 86)) : '';
      DigitalCardShare.sharePngImage(activeCard, cat ? cat.name : 'Business', qrDataUrl);
    });
    container.querySelector('#dvcShareHtmlBtn')?.addEventListener('click', () => {
      const cat = categoriesCache.find((c) => c.id === activeCard.businessCategory);
      DigitalCardShare.shareOrDownloadHtmlCard(
        activeCard,
        cat ? cat.name : 'Business',
        activeCard.gradient,
        DigitalCardQR.getDataUrl(document.getElementById('dvcQrMain'), activeCard, 88)
      );
    });
    container.querySelector('#dvcDownloadVcfBtn')?.addEventListener('click', () => DigitalCardVCard.downloadVCard(activeCard));
    container.querySelector('#dvcShareTextBtn')?.addEventListener('click', () => DigitalCardShare.shareNativeText(activeCard));
    container.querySelector('#dvcWaShareBtn')?.addEventListener('click', () => {
      DigitalCardShare.shareViaWhatsApp(activeCard, container.querySelector('#dvcWaPhoneInput')?.value || '');
    });

    // Admin events
    container.querySelector('#dvcAdminAddCatBtn')?.addEventListener('click', async () => {
      const name = window.prompt('New Business Category Name:');
      if (!name || !name.trim()) return;
      const cat = { id: Utils.generateId('cat'), name: name.trim(), icon: 'bi-briefcase', active: true };
      await DigitalCardStorage.saveCategory(cat);
      categoriesCache.push(cat);
      renderVisitingCardView();
    });
    container.querySelectorAll('[data-admcat-toggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        const c = categoriesCache.find((x) => x.id === b.getAttribute('data-admcat-toggle'));
        if (!c) return;
        c.active = c.active === false;
        await DigitalCardStorage.saveCategory(c);
        renderVisitingCardView();
      });
    });
    container.querySelectorAll('[data-admcat-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-admcat-del');
        await DigitalCardStorage.deleteCategory(id);
        categoriesCache = categoriesCache.filter((c) => c.id !== id);
        renderVisitingCardView();
      });
    });

    container.querySelector('#dvcAdminAddTplBtn')?.addEventListener('click', async () => {
      const name = window.prompt('New Template Name:');
      if (!name || !name.trim()) return;
      const catId = activeCard?.businessCategory || categoriesCache[0]?.id || 'it-software';
      const tpl = {
        id: Utils.generateId('tpl'),
        categoryId: catId,
        name: name.trim(),
        description: 'Custom Admin Template',
        layout: 'geometric',
        presets: DigitalCardTemplates.PALETTE_GROUPS.tech,
        defaultGradient: DigitalCardTemplates.PALETTE_GROUPS.tech[0],
        buttonStyle: 'pill',
        iconStyle: 'circle',
        active: true
      };
      await DigitalCardStorage.saveTemplate(tpl);
      templatesCache.unshift(tpl);
      renderVisitingCardView();
    });
    container.querySelectorAll('[data-admtpl-toggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-admtpl-toggle'));
        if (!t) return;
        t.active = t.active === false;
        await DigitalCardStorage.saveTemplate(t);
        renderVisitingCardView();
      });
    });
    container.querySelectorAll('[data-admtpl-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-admtpl-del');
        await DigitalCardStorage.deleteTemplate(id);
        templatesCache = templatesCache.filter((t) => t.id !== id);
        renderVisitingCardView();
      });
    });
  }

  async function reload() {
    const res = await DigitalCardStorage.initStores();
    cardsCache = res.cards;
    categoriesCache = res.categories;
    templatesCache = res.templates;
  }

  async function init() {
    await reload();
  }

  return {
    init,
    reload,
    renderVisitingCardView,
    exportCardData: DigitalCardStorage.exportCardData,
    importCardData: DigitalCardStorage.importCardData
  };
})();
