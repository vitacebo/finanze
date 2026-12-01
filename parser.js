// parser.js — Legge gli estratti conto PDF di Revolut e restituisce i movimenti.
// Funziona sia nel browser che in Node (riceve un documento PDF.js già aperto).

const MESI = { gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };
const RE_DATA = /^(\d{1,2}) (gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic) (\d{4})$/;
const RE_IMPORTO = /^-?[\d.]+,\d{2}€$/;

// "1.234,56€" -> 1234.56
export function parseImporto(s) {
  return parseFloat(s.replace('€', '').replace(/\./g, '').replace(',', '.'));
}

function parseData(s) {
  const m = s.match(RE_DATA);
  if (!m) return null;
  const g = m[1].padStart(2, '0');
  const mm = String(MESI[m[2]]).padStart(2, '0');
  return `${m[3]}-${mm}-${g}`; // formato ISO: 2026-01-05
}

// Raggruppa i pezzi di testo di una pagina in righe (stessa altezza y)
function righeDellaPagina(items) {
  const pezzi = items
    .filter(it => it.str && it.str.trim())
    .map(it => ({ x: it.transform[4], y: it.transform[5], s: it.str.trim() }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const righe = [];
  for (const p of pezzi) {
    const r = righe.find(r => Math.abs(r.y - p.y) < 2);
    if (r) r.pezzi.push(p);
    else righe.push({ y: p.y, pezzi: [p] });
  }
  righe.forEach(r => r.pezzi.sort((a, b) => a.x - b.x));
  return righe.sort((a, b) => b.y - a.y);
}

// Semplice hash per creare una chiave quando manca l'ID transazione
function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Analizza un documento PDF.js.
 * Ritorna { ok, errore?, movimenti: [...] }
 */
export async function analizzaEstratto(doc) {
  const movimenti = [];
  let sezione = null;   // 'conto' | 'deposito'
  let col = null;       // posizioni x delle colonne
  let corrente = null;  // movimento in costruzione
  let eEstratto = false;

  const chiudi = () => {
    if (!corrente) return;
    const m = corrente;
    m.chiave = m.idTransazione
      ? 'id:' + m.conto + ':' + m.idTransazione // lo stesso ID compare sia nel conto che nel deposito
      : 'h:' + hash([m.conto, m.data, m.descrizione, m.uscita, m.entrata, m.saldo].join('|'));
    movimenti.push(m);
    corrente = null;
  };

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const righe = righeDellaPagina(tc.items);

    for (const riga of righe) {
      const primo = riga.pezzi[0];
      const testo = riga.pezzi.map(x => x.s).join(' ');

      if (testo.startsWith('Estratto conto')) eEstratto = true;

      // Inizio di una nuova sezione
      if (/^Transazioni del conto/.test(testo)) { chiudi(); sezione = 'conto'; continue; }
      if (/^Transazioni deposito/.test(testo)) { chiudi(); sezione = 'deposito'; continue; }
      if (/^Riepilogo del saldo/.test(testo)) { chiudi(); sezione = null; continue; }

      // Intestazione colonne (si ripete su ogni pagina)
      if (primo.s === 'Data' && riga.pezzi.some(x => x.s === 'Descrizione')) {
        chiudi();
        const pos = n => (riga.pezzi.find(x => x.s.startsWith(n)) || {}).x;
        col = {
          data: primo.x,
          descr: pos('Descrizione'),
          uscita: pos('Denaro in uscita'),
          entrata: pos('Denaro in entrata'),
          saldo: pos('Saldo'),
        };
        continue;
      }

      if (!sezione || !col) continue;

      // Riga principale di un movimento: inizia con una data nella colonna "Data"
      const data = Math.abs(primo.x - col.data) < 5 ? parseData(primo.s) : null;
      if (data) {
        chiudi();
        corrente = {
          conto: sezione, data, descrizione: '', uscita: 0, entrata: 0, saldo: null,
          riferimento: '', idTransazione: '', controparte: '',
        };
        for (const pz of riga.pezzi.slice(1)) {
          if (RE_IMPORTO.test(pz.s)) {
            const v = parseImporto(pz.s);
            const dist = k => Math.abs(pz.x - col[k]);
            const k = ['uscita', 'entrata', 'saldo'].sort((a, b) => dist(a) - dist(b))[0];
            corrente[k] = v;
          } else {
            corrente.descrizione += (corrente.descrizione ? ' ' : '') + pz.s;
          }
        }
        continue;
      }

      // Righe di dettaglio sotto il movimento (stessa colonna della descrizione)
      if (corrente && Math.abs(primo.x - col.descr) < 3) {
        if (testo.startsWith('Riferimento:')) corrente.riferimento = testo.slice(12).trim();
        else if (testo.startsWith('ID transazione:')) corrente.idTransazione = testo.slice(15).trim();
        else if (testo.startsWith('A:')) corrente.controparte = testo.slice(2).trim();
        else if (testo.startsWith('Da:')) corrente.controparte = testo.slice(3).trim();
        else if (testo.startsWith('Carta:')) { /* numero carta: non salvato */ }
        else corrente.descrizione += ' ' + testo; // descrizione su più righe
      } else if (corrente && primo.x < col.descr - 3) {
        chiudi(); // fine dei movimenti nella pagina (piè di pagina)
      }
    }
    chiudi();
  }

  if (!eEstratto || movimenti.length === 0 && !sezione) {
    return { ok: false, errore: 'Questo PDF non è un estratto conto Revolut.', movimenti: [] };
  }
  return { ok: true, movimenti };
}
