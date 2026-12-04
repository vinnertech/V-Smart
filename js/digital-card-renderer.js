/**
 * VinnerTECH - Single-Source Digital Visiting Card Renderer
 * Produces identical, self-contained, zero-Bootstrap-dependency card HTML & CSS
 * for Live Preview, 2x/3x PNG Export, and Standalone Clickable HTML Export.
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardRenderer = (() => {
  'use strict';

  const { Utils } = window.SPT;

  // Crisp inline SVG icons so standalone HTML & html2canvas never depend on external icon fonts
  const SVG_ICONS = {
    phone: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M3.654 1.328a.678.678 0 0 0-1.015-.063L1.605 2.3c-.483.484-.661 1.169-.45 1.77a17.6 17.6 0 0 0 4.168 6.608 17.6 17.6 0 0 0 6.608 4.168c.601.211 1.286.033 1.77-.45l1.034-1.034a.678.678 0 0 0-.063-1.015l-2.307-1.794a.68.68 0 0 0-.58-.122l-2.19.547a1.75 1.75 0 0 1-1.657-.459L5.482 8.062a1.75 1.75 0 0 1-.46-1.657l.548-2.19a.68.68 0 0 0-.122-.58z"/></svg>',
    whatsapp: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592z"/></svg>',
    mail: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M0 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v.217l7 4.2 7-4.2V4a1 1 0 0 0-1-1zm13 2.383-4.708 2.825L15 11.105zm-.034 6.876-5.64-3.471L8 9.583l-1.326-.795-5.64 3.47A1 1 0 0 0 2 13h12a1 1 0 0 0 .966-.741M1 11.105l4.708-2.897L1 5.383z"/></svg>',
    globe: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8m7.5-6.923c-.67.204-1.335.82-1.887 1.855A8 8 0 0 0 5.145 4H7.5zM4.09 4a9.3 9.3 0 0 1 .64-1.539 7 7 0 0 1 .597-.933A7.03 7.03 0 0 0 2.255 4zm-.582 3.5c.03-.877.138-1.718.312-2.5H1.674a7 7 0 0 0-.656 2.5zM4.847 5a12.5 12.5 0 0 0-.338 2.5H7.5V5zM8.5 5v2.5h2.99a12.5 12.5 0 0 0-.337-2.5zM4.51 8.5a12.5 12.5 0 0 0 .337 2.5H7.5V8.5zm3.99 0V11h2.653c.187-.765.306-1.608.338-2.5zM5.145 12q.208.58.468 1.068c.552 1.035 1.218 1.65 1.887 1.855V12zm.182 2.472a7 7 0 0 1-.597-.933A9.3 9.3 0 0 1 4.09 12H2.255a7 7 0 0 0 3.072 2.472M3.82 11a13.7 13.7 0 0 1-.312-2.5h-2.49c.062.89.291 1.733.656 2.5zm6.853 3.472A7 7 0 0 0 13.745 12H11.91a9.3 9.3 0 0 1-.64 1.539 7 7 0 0 1-.597.933M8.5 12v2.923c.67-.204 1.335-.82 1.887-1.855q.26-.487.468-1.068zm3.68-1h2.146c.365-.767.594-1.61.656-2.5h-2.49a13.7 13.7 0 0 1-.312 2.5m2.802-3.5a7 7 0 0 0-.656-2.5H12.18c.174.782.282 1.623.312 2.5zM11.27 2.461c.247.464.462.98.64 1.539h1.835a7 7 0 0 0-3.072-2.472c.218.284.418.598.597.933M10.855 4a8 8 0 0 0-.468-1.068C9.835 1.897 9.17 1.282 8.5 1.077V4z"/></svg>',
    map: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 16s6-5.686 6-10A6 6 0 0 0 2 6c0 4.314 6 10 6 10m0-7a3 3 0 1 1 0-6 3 3 0 0 1 0 6"/></svg>'
  };

  function getSharedCardCss() {
    return `
      .dvc-root {
        border-radius: 22px;
        padding: 24px;
        color: #ffffff;
        position: relative;
        overflow: hidden;
        box-shadow: 0 18px 42px rgba(15, 23, 42, 0.25);
        word-wrap: break-word;
        overflow-wrap: anywhere;
        box-sizing: border-box;
      }
      .dvc-root * { box-sizing: border-box; }
      .dvc-decor-ribbon {
        position: absolute; top: -35%; right: -18%; width: 58%; height: 170%;
        transform: rotate(18deg); opacity: 0.20; background: #ffffff; pointer-events: none; z-index: 0;
      }
      .dvc-decor-orb {
        position: absolute; bottom: -45px; left: -45px; width: 170px; height: 170px;
        border-radius: 50%; background: rgba(255, 255, 255, 0.12); pointer-events: none; z-index: 0;
      }
      .dvc-inner { position: relative; z-index: 1; }
      .dvc-header-top {
        display: flex; align-items: center; justify-content: space-between;
        gap: 14px; margin-bottom: 14px; flex-wrap: wrap;
      }
      .dvc-header-top.is-centered { flex-direction: column; justify-content: center; text-align: center; }
      .dvc-media-group { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
      .dvc-media-group.align-center { justify-content: center; width: 100%; }
      .dvc-media-group.align-right { justify-content: flex-end; }
      .dvc-logo-frame {
        display: inline-flex; align-items: center; justify-content: center;
        flex-shrink: 0; overflow: hidden;
      }
      .dvc-logo-frame img { width: 100%; height: 100%; object-fit: contain; display: block; }
      .dvc-logo-text-badge {
        display: inline-block; padding: 6px 14px; border-radius: 10px;
        background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.32);
        font-weight: 800; font-size: 1.05rem; letter-spacing: 0.04em; text-transform: uppercase;
      }
      .dvc-avatar-frame {
        overflow: hidden; flex-shrink: 0; border: 3px solid rgba(255,255,255,0.65);
        background: rgba(255,255,255,0.18); display: inline-flex; align-items: center; justify-content: center;
      }
      .dvc-avatar-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .dvc-qr-wrap {
        background: #ffffff; padding: 7px; border-radius: 12px; flex-shrink: 0;
        display: inline-flex; align-items: center; justify-content: center;
        box-shadow: 0 4px 12px rgba(0,0,0,0.18);
      }
      .dvc-qr-wrap img, .dvc-qr-wrap canvas { display: block; }
      .dvc-cat-pill {
        display: inline-block; font-size: 11px; font-weight: 600; padding: 3px 10px;
        border-radius: 999px; background: rgba(255,255,255,0.22); margin-bottom: 6px;
      }
      .dvc-company { margin: 0 0 3px; font-size: 20px; font-weight: 800; text-transform: uppercase; line-height: 1.25; }
      .dvc-name { font-size: 16px; font-weight: 700; line-height: 1.3; }
      .dvc-role { font-size: 13px; opacity: 0.88; margin-top: 2px; }
      .dvc-bio {
        margin-top: 10px; padding: 9px 12px; border-radius: 10px;
        background: rgba(255,255,255,0.12); font-size: 13px; line-height: 1.45;
      }
      .dvc-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
      .dvc-actions.is-centered { justify-content: center; }
      .dvc-pill-btn {
        display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px;
        background: rgba(255,255,255,0.18); color: #ffffff; text-decoration: none;
        font-size: 13px; font-weight: 600; border: 1px solid rgba(255,255,255,0.3);
      }
      .dvc-rows { display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; margin-bottom: 14px; }
      .dvc-row { display: flex; align-items: flex-start; gap: 10px; }
      .dvc-row-ico {
        width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center;
        flex-shrink: 0; background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.3);
      }
      .dvc-row-txt { flex: 1; min-width: 0; line-height: 1.45; padding-top: 3px; word-break: break-word; }
      .dvc-socials {
        display: flex; flex-wrap: wrap; justify-content: center; gap: 8px;
        padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.25);
      }
      .dvc-soc-btn {
        width: 34px; height: 34px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
        color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 700;
        box-shadow: 0 3px 8px rgba(0,0,0,0.25);
      }
      .dvc-qr-bottom { display: flex; justify-content: center; margin-top: 12px; }
    `;
  }

  function getLogoDims(logoStyle, logoSize) {
    const mult = logoSize === 'sm' ? 0.82 : (logoSize === 'lg' ? 1.2 : 1);
    if (logoStyle === 'rectangle') return { w: Math.round(132 * mult), h: Math.round(54 * mult), radius: '10px' };
    if (logoStyle === 'vertical') return { w: Math.round(54 * mult), h: Math.round(86 * mult), radius: '10px' };
    if (logoStyle === 'circle') return { w: Math.round(66 * mult), h: Math.round(66 * mult), radius: '50%' };
    return { w: Math.round(66 * mult), h: Math.round(66 * mult), radius: '14px' };
  }

  function renderCardMarkup(card, { categoryName = 'Business', qrId = 'dvcQrMain', qrDataUrl = '' } = {}) {
    const company = (card.companyName || '').trim() || 'YOUR COMPANY';
    const name = (card.fullName || '').trim() || 'Your Full Name';
    const role = (card.jobTitle || '').trim() || 'Your Designation';
    const waDigits = (card.whatsapp || card.mobile || '').replace(/\D/g, '');
    const telHref = card.mobile ? `tel:${card.mobile.replace(/[^+\d]/g, '')}` : '';
    const mailHref = card.email && Utils.isValidEmail(card.email) ? `mailto:${card.email.trim()}` : '';
    const webUrl = Utils.normalizeUrl(card.website);
    const addr = (card.officeAddress || card.businessAddress || '').trim();
    const mapsUrl = Utils.normalizeUrl(card.mapsUrl) || (addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : '');

    // Logo rendering across all 6 modes
    const logoStyle = card.logoStyle || 'square';
    const logoBgMap = { white: 'rgba(255,255,255,0.95)', glass: 'rgba(255,255,255,0.18)', transparent: 'transparent' };
    const logoBg = logoBgMap[card.logoBg || 'white'] || 'rgba(255,255,255,0.95)';
    const logoPad = card.logoPadding !== undefined ? `${Number(card.logoPadding)}px` : '4px';
    const dims = getLogoDims(logoStyle, card.logoSize || 'md');
    const customRadius = card.logoRadius && logoStyle !== 'circle' ? card.logoRadius : dims.radius;

    let logoHtml = '';
    if (logoStyle === 'company-text') {
      logoHtml = `<div class="dvc-logo-text-badge">${Utils.escapeHtml(company)}</div>`;
    } else if (logoStyle !== 'none') {
      if (card.companyLogoBase64) {
        logoHtml = `<div class="dvc-logo-frame" style="width:${dims.w}px;height:${dims.h}px;border-radius:${customRadius};background:${logoBg};padding:${logoPad};border:${logoBg === 'transparent' ? 'none' : '2px solid rgba(255,255,255,0.45)'};"><img src="${Utils.escapeHtml(card.companyLogoBase64)}" alt="Logo"></div>`;
      } else {
        logoHtml = `<div class="dvc-logo-frame" style="width:${dims.w}px;height:${dims.h}px;border-radius:${customRadius};background:${logoBg};color:#0f172a;font-weight:800;font-size:22px;border:2px solid rgba(255,255,255,0.45);">${Utils.escapeHtml(company.charAt(0).toUpperCase())}</div>`;
      }
    }

    // Profile Photo rendering (circle / square / rectangle + zoom & position)
    let photoHtml = '';
    if (card.profilePhotoBase64) {
      const pShape = card.profileShape || 'circle';
      const pW = pShape === 'rectangle' ? 84 : 66;
      const pH = 66;
      const pRad = pShape === 'circle' ? '50%' : '12px';
      const zoom = Number(card.profileZoom || 1);
      const posX = Number(card.profilePosX ?? 50);
      const posY = Number(card.profilePosY ?? 50);
      photoHtml = `<div class="dvc-avatar-frame" style="width:${pW}px;height:${pH}px;border-radius:${pRad};"><img src="${Utils.escapeHtml(card.profilePhotoBase64)}" alt="Profile" style="object-position:${posX}% ${posY}%;transform:scale(${zoom});"></div>`;
    }

    // QR Code rendering
    const qrEnabled = card.qrEnabled !== false;
    const qrSize = Number(card.qrSize || 86);
    const qrPos = card.qrPosition || (card.layout === 'centered' ? 'bottom-center' : 'top-right');
    const qrHtml = qrEnabled
      ? `<div class="dvc-qr-wrap" id="${qrId}" style="min-width:${qrSize + 14}px;min-height:${qrSize + 14}px;">${qrDataUrl ? `<img src="${qrDataUrl}" alt="vCard QR" width="${qrSize}" height="${qrSize}">` : ''}</div>`
      : '';

    const isCentered = card.layout === 'centered';
    const btnRad = card.buttonStyle === 'square' ? '5px' : (card.buttonStyle === 'rounded' ? '10px' : '999px');
    const icoRad = card.iconStyle === 'square' ? '7px' : '50%';
    const icoBg = card.iconStyle === 'outline' ? 'transparent' : 'rgba(255,255,255,0.18)';

    const socials = [
      { url: Utils.normalizeUrl(card.linkedinUrl), bg: '#0a66c2', txt: 'in', title: 'LinkedIn' },
      { url: Utils.normalizeUrl(card.instagramUrl), bg: '#e1306c', txt: 'IG', title: 'Instagram' },
      { url: Utils.normalizeUrl(card.facebookUrl), bg: '#1877f2', txt: 'f', title: 'Facebook' },
      { url: Utils.normalizeUrl(card.youtubeUrl), bg: '#ff0000', txt: 'YT', title: 'YouTube' },
      { url: Utils.normalizeUrl(card.twitterUrl), bg: '#000000', txt: 'X', title: 'X / Twitter' },
      { url: Utils.normalizeUrl(card.pinterestUrl), bg: '#bd081c', txt: 'P', title: 'Pinterest' },
      { url: Utils.normalizeUrl(card.otherSocialUrl), bg: '#0ea5e9', txt: 'Web', title: 'More' }
    ].filter((s) => Boolean(s.url));

    const alignCls = card.logoAlign === 'center' ? 'align-center' : (card.logoAlign === 'right' ? 'align-right' : '');

    return `
      <div class="dvc-root" style="background: ${card.gradient}; font-family: ${card.fontFamily || 'system-ui, -apple-system, sans-serif'};">
        ${card.layout === 'geometric' ? '<div class="dvc-decor-ribbon"></div><div class="dvc-decor-orb"></div>' : ''}
        <div class="dvc-inner">
          <div class="dvc-header-top ${isCentered ? 'is-centered' : ''}">
            ${(logoHtml || photoHtml) ? `<div class="dvc-media-group ${isCentered ? 'align-center' : alignCls}">${logoHtml}${photoHtml}</div>` : '<div></div>'}
            ${qrPos === 'top-right' && qrHtml ? qrHtml : ''}
          </div>

          <div style="text-align:${isCentered ? 'center' : 'left'}; margin-bottom: 12px;">
            <span class="dvc-cat-pill">${Utils.escapeHtml(categoryName)}</span>
            ${logoStyle !== 'company-text' ? `<h2 class="dvc-company">${Utils.escapeHtml(company)}</h2>` : ''}
            <div class="dvc-name">${Utils.escapeHtml(name)}</div>
            <div class="dvc-role">${Utils.escapeHtml(role)}</div>
            ${card.shortBio ? `<div class="dvc-bio">${Utils.escapeHtml(card.shortBio)}</div>` : ''}
          </div>

          <div class="dvc-actions ${isCentered ? 'is-centered' : ''}">
            ${telHref ? `<a href="${Utils.escapeHtml(telHref)}" class="dvc-pill-btn" style="border-radius:${btnRad};">${SVG_ICONS.phone}Call</a>` : ''}
            ${waDigits.length >= 7 ? `<a href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer" class="dvc-pill-btn" style="border-radius:${btnRad};">${SVG_ICONS.whatsapp}WhatsApp</a>` : ''}
            ${mailHref ? `<a href="${Utils.escapeHtml(mailHref)}" class="dvc-pill-btn" style="border-radius:${btnRad};">${SVG_ICONS.mail}Mail</a>` : ''}
            ${webUrl ? `<a href="${Utils.escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer" class="dvc-pill-btn" style="border-radius:${btnRad};">${SVG_ICONS.globe}Website</a>` : ''}
            ${mapsUrl ? `<a href="${Utils.escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="dvc-pill-btn" style="border-radius:${btnRad};">${SVG_ICONS.map}Maps</a>` : ''}
          </div>

          <div class="dvc-rows">
            ${card.mobile ? `<div class="dvc-row"><span class="dvc-row-ico" style="border-radius:${icoRad};background:${icoBg};">${SVG_ICONS.phone}</span><span class="dvc-row-txt">${Utils.escapeHtml(card.mobile)}${card.altPhone ? ' / ' + Utils.escapeHtml(card.altPhone) : ''}</span></div>` : ''}
            ${card.email ? `<div class="dvc-row"><span class="dvc-row-ico" style="border-radius:${icoRad};background:${icoBg};">${SVG_ICONS.mail}</span><span class="dvc-row-txt">${Utils.escapeHtml(card.email)}</span></div>` : ''}
            ${webUrl ? `<div class="dvc-row"><span class="dvc-row-ico" style="border-radius:${icoRad};background:${icoBg};">${SVG_ICONS.globe}</span><span class="dvc-row-txt">${Utils.escapeHtml(webUrl)}</span></div>` : ''}
            ${addr ? `<div class="dvc-row"><span class="dvc-row-ico" style="border-radius:${icoRad};background:${icoBg};">${SVG_ICONS.map}</span><span class="dvc-row-txt">${Utils.escapeHtml(addr)}</span></div>` : ''}
          </div>

          ${socials.length ? `<div class="dvc-socials">${socials.map((s) => `<a href="${Utils.escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" class="dvc-soc-btn" style="background:${s.bg};" title="${s.title}">${s.txt}</a>`).join('')}</div>` : ''}
          ${qrPos !== 'top-right' && qrHtml ? `<div class="dvc-qr-bottom" style="justify-content:${qrPos === 'bottom-right' ? 'flex-end' : 'center'};">${qrHtml}</div>` : ''}
        </div>
      </div>
    `;
  }

  return {
    getSharedCardCss,
    renderCardMarkup
  };
})();
