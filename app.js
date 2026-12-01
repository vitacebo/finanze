// app.js — Schermate e logica dell'interfaccia

import * as pdfjs from './lib/pdf.min.mjs';
import { analizzaEstratto } from './parser.js';
import {
  salvaMovimenti, tuttiMovimenti, categorizzaSenzaCategoria, aggiornaMovimento,
  tutteCategorie, salvaCategoria, eliminaCategoria, contaMovimenti,
  aggiungiRegolaDescrizione, tutteRegole, eliminaRegola, aggiungiMovimentoManuale, eliminaMovimento,
  esportaTutto, ripristina,
} from './db.js';
import { haPin, verifica, impostaPin, rimuoviPin, avviaBlocco } from './pin.js';

pdfjs.GlobalWorkerOptions.workerSrc = './lib/pdf.worker.min.mjs';

const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio',
  'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const GRUPPI = { entrate: 'Entrate', uscite: 'Uscite', speciali: 'Speciali' };
const TITOLI = { riepilogo: 'Riepilogo', movimenti: 'Movimenti', grafico: 'Grafico', categorie: 'Categorie', regole: 'Regole' };

const $ = sel => document.querySelector(sel);
const $$ = sel => document.querySelectorAll(sel);
let contoAttivo = 'conto';
let testoRicerca = '';
let filtroDir = 'tutti';        // movimenti: 'tutti' | 'entrate' | 'uscite'
let direzioneGrafico = 'uscite'; // grafico: 'uscite' | 'entrate'
let filtroCat = ''; // '' = tutte, '_nessuna' = da categorizzare, altrimenti id categoria
let vistaAttiva = 'riepilogo';

// ================= Navigazione e menu =================
$$('[data-vista]').forEach(btn => btn.addEventListener('click', () => { chiudiMenu(); vaiA(btn.dataset.vista); }));

function vaiA(vista) {
  vistaAttiva = vista;
  $$('.menu-voce[data-vista]').forEach(b => b.classList.toggle('attiva', b.dataset.vista === vista));
  $$('.vista').forEach(v => v.classList.toggle('nascosto', v.id !== 'vista-' + vista));
  $('#titolo').textContent = TITOLI[vista];
  $('#filtro').classList.toggle('nascosto', !['movimenti', 'grafico'].includes(vista));
  applicaFiltro();
}

// Evita che un disegno vecchio (più lento) sovrascriva quello nuovo
const versioni = {};
const nuovoDisegno = nome => { const v = (versioni[nome] || 0) + 1; versioni[nome] = v; return () => versioni[nome] === v; };

function aggiorna() {
  if (vistaAttiva === 'riepilogo') mostraRiepilogo();
  if (vistaAttiva === 'movimenti') mostraLista();
  if (vistaAttiva === 'grafico') mostraGrafico();
  if (vistaAttiva === 'categorie') mostraCategorie();
  if (vistaAttiva === 'regole') mostraRegole();
}

$('#apri-menu').addEventListener('click', () => $('#menu').classList.remove('nascosto'));
$('#menu').addEventListener('click', e => { if (e.target.id === 'menu') chiudiMenu(); });
function chiudiMenu() { $('#menu').classList.add('nascosto'); }

$('#nuova-cat-menu').addEventListener('click', () => { chiudiMenu(); vaiA('categorie'); apriModaleCategoria(null); });

$('#riapplica').addEventListener('click', async () => {
  chiudiMenu();
  const n = await categorizzaSenzaCategoria();
  mostraEsito([`🔄 ${n} movimenti categorizzati`]);
  applicaFiltro();
});

function mostraEsito(righe) {
  const esito = $('#esito');
  esito.className = 'esito';
  esito.innerHTML = righe.map(r => `<div>${esc(r)}</div>`).join('') + '<div class="chiudi">Tocca per chiudere</div>';
}
$('#esito').addEventListener('click', () => $('#esito').classList.add('nascosto'));

// ================= Import PDF =================
$('#file').addEventListener('change', async e => {
  chiudiMenu();
  const files = [...e.target.files];
  if (!files.length) return;
  mostraEsito(['Lettura in corso…']);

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
  mostraEsito(righe);
  e.target.value = '';
  vaiA('movimenti');
});

// ================= Filtro date =================
const filtro = { preset: 'tutto', da: '', a: '' };
try { Object.assign(filtro, JSON.parse(localStorage.getItem('filtro') || '{}')); } catch { /* ignora */ }

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function calcolaPreset(preset) {
  const oggi = new Date();
  const y = oggi.getFullYear(), m = oggi.getMonth();
  switch (preset) {
    case 'mese': return { da: iso(new Date(y, m, 1)), a: iso(oggi) };
    case 'mese-scorso': return { da: iso(new Date(y, m - 1, 1)), a: iso(new Date(y, m, 0)) };
    case 'anno': return { da: `${y}-01-01`, a: iso(oggi) };
    case 'stipendio': {
      const cats = await tutteCategorie();
      const idStip = cats.filter(c => c.id === 'stipendio' || c.padre === 'stipendio').map(c => c.id);
      const stip = (await tuttiMovimenti()).filter(x => idStip.includes(x.categoriaId)).map(x => x.data).sort();
      return { da: stip.length ? stip[stip.length - 1] : '', a: iso(oggi) };
    }
    case 'tutto': return { da: '', a: '' };
    default: return { da: filtro.da, a: filtro.a };
  }
}

async function applicaFiltro() {
  if (filtro.preset !== 'personalizzato') Object.assign(filtro, await calcolaPreset(filtro.preset));
  $('#filtro-preset').value = filtro.preset;
  $('#filtro-da').value = filtro.da;
  $('#filtro-a').value = filtro.a;
  try { localStorage.setItem('filtro', JSON.stringify(filtro)); } catch { /* ignora */ }
  aggiorna();
}

$('#filtro-preset').addEventListener('change', e => { filtro.preset = e.target.value; applicaFiltro(); });
$('#filtro-da').addEventListener('change', e => { filtro.preset = 'personalizzato'; filtro.da = e.target.value; applicaFiltro(); });
$('#filtro-a').addEventListener('change', e => { filtro.preset = 'personalizzato'; filtro.a = e.target.value; applicaFiltro(); });

const nelPeriodo = m => (!filtro.da || m.data >= filtro.da) && (!filtro.a || m.data <= filtro.a);

// ================= Movimenti =================
$$('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.tab').forEach(b => b.classList.remove('attiva'));
    btn.classList.add('attiva');
    contoAttivo = btn.dataset.conto;
    mostraLista();
  });
});

$('#filtro-cat').addEventListener('change', e => { filtroCat = e.target.value; mostraLista(); });
$$('#seg-dir [data-dir]').forEach(b => b.addEventListener('click', () => { filtroDir = b.dataset.dir; mostraLista(); }));
$('#cerca').addEventListener('input', e => { testoRicerca = e.target.value.trim().toLowerCase(); mostraLista(); });

// Apre la lista movimenti filtrata su una categoria (dal grafico)
function apriCategoria(id) {
  filtroCat = id;
  filtroDir = direzioneGrafico === 'entrate' ? 'entrate' : 'tutti';
  contoAttivo = 'conto';
  $$('.tab').forEach(b => b.classList.toggle('attiva', b.dataset.conto === 'conto'));
  vaiA('movimenti');
  window.scrollTo(0, 0);
}

const eInteresse = m => m.conto === 'deposito' && m.descrizione.startsWith('Interessi netti');

async function mostraLista() {
  const attuale = nuovoDisegno('lista');
  const [movimenti, categorie] = await Promise.all([tuttiMovimenti(), tutteCategorie()]);
  if (!attuale()) return;
  const catPerId = Object.fromEntries(categorie.map(c => [c.id, c]));

  // Filtro per categoria (con le sue sottocategorie)
  if (filtroCat && filtroCat !== '_nessuna' && !catPerId[filtroCat]) filtroCat = '';
  const sel = $('#filtro-cat');
  sel.innerHTML = '<option value="">Tutte le categorie</option><option value="_nessuna">Da categorizzare</option>'
    + opzioniCategorie(categorie, false);
  sel.value = filtroCat;
  sel.classList.toggle('attivo', !!filtroCat);
  const idsCat = filtroCat && filtroCat !== '_nessuna'
    ? [filtroCat, ...categorie.filter(c => c.padre === filtroCat).map(c => c.id)] : null;
  const passaCat = m => !filtroCat || (filtroCat === '_nessuna' ? !catPerId[m.categoriaId] : idsCat.includes(m.categoriaId));

  const passaRicerca = m => !testoRicerca ||
    [m.descrizione, m.commento, m.controparte, m.riferimento].some(t => (t || '').toLowerCase().includes(testoRicerca));
  const passaDir = m => filtroDir === 'tutti' || (filtroDir === 'entrate' ? m.entrata > 0 : m.uscita > 0);
  $$('#seg-dir [data-dir]').forEach(b => b.classList.toggle('attivo', b.dataset.dir === filtroDir));
  const tutti = movimenti.filter(m => m.conto === contoAttivo && nelPeriodo(m) && passaCat(m) && passaRicerca(m) && passaDir(m));
  const lista = $('#lista');

  // Riquadro con il totale della categoria scelta
  const riass = $('#riassunto-cat');
  if (filtroCat) {
    const netto = tutti.reduce((t, m) => t + m.entrata - m.uscita, 0);
    const nome = filtroCat === '_nessuna' ? 'Da categorizzare' : catPerId[filtroCat].nome;
    riass.innerHTML = `<div>${esc(nome)} · ${tutti.length} movimenti<br>
      <b class="${netto >= 0 ? 'piu' : 'meno'}">${netto >= 0 ? '+' : '−'}${euro.format(Math.abs(netto))}</b></div>
      <button id="togli-filtro-cat">✕ Tutte</button>`;
    riass.classList.remove('nascosto');
    $('#togli-filtro-cat').onclick = () => { filtroCat = ''; mostraLista(); };
  } else {
    riass.classList.add('nascosto');
  }

  if (!tutti.length) {
    lista.innerHTML = '<p class="vuoto">Nessun movimento in questo periodo.</p>';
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
  for (const [k, tuttiDelMese] of perMese) {
    const [anno, mese] = k.split('-');
    const nomeMese = `${MESI[+mese - 1]} ${anno}`;

    // Nel deposito gli interessi del mese diventano una sola riga
    let movs = tuttiDelMese;
    const interessi = tuttiDelMese.filter(eInteresse);
    if (interessi.length) {
      movs = tuttiDelMese.filter(m => !eInteresse(m));
      const tot = interessi.reduce((s, m) => s + m.entrata - m.uscita, 0);
      movs.unshift({
        sintetico: true, descrizione: `Interessi di ${nomeMese}`, data: interessi[0].data,
        entrata: Math.max(tot, 0), uscita: Math.max(-tot, 0), categoriaId: 'risparmio',
        commento: `${interessi.length} accrediti giornalieri`,
      });
    }

    const uscite = tuttiDelMese.reduce((s, m) => s + m.uscita, 0);
    const entrate = tuttiDelMese.reduce((s, m) => s + m.entrata, 0);
    html += `
      <section class="mese">
        <header>
          <h2>${nomeMese}</h2>
          <div class="totali">
            ${entrate ? `<span class="piu">+${euro.format(entrate)}</span>` : ''}
            ${uscite ? `<span class="meno">−${euro.format(uscite)}</span>` : ''}
          </div>
        </header>
        <ul>
          ${movs.map(m => {
            const c = catPerId[m.categoriaId];
            const avatar = c
              ? `<span class="avatar" style="--c:${c.colore}">${esc(m.descrizione.trim()[0] || "?")}</span>`
              : `<span class="avatar vuota">?</span>`;
            const cat = c ? esc(c.nome) : '<span class="cat-vuota">Da categorizzare</span>';
            const [, mm, gg] = m.data.split('-');
            return `
            <li ${m.sintetico ? '' : `data-mov="${esc(m.chiave)}"`}>
              ${avatar}
              <div class="sx">
                <div class="descr">${esc(mostraNome(m.descrizione))}</div>
                <div class="sotto-riga">${cat} · ${+gg}/${+mm}${m.aMano ? ' · <span class="a-mano">a mano</span>' : ''}</div>
                ${m.commento && m.commento !== m.descrizione ? `<div class="commento">${esc(m.commento)}</div>` : ''}
              </div>
              <div class="importo ${m.entrata || !m.uscita ? 'piu' : 'meno'}">
                ${m.entrata || !m.uscita ? '+' + euro.format(m.entrata) : '−' + euro.format(m.uscita)}
              </div>
            </li>`;
          }).join('')}
        </ul>
      </section>`;
  }
  lista.innerHTML = html;

  $$('[data-mov]').forEach(li => li.addEventListener('click', () =>
    apriModaleMovimento(movimenti.find(m => m.chiave === li.dataset.mov), categorie)));
}

// ---------- Modale movimento ----------
let movInModifica = null;

function opzioniCategorie(categorie, conVuota = true) {
  let html = conVuota ? `<option value="">Da categorizzare</option>` : '';
  for (const [g, titolo] of Object.entries(GRUPPI)) {
    html += `<optgroup label="${titolo}">`;
    for (const p of categorie.filter(c => !c.padre && c.gruppo === g)) {
      html += `<option value="${p.id}">${esc(p.nome)}</option>`;
      for (const s of categorie.filter(c => c.padre === p.id)) {
        html += `<option value="${s.id}">   └ ${esc(s.nome)}</option>`;
      }
    }
    html += '</optgroup>';
  }
  return html;
}

function apriModaleMovimento(m, categorie) {
  movInModifica = m;
  $('#mov-descr').textContent = mostraNome(m.descrizione);
  const importo = m.entrata || !m.uscita ? '+' + euro.format(m.entrata) : '−' + euro.format(m.uscita);
  $('#mov-info').innerHTML = `
    <div><b>${importo}</b> · ${m.data.split('-').reverse().join('/')} · ${m.conto === 'deposito' ? 'Conto risparmio' : 'Conto'}</div>
    ${m.controparte ? `<div>${esc(m.controparte)}</div>` : ''}
    ${m.riferimento ? `<div>Rif: ${esc(m.riferimento)}</div>` : ''}`;
  $('#mov-categoria').innerHTML = opzioniCategorie(categorie);
  $('#mov-categoria').value = m.categoriaId || '';
  $('#mov-regola').checked = false;
  $('#mov-regola-testo').textContent = `Usa questa categoria per tutti i movimenti "${m.descrizione}"`;
  $('#mov-commento').value = m.commento || '';
  $('#mov-elimina').classList.toggle('nascosto', !m.aMano);
  $('#modale-mov').classList.remove('nascosto');
}

function chiudiModaleMovimento() { $('#modale-mov').classList.add('nascosto'); movInModifica = null; }
$('#mov-annulla').addEventListener('click', chiudiModaleMovimento);
$('#modale-mov').addEventListener('click', e => { if (e.target.id === 'modale-mov') chiudiModaleMovimento(); });

$('#mov-salva').addEventListener('click', async () => {
  const m = { ...movInModifica };
  const nuovaCat = $('#mov-categoria').value || null;
  if (nuovaCat !== m.categoriaId) { m.categoriaId = nuovaCat; m.manuale = true; }
  m.commento = $('#mov-commento').value.trim();
  await aggiornaMovimento(m);

  if ($('#mov-regola').checked && nuovaCat) {
    const n = await aggiungiRegolaDescrizione(m.descrizione, nuovaCat);
    mostraEsito([`✅ Regola salvata: aggiornati altri ${n} movimenti "${m.descrizione}"`]);
  }
  chiudiModaleMovimento();
  aggiorna();
});

$('#mov-elimina').addEventListener('click', async () => {
  if (!confirm(`Eliminare il movimento "${movInModifica.descrizione}"?`)) return;
  await eliminaMovimento(movInModifica.chiave);
  chiudiModaleMovimento();
  aggiorna();
});

// ---------- Nuovo movimento a mano (es. contanti) ----------
$('#nuovo-mov-menu').addEventListener('click', async () => {
  chiudiMenu();
  $('#nuovo-tipo').value = 'uscita';
  $('#nuovo-importo').value = '';
  $('#nuovo-descr').value = '';
  $('#nuovo-data').value = iso(new Date());
  $('#nuovo-categoria').innerHTML = opzioniCategorie(await tutteCategorie());
  $('#nuovo-categoria').value = '';
  $('#nuovo-commento').value = '';
  $('#modale-nuovo').classList.remove('nascosto');
});
const chiudiNuovo = () => $('#modale-nuovo').classList.add('nascosto');
$('#nuovo-annulla').addEventListener('click', chiudiNuovo);
$('#modale-nuovo').addEventListener('click', e => { if (e.target.id === 'modale-nuovo') chiudiNuovo(); });
$('#nuovo-salva').addEventListener('click', async () => {
  const importo = Math.round(parseFloat(String($('#nuovo-importo').value).replace(',', '.')) * 100) / 100;
  const descrizione = $('#nuovo-descr').value.trim();
  const data = $('#nuovo-data').value;
  if (!(importo > 0)) { $('#nuovo-importo').focus(); return; }
  if (!descrizione) { $('#nuovo-descr').focus(); return; }
  if (!data) { $('#nuovo-data').focus(); return; }
  const tipo = $('#nuovo-tipo').value;
  await aggiungiMovimentoManuale({
    data, descrizione,
    uscita: tipo === 'uscita' ? importo : 0,
    entrata: tipo === 'entrata' ? importo : 0,
    categoriaId: $('#nuovo-categoria').value || null,
    commento: $('#nuovo-commento').value.trim(),
  });
  chiudiNuovo();
  mostraEsito([`✅ Aggiunto: ${descrizione} ${tipo === 'uscita' ? '−' : '+'}${euro.format(importo)}`]);
  vaiA('movimenti');
});

// ================= Riepilogo per periodo di stipendio =================
const dataBreve = d => { const [y, m, g] = d.split('-'); return `${+g} ${MESI[+m - 1].slice(0, 3).toLowerCase()} ${y}`; };
const giornoPrima = d => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - 1); return iso(x); };

// Saldo dopo l'ultimo movimento della lista. Nello stesso giorno l'ordine non è noto,
// quindi cerca il movimento il cui saldo non è il "saldo prima" di nessun altro.
function ultimoSaldo(lista) {
  const conSaldo = lista.filter(m => m.saldo != null); // i movimenti a mano non hanno saldo
  if (!conSaldo.length) return null;
  const ultimoGiorno = conSaldo.reduce((d, m) => (m.data > d ? m.data : d), '');
  const delGiorno = conSaldo.filter(m => m.data === ultimoGiorno);
  const prima = m => Math.round((m.saldo + m.uscita - m.entrata) * 100);
  if (!delGiorno.length) return null;
  const fine = delGiorno.find(m => !delGiorno.some(x => x !== m && prima(x) === Math.round(m.saldo * 100)));
  return (fine || delGiorno[delGiorno.length - 1]).saldo;
}

// Periodi di stipendio: da uno stipendio al giorno prima del successivo (dal più recente)
function periodiStipendio(movimenti, catPerId) {
  const principale = c => (c && c.padre ? catPerId[c.padre] : c);
  const stipendi = movimenti.filter(m => m.conto === 'conto' && principale(catPerId[m.categoriaId])?.id === 'stipendio')
    .map(m => m.data).sort();
  const inizi = [...new Set(stipendi)];
  const oggi = iso(new Date());
  return inizi.map((da, i) => ({ da, a: i + 1 < inizi.length ? giornoPrima(inizi[i + 1]) : oggi })).reverse();
}

// Spesa netta (uscite − rimborsi) di una categoria e delle sue sottocategorie in un intervallo
function spesaCategoria(movimenti, categorie, idCat, da, a) {
  const ids = [idCat, ...categorie.filter(c => c.padre === idCat).map(c => c.id)];
  return movimenti.filter(m => m.conto === 'conto' && m.data >= da && m.data <= a && ids.includes(m.categoriaId))
    .reduce((t, m) => t + m.uscita - m.entrata, 0);
}

async function mostraRiepilogo() {
  const attuale = nuovoDisegno('riepilogo');
  const [movimenti, categorie] = await Promise.all([tuttiMovimenti(), tutteCategorie()]);
  if (!attuale()) return;
  const catPerId = Object.fromEntries(categorie.map(c => [c.id, c]));
  const principale = c => (c && c.padre ? catPerId[c.padre] : c);

  // --- Card in alto: deposito e Banca papà (da sempre) ---
  const dep = movimenti.filter(m => m.conto === 'deposito');
  const saldoDep = ultimoSaldo(dep) || 0;
  const interessi = dep.filter(eInteresse).reduce((s, m) => s + m.entrata - m.uscita, 0);
  const bancaPapa = movimenti.filter(m => m.conto === 'conto' && principale(catPerId[m.categoriaId])?.id === 'banca-papa')
    .reduce((s, m) => s + m.uscita - m.entrata, 0);

  // --- Periodi: da uno stipendio al giorno prima del successivo ---
  const oggi = iso(new Date());
  const periodi = periodiStipendio(movimenti, catPerId);

  const saldoConto = ultimoSaldo(movimenti.filter(m => m.conto === 'conto')) || 0;
  let primo = null; // dati del periodo in corso, per il riquadro grande

  let html = `
    <section class="cards">
      <div class="card"><div class="card-tit">Conto risparmio</div><div class="card-val">${euro.format(saldoDep)}</div>
        <div class="card-sub">di cui interessi ${euro.format(interessi)}</div></div>
      <div class="card"><div class="card-tit">Banca</div><div class="card-val">${euro.format(bancaPapa)}</div>
        <div class="card-sub">totale messo da parte</div></div>
    </section>`;

  // Budget: periodo di stipendio in corso (o mese in corso se non ci sono stipendi)
  const corrente = periodi[0] || { da: oggi.slice(0, 8) + '01', a: oggi };
  const conBudget = categorie.filter(c => c.budget > 0);
  const avvisi = [];
  if (conBudget.length) {
    html += '<div class="titolo-sezione">Budget di questo periodo</div><section class="budget">';
    for (const c of conBudget) {
      const speso = Math.max(0, spesaCategoria(movimenti, categorie, c.id, corrente.da, corrente.a));
      const perc = speso / c.budget * 100;
      const classe = perc >= 100 ? 'superato' : perc >= 80 ? 'attenzione' : '';
      if (classe) avvisi.push({ nome: c.nome, perc, classe });
      html += `
        <div class="budget-riga">
          <div class="budget-testa"><span>${esc(c.nome)}</span>
            <span>${euro.format(speso)} di ${euro.format(c.budget)}</span></div>
          <div class="barra"><div class="${classe}" style="width:${Math.min(perc, 100).toFixed(1)}%"></div></div>
        </div>`;
    }
    html += '</section>';
  }

  if (!periodi.length) {
    html += '<p class="vuoto">Nessuno stipendio trovato. Importa un estratto conto.</p>';
  } else {
    html += '<div class="titolo-sezione">Periodi di stipendio</div>';
  }

  for (const p of periodi) {
    const movs = movimenti.filter(m => m.conto === 'conto' && m.data >= p.da && m.data <= p.a);
    let entrate = 0, spese = 0, senza = 0;
    const speciali = new Map(); // id categoria speciale -> netto (entrate - uscite)
    for (const m of movs) {
      const c = principale(catPerId[m.categoriaId]);
      const netto = m.entrata - m.uscita;
      if (!c) senza += netto;
      else if (c.gruppo === 'entrate') entrate += netto;
      else if (c.gruppo === 'uscite') spese -= netto;
      else speciali.set(c.id, (speciali.get(c.id) || 0) + netto);
    }
    const differenza = movs.reduce((s, m) => s + m.entrata - m.uscita, 0);
    const saldoFine = ultimoSaldo(movs);
    if (!primo) primo = { entrate, spese, da: p.da };

    const riga = (nome, valore, colore, nota = '') => `
      <li><span class="pallino" style="background:${colore}"></span>
        <span class="nome">${esc(nome)}${nota ? `<small>${nota}</small>` : ''}</span>
        <span class="${valore >= 0 ? 'piu' : 'meno'}">${valore >= 0 ? '+' : '−'}${euro.format(Math.abs(valore))}</span></li>`;

    let righeSpeciali = '';
    for (const [id, netto] of [...speciali].sort((a, b) => a[1] - b[1])) {
      if (Math.abs(netto) < 0.005) continue;
      const c = catPerId[id];
      const nota = id === 'risparmio' ? (netto < 0 ? 'messi nel conto risparmio' : 'ripresi dal conto risparmio') : '';
      righeSpeciali += riga(c.nome, netto, c.colore, nota);
    }

    html += `
      <section class="periodo">
        <header>
          <h2>${dataBreve(p.da)} → ${p.a === oggi ? 'oggi' : dataBreve(p.a)}</h2>
          <span class="${differenza >= 0 ? 'piu' : 'meno'}">${differenza >= 0 ? '+' : '−'}${euro.format(Math.abs(differenza))}</span>
        </header>
        <ul>
          ${riga('Entrate', entrate, '#059669')}
          ${riga('Spese', -spese, '#dc2626')}
          ${righeSpeciali}
          ${Math.abs(senza) >= 0.005 ? riga('Da categorizzare', senza, '#d1d5db') : ''}
        </ul>
        ${saldoFine != null ? `<div class="saldo-fine">Saldo conto a fine periodo: <b>${euro.format(saldoFine)}</b></div>` : ''}
      </section>`;
  }
  const hero = `
    <section class="hero">
      <div class="hero-label">Saldo conto</div>
      <div class="hero-val">${euro.format(saldoConto)}</div>
      ${primo ? `<div class="hero-sub">
        <span class="piu">+${euro.format(primo.entrate)}</span>
        <span class="meno">−${euro.format(primo.spese)}</span>
        <span style="color:var(--testo-3)">dal ${dataBreve(primo.da)}</span>
      </div>` : ''}
      ${avvisi.length ? `<div class="avvisi">${avvisi.map(v =>
        `<span class="avviso ${v.classe === 'superato' ? '' : 'attenzione'}">${v.classe === 'superato' ? '⚠️' : '⏳'} ${esc(v.nome)} ${Math.round(v.perc)}%</span>`).join('')}</div>` : ''}
    </section>`;
  $('#riepilogo').innerHTML = hero + html;
}

// ================= Grafico spese =================
async function mostraGrafico() {
  const attuale = nuovoDisegno('grafico');
  const [movimenti, categorie] = await Promise.all([tuttiMovimenti(), tutteCategorie()]);
  if (!attuale()) return;
  const catPerId = Object.fromEntries(categorie.map(c => [c.id, c]));

  // Somma per categoria principale (e per sottocategoria)
  const entrateMode = direzioneGrafico === 'entrate';
  const fette = new Map();
  for (const m of movimenti) {
    if (m.conto !== 'conto' || !nelPeriodo(m)) continue;
    const c = catPerId[m.categoriaId];
    let idPrinc, idSotto, valore;
    if (entrateMode) {
      // Entrate: soldi ricevuti (i rimborsi delle spese restano nel grafico delle uscite)
      if (!m.entrata) continue;
      const princ = c && (c.padre ? catPerId[c.padre] : c);
      if (princ && princ.gruppo === 'uscite') continue;
      if (princ && princ.id === 'risparmio') continue; // spostamenti dal Conto risparmio: non sono entrate vere
      idPrinc = princ ? princ.id : '_nessuna'; idSotto = c && c.padre ? c.id : null;
      valore = m.entrata;
    } else if (!c) {
      if (!m.uscita) continue;
      idPrinc = '_nessuna'; idSotto = null; valore = m.uscita;
    } else {
      // Spese + soldi messi in Banca e nel Conto risparmio
      const princ = c.padre ? catPerId[c.padre] : c;
      if (!princ || (princ.gruppo !== 'uscite' && !['banca-papa', 'risparmio'].includes(princ.id))) continue;
      idPrinc = princ.id; idSotto = c.padre ? c.id : null;
      valore = m.uscita - m.entrata; // i rimborsi riducono la spesa
    }
    if (!fette.has(idPrinc)) fette.set(idPrinc, { tot: 0, sotto: new Map() });
    const f = fette.get(idPrinc);
    f.tot += valore;
    f.sotto.set(idSotto, (f.sotto.get(idSotto) || 0) + valore);
  }

  const voci = [...fette]
    .map(([id, f]) => ({
      id, tot: f.tot, sotto: f.sotto,
      nome: id === '_nessuna' ? 'Da categorizzare' : catPerId[id].nome,
      colore: id === '_nessuna' ? '#d1d5db' : catPerId[id].colore,
    }))
    .filter(v => v.tot > 0.004)
    .sort((a, b) => b.tot - a.tot);
  const totale = voci.reduce((s, v) => s + v.tot, 0);

  const andamento = graficoAndamento(movimenti, catPerId);
  const selettore = `
    <div class="seg seg-dir">
      <button data-dirg="uscite" class="${entrateMode ? '' : 'attivo'}">Uscite</button>
      <button data-dirg="entrate" class="${entrateMode ? 'attivo' : ''}">Entrate</button>
    </div>`;
  const collegaDirezione = () => $$('[data-dirg]').forEach(b => b.addEventListener('click', () => {
    direzioneGrafico = b.dataset.dirg;
    mostraGrafico();
  }));
  if (!voci.length) {
    $('#grafico').innerHTML = selettore + `<p class="vuoto">Nessuna ${entrateMode ? 'entrata' : 'spesa'} in questo periodo.</p>` + andamento;
    collegaDirezione();
    return;
  }

  $('#grafico').innerHTML = selettore + `
    <section class="card-grafico">
      <div class="seg">
        ${[['torta', 'Ciambella'], ['barre', 'Barre'], ['mappa', 'Mappa']].map(([t, n]) =>
          `<button data-tipo="${t}" class="${tipoGrafico === t ? 'attivo' : ''}">${n}</button>`).join('')}
      </div>
      <div id="area-grafico">${disegnaGrafico(voci, totale)}</div>
      <div id="info-sel" class="info-sel nascosto"></div>
      <ul class="legenda">
        ${voci.map(v => {
          const haSotto = v.sotto.size > 1 || (v.sotto.size === 1 && !v.sotto.has(null));
          return `
          <li data-voce="${v.id}">
            <div class="riga-legenda">
              ${haSotto ? `<button class="freccia" aria-label="Sottocategorie"><svg viewBox="0 0 24 24" class="chev" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>` : '<span class="freccia-vuota"></span>'}
              <span class="pallino" style="background:${v.colore}"></span>
              <span class="nome">${esc(v.nome)}</span>
              <span class="perc">${(v.tot / totale * 100).toFixed(1)}%</span>
              <span class="valore">${euro.format(v.tot)}</span>
            </div>
            ${haSotto ? `
              <ul class="dettaglio nascosto">
                ${[...v.sotto].sort((a, b) => b[1] - a[1]).map(([sid, val]) => `
                  <li data-apri="${sid || v.id}"><span>${esc(sid ? catPerId[sid].nome : 'Senza sottocategoria')}</span>
                      <span>${euro.format(val)}</span></li>`).join('')}
              </ul>` : ''}
          </li>`;
        }).join('')}
      </ul>
      <p class="nota">${entrateMode
        ? 'Soldi entrati nel conto: stipendio, Deliveroo, persone… Gli spostamenti dal Conto risparmio non contano: sono soldi tuoi che tornano indietro.'
        : 'Spese del conto, più i soldi messi in Banca e nel Conto risparmio (al netto di quelli ripresi).'} Tocca una voce per vedere i suoi movimenti, il tasto a sinistra per le sottocategorie.</p>
    </section>${andamento}`;

  collegaDirezione();
  $$('[data-voce]').forEach(li => li.querySelector('.riga-legenda').addEventListener('click', e => {
    const d = li.querySelector('.dettaglio');
    // La freccia apre/chiude le sottocategorie, il resto della riga apre i movimenti
    if (d && e.target.closest('.freccia')) {
      d.classList.toggle('nascosto');
      li.querySelector('.freccia').classList.toggle('aperta', !d.classList.contains('nascosto'));
      return;
    }
    apriCategoria(li.dataset.voce);
  }));
  $$('[data-apri]').forEach(el => el.addEventListener('click', () => apriCategoria(el.dataset.apri)));

  // Cambio tipo di grafico
  $$('.seg [data-tipo]').forEach(b => b.addEventListener('click', () => {
    tipoGrafico = b.dataset.tipo;
    try { localStorage.setItem('tipoGrafico', tipoGrafico); } catch { /* ignora */ }
    $$('.seg [data-tipo]').forEach(x => x.classList.toggle('attivo', x === b));
    $('#area-grafico').innerHTML = disegnaGrafico(voci, totale);
    collegaSezioni(voci, totale);
  }));
  collegaSezioni(voci, totale);
}

// ---------- Tre tipi di grafico per le stesse voci ----------
let tipoGrafico = 'torta';
try { tipoGrafico = localStorage.getItem('tipoGrafico') || 'torta'; } catch { /* ignora */ }

function disegnaGrafico(voci, totale) {
  if (tipoGrafico === 'barre') return graficoBarre(voci, totale);
  if (tipoGrafico === 'mappa') return graficoMappa(voci, totale);
  return torta(voci, totale);
}

// Tocco su una sezione: evidenzia e mostra di che categoria si tratta
function collegaSezioni(voci, totale) {
  $$('#area-grafico [data-seg]').forEach(el => el.addEventListener('click', e => {
    e.stopPropagation();
    selezionaSezione(el.dataset.seg, voci, totale);
  }));
}

function selezionaSezione(id, voci, totale) {
  const v = voci.find(x => x.id === id);
  if (!v) return;
  $$('#area-grafico [data-seg]').forEach(el => el.classList.toggle('spento', el.dataset.seg !== id));
  const perc = (v.tot / totale * 100).toFixed(1).replace('.', ',');
  if (tipoGrafico === 'torta') {
    $('#torta-label').textContent = v.nome.length > 18 ? v.nome.slice(0, 17) + '…' : v.nome;
    $('#torta-totale').textContent = euro.format(v.tot);
  }
  const info = $('#info-sel');
  info.innerHTML = `
    <span class="pallino" style="background:${v.colore}"></span>
    <div class="info-testo"><b>${esc(v.nome)}</b><small>${euro.format(v.tot)} · ${perc}% del totale</small></div>
    <button id="info-apri">Movimenti</button>`;
  info.classList.remove('nascosto');
  $('#info-apri').onclick = () => apriCategoria(v.id);
}

// Barre orizzontali, dalla voce più grande
function graficoBarre(voci, totale) {
  const max = voci[0].tot;
  const H = 26, W = 320;
  const righe = voci.map((v, i) => {
    const w = Math.max(3, v.tot / max * 160);
    const y = i * H;
    const nome = v.nome.length > 15 ? v.nome.slice(0, 14) + '…' : v.nome;
    return `<g data-seg="${v.id}">
      <rect x="0" y="${y}" width="${W}" height="${H}" fill="transparent"/>
      <text x="0" y="${y + 17}" class="b-nome">${esc(nome)}</text>
      <rect x="100" y="${y + 6}" width="${w}" height="14" rx="4" fill="${v.colore}"/>
      <text x="${104 + w}" y="${y + 17}" class="b-val">${Math.round(v.tot)} €</text>
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${voci.length * H}" class="grafico-barre">${righe}</svg>`;
}

// Mappa ad aree (treemap): ogni rettangolo è grande quanto la sua spesa
function graficoMappa(voci, totale) {
  const W = 320, H = 240, rett = [];
  const dividi = (lista, x, y, w, h) => {
    if (!lista.length) return;
    if (lista.length === 1) { rett.push({ v: lista[0], x, y, w, h }); return; }
    const somma = lista.reduce((t, v) => t + v.tot, 0);
    let acc = 0, k = 0;
    while (k < lista.length - 1 && acc + lista[k].tot <= somma / 2) acc += lista[k++].tot;
    if (k === 0) { acc = lista[0].tot; k = 1; }
    const q = acc / somma;
    if (w >= h) { dividi(lista.slice(0, k), x, y, w * q, h); dividi(lista.slice(k), x + w * q, y, w * (1 - q), h); }
    else { dividi(lista.slice(0, k), x, y, w, h * q); dividi(lista.slice(k), x, y + h * q, w, h * (1 - q)); }
  };
  dividi(voci, 0, 0, W, H);
  const blocchi = rett.map(({ v, x, y, w, h }) => {
    const grande = w > 58 && h > 34;
    const maxCar = Math.floor(w / 6.2);
    const nome = v.nome.length > maxCar ? v.nome.slice(0, Math.max(maxCar - 1, 1)) + '…' : v.nome;
    return `<g data-seg="${v.id}">
      <rect x="${x + 1}" y="${y + 1}" width="${Math.max(w - 2, 0)}" height="${Math.max(h - 2, 0)}" rx="6" fill="${v.colore}"/>
      ${grande ? `<text x="${x + 7}" y="${y + 17}" class="m-nome">${esc(nome)}</text>
      <text x="${x + 7}" y="${y + 31}" class="m-val">${Math.round(v.tot / totale * 100)}%</text>` : ''}
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico-mappa">${blocchi}</svg>`;
}

// Grafico a barre: spese per periodo di stipendio (ultimi 8)
function graficoAndamento(movimenti, catPerId) {
  const periodi = periodiStipendio(movimenti, catPerId).slice(0, 8).reverse();
  if (periodi.length < 2) return '';
  const valori = periodi.map(p => movimenti
    .filter(m => m.conto === 'conto' && m.data >= p.da && m.data <= p.a)
    .reduce((t, m) => {
      const c = catPerId[m.categoriaId];
      const g = c && (c.padre ? catPerId[c.padre] : c)?.gruppo;
      const princId = c && (c.padre ? c.padre : c.id);
      if (direzioneGrafico === 'entrate') return g === 'uscite' || princId === 'risparmio' ? t : t + m.entrata;
      if (!c) return t + m.uscita;
      return g === 'uscite' ? t + m.uscita - m.entrata : t;
    }, 0));
  const max = Math.max(...valori, 1);
  const media = valori.reduce((a, b) => a + b, 0) / valori.length;
  const W = 320, H = 170, base = 140, alto = 110, passo = W / periodi.length, larg = passo * 0.6;
  const barre = periodi.map((p, i) => {
    const h = valori[i] / max * alto;
    const x = i * passo + (passo - larg) / 2;
    const [, mm, gg] = p.da.split('-');
    const ultimo = i === periodi.length - 1;
    return `<rect x="${x}" y="${base - h}" width="${larg}" height="${h}" rx="4" fill="${ultimo ? 'var(--accento)' : 'var(--s3)'}"/>
      <text x="${x + larg / 2}" y="${base - h - 5}" text-anchor="middle" class="val">${Math.round(valori[i])}</text>
      <text x="${x + larg / 2}" y="${base + 14}" text-anchor="middle">${+gg} ${MESI[+mm - 1].slice(0, 3).toLowerCase()}</text>`;
  }).join('');
  const yMedia = base - media / max * alto;
  return `
    <section class="card-andamento">
      <h3>Andamento ${direzioneGrafico === 'entrate' ? 'entrate' : 'spese'}</h3>
      <div class="sub">Per periodo di stipendio · media ${euro.format(media)} (linea tratteggiata)</div>
      <svg viewBox="0 0 ${W} ${H}" class="barre">
        ${barre}
        <line x1="0" x2="${W}" y1="${yMedia}" y2="${yMedia}" stroke="var(--testo-3)" stroke-dasharray="4 4"/>
      </svg>
    </section>`;
}

// Disegna una torta (ciambella) in SVG
function torta(voci, totale) {
  const R = 90, r = 55, C = 100;
  const punto = (ang, raggio) => [C + raggio * Math.sin(ang), C - raggio * Math.cos(ang)];
  let ang = 0;
  const pezzi = voci.map(v => {
    const quota = v.tot / totale;
    if (quota >= 0.9999) {
      return `<circle data-seg="${v.id}" cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="${v.colore}" stroke-width="${R - r}"/>`;
    }
    const a0 = ang, a1 = ang + quota * 2 * Math.PI;
    ang = a1;
    const grande = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = punto(a0, R), [x1, y1] = punto(a1, R);
    const [x2, y2] = punto(a1, r), [x3, y3] = punto(a0, r);
    return `<path data-seg="${v.id}" d="M${x0} ${y0} A${R} ${R} 0 ${grande} 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 ${grande} 0 ${x3} ${y3}Z" fill="${v.colore}" stroke-width="2"/>`;
  }).join('');
  return `
    <svg viewBox="0 0 200 200" class="torta">
      ${pezzi}
      <text x="100" y="94" text-anchor="middle" class="torta-label" id="torta-label">${direzioneGrafico === 'entrate' ? 'Entrate' : 'Uscite'}</text>
      <text x="100" y="114" text-anchor="middle" class="torta-totale" id="torta-totale">${euro.format(totale)}</text>
    </svg>`;
}

// ================= Categorie =================
async function mostraCategorie() {
  const attuale = nuovoDisegno('categorie');
  const [categorie, movimenti] = await Promise.all([tutteCategorie(), tuttiMovimenti()]);
  if (!attuale()) return;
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

  $$('[data-cat]').forEach(li =>
    li.addEventListener('click', () => apriModaleCategoria(categorie.find(c => c.id === li.dataset.cat))));
}

function rigaCategoria(c, n, sotto) {
  return `
    <li data-cat="${c.id}" class="${sotto ? 'sotto' : ''}">
      <span class="pallino" style="background:${c.colore}"></span>
      <span class="nome">${esc(c.nome)}${c.budget > 0 ? ` <span class="conta">· budget ${euro.format(c.budget)}</span>` : ''}</span>
      <span class="conta">${n}</span>
    </li>`;
}

$('#nuova-cat').addEventListener('click', () => apriModaleCategoria(null));

// ---------- Modale crea / modifica categoria ----------
let catInModifica = null;

async function apriModaleCategoria(cat) {
  catInModifica = cat;
  const categorie = await tutteCategorie();
  const haFigli = cat && categorie.some(c => c.padre === cat.id);

  $('#modale-titolo').textContent = cat ? 'Modifica categoria' : 'Nuova categoria';
  $('#cat-nome').value = cat ? cat.nome : '';
  $('#cat-colore').value = cat ? cat.colore : '#3b82f6';
  $('#cat-budget').value = cat && cat.budget > 0 ? cat.budget : '';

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
}

function chiudiModaleCategoria() { $('#modale').classList.add('nascosto'); catInModifica = null; }
$('#cat-annulla').addEventListener('click', chiudiModaleCategoria);
$('#modale').addEventListener('click', e => { if (e.target.id === 'modale') chiudiModaleCategoria(); });

$('#cat-salva').addEventListener('click', async () => {
  const nome = $('#cat-nome').value.trim();
  if (!nome) { $('#cat-nome').focus(); return; }

  const categorie = await tutteCategorie();
  const [tipo, val] = $('#cat-posizione').value.split(':');
  const cat = catInModifica ? { ...catInModifica } : {};
  cat.nome = nome;
  cat.colore = $('#cat-colore').value;
  const budget = parseFloat(String($('#cat-budget').value).replace(',', '.'));
  cat.budget = budget > 0 ? budget : null;
  if (tipo === 'g') { cat.padre = null; cat.gruppo = val; }
  else { cat.padre = val; cat.gruppo = categorie.find(c => c.id === val).gruppo; }

  await salvaCategoria(cat);
  for (const s of categorie.filter(c => c.padre === cat.id && c.gruppo !== cat.gruppo)) {
    await salvaCategoria({ ...s, gruppo: cat.gruppo });
  }
  chiudiModaleCategoria();
  mostraCategorie();
});

$('#cat-elimina').addEventListener('click', async () => {
  const cat = catInModifica;
  const categorie = await tutteCategorie();
  const nSotto = categorie.filter(c => c.padre === cat.id).length;
  const nMov = await contaMovimenti(cat.id);

  let msg = `Eliminare "${cat.nome}"`;
  if (nSotto) msg += `, le sue ${nSotto} sottocategorie`;
  msg += ` e ${nMov} movimenti?\n\nL'operazione non si può annullare.`;
  if (!confirm(msg)) return;

  await eliminaCategoria(cat.id);
  chiudiModaleCategoria();
  mostraCategorie();
});

// ================= Regole =================
function descriviRegola(r) {
  const parti = [];
  if (r.testo) parti.push(r.inizia ? `inizia con "${r.testo}"` : `contiene "${r.testo}"`);
  if (r.testi) parti.push(r.testi.length > 3 ? `uno di ${r.testi.length} negozi (${r.testi.slice(0, 2).join(', ')}…)` : r.testi.join(', '));
  if (r.conto === 'deposito') parti.push('nel deposito');
  if (r.direzione) parti.push(r.direzione === 'uscita' ? 'in uscita' : 'in entrata');
  if (r.importo != null) parti.push(`importo ${euro.format(r.importo)}`);
  if (r.min != null || r.max != null) parti.push(`tra ${euro.format(r.min ?? 0)} e ${euro.format(r.max ?? 0)}`);
  if (r.importi) parti.push(`importi ${r.importi.map(v => euro.format(v)).join(', ')}`);
  if (r.multiplo) parti.push(`multipli di ${euro.format(r.multiplo)}`);
  return parti.join(' · ') || 'tutti i movimenti';
}

async function mostraRegole() {
  const attuale = nuovoDisegno('regole');
  const [regole, categorie] = await Promise.all([tutteRegole(), tutteCategorie()]);
  if (!attuale()) return;
  const catPerId = Object.fromEntries(categorie.map(c => [c.id, c]));
  const tue = regole.filter(r => r.utente || r.ordine < -1e11);
  const auto = regole.filter(r => !tue.includes(r));
  const riga = r => {
    const c = catPerId[r.categoria];
    return `<li class="regola">
      <span class="pallino" style="background:${c ? c.colore : '#555'}"></span>
      <div class="testo-regola">${c ? esc(c.nome) : '<i>categoria eliminata</i>'}<small>${esc(descriviRegola(r))}</small></div>
      <button data-elimina-regola="${r.id}">Elimina</button></li>`;
  };
  $('#lista-regole').innerHTML = `
    <p class="nota" style="text-align:left">Le regole decidono la categoria dei movimenti importati. Vince la prima che corrisponde, nell'ordine qui sotto.</p>
    <section class="gruppo"><h2>Create da te (${tue.length})</h2><ul>
      ${tue.map(riga).join('') || '<li class="vuoto-piccolo">Nessuna. Si creano con "Usa questa categoria per tutti" quando modifichi un movimento.</li>'}
    </ul></section>
    <section class="gruppo"><h2>Automatiche (${auto.length})</h2><ul>${auto.map(riga).join('')}</ul></section>`;
  $$('[data-elimina-regola]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Eliminare questa regola? I movimenti già categorizzati non cambiano.')) return;
    await eliminaRegola(+b.dataset.eliminaRegola);
    mostraRegole();
  }));
}

// ================= Backup =================
$('#esporta').addEventListener('click', async () => {
  chiudiMenu();
  const dati = await esportaTutto();
  const nome = `finanza-backup-${iso(new Date())}.json`;
  const file = new File([JSON.stringify(dati)], nome, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Backup Finanza' });
      mostraEsito([`✅ Backup pronto: ${dati.movimenti.length} movimenti`]);
      return;
    }
  } catch (err) {
    if (err.name === 'AbortError') return; // condivisione annullata
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  mostraEsito([`✅ Backup salvato nei Download: ${nome}`]);
});

$('#file-backup').addEventListener('change', async e => {
  chiudiMenu();
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const dati = JSON.parse(await f.text());
    const quando = dati.creato ? new Date(dati.creato).toLocaleString('it-IT') : 'data sconosciuta';
    if (!confirm(`Ripristinare il backup del ${quando}?\n\nTutti i dati attuali verranno sostituiti.`)) return;
    const n = await ripristina(dati);
    mostraEsito([`✅ Backup ripristinato: ${n} movimenti`]);
    vaiA('riepilogo');
  } catch (err) {
    mostraEsito(['❌ ' + (err.message || 'File non valido')]);
  }
});

// ================= PIN =================
function aggiornaVocePin() { $('#pin-menu-testo').textContent = haPin() ? 'Blocco con PIN (attivo)' : 'Blocco con PIN'; }

$('#pin-menu').addEventListener('click', () => {
  chiudiMenu();
  const attivo = haPin();
  $('#pin-titolo').textContent = attivo ? 'Cambia o rimuovi il PIN' : 'Imposta un PIN';
  $('#pin-info').textContent = attivo
    ? 'Per cambiare o togliere il PIN inserisci prima quello attuale.'
    : "L'app chiederà il PIN all'apertura e dopo 1 minuto in secondo piano. Se lo dimentichi dovrai cancellare i dati dell'app: fai prima un backup.";
  $('#pin-attuale-box').classList.toggle('nascosto', !attivo);
  $('#pin-rimuovi').classList.toggle('nascosto', !attivo);
  ['#pin-attuale', '#pin-nuovo', '#pin-ripeti'].forEach(id => { $(id).value = ''; });
  $('#pin-errore').textContent = '';
  $('#modale-pin').classList.remove('nascosto');
});
const chiudiPin = () => $('#modale-pin').classList.add('nascosto');
$('#pin-annulla').addEventListener('click', chiudiPin);
$('#modale-pin').addEventListener('click', e => { if (e.target.id === 'modale-pin') chiudiPin(); });

$('#pin-salva').addEventListener('click', async () => {
  const err = t => { $('#pin-errore').textContent = t; };
  if (haPin() && !(await verifica($('#pin-attuale').value))) return err('Il PIN attuale non è corretto.');
  const nuovo = $('#pin-nuovo').value;
  if (!/^\d{4,6}$/.test(nuovo)) return err('Il PIN deve avere da 4 a 6 cifre.');
  if (nuovo !== $('#pin-ripeti').value) return err('I due PIN non coincidono.');
  await impostaPin(nuovo);
  chiudiPin();
  aggiornaVocePin();
  mostraEsito(['🔒 PIN salvato']);
});

$('#pin-rimuovi').addEventListener('click', async () => {
  if (!(await verifica($('#pin-attuale').value))) { $('#pin-errore').textContent = 'Il PIN attuale non è corretto.'; return; }
  rimuoviPin();
  chiudiPin();
  aggiornaVocePin();
  mostraEsito(['🔓 PIN rimosso']);
});

// ================= Utility =================
// Nome mostrato: "Conto deposito senza vincoli" diventa "Conto risparmio" (i dati restano quelli del PDF)
const mostraNome = d => d.replace(/conto deposito senza vincoli/gi, 'Conto risparmio').replace(/"Conto risparmio"/g, 'Conto risparmio');

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Service worker: installazione come app e funzionamento offline
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(err => console.warn('Service worker non registrato', err));
}

// Avvio
avviaBlocco();
aggiornaVocePin();
navigator.storage?.persist?.().catch(() => {}); // chiede a Chrome di non cancellare i dati da solo
categorizzaSenzaCategoria()
  .catch(err => { console.error(err); mostraEsito(['⚠️ ' + (err?.message || 'Errore nel database')]); })
  .finally(() => {
    vaiA('riepilogo');
    // L'animazione fa sempre almeno 2 giri completi e si chiude solo alla fine di un giro
    const GIRO = 1400;
    const anim = document.querySelector('.pre-moneta')?.getAnimations?.()[0];
    const fatto = anim && anim.currentTime != null ? anim.currentTime : performance.now();
    const giri = Math.max(2, Math.ceil(fatto / GIRO));
    const attesa = Math.max(0, giri * GIRO - fatto);
    setTimeout(() => {
      const pre = $('#preloader');
      pre.classList.add('via');
      setTimeout(() => pre.remove(), 400);
    }, attesa);
  });
