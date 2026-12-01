// rules.js — Categorie iniziali e regole automatiche

// gruppo: 'entrate' | 'uscite' | 'speciali'
// I sottogruppi hanno "padre" = id della categoria principale
export const CATEGORIE_INIZIALI = [
  // Entrate
  { id: 'stipendio', nome: 'Stipendio', gruppo: 'entrate', padre: null, colore: '#22c55e' },
  { id: 'deliveroo-rider', nome: 'Deliveroo rider', gruppo: 'entrate', padre: null, colore: '#22d3ee' },
  { id: 'satispay', nome: 'Satispay', gruppo: 'entrate', padre: null, colore: '#e879f9' },

  // Uscite
  { id: 'spesa', nome: 'Spesa', gruppo: 'uscite', padre: null, colore: '#a3e635' },
  { id: 'ristoranti-bar', nome: 'Ristoranti e bar', gruppo: 'uscite', padre: null, colore: '#f97316' },
  { id: 'ristoranti', nome: 'Ristoranti', gruppo: 'uscite', padre: 'ristoranti-bar', colore: '#fda4af' },
  { id: 'bar', nome: 'Bar', gruppo: 'uscite', padre: 'ristoranti-bar', colore: '#fed7aa' },
  { id: 'delivery', nome: 'Deliveroo', gruppo: 'uscite', padre: 'ristoranti-bar', colore: '#5eead4' },
  { id: 'tabaccheria', nome: 'Tabaccheria', gruppo: 'uscite', padre: null, colore: '#9ca3af' },
  { id: 'sigarette', nome: 'Sigarette', gruppo: 'uscite', padre: 'tabaccheria', colore: '#78716c' },
  { id: 'ricariche', nome: 'Ricariche', gruppo: 'uscite', padre: 'tabaccheria', colore: '#cbd5e1' },
  { id: 'trasporti', nome: 'Trasporti', gruppo: 'uscite', padre: null, colore: '#3b82f6' },
  { id: 'autostrada', nome: 'Autostrada', gruppo: 'uscite', padre: 'trasporti', colore: '#60a5fa' },
  { id: 'treni', nome: 'Treni', gruppo: 'uscite', padre: 'trasporti', colore: '#0ea5e9' },
  { id: 'shopping', nome: 'Shopping', gruppo: 'uscite', padre: null, colore: '#ef4444' },
  { id: 'abbonamenti', nome: 'Abbonamenti', gruppo: 'uscite', padre: null, colore: '#a855f7' },
  { id: 'svago', nome: 'Svago', gruppo: 'uscite', padre: null, colore: '#facc15' },
  { id: 'tasse', nome: 'Tasse e bollettini', gruppo: 'uscite', padre: null, colore: '#a16207' },
  { id: 'altro', nome: 'Altro', gruppo: 'uscite', padre: null, colore: '#e5e7eb' },

  // Speciali (non contano come spese normali)
  { id: 'persone', nome: 'Persone', gruppo: 'speciali', padre: null, colore: '#14b8a6' },
  { id: 'banca-papa', nome: 'Banca', gruppo: 'speciali', padre: null, colore: '#d4a017' },
  { id: 'risparmio', nome: 'Risparmio', gruppo: 'speciali', padre: null, colore: '#6ee7b7' },
  { id: 'investimenti', nome: 'Investimenti', gruppo: 'speciali', padre: null, colore: '#818cf8' },
];

// Regole: la prima che corrisponde vince (ordine = priorità).
// testo: cercato (senza maiuscole) in descrizione + controparte
// inizia: true = la descrizione deve iniziare con il testo
// testi: lista di testi (basta uno)   min/max: importo minimo/massimo
// importi: lista di importi esatti   multiplo: importo multiplo di (es. 7,40 → 7,40 / 14,80 / 22,20)
// conto: 'conto' | 'deposito'   direzione: 'uscita' | 'entrata'   importo: valore esatto
const r = (categoria, testo, extra = {}) => ({ categoria, testo, ...extra });

export const REGOLE_INIZIALI = [
  // Risparmio: tutto il deposito + trasferimenti conto <-> deposito
  r('risparmio', '', { conto: 'deposito' }),
  r('risparmio', 'conto deposito senza vincoli'),

  // Banca papà: solo 500 € esatti a Cebotari Oleg
  r('banca-papa', 'cebotari oleg', { direzione: 'uscita', importo: 500 }),

  // Entrate
  r('stipendio', 'mvitalia', { direzione: 'entrata' }),
  r('deliveroo-rider', 'deliveroo', { direzione: 'entrata' }),
  r('satispay', 'satispay'),

  // Investimenti
  r('investimenti', 'revolut digital assets'),

  // Persone: bonifici verso/da persone (dopo stipendio, rider, Satispay)
  ...['pagamento a favore di', 'pagamento da parte di', 'pagamento da ', 'to ', 'from ', 'revolut bank uab']
    .map(t => r('persone', t, { inizia: true })),

  // Spesa
  ...['lidl', 'aldi', 'penny', 'mercatò', 'mercator', 'fast shopping', 'conad', 'supermercat'].map(t => r('spesa', t)),

  // Tabaccheria (i tabacchini-bar vanno qui, poi si corregge a mano)
  ...['tabacc', 'laurenti emanuela', 'burdisso giovanni'].map(t => r('tabaccheria', t)),

  // Ristoranti e bar
  r('delivery', 'deliveroo', { direzione: 'uscita' }),
  ...['mcdonald', 'burger king', 'kfc', 'sushi', 'trattoria', 'pizz', 'autogrill',
      "bosio's sandwiches", 'wolon prime food'].map(t => r('ristoranti', t)),
  ...['bar tom', 'de faule', 'caffe', 'cafe'].map(t => r('bar', t)),
  r('bar', 'bar ', { inizia: true }),

  // Trasporti
  r('autostrada', 'autostrad'),
  r('treni', 'trenitalia'),

  // Shopping
  ...['amazon', 'action', 'mio stile'].map(t => r('shopping', t)),

  // Abbonamenti
  ...['google', 'myiq'].map(t => r('abbonamenti', t)),
  r('abbonamenti', 'tim', { inizia: true }),

  // Svago
  ...['strike', 'zero gravity', 'lido'].map(t => r('svago', t)),

  // Tasse
  r('tasse', 'pagopa'),

  // Altro
  r('altro', 'commissione'),

];

// Trova la categoria per un movimento
export function trovaCategoria(m, regole) {
  const testo = (m.descrizione + ' ' + (m.controparte || '') + ' ' + (m.riferimento || '')).toLowerCase();
  const importo = m.uscita || m.entrata;
  const cent = Math.round(importo * 100);
  for (const reg of regole) {
    if (reg.conto && reg.conto !== m.conto) continue;
    if (reg.direzione === 'uscita' && !m.uscita) continue;
    if (reg.direzione === 'entrata' && !m.entrata) continue;
    if (reg.importo != null && importo !== reg.importo) continue;
    if (reg.min != null && importo < reg.min) continue;
    if (reg.max != null && importo > reg.max) continue;
    if (reg.importi && !reg.importi.some(v => Math.round(v * 100) === cent)) continue;
    if (reg.multiplo && (cent === 0 || cent % Math.round(reg.multiplo * 100) !== 0)) continue;
    if (reg.testi && !reg.testi.some(t => testo.includes(t))) continue;
    if (reg.inizia && !m.descrizione.toLowerCase().startsWith(reg.testo)) continue;
    if (!reg.inizia && reg.testo && !testo.includes(reg.testo)) continue;
    return reg.categoria;
  }
  return null;
}

const TABACCHI = ['tabacc', 'laurenti emanuela', 'burdisso giovanni', 'rolando federico',
  'caula massimo', 'tavella roberto', 'vivalda paola'];
const TABACCHI_2 = [...TABACCHI, 'debora iacampo', 'giaccardi davide'];
const BAR_TABACCHI = ['bar tom', 'de faule', 'bar le vele'];

// ---------- Aggiunte successive (applicate una volta sola all'aggiornamento) ----------
export const AGGIUNTE = {
  3: {
    categorie: [
      { id: 'salute', nome: 'Salute', gruppo: 'uscite', padre: null, colore: '#f472b6' },
    ],
    regole: [
      r('salute', 'farmacia'),
      ...['luka kacurri', 'debora iacampo', 'giaccardi davide'].map(t => r('persone', t)),
    ],
  },
  4: {
    categorie: [
      { id: 'carburante', nome: 'Carburante', gruppo: 'uscite', padre: 'trasporti', colore: '#a5b4fc' },
    ],
    // movimenti di queste categorie vengono ricalcolati con le regole nuove (tranne quelli cambiati a mano)
    ricategorizza: ['tabaccheria', 'bar'],
    regole: [
      // Tabaccheria: sigarette (pacchetto 5–7 €) e ricariche puff (7,40 € o multipli)
      r('ricariche', '', { testi: TABACCHI, direzione: 'uscita', multiplo: 7.40, ordine: -900000 }),
      r('sigarette', '', { testi: TABACCHI, direzione: 'uscita', min: 5, max: 7, ordine: -899999 }),
      // Bar-tabacchi: solo i prezzi esatti dei pacchetti
      r('sigarette', '', { testi: BAR_TABACCHI, direzione: 'uscita', importi: [5.50, 5.70, 5.80, 6.30], ordine: -899998 }),
      r('ricariche', 'smooke', { ordine: -899997 }),
      // Tabaccherie trovate su internet
      ...['rolando federico', 'caula massimo', 'tavella roberto', 'vivalda paola'].map(t => r('tabaccheria', t)),
      // Ristoranti e bar
      ...['horus', 'privata', 'scuffi giuseppe', 'cristiani sonny', 'cristiani bross', 'gusti e sapori',
        'enzo e claudia', 'fonticelli alessandro', 'danzi valentina', 'w&w beinasco'].map(t => r('ristoranti', t)),
      r('bar', 'cremeria'),
      // Svago
      ...['mad monkey', 'postojna', 'k1 speed', 'coomeet', 'comewel'].map(t => r('svago', t)),
      // Shopping
      ...['cisalfa', 'alba catti', 'flying tiger', 'tiger italia', 'driessen'].map(t => r('shopping', t)),
      // Abbonamenti, tasse, carburante
      ...['claude', 'anthropic'].map(t => r('abbonamenti', t)),
      r('tasse', 'nexi'),
      ...['q8', 'esso', 'tamoil'].map(t => r('carburante', t)),
    ],
  },
  5: {
    categorie: [],
    ricategorizza: ['tabaccheria', 'persone'],
    regole: [
      // Debora Iacampo e Giaccardi Davide sono tabaccherie
      r('ricariche', '', { testi: TABACCHI_2, direzione: 'uscita', multiplo: 9, ordine: -910004 }), // vecchie ricariche da 9 €
      r('ricariche', '', { testi: TABACCHI_2, direzione: 'uscita', multiplo: 7.40, ordine: -910003 }),
      r('sigarette', '', { testi: TABACCHI_2, direzione: 'uscita', min: 5, max: 7, ordine: -910002 }),
      r('tabaccheria', '', { testi: ['debora iacampo', 'giaccardi davide'], ordine: -910001 }),
    ],
  },
};

// Nome pulito dell'esercente o della persona, usato come commento automatico.
// Esempi: "McDonald's" → "McDonald's", "Pagamento a favore di ALESSANDRO COSCIUG" → "Alessandro Cosciug"
export function nomeEsercente(m) {
  if (m.conto === 'deposito' || /conto deposito/i.test(m.descrizione)) return '';
  // Bonifici Revolut verso persone: il nome vero è nella controparte
  const base = /^revolut bank/i.test(m.descrizione) && m.controparte ? m.controparte.split(',')[0] : m.descrizione;
  let n = base
    .replace(/^(pagamento a favore di|pagamento da parte di|pagamento da|to|from)\s+/i, '')
    .replace(/\s+(tasso revolut|costo:).*$/i, '')
    .trim();
  if (n && n === n.toUpperCase()) {
    n = n.toLowerCase().replace(/(^|[\s'-])\S/g, c => c.toUpperCase());
  }
  return n;
}

// Colori il più diversi possibile tra loro (aggiornamento versione 9)
export const COLORI_V9 = {
  'stipendio': '#22c55e',
  'deliveroo-rider': '#22d3ee',
  'satispay': '#e879f9',
  'spesa': '#a3e635',
  'ristoranti-bar': '#f97316',
  'ristoranti': '#fda4af',
  'bar': '#fed7aa',
  'delivery': '#5eead4',
  'tabaccheria': '#9ca3af',
  'sigarette': '#78716c',
  'ricariche': '#cbd5e1',
  'trasporti': '#3b82f6',
  'autostrada': '#60a5fa',
  'treni': '#0ea5e9',
  'carburante': '#a5b4fc',
  'shopping': '#ef4444',
  'abbonamenti': '#a855f7',
  'svago': '#facc15',
  'tasse': '#a16207',
  'altro': '#e5e7eb',
  'salute': '#f472b6',
  'persone': '#14b8a6',
  'banca-papa': '#d4a017',
  'risparmio': '#6ee7b7',
  'investimenti': '#818cf8'
};
