/**
 * VinnerTECH - Digital Visiting Card PNG (2x) & Self-Contained HTML Exporter
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardExport = (() => {
  'use strict';

  const { Utils, DigitalCardQR } = window.SPT;

  async function capturePngBlob(cardEl) {
    if (!cardEl) throw new Error('Card preview element not found');
    if (typeof window.html2canvas !== 'function') {
      throw new Error('html2canvas library is unavailable offline');
    }
    const canvas = await window.html2canvas(cardEl, { scale: 2, useCORS: true, backgroundColor: null });
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to render PNG'));
      }, 'image/png');
    });
  }

  async function downloadPng(cardEl) {
    try {
      const blob = await capturePngBlob(cardEl);
      Utils.downloadFile('visiting-card.png', blob, 'image/png');
      Utils.showToast('visiting-card.png downloaded (2x HD)', 'success');
    } catch (err) {
      Utils.showToast(err.message || 'PNG export failed', 'warning');
    }
  }

  function buildStandaloneHtml(card, categoryLabel, gradientCss, qrDataUrl) {
    const company = card.companyName || 'Digital Visiting Card';
    const name = card.fullName || 'Contact';
    const role = card.jobTitle || '';
    const waDigits = (card.whatsapp || card.mobile || '').replace(/\D/g, '');
    const telHref = card.mobile ? `tel:${card.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = card.email && Utils.isValidEmail(card.email) ? `mailto:${card.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(card.website);
    const mapsUrl = Utils.normalizeUrl(card.mapsUrl) || (
      (card.officeAddress || card.businessAddress || '').trim()
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((card.officeAddress || card.businessAddress).trim())}`
        : ''
    );
    const socials = [
      { label: 'LinkedIn', url: Utils.normalizeUrl(card.linkedinUrl) },
      { label: 'Instagram', url: Utils.normalizeUrl(card.instagramUrl) },
      { label: 'Facebook', url: Utils.normalizeUrl(card.facebookUrl) },
      { label: 'YouTube', url: Utils.normalizeUrl(card.youtubeUrl) },
      { label: 'X / Twitter', url: Utils.normalizeUrl(card.twitterUrl) },
      { label: 'Pinterest', url: Utils.normalizeUrl(card.pinterestUrl) },
      { label: 'More', url: Utils.normalizeUrl(card.otherSocialUrl) }
    ].filter((s) => Boolean(s.url));

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${Utils.escapeHtml(company)} — ${Utils.escapeHtml(name)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; font-family: ${card.fontFamily || 'system-ui, -apple-system, sans-serif'}; background: #0b1120; }
    .card { width: 100%; max-width: 460px; border-radius: 22px; padding: 26px; color: #fff; background: ${gradientCss}; box-shadow: 0 22px 50px rgba(0,0,0,0.45); position: relative; overflow: hidden; }
    .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .logo { width: 66px; height: 66px; border-radius: 14px; object-fit: cover; background: rgba(255,255,255,0.92); padding: 3px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 22px; color: #0f172a; }
    .avatar { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; border: 2px solid rgba(255,255,255,0.5); flex-shrink: 0; }
    .cat { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 99px; background: rgba(255,255,255,0.22); margin-bottom: 4px; }
    h1 { margin: 0 0 2px; font-size: 19px; text-transform: uppercase; }
    .name { font-size: 15px; font-weight: 700; }
    .role { font-size: 13px; opacity: 0.85; }
    .qr { background: #fff; padding: 6px; border-radius: 10px; flex-shrink: 0; }
    .qr img { display: block; width: 82px; height: 82px; }
    .info { font-size: 14px; line-height: 1.65; margin-bottom: 16px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.25); }
    .btn { display: inline-block; padding: 8px 13px; border-radius: 10px; background: rgba(255,255,255,0.18); color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; border: 1px solid rgba(255,255,255,0.25); }
    .foot { margin-top: 14px; font-size: 11px; opacity: 0.72; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div class="brand">
        ${card.companyLogoBase64 ? `<img class="logo" src="${Utils.escapeHtml(card.companyLogoBase64)}" alt="Logo">` : `<div class="logo">${Utils.escapeHtml(company.charAt(0).toUpperCase())}</div>`}
        ${card.profilePhotoBase64 ? `<img class="avatar" src="${Utils.escapeHtml(card.profilePhotoBase64)}" alt="Photo">` : ''}
        <div>
          <span class="cat">${Utils.escapeHtml(categoryLabel)}</span>
          <h1>${Utils.escapeHtml(company)}</h1>
          <div class="name">${Utils.escapeHtml(name)}</div>
          ${role ? `<div class="role">${Utils.escapeHtml(role)}</div>` : ''}
        </div>
      </div>
      ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="vCard QR"></div>` : ''}
    </div>
    <div class="info">
      ${card.shortBio ? `<div style="margin-bottom:8px;opacity:0.92;">${Utils.escapeHtml(card.shortBio)}</div>` : ''}
      ${card.mobile ? `<div>📞 ${Utils.escapeHtml(card.mobile)}</div>` : ''}
      ${card.altPhone ? `<div>☎️ ${Utils.escapeHtml(card.altPhone)}</div>` : ''}
      ${card.email ? `<div>✉️ ${Utils.escapeHtml(card.email)}</div>` : ''}
      ${webUrl ? `<div>🌐 ${Utils.escapeHtml(webUrl)}</div>` : ''}
      ${(card.officeAddress || card.businessAddress) ? `<div>📍 ${Utils.escapeHtml(card.officeAddress || card.businessAddress)}</div>` : ''}
    </div>
    <div class="actions">
      ${telHref ? `<a class="btn" href="${Utils.escapeHtml(telHref)}">Call</a>` : ''}
      ${waDigits.length >= 7 ? `<a class="btn" href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
      ${mailHref ? `<a class="btn" href="${Utils.escapeHtml(mailHref)}">Email</a>` : ''}
      ${webUrl ? `<a class="btn" href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer">Website</a>` : ''}
      ${mapsUrl ? `<a class="btn" href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">Maps</a>` : ''}
      ${socials.map((s) => `<a class="btn" href="${Utils.escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(s.label)}</a>`).join('')}
    </div>
    <div class="foot">Created with VinnerTECH Digital Visiting Card</div>
  </div>
</body>
</html>`;
  }

  return {
    capturePngBlob,
    downloadPng,
    buildStandaloneHtml
  };
})();
