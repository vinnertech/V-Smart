/**
 * VinnerTECH - Digital Visiting Card IndexedDB Storage & Backup Integration
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardStorage = (() => {
  'use strict';

  const { DB, Utils, DigitalCardTemplates } = window.SPT;

  async function initStores() {
    let cats = await DB.getAll(DB.STORES.DIGITAL_CARD_CATEGORIES);
    if (cats.length === 0) {
      cats = DigitalCardTemplates.DEFAULT_CATEGORIES.map((c) => ({ ...c }));
      await DB.bulkPut(DB.STORES.DIGITAL_CARD_CATEGORIES, cats);
    }

    let tpls = await DB.getAll(DB.STORES.DIGITAL_CARD_TEMPLATES);
    if (tpls.length === 0) {
      tpls = DigitalCardTemplates.generateDefaultTemplates();
      await DB.bulkPut(DB.STORES.DIGITAL_CARD_TEMPLATES, tpls);
    }

    const cards = await DB.getAll(DB.STORES.DIGITAL_CARDS);
    return {
      cards: cards.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0)),
      categories: cats,
      templates: tpls
    };
  }

  async function saveCard(card) {
    const now = Date.now();
    const record = {
      ...card,
      id: card.id || Utils.generateId('dcard'),
      createdAt: card.createdAt || now,
      updatedAt: now
    };
    await DB.put(DB.STORES.DIGITAL_CARDS, record);
    return record;
  }

  async function deleteCard(id) {
    await DB.remove(DB.STORES.DIGITAL_CARDS, id);
  }

  async function setDefaultCard(id, allCards) {
    for (const c of allCards) {
      const nextDefault = c.id === id;
      if (Boolean(c.isDefault) !== nextDefault) {
        c.isDefault = nextDefault;
        await DB.put(DB.STORES.DIGITAL_CARDS, c);
      }
    }
  }

  async function saveCategory(cat) {
    await DB.put(DB.STORES.DIGITAL_CARD_CATEGORIES, cat);
    return cat;
  }

  async function deleteCategory(id) {
    await DB.remove(DB.STORES.DIGITAL_CARD_CATEGORIES, id);
  }

  async function saveTemplate(tpl) {
    await DB.put(DB.STORES.DIGITAL_CARD_TEMPLATES, tpl);
    return tpl;
  }

  async function deleteTemplate(id) {
    await DB.remove(DB.STORES.DIGITAL_CARD_TEMPLATES, id);
  }

  /**
   * Global JSON Backup Export for Digital Visiting Cards.
   */
  async function exportCardData() {
    const [cards, categories, templates] = await Promise.all([
      DB.getAll(DB.STORES.DIGITAL_CARDS),
      DB.getAll(DB.STORES.DIGITAL_CARD_CATEGORIES),
      DB.getAll(DB.STORES.DIGITAL_CARD_TEMPLATES)
    ]);
    return {
      app: 'VinnerTECH',
      module: 'DigitalVisitingCards',
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      cards,
      categories,
      templates
    };
  }

  /**
   * Global JSON Backup Import with validation and merge/replace mode.
   */
  async function importCardData(payload, mode = 'merge') {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.cards)) {
      throw new Error('Invalid Digital Visiting Card backup format');
    }

    if (mode === 'replace') {
      await DB.clearStore(DB.STORES.DIGITAL_CARDS);
      await DB.bulkPut(DB.STORES.DIGITAL_CARDS, payload.cards);
      if (Array.isArray(payload.categories) && payload.categories.length > 0) {
        await DB.clearStore(DB.STORES.DIGITAL_CARD_CATEGORIES);
        await DB.bulkPut(DB.STORES.DIGITAL_CARD_CATEGORIES, payload.categories);
      }
      if (Array.isArray(payload.templates) && payload.templates.length > 0) {
        await DB.clearStore(DB.STORES.DIGITAL_CARD_TEMPLATES);
        await DB.bulkPut(DB.STORES.DIGITAL_CARD_TEMPLATES, payload.templates);
      }
      return payload.cards.length;
    }

    const existing = await DB.getAll(DB.STORES.DIGITAL_CARDS);
    const existingIds = new Set(existing.map((c) => c.id));
    const toInsert = payload.cards.filter((c) => c && c.id && !existingIds.has(c.id));
    await DB.bulkPut(DB.STORES.DIGITAL_CARDS, toInsert);
    return toInsert.length;
  }

  return {
    initStores,
    saveCard,
    deleteCard,
    setDefaultCard,
    saveCategory,
    deleteCategory,
    saveTemplate,
    deleteTemplate,
    exportCardData,
    importCardData
  };
})();
