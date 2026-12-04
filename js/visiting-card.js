/**
 * VinnerTECH - Digital Visiting Card Builder & Live Preview
 * Supports Base64 Avatar, IndexedDB Persistence, vCard QR Code, 2x PNG Export,
 * Self-Contained Clickable HTML Card Share, and .VCF Contact Export.
 */
window.SPT = window.SPT || {};

window.SPT.VisitingCard = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;
  const SETTINGS_KEY = 'digitalVisitingCard';

  const THEMES = [
    { id: 'indigo', label: 'Royal Indigo', css: 'linear-gradient(135deg, #312e81 0%, #4f46e5 55%, #0ea5e9 100%)' },
    { id: 'emerald', label: 'Emerald Slate', css: 'linear-gradient(135deg, #064e3b 0%, #059669 55%, #14b8a6 100%)' },
    { id: 'midnight', label: 'Midnight Gold', css: 'linear-gradient(135deg, #0b1120 0%, #1e293b 60%, #b45309 100%)' },
    { id: 'coral', label: 'Sunset Coral', css: 'linear-gradient(135deg, #881337 0%, #e11d48 55%, #f59e0b 100%)' }
  ];

  let cardData = {
    photoBase64: '',
    fullName: '',
    jobTitle: '',
    companyName: '',
    mobile: '',
    whatsapp: '',
    email: '',
    website: '',
    socialUrl: '',
    officeAddress: '',
    theme: 'indigo',
    updatedAt: null
  };

  let mobileTab = 'editor'; // 'editor' | 'preview'

  async function loadData() {
    const rec = await DB.get(DB.STORES.APP_SETTINGS, SETTINGS_KEY);
    if (rec && rec.value && typeof rec.value === 'object') {
      cardData = { ...cardData, ...rec.value };
    }
  }

  async function saveData() {
    cardData.updatedAt = Date.now();
    await DB.put(DB.STORES.APP_SETTINGS, {
      key: SETTINGS_KEY,
      value: cardData
    });
  }

  const debouncedSave = Utils.debounce(() => {
    saveData();
  }, 350);

  /**
   * Export card profile JSON for global backup compatibility.
   */
  function exportCardData() {
    return { ...cardData };
  }

  /**
   * Import card profile JSON into IndexedDB.
   */
  async function importCardData(imported) {
    if (!imported || typeof imported !== 'object') return false;
    cardData = {
      photoBase64: String(imported.photoBase64 || ''),
      fullName: String(imported.fullName || ''),
      jobTitle: String(imported.jobTitle || ''),
      companyName: String(imported.companyName || ''),
      mobile: String(imported.mobile || ''),
      whatsapp: String(imported.whatsapp || ''),
      email: String(imported.email || ''),
      website: String(imported.website || ''),
      socialUrl: String(imported.socialUrl || ''),
      officeAddress: String(imported.officeAddress || ''),
      theme: THEMES.some((t) => t.id === imported.theme) ? imported.theme : 'indigo',
      updatedAt: Date.now()
    };
    await saveData();
    if (window.SPT.State?.currentView === 'visiting-card') renderVisitingCardView();
    return true;
  }

  function buildVcardString(d = cardData) {
    const esc = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,').trim();
    const parts = (d.fullName || '').trim().split(/\s+/);
    const first = parts[0] || '';
    const last = parts.length > 1 ? parts.slice(1).join(' ') : '';
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${esc(last)};${esc(first)};;;`,
      `FN:${esc(d.fullName || d.companyName || 'Contact')}`
    ];
    if (d.companyName) lines.push(`ORG:${esc(d.companyName)}`);
    if (d.jobTitle) lines.push(`TITLE:${esc(d.jobTitle)}`);
    if (d.mobile) lines.push(`TEL;TYPE=CELL:${d.mobile.trim()}`);
    if (d.whatsapp && d.whatsapp !== d.mobile) lines.push(`TEL;TYPE=WORK:${d.whatsapp.trim()}`);
    if (d.email) lines.push(`EMAIL;TYPE=INTERNET:${d.email.trim()}`);
    const site = Utils.normalizeUrl(d.website);
    if (site) lines.push(`URL:${site}`);
    if (d.officeAddress) lines.push(`ADR;TYPE=WORK:;;${esc(d.officeAddress)};;;;`);
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  function resizeImageToBase64(file, maxSize = 240) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/png', 0.9));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderQrCode() {
    const qrBox = document.getElementById('vcQrBox');
    if (!qrBox) return;
    qrBox.innerHTML = '';

    const vcard = buildVcardString();
    if (typeof window.QRCode === 'function') {
      try {
        new window.QRCode(qrBox, {
          text: vcard,
          width: 96,
          height: 96,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.M
        });
      } catch (_) {
        qrBox.innerHTML = '<span class="small text-muted p-2">QR</span>';
      }
    } else {
      qrBox.innerHTML = '<span class="small text-muted px-2 py-3 text-center" style="font-size:0.68rem;">QR offline</span>';
    }
  }

  function getQrDataUrl() {
    const qrBox = document.getElementById('vcQrBox');
    if (!qrBox) return '';
    const canvas = qrBox.querySelector('canvas');
    if (canvas) {
      try { return canvas.toDataURL('image/png'); } catch (_) {}
    }
    const img = qrBox.querySelector('img');
    if (img && img.src) return img.src;
    return '';
  }

  function renderCardPreviewHtml() {
    const d = cardData;
    const name = d.fullName.trim() || 'Your Full Name';
    const role = [d.jobTitle.trim(), d.companyName.trim()].filter(Boolean).join(' • ') || 'Designation • Company Name';
    const waDigits = (d.whatsapp || d.mobile || '').replace(/\D/g, '');
    const telHref = d.mobile ? `tel:${d.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = d.email && Utils.isValidEmail(d.email) ? `mailto:${d.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(d.website);
    const socUrl = Utils.normalizeUrl(d.socialUrl);
    const mapsUrl = d.officeAddress.trim()
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.officeAddress.trim())}`
      : '';

    const avatarHtml = d.photoBase64
      ? `<img src="${Utils.escapeHtml(d.photoBase64)}" alt="Avatar" class="spt-vc-avatar">`
      : `<div class="spt-vc-avatar d-flex align-items-center justify-content-center fs-2 fw-bold">${Utils.escapeHtml(name.charAt(0).toUpperCase())}</div>`;

    return `
      <div id="vcCardPreview" class="spt-vc-card spt-vc-theme-${Utils.escapeHtml(d.theme || 'indigo')}">
        <div class="d-flex align-items-center justify-content-between gap-3 mb-3">
          <div class="d-flex align-items-center gap-3 min-w-0">
            ${avatarHtml}
            <div class="min-w-0">
              <h4 class="fw-bold mb-1 text-truncate">${Utils.escapeHtml(name)}</h4>
              <div class="small opacity-75 text-truncate">${Utils.escapeHtml(role)}</div>
            </div>
          </div>
          <div class="spt-vc-qr-wrap flex-shrink-0" id="vcQrBox" title="Scan to save vCard"></div>
        </div>

        <div class="small opacity-90 mb-3 d-flex flex-column gap-1">
          ${d.mobile ? `<div><i class="bi bi-telephone-fill me-2"></i>${Utils.escapeHtml(d.mobile)}</div>` : ''}
          ${d.email ? `<div><i class="bi bi-envelope-fill me-2"></i>${Utils.escapeHtml(d.email)}</div>` : ''}
          ${webUrl ? `<div class="text-truncate"><i class="bi bi-globe me-2"></i>${Utils.escapeHtml(webUrl)}</div>` : ''}
          ${d.officeAddress ? `<div><i class="bi bi-geo-alt-fill me-2"></i>${Utils.escapeHtml(d.officeAddress)}</div>` : ''}
        </div>

        <div class="d-flex flex-wrap gap-2 pt-2 border-top border-white border-opacity-25">
          ${telHref ? `<a href="${Utils.escapeHtml(telHref)}" class="spt-vc-action-btn"><i class="bi bi-telephone"></i>Call</a>` : ''}
          ${waDigits.length >= 7 ? `<a href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer" class="spt-vc-action-btn"><i class="bi bi-whatsapp"></i>WhatsApp</a>` : ''}
          ${mailHref ? `<a href="${Utils.escapeHtml(mailHref)}" class="spt-vc-action-btn"><i class="bi bi-envelope"></i>Email</a>` : ''}
          ${webUrl ? `<a href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-action-btn"><i class="bi bi-globe"></i>Website</a>` : ''}
          ${socUrl ? `<a href="${Utils.escapeHtml(socUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-action-btn"><i class="bi bi-share"></i>Social</a>` : ''}
          ${mapsUrl ? `<a href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-action-btn"><i class="bi bi-geo-alt"></i>Maps</a>` : ''}
        </div>
      </div>
    `;
  }

  function updateLivePreview() {
    const host = document.getElementById('vcPreviewHost');
    if (!host) return;
    host.innerHTML = renderCardPreviewHtml();
    renderQrCode();
  }

  async function downloadPng() {
    const el = document.getElementById('vcCardPreview');
    if (!el) return;
    if (typeof window.html2canvas !== 'function') {
      Utils.showToast('html2canvas library is not loaded (requires internet on first load).', 'warning');
      return;
    }
    try {
      const canvas = await window.html2canvas(el, { scale: 2, useCORS: true, backgroundColor: null });
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'visiting-card.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      Utils.showToast('visiting-card.png downloaded (2x HD)', 'success');
    } catch (err) {
      Utils.showToast(`Could not export PNG: ${err?.message || 'Error'}`, 'error');
    }
  }

  function buildSelfContainedHtmlCard() {
    const d = cardData;
    const themeObj = THEMES.find((t) => t.id === d.theme) || THEMES[0];
    const name = d.fullName.trim() || 'Digital Visiting Card';
    const role = [d.jobTitle.trim(), d.companyName.trim()].filter(Boolean).join(' • ');
    const waDigits = (d.whatsapp || d.mobile || '').replace(/\D/g, '');
    const telHref = d.mobile ? `tel:${d.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = d.email && Utils.isValidEmail(d.email) ? `mailto:${d.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(d.website);
    const socUrl = Utils.normalizeUrl(d.socialUrl);
    const mapsUrl = d.officeAddress.trim()
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.officeAddress.trim())}`
      : '';
    const qrDataUrl = getQrDataUrl();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${Utils.escapeHtml(name)} — Digital Visiting Card</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #0f172a; }
    .card { width: 100%; max-width: 460px; border-radius: 22px; padding: 26px; color: #fff; background: ${themeObj.css}; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
    .profile { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .avatar { width: 74px; height: 74px; border-radius: 16px; object-fit: cover; border: 3px solid rgba(255,255,255,0.35); background: rgba(255,255,255,0.15); display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 700; flex-shrink: 0; }
    h1 { margin: 0 0 4px; font-size: 21px; }
    .role { font-size: 13px; opacity: 0.85; }
    .qr { background: #fff; padding: 6px; border-radius: 10px; flex-shrink: 0; }
    .qr img { display: block; width: 84px; height: 84px; }
    .info { font-size: 14px; line-height: 1.65; margin-bottom: 18px; opacity: 0.95; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.25); }
    .btn { display: inline-block; padding: 8px 13px; border-radius: 10px; background: rgba(255,255,255,0.18); color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; border: 1px solid rgba(255,255,255,0.25); }
    .btn:hover { background: rgba(255,255,255,0.3); }
    .foot { margin-top: 14px; font-size: 11px; opacity: 0.7; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div class="profile">
        ${d.photoBase64 ? `<img class="avatar" src="${Utils.escapeHtml(d.photoBase64)}" alt="Photo">` : `<div class="avatar">${Utils.escapeHtml(name.charAt(0).toUpperCase())}</div>`}
        <div>
          <h1>${Utils.escapeHtml(name)}</h1>
          ${role ? `<div class="role">${Utils.escapeHtml(role)}</div>` : ''}
        </div>
      </div>
      ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="vCard QR"></div>` : ''}
    </div>
    <div class="info">
      ${d.mobile ? `<div>📞 ${Utils.escapeHtml(d.mobile)}</div>` : ''}
      ${d.email ? `<div>✉️ ${Utils.escapeHtml(d.email)}</div>` : ''}
      ${webUrl ? `<div>🌐 ${Utils.escapeHtml(webUrl)}</div>` : ''}
      ${d.officeAddress ? `<div>📍 ${Utils.escapeHtml(d.officeAddress)}</div>` : ''}
    </div>
    <div class="actions">
      ${telHref ? `<a class="btn" href="${Utils.escapeHtml(telHref)}">Call</a>` : ''}
      ${waDigits.length >= 7 ? `<a class="btn" href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
      ${mailHref ? `<a class="btn" href="${Utils.escapeHtml(mailHref)}">Email</a>` : ''}
      ${webUrl ? `<a class="btn" href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer">Website</a>` : ''}
      ${socUrl ? `<a class="btn" href="${Utils.escapeHtml(socUrl)}" target="_blank" rel="noopener noreferrer">Social</a>` : ''}
      ${mapsUrl ? `<a class="btn" href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">Google Maps</a>` : ''}
    </div>
    <div class="foot">Created with VinnerTECH Digital Visiting Card</div>
  </div>
</body>
</html>`;
  }

  async function shareOrDownloadHtmlCard() {
    const htmlStr = buildSelfContainedHtmlCard();
    const blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
    const file = new File([blob], 'my-digital-card.html', { type: 'text/html' });

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `${cardData.fullName || 'My'} Digital Visiting Card`,
          text: 'Open this interactive digital visiting card in any browser.',
          files: [file]
        });
        return;
      } catch (_) {}
    }

    Utils.downloadFile('my-digital-card.html', htmlStr, 'text/html;charset=utf-8');
    Utils.showToast('my-digital-card.html downloaded', 'success');
  }

  function downloadVcf() {
    const vcf = buildVcardString();
    const safeName = (cardData.fullName || 'contact').replace(/[^a-z0-9]/gi, '_').toLowerCase();
    Utils.downloadFile(`${safeName}.vcf`, vcf, 'text/vcard;charset=utf-8');
    Utils.showToast('Contact .vcf downloaded', 'success');
  }

  function renderVisitingCardView() {
    const container = document.getElementById('view-visiting-card');
    if (!container) return;

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <h5 class="fw-bold mb-0"><i class="bi bi-person-badge-fill text-primary me-2"></i>Digital Visiting Card Builder</h5>
          <small class="text-muted">Create an interactive visiting card with scannable vCard QR, 2x PNG export, and clickable HTML card.</small>
        </div>
        <div class="btn-group d-lg-none" role="group">
          <button type="button" class="btn btn-sm ${mobileTab === 'editor' ? 'btn-primary' : 'btn-outline-primary'}" id="vcMobEditorBtn">Editor</button>
          <button type="button" class="btn btn-sm ${mobileTab === 'preview' ? 'btn-primary' : 'btn-outline-primary'}" id="vcMobPreviewBtn">Live Preview</button>
        </div>
      </div>

      <div class="row g-3">
        <!-- Form Editor -->
        <div class="col-12 col-lg-6 ${mobileTab === 'editor' ? '' : 'd-none d-lg-block'}">
          <div class="spt-card p-3 p-md-4">
            <h6 class="fw-bold mb-3">Card Details</h6>
            <div class="row g-2">
              <div class="col-12">
                <label class="form-label small fw-semibold">Profile Photo / Logo</label>
                <div class="d-flex align-items-center gap-2">
                  <input type="file" class="form-control form-control-sm" id="vcPhotoInput" accept="image/*">
                  ${cardData.photoBase64 ? `<button type="button" class="btn btn-sm btn-outline-danger flex-shrink-0" id="vcClearPhotoBtn">Remove</button>` : ''}
                </div>
              </div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Full Name</label><input type="text" class="form-control form-control-sm vc-field" data-key="fullName" value="${Utils.escapeHtml(cardData.fullName)}" placeholder="Alex Morgan"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Job Title / Designation</label><input type="text" class="form-control form-control-sm vc-field" data-key="jobTitle" value="${Utils.escapeHtml(cardData.jobTitle)}" placeholder="Solution Architect"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Company Name</label><input type="text" class="form-control form-control-sm vc-field" data-key="companyName" value="${Utils.escapeHtml(cardData.companyName)}" placeholder="Vinnertech Solution"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Card Theme</label>
                <select class="form-select form-select-sm vc-field" data-key="theme">
                  ${THEMES.map((t) => `<option value="${t.id}" ${cardData.theme === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Mobile Number</label><input type="tel" class="form-control form-control-sm vc-field" data-key="mobile" value="${Utils.escapeHtml(cardData.mobile)}" placeholder="+91 98765 43210"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">WhatsApp Number</label><input type="tel" class="form-control form-control-sm vc-field" data-key="whatsapp" value="${Utils.escapeHtml(cardData.whatsapp)}" placeholder="+91 98765 43210"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Email Address</label><input type="email" class="form-control form-control-sm vc-field" data-key="email" value="${Utils.escapeHtml(cardData.email)}" placeholder="alex@vinnertech.com"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Website URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="website" value="${Utils.escapeHtml(cardData.website)}" placeholder="https://vinnertech.github.io/"></div>
              <div class="col-12"><label class="form-label small fw-semibold">LinkedIn / Instagram URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="socialUrl" value="${Utils.escapeHtml(cardData.socialUrl)}" placeholder="https://linkedin.com/in/username"></div>
              <div class="col-12"><label class="form-label small fw-semibold">Office Address</label><textarea class="form-control form-control-sm vc-field" data-key="officeAddress" rows="2" placeholder="Office address for Google Maps link...">${Utils.escapeHtml(cardData.officeAddress)}</textarea></div>
            </div>
          </div>
        </div>

        <!-- Live Preview & Actions -->
        <div class="col-12 col-lg-6 ${mobileTab === 'preview' ? '' : 'd-none d-lg-block'}">
          <div class="spt-card p-3 p-md-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h6 class="fw-bold mb-0">Live Card Preview</h6>
              <span class="badge bg-success-subtle text-success">Auto-saved Offline</span>
            </div>

            <div id="vcPreviewHost" class="mb-3"></div>

            <div class="d-grid gap-2">
              <button type="button" class="btn btn-primary" id="vcDownloadPngBtn"><i class="bi bi-image me-2"></i>Download as Image (PNG 2x)</button>
              <button type="button" class="btn btn-success" id="vcShareHtmlBtn"><i class="bi bi-share-fill me-2"></i>Download / Share Clickable HTML Card</button>
              <button type="button" class="btn btn-outline-primary" id="vcDownloadVcfBtn"><i class="bi bi-person-vcard me-2"></i>Save Contact (.vcf)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents(container);
    updateLivePreview();
  }

  function bindEvents(container) {
    container.querySelector('#vcMobEditorBtn')?.addEventListener('click', () => { mobileTab = 'editor'; renderVisitingCardView(); });
    container.querySelector('#vcMobPreviewBtn')?.addEventListener('click', () => { mobileTab = 'preview'; renderVisitingCardView(); });

    container.querySelectorAll('.vc-field').forEach((el) => {
      const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(eventName, () => {
        const key = el.getAttribute('data-key');
        cardData[key] = el.value;
        updateLivePreview();
        debouncedSave();
      });
    });

    container.querySelector('#vcPhotoInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) return Utils.showToast('Image too large (max 5 MB)', 'error');
      try {
        cardData.photoBase64 = await resizeImageToBase64(file, 240);
        await saveData();
        renderVisitingCardView();
        Utils.showToast('Photo saved to card', 'success');
      } catch (err) {
        Utils.showToast(err.message || 'Could not process image', 'error');
      }
    });

    container.querySelector('#vcClearPhotoBtn')?.addEventListener('click', async () => {
      cardData.photoBase64 = '';
      await saveData();
      renderVisitingCardView();
    });

    container.querySelector('#vcDownloadPngBtn')?.addEventListener('click', downloadPng);
    container.querySelector('#vcShareHtmlBtn')?.addEventListener('click', shareOrDownloadHtmlCard);
    container.querySelector('#vcDownloadVcfBtn')?.addEventListener('click', downloadVcf);
  }

  async function init() {
    await loadData();
  }

  return {
    init,
    reload: loadData,
    renderVisitingCardView,
    exportCardData,
    importCardData,
    buildVcardString
  };
})();
