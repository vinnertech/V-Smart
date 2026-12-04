/**
 * VinnerTECH - Digital Visiting Card QR Code Generator (qrcodejs)
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardQR = (() => {
  'use strict';

  const { Utils, DigitalCardVCard } = window.SPT;

  function getQrPayload(card) {
    const vcard = DigitalCardVCard.buildVCard(card);
    // Practical QR capacity check (~1200 chars at Level M)
    if (vcard.length <= 1200) return vcard;
    const site = Utils.normalizeUrl(card.website);
    if (site) return site;
    return `${card.fullName || card.companyName || 'Contact'} | ${card.mobile || ''} | ${card.email || ''}`;
  }

  function renderInto(containerEl, card, size = 88) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    const payload = getQrPayload(card);

    if (typeof window.QRCode === 'function') {
      try {
        new window.QRCode(containerEl, {
          text: payload,
          width: size,
          height: size,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.M
        });
        return;
      } catch (_) {}
    }
    containerEl.innerHTML = `<div class="small text-muted text-center p-2" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font-size:0.65rem;">QR Offline</div>`;
  }

  function getDataUrl(containerEl, cardFallback = null, size = 88) {
    if (containerEl) {
      const canvas = containerEl.querySelector('canvas');
      if (canvas) {
        try { return canvas.toDataURL('image/png'); } catch (_) {}
      }
      const img = containerEl.querySelector('img');
      if (img && img.src) return img.src;
    }
    if (cardFallback && typeof window.QRCode === 'function') {
      const tmp = document.createElement('div');
      tmp.style.position = 'absolute';
      tmp.style.left = '-9999px';
      document.body.appendChild(tmp);
      try {
        renderInto(tmp, cardFallback, size);
        const c = tmp.querySelector('canvas');
        if (c) return c.toDataURL('image/png');
        const i = tmp.querySelector('img');
        if (i && i.src) return i.src;
      } catch (_) {} finally {
        tmp.remove();
      }
    }
    return '';
  }

  function downloadQrPng(containerEl) {
    const dataUrl = getDataUrl(containerEl);
    if (!dataUrl) {
      Utils.showToast('QR code image not ready yet', 'warning');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'visiting-card-qr.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    Utils.showToast('QR Code PNG downloaded', 'success');
  }

  return {
    getQrPayload,
    renderInto,
    getDataUrl,
    downloadQrPng
  };
})();
