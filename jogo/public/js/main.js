// Porto Lumina — inicialização, tela de carregamento e menu inicial.

import { Game } from './game.js';
import { store } from './util.js';
import { initLookEditor } from './ui.js';
import { DEFAULT_AVATAR, avatarIdOf } from './render/avatars.js';
import { audio } from './audio.js';
import { ISLANDS, ISLAND_BY_ID, HOUSE_IDS_BY_ISLAND, CITY_NAME, CITY_TAGLINE } from '/shared/world.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const TICK = `<span class="tick">${icon('check', '')}</span>`;
const GFX = [['auto', 'Automático'], ['high', 'Alto'], ['medium', 'Médio'], ['low', 'Baixo']];
const _proj = {};

let game = null;
let started = false;

// ───────────────────────── Avisos de erro (nada de tela em branco)
function fatal(title, msg, detail) {
  $('fatalTitle').textContent = title;
  $('fatalMsg').textContent = msg;
  const d = $('fatalDetail');
  if (detail) d.textContent = String(detail).slice(0, 240); else d.classList.add('hidden');
  $('fatal').classList.remove('hidden');
  $('boot').classList.add('hidden');
  $('start').classList.add('hidden');
  $('loading').classList.add('hidden');
}

let lastToast = 0;
window.__bvReport = (title, msg, detail) => {
  console.error(title, msg, detail);
  if (game && game.started) {
    // Já dentro do jogo: um aviso discreto, no máximo um a cada 8 s
    const now = performance.now();
    if (now - lastToast > 8000) { lastToast = now; game.ui.toast('Ocorreu um erro interno. Se o jogo travar, recarregue a página.', '⚠️', 'bad'); }
    return;
  }
  fatal(title, msg, detail);
};

// ───────────────────────── Captura de erros do dispositivo
// Celulares (Safari/iOS) podem fechar a página silenciosamente por falta de memória da GPU
// ou por erros JS não tratados. Capturamos ambos, reportamos ao servidor (POST /report) e
// mostramos a tela de erro — assim o fechamento inesperado tem uma causa registrada.
function reportDevice(title, msg, detail) {
  try {
    const payload = JSON.stringify({ title, msg: String(msg).slice(0, 300), detail: String(detail || '').slice(0, 1500), ua: navigator.userAgent, mem: (navigator.deviceMemory != null ? navigator.deviceMemory : null) });
    // sendBeacon é confiável mesmo quando a página está sendo derrubada (perda de contexto/fechamento)
    if (navigator.sendBeacon) navigator.sendBeacon('/report', new Blob([payload], { type: 'application/json' }));
    else fetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  } catch { /* sem rede */ }
  window.__bvReport(title, msg, detail);
}
window.addEventListener('error', (e) => {
  reportDevice('Erro não tratado', (e && e.message) || 'erro de JS', (e && e.error && e.error.stack) || (e && e.filename));
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e && e.reason;
  reportDevice('Promessa rejeitada', (r && r.message) || 'promessa rejeitada', (r && r.stack) || '');
});

// ───────────────────────── Abertura: tela de carregamento com progresso
const bootEl = $('boot'), bootBar = $('bootBar'), bootStatus = $('bootStatus');
const setBoot = (p, text) => {
  bootBar.style.width = Math.round(Math.max(0.04, Math.min(1, p)) * 100) + '%';
  if (text) bootStatus.textContent = text;
};
/** Deixa o navegador desenhar a tela de carregamento antes de cada etapa pesada. */
const paint = () => new Promise((res) => {
  let done = false;
  const f = () => { if (!done) { done = true; res(); } };
  requestAnimationFrame(f);
  setTimeout(f, 150);
});

async function boot() {
  try {
    setBoot(0.1, 'Preparando o cenário…');
    await paint(); await paint();
    game = new Game($('game'));
    window.game = game;
    await game.init(async (p, text) => { setBoot(p, text); await paint(); });
    setBoot(1, 'Tudo pronto!');
    await new Promise((r) => setTimeout(r, 240));
    bootEl.classList.add('out');
    setTimeout(() => bootEl.classList.add('hidden'), 500);
    showMenu();
  } catch (e) {
    console.error(e);
    if (game) game.frozen = true;
    const gl = /webgl|context/i.test(String(e && e.message));
    fatal('Não foi possível iniciar o jogo', gl
      ? 'Seu navegador ou aparelho não conseguiu iniciar o WebGL. Tente um navegador atualizado (Chrome, Edge, Firefox ou Safari) ou ative a aceleração de hardware.'
      : 'Ocorreu um erro ao preparar o bairro. Recarregue a página para tentar de novo.', e && e.message);
  }
}

// ───────────────────────── Ilustrações das ilhas (SVG, sem depender de emoji)
const ART = {
  paraiso: `<svg class="art" viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="ia" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fd0ff"/><stop offset="1" stop-color="#dff7ff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#ia)"/><circle cx="98" cy="14" r="8" fill="#ffe066"/>
    <rect y="33" width="120" height="16" fill="#19b8a6"/><path d="M0 40 Q15 37 30 40 T60 40 T90 40 T120 40" stroke="#7fe3d6" stroke-width="1.5" fill="none"/>
    <path d="M0 47 Q30 39 62 47 T120 45 V64 H0Z" fill="#f7e3ad"/>
    <rect x="46" y="37" width="24" height="13" fill="#c98b5a"/><path d="M41 39 L58 24 L75 39Z" fill="#a9743f"/><path d="M44 39 L58 27 L72 39" stroke="#8a5a30" stroke-width="1" fill="none"/><rect x="55" y="42" width="6" height="8" fill="#6b4a2f"/>
    <path d="M22 54 Q25 36 20 21" stroke="#8d6e63" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M20 21 Q8 17 3 28 M20 21 Q11 9 1 13 M20 21 Q27 7 38 12 M20 21 Q35 17 39 29" stroke="#2f8a4a" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    <path d="M92 58 Q94 49 91 42" stroke="#8d6e63" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M91 42 Q83 40 80 46 M91 42 Q99 39 102 45 M91 42 Q90 34 96 33" stroke="#3fa35a" stroke-width="2.8" fill="none" stroke-linecap="round"/></svg>`,
  litoral: `<svg class="art" viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="ib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset="1" stop-color="#eaf8ff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#ib)"/><circle cx="20" cy="13" r="6" fill="#ffe066"/>
    <rect y="42" width="120" height="22" fill="#3d8bfd"/><path d="M0 50 Q15 47 30 50 T60 50 T90 50 T120 50" stroke="#8ab8ff" stroke-width="1.4" fill="none"/>
    <rect x="6" y="25" width="18" height="20" fill="#ffd166"/><path d="M4 25 L15 16 L26 25Z" fill="#b5503a"/><rect x="10" y="29" width="4" height="5" fill="#fff"/><rect x="17" y="29" width="4" height="5" fill="#fff"/>
    <rect x="26" y="20" width="18" height="25" fill="#ef8a7a"/><path d="M24 20 L35 11 L46 20Z" fill="#8a3b2e"/><rect x="30" y="24" width="4" height="5" fill="#fff"/><rect x="37" y="24" width="4" height="5" fill="#fff"/><rect x="33" y="35" width="5" height="10" fill="#6b4a2f"/>
    <rect x="46" y="27" width="18" height="18" fill="#8fd3c8"/><path d="M44 27 L55 18 L66 27Z" fill="#b5503a"/><rect x="50" y="31" width="4" height="5" fill="#fff"/><rect x="57" y="31" width="4" height="5" fill="#fff"/>
    <rect x="66" y="22" width="18" height="23" fill="#fdf8ec"/><path d="M64 22 L75 13 L86 22Z" fill="#b5503a"/><rect x="70" y="26" width="4" height="5" fill="#7fb7e6"/><rect x="77" y="26" width="4" height="5" fill="#7fb7e6"/>
    <rect y="44" width="90" height="3" fill="#e7e2d6"/>
    <path d="M95 45 L113 45 L109 51 L99 51Z" fill="#fdfdfb"/><path d="M104 22 L104 44 L115 44Z" fill="#fff"/><path d="M102 27 L102 44 L94 44Z" fill="#ffe066"/></svg>`,
  metropole: `<svg class="art" viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="ic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9a6ff"/><stop offset="1" stop-color="#f1ecff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#ic)"/><circle cx="100" cy="12" r="6" fill="#fff3b0"/>
    <rect x="8" y="24" width="16" height="30" fill="#8fa3c2"/><rect x="26" y="12" width="18" height="42" fill="#6f86ad"/><rect x="46" y="20" width="14" height="34" fill="#a9b8d2"/><rect x="62" y="5" width="20" height="49" fill="#5b6f98"/><rect x="84" y="25" width="16" height="29" fill="#93a6c6"/><rect x="102" y="31" width="12" height="23" fill="#7d90b5"/>
    <g fill="#ffe9a8"><rect x="29" y="16" width="3" height="3"/><rect x="35" y="16" width="3" height="3"/><rect x="29" y="23" width="3" height="3"/><rect x="35" y="30" width="3" height="3"/><rect x="29" y="37" width="3" height="3"/><rect x="65" y="9" width="3" height="3"/><rect x="71" y="9" width="3" height="3"/><rect x="77" y="9" width="3" height="3"/><rect x="65" y="16" width="3" height="3"/><rect x="77" y="23" width="3" height="3"/><rect x="71" y="30" width="3" height="3"/><rect x="65" y="37" width="3" height="3"/><rect x="11" y="28" width="3" height="3"/><rect x="17" y="35" width="3" height="3"/><rect x="49" y="24" width="3" height="3"/><rect x="55" y="31" width="3" height="3"/><rect x="87" y="29" width="3" height="3"/><rect x="93" y="36" width="3" height="3"/></g>
    <rect y="54" width="120" height="10" fill="#4b5563"/><path d="M0 59 H120" stroke="#f3f4f6" stroke-width="1" stroke-dasharray="6 5"/></svg>`,
  suburbio: `<svg class="art" viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="id" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe0ff"/><stop offset="1" stop-color="#eefbff"/></linearGradient></defs>
    <rect width="120" height="64" fill="url(#id)"/><ellipse cx="24" cy="14" rx="12" ry="5" fill="#fff"/><ellipse cx="31" cy="12" rx="8" ry="5" fill="#fff"/>
    <path d="M0 44 Q30 30 60 42 T120 38 V64 H0Z" fill="#8fd08a"/><path d="M0 52 Q40 44 80 52 T120 50 V64 H0Z" fill="#6fbf73"/>
    <rect x="38" y="34" width="36" height="18" fill="#fdf3e3"/><path d="M33 35 L56 19 L79 35Z" fill="#c96f5a"/><rect x="53" y="41" width="7" height="11" fill="#7a5236"/><rect x="42" y="39" width="6" height="6" fill="#9fd8ff"/><rect x="64" y="39" width="6" height="6" fill="#9fd8ff"/>
    <rect x="93" y="37" width="3" height="13" fill="#7a5236"/><circle cx="94.5" cy="31" r="9" fill="#3f9a58"/><circle cx="88.5" cy="35" r="6" fill="#4fae5a"/><circle cx="100" cy="35" r="5.5" fill="#4fae5a"/>
    <path d="M5 50 V57 M11 50 V57 M17 50 V57 M23 50 V57 M29 50 V57 M3 52.5 H31 M3 55.5 H31" stroke="#fff" stroke-width="1.6"/></svg>`,
};

// ───────────────────────── Menu inicial
function showMenu() {
  const list = $('islandList'), desc = $('islandDesc'), tag = $('previewTag');
  const form = $('createForm'), nameInput = $('nameInput');
  const saved = store.get('bv_profile', null);
  const hasSaved = !!(saved && saved.name);
  const look = { avatar: DEFAULT_AVATAR, height: 1, ...(saved && saved.look ? saved.look : {}) };
  look.avatar = avatarIdOf(look);          // perfis antigos, sem modelo definido, ganham um equivalente
  let islandId = saved && ISLAND_BY_ID[saved.island] ? saved.island : 'paraiso';
  let online = null;          // { id da ilha: moradores on-line }
  let fresh = !hasSaved;      // criando um morador novo (em vez de continuar o salvo)

  $('start').classList.remove('hidden');
  $('citySub').textContent = `${CITY_NAME} · ${CITY_TAGLINE}`;
  if (hasSaved) {
    $('welcomeBack').classList.remove('hidden');
    $('savedName').textContent = saved.name;
    $('savedName2').textContent = saved.name;
    $('islandActions').classList.add('hidden');
    $('islandTitle').textContent = 'Mudar de ilha';
  }
  list.classList.toggle('compact', hasSaved);
  if (game.stage.software) $('softNotice').classList.remove('hidden');

  const refresh = () => { game.setPreview(look, islandId); updateTag(); };

  function updateTag() {
    const name = (fresh || !hasSaved ? nameInput.value.trim() : saved.name) || 'Seu nome';
    $('previewName').textContent = name;
    $('previewIsland').textContent = ISLAND_BY_ID[islandId].name;
  }

  // Os cartões são montados uma única vez; depois só o estado (seleção, moradores on-line) é atualizado,
  // para não perder o foco nem interromper um clique quando o servidor responde.
  function renderIslands() {
    if (!list.children.length) {
      list.innerHTML = ISLANDS.map((i) => `<button type="button" class="island" role="radio" aria-checked="false" data-island="${i.id}" style="--c:${i.color}">
        ${ART[i.id] || ''}${TICK}<span class="live"><i></i><b></b></span>
        <span class="meta"><b>${esc(i.name)}</b><small>${esc(i.tagline)}</small></span></button>`).join('');
    }
    for (const b of list.children) {
      const id = b.dataset.island, on = id === islandId, n = online && online[id] != null ? online[id] : 0;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      const live = b.querySelector('.live');
      live.classList.toggle('on', n > 0);
      if (n > 0) live.querySelector('b').textContent = n;
    }
    const i = ISLAND_BY_ID[islandId];
    const houses = (HOUSE_IDS_BY_ISLAND[i.id] || []).length;
    const n = online && online[i.id] != null ? online[i.id] : null;
    desc.style.setProperty('--c', i.color);
    desc.innerHTML = `<p>${esc(i.desc)}</p><div class="facts">${(i.tags || []).map((t) => `<i>${esc(t)}</i>`).join('')}`
      + `<i>${icon('home')}${houses} casas</i>`
      + (n != null ? `<i>${icon('users')}${n === 1 ? '1 morador on-line' : `${n} moradores on-line`}</i>` : '') + '</div>';
    if (hasSaved) {
      const home = saved.island && ISLAND_BY_ID[saved.island] ? saved.island : islandId;
      $('savedInfo').textContent = home === islandId
        ? `Sua casa fica na ${i.name}.`
        : `Você vai ganhar uma casa nova na ${i.name}.`;
    }
    updateTag();
  }

  function choose(id) {
    if (!ISLAND_BY_ID[id]) return;
    const changed = id !== islandId;
    islandId = id;
    audio.init();
    audio.play('click');
    renderIslands();
    if (changed) game.setPreview(look, islandId);
  }

  function setStep(n) {
    $('start').classList.toggle('at2', n === 2);
    $('paneIsland').classList.toggle('on', n === 1);
    $('paneResident').classList.toggle('on', n === 2);
    $('tabIsland').classList.toggle('on', n === 1);
    $('tabIsland').classList.toggle('done', n === 2);
    $('tabResident').classList.toggle('on', n === 2);
    $('tabIsland').setAttribute('aria-selected', String(n === 1));
    $('tabResident').setAttribute('aria-selected', String(n === 2));
    if (n === 2 && window.matchMedia('(pointer: fine)').matches) setTimeout(() => nameInput.focus(), 60);
  }

  /** Passo 2: sempre um morador novo (quem quer continuar usa o botão "Continuar como…"). */
  function goResident() {
    if (hasSaved && !fresh) { fresh = true; nameInput.value = ''; }
    setStep(2);
    updateTag();
  }

  function begin(name, lk, isNew) {
    if (started) return;
    started = true;
    if (isNew) store.del('bv_token');
    store.set('bv_profile', { name, look: lk, island: islandId });
    audio.init();
    $('start').classList.add('hidden');
    $('loading').classList.remove('hidden');
    game.start({ name, look: lk, token: isNew ? null : store.get('bv_token', null), island: islandId, move: true });
  }

  // ── Eventos
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-island]');
    if (b) choose(b.dataset.island);
  });
  list.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const i = ISLANDS.findIndex((x) => x.id === islandId);
    const next = ISLANDS[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : ISLANDS.length - 1)) % ISLANDS.length];
    choose(next.id);
    const b = list.querySelector(`[data-island="${next.id}"]`);
    if (b) b.focus();
  });

  $('tabIsland').onclick = () => setStep(1);
  $('tabResident').onclick = goResident;
  $('btnNext').onclick = goResident;
  $('btnBack').onclick = () => setStep(1);
  $('btnNew').onclick = goResident;
  $('btnContinue').onclick = () => begin(saved.name, look, false);
  $('btnCancel').onclick = () => {
    game.cancelStart();
    started = false;
    $('loading').classList.add('hidden');
    $('start').classList.remove('hidden');
    requestAnimationFrame(trackTag);
  };
  nameInput.addEventListener('input', updateTag);
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (name.length < 2) { nameInput.focus(); return; }
    begin(name, look, fresh);
  };
  $('btnRandom').onclick = () => {
    const items = form.querySelectorAll('[data-look="avatar"] button');
    if (items.length) items[Math.floor(Math.random() * items.length)].click();
    const rng = form.querySelector('[data-look="height"]');
    if (rng) { rng.value = String(0.9 + Math.round(Math.random() * 24) / 100); rng.oninput(); }
    audio.init(); audio.play('click');
    refresh();
  };

  // ── Rodapé: ajuda, gráficos e som
  const gfxLabel = () => { $('gfxLabel').textContent = (GFX.find((x) => x[0] === store.get('bv_gfx', 'auto')) || GFX[0])[1]; };
  const soundLabel = () => {
    const on = store.get('bv_sound', true) !== false;
    $('soundLabel').textContent = on ? 'Ligado' : 'Desligado';
    $('soundIcon').setAttribute('href', on ? '#i-sound' : '#i-mute');
  };
  gfxLabel(); soundLabel();
  $('btnHow').onclick = () => { audio.init(); audio.play('click'); game.ui.showHelp(); };
  $('btnGfx').onclick = () => {
    const cur = store.get('bv_gfx', 'auto');
    const next = GFX[(GFX.findIndex((x) => x[0] === cur) + 1) % GFX.length][0];
    audio.init(); audio.play('click');
    game.stage.setGfx(next);
    gfxLabel();
  };
  $('btnSound').onclick = () => {
    const on = store.get('bv_sound', true) === false;
    store.set('bv_sound', on);
    audio.init(); audio.setEnabled(on); audio.play('click');
    soundLabel();
  };

  // ── Situação do servidor e moradores on-line
  async function pollServer() {
    try {
      const r = await fetch('/health', { cache: 'no-store' });
      const d = await r.json();
      if (!d || !d.islands) throw new Error('resposta inesperada');
      online = {};
      let total = 0;
      for (const i of d.islands) { online[i.id] = i.players || 0; total += online[i.id]; }
      $('serverText').textContent = total === 1 ? 'Servidor on-line · 1 morador jogando' : `Servidor on-line · ${total} moradores jogando`;
      $('serverStatus').className = 'status ok';
    } catch (e) {
      $('serverText').textContent = 'Servidor fora do ar — recarregue para tentar de novo';
      $('serverStatus').className = 'status off';
    }
    renderIslands();
  }

  // ── Perdas de contexto e erros graves
  let lostTimer = 0;
  game.stage.onLost = () => {
    clearTimeout(lostTimer);
    // Captura o estado de memória da GPU no momento da perda, para diagnosticar o que estourou
    let mem = '';
    try {
      const r = game.stage.renderer, i = r.info;
      const pr = r.getPixelRatio();
      mem = JSON.stringify({ q: game.stage.q, pixelRatio: pr, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, tris: i.render.triangles, calls: i.render.calls });
    } catch (e) { mem = 'sem info: ' + (e && e.message); }
    reportDevice('A imagem do jogo caiu', 'A conexão gráfica do navegador foi interrompida (perda de contexto WebGL).', mem);
    fatal('A imagem do jogo caiu', 'A conexão gráfica do navegador foi interrompida. Estamos tentando retomar…', mem);
    lostTimer = setTimeout(() => {
      if (game.stage.lost) $('fatalMsg').textContent = 'Não foi possível retomar a imagem. Recarregue a página ou abra o jogo em modo leve.';
    }, 6000);
  };
  game.stage.onRestored = () => { clearTimeout(lostTimer); $('fatal').classList.add('hidden'); };
  game.onFatal = (e) => fatal('O jogo parou', 'Ocorreu um erro interno que se repete em todos os quadros. Recarregue a página para continuar.', e && e.message);

  // Botões da tela de erro grave
  $('btnReload').addEventListener('click', () => { location.reload(); });
  $('btnSafe').addEventListener('click', () => {
    // Reabre no modo mais leve possível (qualidade mínima + perfil móvel), para escapar da perda de contexto
    const p = new URLSearchParams(location.search);
    p.set('q', '5'); p.set('mobile', '1');
    location.href = location.pathname + '?' + p.toString();
  });

  // ── Etiqueta com o nome sobre o personagem (acompanha a câmera)
  function trackTag() {
    if ($('start').classList.contains('hidden') || !game.preview) return;
    const p = game.preview.root.position;
    const s = game.stage.rig.project(p.x, 2.25, p.z, _proj);
    tag.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
    requestAnimationFrame(trackTag);
  }

  initLookEditor(form, look, refresh);
  renderIslands();
  refresh();
  tag.classList.remove('hidden');
  requestAnimationFrame(trackTag);
  pollServer();
  setInterval(() => { if (!$('start').classList.contains('hidden')) pollServer(); }, 20000);
  window.addEventListener('resize', () => { if (!game.started) game.setPreview(look, islandId); });
}

boot();
