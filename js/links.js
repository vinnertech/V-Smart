/**
 * Smart Productivity Toolkit - Smart Link Saver & Web Share Target Handler
 */
window.SPT = window.SPT || {};

window.SPT.Links = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let linksCache = [];
  let categoriesCache = [];
  let activeFolder = 'active'; // 'active' | 'favorites' | 'archived'
  let searchQuery = '';
  let filterCategory = '';
  let sortBy = 'createdAt';
  let formDraft = null; // { id?, title, url, description, category, tags, notes, isShareTarget? }

  const DEFAULT_CATEGORIES = ['General', 'Work', 'Reading', 'Tools', 'Videos', 'Shopping'];

  async function loadData() {
    const [links, cats] = await Promise.all([
      DB.getAll(DB.STORES.LINKS),
      DB.getAll(DB.STORES.LINK_CATEGORIES)
    ]);
    linksCache = links;
    if (cats.length === 0) {
      for (const name of DEFAULT_CATEGORIES) {
        const c = { id: Utils.generateId('lcat'), name };
        await DB.put(DB.STORES.LINK_CATEGORIES, c);
        cats.push(c);
      }
    }
    categoriesCache = cats;
  }

  function getFilteredLinks() {
    let list = linksCache.filter((l) => {
      if (activeFolder === 'archived') return Boolean(l.archived);
      if (l.archived) return false;
      if (activeFolder === 'favorites') return Boolean(l.favorite);
      return true;
    });

    if (filterCategory) list = list.filter((l) => l.category === filterCategory);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((l) => {
        const hay = `${l.title || ''} ${l.url || ''} ${l.description || ''} ${l.notes || ''} ${(l.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }

    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return list;
  }

  function openNewLinkForm(prefill = {}) {
    formDraft = {
      id: null,
      title: prefill.title || '',
      url: prefill.url || '',
      description: prefill.description || '',
      category: prefill.category || 'General',
      tags: Array.isArray(prefill.tags) ? prefill.tags.join(', ') : (prefill.tags || ''),
      notes: prefill.notes || '',
      isShareTarget: Boolean(prefill.isShareTarget)
    };
    renderLinksView();
  }

  function handleIncomingShare({ title, text, url }) {
    let resolvedUrl = Utils.normalizeUrl(url || '');
    if (!resolvedUrl && text) {
      const found = Utils.extractUrlsFromText(text);
      if (found.length > 0) resolvedUrl = found[0];
    }
    let cleanDesc = (text || '').trim();
    if (resolvedUrl && cleanDesc.includes(resolvedUrl)) {
      cleanDesc = cleanDesc.replace(resolvedUrl, '').trim();
    }
    openNewLinkForm({
      title: (title || '').trim(),
      url: resolvedUrl,
      description: cleanDesc,
      isShareTarget: true
    });
  }

  function renderLinksView() {
    const container = document.getElementById('view-links');
    if (!container) return;

    const filtered = getFilteredLinks();

    container.innerHTML = `
      ${formDraft ? renderLinkFormHtml(formDraft) : ''}

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="btn-group" role="group">
          <button class="btn btn-sm ${activeFolder === 'active' ? 'btn-primary' : 'btn-outline-secondary'}" data-lfolder="active">All Links</button>
          <button class="btn btn-sm ${activeFolder === 'favorites' ? 'btn-primary' : 'btn-outline-secondary'}" data-lfolder="favorites"><i class="bi bi-star-fill me-1"></i>Favorites</button>
          <button class="btn btn-sm ${activeFolder === 'archived' ? 'btn-primary' : 'btn-outline-secondary'}" data-lfolder="archived"><i class="bi bi-archive me-1"></i>Archived</button>
        </div>
        <button type="button" class="btn btn-sm btn-primary" id="linkAddBtn">
          <i class="bi bi-plus-lg me-1"></i>Save Link
        </button>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2">
          <div class="col-12 col-md-5">
            <input type="search" class="form-control" id="linkSearchInput" placeholder="Search title, URL, description, tags..." value="${Utils.escapeHtml(searchQuery)}">
          </div>
          <div class="col-6 col-md-4">
            <select class="form-select" id="linkCatFilter">
              <option value="">All Categories</option>
              ${categoriesCache.map((c) => `<option value="${Utils.escapeHtml(c.name)}" ${filterCategory === c.name ? 'selected' : ''}>${Utils.escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-6 col-md-3">
            <select class="form-select" id="linkSortSelect">
              <option value="createdAt" ${sortBy === 'createdAt' ? 'selected' : ''}>Newest First</option>
              <option value="title" ${sortBy === 'title' ? 'selected' : ''}>Title A – Z</option>
            </select>
          </div>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-bookmark-star"></i>
          <h6 class="fw-bold">No Saved Links Yet</h6>
          <p class="text-muted small mb-3">Save important websites manually or share them directly from Android apps when installed as a PWA.</p>
          <button type="button" class="btn btn-primary btn-sm" id="linkEmptyAddBtn"><i class="bi bi-plus-lg me-1"></i>Save Your First Link</button>
        </div>
      ` : `
        <div class="row g-3">
          ${filtered.map((l) => `
            <div class="col-12 col-md-6 col-xl-4">
              <div class="spt-card spt-card-hover p-3 h-100 d-flex flex-column">
                <div class="d-flex align-items-start justify-content-between gap-2 mb-1">
                  <h6 class="fw-bold mb-0 text-truncate">
                    ${l.pinned ? '<i class="bi bi-pin-angle-fill text-primary me-1"></i>' : ''}
                    ${Utils.escapeHtml(l.title || l.url)}
                  </h6>
                  <button type="button" class="btn btn-sm p-0 border-0 bg-transparent ${l.favorite ? 'text-warning' : 'text-muted'}" data-lfav="${l.id}" title="Favorite">
                    <i class="bi bi-star${l.favorite ? '-fill' : ''}"></i>
                  </button>
                </div>
                <a href="${Utils.escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="small text-primary text-truncate mb-2 d-block">${Utils.escapeHtml(l.url)}</a>
                ${l.description ? `<p class="small text-muted mb-2">${Utils.escapeHtml(l.description)}</p>` : ''}
                ${l.notes ? `<div class="small bg-body-tertiary p-2 rounded-2 mb-2 text-muted">${Utils.escapeHtml(l.notes)}</div>` : ''}
                <div class="d-flex flex-wrap gap-1 mb-2 mt-auto">
                  <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(l.category || 'General')}</span>
                  ${(l.tags || []).map((t) => `<span class="badge bg-secondary-subtle text-secondary">#${Utils.escapeHtml(t)}</span>`).join('')}
                </div>
                <div class="d-flex align-items-center justify-content-between pt-2 border-top small text-muted">
                  <span>${Utils.formatDate(l.createdAt)}</span>
                  <div class="d-flex gap-1">
                    <button class="btn btn-sm btn-outline-primary" data-lopen="${l.id}" title="Open URL"><i class="bi bi-box-arrow-up-right"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-lcopy="${l.id}" title="Copy URL"><i class="bi bi-clipboard"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-lshare="${l.id}" title="Share"><i class="bi bi-share"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-lpin="${l.id}" title="Pin"><i class="bi bi-pin-angle"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-ledit="${l.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-secondary" data-larch="${l.id}" title="${l.archived ? 'Unarchive' : 'Archive'}"><i class="bi bi-archive"></i></button>
                    <button class="btn btn-sm btn-outline-danger" data-ldel="${l.id}" title="Delete"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;

    bindEvents(container);
  }

  function renderLinkFormHtml(draft) {
    return `
      <div class="spt-card p-3 p-md-4 mb-4 border-primary">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h5 class="fw-bold mb-0">
            <i class="bi bi-bookmark-plus-fill text-primary me-2"></i>
            ${draft.isShareTarget ? 'Save Shared Link' : (draft.id ? 'Edit Saved Link' : 'Save New Link')}
          </h5>
          <button type="button" class="btn-close" id="linkFormCancelTop"></button>
        </div>
        ${draft.isShareTarget ? `<div class="alert alert-info py-2 small mb-3"><i class="bi bi-share-fill me-1"></i>Captured from system Share Sheet. Review details and click Save.</div>` : ''}
        <form id="linkSaveForm" class="row g-3">
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Website URL *</label>
            <input type="url" class="form-control" id="lfUrl" required placeholder="https://example.com" value="${Utils.escapeHtml(draft.url)}">
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Link Title *</label>
            <input type="text" class="form-control" id="lfTitle" required placeholder="e.g., Useful Reference" value="${Utils.escapeHtml(draft.title)}">
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Category</label>
            <div class="input-group">
              <select class="form-select" id="lfCategory">
                ${categoriesCache.map((c) => `<option value="${Utils.escapeHtml(c.name)}" ${draft.category === c.name ? 'selected' : ''}>${Utils.escapeHtml(c.name)}</option>`).join('')}
              </select>
              <button class="btn btn-outline-secondary" type="button" id="lfAddCatBtn">+</button>
            </div>
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Tags (comma separated)</label>
            <input type="text" class="form-control" id="lfTags" placeholder="dev, docs, tutorial" value="${Utils.escapeHtml(draft.tags)}">
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Description</label>
            <textarea class="form-control" id="lfDesc" rows="2" placeholder="Short description...">${Utils.escapeHtml(draft.description)}</textarea>
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label small fw-semibold">Custom Notes</label>
            <textarea class="form-control" id="lfNotes" rows="2" placeholder="Personal notes about this link...">${Utils.escapeHtml(draft.notes)}</textarea>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2">
            <button type="button" class="btn btn-outline-secondary" id="linkFormCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-primary"><i class="bi bi-check2 me-1"></i>Save Link</button>
          </div>
        </form>
      </div>
    `;
  }

  function bindEvents(container) {
    container.querySelectorAll('[data-lfolder]').forEach((b) => {
      b.addEventListener('click', () => {
        activeFolder = b.getAttribute('data-lfolder');
        renderLinksView();
      });
    });

    container.querySelector('#linkAddBtn')?.addEventListener('click', () => openNewLinkForm());
    container.querySelector('#linkEmptyAddBtn')?.addEventListener('click', () => openNewLinkForm());
    container.querySelector('#linkFormCancelBtn')?.addEventListener('click', () => { formDraft = null; renderLinksView(); });
    container.querySelector('#linkFormCancelTop')?.addEventListener('click', () => { formDraft = null; renderLinksView(); });

    container.querySelector('#lfAddCatBtn')?.addEventListener('click', async () => {
      const name = window.prompt('New link category:');
      if (!name || !name.trim()) return;
      const clean = name.trim();
      if (!categoriesCache.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
        const c = { id: Utils.generateId('lcat'), name: clean };
        await DB.put(DB.STORES.LINK_CATEGORIES, c);
        categoriesCache.push(c);
      }
      if (formDraft) formDraft.category = clean;
      renderLinksView();
    });

    container.querySelector('#linkSaveForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawUrl = container.querySelector('#lfUrl').value.trim();
      const normUrl = Utils.normalizeUrl(rawUrl);
      if (!normUrl) {
        Utils.showToast('Please enter a valid http:// or https:// URL', 'error');
        return;
      }

      // Duplicate URL detection
      const duplicate = linksCache.find((l) => l.url.toLowerCase() === normUrl.toLowerCase() && l.id !== formDraft.id);
      if (duplicate) {
        const proceed = await Utils.confirmDialog({
          title: 'Duplicate URL Detected',
          message: `This URL is already saved as "${duplicate.title}". Do you still want to save a duplicate?`,
          confirmText: 'Save Anyway',
          confirmVariant: 'warning'
        });
        if (!proceed) return;
      }

      const now = Date.now();
      const existing = formDraft.id ? linksCache.find((l) => l.id === formDraft.id) : null;
      const tags = container.querySelector('#lfTags').value.split(',').map((t) => t.trim()).filter(Boolean);
      const record = {
        id: existing ? existing.id : Utils.generateId('link'),
        title: container.querySelector('#lfTitle').value.trim() || normUrl,
        url: normUrl,
        description: container.querySelector('#lfDesc').value.trim(),
        category: container.querySelector('#lfCategory').value || 'General',
        tags: Array.from(new Set(tags)),
        notes: container.querySelector('#lfNotes').value.trim(),
        favorite: existing ? existing.favorite : false,
        pinned: existing ? existing.pinned : false,
        archived: existing ? existing.archived : false,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };

      await DB.put(DB.STORES.LINKS, record);
      if (existing) {
        linksCache = linksCache.map((l) => (l.id === record.id ? record : l));
      } else {
        linksCache.unshift(record);
      }
      if (window.SPT.App) window.SPT.App.recordRecent('link', record.id, record.title);
      formDraft = null;
      Utils.showToast('Link saved', 'success');
      renderLinksView();
    });

    container.querySelector('#linkSearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderLinksView();
    });
    container.querySelector('#linkCatFilter')?.addEventListener('change', (e) => {
      filterCategory = e.target.value;
      renderLinksView();
    });
    container.querySelector('#linkSortSelect')?.addEventListener('change', (e) => {
      sortBy = e.target.value;
      renderLinksView();
    });

    container.querySelectorAll('[data-lopen]').forEach((b) => {
      b.addEventListener('click', () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-lopen'));
        if (l && Utils.isValidUrl(l.url)) {
          window.open(l.url, '_blank', 'noopener,noreferrer');
          if (window.SPT.App) window.SPT.App.recordRecent('link', l.id, l.title);
        }
      });
    });

    container.querySelectorAll('[data-lcopy]').forEach((b) => {
      b.addEventListener('click', () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-lcopy'));
        if (l) Utils.copyToClipboard(l.url, 'URL copied');
      });
    });

    container.querySelectorAll('[data-lshare]').forEach((b) => {
      b.addEventListener('click', async () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-lshare'));
        if (!l) return;
        if (navigator.share) {
          try {
            await navigator.share({ title: l.title, text: l.description || l.title, url: l.url });
          } catch (_) {}
        } else {
          Utils.copyToClipboard(l.url, 'URL copied for sharing');
        }
      });
    });

    container.querySelectorAll('[data-lfav]').forEach((b) => {
      b.addEventListener('click', async () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-lfav'));
        if (!l) return;
        l.favorite = !l.favorite;
        await DB.put(DB.STORES.LINKS, l);
        renderLinksView();
      });
    });

    container.querySelectorAll('[data-lpin]').forEach((b) => {
      b.addEventListener('click', async () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-lpin'));
        if (!l) return;
        l.pinned = !l.pinned;
        await DB.put(DB.STORES.LINKS, l);
        renderLinksView();
      });
    });

    container.querySelectorAll('[data-ledit]').forEach((b) => {
      b.addEventListener('click', () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-ledit'));
        if (!l) return;
        formDraft = {
          id: l.id,
          title: l.title,
          url: l.url,
          description: l.description || '',
          category: l.category || 'General',
          tags: (l.tags || []).join(', '),
          notes: l.notes || '',
          isShareTarget: false
        };
        renderLinksView();
      });
    });

    container.querySelectorAll('[data-larch]').forEach((b) => {
      b.addEventListener('click', async () => {
        const l = linksCache.find((x) => x.id === b.getAttribute('data-larch'));
        if (!l) return;
        l.archived = !l.archived;
        await DB.put(DB.STORES.LINKS, l);
        Utils.showToast(l.archived ? 'Link archived' : 'Link restored', 'success');
        renderLinksView();
      });
    });

    container.querySelectorAll('[data-ldel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-ldel');
        const removed = linksCache.find((x) => x.id === id);
        const ok = await Utils.confirmDialog({
          title: 'Delete Link',
          message: `Delete "${removed?.title || 'this link'}"?`,
          confirmText: 'Delete'
        });
        if (!ok) return;
        await DB.remove(DB.STORES.LINKS, id);
        linksCache = linksCache.filter((x) => x.id !== id);
        Utils.showToast('Link deleted', 'info', async () => {
          if (removed) {
            await DB.put(DB.STORES.LINKS, removed);
            linksCache.unshift(removed);
            renderLinksView();
          }
        });
        renderLinksView();
      });
    });
  }

  async function init() {
    await loadData();
  }

  return {
    init,
    reload: loadData,
    renderLinksView,
    openNewLinkForm,
    handleIncomingShare,
    getLinks: () => linksCache
  };
})();
