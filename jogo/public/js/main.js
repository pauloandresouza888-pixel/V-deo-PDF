// Bairro Vivo — inicialização e tela de entrada.

import { Game } from './game.js';
import { store } from './util.js';
import { initLookEditor } from './ui.js';
import { audio } from './audio.js';

const $ = (id) => document.getElementById(id);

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
game.setPreview(look);
initLookEditor($('createForm'), look, () => game.setPreview(look));
window.addEventListener('resize', () => { if (!game.started) game.setPreview(look); });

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
  store.set('bv_profile', { name, look: lk });
  audio.init();
  $('start').classList.add('hidden');
  $('loading').classList.remove('hidden');
  game.start({ name, look: lk, token: isNew ? null : store.get('bv_token', null) });
}

$('btnContinue').onclick = () => begin(saved.name, look, false);
form.onsubmit = (e) => {
  e.preventDefault();
  const name = nameInput.value.trim();
  if (name.length < 2) { nameInput.focus(); return; }
  begin(name, look, fresh);
};
