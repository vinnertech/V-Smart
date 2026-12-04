/**
 * VinnerTECH - Digital Visiting Card PNG (2x) & Self-Contained HTML Exporter
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardExport = (() => {
  'use strict';

  const { Utils } = window.SPT;

  /**
   * Captures the visiting card preview at 2x resolution without cropping any text,
   * QR code, or social icons, and WITHOUT including any bottom navigation bar.
   */
  async function capturePngBlob(cardEl) {
    if (!cardEl) throw new Error('Card preview element not found');
    if (typeof window.html2canvas !== 'function') {
      throw new Error('html2canvas library is unavailable offline');
    }

    const wrapper = document.createElement('div');
    wrapper.style.position = 'absolute';
    wrapper.style.left = '-9999px';
    wrapper.style.top = '0';
    wrapper.style.width = '480px';
    wrapper.style.padding = '16px';
    wrapper.style.background = 'transparent';
    wrapper.style.zIndex = '-1';

    const clone = cardEl.cloneNode(true);
    clone.style.width = '100%';
    clone.style.maxWidth = 'none';

    const canvasBox = clone.querySelector('.dvc-card-canvas');
    if (canvasBox) {
      canvasBox.style.height = 'auto';
      canvasBox.style.minHeight = '0';
      canvasBox.style.overflow = 'visible';
    }

    // Remove backdrop-filter which html2canvas does not render cleanly
    clone.querySelectorAll('.dvc-action-pill').forEach((p) => {
      p.style.backdropFilter = 'none';
      p.style.webkitBackdropFilter = 'none';
    });

    // Convert QR <canvas> in original into an <img> inside clone
    const origCanvas = cardEl.querySelector('canvas');
    const cloneQrBox = clone.querySelector('.dvc-qr-box');
    if (origCanvas && cloneQrBox) {
      try {
        const qrImg = document.createElement('img');
        qrImg.src = origCanvas.toDataURL('image/png');
        qrImg.style.width = '86px';
        qrImg.style.height = '86px';
        qrImg.style.display = 'block';
        cloneQrBox.innerHTML = '';
        cloneQrBox.appendChild(qrImg);
      } catch (_) {}
    }

    // Ensure no text-truncate classes clip text
    clone.querySelectorAll('.text-truncate').forEach((el) => {
      el.classList.remove('text-truncate');
      el.style.whiteSpace = 'normal';
      el.style.overflow = 'visible';
      el.style.wordBreak = 'break-word';
    });

    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);

    // Wait for layout & images to settle
    await new Promise((r) => setTimeout(r, 80));

    try {
      const rect = wrapper.getBoundingClientRect();
      const fullH = Math.ceil(Math.max(rect.height, wrapper.scrollHeight));
      const canvas = await window.html2canvas(wrapper, {
        scale: 2,
        useCORS: true,
        backgroundColor: null,
        width: 480,
        height: fullH,
        windowWidth: 480,
        windowHeight: fullH,
        scrollX: 0,
        scrollY: 0
      });
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to render PNG'));
        }, 'image/png');
      });
    } finally {
      wrapper.remove();
    }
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

  /**
   * Generates a self-contained clickable HTML visiting card with the reference-style
   * sticky Bottom Navigation Bar (Home, About Us, Services, Contact, Save VCF).
   */
  function buildStandaloneHtml(card, categoryLabel, gradientCss, qrDataUrl) {
    const company = card.companyName || 'Digital Visiting Card';
    const name = card.fullName || 'Contact';
    const role = card.jobTitle || '';
    const waDigits = (card.whatsapp || card.mobile || '').replace(/\D/g, '');
    const telHref = card.mobile ? `tel:${card.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = card.email && Utils.isValidEmail(card.email) ? `mailto:${card.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(card.website);
    const addr = card.officeAddress || card.businessAddress || '';
    const mapsUrl = Utils.normalizeUrl(card.mapsUrl) || (
      addr.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr.trim())}` : ''
    );
    const logoStyle = card.logoStyle || 'square';
    const logoCls = logoStyle === 'circle' ? 'logo logo-circle' : (logoStyle === 'rectangle' ? 'logo logo-rect' : 'logo');

    const socials = [
      { label: 'LinkedIn', url: Utils.normalizeUrl(card.linkedinUrl), bg: '#0a66c2', txt: 'in' },
      { label: 'Instagram', url: Utils.normalizeUrl(card.instagramUrl), bg: '#e1306c', txt: 'IG' },
      { label: 'Facebook', url: Utils.normalizeUrl(card.facebookUrl), bg: '#1877f2', txt: 'f' },
      { label: 'YouTube', url: Utils.normalizeUrl(card.youtubeUrl), bg: '#ff0000', txt: 'YT' },
      { label: 'X / Twitter', url: Utils.normalizeUrl(card.twitterUrl), bg: '#000000', txt: 'X' },
      { label: 'Pinterest', url: Utils.normalizeUrl(card.pinterestUrl), bg: '#bd081c', txt: 'P' },
      { label: 'Website', url: webUrl, bg: '#0ea5e9', txt: 'Web' }
    ].filter((s) => Boolean(s.url));

    const vcardLines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${name}`,
      company ? `ORG:${company}` : '',
      role ? `TITLE:${role}` : '',
      card.mobile ? `TEL;TYPE=CELL:${card.mobile}` : '',
      card.email ? `EMAIL:${card.email}` : '',
      webUrl ? `URL:${webUrl}` : '',
      addr ? `ADR:;;${addr};;;;` : '',
      'END:VCARD'
    ].filter(Boolean).join('\\r\\n');

    const logoHtml = logoStyle === 'none'
      ? ''
      : (card.companyLogoBase64
        ? `<img class="${logoCls}" src="${Utils.escapeHtml(card.companyLogoBase64)}" alt="Logo">`
        : `<div class="${logoCls}">${Utils.escapeHtml(company.charAt(0).toUpperCase())}</div>`);

    const avatarHtml = card.profilePhotoBase64
      ? `<img class="avatar" src="${Utils.escapeHtml(card.profilePhotoBase64)}" alt="Photo">`
      : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${Utils.escapeHtml(company)} — ${Utils.escapeHtml(name)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px 16px 86px; min-height: 100vh; display: flex; flex-direction: column; align-items: center; font-family: ${card.fontFamily || 'system-ui, -apple-system, sans-serif'}; background: #0b1120; color: #f8fafc; }
    .wrap { width: 100%; max-width: 460px; display: flex; flex-direction: column; gap: 14px; }
    .card { border-radius: 22px; padding: 24px; color: #fff; background: ${gradientCss}; box-shadow: 0 20px 50px rgba(0,0,0,0.45); position: relative; word-wrap: break-word; overflow-wrap: anywhere; }
    .top-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
    .media { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .logo { width: 64px; height: 64px; border-radius: 14px; object-fit: contain; background: rgba(255,255,255,0.95); padding: 4px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 22px; color: #0f172a; }
    .logo-circle { border-radius: 50%; }
    .logo-rect { width: 124px; height: 54px; border-radius: 10px; }
    .avatar { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; border: 3px solid rgba(255,255,255,0.65); flex-shrink: 0; }
    .qr { background: #fff; padding: 6px; border-radius: 10px; flex-shrink: 0; }
    .qr img { display: block; width: 82px; height: 82px; }
    .cat { display: inline-block; font-size: 11px; padding: 3px 9px; border-radius: 99px; background: rgba(255,255,255,0.22); margin-bottom: 6px; }
    h1 { margin: 0 0 3px; font-size: 20px; text-transform: uppercase; line-height: 1.25; }
    .name { font-size: 15px; font-weight: 700; }
    .role { font-size: 13px; opacity: 0.88; margin-bottom: 14px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
    .btn { display: inline-flex; align-items: center; gap: 5px; padding: 8px 13px; border-radius: 999px; background: rgba(255,255,255,0.18); color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; border: 1px solid rgba(255,255,255,0.28); cursor: pointer; }
    .info { font-size: 14px; line-height: 1.7; margin-bottom: 14px; }
    .wa-box { display: flex; gap: 6px; margin-bottom: 14px; }
    .wa-box input { flex: 1; min-width: 0; padding: 8px 10px; border-radius: 8px; border: none; font-size: 13px; }
    .wa-box button { padding: 8px 14px; border-radius: 8px; border: none; background: #16a34a; color: #fff; font-weight: 700; cursor: pointer; }
    .socials { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.25); }
    .sdot { width: 34px; height: 34px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: #fff; text-decoration: none; font-size: 12px; font-weight: 700; }
    .section-card { background: #131c31; border: 1px solid #253351; border-radius: 16px; padding: 16px; }
    .section-card h2 { margin: 0 0 8px; font-size: 16px; color: #60a5fa; }
    .section-card p { margin: 0; font-size: 14px; line-height: 1.6; color: #cbd5e1; }
    .bottom-nav { position: fixed; bottom: 0; left: 0; right: 0; height: 64px; background: #ffffff; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-around; align-items: center; z-index: 999; box-shadow: 0 -4px 16px rgba(0,0,0,0.18); }
    .bottom-nav a, .bottom-nav button { flex: 1; background: none; border: none; color: #334155; text-decoration: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; font-weight: 600; cursor: pointer; padding: 6px 2px; }
    .bottom-nav a:hover, .bottom-nav button:hover { color: #4f46e5; }
  </style>
</head>
<body>
  <div class="wrap">
    <section id="sec-home" class="card">
      <div class="top-row">
        <div class="media">
          ${logoHtml}
          ${avatarHtml}
        </div>
        ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="vCard QR"></div>` : ''}
      </div>
      <span class="cat">${Utils.escapeHtml(categoryLabel)}</span>
      <h1>${Utils.escapeHtml(company)}</h1>
      <div class="name">${Utils.escapeHtml(name)}</div>
      ${role ? `<div class="role">${Utils.escapeHtml(role)}</div>` : '<div style="margin-bottom:12px;"></div>'}
      <div class="actions">
        ${telHref ? `<a class="btn" href="${Utils.escapeHtml(telHref)}">📞 Call</a>` : ''}
        ${waDigits.length >= 7 ? `<a class="btn" href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>` : ''}
        ${mailHref ? `<a class="btn" href="${Utils.escapeHtml(mailHref)}">✉️ Mail</a>` : ''}
        ${mapsUrl ? `<a class="btn" href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">📍 Maps</a>` : ''}
      </div>
      <div class="info">
        ${card.mobile ? `<div>📞 ${Utils.escapeHtml(card.mobile)}${card.altPhone ? ' / ' + Utils.escapeHtml(card.altPhone) : ''}</div>` : ''}
        ${card.email ? `<div>✉️ ${Utils.escapeHtml(card.email)}</div>` : ''}
        ${webUrl ? `<div>🌐 ${Utils.escapeHtml(webUrl)}</div>` : ''}
        ${addr ? `<div>📍 ${Utils.escapeHtml(addr)}</div>` : ''}
      </div>
      <div class="wa-box">
        <input type="tel" id="waTarget" placeholder="Enter WhatsApp number (+91...)">
        <button type="button" onclick="shareOnWa()">Share</button>
      </div>
      ${socials.length ? `<div class="socials">${socials.map((s) => `<a class="sdot" style="background:${s.bg};" href="${Utils.escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${Utils.escapeHtml(s.label)}">${s.txt}</a>`).join('')}</div>` : ''}
    </section>

    <section id="sec-about" class="section-card">
      <h2>About Us</h2>
      <p><strong>${Utils.escapeHtml(company)}</strong> (${Utils.escapeHtml(categoryLabel)})${role ? ' — ' + Utils.escapeHtml(name) + ', ' + Utils.escapeHtml(role) : ''}.</p>
      ${addr ? `<p style="margin-top:6px;">📍 ${Utils.escapeHtml(addr)}</p>` : ''}
    </section>

    <section id="sec-services" class="section-card">
      <h2>Product &amp; Services</h2>
      <p>${Utils.escapeHtml(card.shortBio || 'Contact us for professional services, consultations, and inquiries.')}</p>
    </section>

    <section id="sec-contact" class="section-card" style="text-align:center;">
      <h2>Save &amp; Connect</h2>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:8px;">
        <button type="button" class="btn" style="background:#4f46e5;border-color:#4f46e5;" onclick="downloadVcf()">⬇️ Save to Contacts (.vcf)</button>
        ${webUrl ? `<a class="btn" style="background:#0ea5e9;border-color:#0ea5e9;" href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer">🌐 Visit Website</a>` : ''}
      </div>
    </section>
  </div>

  <!-- Interactive Bottom Navigation Bar (HTML Card Only) -->
  <nav class="bottom-nav" aria-label="Card Navigation">
    <a href="#sec-home"><span>🏠</span><span>Home</span></a>
    <a href="#sec-about"><span>💼</span><span>About Us</span></a>
    <a href="#sec-services"><span>🏷️</span><span>Services</span></a>
    <a href="#sec-contact"><span>📞</span><span>Contact</span></a>
    <button type="button" onclick="downloadVcf()"><span>💾</span><span>Save VCF</span></button>
  </nav>

  <script>
    function shareOnWa() {
      var num = (document.getElementById('waTarget').value || '').replace(/\\D/g, '');
      var txt = ${JSON.stringify(`${company}\n${name}${role ? ' - ' + role : ''}\n${card.mobile || ''}\n${card.email || ''}\n${webUrl || ''}`)};
      var url = num.length >= 7 ? 'https://wa.me/' + num + '?text=' + encodeURIComponent(txt) : 'https://wa.me/?text=' + encodeURIComponent(txt);
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    function downloadVcf() {
      var vcf = "${vcardLines}";
      var blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'my-contact.vcf';
      a.click();
    }
  </script>
</body>
</html>`;
  }

  return {
    capturePngBlob,
    downloadPng,
    buildStandaloneHtml
  };
})();
