/**
 * VinnerTECH - Digital Visiting Card PNG (2x/3x) & Self-Contained HTML Exporter
 * Uses DigitalCardRenderer as the Single Source of Truth for 100% design consistency.
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardExport = (() => {
  'use strict';

  const { Utils, DigitalCardRenderer } = window.SPT;

  /**
   * Captures the visiting card at high resolution (2x-3x) from a clean off-screen
   * DigitalCardRenderer instance, awaiting fonts and image decoding before capture.
   */
  async function capturePngBlob(card, categoryName = 'Business', qrDataUrl = '') {
    if (!card) throw new Error('Card data not found');
    if (typeof window.html2canvas !== 'function') {
      throw new Error('html2canvas library is unavailable offline');
    }

    const wrapper = document.createElement('div');
    wrapper.style.position = 'absolute';
    wrapper.style.left = '-9999px';
    wrapper.style.top = '0';
    wrapper.style.width = '460px';
    wrapper.style.padding = '16px';
    wrapper.style.background = 'transparent';
    wrapper.style.zIndex = '-1';

    const styleEl = document.createElement('style');
    styleEl.textContent = DigitalCardRenderer.getSharedCardCss();
    wrapper.appendChild(styleEl);

    const cardHost = document.createElement('div');
    cardHost.innerHTML = DigitalCardRenderer.renderCardMarkup(card, {
      categoryName,
      qrId: 'dvcQrExport',
      qrDataUrl
    });
    wrapper.appendChild(cardHost);
    document.body.appendChild(wrapper);

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready.catch(() => {});
      }
      const imgs = Array.from(wrapper.querySelectorAll('img'));
      await Promise.all(imgs.map((img) => (typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve())));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const rect = wrapper.getBoundingClientRect();
      const fullH = Math.ceil(Math.max(rect.height, wrapper.scrollHeight));
      const scale = Math.min(3, Math.max(2, Math.round(window.devicePixelRatio || 2)));

      const canvas = await window.html2canvas(wrapper, {
        scale,
        useCORS: true,
        backgroundColor: null,
        width: 460,
        height: fullH,
        windowWidth: 460,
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

  async function downloadPng(card, categoryName = 'Business', qrDataUrl = '') {
    try {
      const blob = await capturePngBlob(card, categoryName, qrDataUrl);
      Utils.downloadFile('visiting-card.png', blob, 'image/png');
      Utils.showToast('visiting-card.png downloaded (HD)', 'success');
    } catch (err) {
      Utils.showToast(err.message || 'PNG export failed', 'warning');
    }
  }

  /**
   * Generates a 100% self-contained clickable HTML card using the exact same
   * DigitalCardRenderer markup + embedded CSS + interactive Bottom Navigation Bar.
   */
  function buildStandaloneHtml(card, categoryLabel, gradientCss, qrDataUrl) {
    const company = card.companyName || 'Digital Visiting Card';
    const name = card.fullName || 'Contact';
    const role = card.jobTitle || '';
    const webUrl = Utils.normalizeUrl(card.website);
    const addr = card.officeAddress || card.businessAddress || '';

    const cardWithGradient = { ...card, gradient: gradientCss || card.gradient };
    const cardMarkup = DigitalCardRenderer.renderCardMarkup(cardWithGradient, {
      categoryName: categoryLabel,
      qrId: 'dvcQrStandalone',
      qrDataUrl
    });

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
    ${DigitalCardRenderer.getSharedCardCss()}
    .wa-box { display: flex; gap: 6px; background: #131c31; border: 1px solid #253351; border-radius: 14px; padding: 10px; }
    .wa-box input { flex: 1; min-width: 0; padding: 8px 10px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 13px; }
    .wa-box button { padding: 8px 14px; border-radius: 8px; border: none; background: #16a34a; color: #fff; font-weight: 700; cursor: pointer; }
    .section-card { background: #131c31; border: 1px solid #253351; border-radius: 16px; padding: 16px; }
    .section-card h2 { margin: 0 0 8px; font-size: 16px; color: #60a5fa; }
    .section-card p { margin: 0; font-size: 14px; line-height: 1.6; color: #cbd5e1; }
    .cta-btn { display: inline-flex; align-items: center; gap: 6px; padding: 9px 15px; border-radius: 999px; background: #4f46e5; color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; border: none; cursor: pointer; }
    .bottom-nav { position: fixed; bottom: 0; left: 0; right: 0; height: 64px; background: #ffffff; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-around; align-items: center; z-index: 999; box-shadow: 0 -4px 16px rgba(0,0,0,0.18); }
    .bottom-nav a, .bottom-nav button { flex: 1; background: none; border: none; color: #334155; text-decoration: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; font-weight: 600; cursor: pointer; padding: 6px 2px; }
    .bottom-nav a:hover, .bottom-nav button:hover { color: #4f46e5; }
  </style>
</head>
<body>
  <div class="wrap">
    <section id="sec-home">
      ${cardMarkup}
    </section>

    <div class="wa-box">
      <input type="tel" id="waTarget" placeholder="Share via WhatsApp (+91...)">
      <button type="button" onclick="shareOnWa()">WhatsApp Share</button>
    </div>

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
        <button type="button" class="cta-btn" onclick="downloadVcf()">⬇️ Save to Contacts (.vcf)</button>
        ${webUrl ? `<a class="cta-btn" style="background:#0ea5e9;" href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer">🌐 Visit Website</a>` : ''}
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
