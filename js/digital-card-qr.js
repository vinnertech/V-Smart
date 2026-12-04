/**
 * V-SmartApp by VinnerTECH - Digital Visiting Card QR Code Generator (qrcodejs)
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardQR = (() => {
  'use strict';

  const { Utils, DigitalCardVCard } = window.SPT;

  function buildCompactVCard(card) {
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${String(card.fullName || card.companyName || 'Contact').trim().slice(0, 60)}`
    ];
    if (card.companyName) lines.push(`ORG:${String(card.companyName).trim().slice(0, 60)}`);
    if (card.mobile) lines.push(`TEL;TYPE=CELL:${String(card.mobile).trim().slice(0, 24)}`);
    if (card.email && Utils.isValidEmail(card.email)) lines.push(`EMAIL:${String(card.email).trim().slice(0, 60)}`);
    const site = Utils.normalizeUrl(card.website);
    if (site) lines.push(`URL:${site.slice(0, 100)}`);
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  function buildCandidatePayloads(card) {
    const candidates = [];
    const fullVcard = DigitalCardVCard.buildVCard(card);
    if (fullVcard) candidates.push(fullVcard);

    const compact = buildCompactVCard(card);
    if (compact && compact !== fullVcard) candidates.push(compact);

    const site = Utils.normalizeUrl(card.website);
    if (site) candidates.push(site);

    const fallbackText = `${card.fullName || card.companyName || 'Contact'} | ${card.mobile || ''} | ${card.email || ''}`.trim();
    if (fallbackText) candidates.push(fallbackText);
    return candidates;
  }

  function getQrPayload(card) {
    const vcard = DigitalCardVCard.buildVCard(card);
    if (vcard.length <= 900) return vcard;
    return buildCompactVCard(card);
  }

  function tryRenderQr(containerEl, text, size, level) {
    containerEl.innerHTML = '';
    new window.QRCode(containerEl, {
      text,
      width: size,
      height: size,
      colorDark: '#0f172a',
      colorLight: '#ffffff',
      correctLevel: level
    });
    const canvas = containerEl.querySelector('canvas');
    const img = containerEl.querySelector('img');
    if (canvas) {
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      canvas.style.imageRendering = 'pixelated';
    }
    if (img) {
      img.style.width = `${size}px`;
      img.style.height = `${size}px`;
      img.style.imageRendering = 'pixelated';
      if (canvas && (!img.getAttribute('src') || img.getAttribute('src') === '')) {
        try { img.src = canvas.toDataURL('image/png'); } catch (_) {}
      }
      if (canvas) canvas.style.display = 'none';
      img.style.display = 'block';
    }
    return Boolean(canvas || img);
  }

  function renderWithFallback(containerEl, card, size) {
    const candidates = buildCandidatePayloads(card);
    const L = window.QRCode.CorrectLevel.L;
    const M = window.QRCode.CorrectLevel.M;

    for (const payload of candidates) {
      // Use Level L for longer vCards so 86px QR stays scannable and avoids qrcodejs length overflow
      const levels = payload.length > 140 ? [L] : [M, L];
      for (const lvl of levels) {
        try {
          if (tryRenderQr(containerEl, payload, size, lvl)) return true;
        } catch (_) {
          // Try next smaller payload or lower error correction level
        }
      }
    }
    return false;
  }

  function renderInto(containerEl, card, size = 88) {
    if (!containerEl) return;
    containerEl.innerHTML = '';

    if (typeof window.QRCode === 'function') {
      if (renderWithFallback(containerEl, card, size)) return;
    } else {
      // Wait briefly if deferred qrcodejs script is still finishing load
      let attempts = 0;
      const timer = setInterval(() => {
        attempts++;
        if (typeof window.QRCode === 'function') {
          clearInterval(timer);
          if (document.body.contains(containerEl)) {
            renderWithFallback(containerEl, card, size);
          }
        } else if (attempts >= 20) {
          clearInterval(timer);
        }
      }, 150);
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
      if (img && img.src && img.src.startsWith('data:image')) return img.src;
    }
    if (cardFallback && typeof window.QRCode === 'function') {
      const tmp = document.createElement('div');
      tmp.style.position = 'absolute';
      tmp.style.left = '-9999px';
      document.body.appendChild(tmp);
      try {
        renderWithFallback(tmp, cardFallback, size);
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

  function downloadQrPng(containerEl, cardFallback = null, size = 240) {
    const dataUrl = getDataUrl(null, cardFallback, size) || getDataUrl(containerEl, cardFallback, size);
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
