// app.js — Schermate e logica dell'interfaccia

import * as pdfjs from './lib/pdf.min.mjs';
import { analizzaEstratto } from './parser.js';
import {
  salvaMovimenti, tuttiMovimenti, categorizzaSenzaCategoria,
  tutteCategorie, salvaCategoria, eliminaCategoria, contaMovimenti,
} from './db.js';

pdfjs.GlobalWorkerOptions.workerSrc = './lib/pdf.worker.min.mjs';

const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio',
  'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const GRUPPI = { entrate: 'Entrate', uscite: 'Uscite', speciali: 'Speciali' };

const $ = sel => document.querySelector(sel);
let contoAttivo = 'conto';

// ================= Navigazione =================
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => vaiA(btn.dataset.vista));
});

function vaiA(vista) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('attiva', b.dataset.vista === vista));
  document.querySelectorAll('.vista').forEach(v => v.classList.toggle('nascosto', v.id !== 'vista-' + vista));
  if (vista === 'movimenti') mostraLista();
  if (vista === 'categorie') mostraCategorie();
}

// ================= Import PDF =================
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
  esito.innerHTML = righe.map(r => `<div>${esc(r)}</div>`).join('');
  e.target.value = '';
  vaiA('movimenti');
});

// ================= Movimenti =================
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('attiva'));
    btn.classList.add('attiva');
    contoAttivo = btn.dataset.conto;
    mostraLista();
  });
});

async function mostraLista() {
  const [movimenti, categorie] = await Promise.all([tuttiMovimenti(), tutteCategorie()]);
  const catPerId = Object.fromEntries(categorie.map(c => [c.id, c]));
  const tutti = movimenti.filter(m => m.conto === contoAttivo);
  const lista = $('#lista');
  if (!tutti.length) {
    lista.innerHTML = '<p class="vuoto">Nessun movimento. Importa un estratto conto PDF.</p>';
    return;
  }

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
          ${movs.map(m => {
            const c = catPerId[m.categoriaId];
            const chip = c
              ? `<span class="chip" style="--c:${c.colore}">${esc(c.nome)}</span>`
              : `<span class="chip vuota">Da categorizzare</span>`;
            return `
            <li>
              <div class="sx">
                <div class="descr">${esc(m.descrizione)}</div>
                <div class="data">${m.data.split('-').reverse().join('/')} ${chip}</div>
              </div>
              <div class="importo ${m.entrata ? 'piu' : 'meno'}">
                ${m.entrata ? '+' + euro.format(m.entrata) : '−' + euro.format(m.uscita)}
              </div>
            </li>`;
          }).join('')}
        </ul>
      </section>`;
  }
  lista.innerHTML = html;
}

// ================= Categorie =================
async function mostraCategorie() {
  const [categorie, movimenti] = await Promise.all([tutteCategorie(), tuttiMovimenti()]);
  const conteggio = {};
  movimenti.forEach(m => { if (m.categoriaId) conteggio[m.categoriaId] = (conteggio[m.categoriaId] || 0) + 1; });
  const senza = movimenti.filter(m => !m.categoriaId).length;

  let html = '';
  for (const [g, titolo] of Object.entries(GRUPPI)) {
    const principali = categorie.filter(c => !c.padre && c.gruppo === g);
    html += `<section class="gruppo"><h2>${titolo}</h2><ul>`;
    for (const p of principali) {
      html += rigaCategoria(p, conteggio[p.id] || 0, false);
      for (const s of categorie.filter(c => c.padre === p.id)) {
        html += rigaCategoria(s, conteggio[s.id] || 0, true);
      }
    }
    if (!principali.length) html += '<li class="vuoto-piccolo">Nessuna categoria</li>';
    html += '</ul></section>';
  }
  html += `<p class="nota">Da categorizzare: ${senza} movimenti</p>`;
  $('#lista-categorie').innerHTML = html;

  document.querySelectorAll('[data-cat]').forEach(li =>
    li.addEventListener('click', () => apriModale(categorie.find(c => c.id === li.dataset.cat))));
}

function rigaCategoria(c, n, sotto) {
  return `
    <li data-cat="${c.id}" class="${sotto ? 'sotto' : ''}">
      <span class="pallino" style="background:${c.colore}"></span>
      <span class="nome">${esc(c.nome)}</span>
      <span class="conta">${n}</span>
    </li>`;
}

$('#nuova-cat').addEventListener('click', () => apriModale(null));

// ---------- Modale crea / modifica ----------
let inModifica = null;

async function apriModale(cat) {
  inModifica = cat;
  const categorie = await tutteCategorie();
  const haFigli = cat && categorie.some(c => c.padre === cat.id);

  $('#modale-titolo').textContent = cat ? 'Modifica categoria' : 'Nuova categoria';
  $('#cat-nome').value = cat ? cat.nome : '';
  $('#cat-colore').value = cat ? cat.colore : '#3b82f6';

  // Posizione: principale in un gruppo, oppure sottocategoria di una principale
  let opzioni = Object.entries(GRUPPI)
    .map(([g, t]) => `<option value="g:${g}">Categoria principale – ${t}</option>`).join('');
  if (!haFigli) {
    opzioni += categorie
      .filter(c => !c.padre && (!cat || c.id !== cat.id))
      .map(c => `<option value="p:${c.id}">Sottocategoria di ${esc(c.nome)}</option>`).join('');
  }
  const sel = $('#cat-posizione');
  sel.innerHTML = opzioni;
  sel.value = cat ? (cat.padre ? 'p:' + cat.padre : 'g:' + cat.gruppo) : 'g:uscite';

  $('#cat-elimina').classList.toggle('nascosto', !cat);
  $('#modale').classList.remove('nascosto');
  $('#cat-nome').focus();
}

function chiudiModale() {
  $('#modale').classList.add('nascosto');
  inModifica = null;
}

$('#cat-annulla').addEventListener('click', chiudiModale);
$('#modale').addEventListener('click', e => { if (e.target.id === 'modale') chiudiModale(); });

$('#cat-salva').addEventListener('click', async () => {
  const nome = $('#cat-nome').value.trim();
  if (!nome) { $('#cat-nome').focus(); return; }

  const categorie = await tutteCategorie();
  const [tipo, val] = $('#cat-posizione').value.split(':');
  const cat = inModifica ? { ...inModifica } : {};
  cat.nome = nome;
  cat.colore = $('#cat-colore').value;
  if (tipo === 'g') { cat.padre = null; cat.gruppo = val; }
  else { cat.padre = val; cat.gruppo = categorie.find(c => c.id === val).gruppo; }

  await salvaCategoria(cat);
  // Le sottocategorie seguono il gruppo della principale
  for (const s of categorie.filter(c => c.padre === cat.id && c.gruppo !== cat.gruppo)) {
    await salvaCategoria({ ...s, gruppo: cat.gruppo });
  }
  chiudiModale();
  mostraCategorie();
});

$('#cat-elimina').addEventListener('click', async () => {
  const cat = inModifica;
  const categorie = await tutteCategorie();
  const nSotto = categorie.filter(c => c.padre === cat.id).length;
  const nMov = await contaMovimenti(cat.id);

  let msg = `Eliminare "${cat.nome}"`;
  if (nSotto) msg += `, le sue ${nSotto} sottocategorie`;
  msg += ` e ${nMov} movimenti?\n\nL'operazione non si può annullare.`;
  if (!confirm(msg)) return;

  await eliminaCategoria(cat.id);
  chiudiModale();
  mostraCategorie();
});

// ================= Utility =================
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Avvio: categorizza i movimenti importati prima che esistessero le categorie
categorizzaSenzaCategoria().then(() => vaiA('movimenti'));
