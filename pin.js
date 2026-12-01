// pin.js — Blocco dell'app con PIN
// Il PIN non viene salvato in chiaro: si salva solo la sua impronta (SHA-256).

const CHIAVE = 'pinHash';
const BLOCCA_DOPO_MS = 60 * 1000; // si blocca se l'app resta in secondo piano più di 1 minuto

const leggi = () => { try { return localStorage.getItem(CHIAVE); } catch { return null; } };
const scrivi = v => { try { v ? localStorage.setItem(CHIAVE, v) : localStorage.removeItem(CHIAVE); } catch { /* ignora */ } };

export const haPin = () => !!leggi();

export async function impronta(pin) {
  const dati = new TextEncoder().encode('finanza:' + pin);
  const buf = await crypto.subtle.digest('SHA-256', dati);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifica(pin) { return (await impronta(pin)) === leggi(); }
export async function impostaPin(pin) { scrivi(await impronta(pin)); }
export function rimuoviPin() { scrivi(null); }

// ---------- Schermata di blocco ----------
let inserito = '';
let nascostoDa = 0;

function disegnaPunti() {
  document.querySelectorAll('#blocco .punto').forEach((p, i) => p.classList.toggle('pieno', i < inserito.length));
}

export function blocca() {
  if (!haPin()) return;
  inserito = '';
  disegnaPunti();
  document.getElementById('blocco-errore').textContent = '';
  document.getElementById('blocco').classList.remove('nascosto');
}

async function premi(tasto) {
  if (tasto === 'canc') inserito = inserito.slice(0, -1);
  else if (inserito.length < 6) inserito += tasto;
  disegnaPunti();
  if (inserito.length >= 4 && await verifica(inserito)) {
    document.getElementById('blocco').classList.add('nascosto');
    inserito = '';
    disegnaPunti();
  } else if (inserito.length === 6) {
    document.getElementById('blocco-errore').textContent = 'PIN sbagliato';
    navigator.vibrate?.(150);
    inserito = '';
    setTimeout(disegnaPunti, 250);
  }
}

export function avviaBlocco() {
  document.querySelectorAll('#blocco [data-tasto]').forEach(b =>
    b.addEventListener('click', () => premi(b.dataset.tasto)));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) nascostoDa = Date.now();
    else if (nascostoDa && Date.now() - nascostoDa > BLOCCA_DOPO_MS) blocca();
  });
  blocca();
}
