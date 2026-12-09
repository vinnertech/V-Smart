/**
 * V-SmartApp by VinnerTECH - Marathi Aarti Sangrah, Hindu Prayers & Japa Mala Counter
 */
window.SPT = window.SPT || {};

window.SPT.Aarti = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let activeTab = 'all'; // 'all' | 'favorites' | 'recent' | 'chanting'
  let activeCategory = 'all';
  let searchQuery = '';
  let readingId = null;
  let favorites = [];
  let recentIds = [];
  let prefs = { fontSize: 19, readingMode: 'default' };
  let chantState = { count: 0, target: 108, malas: 0, soundOn: true };

  function getData() {
    return window.SPT.AARTI_DATA || { categories: [], items: [] };
  }

  async function init() {
    await reload();
  }

  async function reload() {
    const [favRec, recRec, prefRec, chRec] = await Promise.all([
      DB.get(DB.STORES.APP_SETTINGS, 'prayerFavorites'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerRecent'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerPrefs'),
      DB.get(DB.STORES.APP_SETTINGS, 'prayerChanting')
    ]);
    favorites = Array.isArray(favRec?.value) ? favRec.value : [];
    recentIds = Array.isArray(recRec?.value) ? recRec.value : [];
    if (prefRec?.value) prefs = { ...prefs, ...prefRec.value };
    if (chRec?.value) chantState = { ...chantState, ...chRec.value };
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
    let list = items;
    if (activeTab === 'favorites') {
      list = list.filter((i) => favorites.includes(i.id));
    } else if (activeTab === 'recent') {
      list = recentIds.map((id) => items.find((i) => i.id === id)).filter(Boolean);
    } else if (activeCategory !== 'all') {
      list = list.filter((i) => i.category === activeCategory);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((i) => (`${i.title} ${i.subtitle || ''} ${i.categoryLabel || ''} ${i.text}`).toLowerCase().includes(q));
    }
    return list;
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

    container.innerHTML = `
      <div class="spt-card p-3 mb-3" style="background: linear-gradient(135deg, rgba(249,115,22,0.12), rgba(245,158,11,0.1)); border-color: rgba(249,115,22,0.25);">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div>
            <h5 class="fw-bold mb-1"><span class="me-2">🙏</span>मराठी आरती संग्रह व हिंदू स्तोत्र</h5>
            <div class="small text-muted">${items.length} Offline Aartis, Mantras, Stotras, Haripath &amp; Japa Mala Counter</div>
          </div>
          <div class="btn-group btn-group-sm" role="group">
            <button type="button" class="btn ${activeTab === 'all' ? 'btn-primary' : 'btn-outline-primary'}" data-atab="all">All (${items.length})</button>
            <button type="button" class="btn ${activeTab === 'favorites' ? 'btn-primary' : 'btn-outline-primary'}" data-atab="favorites"><i class="bi bi-star-fill me-1"></i>Fav (${favorites.length})</button>
            <button type="button" class="btn ${activeTab === 'recent' ? 'btn-primary' : 'btn-outline-primary'}" data-atab="recent">Recent</button>
            <button type="button" class="btn ${activeTab === 'chanting' ? 'btn-primary' : 'btn-outline-primary'}" data-atab="chanting">📿 जप माळ</button>
          </div>
        </div>
      </div>

      ${activeTab === 'chanting' ? renderChantingHtml() : `
        ${daily && activeTab === 'all' && !searchQuery.trim() && activeCategory === 'all' ? `
          <div class="spt-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2 border-warning-subtle">
            <div class="d-flex align-items-center gap-3 min-w-0">
              <span class="fs-3">${daily.icon || '🙏'}</span>
              <div class="min-w-0">
                <div class="small fw-bold text-warning text-uppercase">आजची आरती / Daily Prayer</div>
                <div class="fw-bold text-truncate">${Utils.escapeHtml(daily.title)}</div>
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-warning fw-semibold" data-aopen="${daily.id}">वाचा (Read)</button>
          </div>
        ` : ''}

        <div class="spt-card p-3 mb-3">
          <div class="input-group mb-2">
            <span class="input-group-text bg-transparent"><i class="bi bi-search"></i></span>
            <input type="search" class="form-control" id="aartiSearchInp" placeholder="आरती, स्तोत्र किंवा मंत्र शोधा (Search Marathi / English)..." value="${Utils.escapeHtml(searchQuery)}">
          </div>
          ${activeTab === 'all' ? `
            <div class="d-flex flex-nowrap overflow-auto gap-1 pb-1" style="scrollbar-width:thin;">
              ${categories.map((c) => `
                <button type="button" class="btn btn-sm flex-shrink-0 ${activeCategory === c.id ? 'btn-primary' : 'btn-outline-secondary'} rounded-pill px-3" data-acat="${c.id}">
                  <span class="me-1">${c.icon}</span>${Utils.escapeHtml(c.name)}
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div id="aartiListHost">
          ${renderCardsHtml(filtered)}
        </div>
      `}
    `;

    bindListEvents(container);
  }

  function renderCardsHtml(list) {
    if (!list.length) {
      return `
        <div class="spt-empty-state">
          <i class="bi bi-book"></i>
          <h6 class="fw-bold">No Prayers Found</h6>
          <p class="small text-muted mb-0">Try a different search keyword or category.</p>
        </div>
      `;
    }
    return `
      <div class="row g-2">
        ${list.map((item) => {
          const isFav = favorites.includes(item.id);
          return `
            <div class="col-12 col-sm-6 col-lg-4">
              <div class="spt-card spt-card-hover p-3 h-100 d-flex align-items-center justify-content-between gap-2" data-aopen="${item.id}" role="button" tabindex="0">
                <div class="d-flex align-items-center gap-3 min-w-0">
                  <span class="fs-3 flex-shrink-0">${item.icon || '🙏'}</span>
                  <div class="min-w-0">
                    <div class="fw-bold text-truncate">${Utils.escapeHtml(item.title)}</div>
                    <div class="small text-muted text-truncate">${Utils.escapeHtml(item.categoryLabel || '')}</div>
                  </div>
                </div>
                <button type="button" class="btn btn-sm border-0 p-1 ${isFav ? 'text-warning' : 'text-muted'}" data-afav="${item.id}" title="Favorite">
                  <i class="bi bi-star${isFav ? '-fill' : ''}"></i>
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderReadingScreen(container, item, prevItem, nextItem) {
    const isFav = favorites.includes(item.id);
    const modeStyle = prefs.readingMode === 'sepia'
      ? 'background:#fbf3e4;color:#3d2c1d;border-color:#e5d3b3;'
      : (prefs.readingMode === 'night' ? 'background:#16120e;color:#f4e9d8;border-color:#3a2b1e;' : '');

    container.innerHTML = `
      <div class="spt-card p-2 p-md-3 mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiBackBtn"><i class="bi bi-arrow-left me-1"></i>All Prayers</button>
          <div class="d-flex flex-wrap align-items-center gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiFontDec" title="Decrease Font">A-</button>
            <span class="small px-1 text-muted">${prefs.fontSize}px</span>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiFontInc" title="Increase Font">A+</button>
            <select class="form-select form-select-sm" id="aartiReadMode" style="width:auto;">
              <option value="default" ${prefs.readingMode === 'default' ? 'selected' : ''}>Theme</option>
              <option value="sepia" ${prefs.readingMode === 'sepia' ? 'selected' : ''}>Sepia</option>
              <option value="night" ${prefs.readingMode === 'night' ? 'selected' : ''}>Night</option>
            </select>
            <button type="button" class="btn btn-sm ${isFav ? 'btn-warning' : 'btn-outline-secondary'}" id="aartiReadFavBtn"><i class="bi bi-star${isFav ? '-fill' : ''}"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="aartiCopyBtn" title="Copy"><i class="bi bi-clipboard"></i></button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="aartiShareBtn" title="Share"><i class="bi bi-share"></i></button>
          </div>
        </div>
      </div>

      <div class="spt-card p-4 p-md-5 mb-3" style="${modeStyle}">
        <div class="text-center mb-4">
          <span class="badge bg-warning-subtle text-warning mb-2">${Utils.escapeHtml(item.categoryLabel)}</span>
          <h3 class="fw-bold mb-1">${item.icon || '🙏'} ${Utils.escapeHtml(item.title)}</h3>
          ${item.author ? `<div class="small opacity-75">— ${Utils.escapeHtml(item.author)}</div>` : ''}
        </div>
        <div class="mx-auto" style="max-width:680px;font-size:${prefs.fontSize}px;line-height:2.0;white-space:pre-line;text-align:center;font-family:'Noto Sans Devanagari','Kohinoor Devanagari','Mangal',system-ui,sans-serif;">${Utils.escapeHtml(item.text)}</div>
      </div>

      <div class="d-flex justify-content-between gap-2">
        <button type="button" class="btn btn-outline-secondary ${prevItem ? '' : 'disabled'}" id="aartiPrevBtn">
          <i class="bi bi-chevron-left me-1"></i>${prevItem ? Utils.escapeHtml(prevItem.title.slice(0, 22)) : 'Previous'}
        </button>
        <button type="button" class="btn btn-outline-primary ${nextItem ? '' : 'disabled'}" id="aartiNextBtn">
          ${nextItem ? Utils.escapeHtml(nextItem.title.slice(0, 22)) : 'Next'}<i class="bi bi-chevron-right ms-1"></i>
        </button>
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
    if (prevItem) container.querySelector('#aartiPrevBtn')?.addEventListener('click', () => openPrayer(prevItem.id));
    if (nextItem) container.querySelector('#aartiNextBtn')?.addEventListener('click', () => openPrayer(nextItem.id));
  }

  function renderChantingHtml() {
    const pct = Math.min(100, (chantState.count / Math.max(1, chantState.target)) * 100);
    const r = 68;
    const c = 2 * Math.PI * r;
    const dash = (pct / 100) * c;
    return `
      <div class="spt-card p-4 text-center mx-auto" style="max-width:460px;">
        <h5 class="fw-bold mb-1">📿 जप माळ (Japa Mala Counter)</h5>
        <p class="small text-muted mb-3">Tap the counter during chanting. Tracks Malas (108 beads) offline.</p>

        <div class="position-relative d-inline-flex align-items-center justify-content-center mb-3" id="chantTapBtn" role="button" tabindex="0" style="cursor:pointer;">
          <svg width="170" height="170" viewBox="0 0 170 170">
            <circle cx="85" cy="85" r="${r}" fill="none" stroke="var(--spt-border)" stroke-width="12"/>
            <circle cx="85" cy="85" r="${r}" fill="none" stroke="#f97316" stroke-width="12" stroke-linecap="round"
              stroke-dasharray="${dash.toFixed(2)} ${(c - dash).toFixed(2)}" transform="rotate(-90 85 85)"/>
          </svg>
          <div class="position-absolute text-center">
            <div class="display-5 fw-bold text-primary" id="chantCountVal">${chantState.count}</div>
            <div class="small text-muted">/ ${chantState.target}</div>
          </div>
        </div>

        <div class="mb-3">
          <span class="badge bg-warning-subtle text-warning px-3 py-2">Completed Malas: <strong>${chantState.malas}</strong></span>
        </div>

        <div class="d-flex justify-content-center gap-2 mb-3">
          <button type="button" class="btn btn-primary btn-lg px-4" id="chantPlusBtn">+1 जप (Tap)</button>
          <button type="button" class="btn btn-outline-secondary" id="chantUndoBtn">-1</button>
          <button type="button" class="btn btn-outline-danger" id="chantResetBtn">Reset</button>
        </div>

        <div class="row g-2 small text-start border-top pt-3">
          <div class="col-6">
            <label class="form-label mb-0 fw-semibold">Target Beads</label>
            <input type="number" min="1" class="form-control form-control-sm" id="chantTargetInp" value="${chantState.target}">
          </div>
          <div class="col-6 d-flex align-items-end">
            <div class="form-check form-switch mb-1">
              <input class="form-check-input" type="checkbox" id="chantSoundChk" ${chantState.soundOn ? 'checked' : ''}>
              <label class="form-check-label">Bell Chime</label>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function bindListEvents(container) {
    container.querySelectorAll('[data-atab]').forEach((b) => {
      b.addEventListener('click', () => { activeTab = b.getAttribute('data-atab'); renderAartiView(); });
    });
    container.querySelectorAll('[data-acat]').forEach((b) => {
      b.addEventListener('click', () => { activeCategory = b.getAttribute('data-acat'); renderAartiView(); });
    });

    const searchInp = container.querySelector('#aartiSearchInp');
    if (searchInp) {
      searchInp.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        const host = container.querySelector('#aartiListHost');
        if (host) {
          host.innerHTML = renderCardsHtml(getFilteredItems());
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
  }

  return {
    init,
    reload,
    renderAartiView,
    openPrayer,
    getFavorites: () => favorites
  };
})();
