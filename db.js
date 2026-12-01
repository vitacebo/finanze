// db.js — Salvataggio dei dati sul telefono (IndexedDB)

import { CATEGORIE_INIZIALI, REGOLE_INIZIALI, AGGIUNTE, trovaCategoria, nomeEsercente } from './rules.js';

const DB_NOME = 'finanze';
const DB_VERSIONE = 8;
let dbPromise = null;

function apri() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NOME, DB_VERSIONE);
    req.onupgradeneeded = e => {
      const db = req.result;
      if (!db.objectStoreNames.contains('movimenti')) {
        const s = db.createObjectStore('movimenti', { keyPath: 'chiave' });
        s.createIndex('data', 'data');
      }
      if (!db.objectStoreNames.contains('categorie')) {
        const s = db.createObjectStore('categorie', { keyPath: 'id' });
        CATEGORIE_INIZIALI.forEach((c, i) => s.add({ ...c, ordine: i }));
      }
      if (!db.objectStoreNames.contains('regole')) {
        const s = db.createObjectStore('regole', { keyPath: 'id', autoIncrement: true });
        REGOLE_INIZIALI.forEach((r, i) => s.add({ ...r, ordine: i * 10 }));
      }
      // Aggiunte delle versioni successive (categorie e regole nuove)
      const tx = req.transaction;
      for (const [ver, agg] of Object.entries(AGGIUNTE)) {
        if (+ver <= e.oldVersion) continue;
        agg.categorie.forEach(c => tx.objectStore('categorie').put({ ...c, ordine: 1000 + +ver }));
        agg.regole.forEach((r, i) => tx.objectStore('regole').add({ ordine: +ver * 10000 + i, ...r }));
        // Rimette "da categorizzare" i movimenti da ricalcolare: all'avvio le regole li sistemano
        if (agg.ricategorizza && db.objectStoreNames.contains('movimenti')) {
          tx.objectStore('movimenti').openCursor().onsuccess = ev => {
            const cur = ev.target.result;
            if (!cur) return;
            const m = cur.value;
            if (!m.manuale && agg.ricategorizza.includes(m.categoriaId)) cur.update({ ...m, categoriaId: null });
            cur.continue();
          };
        }
      }
      // Versione 8: "Banca papà" si chiama "Banca"
      if (e.oldVersion >= 2 && e.oldVersion < 8) {
        const r8 = tx.objectStore('categorie').get('banca-papa');
        r8.onsuccess = () => {
          const c = r8.result;
          if (c && c.nome === 'Banca papà') tx.objectStore('categorie').put({ ...c, nome: 'Banca' });
        };
      }
      // Versione 7: la sottocategoria "Delivery" si chiama "Deliveroo"
      if (e.oldVersion >= 2 && e.oldVersion < 7) {
        const r7 = tx.objectStore('categorie').get('delivery');
        r7.onsuccess = () => {
          const c = r7.result;
          if (c && c.nome === 'Delivery') tx.objectStore('categorie').put({ ...c, nome: 'Deliveroo' });
        };
      }
      // Versione 6: commento automatico con il nome dell'esercente sui movimenti già salvati
      if (e.oldVersion < 6 && db.objectStoreNames.contains('movimenti')) {
        tx.objectStore('movimenti').openCursor().onsuccess = ev => {
          const cur = ev.target.result;
          if (!cur) return;
          const m = cur.value;
          if (!m.commento) {
            const nome = nomeEsercente(m);
            if (nome) cur.update({ ...m, commento: nome });
          }
          cur.continue();
        };
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Se un'altra finestra aggiorna il database, questa si chiude e ricarica
      db.onversionchange = () => { db.close(); location.reload(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Chiudi le altre finestre dell'app e riaprila per completare l'aggiornamento."));
  });
  return dbPromise;
}

// Utility: legge tutto uno store
async function tutti(store, indice) {
  const db = await apri();
  return new Promise((resolve, reject) => {
    const s = db.transaction(store).objectStore(store);
    const req = (indice ? s.index(indice) : s).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Utility: esegue operazioni in una transazione e aspetta la fine
async function inTransazione(stores, fn) {
  const db = await apri();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    let risultato;
    Promise.resolve(fn(tx)).then(r => { risultato = r; });
    tx.oncomplete = () => resolve(risultato);
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- Movimenti ----------

export const tuttiMovimenti = () => tutti('movimenti', 'data');

// Salva i movimenti nuovi (con categoria automatica) e scarta quelli già presenti
export async function salvaMovimenti(lista) {
  const regole = await regoleValide();
  return inTransazione('movimenti', tx => {
    const store = tx.objectStore('movimenti');
    const conteggio = { nuovi: 0, doppioni: 0 };
    for (const m of lista) {
      const req = store.add({ ...m, categoriaId: trovaCategoria(m, regole), commento: nomeEsercente(m) });
      req.onsuccess = () => conteggio.nuovi++;
      req.onerror = e => { e.preventDefault(); e.stopPropagation(); conteggio.doppioni++; };
    }
    return conteggio;
  });
}

// Applica le regole ai movimenti che non hanno ancora una categoria
export async function categorizzaSenzaCategoria() {
  const regole = await regoleValide();
  const movs = (await tuttiMovimenti()).filter(m => !m.categoriaId && !m.manuale);
  let n = 0;
  await inTransazione('movimenti', tx => {
    const store = tx.objectStore('movimenti');
    for (const m of movs) {
      const c = trovaCategoria(m, regole);
      if (c) { store.put({ ...m, categoriaId: c }); n++; }
    }
  });
  return n;
}

// ---------- Categorie ----------

export const tutteCategorie = async () =>
  (await tutti('categorie')).sort((a, b) => a.ordine - b.ordine);

export async function salvaCategoria(cat) {
  if (!cat.id) {
    cat.id = 'c' + Date.now();
    cat.ordine = Date.now();
  }
  await inTransazione('categorie', tx => { tx.objectStore('categorie').put(cat); });
  return cat;
}

// Conta i movimenti di una categoria e delle sue sottocategorie
export async function contaMovimenti(id) {
  const ids = await idConSottocategorie(id);
  return (await tuttiMovimenti()).filter(m => ids.includes(m.categoriaId)).length;
}

async function idConSottocategorie(id) {
  const cats = await tutteCategorie();
  return [id, ...cats.filter(c => c.padre === id).map(c => c.id)];
}

// Elimina categoria + sottocategorie + i loro movimenti + le loro regole
export async function eliminaCategoria(id) {
  const ids = await idConSottocategorie(id);
  const movs = (await tuttiMovimenti()).filter(m => ids.includes(m.categoriaId));
  const regole = (await tutteRegole()).filter(r => ids.includes(r.categoria));
  await inTransazione(['categorie', 'movimenti', 'regole'], tx => {
    ids.forEach(i => tx.objectStore('categorie').delete(i));
    movs.forEach(m => tx.objectStore('movimenti').delete(m.chiave));
    regole.forEach(r => tx.objectStore('regole').delete(r.id));
  });
  return movs.length;
}

// Salva un movimento modificato (categoria, commento)
export async function aggiornaMovimento(m) {
  await inTransazione('movimenti', tx => { tx.objectStore('movimenti').put(m); });
}

// ---------- Regole ----------

export const tutteRegole = async () =>
  (await tutti('regole')).sort((a, b) => a.ordine - b.ordine);

// Regole utilizzabili: solo quelle che puntano a categorie che esistono ancora
async function regoleValide() {
  const ids = new Set((await tutteCategorie()).map(c => c.id));
  return (await tutteRegole()).filter(r => ids.has(r.categoria));
}

// Nuova regola creata dall'utente: ha priorità su quelle esistenti.
// Applica subito la categoria agli altri movimenti con la stessa descrizione
// (tranne quelli cambiati a mano). Ritorna quanti movimenti ha aggiornato.
export async function aggiungiRegolaDescrizione(descrizione, categoria) {
  const testo = descrizione.toLowerCase();
  const movs = (await tuttiMovimenti())
    .filter(m => m.descrizione.toLowerCase() === testo && !m.manuale && m.categoriaId !== categoria);
  await inTransazione(['regole', 'movimenti'], tx => {
    tx.objectStore('regole').add({ categoria, testo, inizia: true, utente: true, ordine: -Date.now() });
    movs.forEach(m => tx.objectStore('movimenti').put({ ...m, categoriaId: categoria }));
  });
  return movs.length;
}

export async function eliminaRegola(id) {
  await inTransazione('regole', tx => { tx.objectStore('regole').delete(id); });
}

// ---------- Movimenti inseriti a mano ----------

export async function aggiungiMovimentoManuale(m) {
  const mov = {
    chiave: 'man:' + Date.now(), conto: 'conto', saldo: null, idTransazione: '', controparte: '',
    riferimento: 'Inserito a mano', manuale: true, aMano: true, ...m,
  };
  await inTransazione('movimenti', tx => { tx.objectStore('movimenti').add(mov); });
  return mov;
}

export async function eliminaMovimento(chiave) {
  await inTransazione('movimenti', tx => { tx.objectStore('movimenti').delete(chiave); });
}

// ---------- Backup ----------

export async function esportaTutto() {
  return {
    app: 'finanza', versione: DB_VERSIONE, creato: new Date().toISOString(),
    movimenti: await tuttiMovimenti(), categorie: await tutteCategorie(), regole: await tutteRegole(),
  };
}

// Sostituisce tutti i dati con quelli del backup
export async function ripristina(dati) {
  if (!dati || dati.app !== 'finanza' || !Array.isArray(dati.movimenti) || !Array.isArray(dati.categorie) || !Array.isArray(dati.regole)) {
    throw new Error('Il file non è un backup di Finanza.');
  }
  await inTransazione(['movimenti', 'categorie', 'regole'], tx => {
    for (const nome of ['movimenti', 'categorie', 'regole']) {
      const st = tx.objectStore(nome);
      st.clear();
      dati[nome].forEach(x => st.put(x));
    }
  });
  return dati.movimenti.length;
}
