/**
 * V-SmartApp by VinnerTECH - Clean HTML5 / CSS3 / JS Generator & ZIP/Standalone Exporter
 * Produces independent, responsive, offline-capable multi-page websites with zero builder runtime dependencies.
 */
window.SPT = window.SPT || {};

window.SPT.WbCodegen = (() => {
  'use strict';

  const { WbLibrary } = window.SPT;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url, fallback = '#') {
    const raw = String(url ?? '').trim();
    if (!raw) return fallback;
    if (/^(https?:|mailto:|tel:|#|\/|\.\/)/i.test(raw)) return raw;
    if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(raw)) return raw;
    if (/^[a-z0-9][a-z0-9._/-]*(\.html?)?(#.*)?$/i.test(raw)) return raw;
    return fallback;
  }

  function sanitizeSvg(svgText) {
    return String(svgText || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/href\s*=\s*["']\s*javascript:[^"']*["']/gi, 'href="#"');
  }

  function getFontCss(fontId) {
    const f = WbLibrary.FONT_OPTIONS.find((x) => x.id === fontId);
    return f ? f.value : WbLibrary.FONT_OPTIONS[0].value;
  }

  function getBtnRadius(style) {
    if (style === 'pill') return '999px';
    if (style === 'square') return '2px';
    return '8px';
  }

  function resolveAssetMap(project, mode = 'inline') {
    const assets = Array.isArray(project.assets) ? project.assets : [];
    const byId = new Map(assets.map((a) => [a.id, a]));
    const zipFiles = {};

    const resolve = (val, suggestedName = 'image') => {
      const s = String(val || '');
      if (!s) return '';
      if (s.startsWith('wb_asset:')) {
        const asset = byId.get(s.slice(9));
        if (!asset) return '';
        if (mode === 'inline') return asset.dataUrl || '';
        const ext = (asset.name?.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
        const fname = `assets/images/${asset.id}.${ext}`;
        zipFiles[fname] = asset.dataUrl;
        return fname;
      }
      if (mode === 'zip' && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(s)) {
        const extMatch = s.match(/^data:image\/([a-z0-9+]+);/i);
        const ext = extMatch ? extMatch[1].replace('jpeg', 'jpg') : 'png';
        const key = `assets/images/${suggestedName}_${Object.keys(zipFiles).length + 1}.${ext}`;
        zipFiles[key] = s;
        return key;
      }
      return safeUrl(s, '');
    };

    return { resolve, zipFiles };
  }

  function renderNavHtml(project, activePage, resolveAsset, isPreview = false) {
    const gs = project.globalSettings || {};
    const navItems = (project.navigation || []).filter((n) => n.visible !== false);
    const homePage = project.pages.find((p) => p.isHome) || project.pages[0];
    const homeHref = homePage ? `${homePage.slug}.html` : 'index.html';
    const logoSrc = gs.logo ? resolveAsset(gs.logo, 'logo') : '';

    const linkAttr = (item) => {
      if (item.type === 'page') {
        const pg = project.pages.find((p) => p.id === item.pageId);
        const href = pg ? `${pg.slug}.html` : safeUrl(item.url);
        return isPreview ? `href="#page-${esc(pg?.slug || 'index')}" data-wb-nav-page="${esc(pg?.id || '')}"` : `href="${esc(href)}"`;
      }
      return `href="${esc(safeUrl(item.url))}" target="_blank" rel="noopener noreferrer"`;
    };

    const itemsHtml = navItems.map((item) => {
      const isActive = item.type === 'page' && item.pageId === activePage.id;
      const children = Array.isArray(item.children) ? item.children.filter((c) => c.visible !== false) : [];
      if (children.length) {
        return `
        <li class="wb-nav-item wb-dropdown">
          <a ${linkAttr(item)} class="wb-nav-link ${isActive ? 'active' : ''}">${esc(item.label)} <span aria-hidden="true">▾</span></a>
          <ul class="wb-dropdown-menu">
            ${children.map((ch) => `<li><a ${linkAttr(ch)} class="wb-dropdown-link">${esc(ch.label)}</a></li>`).join('')}
          </ul>
        </li>`;
      }
      return `<li class="wb-nav-item"><a ${linkAttr(item)} class="wb-nav-link ${isActive ? 'active' : ''}">${esc(item.label)}</a></li>`;
    }).join('\n          ');

    const ctaHref = isPreview ? '#' : safeUrl(gs.ctaUrl || 'contact.html');
    const navClass = `wb-header wb-nav-${gs.navStyle || 'sticky'}`;

    return `
  ${gs.announcementBar ? `<div class="wb-announcement">${esc(gs.announcementBar)}</div>` : ''}
  <header class="${navClass}">
    <div class="wb-container wb-nav-inner">
      <a ${isPreview ? `href="#top" data-wb-nav-page="${esc(homePage?.id || '')}"` : `href="${esc(homeHref)}"`} class="wb-brand">
        ${logoSrc ? `<img src="${esc(logoSrc)}" alt="${esc(gs.brandName || project.name)} logo" class="wb-brand-logo">` : ''}
        <span>${esc(gs.brandName || project.name)}</span>
      </a>
      <button type="button" class="wb-nav-toggle" aria-label="Toggle navigation" aria-expanded="false">☰</button>
      <nav class="wb-nav" aria-label="Primary Navigation">
        <ul class="wb-nav-list">
          ${itemsHtml}
        </ul>
        ${gs.showCta && gs.ctaText ? `<a href="${esc(ctaHref)}" class="wb-btn wb-btn-primary wb-nav-cta">${esc(gs.ctaText)}</a>` : ''}
      </nav>
    </div>
  </header>`;
  }

  function renderSectionHtml(sec, project, resolveAsset, options = {}) {
    if (sec.hidden) return '';
    const { isPreview = false, includeControls = false, isSelected = false } = options;
    const c = sec.content || {};
    const v = sec.visibility || { desktop: true, tablet: true, mobile: true };
    const visClasses = [
      v.desktop === false ? 'wb-hide-desktop' : '',
      v.tablet === false ? 'wb-hide-tablet' : '',
      v.mobile === false ? 'wb-hide-mobile' : ''
    ].filter(Boolean).join(' ');

    const editAttr = (path) => includeControls ? `contenteditable="true" data-wb-edit="${esc(path)}"` : '';
    const linkHref = (url) => isPreview ? 'javascript:void(0)' : safeUrl(url, '#');
    const sid = `sec-${sec.id}`;

    let inner = '';
    switch (sec.componentType) {
      case 'hero-split': {
        const imgSrc = resolveAsset(c.imageUrl, 'hero');
        inner = `
      <div class="wb-container wb-split">
        <div class="wb-split-text">
          ${c.badge ? `<span class="wb-badge" ${editAttr('badge')}>${esc(c.badge)}</span>` : ''}
          <h1 class="wb-h1" ${editAttr('heading')}>${esc(c.heading)}</h1>
          <p class="wb-lead" ${editAttr('subheading')}>${esc(c.subheading)}</p>
          <div class="wb-btn-row">
            ${c.primaryBtnText ? `<a href="${esc(linkHref(c.primaryBtnUrl))}" class="wb-btn wb-btn-primary" ${editAttr('primaryBtnText')}>${esc(c.primaryBtnText)}</a>` : ''}
            ${c.secondaryBtnText ? `<a href="${esc(linkHref(c.secondaryBtnUrl))}" class="wb-btn wb-btn-outline" ${editAttr('secondaryBtnText')}>${esc(c.secondaryBtnText)}</a>` : ''}
          </div>
        </div>
        <div class="wb-split-media">
          ${imgSrc ? `<img src="${esc(imgSrc)}" alt="${esc(c.imageAlt || c.heading)}" class="wb-img" style="border-radius:${Number(c.imageRadius ?? 16)}px;object-fit:${esc(c.imageFit || 'cover')};">` : ''}
        </div>
      </div>`;
        break;
      }
      case 'hero-full': {
        inner = `
      <div class="wb-container wb-center-box">
        ${c.badge ? `<span class="wb-badge" ${editAttr('badge')}>${esc(c.badge)}</span>` : ''}
        <h1 class="wb-h1" ${editAttr('heading')}>${esc(c.heading)}</h1>
        <p class="wb-lead" ${editAttr('subheading')}>${esc(c.subheading)}</p>
        <div class="wb-btn-row wb-justify-center">
          ${c.primaryBtnText ? `<a href="${esc(linkHref(c.primaryBtnUrl))}" class="wb-btn wb-btn-primary" ${editAttr('primaryBtnText')}>${esc(c.primaryBtnText)}</a>` : ''}
          ${c.secondaryBtnText ? `<a href="${esc(linkHref(c.secondaryBtnUrl))}" class="wb-btn wb-btn-outline" ${editAttr('secondaryBtnText')}>${esc(c.secondaryBtnText)}</a>` : ''}
        </div>
      </div>`;
        break;
      }
      case 'about-split': {
        const imgSrc = resolveAsset(c.imageUrl, 'about');
        const bullets = Array.isArray(c.bullets) ? c.bullets : [];
        inner = `
      <div class="wb-container wb-split">
        <div class="wb-split-media">
          ${imgSrc ? `<img src="${esc(imgSrc)}" alt="${esc(c.imageAlt || c.heading)}" class="wb-img" style="border-radius:${Number(c.imageRadius ?? 14)}px;">` : ''}
        </div>
        <div class="wb-split-text">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
          <p class="wb-text" ${editAttr('paragraph')}>${esc(c.paragraph)}</p>
          ${bullets.length ? `<ul class="wb-check-list">${bullets.map((b, i) => `<li ${editAttr(`bullets.${i}`)}>✓ ${esc(b)}</li>`).join('')}</ul>` : ''}
          ${c.btnText ? `<a href="${esc(linkHref(c.btnUrl))}" class="wb-btn wb-btn-primary" ${editAttr('btnText')}>${esc(c.btnText)}</a>` : ''}
        </div>
      </div>`;
        break;
      }
      case 'features-grid': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container" id="features">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
          ${c.subheading ? `<p class="wb-muted" ${editAttr('subheading')}>${esc(c.subheading)}</p>` : ''}
        </div>
        <div class="wb-grid wb-cols-${sec.responsive?.columnsDesktop || 3}">
          ${items.map((it, i) => `
          <article class="wb-card">
            <div class="wb-card-icon">★</div>
            <h3 class="wb-h3" ${editAttr(`items.${i}.title`)}>${esc(it.title)}</h3>
            <p class="wb-muted" ${editAttr(`items.${i}.text`)}>${esc(it.text)}</p>
          </article>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'services-grid': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
          ${c.subheading ? `<p class="wb-muted" ${editAttr('subheading')}>${esc(c.subheading)}</p>` : ''}
        </div>
        <div class="wb-grid wb-cols-${sec.responsive?.columnsDesktop || 3}">
          ${items.map((it, i) => `
          <article class="wb-card">
            ${it.price ? `<span class="wb-badge">${esc(it.price)}</span>` : ''}
            <h3 class="wb-h3" ${editAttr(`items.${i}.title`)}>${esc(it.title)}</h3>
            <p class="wb-muted" ${editAttr(`items.${i}.text`)}>${esc(it.text)}</p>
            ${it.btnText ? `<a href="${esc(linkHref(it.btnUrl))}" class="wb-btn wb-btn-outline">${esc(it.btnText)}</a>` : ''}
          </article>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'pricing-plans': {
        const plans = Array.isArray(c.plans) ? c.plans : [];
        inner = `
      <div class="wb-container">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        </div>
        <div class="wb-grid wb-cols-${Math.min(plans.length || 3, 3)}">
          ${plans.map((p, i) => `
          <article class="wb-card ${p.featured ? 'wb-card-featured' : ''}">
            <h3 class="wb-h3" ${editAttr(`plans.${i}.name`)}>${esc(p.name)}</h3>
            <div class="wb-price"><span ${editAttr(`plans.${i}.price`)}>${esc(p.price)}</span><small>${esc(p.period || '')}</small></div>
            <ul class="wb-check-list">${(p.features || []).map((f) => `<li>✓ ${esc(f)}</li>`).join('')}</ul>
            <a href="${esc(linkHref(p.btnUrl))}" class="wb-btn ${p.featured ? 'wb-btn-primary' : 'wb-btn-outline'}">${esc(p.btnText || 'Select')}</a>
          </article>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'stats-counter': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container">
        <div class="wb-grid wb-cols-${Math.min(items.length || 4, 4)}">
          ${items.map((it, i) => `
          <div class="wb-stat">
            <div class="wb-stat-val" ${editAttr(`items.${i}.value`)}>${esc(it.value)}</div>
            <div class="wb-stat-lbl" ${editAttr(`items.${i}.label`)}>${esc(it.label)}</div>
          </div>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'team-members': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        </div>
        <div class="wb-grid wb-cols-${sec.responsive?.columnsDesktop || 3}">
          ${items.map((it, i) => {
            const av = resolveAsset(it.avatar, 'team');
            return `
          <article class="wb-card wb-text-center">
            ${av ? `<img src="${esc(av)}" alt="${esc(it.name)}" class="wb-avatar">` : ''}
            <h3 class="wb-h3" ${editAttr(`items.${i}.name`)}>${esc(it.name)}</h3>
            <div class="wb-eyebrow" ${editAttr(`items.${i}.role`)}>${esc(it.role)}</div>
            <p class="wb-muted" ${editAttr(`items.${i}.bio`)}>${esc(it.bio)}</p>
          </article>`;
          }).join('')}
        </div>
      </div>`;
        break;
      }
      case 'testimonials': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        </div>
        <div class="wb-grid wb-cols-${sec.responsive?.columnsDesktop || 3}">
          ${items.map((it, i) => `
          <blockquote class="wb-card">
            <p class="wb-quote" ${editAttr(`items.${i}.quote`)}>“${esc(it.quote)}”</p>
            <footer class="wb-quote-author">
              <strong ${editAttr(`items.${i}.author`)}>${esc(it.author)}</strong>
              <span class="wb-muted" ${editAttr(`items.${i}.role`)}>${esc(it.role)}</span>
            </footer>
          </blockquote>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'faq-accordion': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container wb-narrow">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        </div>
        <div class="wb-faq-list">
          ${items.map((it, i) => `
          <div class="wb-faq-item ${i === 0 ? 'open' : ''}">
            <button type="button" class="wb-faq-q" aria-expanded="${i === 0 ? 'true' : 'false'}">
              <span ${editAttr(`items.${i}.q`)}>${esc(it.q)}</span>
              <span class="wb-faq-icon">+</span>
            </button>
            <div class="wb-faq-a"><p ${editAttr(`items.${i}.a`)}>${esc(it.a)}</p></div>
          </div>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'image-gallery': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        </div>
        <div class="wb-grid wb-cols-${sec.responsive?.columnsDesktop || 3}">
          ${items.map((it, i) => {
            const img = resolveAsset(it.imageUrl, 'gallery');
            return `
          <figure class="wb-gallery-card">
            ${img ? `<img src="${esc(img)}" alt="${esc(it.alt || it.caption || 'Gallery item')}" class="wb-img">` : ''}
            ${it.caption ? `<figcaption class="wb-gallery-cap" ${editAttr(`items.${i}.caption`)}>${esc(it.caption)}</figcaption>` : ''}
          </figure>`;
          }).join('')}
        </div>
      </div>`;
        break;
      }
      case 'timeline-steps': {
        const items = Array.isArray(c.items) ? c.items : [];
        inner = `
      <div class="wb-container">
        <div class="wb-section-head">
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        </div>
        <div class="wb-grid wb-cols-${Math.min(items.length || 3, 3)}">
          ${items.map((it, i) => `
          <article class="wb-card">
            <div class="wb-step-num" ${editAttr(`items.${i}.step`)}>${esc(it.step)}</div>
            <h3 class="wb-h3" ${editAttr(`items.${i}.title`)}>${esc(it.title)}</h3>
            <p class="wb-muted" ${editAttr(`items.${i}.text`)}>${esc(it.text)}</p>
          </article>`).join('')}
        </div>
      </div>`;
        break;
      }
      case 'cta-banner': {
        inner = `
      <div class="wb-container wb-center-box">
        <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        <p class="wb-lead" ${editAttr('subheading')}>${esc(c.subheading)}</p>
        ${c.btnText ? `<a href="${esc(linkHref(c.btnUrl))}" class="wb-btn wb-btn-light" ${editAttr('btnText')}>${esc(c.btnText)}</a>` : ''}
      </div>`;
        break;
      }
      case 'contact-form': {
        const fields = Array.isArray(c.fields) ? c.fields : [];
        inner = `
      <div class="wb-container wb-split">
        <div>
          ${c.eyebrow ? `<div class="wb-eyebrow" ${editAttr('eyebrow')}>${esc(c.eyebrow)}</div>` : ''}
          <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
          <p class="wb-muted" ${editAttr('subheading')}>${esc(c.subheading)}</p>
          <div class="wb-contact-info">
            ${c.address ? `<p><strong>Address:</strong> <span ${editAttr('address')}>${esc(c.address)}</span></p>` : ''}
            ${c.phone ? `<p><strong>Phone:</strong> <a href="tel:${esc(c.phone.replace(/\s+/g, ''))}" ${editAttr('phone')}>${esc(c.phone)}</a></p>` : ''}
            ${c.email ? `<p><strong>Email:</strong> <a href="mailto:${esc(c.email)}" ${editAttr('email')}>${esc(c.email)}</a></p>` : ''}
            ${c.hours ? `<p><strong>Hours:</strong> <span ${editAttr('hours')}>${esc(c.hours)}</span></p>` : ''}
          </div>
        </div>
        <form class="wb-form wb-card" data-wb-mode="${esc(c.mode || 'whatsapp')}" data-wb-wa="${esc(c.whatsappNumber || '')}" data-wb-email="${esc(c.emailTo || c.email || '')}" data-wb-endpoint="${esc(safeUrl(c.endpointUrl, ''))}" data-wb-success="${esc(c.successMessage || 'Inquiry draft prepared.')}">
          ${fields.map((f) => {
            const req = f.required ? 'required' : '';
            if (f.type === 'textarea') {
              return `<div class="wb-field"><label>${esc(f.label)}</label><textarea name="${esc(f.label)}" rows="3" placeholder="${esc(f.placeholder || '')}" ${req}></textarea></div>`;
            }
            if (f.type === 'select') {
              const opts = String(f.options || '').split(',').map((o) => o.trim()).filter(Boolean);
              return `<div class="wb-field"><label>${esc(f.label)}</label><select name="${esc(f.label)}" ${req}>${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select></div>`;
            }
            return `<div class="wb-field"><label>${esc(f.label)}</label><input type="${esc(f.type || 'text')}" name="${esc(f.label)}" placeholder="${esc(f.placeholder || '')}" ${req}></div>`;
          }).join('')}
          <button type="submit" class="wb-btn wb-btn-primary">${esc(c.submitText || 'Send Inquiry')}</button>
          <p class="wb-form-note">${c.mode === 'whatsapp' ? 'Opens WhatsApp with your prefilled inquiry message.' : c.mode === 'mailto' ? 'Opens your default email client with a prefilled draft.' : 'Submits form data to your configured endpoint.'}</p>
          <div class="wb-form-status" aria-live="polite"></div>
        </form>
      </div>`;
        break;
      }
      case 'newsletter-box': {
        inner = `
      <div class="wb-container wb-narrow wb-text-center">
        <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        <p class="wb-muted" ${editAttr('subheading')}>${esc(c.subheading)}</p>
        <form class="wb-newsletter wb-form" data-wb-mode="${esc(c.mode || 'mailto')}" data-wb-email="${esc(c.emailTo || '')}" data-wb-endpoint="${esc(safeUrl(c.endpointUrl, ''))}" data-wb-success="Subscription draft prepared.">
          <input type="email" name="Email" placeholder="${esc(c.placeholder || 'Enter your email')}" required>
          <button type="submit" class="wb-btn wb-btn-primary">${esc(c.btnText || 'Subscribe')}</button>
        </form>
      </div>`;
        break;
      }
      case 'rich-text': {
        inner = `
      <div class="wb-container wb-narrow">
        <h2 class="wb-h2" ${editAttr('heading')}>${esc(c.heading)}</h2>
        <p class="wb-text" ${editAttr('paragraph')}>${esc(c.paragraph)}</p>
      </div>`;
        break;
      }
      case 'image-block': {
        const img = resolveAsset(c.imageUrl, 'block');
        const imgEl = img ? `<img src="${esc(img)}" alt="${esc(c.imageAlt || 'Image')}" class="wb-img" style="max-width:${Number(c.maxWidthPx || 860)}px;border-radius:${Number(c.imageRadius || 12)}px;object-fit:${esc(c.imageFit || 'cover')};">` : '';
        inner = `
      <div class="wb-container wb-text-center">
        <figure class="wb-figure">
          ${c.linkUrl && !isPreview ? `<a href="${esc(safeUrl(c.linkUrl))}">${imgEl}</a>` : imgEl}
          ${c.caption ? `<figcaption class="wb-muted wb-caption" ${editAttr('caption')}>${esc(c.caption)}</figcaption>` : ''}
        </figure>
      </div>`;
        break;
      }
      case 'divider-spacer': {
        inner = `
      <div class="wb-container">
        <div style="height:${Number(c.heightPx || 24)}px;display:flex;align-items:center;">
          ${c.showLine ? '<hr class="wb-hr">' : ''}
        </div>
      </div>`;
        break;
      }
      default:
        inner = `<div class="wb-container"><p class="wb-muted">Section (${esc(sec.componentType)})</p></div>`;
    }

    if (includeControls) {
      return `
  <section id="${esc(sid)}" class="wb-section wb-canvas-sec ${visClasses} ${isSelected ? 'wb-sec-selected' : ''}" data-sec-id="${esc(sec.id)}" draggable="true">
    <div class="wb-sec-toolbar">
      <span class="wb-sec-badge">${esc(sec.label || sec.componentType)}</span>
      <div class="wb-sec-actions">
        <button type="button" data-wb-sec-act="up" data-sec-id="${esc(sec.id)}" title="Move Up">↑</button>
        <button type="button" data-wb-sec-act="down" data-sec-id="${esc(sec.id)}" title="Move Down">↓</button>
        <button type="button" data-wb-sec-act="dup" data-sec-id="${esc(sec.id)}" title="Duplicate">⧉</button>
        <button type="button" data-wb-sec-act="copy" data-sec-id="${esc(sec.id)}" title="Copy">📋</button>
        <button type="button" data-wb-sec-act="del" data-sec-id="${esc(sec.id)}" title="Delete">✕</button>
      </div>
    </div>
    ${inner}
  </section>`;
    }

    return `
  <section id="${esc(sid)}" class="wb-section ${visClasses}">
    ${inner}
  </section>`;
  }

  function renderFooterHtml(project, isPreview = false) {
    const gs = project.globalSettings || {};
    const navItems = (project.navigation || []).filter((n) => n.visible !== false);
    const linkAttr = (item) => {
      if (item.type === 'page') {
        const pg = project.pages.find((p) => p.id === item.pageId);
        const href = pg ? `${pg.slug}.html` : safeUrl(item.url);
        return isPreview ? `href="#top" data-wb-nav-page="${esc(pg?.id || '')}"` : `href="${esc(href)}"`;
      }
      return `href="${esc(safeUrl(item.url))}"`;
    };

    if (!gs.footerColumns) {
      return `
  <footer class="wb-footer">
    <div class="wb-container wb-text-center">
      <p>${esc(gs.footerText || `© ${new Date().getFullYear()} ${gs.brandName || project.name}`)}</p>
    </div>
  </footer>`;
    }

    return `
  <footer class="wb-footer">
    <div class="wb-container wb-footer-grid">
      <div>
        <strong class="wb-footer-brand">${esc(gs.brandName || project.name)}</strong>
        <p class="wb-muted">${esc(project.description || 'Built with clean responsive web standards.')}</p>
      </div>
      <div>
        <strong>Quick Links</strong>
        <ul class="wb-footer-links">
          ${navItems.map((n) => `<li><a ${linkAttr(n)}>${esc(n.label)}</a></li>`).join('')}
        </ul>
      </div>
      <div>
        <strong>Website Info</strong>
        <p class="wb-muted">${esc(gs.footerText || `© ${new Date().getFullYear()} ${gs.brandName || project.name}`)}</p>
      </div>
    </div>
  </footer>`;
  }

  function generateCss(project, resolveAsset = (v) => v, isCanvas = false) {
    const t = project.theme || WbLibrary.THEME_PRESETS[0];
    const gs = project.globalSettings || {};
    const btnRadius = getBtnRadius(t.buttonStyle);

    const sectionRules = (project.pages || []).flatMap((p) => p.sections || []).map((sec) => {
      const s = sec.styles || {};
      let bgCss = 'background: var(--wb-bg);';
      if (s.bgType === 'surface') bgCss = 'background: var(--wb-surface);';
      else if (s.bgType === 'solid' && s.bgColor) bgCss = `background: ${s.bgColor};`;
      else if (s.bgType === 'gradient' && s.bgGradient) bgCss = `background: ${s.bgGradient};`;
      else if (s.bgType === 'image' && s.bgImage) {
        const img = resolveAsset(s.bgImage, 'bg');
        bgCss = `background: linear-gradient(rgba(15,23,42,${Number(s.overlayOpacity ?? 0.45)}), rgba(15,23,42,${Number(s.overlayOpacity ?? 0.45)})), url('${img}') center/cover no-repeat;`;
      }
      const txtCss = s.textColor ? `color: ${s.textColor};` : '';
      const alignCss = s.align ? `text-align: ${s.align};` : '';
      const padCss = `padding: ${Number(s.paddingTop ?? 64)}px 0 ${Number(s.paddingBottom ?? 64)}px;`;
      const radCss = Number(s.borderRadius) ? `border-radius: ${Number(s.borderRadius)}px;` : '';
      return `#sec-${sec.id} { ${bgCss} ${txtCss} ${alignCss} ${padCss} ${radCss} }`;
    }).join('\n');

    return `/* Generated Clean CSS — ${project.name} */
:root {
  --wb-primary: ${t.primary || '#2563eb'};
  --wb-secondary: ${t.secondary || '#0f172a'};
  --wb-accent: ${t.accent || '#0ea5e9'};
  --wb-bg: ${t.bg || '#ffffff'};
  --wb-surface: ${t.surface || '#f8fafc'};
  --wb-text: ${t.text || '#1e293b'};
  --wb-muted: ${t.muted || '#64748b'};
  --wb-heading-font: ${getFontCss(t.headingFont)};
  --wb-body-font: ${getFontCss(t.bodyFont)};
  --wb-btn-radius: ${btnRadius};
}

*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  font-family: var(--wb-body-font);
  background: var(--wb-bg);
  color: var(--wb-text);
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
img { max-width: 100%; height: auto; display: block; }
a { color: var(--wb-primary); text-decoration: none; }
h1, h2, h3, h4 { font-family: var(--wb-heading-font); line-height: 1.2; margin: 0 0 0.75rem; }

.wb-container { width: 100%; max-width: 1140px; margin: 0 auto; padding: 0 20px; }
.wb-narrow { max-width: 780px; }
.wb-text-center { text-align: center; }
.wb-center-box { max-width: 760px; margin: 0 auto; }
.wb-justify-center { justify-content: center; }

.wb-announcement { background: var(--wb-primary); color: #fff; text-align: center; padding: 8px 16px; font-size: 0.875rem; font-weight: 600; }
.wb-header { background: var(--wb-bg); border-bottom: 1px solid rgba(148,163,184,0.22); z-index: 40; }
.wb-nav-sticky { position: sticky; top: 0; backdrop-filter: blur(8px); }
.wb-nav-inner { display: flex; align-items: center; justify-content: space-between; min-height: 68px; gap: 16px; }
.wb-brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.2rem; color: var(--wb-text); }
.wb-brand-logo { width: 38px; height: 38px; object-fit: contain; border-radius: 8px; }
.wb-nav { display: flex; align-items: center; gap: 18px; }
.wb-nav-list { list-style: none; margin: 0; padding: 0; display: flex; align-items: center; gap: 18px; }
.wb-nav-link { color: var(--wb-text); font-weight: 500; padding: 6px 4px; }
.wb-nav-link.active, .wb-nav-link:hover { color: var(--wb-primary); }
.wb-dropdown { position: relative; }
.wb-dropdown-menu { display: none; position: absolute; top: 100%; left: 0; min-width: 170px; background: var(--wb-bg); border: 1px solid rgba(148,163,184,0.25); border-radius: 8px; list-style: none; padding: 6px 0; margin: 0; box-shadow: 0 10px 25px rgba(0,0,0,0.08); }
.wb-dropdown:hover .wb-dropdown-menu { display: block; }
.wb-dropdown-link { display: block; padding: 7px 14px; color: var(--wb-text); }
.wb-nav-toggle { display: none; background: transparent; border: 1px solid rgba(148,163,184,0.4); border-radius: 8px; padding: 6px 10px; font-size: 1.2rem; color: var(--wb-text); cursor: pointer; }

.wb-btn { display: inline-flex; align-items: center; justify-content: center; padding: 11px 22px; border-radius: var(--wb-btn-radius); font-weight: 600; cursor: pointer; border: 2px solid transparent; transition: transform 0.15s ease, opacity 0.15s ease; }
.wb-btn:hover { opacity: 0.92; transform: translateY(-1px); }
.wb-btn-primary { background: var(--wb-primary); color: #fff; }
.wb-btn-outline { border-color: currentColor; background: transparent; color: inherit; }
.wb-btn-light { background: #ffffff; color: #0f172a; }
.wb-btn-row { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 20px; }

.wb-h1 { font-size: clamp(2rem, 4vw, 3.1rem); font-weight: 800; }
.wb-h2 { font-size: clamp(1.55rem, 3vw, 2.25rem); font-weight: 700; }
.wb-h3 { font-size: 1.2rem; font-weight: 700; }
.wb-lead { font-size: 1.125rem; opacity: 0.9; margin: 0 0 16px; }
.wb-muted { color: var(--wb-muted); }
.wb-badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(37,99,235,0.12); color: var(--wb-primary); font-weight: 600; font-size: 0.82rem; margin-bottom: 12px; }
.wb-eyebrow { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.8rem; font-weight: 700; color: var(--wb-primary); margin-bottom: 8px; }
.wb-section-head { max-width: 680px; margin: 0 auto 36px; text-align: center; }

.wb-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 36px; align-items: center; }
.wb-grid { display: grid; gap: 24px; }
.wb-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.wb-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.wb-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }

.wb-card { background: var(--wb-bg); border: 1px solid rgba(148,163,184,0.24); border-radius: 14px; padding: 24px; box-shadow: 0 4px 16px rgba(15,23,42,0.04); text-align: left; }
.wb-card-featured { border: 2px solid var(--wb-primary); }
.wb-card-icon, .wb-step-num { width: 42px; height: 42px; border-radius: 10px; background: rgba(37,99,235,0.12); color: var(--wb-primary); display: inline-flex; align-items: center; justify-content: center; font-weight: 800; margin-bottom: 14px; }
.wb-price { font-size: 2rem; font-weight: 800; margin: 8px 0 16px; }
.wb-price small { font-size: 0.9rem; font-weight: 500; color: var(--wb-muted); }
.wb-check-list { list-style: none; padding: 0; margin: 0 0 18px; display: grid; gap: 8px; }
.wb-stat-val { font-size: 2.2rem; font-weight: 800; }
.wb-stat-lbl { opacity: 0.85; font-size: 0.95rem; }
.wb-avatar { width: 92px; height: 92px; border-radius: 50%; object-fit: cover; margin: 0 auto 14px; }
.wb-quote { margin: 0 0 14px; font-style: italic; }
.wb-quote-author { display: flex; flex-direction: column; font-size: 0.9rem; }
.wb-gallery-card { margin: 0; border-radius: 12px; overflow: hidden; border: 1px solid rgba(148,163,184,0.22); background: var(--wb-bg); }
.wb-gallery-cap { padding: 10px 14px; font-weight: 600; font-size: 0.92rem; }
.wb-figure { margin: 0; display: flex; flex-direction: column; align-items: center; }
.wb-caption { margin-top: 8px; font-size: 0.875rem; }
.wb-hr { width: 100%; border: 0; border-top: 1px solid rgba(148,163,184,0.35); }

.wb-faq-list { display: grid; gap: 12px; }
.wb-faq-item { background: var(--wb-bg); border: 1px solid rgba(148,163,184,0.25); border-radius: 10px; overflow: hidden; }
.wb-faq-q { width: 100%; text-align: left; background: transparent; border: 0; padding: 16px 18px; font-weight: 600; font-size: 1rem; color: var(--wb-text); display: flex; justify-content: space-between; align-items: center; cursor: pointer; }
.wb-faq-a { display: none; padding: 0 18px 16px; color: var(--wb-muted); }
.wb-faq-item.open .wb-faq-a { display: block; }

.wb-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.wb-field label { font-size: 0.875rem; font-weight: 600; }
.wb-field input, .wb-field select, .wb-field textarea, .wb-newsletter input {
  width: 100%; padding: 10px 12px; border: 1px solid rgba(148,163,184,0.4); border-radius: 8px; font: inherit; background: var(--wb-bg); color: var(--wb-text);
}
.wb-newsletter { display: flex; gap: 10px; max-width: 480px; margin: 16px auto 0; }
.wb-form-note { font-size: 0.78rem; color: var(--wb-muted); margin: 10px 0 0; }
.wb-form-status { margin-top: 8px; font-size: 0.85rem; font-weight: 600; color: var(--wb-primary); }

.wb-footer { background: var(--wb-secondary); color: #f1f5f9; padding: 48px 0; }
.wb-footer .wb-muted { color: rgba(241,245,249,0.72); }
.wb-footer a { color: #e2e8f0; }
.wb-footer-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 28px; }
.wb-footer-links { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 6px; }

${sectionRules}
${gs.customCss && !isCanvas ? `\n/* Custom CSS */\n${gs.customCss}` : ''}

@media (min-width: 992px) { .wb-hide-desktop { display: none !important; } }
@media (max-width: 991px) {
  .wb-hide-tablet { display: none !important; }
  .wb-split, .wb-cols-3, .wb-cols-4, .wb-footer-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wb-nav-toggle { display: inline-flex; }
  .wb-nav { display: none; position: absolute; top: 68px; left: 0; right: 0; background: var(--wb-bg); padding: 16px 20px; border-bottom: 1px solid rgba(148,163,184,0.25); flex-direction: column; align-items: stretch; }
  .wb-nav.open { display: flex; }
  .wb-nav-list { flex-direction: column; align-items: flex-start; }
}
@media (max-width: 767px) {
  .wb-hide-mobile { display: none !important; }
  .wb-split, .wb-cols-2, .wb-cols-3, .wb-cols-4, .wb-footer-grid { grid-template-columns: 1fr; }
  .wb-newsletter { flex-direction: column; }
}`;
  }

  function needsJs(project) {
    const hasNav = (project.navigation || []).length > 0;
    const secs = (project.pages || []).flatMap((p) => p.sections || []);
    const hasFaq = secs.some((s) => s.componentType === 'faq-accordion');
    const hasForm = secs.some((s) => s.componentType === 'contact-form' || s.componentType === 'newsletter-box');
    return hasNav || hasFaq || hasForm;
  }

  function generateJs(project) {
    if (!needsJs(project)) return '';
    return `/* Generated Interactive Script — ${project.name} */
document.addEventListener('DOMContentLoaded', function () {
  var toggle = document.querySelector('.wb-nav-toggle');
  var nav = document.querySelector('.wb-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  document.querySelectorAll('.wb-faq-q').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var item = btn.closest('.wb-faq-item');
      if (!item) return;
      var isOpen = item.classList.toggle('open');
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  });

  document.querySelectorAll('form.wb-form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var mode = form.getAttribute('data-wb-mode') || 'mailto';
      var statusEl = form.querySelector('.wb-form-status');
      var data = new FormData(form);
      var lines = [];
      data.forEach(function (val, key) { lines.push(key + ': ' + val); });
      var bodyText = lines.join('\\n');

      if (mode === 'whatsapp') {
        var phone = (form.getAttribute('data-wb-wa') || '').replace(/[^0-9]/g, '');
        if (!phone) {
          if (statusEl) statusEl.textContent = 'WhatsApp number is not configured yet.';
          return;
        }
        window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(bodyText), '_blank', 'noopener');
        if (statusEl) statusEl.textContent = 'WhatsApp opened with prefilled draft (delivery depends on user sending).';
      } else if (mode === 'endpoint') {
        var ep = form.getAttribute('data-wb-endpoint') || '';
        if (!ep || ep === '#') {
          if (statusEl) statusEl.textContent = 'No external form endpoint configured.';
          return;
        }
        fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(data.entries())) })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            if (statusEl) statusEl.textContent = form.getAttribute('data-wb-success') || 'Submitted!';
            form.reset();
          })
          .catch(function (err) {
            if (statusEl) statusEl.textContent = 'Submission failed: ' + err.message;
          });
      } else {
        var to = form.getAttribute('data-wb-email') || '';
        window.location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent('Website Inquiry') + '&body=' + encodeURIComponent(bodyText);
        if (statusEl) statusEl.textContent = 'Email client opened with prefilled draft.';
      }
    });
  });
});`;
  }

  function generatePageHtml(project, page, { mode = 'zip', inlineCss = '', inlineJs = '', resolveAsset } = {}) {
    const seo = page.seo || {};
    const gs = project.globalSettings || {};
    const resolver = resolveAsset || resolveAssetMap(project, mode === 'inline' ? 'inline' : 'zip').resolve;
    const bodySections = (page.sections || []).map((s) => renderSectionHtml(s, project, resolver, { isPreview: false })).join('\n');
    const fav = gs.favicon ? resolver(gs.favicon, 'favicon') : '';

    const headCssTag = mode === 'inline'
      ? `<style>\n${inlineCss}\n</style>`
      : `<link rel="stylesheet" href="css/style.css">`;
    const scriptTag = mode === 'inline'
      ? (inlineJs ? `<script>\n${inlineJs}\n</script>` : '')
      : (needsJs(project) ? `<script defer src="js/script.js"></script>` : '');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(seo.title || `${page.title} — ${project.name}`)}</title>
  ${seo.description ? `<meta name="description" content="${esc(seo.description)}">` : ''}
  ${seo.keywords ? `<meta name="keywords" content="${esc(seo.keywords)}">` : ''}
  ${seo.robots ? `<meta name="robots" content="${esc(seo.robots)}">` : ''}
  ${seo.canonical ? `<link rel="canonical" href="${esc(safeUrl(seo.canonical, ''))}">` : ''}
  ${seo.ogTitle ? `<meta property="og:title" content="${esc(seo.ogTitle)}">` : ''}
  ${seo.ogDescription ? `<meta property="og:description" content="${esc(seo.ogDescription)}">` : ''}
  ${fav ? `<link rel="icon" href="${esc(fav)}">` : ''}
  ${headCssTag}
  ${scriptTag}
</head>
<body>
${renderNavHtml(project, page, resolver, false)}
<main>
${bodySections}
</main>
${renderFooterHtml(project, false)}
</body>
</html>`;
  }

  function validateProjectForExport(project) {
    const warnings = [];
    const slugs = new Set();
    for (const p of (project.pages || [])) {
      if (slugs.has(p.slug)) warnings.push(`Duplicate page slug: ${p.slug}.html`);
      slugs.add(p.slug);
    }
    for (const n of (project.navigation || [])) {
      if (n.type === 'page' && !project.pages.some((p) => p.id === n.pageId)) {
        warnings.push(`Broken navigation link "${n.label}" points to a deleted page.`);
      }
    }
    return warnings;
  }

  function buildFilesMap(project, { mode = 'zip' } = {}) {
    const { resolve, zipFiles } = resolveAssetMap(project, mode === 'inline' ? 'inline' : 'zip');
    const css = generateCss(project, resolve, false);
    const js = generateJs(project);
    const files = {};

    for (const page of (project.pages || [])) {
      const fileName = `${page.slug || 'index'}.html`;
      files[fileName] = generatePageHtml(project, page, { mode, inlineCss: css, inlineJs: js, resolveAsset: resolve });
    }
    if (mode !== 'inline') {
      files['css/style.css'] = css;
      if (js) files['js/script.js'] = js;
    }
    Object.assign(files, zipFiles);

    const baseUrl = String(project.globalSettings?.baseUrl || '').trim().replace(/\/+$/, '');
    files['robots.txt'] = `User-agent: *\nAllow: /\n${baseUrl ? `Sitemap: ${baseUrl}/sitemap.xml\n` : ''}`;
    if (baseUrl) {
      files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${(project.pages || []).map((p) => `  <url><loc>${esc(baseUrl)}/${esc(p.slug)}.html</loc></url>`).join('\n')}\n</urlset>`;
    }
    files['README.md'] = `# ${project.name}\n\nGenerated offline with **V-SmartApp by VinnerTECH Website Builder**.\n\n## Deployment\nUpload all files in this folder to GitHub Pages, Netlify, Vercel, or any static web server. Open \`index.html\` directly in any browser to test locally.`;
    return files;
  }

  async function exportProjectZip(project) {
    if (typeof window.JSZip !== 'function') {
      throw new Error('JSZip library not loaded.');
    }
    const zip = new window.JSZip();
    const files = buildFilesMap(project, { mode: 'zip' });
    for (const [path, content] of Object.entries(files)) {
      if (typeof content === 'string' && content.startsWith('data:image/') && content.includes(';base64,')) {
        const b64 = content.split(';base64,')[1];
        zip.file(path, b64, { base64: true });
      } else {
        zip.file(path, content);
      }
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    const slugName = (project.name || 'website').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'website';
    return { blob, filename: `${slugName}-website.zip`, fileCount: Object.keys(files).length };
  }

  function exportStandaloneHtml(project, pageId) {
    const page = (project.pages || []).find((p) => p.id === pageId) || project.pages[0];
    const { resolve } = resolveAssetMap(project, 'inline');
    const css = generateCss(project, resolve, false);
    const js = generateJs(project);
    const html = generatePageHtml(project, page, { mode: 'inline', inlineCss: css, inlineJs: js, resolveAsset: resolve });
    const slugName = (page?.slug || 'index').replace(/[^a-z0-9-_]/gi, '');
    return { html, filename: `${slugName}-standalone.html` };
  }

  return {
    esc,
    safeUrl,
    sanitizeSvg,
    renderNavHtml,
    renderSectionHtml,
    renderFooterHtml,
    generateCss,
    generateJs,
    generatePageHtml,
    validateProjectForExport,
    buildFilesMap,
    exportProjectZip,
    exportStandaloneHtml
  };
})();
