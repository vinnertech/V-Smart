/**
 * Smart Productivity Toolkit - Advanced Rich Text Notes Manager
 */
window.SPT = window.SPT || {};

window.SPT.Notes = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let notesCache = [];
  let categoriesCache = [];
  let activeFolder = 'active'; // 'active' | 'favorites' | 'archived' | 'trash'
  let searchQuery = '';
  let filterCategory = '';
  let filterTag = '';
  let sortBy = 'updatedAt'; // 'updatedAt' | 'createdAt' | 'title'
  let editingNoteId = null;
  let hasUnsavedChanges = false;
  let speechRec = null;
  let isListening = false;

  const DEFAULT_CATEGORIES = ['General', 'Work', 'Personal', 'Ideas', 'Study'];
  const COLORS = [
    { id: 'default', label: 'Default' },
    { id: 'amber', label: 'Amber' },
    { id: 'emerald', label: 'Emerald' },
    { id: 'sky', label: 'Sky' },
    { id: 'violet', label: 'Violet' },
    { id: 'rose', label: 'Rose' }
  ];

  async function loadData() {
    const [notes, cats] = await Promise.all([
      DB.getAll(DB.STORES.NOTES),
      DB.getAll(DB.STORES.NOTE_CATEGORIES)
    ]);
    notesCache = notes;
    if (cats.length === 0) {
      for (const name of DEFAULT_CATEGORIES) {
        const c = { id: Utils.generateId('ncat'), name };
        await DB.put(DB.STORES.NOTE_CATEGORIES, c);
        cats.push(c);
      }
    }
    categoriesCache = cats;
  }

  function getFilteredNotes() {
    let list = notesCache.filter((n) => {
      if (activeFolder === 'trash') return Boolean(n.deleted);
      if (n.deleted) return false;
      if (activeFolder === 'archived') return Boolean(n.archived);
      if (n.archived) return false;
      if (activeFolder === 'favorites') return Boolean(n.favorite);
      return true;
    });

    if (filterCategory) {
      list = list.filter((n) => n.category === filterCategory);
    }
    if (filterTag) {
      list = list.filter((n) => Array.isArray(n.tags) && n.tags.includes(filterTag));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((n) => {
        const hay = `${n.title || ''} ${Utils.stripHtml(n.content || '')} ${(n.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }

    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
      if (sortBy === 'createdAt') return (b.createdAt || 0) - (a.createdAt || 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    return list;
  }

  function getAllTags() {
    const set = new Set();
    notesCache.forEach((n) => (n.tags || []).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }

  function updateCountsInEditor() {
    const editor = document.getElementById('noteRichEditor');
    const countsEl = document.getElementById('noteWordCharCount');
    if (!editor || !countsEl) return;
    const text = (editor.innerText || '').trim();
    const words = text ? text.split(/\s+/).length : 0;
    const chars = text.length;
    countsEl.textContent = `${words} words • ${chars} chars`;
  }

  async function saveCurrentEditorNote(silent = true) {
    if (!editingNoteId) return;
    const note = notesCache.find((n) => n.id === editingNoteId);
    if (!note) return;

    const titleEl = document.getElementById('noteTitleInput');
    const catEl = document.getElementById('noteCategoryInput');
    const tagsEl = document.getElementById('noteTagsInput');
    const colorEl = document.getElementById('noteColorInput');
    const editorEl = document.getElementById('noteRichEditor');
    if (!titleEl || !editorEl) return;

    const sanitizedContent = Utils.sanitizeRichHtml(editorEl.innerHTML);
    const tags = (tagsEl?.value || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    note.title = titleEl.value.trim() || 'Untitled Note';
    note.content = sanitizedContent;
    note.category = catEl?.value || 'General';
    note.tags = Array.from(new Set(tags));
    note.color = colorEl?.value || 'default';
    note.reminderDate = document.getElementById('noteReminderInput')?.value || '';
    note.updatedAt = Date.now();

    await DB.put(DB.STORES.NOTES, note);
    // Sync tags store
    for (const t of note.tags) {
      try {
        await DB.put(DB.STORES.NOTE_TAGS, { id: `ntag_${t.toLowerCase()}`, name: t });
      } catch (_) {}
    }

    hasUnsavedChanges = false;
    const statusEl = document.getElementById('noteAutoSaveStatus');
    if (statusEl) statusEl.textContent = `Saved ${Utils.formatTime(note.updatedAt)}`;
    if (!silent) Utils.showToast('Note saved', 'success');
    if (window.SPT.App) window.SPT.App.recordRecent('note', note.id, note.title);
  }

  const debouncedSave = Utils.debounce(() => {
    saveCurrentEditorNote(true);
  }, 450);

  async function flushPendingSave() {
    debouncedSave.cancel();
    if (editingNoteId && hasUnsavedChanges) {
      await saveCurrentEditorNote(true);
    }
  }

  async function createNewNote(initialTitle = '', initialContent = '') {
    await flushPendingSave();
    const now = Date.now();
    const note = {
      id: Utils.generateId('note'),
      title: initialTitle || 'Untitled Note',
      content: Utils.sanitizeRichHtml(initialContent),
      category: filterCategory || 'General',
      tags: [],
      color: 'default',
      favorite: false,
      pinned: false,
      archived: false,
      deleted: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now
    };
    await DB.put(DB.STORES.NOTES, note);
    notesCache.unshift(note);
    activeFolder = 'active';
    editingNoteId = note.id;
    renderNotesView();
    setTimeout(() => document.getElementById('noteTitleInput')?.focus(), 50);
  }

  function renderNotesView() {
    const container = document.getElementById('view-notes');
    if (!container) return;

    if (editingNoteId) {
      const note = notesCache.find((n) => n.id === editingNoteId);
      if (note) {
        renderNoteEditor(container, note);
        return;
      }
      editingNoteId = null;
    }

    const filtered = getFilteredNotes();
    const allTags = getAllTags();

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="btn-group flex-wrap" role="group">
          <button class="btn btn-sm ${activeFolder === 'active' ? 'btn-primary' : 'btn-outline-secondary'}" data-nfolder="active">All Notes</button>
          <button class="btn btn-sm ${activeFolder === 'favorites' ? 'btn-primary' : 'btn-outline-secondary'}" data-nfolder="favorites"><i class="bi bi-star-fill me-1"></i>Favorites</button>
          <button class="btn btn-sm ${activeFolder === 'archived' ? 'btn-primary' : 'btn-outline-secondary'}" data-nfolder="archived"><i class="bi bi-archive me-1"></i>Archived</button>
          <button class="btn btn-sm ${activeFolder === 'trash' ? 'btn-primary' : 'btn-outline-secondary'}" data-nfolder="trash"><i class="bi bi-trash me-1"></i>Trash</button>
        </div>
        <div class="d-flex gap-2">
          <label class="btn btn-sm btn-outline-secondary mb-0">
            <i class="bi bi-upload me-1"></i>Import
            <input type="file" id="noteImportFile" accept=".txt,.html,.htm,.json" hidden>
          </label>
          <button type="button" class="btn btn-sm btn-primary" id="noteNewBtn">
            <i class="bi bi-plus-lg me-1"></i>New Note
          </button>
        </div>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2">
          <div class="col-12 col-md-4">
            <input type="search" class="form-control" id="noteSearchInput" placeholder="Search title, content, tags..." value="${Utils.escapeHtml(searchQuery)}">
          </div>
          <div class="col-6 col-md-3">
            <select class="form-select" id="noteCatFilter">
              <option value="">All Categories</option>
              ${categoriesCache.map((c) => `<option value="${Utils.escapeHtml(c.name)}" ${filterCategory === c.name ? 'selected' : ''}>${Utils.escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-6 col-md-3">
            <select class="form-select" id="noteTagFilter">
              <option value="">All Tags</option>
              ${allTags.map((t) => `<option value="${Utils.escapeHtml(t)}" ${filterTag === t ? 'selected' : ''}>#${Utils.escapeHtml(t)}</option>`).join('')}
            </select>
          </div>
          <div class="col-12 col-md-2">
            <select class="form-select" id="noteSortSelect">
              <option value="updatedAt" ${sortBy === 'updatedAt' ? 'selected' : ''}>Modified</option>
              <option value="createdAt" ${sortBy === 'createdAt' ? 'selected' : ''}>Created</option>
              <option value="title" ${sortBy === 'title' ? 'selected' : ''}>A – Z</option>
            </select>
          </div>
        </div>
      </div>

      <div id="notesGridHost">
      ${renderNotesGridHtml(filtered)}
      </div>
      <button type="button" class="btn btn-primary rounded-circle shadow-lg d-lg-none position-fixed" id="noteFabNewBtn" aria-label="New Note" style="width:56px;height:56px;right:18px;bottom:82px;z-index:1020;">
        <i class="bi bi-plus-lg fs-4"></i>
      </button>
    `;

    bindListEvents(container);
  }

  function renderNotesGridHtml(filtered) {
    if (filtered.length === 0) {
      return `
        <div class="spt-empty-state">
          <i class="bi bi-journal-richtext"></i>
          <h6 class="fw-bold">No Notes in ${activeFolder.charAt(0).toUpperCase() + activeFolder.slice(1)}</h6>
          <p class="text-muted small mb-3">Create rich-text notes with checklists, tags, categories, and automatic local saving.</p>
          <button type="button" class="btn btn-primary btn-sm" id="noteEmptyNewBtn"><i class="bi bi-plus-lg me-1"></i>Create First Note</button>
        </div>
      `;
    }
    return `
        <div class="row g-3">
          ${filtered.map((n) => {
            const snippet = Utils.stripHtml(n.content || '').slice(0, 140);
            const colorCls = `spt-note-card-color-${n.color || 'default'}`;
            return `
              <div class="col-12 col-md-6 col-xl-4">
                <div class="spt-card spt-card-hover ${colorCls} p-3 h-100 d-flex flex-column">
                  <div class="d-flex align-items-start justify-content-between gap-2 mb-2">
                    <h6 class="fw-bold mb-0 text-truncate" style="cursor:pointer;" data-nopen="${n.id}">
                      ${n.pinned ? '<i class="bi bi-pin-angle-fill text-primary me-1"></i>' : ''}
                      ${Utils.escapeHtml(n.title || 'Untitled Note')}
                    </h6>
                    <button type="button" class="btn btn-sm p-0 border-0 bg-transparent ${n.favorite ? 'text-warning' : 'text-muted'}" data-nfav="${n.id}" title="Favorite">
                      <i class="bi bi-star${n.favorite ? '-fill' : ''}"></i>
                    </button>
                  </div>
                  <div class="small text-muted mb-2 flex-grow-1" style="cursor:pointer; min-height:42px;" data-nopen="${n.id}">
                    ${Utils.escapeHtml(snippet || 'Empty note...')}${snippet.length >= 140 ? '…' : ''}
                  </div>
                  <div class="d-flex flex-wrap gap-1 mb-2">
                    <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(n.category || 'General')}</span>
                    ${n.reminderDate ? `<span class="badge bg-warning-subtle text-warning"><i class="bi bi-alarm me-1"></i>${Utils.escapeHtml(n.reminderDate)}</span>` : ''}
                    ${(n.tags || []).slice(0, 3).map((t) => `<span class="badge bg-secondary-subtle text-secondary">#${Utils.escapeHtml(t)}</span>`).join('')}
                  </div>
                  <div class="d-flex align-items-center justify-content-between pt-2 border-top small text-muted">
                    <span>${Utils.formatDate(n.updatedAt)}</span>
                    <div class="d-flex gap-1">
                      ${n.deleted ? `
                        <button class="btn btn-sm btn-outline-success" data-nrestore="${n.id}" title="Restore"><i class="bi bi-arrow-counterclockwise"></i></button>
                        <button class="btn btn-sm btn-outline-danger" data-npermdel="${n.id}" title="Delete Forever"><i class="bi bi-trash-fill"></i></button>
                      ` : `
                        <button class="btn btn-sm btn-outline-secondary" data-nopen="${n.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                        <button class="btn btn-sm btn-outline-secondary" data-ndup="${n.id}" title="Duplicate"><i class="bi bi-files"></i></button>
                        <button class="btn btn-sm btn-outline-secondary" data-narch="${n.id}" title="${n.archived ? 'Unarchive' : 'Archive'}"><i class="bi bi-archive"></i></button>
                        <button class="btn btn-sm btn-outline-danger" data-ndel="${n.id}" title="Move to Trash"><i class="bi bi-trash"></i></button>
                      `}
                    </div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
    `;
  }

  function bindListEvents(container) {
    container.querySelectorAll('[data-nfolder]').forEach((b) => {
      b.addEventListener('click', () => {
        activeFolder = b.getAttribute('data-nfolder');
        renderNotesView();
      });
    });

    container.querySelector('#noteNewBtn')?.addEventListener('click', () => createNewNote());
    container.querySelector('#noteFabNewBtn')?.addEventListener('click', () => createNewNote());
    container.querySelector('#noteEmptyNewBtn')?.addEventListener('click', () => createNewNote());

    container.querySelector('#noteSearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const host = container.querySelector('#notesGridHost');
      if (host) {
        host.innerHTML = renderNotesGridHtml(getFilteredNotes());
        bindListEvents(host);
      }
    });
    container.querySelector('#noteCatFilter')?.addEventListener('change', (e) => {
      filterCategory = e.target.value;
      renderNotesView();
    });
    container.querySelector('#noteTagFilter')?.addEventListener('change', (e) => {
      filterTag = e.target.value;
      renderNotesView();
    });
    container.querySelector('#noteSortSelect')?.addEventListener('change', (e) => {
      sortBy = e.target.value;
      renderNotesView();
    });

    container.querySelector('#noteImportFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) return Utils.showToast('File too large (max 5 MB)', 'error');
      const text = await file.text();
      const ext = file.name.split('.').pop().toLowerCase();
      if (ext === 'json') {
        try {
          const parsed = JSON.parse(text);
          const arr = Array.isArray(parsed) ? parsed : [parsed];
          let count = 0;
          for (const item of arr) {
            if (item && (item.title || item.content)) {
              const now = Date.now();
              const note = {
                id: Utils.generateId('note'),
                title: String(item.title || file.name),
                content: Utils.sanitizeRichHtml(String(item.content || '')),
                category: String(item.category || 'General'),
                tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
                color: 'default',
                favorite: false,
                pinned: false,
                archived: false,
                deleted: false,
                createdAt: now,
                updatedAt: now
              };
              await DB.put(DB.STORES.NOTES, note);
              notesCache.unshift(note);
              count++;
            }
          }
          Utils.showToast(`Imported ${count} note(s)`, 'success');
          renderNotesView();
        } catch (_) {
          Utils.showToast('Invalid JSON note file', 'error');
        }
      } else {
        const htmlContent = ext === 'html' || ext === 'htm'
          ? Utils.sanitizeRichHtml(text)
          : `<p>${Utils.escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
        await createNewNote(file.name.replace(/\.[^.]+$/, ''), htmlContent);
        Utils.showToast('Note imported', 'success');
      }
      e.target.value = '';
    });

    container.querySelectorAll('[data-nopen]').forEach((el) => {
      el.addEventListener('click', () => {
        editingNoteId = el.getAttribute('data-nopen');
        hasUnsavedChanges = false;
        renderNotesView();
      });
    });

    container.querySelectorAll('[data-nfav]').forEach((b) => {
      b.addEventListener('click', async () => {
        const n = notesCache.find((x) => x.id === b.getAttribute('data-nfav'));
        if (!n) return;
        n.favorite = !n.favorite;
        await DB.put(DB.STORES.NOTES, n);
        renderNotesView();
      });
    });

    container.querySelectorAll('[data-ndup]').forEach((b) => {
      b.addEventListener('click', async () => {
        const src = notesCache.find((x) => x.id === b.getAttribute('data-ndup'));
        if (!src) return;
        const now = Date.now();
        const copy = {
          ...src,
          id: Utils.generateId('note'),
          title: `${src.title} (Copy)`,
          pinned: false,
          createdAt: now,
          updatedAt: now
        };
        await DB.put(DB.STORES.NOTES, copy);
        notesCache.unshift(copy);
        Utils.showToast('Note duplicated', 'success');
        renderNotesView();
      });
    });

    container.querySelectorAll('[data-narch]').forEach((b) => {
      b.addEventListener('click', async () => {
        const n = notesCache.find((x) => x.id === b.getAttribute('data-narch'));
        if (!n) return;
        n.archived = !n.archived;
        n.updatedAt = Date.now();
        await DB.put(DB.STORES.NOTES, n);
        Utils.showToast(n.archived ? 'Note archived' : 'Note unarchived', 'success');
        renderNotesView();
      });
    });

    container.querySelectorAll('[data-ndel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const n = notesCache.find((x) => x.id === b.getAttribute('data-ndel'));
        if (!n) return;
        n.deleted = true;
        n.deletedAt = Date.now();
        await DB.put(DB.STORES.NOTES, n);
        Utils.showToast('Moved to Trash', 'info', async () => {
          n.deleted = false;
          n.deletedAt = null;
          await DB.put(DB.STORES.NOTES, n);
          renderNotesView();
        });
        renderNotesView();
      });
    });

    container.querySelectorAll('[data-nrestore]').forEach((b) => {
      b.addEventListener('click', async () => {
        const n = notesCache.find((x) => x.id === b.getAttribute('data-nrestore'));
        if (!n) return;
        n.deleted = false;
        n.deletedAt = null;
        await DB.put(DB.STORES.NOTES, n);
        Utils.showToast('Note restored', 'success');
        renderNotesView();
      });
    });

    container.querySelectorAll('[data-npermdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-npermdel');
        const ok = await Utils.confirmDialog({
          title: 'Delete Permanently',
          message: 'This note will be permanently deleted and cannot be recovered.',
          confirmText: 'Delete Forever'
        });
        if (!ok) return;
        await DB.remove(DB.STORES.NOTES, id);
        notesCache = notesCache.filter((x) => x.id !== id);
        Utils.showToast('Note permanently deleted', 'success');
        renderNotesView();
      });
    });
  }

  function renderNoteEditor(container, note) {
    container.innerHTML = `
      <div class="spt-card p-3 p-md-4">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="noteBackBtn">
            <i class="bi bi-arrow-left me-1"></i>All Notes
          </button>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <span class="small text-muted" id="noteAutoSaveStatus">Saved ${Utils.formatTime(note.updatedAt)}</span>
            <button type="button" class="btn btn-sm ${note.pinned ? 'btn-primary' : 'btn-outline-secondary'}" id="notePinBtn" title="Pin Note"><i class="bi bi-pin-angle-fill"></i></button>
            <button type="button" class="btn btn-sm ${note.favorite ? 'btn-warning' : 'btn-outline-secondary'}" id="noteFavBtn" title="Favorite"><i class="bi bi-star${note.favorite ? '-fill' : ''}"></i></button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="noteVoiceBtn" title="Voice to Text"><i class="bi bi-mic"></i></button>
            <div class="dropdown">
              <button class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown">Export / Share</button>
              <ul class="dropdown-menu dropdown-menu-end">
                <li><button class="dropdown-item" id="noteCopyBtn"><i class="bi bi-clipboard me-2"></i>Copy Text</button></li>
                <li><button class="dropdown-item" id="noteShareBtn"><i class="bi bi-share me-2"></i>Share Note</button></li>
                <li><hr class="dropdown-divider"></li>
                <li><button class="dropdown-item" id="noteExpTxtBtn"><i class="bi bi-file-text me-2"></i>Export TXT</button></li>
                <li><button class="dropdown-item" id="noteExpHtmlBtn"><i class="bi bi-filetype-html me-2"></i>Export HTML</button></li>
                <li><button class="dropdown-item" id="noteExpPdfBtn"><i class="bi bi-file-pdf me-2"></i>Print / Save PDF</button></li>
              </ul>
            </div>
            <button type="button" class="btn btn-sm btn-primary" id="noteSaveNowBtn"><i class="bi bi-check2 me-1"></i>Save</button>
          </div>
        </div>

        <input type="text" class="form-control form-control-lg fw-bold border-0 px-0 mb-2 bg-transparent" id="noteTitleInput" placeholder="Note Title..." value="${Utils.escapeHtml(note.title)}">

        <div class="row g-2 mb-3">
          <div class="col-12 col-sm-4">
            <div class="input-group input-group-sm">
              <span class="input-group-text">Category</span>
              <select class="form-select" id="noteCategoryInput">
                ${categoriesCache.map((c) => `<option value="${Utils.escapeHtml(c.name)}" ${note.category === c.name ? 'selected' : ''}>${Utils.escapeHtml(c.name)}</option>`).join('')}
              </select>
              <button class="btn btn-outline-secondary" type="button" id="noteAddCatBtn" title="Add Category">+</button>
            </div>
          </div>
          <div class="col-12 col-sm-5">
            <div class="input-group input-group-sm">
              <span class="input-group-text">Tags</span>
              <input type="text" class="form-control" id="noteTagsInput" placeholder="comma, separated, tags" value="${Utils.escapeHtml((note.tags || []).join(', '))}">
            </div>
          </div>
          <div class="col-6 col-sm-3">
            <div class="input-group input-group-sm">
              <span class="input-group-text">Color</span>
              <select class="form-select" id="noteColorInput">
                ${COLORS.map((c) => `<option value="${c.id}" ${note.color === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="col-6 col-sm-3">
            <div class="input-group input-group-sm">
              <span class="input-group-text"><i class="bi bi-alarm"></i></span>
              <input type="date" class="form-control" id="noteReminderInput" value="${Utils.escapeHtml(note.reminderDate || '')}" title="Reminder Date">
            </div>
          </div>
        </div>

        <div class="spt-editor-toolbar no-print" id="noteToolbar">
          <button type="button" data-cmd="bold" title="Bold"><i class="bi bi-type-bold"></i></button>
          <button type="button" data-cmd="italic" title="Italic"><i class="bi bi-type-italic"></i></button>
          <button type="button" data-cmd="underline" title="Underline"><i class="bi bi-type-underline"></i></button>
          <button type="button" data-cmd="formatBlock" data-val="H2" title="Heading"><i class="bi bi-type-h2"></i></button>
          <button type="button" data-cmd="formatBlock" data-val="P" title="Paragraph"><i class="bi bi-paragraph"></i></button>
          <button type="button" data-cmd="justifyLeft" title="Align Left"><i class="bi bi-text-left"></i></button>
          <button type="button" data-cmd="justifyCenter" title="Align Center"><i class="bi bi-text-center"></i></button>
          <button type="button" data-cmd="justifyRight" title="Align Right"><i class="bi bi-text-right"></i></button>
          <button type="button" data-cmd="insertUnorderedList" title="Bullet List"><i class="bi bi-list-ul"></i></button>
          <button type="button" data-cmd="insertOrderedList" title="Numbered List"><i class="bi bi-list-ol"></i></button>
          <button type="button" id="noteChecklistBtn" title="Insert Checklist Item"><i class="bi bi-check2-square"></i></button>
          <button type="button" id="noteHighlightBtn" title="Highlight Text"><i class="bi bi-highlighter"></i></button>
          <button type="button" id="noteCodeBtn" title="Code Block"><i class="bi bi-code-square"></i></button>
          <button type="button" id="noteLinkBtn" title="Insert Link"><i class="bi bi-link-45deg"></i></button>
          <button type="button" data-cmd="removeFormat" title="Clear Formatting"><i class="bi bi-eraser"></i></button>
        </div>

        <div id="noteRichEditor" class="spt-note-editor" contenteditable="true" role="textbox" aria-multiline="true"></div>

        <div class="d-flex flex-wrap justify-content-between align-items-center mt-2 small text-muted">
          <span id="noteWordCharCount">0 words • 0 chars</span>
          <span>Last modified: ${Utils.formatDateTime(note.updatedAt)}</span>
        </div>
      </div>
    `;

    const editor = container.querySelector('#noteRichEditor');
    editor.innerHTML = Utils.sanitizeRichHtml(note.content || '');
    updateCountsInEditor();

    const markDirty = () => {
      hasUnsavedChanges = true;
      const st = document.getElementById('noteAutoSaveStatus');
      if (st) st.textContent = 'Saving...';
      updateCountsInEditor();
      debouncedSave();
    };

    container.querySelector('#noteTitleInput').addEventListener('input', markDirty);
    container.querySelector('#noteCategoryInput').addEventListener('change', markDirty);
    container.querySelector('#noteTagsInput').addEventListener('input', markDirty);
    container.querySelector('#noteColorInput').addEventListener('change', markDirty);
    container.querySelector('#noteReminderInput')?.addEventListener('change', markDirty);
    editor.addEventListener('input', markDirty);
    editor.addEventListener('change', (e) => {
      if (e.target && e.target.type === 'checkbox') {
        if (e.target.checked) e.target.setAttribute('checked', 'checked');
        else e.target.removeAttribute('checked');
        markDirty();
      }
    });

    // Checklist checkbox state persistence
    editor.addEventListener('change', (e) => {
      if (e.target && e.target.type === 'checkbox') {
        if (e.target.checked) e.target.setAttribute('checked', 'checked');
        else e.target.removeAttribute('checked');
        markDirty();
      }
    });

    container.querySelectorAll('#noteToolbar [data-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editor.focus();
        const cmd = btn.getAttribute('data-cmd');
        const val = btn.getAttribute('data-val') || null;
        document.execCommand(cmd, false, val);
        markDirty();
      });
    });

    container.querySelector('#noteChecklistBtn').addEventListener('click', () => {
      editor.focus();
      document.execCommand('insertHTML', false, '<div><input type="checkbox" class="form-check-input me-2"> Checklist item</div>');
      markDirty();
    });

    container.querySelector('#noteHighlightBtn').addEventListener('click', () => {
      editor.focus();
      document.execCommand('hiliteColor', false, '#fef08a');
      markDirty();
    });

    container.querySelector('#noteCodeBtn').addEventListener('click', () => {
      editor.focus();
      const sel = window.getSelection()?.toString() || 'code';
      document.execCommand('insertHTML', false, `<code>${Utils.escapeHtml(sel)}</code>`);
      markDirty();
    });

    container.querySelector('#noteLinkBtn').addEventListener('click', () => {
      const rawUrl = window.prompt('Enter URL (https://...):');
      if (!rawUrl) return;
      const norm = Utils.normalizeUrl(rawUrl);
      if (!norm) return Utils.showToast('Invalid URL. Must start with http:// or https://', 'error');
      editor.focus();
      const sel = window.getSelection()?.toString() || norm;
      document.execCommand('insertHTML', false, `<a href="${Utils.escapeHtml(norm)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(sel)}</a>`);
      markDirty();
    });

    container.querySelector('#noteAddCatBtn').addEventListener('click', async () => {
      const name = window.prompt('New category name:');
      if (!name || !name.trim()) return;
      const clean = name.trim();
      if (!categoriesCache.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
        const c = { id: Utils.generateId('ncat'), name: clean };
        await DB.put(DB.STORES.NOTE_CATEGORIES, c);
        categoriesCache.push(c);
      }
      note.category = clean;
      await saveCurrentEditorNote(true);
      renderNotesView();
    });

    container.querySelector('#noteBackBtn').addEventListener('click', async () => {
      await flushPendingSave();
      editingNoteId = null;
      renderNotesView();
    });

    container.querySelector('#noteSaveNowBtn').addEventListener('click', () => saveCurrentEditorNote(false));

    container.querySelector('#notePinBtn').addEventListener('click', async () => {
      note.pinned = !note.pinned;
      await saveCurrentEditorNote(true);
      renderNotesView();
    });

    container.querySelector('#noteFavBtn').addEventListener('click', async () => {
      note.favorite = !note.favorite;
      await saveCurrentEditorNote(true);
      renderNotesView();
    });

    container.querySelector('#noteCopyBtn').addEventListener('click', () => {
      const plain = `${note.title}\n\n${Utils.stripHtml(editor.innerHTML)}`;
      Utils.copyToClipboard(plain, 'Note copied');
    });

    container.querySelector('#noteShareBtn').addEventListener('click', async () => {
      const plain = Utils.stripHtml(editor.innerHTML);
      if (navigator.share) {
        try {
          await navigator.share({ title: note.title, text: plain });
        } catch (_) {}
      } else {
        Utils.copyToClipboard(`${note.title}\n\n${plain}`, 'Copied for sharing');
      }
    });

    container.querySelector('#noteExpTxtBtn').addEventListener('click', () => {
      const plain = `${note.title}\n${'='.repeat(note.title.length)}\n\n${Utils.stripHtml(editor.innerHTML)}`;
      Utils.downloadFile(`${note.title.replace(/[^a-z0-9]/gi, '_')}.txt`, plain, 'text/plain;charset=utf-8');
    });

    container.querySelector('#noteExpHtmlBtn').addEventListener('click', () => {
      const safeBody = Utils.sanitizeRichHtml(editor.innerHTML);
      const docHtml = `<!doctype html><html><head><meta charset="utf-8"><title>${Utils.escapeHtml(note.title)}</title></head><body><h1>${Utils.escapeHtml(note.title)}</h1>${safeBody}</body></html>`;
      Utils.downloadFile(`${note.title.replace(/[^a-z0-9]/gi, '_')}.html`, docHtml, 'text/html;charset=utf-8');
    });

    container.querySelector('#noteExpPdfBtn').addEventListener('click', () => {
      window.print();
    });

    // Voice-to-Text
    const voiceBtn = container.querySelector('#noteVoiceBtn');
    voiceBtn.addEventListener('click', () => {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        Utils.showToast('Voice-to-text is not supported in this browser.', 'warning');
        return;
      }
      if (isListening && speechRec) {
        speechRec.stop();
        return;
      }
      speechRec = new SpeechRecognition();
      speechRec.continuous = true;
      speechRec.interimResults = false;
      speechRec.lang = 'en-US';
      speechRec.onstart = () => {
        isListening = true;
        voiceBtn.classList.replace('btn-outline-secondary', 'btn-danger');
        Utils.showToast('Listening... Speak now', 'info');
      };
      speechRec.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) transcript += event.results[i][0].transcript + ' ';
        }
        if (transcript) {
          editor.focus();
          document.execCommand('insertText', false, transcript);
          markDirty();
        }
      };
      speechRec.onerror = () => {
        isListening = false;
        voiceBtn.classList.replace('btn-danger', 'btn-outline-secondary');
      };
      speechRec.onend = () => {
        isListening = false;
        voiceBtn.classList.replace('btn-danger', 'btn-outline-secondary');
      };
      speechRec.start();
    });
  }

  async function init() {
    await loadData();
  }

  return {
    init,
    reload: loadData,
    renderNotesView,
    createNewNote,
    flushPendingSave,
    openNoteById: (id) => {
      editingNoteId = id;
      window.SPT.App.navigate('notes');
    },
    getNotes: () => notesCache.filter((n) => !n.deleted),
    getAllNotesRaw: () => notesCache
  };
})();
