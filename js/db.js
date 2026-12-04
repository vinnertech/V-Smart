/**
 * Smart Productivity Toolkit - IndexedDB Service Layer
 * Primary local database using 12 structured object stores.
 */
window.SPT = window.SPT || {};

window.SPT.DB = (() => {
  'use strict';

  const DB_NAME = 'SmartProductivityToolkitDB';
  const DB_VERSION = 5;

  const STORES = {
    CALCULATIONS: 'calculations',
    NOTES: 'notes',
    NOTE_CATEGORIES: 'noteCategories',
    NOTE_TAGS: 'noteTags',
    LINKS: 'links',
    LINK_CATEGORIES: 'linkCategories',
    EMAIL_TEMPLATES: 'emailTemplates',
    CONTACTS: 'contacts',
    RECIPIENT_LISTS: 'recipientLists',
    RECIPIENT_RECORDS: 'recipientRecords',
    WHATSAPP_TEMPLATES: 'whatsappTemplates',
    WHATSAPP_LISTS: 'whatsappLists',
    WHATSAPP_RECORDS: 'whatsappRecords',
    VCF_CONTACTS: 'vcfContacts',
    CALENDAR_EVENTS: 'calendarEvents',
    ALARMS: 'alarms',
    DIGITAL_CARDS: 'digitalCards',
    DIGITAL_CARD_CATEGORIES: 'digitalCardCategories',
    DIGITAL_CARD_TEMPLATES: 'digitalCardTemplates',
    APP_SETTINGS: 'appSettings',
    BACKUPS: 'backups'
  };

  let dbInstance = null;

  function open() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB is not supported in this browser.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('IndexedDB open timed out (close other open tabs of this app and reload).'));
        }
      }, 4500);

      req.onblocked = () => {
        if (dbInstance) {
          try { dbInstance.close(); } catch (_) {}
          dbInstance = null;
        }
      };

      req.onupgradeneeded = (event) => {
        const db = event.target.result;

        const ensureStore = (name, keyPath = 'id', indexes = []) => {
          let store;
          if (!db.objectStoreNames.contains(name)) {
            store = db.createObjectStore(name, { keyPath });
          } else {
            store = event.target.transaction.objectStore(name);
          }
          for (const idx of indexes) {
            if (!store.indexNames.contains(idx.name)) {
              store.createIndex(idx.name, idx.keyPath, idx.options || { unique: false });
            }
          }
        };

        ensureStore(STORES.CALCULATIONS, 'id', [
          { name: 'createdAt', keyPath: 'createdAt' },
          { name: 'type', keyPath: 'type' },
          { name: 'favorite', keyPath: 'favorite' }
        ]);

        ensureStore(STORES.NOTES, 'id', [
          { name: 'updatedAt', keyPath: 'updatedAt' },
          { name: 'createdAt', keyPath: 'createdAt' },
          { name: 'category', keyPath: 'category' },
          { name: 'favorite', keyPath: 'favorite' },
          { name: 'archived', keyPath: 'archived' },
          { name: 'deleted', keyPath: 'deleted' }
        ]);

        ensureStore(STORES.NOTE_CATEGORIES, 'id', [{ name: 'name', keyPath: 'name', options: { unique: true } }]);
        ensureStore(STORES.NOTE_TAGS, 'id', [{ name: 'name', keyPath: 'name', options: { unique: true } }]);

        ensureStore(STORES.LINKS, 'id', [
          { name: 'url', keyPath: 'url' },
          { name: 'category', keyPath: 'category' },
          { name: 'favorite', keyPath: 'favorite' },
          { name: 'archived', keyPath: 'archived' },
          { name: 'createdAt', keyPath: 'createdAt' }
        ]);

        ensureStore(STORES.LINK_CATEGORIES, 'id', [{ name: 'name', keyPath: 'name', options: { unique: true } }]);

        ensureStore(STORES.EMAIL_TEMPLATES, 'id', [
          { name: 'category', keyPath: 'category' },
          { name: 'favorite', keyPath: 'favorite' },
          { name: 'updatedAt', keyPath: 'updatedAt' }
        ]);

        ensureStore(STORES.CONTACTS, 'id', [
          { name: 'email', keyPath: 'email' },
          { name: 'group', keyPath: 'group' },
          { name: 'updatedAt', keyPath: 'updatedAt' }
        ]);

        ensureStore(STORES.RECIPIENT_LISTS, 'id', [
          { name: 'createdAt', keyPath: 'createdAt' }
        ]);

        ensureStore(STORES.RECIPIENT_RECORDS, 'id', [
          { name: 'listId', keyPath: 'listId' },
          { name: 'email', keyPath: 'email' },
          { name: 'status', keyPath: 'status' }
        ]);

        ensureStore(STORES.WHATSAPP_TEMPLATES, 'id', [
          { name: 'category', keyPath: 'category' },
          { name: 'favorite', keyPath: 'favorite' },
          { name: 'updatedAt', keyPath: 'updatedAt' }
        ]);

        ensureStore(STORES.WHATSAPP_LISTS, 'id', [
          { name: 'createdAt', keyPath: 'createdAt' }
        ]);

        ensureStore(STORES.WHATSAPP_RECORDS, 'id', [
          { name: 'listId', keyPath: 'listId' },
          { name: 'phone', keyPath: 'phone' },
          { name: 'status', keyPath: 'status' }
        ]);

        ensureStore(STORES.VCF_CONTACTS, 'id', [
          { name: 'name', keyPath: 'name' },
          { name: 'updatedAt', keyPath: 'updatedAt' }
        ]);

        ensureStore(STORES.CALENDAR_EVENTS, 'id', [
          { name: 'date', keyPath: 'date' },
          { name: 'completed', keyPath: 'completed' }
        ]);

        ensureStore(STORES.ALARMS, 'id', [
          { name: 'enabled', keyPath: 'enabled' },
          { name: 'time', keyPath: 'time' }
        ]);

        ensureStore(STORES.DIGITAL_CARDS, 'id', [
          { name: 'businessCategory', keyPath: 'businessCategory' },
          { name: 'isDefault', keyPath: 'isDefault' },
          { name: 'updatedAt', keyPath: 'updatedAt' }
        ]);

        ensureStore(STORES.DIGITAL_CARD_CATEGORIES, 'id', [
          { name: 'active', keyPath: 'active' }
        ]);

        ensureStore(STORES.DIGITAL_CARD_TEMPLATES, 'id', [
          { name: 'categoryId', keyPath: 'categoryId' },
          { name: 'active', keyPath: 'active' }
        ]);

        ensureStore(STORES.APP_SETTINGS, 'key', []);
        ensureStore(STORES.BACKUPS, 'id', [{ name: 'createdAt', keyPath: 'createdAt' }]);
      };

      req.onsuccess = (event) => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        dbInstance = event.target.result;
        dbInstance.onversionchange = () => {
          dbInstance.close();
          dbInstance = null;
        };
        resolve(dbInstance);
      };

      req.onerror = () => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        reject(req.error || new Error('Failed to open IndexedDB.'));
      };
    });
  }

  async function withStore(storeName, mode, callback) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;
      try {
        result = callback(store, tx);
      } catch (err) {
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error(`Transaction failed on ${storeName}`));
      tx.onabort = () => reject(tx.error || new Error(`Transaction aborted on ${storeName}`));
    });
  }

  function wrapReq(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function getAll(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function get(storeName, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function put(storeName, item) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = () => reject(req.error);
    });
  }

  async function bulkPut(storeName, items) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve(items.length);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function remove(storeName, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearStore(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function count(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
    });
  }

  async function queryByIndex(storeName, indexName, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const idx = tx.objectStore(storeName).index(indexName);
      const req = idx.getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function getStorageEstimate() {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        return { usage: est.usage || 0, quota: est.quota || 0, supported: true };
      } catch (_) {
        return { usage: 0, quota: 0, supported: false };
      }
    }
    return { usage: 0, quota: 0, supported: false };
  }

  async function clearAllStores() {
    for (const storeName of Object.values(STORES)) {
      await clearStore(storeName);
    }
  }

  async function exportAllStores() {
    const data = {};
    for (const storeName of Object.values(STORES)) {
      data[storeName] = await getAll(storeName);
    }
    return data;
  }

  return {
    STORES,
    open,
    withStore,
    wrapReq,
    getAll,
    get,
    put,
    bulkPut,
    remove,
    clearStore,
    count,
    queryByIndex,
    getStorageEstimate,
    clearAllStores,
    exportAllStores
  };
})();
