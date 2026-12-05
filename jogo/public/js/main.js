// Bairro Vivo — inicialização e tela de entrada.

import { Game } from './game.js';
import { store } from './util.js';
import { initLookEditor } from './ui.js';
import { audio } from './audio.js';
import { ISLANDS, ISLAND_BY_ID } from '/shared/world.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fatal(msg) {
  const f = $('fatal');
  f.textContent = msg;
  f.classList.remove('hidden');
}

let game;
try {
  game = new Game($('game'));
} catch (e) {
  console.error(e);
  fatal('Não foi possível iniciar o jogo: seu navegador ou aparelho não suporta WebGL. Tente um navegador atualizado (Chrome, Edge, Firefox ou Safari).');
  throw e;
}
window.game = game;

const saved = store.get('bv_profile', null);
const hasSaved = !!(saved && saved.name);
const look = { skin: 1, hair: 0, hairColor: 1, shirt: 0, pants: 0, glasses: false, ...(saved && saved.look ? saved.look : {}) };
let islandId = saved && ISLAND_BY_ID[saved.island] ? saved.island : 'paraiso';

// ───────────────────────── Ilustrações das ilhas (SVG, sem depender de emoji)
const ART = {
  paraiso: `<svg viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="ia" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fd0ff"/><stop offset="1" stop-color="#dff7ff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#ia)"/><circle cx="98" cy="14" r="8" fill="#ffe066"/>
    <rect y="33" width="120" height="16" fill="#19b8a6"/><path d="M0 40 Q15 37 30 40 T60 40 T90 40 T120 40" stroke="#7fe3d6" stroke-width="1.5" fill="none"/>
    <path d="M0 47 Q30 39 62 47 T120 45 V64 H0Z" fill="#f7e3ad"/>
    <rect x="46" y="37" width="24" height="13" fill="#c98b5a"/><path d="M41 39 L58 24 L75 39Z" fill="#a9743f"/><path d="M44 39 L58 27 L72 39" stroke="#8a5a30" stroke-width="1" fill="none"/><rect x="55" y="42" width="6" height="8" fill="#6b4a2f"/>
    <path d="M22 54 Q25 36 20 21" stroke="#8d6e63" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M20 21 Q8 17 3 28 M20 21 Q11 9 1 13 M20 21 Q27 7 38 12 M20 21 Q35 17 39 29" stroke="#2f8a4a" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    <path d="M92 58 Q94 49 91 42" stroke="#8d6e63" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M91 42 Q83 40 80 46 M91 42 Q99 39 102 45 M91 42 Q90 34 96 33" stroke="#3fa35a" stroke-width="2.8" fill="none" stroke-linecap="round"/></svg>`,
  litoral: `<svg viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="ib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset="1" stop-color="#eaf8ff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#ib)"/><circle cx="20" cy="13" r="6" fill="#ffe066"/>
    <rect y="42" width="120" height="22" fill="#3d8bfd"/><path d="M0 50 Q15 47 30 50 T60 50 T90 50 T120 50" stroke="#8ab8ff" stroke-width="1.4" fill="none"/>
    <rect x="6" y="25" width="18" height="20" fill="#ffd166"/><path d="M4 25 L15 16 L26 25Z" fill="#b5503a"/><rect x="10" y="29" width="4" height="5" fill="#fff"/><rect x="17" y="29" width="4" height="5" fill="#fff"/>
    <rect x="26" y="20" width="18" height="25" fill="#ef8a7a"/><path d="M24 20 L35 11 L46 20Z" fill="#8a3b2e"/><rect x="30" y="24" width="4" height="5" fill="#fff"/><rect x="37" y="24" width="4" height="5" fill="#fff"/><rect x="33" y="35" width="5" height="10" fill="#6b4a2f"/>
    <rect x="46" y="27" width="18" height="18" fill="#8fd3c8"/><path d="M44 27 L55 18 L66 27Z" fill="#b5503a"/><rect x="50" y="31" width="4" height="5" fill="#fff"/><rect x="57" y="31" width="4" height="5" fill="#fff"/>
    <rect x="66" y="22" width="18" height="23" fill="#fdf8ec"/><path d="M64 22 L75 13 L86 22Z" fill="#b5503a"/><rect x="70" y="26" width="4" height="5" fill="#7fb7e6"/><rect x="77" y="26" width="4" height="5" fill="#7fb7e6"/>
    <rect y="44" width="90" height="3" fill="#e7e2d6"/>
    <path d="M95 45 L113 45 L109 51 L99 51Z" fill="#fdfdfb"/><path d="M104 22 L104 44 L115 44Z" fill="#fff"/><path d="M102 27 L102 44 L94 44Z" fill="#ffe066"/></svg>`,
  metropole: `<svg viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="ic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9a6ff"/><stop offset="1" stop-color="#f1ecff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#ic)"/><circle cx="100" cy="12" r="6" fill="#fff3b0"/>
    <rect x="8" y="24" width="16" height="30" fill="#8fa3c2"/><rect x="26" y="12" width="18" height="42" fill="#6f86ad"/><rect x="46" y="20" width="14" height="34" fill="#a9b8d2"/><rect x="62" y="5" width="20" height="49" fill="#5b6f98"/><rect x="84" y="25" width="16" height="29" fill="#93a6c6"/><rect x="102" y="31" width="12" height="23" fill="#7d90b5"/>
    <g fill="#ffe9a8"><rect x="29" y="16" width="3" height="3"/><rect x="35" y="16" width="3" height="3"/><rect x="29" y="23" width="3" height="3"/><rect x="35" y="30" width="3" height="3"/><rect x="29" y="37" width="3" height="3"/><rect x="65" y="9" width="3" height="3"/><rect x="71" y="9" width="3" height="3"/><rect x="77" y="9" width="3" height="3"/><rect x="65" y="16" width="3" height="3"/><rect x="77" y="23" width="3" height="3"/><rect x="71" y="30" width="3" height="3"/><rect x="65" y="37" width="3" height="3"/><rect x="11" y="28" width="3" height="3"/><rect x="17" y="35" width="3" height="3"/><rect x="49" y="24" width="3" height="3"/><rect x="55" y="31" width="3" height="3"/><rect x="87" y="29" width="3" height="3"/><rect x="93" y="36" width="3" height="3"/></g>
    <rect y="54" width="120" height="10" fill="#4b5563"/><path d="M0 59 H120" stroke="#f3f4f6" stroke-width="1" stroke-dasharray="6 5"/></svg>`,
  suburbio: `<svg viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="id" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe0ff"/><stop offset="1" stop-color="#eefbff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#id)"/><ellipse cx="24" cy="14" rx="12" ry="5" fill="#fff"/><ellipse cx="31" cy="12" rx="8" ry="5" fill="#fff"/>
    <path d="M0 44 Q30 30 60 42 T120 38 V64 H0Z" fill="#8fd08a"/><path d="M0 52 Q40 44 80 52 T120 50 V64 H0Z" fill="#6fbf73"/>
    <rect x="38" y="34" width="36" height="18" fill="#fdf3e3"/><path d="M33 35 L56 19 L79 35Z" fill="#c96f5a"/><rect x="53" y="41" width="7" height="11" fill="#7a5236"/><rect x="42" y="39" width="6" height="6" fill="#9fd8ff"/><rect x="64" y="39" width="6" height="6" fill="#9fd8ff"/>
    <rect x="93" y="37" width="3" height="13" fill="#7a5236"/><circle cx="94.5" cy="31" r="9" fill="#3f9a58"/><circle cx="88.5" cy="35" r="6" fill="#4fae5a"/><circle cx="100" cy="35" r="5.5" fill="#4fae5a"/>
    <path d="M5 50 V57 M11 50 V57 M17 50 V57 M23 50 V57 M29 50 V57 M3 52.5 H31 M3 55.5 H31" stroke="#fff" stroke-width="1.6"/></svg>`,
};
const TICK = '<span class="tick"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 L6.5 12 L13 4.5" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

const list = $('islandList'), desc = $('islandDesc');
let online = null;
function renderIslands() {
  list.innerHTML = ISLANDS.map((i) => `<button type="button" class="island${i.id === islandId ? ' on' : ''}" role="radio" aria-checked="${i.id === islandId}" data-island="${i.id}" style="--c:${i.color}">
      ${ART[i.id] || ''}${TICK}<b>${esc(i.name)}</b><small>${esc(i.tagline)}</small></button>`).join('');
  const i = ISLAND_BY_ID[islandId];
  const n = online && online[i.id] != null ? online[i.id] : null;
  $('islandOnline').textContent = n == null ? '' : n === 1 ? '1 morador on-line' : `${n} moradores on-line`;
  desc.style.setProperty('--c', i.color);
  desc.innerHTML = `<p>${esc(i.desc)}</p><div class="tags">${(i.tags || []).map((t) => `<i>${esc(t)}</i>`).join('')}</div>`;
}
function choose(id) {
  if (!ISLAND_BY_ID[id] || id === islandId) return;
  islandId = id;
  audio.init();
  audio.play('click');
  renderIslands();
  game.setPreview(look, islandId);
}
list.addEventListener('click', (e) => {
  const b = e.target.closest('[data-island]');
  if (b) choose(b.dataset.island);
});
list.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const i = ISLANDS.findIndex((x) => x.id === islandId);
  const next = ISLANDS[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : ISLANDS.length - 1)) % ISLANDS.length];
  choose(next.id);
  const b = list.querySelector(`[data-island="${next.id}"]`);
  if (b) b.focus();
});
renderIslands();
game.setPreview(look, islandId);
fetch('/health').then((r) => r.json()).then((d) => { if (d && d.islands) { online = {}; for (const i of d.islands) online[i.id] = i.players; renderIslands(); } }).catch(() => {});

initLookEditor($('createForm'), look, () => game.setPreview(look, islandId));
window.addEventListener('resize', () => { if (!game.started) game.setPreview(look, islandId); });

const form = $('createForm'), back = $('welcomeBack'), nameInput = $('nameInput');
if (hasSaved) {
  back.classList.remove('hidden');
  $('savedName').textContent = saved.name;
} else {
  form.classList.remove('hidden');
}

let fresh = !hasSaved;
$('btnNew').onclick = () => {
  fresh = true;
  back.classList.add('hidden');
  form.classList.remove('hidden');
  nameInput.focus();
};

function begin(name, lk, isNew) {
  if (isNew) store.del('bv_token');
  store.set('bv_profile', { name, look: lk, island: islandId });
  audio.init();
  $('start').classList.add('hidden');
  $('loading').classList.remove('hidden');
  game.start({ name, look: lk, token: isNew ? null : store.get('bv_token', null), island: islandId, move: true });
}

$('btnContinue').onclick = () => begin(saved.name, look, false);
form.onsubmit = (e) => {
  e.preventDefault();
  const name = nameInput.value.trim();
  if (name.length < 2) { nameInput.focus(); return; }
  begin(name, look, fresh);
};
