// db.js — Salvataggio dei dati sul telefono (IndexedDB)

const DB_NOME = 'finanze';
const DB_VERSIONE = 1;
let dbPromise = null;

function apri() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NOME, DB_VERSIONE);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('movimenti')) {
        const s = db.createObjectStore('movimenti', { keyPath: 'chiave' });
        s.createIndex('data', 'data');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

// Salva i movimenti nuovi e scarta quelli già presenti (stessa chiave)
export async function salvaMovimenti(lista) {
  const db = await apri();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('movimenti', 'readwrite');
    const store = tx.objectStore('movimenti');
    let nuovi = 0, doppioni = 0;
    for (const m of lista) {
      const req = store.add({ ...m, categoriaId: null, commento: '' });
      req.onsuccess = () => nuovi++;
      req.onerror = e => { e.preventDefault(); e.stopPropagation(); doppioni++; };
    }
    tx.oncomplete = () => resolve({ nuovi, doppioni });
    tx.onerror = () => reject(tx.error);
  });
}

export async function tuttiMovimenti() {
  const db = await apri();
  return new Promise((resolve, reject) => {
    const req = db.transaction('movimenti').objectStore('movimenti').index('data').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
