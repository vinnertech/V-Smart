/**
 * V-SmartApp by VinnerTECH - Marathi Aarti Sangrah, Hindu Prayers & Japa Mala Counter
 */
window.SPT = window.SPT || {};

window.SPT.Aarti = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let activeTab = 'marathi-aarti'; // 'marathi-aarti' | 'hindi-aarti' | 'mantra' | 'stotra' | 'haripath' | 'favorites' | 'chanting'
  let activeCategory = 'all';
  let searchQuery = '';
  let readingId = null;
  let favorites = [];
  let priorityIds = [];
  let hiddenIds = [];
  let customizingAarti = false;
  let recentIds = [];
  let prefs = { fontSize: 19, readingMode: 'default' };
  let chantState = { count: 0, target: 108, malas: 0, soundOn: true };

  function getData() {
    return window.SPT.AARTI_DATA || { sections: [], categories: [], items: [] };
  }

  async function init() {
    await reload();
  }

  async function reload() {
    const [favRec, recRec, prefRec, chRec, priRec, hidRec] = await Promise.all([
      DB.get(DB.STORES.APP_SETTINGS, 'prayerFavorites'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerRecent'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerPrefs'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerChanting'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerPriority'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerHidden')
    ]);
    favorites = Array.isArray(favRec?.value) ? favRec.value : [];
    recentIds = Array.isArray(recRec?.value) ? recRec.value : [];
    priorityIds = Array.isArray(priRec?.value) ? priRec.value : [];
    hiddenIds = Array.isArray(hidRec?.value) ? hidRec.value : [];
    if (prefRec?.value) prefs = { ...prefs, ...prefRec.value };
    if (chRec?.value) chantState = { ...chantState, ...chRec.value };
  }

  async function savePriority() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'prayerPriority', value: priorityIds });
  }

  async function saveHidden() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'prayerHidden', value: hiddenIds });
  }

  async function saveFavorites() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'prayerFavorites', value: favorites });
  }

  async function savePrefs() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'prayerPrefs', value: prefs });
  }

  async function saveChant() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'prayerChanting', value: chantState });
  }

  async function recordRecentPrayer(id) {
    recentIds = [id, ...recentIds.filter((x) => x !== id)].slice(0, 15);
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'prayerRecent', value: recentIds });
  }

  function playChime() {
    if (!chantState.soundOn) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, ctx.currentTime);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.9);
    } catch (_) {}
  }

  function getFilteredItems() {
    const { items } = getData();
    let list = customizingAarti ? items : items.filter((i) => !hiddenIds.includes(i.id));

    if (activeTab === 'favorites') {
      list = list.filter((i) => favorites.includes(i.id));
    } else if (['marathi-aarti', 'hindi-aarti', 'mantra', 'stotra', 'haripath'].includes(activeTab)) {
      list = list.filter((i) => i.section === activeTab);
    }

    if (['marathi-aarti', 'hindi-aarti', 'stotra'].includes(activeTab) && activeCategory !== 'all') {
      list = list.filter((i) => i.category === activeCategory);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((i) => (`${i.title} ${i.author || ''} ${i.categoryLabel || ''} ${i.sectionLabel || ''} ${i.text}`).toLowerCase().includes(q));
    }

    const priRank = new Map(priorityIds.map((id, idx) => [id, idx]));
    return list.slice().sort((a, b) => {
      const ra = priRank.has(a.id) ? priRank.get(a.id) : 999999;
      const rb = priRank.has(b.id) ? priRank.get(b.id) : 999999;
      return ra - rb;
    });
  }

  function getDailyPrayer() {
    const { items } = getData();
    if (!items.length) return null;
    const d = new Date();
    const seed = d.getFullYear() * 1000 + d.getMonth() * 40 + d.getDate();
    return items[seed % items.length];
  }

  function openPrayer(id) {
    readingId = id;
    recordRecentPrayer(id);
    renderAartiView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderAartiView() {
    const container = document.getElementById('view-aarti');
    if (!container) return;

    const { categories, items } = getData();

    if (readingId) {
      const idx = items.findIndex((i) => i.id === readingId);
      if (idx >= 0) {
        renderReadingScreen(container, items[idx], idx > 0 ? items[idx - 1] : null, idx < items.length - 1 ? items[idx + 1] : null);
        return;
      }
      readingId = null;
    }

    const daily = getDailyPrayer();
    const filtered = getFilteredItems();

    const sectionItems = (sec) => items.filter((i) => i.section === sec);
    const isAartiMode = activeTab === 'marathi-aarti' || activeTab === 'hindi-aarti';
    const tabs = [
      { id: 'marathi-aarti', active: isAartiMode, label: `🪔 आरती (${sectionItems('marathi-aarti').length + sectionItems('hindi-aarti').length})` },
      { id: 'mantra', active: activeTab === 'mantra', label: `🕉️ मंत्र (${sectionItems('mantra').length})` },
      { id: 'stotra', active: activeTab === 'stotra', label: `🛕 स्तोत्र (${sectionItems('stotra').length})` },
      { id: 'haripath', active: activeTab === 'haripath', label: `📖 हरिपाठ (${sectionItems('haripath').length})` },
      { id: 'favorites', active: activeTab === 'favorites', label: `⭐ आवडते (${favorites.length})` },
      { id: 'chanting', active: activeTab === 'chanting', label: '📿 जप माळ' }
    ];

    const showDeityBar = ['marathi-aarti', 'hindi-aarti', 'stotra'].includes(activeTab);
    const baseForCounts = sectionItems(activeTab);

    container.innerHTML = `
      <div class="spt-aarti-shell">
        <div class="spt-aarti-hero mb-3">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
            <div class="d-flex align-items-center gap-3 min-w-0">
              <div class="spt-aarti-om-badge">ॐ</div>
              <div class="min-w-0">
                <h5 class="fw-bold mb-0 text-truncate">।। श्री आरती संग्रह व हिंदू स्तोत्र ।।</h5>
                <div class="small opacity-75 text-truncate">मराठी आरती • हिंदी आरती • मंत्र • स्तोत्र • हरिपाठ • जप माळ</div>
              </div>
            </div>
            <button type="button" class="btn btn-sm ${customizingAarti ? 'btn-warning text-dark fw-bold' : 'btn-outline-light'} flex-shrink-0" id="aartiCustomizeBtn" title="Customize Priority &amp; Visibility">
              <i class="bi bi-sliders me-1"></i>${customizingAarti ? 'Done' : 'Customize'}
            </button>
          </div>
          <div class="spt-aarti-sec-tabs" role="tablist">
            ${tabs.map((t) => `
              <button type="button" class="spt-aarti-sec-btn ${t.active ? 'active' : ''}" data-atab="${t.id}">${t.label}</button>
            `).join('')}
          </div>
        </div>

        ${isAartiMode ? `
          <div class="d-grid gap-2 mb-3" style="grid-template-columns: 1fr 1fr;">
            <button type="button" class="btn fw-bold py-2 ${activeTab === 'marathi-aarti' ? 'btn-warning text-dark shadow-sm' : 'btn-outline-secondary'}" data-atab="marathi-aarti">
              🪔 मराठी आरती (${sectionItems('marathi-aarti').length})
            </button>
            <button type="button" class="btn fw-bold py-2 ${activeTab === 'hindi-aarti' ? 'btn-warning text-dark shadow-sm' : 'btn-outline-secondary'}" data-atab="hindi-aarti">
              🪔 हिंदी आरती (${sectionItems('hindi-aarti').length})
            </button>
          </div>
        ` : ''}

        ${activeTab === 'chanting' ? renderChantingHtml() : `
          ${customizingAarti ? `
            <div class="spt-card p-3 mb-3 border-warning">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div class="fw-bold small"><i class="bi bi-pin-angle-fill text-warning me-1"></i>Customize Aarti Screen (${priorityIds.length} Priority, ${hiddenIds.length} Hidden)</div>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiResetCustomBtn">Reset All</button>
              </div>
              <div class="small text-muted">Tap <i class="bi bi-pin-angle"></i> on any Aarti to show it first in Priority, use ↑/↓ to reorder Priority, or <i class="bi bi-eye"></i> to hide/show.</div>
            </div>
          ` : ''}

          ${(() => {
            const priItems = priorityIds
              .map((id) => getData().items.find((x) => x.id === id))
              .filter((x) => x && (customizingAarti || !hiddenIds.includes(x.id)));
            if (!priItems.length || searchQuery.trim()) return '';
            return `
              <div class="spt-aarti-group-hdr">
                <span>📌 प्राधान्य आरती / Priority Aarti</span>
                <span class="badge rounded-pill" style="background:var(--sp-primary);color:#fff;">${priItems.length}</span>
              </div>
              <div class="row g-2 mb-3">
                ${priItems.map((it, pidx) => renderItemCard(it, { showOrder: true, pidx, totalPri: priItems.length })).join('')}
              </div>
            `;
          })()}

          ${daily && activeTab === 'marathi-aarti' && !searchQuery.trim() && activeCategory === 'all' ? `
            <div class="spt-aarti-card mb-3" style="background: linear-gradient(135deg, rgba(255,217,138,0.28), rgba(255,253,248,0.9)); border-color: var(--sp-accent);" data-aopen="${daily.id}">
              <div class="spt-aarti-icon-box">${daily.icon || '🪔'}</div>
              <div class="flex-grow-1 min-w-0">
                <div class="small fw-bold" style="color:var(--sp-primary);">✨ आजची आरती / Daily Prayer</div>
                <div class="fw-bold text-truncate">${Utils.escapeHtml(daily.title)}</div>
              </div>
              <span class="btn btn-sm btn-warning fw-semibold flex-shrink-0">वाचा</span>
            </div>
          ` : ''}

          <div class="mb-2">
            <div class="input-group">
              <span class="input-group-text bg-transparent" style="border-color:var(--sp-border);color:var(--sp-primary);"><i class="bi bi-search"></i></span>
              <input type="search" class="form-control" id="aartiSearchInp" style="border-color:var(--sp-border);background:var(--sp-card);color:var(--sp-text);" placeholder="आरती, स्तोत्र किंवा मंत्र शोधा (Search Marathi / Deity)..." value="${Utils.escapeHtml(searchQuery)}">
            </div>
            ${showDeityBar ? `
              <div class="spt-aarti-chip-bar mt-1">
                ${categories.map((c) => {
                  const cnt = c.id === 'all' ? baseForCounts.length : baseForCounts.filter((x) => x.category === c.id).length;
                  if (c.id !== 'all' && cnt === 0) return '';
                  return `
                    <button type="button" class="spt-aarti-chip ${activeCategory === c.id ? 'active' : ''}" data-acat="${c.id}">
                      <span class="me-1">${c.icon}</span>${Utils.escapeHtml(c.name)} <span class="opacity-75">(${cnt})</span>
                    </button>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>

          <div id="aartiListHost">
            ${renderCardsHtml(filtered, categories)}
          </div>
        `}
      </div>
    `;

    bindListEvents(container);
  }

  function renderItemCard(item, opts = {}) {
    const isFav = favorites.includes(item.id);
    const isPri = priorityIds.includes(item.id);
    const isHidden = hiddenIds.includes(item.id);
    const meta = [item.categoryLabel, item.sectionLabel].filter(Boolean).join(' • ');
    return `
      <div class="col-12 col-md-6">
        <div class="spt-aarti-card h-100 ${isHidden ? 'opacity-50' : ''}" data-aopen="${item.id}" role="button" tabindex="0">
          <div class="spt-aarti-icon-box">${item.icon || '🙏'}</div>
          <div class="flex-grow-1 min-w-0">
            <div class="fw-bold text-truncate">${isPri ? '📌 ' : ''}${Utils.escapeHtml(item.title)}</div>
            <div class="small text-truncate" style="color:var(--sp-muted);">${Utils.escapeHtml(meta)}</div>
          </div>
          <div class="d-flex align-items-center gap-1 flex-shrink-0">
            ${opts.showOrder ? `
              <button type="button" class="btn btn-sm border-0 p-1 text-secondary" data-apriup="${item.id}" ${opts.pidx === 0 ? 'disabled' : ''} title="Move Priority Up">↑</button>
              <button type="button" class="btn btn-sm border-0 p-1 text-secondary" data-apridn="${item.id}" ${opts.pidx === opts.totalPri - 1 ? 'disabled' : ''} title="Move Priority Down">↓</button>
            ` : ''}
            <button type="button" class="btn btn-sm border-0 p-1 ${isPri ? 'text-primary' : 'text-muted'}" data-apri="${item.id}" title="${isPri ? 'Remove Priority' : 'Set Priority (Show First)'}">
              <i class="bi bi-pin-angle${isPri ? '-fill' : ''}"></i>
            </button>
            ${customizingAarti ? `
              <button type="button" class="btn btn-sm border-0 p-1 ${isHidden ? 'text-danger' : 'text-muted'}" data-ahide="${item.id}" title="${isHidden ? 'Show Aarti' : 'Hide Aarti'}">
                <i class="bi bi-eye${isHidden ? '-slash' : ''}"></i>
              </button>
            ` : ''}
            <button type="button" class="btn btn-sm border-0 p-1 ${isFav ? 'text-warning' : 'text-muted'}" data-afav="${item.id}" title="Favorite">
              <i class="bi bi-star${isFav ? '-fill' : ''} fs-5"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function renderCardsHtml(list, categories = []) {
    if (!list.length) {
      return `
        <div class="spt-empty-state py-5 text-center">
          <div class="fs-1 mb-2">🙏</div>
          <h6 class="fw-bold">कोणतीही आरती आढळली नाही</h6>
          <p class="small mb-0" style="color:var(--sp-muted);">Try a different search keyword or category.</p>
        </div>
      `;
    }

    // Group by category header when viewing All categories without search
    const shouldGroup = ['marathi-aarti', 'hindi-aarti', 'stotra'].includes(activeTab) && activeCategory === 'all' && !searchQuery.trim();
    if (shouldGroup) {
      const deityCats = categories.filter((c) => c.id !== 'all');
      const groupsHtml = deityCats.map((cat) => {
        const catItems = list.filter((i) => i.category === cat.id);
        if (!catItems.length) return '';
        return `
          <div class="spt-aarti-group-hdr">
            <span>❀ ${cat.icon} ${Utils.escapeHtml(cat.name)}</span>
            <span class="badge rounded-pill" style="background:var(--sp-primary);color:#fff;">${catItems.length}</span>
          </div>
          <div class="row g-2 mb-2">
            ${catItems.map(renderItemCard).join('')}
          </div>
        `;
      }).join('');
      if (groupsHtml) return groupsHtml;
    }

    return `
      <div class="row g-2">
        ${list.map(renderItemCard).join('')}
      </div>
    `;
  }

  function renderReadingScreen(container, item, prevItem, nextItem) {
    const isFav = favorites.includes(item.id);
    const modeClass = prefs.readingMode === 'sepia'
      ? 'spt-aarti-reader-sepia'
      : (prefs.readingMode === 'night' ? 'spt-aarti-reader-night' : '');
    const modeBg = prefs.readingMode === 'sepia'
      ? 'background:#fbf3e4;color:#3d2c1d;border-color:#e5d3b3;'
      : (prefs.readingMode === 'night' ? 'background:#140f0c;color:#f4e9d8;border-color:#3a2b1e;' : '');

    const verses = Array.isArray(item.verses) && item.verses.length
      ? item.verses
      : String(item.text || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);

    container.innerHTML = `
      <div class="spt-aarti-shell ${modeClass}" style="${modeBg}">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 mb-3 border-bottom" style="border-color:var(--sp-border) !important;">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiBackBtn"><i class="bi bi-arrow-left me-1"></i>सर्व आरत्या</button>
          <div class="d-flex flex-wrap align-items-center gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiFontDec" title="Decrease Font">A-</button>
            <span class="small px-1">${prefs.fontSize}px</span>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiFontInc" title="Increase Font">A+</button>
            <select class="form-select form-select-sm" id="aartiReadMode" style="width:auto;">
              <option value="default" ${prefs.readingMode === 'default' ? 'selected' : ''}>Spiritual</option>
              <option value="sepia" ${prefs.readingMode === 'sepia' ? 'selected' : ''}>Sepia</option>
              <option value="night" ${prefs.readingMode === 'night' ? 'selected' : ''}>Night</option>
            </select>
            <button type="button" class="btn btn-sm ${isFav ? 'btn-warning' : 'btn-outline-secondary'}" id="aartiReadFavBtn"><i class="bi bi-star${isFav ? '-fill' : ''}"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiCopyBtn" title="Copy"><i class="bi bi-clipboard"></i></button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="aartiShareBtn" title="Share"><i class="bi bi-share"></i></button>
          </div>
        </div>

        <div class="spt-aarti-reader-hdr mb-3">
          <div class="fs-2 mb-1">${item.icon || '🪔'}</div>
          <h3 class="fw-bold mb-1" style="color:var(--sp-primary-dark);">${Utils.escapeHtml(item.title)}</h3>
          <div class="small" style="color:var(--sp-muted);">
            <span class="badge rounded-pill me-1" style="background:var(--sp-primary);color:#fff;">${Utils.escapeHtml(item.sectionLabel || 'आरती')}</span>
            <span>${Utils.escapeHtml(item.categoryLabel || '')}</span>
          </div>
        </div>

        <div class="py-1" id="aartiVersesBody">
          ${verses.map((v) => `
            <div class="spt-aarti-verse" style="font-size:${prefs.fontSize}px;">${Utils.escapeHtml(v)}</div>
          `).join('')}
        </div>

        <div class="d-flex justify-content-between gap-2 mt-4 pt-3 border-top" style="border-color:var(--sp-border) !important;">
          <button type="button" class="btn btn-outline-secondary ${prevItem ? '' : 'disabled'}" id="aartiPrevBtn">
            <i class="bi bi-chevron-left me-1"></i>${prevItem ? Utils.escapeHtml(prevItem.title.slice(0, 22)) : 'Previous'}
          </button>
          <button type="button" class="btn btn-warning fw-semibold ${nextItem ? '' : 'disabled'}" id="aartiNextBtn">
            ${nextItem ? Utils.escapeHtml(nextItem.title.slice(0, 22)) : 'Next'}<i class="bi bi-chevron-right ms-1"></i>
          </button>
        </div>
      </div>
    `;

    container.querySelector('#aartiBackBtn')?.addEventListener('click', () => { readingId = null; renderAartiView(); });
    container.querySelector('#aartiFontDec')?.addEventListener('click', async () => {
      prefs.fontSize = Math.max(14, prefs.fontSize - 2);
      await savePrefs();
      renderAartiView();
    });
    container.querySelector('#aartiFontInc')?.addEventListener('click', async () => {
      prefs.fontSize = Math.min(32, prefs.fontSize + 2);
      await savePrefs();
      renderAartiView();
    });
    container.querySelector('#aartiReadMode')?.addEventListener('change', async (e) => {
      prefs.readingMode = e.target.value;
      await savePrefs();
      renderAartiView();
    });
    container.querySelector('#aartiReadFavBtn')?.addEventListener('click', async () => {
      const idx = favorites.indexOf(item.id);
      if (idx >= 0) favorites.splice(idx, 1);
      else favorites.unshift(item.id);
      await saveFavorites();
      renderAartiView();
    });
    container.querySelector('#aartiCopyBtn')?.addEventListener('click', () => {
      Utils.copyToClipboard(`${item.title}\n\n${item.text}`, 'Prayer copied');
    });
    container.querySelector('#aartiShareBtn')?.addEventListener('click', async () => {
      const shareText = `${item.title}\n\n${item.text}\n\n— Shared via V-SmartApp by VinnerTECH`;
      if (navigator.share) {
        try { await navigator.share({ title: item.title, text: shareText }); return; } catch (_) {}
      }
      Utils.copyToClipboard(shareText, 'Prayer copied to share');
    });
    container.querySelector('#aartiPrevBtn')?.addEventListener('click', () => { if (prevItem) openPrayer(prevItem.id); });
    container.querySelector('#aartiNextBtn')?.addEventListener('click', () => { if (nextItem) openPrayer(nextItem.id); });
  }

  function renderChantingHtml() {
    const pct = Math.min(100, Math.round((chantState.count / Math.max(1, chantState.target)) * 100));
    const r = 74;
    const circ = 2 * Math.PI * r;
    const dashOffset = circ * (1 - pct / 100);

    return `
      <div class="p-3 p-md-4 text-center rounded-4" style="background:var(--sp-card);border:1px solid var(--sp-border);">
        <h5 class="fw-bold mb-1" style="color:var(--sp-primary-dark);">📿 जप माळ (Japa Mala Counter)</h5>
        <p class="small mb-3" style="color:var(--sp-muted);">Tap the sacred bead circle on every mantra chant (${chantState.target} beads = 1 Mala)</p>

        <div class="d-inline-flex position-relative align-items-center justify-content-center mb-3" style="width:190px;height:190px;cursor:pointer;" id="chantTapBtn" role="button" tabindex="0">
          <svg width="190" height="190" viewBox="0 0 190 190">
            <circle cx="95" cy="95" r="${r}" fill="none" stroke="rgba(216,67,21,0.16)" stroke-width="14"></circle>
            <circle cx="95" cy="95" r="${r}" fill="none" stroke="#d84315" stroke-width="14" stroke-linecap="round"
              stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"
              transform="rotate(-90 95 95)" style="transition:stroke-dashoffset 0.2s ease;"></circle>
          </svg>
          <div class="position-absolute text-center">
            <div class="display-5 fw-bold" style="color:var(--sp-primary);">${chantState.count}</div>
            <div class="small fw-semibold" style="color:var(--sp-muted);">/ ${chantState.target}</div>
          </div>
        </div>

        <div class="d-flex justify-content-center gap-3 mb-3">
          <div class="px-3 py-2 rounded-3" style="background:rgba(216,67,21,0.08);border:1px solid var(--sp-border);">
            <div class="fs-4 fw-bold" style="color:var(--sp-primary);">${chantState.malas}</div>
            <div class="small" style="color:var(--sp-muted);">Completed Malas</div>
          </div>
          <div class="px-3 py-2 rounded-3" style="background:rgba(201,153,42,0.1);border:1px solid var(--sp-border);">
            <div class="fs-4 fw-bold" style="color:var(--sp-accent);">${chantState.malas * chantState.target + chantState.count}</div>
            <div class="small" style="color:var(--sp-muted);">Total Chants</div>
          </div>
        </div>

        <div class="d-flex flex-wrap justify-content-center gap-2 mb-3">
          <button type="button" class="btn btn-warning fw-bold px-4" id="chantPlusBtn">+1 जप (Chant)</button>
          <button type="button" class="btn btn-outline-secondary" id="chantUndoBtn">-1</button>
          <button type="button" class="btn btn-outline-danger" id="chantResetBtn">Reset Count</button>
        </div>

        <div class="d-flex flex-wrap justify-content-center align-items-center gap-3 small">
          <label class="d-flex align-items-center gap-1">Target:
            <select class="form-select form-select-sm" id="chantTargetInp" style="width:auto;">
              ${[27, 54, 108, 216].map((n) => `<option value="${n}" ${chantState.target === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </label>
          <label class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="chantSoundChk" ${chantState.soundOn ? 'checked' : ''}>
            <span class="form-check-label">Bell Chime</span>
          </label>
        </div>
      </div>
    `;
  }

  function bindListEvents(container) {
    container.querySelectorAll('[data-atab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.getAttribute('data-atab');
        activeCategory = 'all';
        renderAartiView();
      });
    });

    container.querySelectorAll('[data-acat]').forEach((b) => {
      b.addEventListener('click', () => {
        activeCategory = b.getAttribute('data-acat');
        renderAartiView();
      });
    });

    const searchInp = container.querySelector('#aartiSearchInp');
    if (searchInp) {
      searchInp.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        const host = container.querySelector('#aartiListHost');
        if (host) {
          host.innerHTML = renderCardsHtml(getFilteredItems(), getData().categories);
          bindCardClicks(host);
        }
      });
    }

    bindCardClicks(container);

    // Chanting events
    const doIncrement = async (delta) => {
      chantState.count = Math.max(0, chantState.count + delta);
      if (chantState.count >= chantState.target) {
        chantState.malas += 1;
        chantState.count = 0;
        playChime();
        Utils.showToast(`Mala #${chantState.malas} completed! 🙏`, 'success');
      }
      await saveChant();
      renderAartiView();
    };
    container.querySelector('#chantTapBtn')?.addEventListener('click', () => doIncrement(1));
    container.querySelector('#chantPlusBtn')?.addEventListener('click', () => doIncrement(1));
    container.querySelector('#chantUndoBtn')?.addEventListener('click', () => doIncrement(-1));
    container.querySelector('#chantResetBtn')?.addEventListener('click', async () => {
      chantState.count = 0;
      await saveChant();
      renderAartiView();
    });
    container.querySelector('#chantTargetInp')?.addEventListener('change', async (e) => {
      chantState.target = Math.max(1, parseInt(e.target.value, 10) || 108);
      await saveChant();
      renderAartiView();
    });
    container.querySelector('#chantSoundChk')?.addEventListener('change', async (e) => {
      chantState.soundOn = e.target.checked;
      await saveChant();
    });
  }

  function bindCardClicks(rootEl) {
    rootEl.querySelectorAll('[data-aopen]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-afav]')) return;
        openPrayer(el.getAttribute('data-aopen'));
      });
    });
    rootEl.querySelectorAll('[data-afav]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.getAttribute('data-afav');
        const idx = favorites.indexOf(id);
        if (idx >= 0) favorites.splice(idx, 1);
        else favorites.unshift(id);
        await saveFavorites();
        renderAartiView();
      });
    });

    container.querySelector('#aartiCustomizeBtn')?.addEventListener('click', () => {
      customizingAarti = !customizingAarti;
      renderAartiView();
    });
    container.querySelector('#aartiResetCustomBtn')?.addEventListener('click', async () => {
      priorityIds = [];
      hiddenIds = [];
      await Promise.all([savePriority(), saveHidden()]);
      Utils.showToast('Aarti screen customizations reset', 'info');
      renderAartiView();
    });
    container.querySelectorAll('[data-apri]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.getAttribute('data-apri');
        const idx = priorityIds.indexOf(id);
        if (idx >= 0) priorityIds.splice(idx, 1);
        else priorityIds.push(id);
        await savePriority();
        renderAartiView();
      });
    });
    container.querySelectorAll('[data-apriup]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.getAttribute('data-apriup');
        const i = priorityIds.indexOf(id);
        if (i > 0) {
          [priorityIds[i - 1], priorityIds[i]] = [priorityIds[i], priorityIds[i - 1]];
          await savePriority();
          renderAartiView();
        }
      });
    });
    container.querySelectorAll('[data-apridn]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.getAttribute('data-apridn');
        const i = priorityIds.indexOf(id);
        if (i >= 0 && i < priorityIds.length - 1) {
          [priorityIds[i + 1], priorityIds[i]] = [priorityIds[i], priorityIds[i + 1]];
          await savePriority();
          renderAartiView();
        }
      });
    });
    container.querySelectorAll('[data-ahide]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.getAttribute('data-ahide');
        const idx = hiddenIds.indexOf(id);
        if (idx >= 0) hiddenIds.splice(idx, 1);
        else hiddenIds.push(id);
        await saveHidden();
        renderAartiView();
      });
    });
  }

  return {
    init,
    reload,
    renderAartiView,
    openPrayer,
    isReadingOpen: () => Boolean(readingId),
    closeReading: () => { readingId = null; renderAartiView(); },
    getFavorites: () => favorites
  };
})();
