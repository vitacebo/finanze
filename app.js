// app.js — Schermate e logica dell'interfaccia

import * as pdfjs from './lib/pdf.min.mjs';
import { analizzaEstratto } from './parser.js';
import { salvaMovimenti, tuttiMovimenti } from './db.js';

pdfjs.GlobalWorkerOptions.workerSrc = './lib/pdf.worker.min.mjs';

const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio',
  'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

const $ = sel => document.querySelector(sel);
let contoAttivo = 'conto';

// ---------- Import PDF ----------
$('#file').addEventListener('change', async e => {
  const files = [...e.target.files];
  if (!files.length) return;
  const esito = $('#esito');
  esito.className = 'esito';
  esito.textContent = 'Lettura in corso…';

  const righe = [];
  for (const f of files) {
    try {
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
      const r = await analizzaEstratto(doc);
      if (!r.ok) { righe.push(`❌ ${f.name}: ${r.errore}`); continue; }
      const { nuovi, doppioni } = await salvaMovimenti(r.movimenti);
      righe.push(`✅ ${f.name}: ${nuovi} nuovi, ${doppioni} già presenti`);
    } catch (err) {
      righe.push(`❌ ${f.name}: impossibile leggere il file`);
      console.error(err);
    }
  }
  esito.innerHTML = righe.map(r => `<div>${escapeHtml(r)}</div>`).join('');
  e.target.value = '';
  mostraLista();
});

// ---------- Schede Conto / Deposito ----------
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('attiva'));
    btn.classList.add('attiva');
    contoAttivo = btn.dataset.conto;
    mostraLista();
  });
});

// ---------- Lista movimenti per mese ----------
async function mostraLista() {
  const tutti = (await tuttiMovimenti()).filter(m => m.conto === contoAttivo);
  const lista = $('#lista');
  if (!tutti.length) {
    lista.innerHTML = '<p class="vuoto">Nessun movimento. Importa un estratto conto PDF.</p>';
    return;
  }

  // Dal più recente al più vecchio
  tutti.sort((a, b) => b.data.localeCompare(a.data));

  const perMese = new Map();
  for (const m of tutti) {
    const k = m.data.slice(0, 7);
    if (!perMese.has(k)) perMese.set(k, []);
    perMese.get(k).push(m);
  }

  let html = '';
  for (const [k, movs] of perMese) {
    const [anno, mese] = k.split('-');
    const uscite = movs.reduce((s, m) => s + m.uscita, 0);
    const entrate = movs.reduce((s, m) => s + m.entrata, 0);
    html += `
      <section class="mese">
        <header>
          <h2>${MESI[+mese - 1]} ${anno}</h2>
          <div class="totali">
            <span class="piu">+${euro.format(entrate)}</span>
            <span class="meno">−${euro.format(uscite)}</span>
          </div>
        </header>
        <ul>
          ${movs.map(m => `
            <li>
              <div class="sx">
                <div class="descr">${escapeHtml(m.descrizione)}</div>
                <div class="data">${m.data.split('-').reverse().join('/')}</div>
              </div>
              <div class="importo ${m.entrata ? 'piu' : 'meno'}">
                ${m.entrata ? '+' + euro.format(m.entrata) : '−' + euro.format(m.uscita)}
              </div>
            </li>`).join('')}
        </ul>
      </section>`;
  }
  lista.innerHTML = html;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

mostraLista();
