// rules.js — Categorie iniziali e regole automatiche

// gruppo: 'entrate' | 'uscite' | 'speciali'
// I sottogruppi hanno "padre" = id della categoria principale
export const CATEGORIE_INIZIALI = [
  // Entrate
  { id: 'stipendio', nome: 'Stipendio', gruppo: 'entrate', padre: null, colore: '#059669' },
  { id: 'deliveroo-rider', nome: 'Deliveroo rider', gruppo: 'entrate', padre: null, colore: '#00ccbc' },
  { id: 'satispay', nome: 'Satispay', gruppo: 'entrate', padre: null, colore: '#ef4136' },

  // Uscite
  { id: 'spesa', nome: 'Spesa', gruppo: 'uscite', padre: null, colore: '#16a34a' },
  { id: 'ristoranti-bar', nome: 'Ristoranti e bar', gruppo: 'uscite', padre: null, colore: '#f97316' },
  { id: 'ristoranti', nome: 'Ristoranti', gruppo: 'uscite', padre: 'ristoranti-bar', colore: '#f97316' },
  { id: 'bar', nome: 'Bar', gruppo: 'uscite', padre: 'ristoranti-bar', colore: '#fb923c' },
  { id: 'delivery', nome: 'Delivery', gruppo: 'uscite', padre: 'ristoranti-bar', colore: '#fdba74' },
  { id: 'tabaccheria', nome: 'Tabaccheria', gruppo: 'uscite', padre: null, colore: '#78716c' },
  { id: 'sigarette', nome: 'Sigarette', gruppo: 'uscite', padre: 'tabaccheria', colore: '#78716c' },
  { id: 'ricariche', nome: 'Ricariche', gruppo: 'uscite', padre: 'tabaccheria', colore: '#a8a29e' },
  { id: 'trasporti', nome: 'Trasporti', gruppo: 'uscite', padre: null, colore: '#2563eb' },
  { id: 'autostrada', nome: 'Autostrada', gruppo: 'uscite', padre: 'trasporti', colore: '#2563eb' },
  { id: 'treni', nome: 'Treni', gruppo: 'uscite', padre: 'trasporti', colore: '#60a5fa' },
  { id: 'shopping', nome: 'Shopping', gruppo: 'uscite', padre: null, colore: '#db2777' },
  { id: 'abbonamenti', nome: 'Abbonamenti', gruppo: 'uscite', padre: null, colore: '#7c3aed' },
  { id: 'svago', nome: 'Svago', gruppo: 'uscite', padre: null, colore: '#eab308' },
  { id: 'tasse', nome: 'Tasse e bollettini', gruppo: 'uscite', padre: null, colore: '#475569' },
  { id: 'altro', nome: 'Altro', gruppo: 'uscite', padre: null, colore: '#9ca3af' },

  // Speciali (non contano come spese normali)
  { id: 'persone', nome: 'Persone', gruppo: 'speciali', padre: null, colore: '#0891b2' },
  { id: 'banca-papa', nome: 'Banca papà', gruppo: 'speciali', padre: null, colore: '#b45309' },
  { id: 'risparmio', nome: 'Risparmio', gruppo: 'speciali', padre: null, colore: '#0d9488' },
  { id: 'investimenti', nome: 'Investimenti', gruppo: 'speciali', padre: null, colore: '#4f46e5' },
];

// Regole: la prima che corrisponde vince (ordine = priorità).
// testo: cercato (senza maiuscole) in descrizione + controparte
// inizia: true = la descrizione deve iniziare con il testo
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
  for (const reg of regole) {
    if (reg.conto && reg.conto !== m.conto) continue;
    if (reg.direzione === 'uscita' && !m.uscita) continue;
    if (reg.direzione === 'entrata' && !m.entrata) continue;
    if (reg.importo != null && (m.uscita || m.entrata) !== reg.importo) continue;
    if (reg.inizia && !m.descrizione.toLowerCase().startsWith(reg.testo)) continue;
    if (!reg.inizia && reg.testo && !testo.includes(reg.testo)) continue;
    return reg.categoria;
  }
  return null;
}

// ---------- Aggiunte successive (applicate una volta sola all'aggiornamento) ----------
export const AGGIUNTE = {
  3: {
    categorie: [
      { id: 'salute', nome: 'Salute', gruppo: 'uscite', padre: null, colore: '#e11d48' },
    ],
    regole: [
      r('salute', 'farmacia'),
      ...['luka kacurri', 'debora iacampo', 'giaccardi davide'].map(t => r('persone', t)),
    ],
  },
};
