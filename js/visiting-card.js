/**
 * VinnerTECH - Digital Visiting Card Builder & Multi-Card Manager
 * Business Category Auto-Theming, Saved Cards CRUD, vCard QR, 2x PNG, Clickable HTML & .VCF.
 */
window.SPT = window.SPT || {};

window.SPT.VisitingCard = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;
  const CARDS_LIST_KEY = 'digitalVisitingCards';
  const LEGACY_KEY = 'digitalVisitingCard';

  const BUSINESS_CATEGORIES = [
    { id: 'it-software', label: 'IT & Software', defaultTheme: 'dark-cyan' },
    { id: 'real-estate', label: 'Real Estate & Construction', defaultTheme: 'navy-yellow' },
    { id: 'finance-legal', label: 'Finance, CA & Legal', defaultTheme: 'carbon-gold' },
    { id: 'retail-shop', label: 'Retail, Shop & E-Commerce', defaultTheme: 'crimson-dark' },
    { id: 'healthcare', label: 'Healthcare & Medical', defaultTheme: 'teal-slate' },
    { id: 'creative-media', label: 'Creative, Media & Design', defaultTheme: 'violet-magenta' },
    { id: 'education', label: 'Education & Coaching', defaultTheme: 'indigo' },
    { id: 'hospitality', label: 'Hospitality, Food & Salon', defaultTheme: 'coral' },
    { id: 'manufacturing', label: 'Manufacturing & Industrial', defaultTheme: 'steel-orange' },
    { id: 'consulting', label: 'Consulting & Freelance', defaultTheme: 'emerald' }
  ];

  const THEMES = [
    { id: 'dark-cyan', label: 'Dark & Cyan Ribbon', css: 'linear-gradient(125deg, #111827 0%, #111827 58%, #0284c7 58.3%, #0ea5e9 72%, #1e293b 72.3%, #0f172a 100%)' },
    { id: 'navy-yellow', label: 'Navy & Amber Yellow', css: 'linear-gradient(112deg, #25233a 0%, #25233a 64%, #facc15 64.3%, #eab308 100%)' },
    { id: 'carbon-gold', label: 'Carbon & Royal Gold', css: 'linear-gradient(118deg, #111111 0%, #1c1917 70%, #ca8a04 70.3%, #facc15 80%, #171717 80.3%, #0a0a0a 100%)' },
    { id: 'crimson-dark', label: 'Crimson & Dark', css: 'linear-gradient(155deg, #991b1b 0%, #dc2626 38%, #18181b 38.4%, #0f172a 100%)' },
    { id: 'teal-slate', label: 'Teal & Dark Slate', css: 'linear-gradient(130deg, #0f172a 0%, #134e4a 60%, #14b8a6 60.3%, #0d9488 100%)' },
    { id: 'violet-magenta', label: 'Violet & Magenta', css: 'linear-gradient(135deg, #2e1065 0%, #6d28d9 55%, #db2777 100%)' },
    { id: 'indigo', label: 'Royal Indigo', css: 'linear-gradient(135deg, #312e81 0%, #4f46e5 55%, #0ea5e9 100%)' },
    { id: 'coral', label: 'Sunset Coral', css: 'linear-gradient(135deg, #881337 0%, #e11d48 55%, #f59e0b 100%)' },
    { id: 'steel-orange', label: 'Steel & Orange', css: 'linear-gradient(120deg, #1e293b 0%, #334155 66%, #ea580c 66.3%, #f97316 100%)' },
    { id: 'emerald', label: 'Emerald Slate', css: 'linear-gradient(135deg, #064e3b 0%, #059669 55%, #14b8a6 100%)' }
  ];

  function createEmptyCard(overrides = {}) {
    return {
      id: Utils.generateId('vcard'),
      cardTitle: 'My Business Card',
      businessCategory: 'it-software',
      theme: 'dark-cyan',
      photoBase64: '',
      fullName: '',
      jobTitle: '',
      companyName: '',
      mobile: '',
      whatsapp: '',
      email: '',
      website: '',
      socialUrl: '',
      instagramUrl: '',
      facebookUrl: '',
      youtubeUrl: '',
      officeAddress: '',
      aboutText: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...overrides
    };
  }

  let savedCards = [];
  let activeCardId = null;
  let cardData = createEmptyCard();
  let mobileTab = 'editor'; // 'editor' | 'preview'

  async function loadData() {
    const listRec = await DB.get(DB.STORES.APP_SETTINGS, CARDS_LIST_KEY);
    if (listRec && Array.isArray(listRec.value) && listRec.value.length > 0) {
      savedCards = listRec.value;
      activeCardId = savedCards[0].id;
      cardData = { ...createEmptyCard(), ...savedCards[0] };
      return;
    }

    // Migrate legacy single card if present
    const legacyRec = await DB.get(DB.STORES.APP_SETTINGS, LEGACY_KEY);
    if (legacyRec && legacyRec.value && typeof legacyRec.value === 'object') {
      const migrated = createEmptyCard({
        ...legacyRec.value,
        cardTitle: legacyRec.value.companyName || legacyRec.value.fullName || 'My Business Card'
      });
      savedCards = [migrated];
      activeCardId = migrated.id;
      cardData = { ...migrated };
      await persistCards();
      return;
    }

    savedCards = [];
    activeCardId = null;
    cardData = createEmptyCard();
  }

  async function persistCards() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: CARDS_LIST_KEY, value: savedCards });
    await DB.put(DB.STORES.APP_SETTINGS, { key: LEGACY_KEY, value: cardData });
  }

  async function saveCurrentCard(silent = true) {
    cardData.updatedAt = Date.now();
    if (!cardData.cardTitle.trim()) {
      cardData.cardTitle = cardData.companyName.trim() || cardData.fullName.trim() || 'My Business Card';
    }
    const idx = savedCards.findIndex((c) => c.id === cardData.id);
    if (idx !== -1) {
      savedCards[idx] = { ...cardData };
    } else {
      savedCards.unshift({ ...cardData });
      activeCardId = cardData.id;
    }
    await persistCards();
    if (!silent) {
      Utils.showToast(`Saved "${cardData.cardTitle}"`, 'success');
      renderVisitingCardView();
    }
  }

  const debouncedSave = Utils.debounce(() => {
    if (activeCardId) saveCurrentCard(true);
  }, 400);

  function exportCardData() {
    return { activeCard: { ...cardData }, savedCards: [...savedCards] };
  }

  async function importCardData(imported) {
    if (!imported || typeof imported !== 'object') return false;
    if (Array.isArray(imported.savedCards) && imported.savedCards.length > 0) {
      savedCards = imported.savedCards.map((c) => createEmptyCard(c));
      activeCardId = savedCards[0].id;
      cardData = { ...savedCards[0] };
    } else {
      const single = createEmptyCard(imported.activeCard || imported);
      savedCards.unshift(single);
      activeCardId = single.id;
      cardData = { ...single };
    }
    await persistCards();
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
    if (d.aboutText) lines.push(`NOTE:${esc(d.aboutText)}`);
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
          width: 86,
          height: 86,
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
    if (canvas) { try { return canvas.toDataURL('image/png'); } catch (_) {} }
    const img = qrBox.querySelector('img');
    return (img && img.src) ? img.src : '';
  }

  function renderCardPreviewHtml() {
    const d = cardData;
    const catObj = BUSINESS_CATEGORIES.find((c) => c.id === d.businessCategory) || BUSINESS_CATEGORIES[0];
    const company = d.companyName.trim() || 'YOUR COMPANY';
    const name = d.fullName.trim() || 'Your Name';
    const role = d.jobTitle.trim() || 'Your Position';
    const waDigits = (d.whatsapp || d.mobile || '').replace(/\D/g, '');
    const telHref = d.mobile ? `tel:${d.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = d.email && Utils.isValidEmail(d.email) ? `mailto:${d.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(d.website);
    const liUrl = Utils.normalizeUrl(d.socialUrl);
    const igUrl = Utils.normalizeUrl(d.instagramUrl);
    const fbUrl = Utils.normalizeUrl(d.facebookUrl);
    const ytUrl = Utils.normalizeUrl(d.youtubeUrl);
    const mapsUrl = d.officeAddress.trim()
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.officeAddress.trim())}`
      : '';

    const avatarHtml = d.photoBase64
      ? `<img src="${Utils.escapeHtml(d.photoBase64)}" alt="Logo" class="spt-vc-avatar">`
      : `<div class="spt-vc-avatar d-flex align-items-center justify-content-center fs-2 fw-bold">${Utils.escapeHtml(company.charAt(0).toUpperCase())}</div>`;

    const socialIcons = [
      liUrl ? `<a href="${Utils.escapeHtml(liUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-social-dot" style="background:#0a66c2;" title="LinkedIn"><i class="bi bi-linkedin"></i></a>` : '',
      igUrl ? `<a href="${Utils.escapeHtml(igUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-social-dot" style="background:#e1306c;" title="Instagram"><i class="bi bi-instagram"></i></a>` : '',
      fbUrl ? `<a href="${Utils.escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-social-dot" style="background:#1877f2;" title="Facebook"><i class="bi bi-facebook"></i></a>` : '',
      ytUrl ? `<a href="${Utils.escapeHtml(ytUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-social-dot" style="background:#ff0000;" title="YouTube"><i class="bi bi-youtube"></i></a>` : '',
      webUrl ? `<a href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-social-dot" style="background:#0ea5e9;" title="Website"><i class="bi bi-globe"></i></a>` : ''
    ].filter(Boolean).join('');

    return `
      <div id="vcCardPreview" class="spt-vc-card spt-vc-theme-${Utils.escapeHtml(d.theme || catObj.defaultTheme)}">
        <div class="d-flex align-items-start justify-content-between gap-2 mb-3">
          <div class="d-flex align-items-center gap-3 min-w-0">
            ${avatarHtml}
            <div class="min-w-0">
              <span class="badge bg-white bg-opacity-25 text-white mb-1" style="font-size:0.68rem;">${Utils.escapeHtml(catObj.label)}</span>
              <h5 class="fw-bold mb-0 text-uppercase text-truncate">${Utils.escapeHtml(company)}</h5>
              <div class="fw-semibold small text-truncate">${Utils.escapeHtml(name)}</div>
              <div class="small opacity-75 text-truncate">${Utils.escapeHtml(role)}</div>
            </div>
          </div>
          <div class="spt-vc-qr-wrap flex-shrink-0" id="vcQrBox" title="Scan to save vCard"></div>
        </div>

        <!-- Quick Pill Actions -->
        <div class="d-flex flex-wrap gap-2 mb-3">
          ${telHref ? `<a href="${Utils.escapeHtml(telHref)}" class="spt-vc-action-btn"><i class="bi bi-telephone-fill"></i>Call</a>` : ''}
          ${waDigits.length >= 7 ? `<a href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer" class="spt-vc-action-btn"><i class="bi bi-whatsapp"></i>WhatsApp</a>` : ''}
          ${mailHref ? `<a href="${Utils.escapeHtml(mailHref)}" class="spt-vc-action-btn"><i class="bi bi-envelope-fill"></i>Mail</a>` : ''}
          ${mapsUrl ? `<a href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="spt-vc-action-btn"><i class="bi bi-geo-alt-fill"></i>Maps</a>` : ''}
        </div>

        <!-- Contact Details with Circular Icons -->
        <div class="d-flex flex-column gap-2 small mb-3">
          ${d.mobile ? `<div class="d-flex align-items-center gap-2"><span class="spt-vc-icon-circle"><i class="bi bi-telephone-fill"></i></span><span>${Utils.escapeHtml(d.mobile)}</span></div>` : ''}
          ${d.email ? `<div class="d-flex align-items-center gap-2"><span class="spt-vc-icon-circle"><i class="bi bi-envelope-fill"></i></span><span class="text-truncate">${Utils.escapeHtml(d.email)}</span></div>` : ''}
          ${d.officeAddress ? `<div class="d-flex align-items-center gap-2"><span class="spt-vc-icon-circle"><i class="bi bi-geo-alt-fill"></i></span><span>${Utils.escapeHtml(d.officeAddress)}</span></div>` : ''}
          ${webUrl ? `<div class="d-flex align-items-center gap-2"><span class="spt-vc-icon-circle"><i class="bi bi-globe"></i></span><span class="text-truncate">${Utils.escapeHtml(webUrl)}</span></div>` : ''}
          ${d.aboutText ? `<div class="mt-1 p-2 rounded-3 bg-white bg-opacity-10 small">${Utils.escapeHtml(d.aboutText)}</div>` : ''}
        </div>

        ${socialIcons ? `<div class="d-flex flex-wrap justify-content-center gap-2 pt-2 border-top border-white border-opacity-25">${socialIcons}</div>` : ''}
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
      a.download = `${(cardData.cardTitle || 'visiting-card').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      Utils.showToast('Visiting card PNG downloaded (2x HD)', 'success');
    } catch (err) {
      Utils.showToast(`Could not export PNG: ${err?.message || 'Error'}`, 'error');
    }
  }

  function buildSelfContainedHtmlCard() {
    const d = cardData;
    const catObj = BUSINESS_CATEGORIES.find((c) => c.id === d.businessCategory) || BUSINESS_CATEGORIES[0];
    const themeObj = THEMES.find((t) => t.id === (d.theme || catObj.defaultTheme)) || THEMES[0];
    const company = d.companyName.trim() || 'Digital Visiting Card';
    const name = d.fullName.trim() || 'Contact';
    const role = d.jobTitle.trim();
    const waDigits = (d.whatsapp || d.mobile || '').replace(/\D/g, '');
    const telHref = d.mobile ? `tel:${d.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = d.email && Utils.isValidEmail(d.email) ? `mailto:${d.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(d.website);
    const liUrl = Utils.normalizeUrl(d.socialUrl);
    const igUrl = Utils.normalizeUrl(d.instagramUrl);
    const fbUrl = Utils.normalizeUrl(d.facebookUrl);
    const ytUrl = Utils.normalizeUrl(d.youtubeUrl);
    const mapsUrl = d.officeAddress.trim()
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.officeAddress.trim())}`
      : '';
    const qrDataUrl = getQrDataUrl();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${Utils.escapeHtml(company)} — ${Utils.escapeHtml(name)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #0f172a; }
    .card { width: 100%; max-width: 460px; border-radius: 22px; padding: 26px; color: #fff; background: ${themeObj.css}; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 18px; }
    .profile { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .avatar { width: 74px; height: 74px; border-radius: 16px; object-fit: cover; border: 3px solid rgba(255,255,255,0.35); background: rgba(255,255,255,0.15); display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 700; flex-shrink: 0; }
    .cat { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 99px; background: rgba(255,255,255,0.22); margin-bottom: 4px; }
    h1 { margin: 0 0 2px; font-size: 19px; text-transform: uppercase; }
    .name { font-size: 15px; font-weight: 600; }
    .role { font-size: 13px; opacity: 0.85; }
    .qr { background: #fff; padding: 6px; border-radius: 10px; flex-shrink: 0; }
    .qr img { display: block; width: 82px; height: 82px; }
    .info { font-size: 14px; line-height: 1.65; margin-bottom: 16px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.25); }
    .btn { display: inline-block; padding: 8px 13px; border-radius: 10px; background: rgba(255,255,255,0.18); color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; border: 1px solid rgba(255,255,255,0.25); }
    .foot { margin-top: 14px; font-size: 11px; opacity: 0.7; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div class="profile">
        ${d.photoBase64 ? `<img class="avatar" src="${Utils.escapeHtml(d.photoBase64)}" alt="Photo">` : `<div class="avatar">${Utils.escapeHtml(company.charAt(0).toUpperCase())}</div>`}
        <div>
          <span class="cat">${Utils.escapeHtml(catObj.label)}</span>
          <h1>${Utils.escapeHtml(company)}</h1>
          <div class="name">${Utils.escapeHtml(name)}</div>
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
      ${d.aboutText ? `<div style="margin-top:8px;opacity:0.9;">${Utils.escapeHtml(d.aboutText)}</div>` : ''}
    </div>
    <div class="actions">
      ${telHref ? `<a class="btn" href="${Utils.escapeHtml(telHref)}">Call</a>` : ''}
      ${waDigits.length >= 7 ? `<a class="btn" href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
      ${mailHref ? `<a class="btn" href="${Utils.escapeHtml(mailHref)}">Mail</a>` : ''}
      ${mapsUrl ? `<a class="btn" href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">Maps</a>` : ''}
      ${webUrl ? `<a class="btn" href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer">Website</a>` : ''}
      ${liUrl ? `<a class="btn" href="${Utils.escapeHtml(liUrl)}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ''}
      ${igUrl ? `<a class="btn" href="${Utils.escapeHtml(igUrl)}" target="_blank" rel="noopener noreferrer">Instagram</a>` : ''}
      ${fbUrl ? `<a class="btn" href="${Utils.escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer">Facebook</a>` : ''}
      ${ytUrl ? `<a class="btn" href="${Utils.escapeHtml(ytUrl)}" target="_blank" rel="noopener noreferrer">YouTube</a>` : ''}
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
          title: `${cardData.companyName || cardData.fullName || 'My'} Digital Visiting Card`,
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
    const safeName = (cardData.fullName || cardData.companyName || 'contact').replace(/[^a-z0-9]/gi, '_').toLowerCase();
    Utils.downloadFile(`${safeName}.vcf`, vcf, 'text/vcard;charset=utf-8');
    Utils.showToast('Contact .vcf downloaded', 'success');
  }

  function renderVisitingCardView() {
    const container = document.getElementById('view-visiting-card');
    if (!container) return;

    container.innerHTML = `
      <!-- Saved Cards Bar -->
      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-5">
            <div class="input-group input-group-sm">
              <span class="input-group-text fw-semibold">Saved Cards (${savedCards.length})</span>
              <select class="form-select" id="vcSavedSelect">
                ${savedCards.length === 0 ? '<option value="">Unsaved Draft</option>' : savedCards.map((c) => `<option value="${c.id}" ${c.id === activeCardId ? 'selected' : ''}>${Utils.escapeHtml(c.cardTitle || c.companyName || c.fullName || 'Untitled Card')}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="col-12 col-md-7 d-flex flex-wrap gap-1 justify-content-md-end">
            <button type="button" class="btn btn-sm btn-success" id="vcSaveCardBtn"><i class="bi bi-bookmark-check me-1"></i>${activeCardId ? 'Update Saved Card' : 'Save Card'}</button>
            <button type="button" class="btn btn-sm btn-primary" id="vcNewCardBtn"><i class="bi bi-plus-lg me-1"></i>New Card</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="vcDupCardBtn" ${!activeCardId ? 'disabled' : ''} title="Duplicate"><i class="bi bi-files"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger" id="vcDelCardBtn" ${!activeCardId ? 'disabled' : ''} title="Delete Saved Card"><i class="bi bi-trash"></i></button>
            <div class="btn-group d-lg-none ms-auto" role="group">
              <button type="button" class="btn btn-sm ${mobileTab === 'editor' ? 'btn-primary' : 'btn-outline-primary'}" id="vcMobEditorBtn">Editor</button>
              <button type="button" class="btn btn-sm ${mobileTab === 'preview' ? 'btn-primary' : 'btn-outline-primary'}" id="vcMobPreviewBtn">Preview</button>
            </div>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <!-- Form Editor -->
        <div class="col-12 col-lg-6 ${mobileTab === 'editor' ? '' : 'd-none d-lg-block'}">
          <div class="spt-card p-3 p-md-4">
            <h6 class="fw-bold mb-3">Card Profile &amp; Business Category</h6>
            <div class="row g-2">
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Card Label (for saving)</label>
                <input type="text" class="form-control form-control-sm vc-field" data-key="cardTitle" value="${Utils.escapeHtml(cardData.cardTitle)}" placeholder="e.g., Main Office Card">
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Business Category (Auto-Theme)</label>
                <select class="form-select form-select-sm" id="vcCategorySelect">
                  ${BUSINESS_CATEGORIES.map((c) => `<option value="${c.id}" ${cardData.businessCategory === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Card Theme (Auto or Custom)</label>
                <select class="form-select form-select-sm vc-field" id="vcThemeSelect" data-key="theme">
                  ${THEMES.map((t) => `<option value="${t.id}" ${cardData.theme === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Profile Photo / Logo</label>
                <div class="d-flex align-items-center gap-1">
                  <input type="file" class="form-control form-control-sm" id="vcPhotoInput" accept="image/*">
                  ${cardData.photoBase64 ? `<button type="button" class="btn btn-sm btn-outline-danger flex-shrink-0" id="vcClearPhotoBtn"><i class="bi bi-x"></i></button>` : ''}
                </div>
              </div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Company Name</label><input type="text" class="form-control form-control-sm vc-field" data-key="companyName" value="${Utils.escapeHtml(cardData.companyName)}" placeholder="Vinnertech Solution"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Full Name</label><input type="text" class="form-control form-control-sm vc-field" data-key="fullName" value="${Utils.escapeHtml(cardData.fullName)}" placeholder="Alex Morgan"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Job Title / Designation</label><input type="text" class="form-control form-control-sm vc-field" data-key="jobTitle" value="${Utils.escapeHtml(cardData.jobTitle)}" placeholder="Solution Architect"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Mobile Number</label><input type="tel" class="form-control form-control-sm vc-field" data-key="mobile" value="${Utils.escapeHtml(cardData.mobile)}" placeholder="+91 98765 43210"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">WhatsApp Number</label><input type="tel" class="form-control form-control-sm vc-field" data-key="whatsapp" value="${Utils.escapeHtml(cardData.whatsapp)}" placeholder="+91 98765 43210"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Email Address</label><input type="email" class="form-control form-control-sm vc-field" data-key="email" value="${Utils.escapeHtml(cardData.email)}" placeholder="alex@vinnertech.com"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Website URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="website" value="${Utils.escapeHtml(cardData.website)}" placeholder="https://vinnertech.github.io/"></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">LinkedIn URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="socialUrl" value="${Utils.escapeHtml(cardData.socialUrl)}" placeholder="https://linkedin.com/in/..."></div>
              <div class="col-md-4"><label class="form-label small fw-semibold">Instagram URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="instagramUrl" value="${Utils.escapeHtml(cardData.instagramUrl)}" placeholder="https://instagram.com/..."></div>
              <div class="col-md-4"><label class="form-label small fw-semibold">Facebook URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="facebookUrl" value="${Utils.escapeHtml(cardData.facebookUrl)}" placeholder="https://facebook.com/..."></div>
              <div class="col-md-4"><label class="form-label small fw-semibold">YouTube URL</label><input type="url" class="form-control form-control-sm vc-field" data-key="youtubeUrl" value="${Utils.escapeHtml(cardData.youtubeUrl)}" placeholder="https://youtube.com/..."></div>
              <div class="col-12"><label class="form-label small fw-semibold">Office Address</label><input type="text" class="form-control form-control-sm vc-field" data-key="officeAddress" value="${Utils.escapeHtml(cardData.officeAddress)}" placeholder="Address for Google Maps link..."></div>
              <div class="col-12"><label class="form-label small fw-semibold">Short About / Tagline (optional)</label><input type="text" class="form-control form-control-sm vc-field" data-key="aboutText" value="${Utils.escapeHtml(cardData.aboutText)}" placeholder="Services or tagline..."></div>
            </div>
          </div>
        </div>

        <!-- Live Preview & Quick WhatsApp Share -->
        <div class="col-12 col-lg-6 ${mobileTab === 'preview' ? '' : 'd-none d-lg-block'}">
          <div class="spt-card p-3 p-md-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h6 class="fw-bold mb-0">Live Card Preview</h6>
              <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(BUSINESS_CATEGORIES.find((c) => c.id === cardData.businessCategory)?.label || 'Business')}</span>
            </div>

            <div id="vcPreviewHost" class="mb-3"></div>

            <!-- Quick WhatsApp Send Bar (matching reference cards) -->
            <div class="input-group input-group-sm mb-3">
              <span class="input-group-text">WhatsApp To</span>
              <input type="tel" class="form-control" id="vcQuickWaPhone" placeholder="+919876543210">
              <button class="btn btn-whatsapp" type="button" id="vcQuickWaSendBtn"><i class="bi bi-whatsapp me-1"></i>Share</button>
            </div>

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

    container.querySelector('#vcSavedSelect')?.addEventListener('change', (e) => {
      const id = e.target.value;
      const found = savedCards.find((c) => c.id === id);
      if (found) {
        activeCardId = found.id;
        cardData = { ...createEmptyCard(), ...found };
        renderVisitingCardView();
      }
    });

    container.querySelector('#vcSaveCardBtn')?.addEventListener('click', () => saveCurrentCard(false));

    container.querySelector('#vcNewCardBtn')?.addEventListener('click', () => {
      activeCardId = null;
      cardData = createEmptyCard({ cardTitle: `Card ${savedCards.length + 1}` });
      renderVisitingCardView();
      Utils.showToast('Started new visiting card — fill details and click Save Card', 'info');
    });

    container.querySelector('#vcDupCardBtn')?.addEventListener('click', async () => {
      const copy = createEmptyCard({ ...cardData, id: Utils.generateId('vcard'), cardTitle: `${cardData.cardTitle} (Copy)` });
      savedCards.unshift(copy);
      activeCardId = copy.id;
      cardData = { ...copy };
      await persistCards();
      renderVisitingCardView();
      Utils.showToast('Card duplicated', 'success');
    });

    container.querySelector('#vcDelCardBtn')?.addEventListener('click', async () => {
      if (!activeCardId) return;
      const ok = await Utils.confirmDialog({ title: 'Delete Visiting Card', message: `Delete "${cardData.cardTitle}"?`, confirmText: 'Delete' });
      if (!ok) return;
      savedCards = savedCards.filter((c) => c.id !== activeCardId);
      if (savedCards.length > 0) {
        activeCardId = savedCards[0].id;
        cardData = { ...savedCards[0] };
      } else {
        activeCardId = null;
        cardData = createEmptyCard();
      }
      await persistCards();
      renderVisitingCardView();
      Utils.showToast('Card deleted', 'success');
    });

    // Auto-apply theme when Business Category changes
    container.querySelector('#vcCategorySelect')?.addEventListener('change', (e) => {
      const catId = e.target.value;
      cardData.businessCategory = catId;
      const catObj = BUSINESS_CATEGORIES.find((c) => c.id === catId);
      if (catObj) {
        cardData.theme = catObj.defaultTheme;
        const themeSel = container.querySelector('#vcThemeSelect');
        if (themeSel) themeSel.value = catObj.defaultTheme;
      }
      updateLivePreview();
      debouncedSave();
    });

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
        if (activeCardId) await saveCurrentCard(true);
        renderVisitingCardView();
        Utils.showToast('Logo/Photo updated', 'success');
      } catch (err) {
        Utils.showToast(err.message || 'Could not process image', 'error');
      }
    });

    container.querySelector('#vcClearPhotoBtn')?.addEventListener('click', async () => {
      cardData.photoBase64 = '';
      if (activeCardId) await saveCurrentCard(true);
      renderVisitingCardView();
    });

    container.querySelector('#vcQuickWaSendBtn')?.addEventListener('click', () => {
      const raw = container.querySelector('#vcQuickWaPhone')?.value.trim() || '';
      const digits = raw.replace(/\D/g, '');
      if (digits.length < 7) return Utils.showToast('Enter a valid phone number with country code', 'error');
      const msg = [
        `*${cardData.companyName || 'Digital Visiting Card'}*`,
        cardData.fullName ? `${cardData.fullName}${cardData.jobTitle ? ' — ' + cardData.jobTitle : ''}` : '',
        cardData.mobile ? `📞 ${cardData.mobile}` : '',
        cardData.email ? `✉️ ${cardData.email}` : '',
        cardData.website ? `🌐 ${cardData.website}` : '',
        cardData.officeAddress ? `📍 ${cardData.officeAddress}` : ''
      ].filter(Boolean).join('\n');
      window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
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
    buildVcardString,
    BUSINESS_CATEGORIES
  };
})();
