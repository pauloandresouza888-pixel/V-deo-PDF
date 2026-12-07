// Interface: HUD, menus de interação, painéis, bate-papo, avisos e modais.

import { NEEDS, SKILLS, CAREER, GIFTS, GOALS, JOBS, PlayerState, BIKE, PET_KINDS, taxiFare, shiftActive, currentShift, ASPIRATIONS, EMOTIONS, EMOTION_BY_ID, PERK_BONUS, REP_LEVELS, repLevelOf, MEMORY_KINDS, MAX_MEMORIES, SKILL_MASTERY, HOLIDAYS } from './state.js';
import { CATALOG, CATEGORIES } from '/shared/catalog.js';
import { LOT_BY_ID, LOTS, W, H, ISLANDS, ISLAND_BY_ID, SURFACES, SURF } from '/shared/world.js';
import { WEATHERS, weatherAt, weatherChangesIn } from '/shared/weather.js';
import { ACTIONS, SOCIAL, actionBlock, isWorkTime } from './actions.js';
import { fmtMoney, fmtClock, WEEKDAYS, el, esc, clamp, store } from './util.js';
import { GALLERY, AVATARS, THUMB_DIR, avatarIdOf } from './render/avatars.js';

const $ = (id) => document.getElementById(id);
const GFX = [['auto', 'Automático'], ['high', 'Alto'], ['medium', 'Médio'], ['low', 'Baixo']];

export function lookEditorHTML() {
  return `
    <div class="field"><span>Escolha o seu morador</span><div class="gallery" data-look="avatar"></div></div>
    <div class="field row"><span>Altura</span><input type="range" min="0.88" max="1.15" step="0.01" data-look="height" aria-label="Altura"><output data-look="heightOut"></output></div>`;
}

/** Preenche um editor de visual (usado na tela inicial e no modal): galeria de modelos e altura. */
export function initLookEditor(root, look, onChange) {
  const box = root.querySelector('[data-look="avatar"]');
  if (box) {
    box.innerHTML = '';
    const cur = avatarIdOf(look);
    for (const id of GALLERY) {
      const b = el('button');
      b.type = 'button';
      b.className = id === cur ? 'on' : '';
      b.title = AVATARS[id].label;
      b.dataset.avatar = id;
      const img = el('img');
      img.src = THUMB_DIR + id + '.webp';
      img.alt = AVATARS[id].label;
      img.loading = 'lazy';
      img.width = 96; img.height = 96;
      b.append(img, el('span', '', AVATARS[id].label));
      b.onclick = () => {
        look.avatar = id;
        for (const x of box.children) x.classList.toggle('on', x === b);
        onChange();
      };
      box.appendChild(b);
    }
  }
  const rng = root.querySelector('[data-look="height"]'), out = root.querySelector('[data-look="heightOut"]');
  if (rng) {
    const show = () => { if (out) out.textContent = Math.round(Number(rng.value) * 100) + '%'; };
    rng.value = String(clamp(Number(look.height) || 1, 0.88, 1.15));
    show();
    rng.oninput = () => { look.height = Number(rng.value); show(); onChange(); };
  }
}

const AUTONOMY = ['Desligada', 'Só emergências', 'Total'];

export class UI {
  constructor(game) {
    this.game = game;
    this.panel = null;
    this.tab = null;
    this.t = 0;
    this.queueKey = '';
    this.shownMoney = null;
    this.cat = 'quarto';
    this.mapSel = null;
    this.weatherKey = '';
    this.panelT = 0;
    this.pointerDown = false;
    window.addEventListener('pointerdown', () => { this.pointerDown = true; }, true);
    window.addEventListener('pointerup', () => { this.pointerDown = false; }, true);

    // Necessidades
    const needs = $('needs');
    needs.innerHTML = `<div class="mood-row"><span class="mood-face" id="moodFace">🙂</span><div class="mood-text"><b id="moodLabel">Feliz</b><small id="moodTip">Humor</small></div></div>`;
    this.needRows = {};
    for (const n of NEEDS) {
      const row = el('div', 'need', `<span class="ico">${n.icon}</span><div class="bar"><i style="background:${n.color}"></i></div><span class="val">0</span>`);
      needs.appendChild(row);
      this.needRows[n.id] = { row, fill: row.querySelector('i'), val: row.querySelector('.val') };
    }

    // Eventos
    $('meChip').onclick = () => this.openPanel('profile');
    $('onlineChip').onclick = () => this.openPanel('online');
    $('centerBtn').onclick = () => game.centerCamera();
    for (const b of document.querySelectorAll('#tools button')) {
      b.onclick = () => {
        const tool = b.dataset.tool;
        if (tool === 'build') game.build.toggle();
        else if (tool === 'help') this.showHelp();
        else if (tool === 'bike') game.toggleBike();
        else this.openPanel(tool);
      };
    }
    $('chatForm').onsubmit = (e) => {
      e.preventDefault();
      const inp = $('chatInput');
      const text = inp.value.trim();
      inp.value = '';
      if (text) game.sendChat(text);
      inp.blur();
    };
    $('chatToggle').onclick = () => {
      const c = $('chat');
      c.classList.toggle('min');
      $('chatToggle').textContent = c.classList.contains('min') ? '+' : '–';
    };
    for (const b of document.querySelectorAll('.emotes button')) b.onclick = () => game.emote(b.dataset.emote);
    $('buildbar').onclick = (e) => {
      const b = e.target.closest('[data-b]');
      if (!b) return;
      if (b.dataset.b === 'rotate') game.build.rotate();
      else if (b.dataset.b === 'done') game.build.exit();
    };
    document.addEventListener('pointerdown', (e) => {
      const m = $('menu');
      if (!m.classList.contains('hidden') && !m.contains(e.target) && e.target.id !== 'game') this.closeMenu();
    });
  }

  show() { $('hud').classList.remove('hidden'); }

  // ───────────────────────── HUD
  update(dt) {
    const g = this.game;
    this._queueProgress();
    this.t += dt;
    if (this.t < 0.12) return;
    this.t = 0;
    if (!g.started) return;
    const st = g.state, c = g.clock;

    if (this.shownMoney !== st.money) {
      const m = $('money');
      if (this.shownMoney != null && Math.abs(st.money - this.shownMoney) >= 1) {
        m.parentElement.classList.remove('bump');
        void m.parentElement.offsetWidth;
        m.parentElement.classList.add('bump');
      }
      this.shownMoney = st.money;
      m.textContent = Math.round(st.money).toLocaleString('pt-BR');
    }
    $('clock').textContent = fmtClock(c.gameTime);
    $('dayName').textContent = `${WEEKDAYS[c.weekday]} · Dia ${c.day}`;
    const h = c.hour;
    $('clockIcon').textContent = h >= 7 && h < 18 ? '☀️' : (h >= 5 && h < 7) || (h >= 18 && h < 20) ? '🌅' : '🌙';
    if (this.weatherKey !== g.weather) {
      this.weatherKey = g.weather;
      const wi = $('weatherIcon'), w = WEATHERS[g.weather] || WEATHERS.sun;
      wi.textContent = w.icon;
      wi.title = 'Clima: ' + w.name;
    }

    let low = null;
    for (const n of NEEDS) {
      const v = st.needs[n.id], r = this.needRows[n.id];
      r.fill.style.width = Math.max(2, v) + '%';
      r.fill.style.background = v < 20 ? '#ef476f' : v < 40 ? '#f59e0b' : n.color;
      r.val.textContent = Math.round(v);
      r.row.classList.toggle('low', v < 20);
      if (v < 25 && (!low || v < st.needs[low])) low = n.id;
    }
    $('moodFace').textContent = st.moodEmoji;
    $('moodLabel').textContent = st.moodLabel;
    const em = EMOTION_BY_ID[st.emotion] || EMOTION_BY_ID.calm;
    $('moodTip').textContent = low ? `Precisa de: ${NEEDS.find((n) => n.id === low).name}` : `Humor · ${em.icon} ${em.name}`;
    $('meName').textContent = st.name;
    $('meJob').textContent = st.career.title;
    const gem = $('meGem');
    gem.style.filter = `hue-rotate(${Math.round((1 - st.mood) * -110)}deg)`;
    if (g.player && g.player.tagMood) g.player.tagMood.textContent = st.moodEmoji;

    const online = 1 + g.actors.players.size;
    $('onlineCount').textContent = online;
    $('onlineChip').classList.toggle('off', !g.net.connected);
    $('centerBtn').classList.toggle('hidden', !!g.stage.rig.follow || g.stage.rig.mode !== 'game');
    this._queue();
    this._tools();

    this.panelT += 0.12;
    if (this.panel && this.panelT > 2 && !this.pointerDown) { this.panelT = 0; this._renderPanelBody(); }
  }

  _tools() {
    const g = this.game;
    for (const b of document.querySelectorAll('#tools button')) {
      const tool = b.dataset.tool;
      b.classList.toggle('active', (tool === 'build' && g.build.active) || (tool === 'bike' && g.player && g.player.riding) || (this.panel && this.panel === tool));
      // badge de mensagens não lidas no telefone
      if (tool === 'phone') {
        const n = g.state.unreadCount();
        let badge = b.querySelector('.badge');
        if (n > 0) {
          if (!badge) { badge = document.createElement('span'); badge.className = 'badge'; b.appendChild(badge); }
          badge.textContent = String(n);
          b.classList.add('has-badge');
        } else { if (badge) badge.remove(); b.classList.remove('has-badge'); }
      }
    }
  }

  _queue() {
    const list = this.game.runner.list();
    const key = list.map((a) => a.id + (a.opts.giftId || '')).join('|');
    if (key === this.queueKey) return;
    this.queueKey = key;
    const q = $('queue');
    q.innerHTML = '';
    list.forEach((a, i) => {
      const b = el('button', 'act' + (i ? ' next' : ''));
      b.innerHTML = `<span class="ic">${a.icon}</span><span class="lb"></span><span class="x">✕</span><i class="prog"></i>`;
      b.querySelector('.lb').textContent = a.label;
      b.title = 'Clique para cancelar';
      b.onclick = () => this.game.runner.cancelAt(i);
      q.appendChild(b);
    });
  }

  _queueProgress() {
    const cur = this.game.runner.current;
    const bar = $('queue').querySelector('.act .prog');
    if (bar && cur) bar.style.width = (cur.progress * 100).toFixed(1) + '%';
  }

  // ───────────────────────── Avisos
  toast(text, icon = 'ℹ️', kind = '') {
    const box = $('toasts');
    const t = el('div', 'toast ' + kind);
    t.innerHTML = '<span class="ic"></span><span></span>';
    t.firstChild.textContent = icon;
    t.lastChild.textContent = text;
    box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3800);
  }

  // ───────────────────────── Menu de interações
  openMenu(x, y, title, sub, items) {
    const m = $('menu');
    m.innerHTML = '';
    const t = el('div', 'title');
    const b = el('b'); b.textContent = title;
    t.appendChild(b);
    if (sub) { const s = el('small'); s.textContent = sub; t.appendChild(s); }
    m.appendChild(t);
    for (const it of items) {
      if (it.sep) { m.appendChild(el('div', 'sep')); continue; }
      const btn = el('button', it.danger ? 'danger' : '');
      btn.innerHTML = `<span class="ic">${it.icon || ''}</span><span></span>${it.small ? '<small></small>' : ''}`;
      btn.children[1].textContent = it.label;
      if (it.small) btn.lastChild.textContent = it.small;
      if (it.disabled) btn.disabled = true;
      else btn.onclick = () => { this.closeMenu(); it.onClick(); };
      m.appendChild(btn);
    }
    m.classList.remove('hidden');
    const r = m.getBoundingClientRect();
    let left = x + 14, top = y - 12;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > window.innerHeight - 8) top = window.innerHeight - r.height - 8;
    m.style.left = Math.max(8, left) + 'px';
    m.style.top = Math.max(8, top) + 'px';
  }

  closeMenu() { $('menu').classList.add('hidden'); }

  // ───────────────────────── Modal
  confirm(title, text, yes = 'Aceitar', no = 'Recusar', icon = '💌') {
    const m = $('modal');
    m.innerHTML = `<div class="modal-card"><div class="big">${icon}</div><h2></h2><p></p><div class="actions"><button class="btn" data-r="0"></button><button class="btn primary" data-r="1"></button></div></div>`;
    m.querySelector('h2').textContent = title;
    m.querySelector('p').textContent = text;
    m.querySelector('[data-r="0"]').textContent = no;
    m.querySelector('[data-r="1"]').textContent = yes;
    m.classList.remove('hidden');
    return new Promise((resolve) => {
      m.onclick = (e) => {
        const b = e.target.closest('[data-r]');
        if (!b) return;
        m.classList.add('hidden');
        m.onclick = null;
        resolve(b.dataset.r === '1');
      };
    });
  }

  showHelp() {
    const m = $('modal');
    m.innerHTML = `<div class="modal-card"><h2>Como jogar</h2>
      <ul class="help-list">
        <li><span class="k">Clique no chão</span><span>Seu personagem anda até lá.</span></li>
        <li><span class="k">Clique em objetos</span><span>Escolha o que fazer: comer, dormir, ver TV, trabalhar…</span></li>
        <li><span class="k">Clique em pessoas</span><span>Converse, faça amigos, paquere, dê presentes.</span></li>
        <li><span class="k">Botão direito / Esc</span><span>Cancela a ação atual.</span></li>
        <li><span class="k">Arrastar</span><span>Move a câmera. Com o botão direito (ou Q/E), gira.</span></li>
        <li><span class="k">Roda do mouse</span><span>Aproxima ou afasta.</span></li>
        <li><span class="k">W A S D / setas</span><span>Move a câmera. Espaço centraliza em você.</span></li>
        <li><span class="k">B</span><span>Modo construção: compre e arrange os móveis da sua casa.</span></li>
        <li><span class="k">P · C · M · H</span><span>Perfil · bate-papo · jogadores on-line · esta ajuda.</span></li>
        <li><span class="k">Cozinhar e comer</span><span>Cozinhe no fogão e sente-se à mesa para comer.</span></li>
        <li><span class="k">Trabalhar</span><span>Seg–sex, das 9h às 17h, no escritório, mercado, restaurante, hospital, escola ou fábrica.</span></li>
        <li><span class="k">Passear</span><span>Assista a um filme no cinema, corte o cabelo na barbearia, estude na escola ou na biblioteca, pinte no estúdio, treine na academia e ache presentes no parque.</span></li>
        <li><span class="k">T</span><span>Mapa do bairro: vá a pé ou de táxi a qualquer lugar.</span></li>
        <li><span class="k">X</span><span>Montar ou descer da bicicleta (compre uma na loja).</span></li>
        <li><span class="k">Clima</span><span>O tempo muda: sol, nublado e chuva. Quando chove, clique no seu personagem para dançar na chuva.</span></li>
        <li><span class="k">Pet</span><span>Adote um cachorro ou gato na loja e clique nele para acariciar, brincar e alimentar.</span></li>
      </ul>
      <p>As barras no canto são suas <b>necessidades</b>. Se caírem a zero, você passa mal — e o cristal sobre a cabeça mostra seu humor.</p>
      <div class="actions"><button class="btn primary" data-r="1">Vamos lá!</button></div></div>`;
    m.classList.remove('hidden');
    m.onclick = (e) => { if (e.target.closest('[data-r]') || e.target === m) { m.classList.add('hidden'); m.onclick = null; } };
  }

  /** Modal completo de configurações: gráficos, mecânicas, som e autonomia. Disponível no jogo e na abertura. */
  showSettings() {
    const g = this.game, st = g.state, m = $('modal');
    const renderBody = () => {
      const gfxPref = store.get('bv_gfx', 'auto');
      const sw = (on, act, arg) => `<button class="sw ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}" role="switch" aria-checked="${on}"></button>`;
      const rows = (icon, label, sub, on, act, arg) => `<div class="row"><span class="ico">${icon}</span><div class="grow"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</div>${sw(on, act, arg)}`;
      return `<div class="sect">
        <h3>📈 Gráficos</h3>
        <div class="gfx-grid">
          ${GFX.map(([id, name]) => `<button class="gfx-opt ${id === gfxPref ? 'on' : ''}" data-act="gfxset" data-arg="${id}"><b>${name}</b><small>${id === 'auto' ? 'Adapta ao aparelho' : id === 'high' ? 'Máximo de qualidade' : id === 'medium' ? 'Equilíbrio' : 'Leve, ideal para celular'}</small></button>`).join('')}
        </div>
        ${rows('🌗', 'Sombras', 'Sombras direcionais — pesam GPU em aparelhos mais fracos', st.settings.gfxShadows, 'tgl', 'gfxShadows')}
        ${rows('✨', 'Efeitos pós', 'Bloom, oclusão de ambiente e gradação — alto custo de fillrate', st.settings.gfxPost, 'tgl', 'gfxPost')}
        ${rows('☁️', 'Nuvens', 'Nuvens dinâmicas no céu', st.settings.gfxClouds, 'tgl', 'gfxClouds')}
        ${rows('🔆', 'Detalhe de sombra', 'Mapa de sombra mais nítido — mais memória de GPU', st.settings.gfxShadowDetail, 'tgl', 'gfxShadowDetail')}
      </div>
      <div class="sect">
        <h3>⚙️ Mecânicas</h3>
        <p class="note">Desligue sistemas para aliviar a carga de processamento e rodar melhor em dispositivos móveis.</p>
        ${rows('👥', 'Moradores da cidade', 'NPCs e sua IA — pathfinding e conversas', st.settings.npcs, 'tgl', 'npcs')}
        ${rows('🌐', 'Outros jogadores', 'Multiplayer em tempo real — sync de posições', st.settings.players, 'tgl', 'players')}
        ${rows('🌙', 'Ciclo dia/noite', 'Avanço do relógio e céu noturno', st.settings.dayNight, 'tgl', 'dayNight')}
        ${rows('🌧️', 'Clima', 'Mudanças de tempo e chuva', st.settings.weather, 'tgl', 'weather')}
        ${rows('🐾', 'Animal de estimação', 'Pet e suas animações', st.settings.pets, 'tgl', 'pets')}
        ${rows('🎉', 'Eventos de vida', 'Memórias, feriados e eventos aleatórios', st.settings.lifeEvents, 'tgl', 'lifeEvents')}
      </div>
      <div class="sect">
        <h3>🎵 Som</h3>
        ${rows('🔊', 'Efeitos sonoros', 'Efeitos de interação e ação', st.settings.sound, 'sound')}
        ${rows('🎵', 'Música ambiente', 'Trilha do bairro', st.settings.music, 'music')}
      </div>
      <div class="sect">
        <h3>🤖 Autonomia</h3>
        <div class="cats">${AUTONOMY.map((n, i) => `<button data-act="autonomy" data-arg="${i}" class="${st.autonomy === i ? 'on' : ''}">${n}</button>`).join('')}</div>
      </div>`;
    };
    m.innerHTML = `<div class="modal-card wide"><h2>⚙️ Configurações</h2><div class="pbody" id="setBody">${renderBody()}</div><div class="actions"><button class="btn primary" data-r="1">Concluído</button></div></div>`;
    m.classList.remove('hidden');
    const body = $('setBody');
    body.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      const act = b.dataset.act, arg = b.dataset.arg;
      switch (act) {
        case 'gfxset': g.stage.setGfx(arg); g.audio.play('click'); break;
        case 'tgl': {
          const key = arg;
          st.settings[key] = !st.settings[key];
          store.set('bv_opt_' + key, st.settings[key]);
          if (key.startsWith('gfx')) g.stage.setGfxOpts({ [key]: st.settings[key] });
          if (key === 'npcs' || key === 'pets') g.applyMechanics();
          if (key === 'dayNight' && !st.settings.dayNight) g.stage.setHour(12);
          if (key === 'weather' && !st.settings.weather) g.stage.setWeather('sun');
          if (key === 'sound') { g.audio.setEnabled(st.settings.sound); store.set('bv_sound', st.settings.sound); }
          if (key === 'music') { g.audio.init(); g.audio.setMusic(st.settings.music); }
          g.audio.play('click');
          body.innerHTML = renderBody();
          break;
        }
        case 'sound': st.settings.sound = !st.settings.sound; store.set('bv_sound', st.settings.sound); g.audio.setEnabled(st.settings.sound); g.audio.play('click'); body.innerHTML = renderBody(); break;
        case 'music': st.settings.music = !st.settings.music; g.audio.init(); g.audio.setMusic(st.settings.music); body.innerHTML = renderBody(); break;
        case 'autonomy': st.autonomy = Number(arg); g.audio.play('click'); body.innerHTML = renderBody(); break;
      }
    };
    m.onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      m.classList.add('hidden');
      m.onclick = null;
      body.onclick = null;
    };
  }

  openLookEditor() {
    const g = this.game, m = $('modal');
    const tmp = { ...g.state.look };
    m.innerHTML = `<div class="modal-card wide"><h2>Mudar visual</h2>${lookEditorHTML()}<div class="actions"><button class="btn" data-r="0">Cancelar</button><button class="btn primary" data-r="1">Salvar</button></div></div>`;
    initLookEditor(m, tmp, () => g.previewLook(tmp));
    g.previewLook(tmp);
    m.classList.remove('hidden');
    m.onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      m.classList.add('hidden'); m.onclick = null;
      if (b.dataset.r === '1') g.applyLook(tmp); else g.previewLook(g.state.look);
    };
  }

  // ───────────────────────── Bate-papo
  addChat(name, text, cls = '') {
    const log = $('chatLog');
    const ln = el('div', 'ln ' + cls);
    if (name) { const b = el('b'); b.textContent = name + ': '; ln.appendChild(b); }
    ln.appendChild(document.createTextNode(text));
    log.appendChild(ln);
    while (log.children.length > 90) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  sys(text) { this.addChat('', text, 'sys'); }

  focusChat() {
    $('chat').classList.remove('min');
    $('chatToggle').textContent = '–';
    $('chatInput').focus();
  }

  showBuildBar(on) {
    const b = $('buildbar');
    b.classList.toggle('hidden', !on);
    if (on) b.innerHTML = '<span>🏗️ Modo construção</span><button class="btn small" data-b="rotate">🔄 Girar (R)</button><button class="btn small primary" data-b="done">✓ Concluir</button>';
  }

  // ───────────────────────── Painéis
  openPanel(name, tab = null) {
    const defs = PANELS[name];
    if (!defs) return;
    this.panel = name;
    this.tab = tab || defs.tabs ? (tab || defs.tabs[0][0]) : null;
    this.panelT = 0;
    const p = $('panel');
    document.body.classList.add('panel-open');
    p.innerHTML = `<header><h2>${defs.title}</h2><button class="close" title="Fechar">✕</button></header>`
      + (defs.tabs ? `<div class="tabs">${defs.tabs.map(([id, label]) => `<button data-tab="${id}" class="${id === this.tab ? 'on' : ''}">${label}</button>`).join('')}</div>` : '')
      + '<div class="pbody"></div>';
    p.classList.remove('hidden');
    p.querySelector('.close').onclick = () => this.closePanel();
    for (const b of p.querySelectorAll('[data-tab]')) b.onclick = () => { this.tab = b.dataset.tab; for (const x of p.querySelectorAll('[data-tab]')) x.classList.toggle('on', x === b); this._renderPanelBody(); };
    this._renderPanelBody();
    this._tools();
  }

  closePanel() {
    this.panel = null;
    document.body.classList.remove('panel-open');
    $('panel').classList.add('hidden');
    this._tools();
  }

  refreshPanel() { if (this.panel) this._renderPanelBody(); }

  _renderPanelBody() {
    const defs = PANELS[this.panel];
    if (!defs) return;
    const body = $('panel').querySelector('.pbody');
    if (!body) return;
    const scroll = body.scrollTop;
    body.innerHTML = defs.render(this.game, this.tab, this);
    body.scrollTop = scroll;
    body.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      this._panelAct(b.dataset.act, b.dataset.arg);
    };
  }

  _panelAct(act, arg) {
    const g = this.game, st = g.state;
    switch (act) {
      case 'autonomy': st.autonomy = Number(arg); g.audio.play('click'); this.refreshPanel(); break;
      case 'readMsg': st.markMessagesRead(); g.audio.play('click'); this.refreshPanel(); break;
      case 'setBirthday': st.birthdayDay = clamp(Number(arg) || 1, 1, 30); g.audio.play('click'); this.ui.toast('Aniversário definido para o dia ' + st.birthdayDay, '🎂'); this.refreshPanel(); break;
      case 'look': this.openLookEditor(); break;
      case 'cat': this.cat = arg; this.refreshPanel(); break;
      case 'place': g.build.startPlacing(arg); break;
      case 'buy': g.buyGift(arg); this.refreshPanel(); break;
      case 'wave': g.enqueue('wave', { kind: 'actor', actor: g.actors.getPlayer(arg) }); this.closePanel(); break;
      case 'visit': g.visit(arg); this.closePanel(); break;
      case 'sound': st.settings.sound = !st.settings.sound; store.set('bv_sound', st.settings.sound); g.audio.setEnabled(st.settings.sound); g.audio.play('click'); this.refreshPanel(); break;
      case 'music': st.settings.music = !st.settings.music; g.audio.init(); g.audio.setMusic(st.settings.music); this.refreshPanel(); break;
      case 'gfxset': g.stage.setGfx(arg); g.audio.play('click'); this.refreshPanel(); break;
      case 'tgl': {
        const key = arg;
        st.settings[key] = !st.settings[key];
        store.set('bv_opt_' + key, st.settings[key]);
        // Aplica no jogo e no render imediatamente.
        if (key.startsWith('gfx')) g.stage.setGfxOpts({ [key]: st.settings[key] });
        if (key === 'npcs' || key === 'pets') g.applyMechanics();
        if (key === 'dayNight' && !st.settings.dayNight) g.stage.setHour(12);
        if (key === 'weather' && !st.settings.weather) g.stage.setWeather('sun');
        g.audio.play('click');
        this.refreshPanel();
        break;
      }
      case 'gfx': {
        const next = GFX[(GFX.findIndex((x) => x[0] === store.get('bv_gfx', 'auto')) + 1) % GFX.length][0];
        g.stage.setGfx(next);
        g.audio.play('click'); this.refreshPanel(); break;
      }
      case 'logout': g.logout(); break;
      case 'center': g.centerCamera(); break;
      case 'buyBike': g.buyBike(); break;
      case 'bike': g.toggleBike(); this.refreshPanel(); break;
      case 'adopt': this.adoptPet(arg); break;
      case 'petDo': g.petDo(arg); break;
      case 'mapSel': this.mapSel = arg; g.audio.play('click'); this.refreshPanel(); break;
      case 'walkTo': g.walkTo(arg); break;
      case 'taxi': g.taxiTo(arg); break;
      case 'buyHome': {
        const r = g.buyHome(arg);
        g.audio.play(r.ok ? 'coin' : 'error');
        g.ui.toast(r.msg, r.ok ? '🏠' : '⚠️', r.ok ? 'good' : 'bad');
        this.refreshPanel();
        break;
      }
      case 'moveHome': {
        g.moveHome(arg);
        this.closePanel();
        break;
      }
      case 'ferry': g.ferryTo(arg); break;
      case 'applyJob': {
        const res = g.state.applyToJob(arg);
        g.audio.play(res.ok ? 'coin' : 'error');
        g.ui.toast(res.msg, res.ok ? JOBS[arg].icon : '⚠️', res.ok ? 'good' : 'bad');
        this.refreshPanel();
        break;
      }
      case 'shiftJob': {
        const job = JOBS[g.state.jobPlace];
        if (!job) break;
        const other = arg === 'night' ? 'day' : 'night';
        const active = g.state.jobShift === other;
        if (active) {
          g.state.jobShift = other;
          g.audio.play('coin');
          g.ui.toast(`Turno alternado para ${job.shifts[other].label}.`, job.icon, 'good');
        } else {
          g.ui.toast('Você já está nesse turno.', job.icon);
        }
        this.refreshPanel();
        break;
      }
      default: break;
    }
  }

  openShop() { this.openPanel('shop'); }

  /** Escurece a tela por um instante (viagem de táxi). */
  fade(fn) {
    const f = $('fade');
    f.classList.add('on');
    setTimeout(() => {
      try { fn(); } finally { setTimeout(() => f.classList.remove('on'), 140); }
    }, 260);
  }

  /** Modal para escolher o nome do pet e adotá-lo. */
  adoptPet(kind) {
    const def = PET_KINDS[kind], g = this.game, m = $('modal');
    if (!def || g.state.pet) return;
    m.innerHTML = `<div class="modal-card"><div class="big">${def.icon}</div><h2>Adotar um ${def.name.toLowerCase()}</h2><p>Ele vai morar na sua casa. Como vai se chamar?</p>
      <input id="petName" type="text" maxlength="14" value="${def.defaultName}" autocomplete="off">
      <div class="actions"><button class="btn" data-r="0">Cancelar</button><button class="btn primary" data-r="1">Adotar</button></div></div>`;
    const inp = m.querySelector('#petName');
    m.classList.remove('hidden');
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
    const close = (ok) => {
      m.classList.add('hidden'); m.onclick = null; inp.onkeydown = null;
      if (ok) g.adoptPet(kind, inp.value);
    };
    m.onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (b) close(b.dataset.r === '1');
      else if (e.target === m) close(false);
    };
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); close(true); }
      else if (e.key === 'Escape') close(false);
      e.stopPropagation();
    };
  }
}

const LOT_ICONS = {
  house: '🏠', park: '🌳', cafe: '☕', shop: '🎁', office: '🏢', barber: '💈', apartment: '🏬', cinema: '🎬',
  market: '🛒', restaurant: '🍽️', hospital: '🏥', school: '🏫', factory: '🏭', studio: '🎨', gym: '🏋️', library: '📚',
  beach: '🏖️', plaza: '⛲', tower: '🏙️', block: '🏘️', church: '⛪', lighthouse: '🚨',
};
const LOT_COLORS = {
  house: '#f6e7c8', park: '#7ccf8a', cafe: '#e9d5bd', shop: '#fde8b8', office: '#cfdcea', barber: '#d5e3ee', apartment: '#d9c7b2',
  cinema: '#b9a9d6', market: '#cfe6c8', restaurant: '#f3cfb6', hospital: '#d9eef0', school: '#f7e9c0', factory: '#c9ced3',
  studio: '#e6d9f2', gym: '#d9d0ee', library: '#e8dcc6', beach: '#f7e6b5', plaza: '#e7e2d6', tower: '#b8c4d6',
  block: '#f0d9c0', church: '#f4ecd8', lighthouse: '#f2dcd8',
};

/** Ilha em que o jogador está (ou a primeira, antes de entrar). */
const islandOf = (g) => ISLAND_BY_ID[g.island] || ISLANDS[0];

let _mapImg = null;
/** Mapa de fundo (ilha, areia, ruas) desenhado uma única vez a partir da malha do mundo. */
function mapImage() {
  if (_mapImg) return _mapImg;
  const K = 2, cw = Math.ceil(W / K), ch = Math.ceil(H / K);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const c = cv.getContext('2d');
  const img = c.createImageData(cw, ch);
  const COL = {
    [SURF.water]: [0, 0, 0, 0], [SURF.sand]: [247, 229, 178, 255], [SURF.grass]: [140, 205, 130, 255], [SURF.asphalt]: [104, 114, 128, 255],
    [SURF.sidewalk]: [203, 210, 216, 255], [SURF.plaza]: [226, 220, 207, 255], [SURF.path]: [214, 190, 150, 255], [SURF.deck]: [190, 150, 105, 255],
    [SURF.court]: [232, 150, 120, 255], [SURF.rock]: [150, 150, 150, 255], [SURF.yard]: [160, 214, 140, 255],
  };
  for (let z = 0; z < ch; z++) for (let x = 0; x < cw; x++) {
    // célula mais "terrestre" do bloco 2×2
    let best = SURF.water;
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const cx = x * K + dx, cz = z * K + dz;
      if (cx >= W || cz >= H) continue;
      const v = SURFACES[cx + cz * W];
      if (v !== SURF.water && (best === SURF.water || (v === SURF.sand && best !== SURF.sand))) best = v;
    }
    const col = COL[best] || COL[SURF.grass];
    img.data.set(col, (x + z * cw) * 4);
  }
  c.putImageData(img, 0, 0);
  _mapImg = cv.toDataURL('image/png');
  return _mapImg;
}

/** Mapa do bairro em SVG: ilhas, ruas, lotes, o jogador, outros jogadores e os vizinhos. */
function mapSVG(g, sel) {
  const p = g.player;
  let s = `<svg class="citymap" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Mapa das ilhas">`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" rx="2" fill="#6ec6e6"/>`;
  s += `<image href="${mapImage()}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" style="image-rendering:pixelated"/>`;
  for (const isl of ISLANDS) {
    const on = isl.id === g.island;
    s += `<text x="${isl.cx}" y="${isl.z + 9}" font-size="6.4" font-weight="800" text-anchor="middle" fill="${on ? '#17324a' : '#33566e'}" stroke="#fff" stroke-width="1.4" paint-order="stroke" pointer-events="none">${esc(isl.name)}</text>`;
  }
  for (const lot of LOTS) {
    const mine = lot.id === g.lotId, on = lot.id === sel;
    const owned = lot.type === 'house' && g.state.homes.includes(lot.id) && !mine;
    let fill = LOT_COLORS[lot.type] || '#e5e7eb';
    if (lot.type === 'house') fill = mine ? '#7c5cff' : owned ? '#2ec27e' : '#f5b942';
    s += `<g class="mlot${on ? ' sel' : ''}" data-act="mapSel" data-arg="${lot.id}"><title>${esc(lot.name)}</title>`
      + `<rect x="${lot.x}" y="${lot.z}" width="${lot.w}" height="${lot.h}" rx="1.2" fill="${fill}" fill-opacity="${lot.decor ? 0.78 : 0.92}" stroke="${on ? '#17324a' : '#ffffff'}" stroke-width="${on ? 0.9 : 0.4}"/>`
      + `<text x="${lot.x + lot.w / 2}" y="${lot.z + lot.h / 2 + 1.7}" font-size="4.4" text-anchor="middle" pointer-events="none">${LOT_ICONS[lot.type] || '📍'}</text></g>`;
  }
  for (const a of g.actors.npcs.values()) if (a.visible) s += `<circle cx="${a.x.toFixed(1)}" cy="${a.z.toFixed(1)}" r="0.7" fill="#334155" pointer-events="none"/>`;
  for (const a of g.actors.players.values()) s += `<circle cx="${a.x.toFixed(1)}" cy="${a.z.toFixed(1)}" r="1.2" fill="#3d8bfd" stroke="#fff" stroke-width="0.4" pointer-events="none"/>`;
  s += `<circle cx="${p.x.toFixed(1)}" cy="${p.z.toFixed(1)}" r="1.7" fill="#ff3b6b" stroke="#fff" stroke-width="0.6" pointer-events="none"/>`;
  return s + '</svg>';
}

const meter = (v, cls = '') => `<div class="meter ${cls}"><i style="width:${clamp(v, 0, 100)}%"></i></div>`;

const PANELS = {
  profile: {
    title: '👤 Perfil',
    tabs: [['perfil', 'Perfil'], ['habilidades', 'Habilidades'], ['carreira', 'Carreira'], ['relacoes', 'Relações'], ['aspiracao', 'Aspiração'], ['inventario', 'Inventário']],
    render(g, tab) {
      const st = g.state;
      if (tab === 'perfil') {
        const s = st.stats;
        const em = EMOTION_BY_ID[st.emotion] || EMOTION_BY_ID.calm;
        const hol = st.todaysHoliday();
        return `<h3>${esc(st.name)}</h3>
          <div class="row"><span class="ico">${st.moodEmoji}</span><div class="grow"><b>${st.moodLabel}</b><small>Humor atual</small></div></div>
          <div class="row"><span class="ico">${em.icon}</span><div class="grow"><b>${em.name}</b><small>Emoção atual</small></div></div>
          <div class="row"><span class="ico">${st.repLevel.icon}</span><div class="grow"><b>${st.repLevel.name}</b><small>Reputação · ${Math.round(st.reputation)}/100 · ×${st.repMult.toFixed(2)}</small></div></div>
          <div class="row"><span class="ico">💼</span><div class="grow"><b>${st.career.title}</b><small>${fmtMoney(st.money)} · §${st.wage}/hora</small></div></div>
          <div class="row"><span class="ico">🏡</span><div class="grow"><b>${esc(LOT_BY_ID[g.lotId] ? LOT_BY_ID[g.lotId].name : '—')}</b><small>Sua casa</small></div><button class="btn small" data-act="center">📍</button></div>
          <h3>Autonomia</h3>
          <p>Quando você fica parado, seu personagem cuida das próprias necessidades.</p>
          <div class="cats">${AUTONOMY.map((n, i) => `<button data-act="autonomy" data-arg="${i}" class="${st.autonomy === i ? 'on' : ''}">${n}</button>`).join('')}</div>
          <h3>Conquistas</h3>
          <div class="row"><span class="ico">🎯</span><div class="grow"><b>${st.completedGoals} de ${GOALS.length} metas</b></div></div>
          <div class="row"><span class="ico">🍽️</span><div class="grow"><b>${s.meals}</b><small>refeições</small></div></div>
          <div class="row"><span class="ico">💼</span><div class="grow"><b>${s.workHours} h</b><small>trabalhadas</small></div></div>
          <div class="row"><span class="ico">🖼️</span><div class="grow"><b>${s.paintings}</b><small>pinturas vendidas</small></div></div>
          <div class="row"><span class="ico">💪</span><div class="grow"><b>${s.workouts}</b><small>treinos</small></div></div>
          <div class="row"><span class="ico">🎁</span><div class="grow"><b>${s.gifts}</b><small>presentes dados</small></div></div>
          <div class="row"><span class="ico">🌱</span><div class="grow"><b>${s.harvests || 0}</b><small>colheitas</small></div></div>
          <div class="row"><span class="ico">🐟</span><div class="grow"><b>${s.fishes || 0}</b><small>peixes</small></div></div>
          <div class="row"><span class="ico">🎉</span><div class="grow"><b>${s.parties || 0}</b><small>festas</small></div></div>
          <div class="row"><span class="ico">💕</span><div class="grow"><b>${s.dates}</b><small>encontros</small></div></div>
          <h3>Calendário</h3>
          <div class="row"><span class="ico">${hol ? hol.icon : '📅'}</span><div class="grow"><b>${hol ? hol.name : 'Dia comum'}</b><small>${hol ? esc(hol.desc) : 'Nenhum feriado hoje.'}</small></div></div>
          <h3>Memórias</h3>
          ${st.memories.length
            ? `<div class="memlist">${st.memories.slice(-6).reverse().map((m) => `<div class="mem"><span class="ic">${m.icon}</span><span>${esc(m.text)}</span></div>`).join('')}</div>`
            : '<div class="empty">Suas memórias aparecerão aqui.</div>'}
          <div style="margin-top:14px"><button class="btn block" data-act="look">👕 Mudar visual</button></div>`;
      }
      if (tab === 'habilidades') {
        return '<h3>Habilidades</h3>' + SKILLS.map((sk) => {
          const lv = st.skillLevel(sk.id);
          const m = SKILL_MASTERY[sk.id] || {};
          const mastery = [];
          for (const [lvl, def] of Object.entries(m)) if (Number(lvl) <= lv) mastery.push(def.label);
          return `<div class="row"><span class="ico">${sk.icon}</span><div class="grow"><b>${sk.name}</b> <span class="pill">Nível ${lv}</span><small>${sk.desc}</small>${meter(st.skillProgress(sk.id) * 100)}</div></div>`
            + (mastery.length ? `<div class="mastery">🏅 ${mastery.join(' · ')}</div>` : '');
        }).join('') + '<p style="margin-top:12px">As habilidades sobem praticando: cozinhando, conversando, trabalhando, malhando e pintando. Aos níveis 5, 8 e 10 cada habilidade concede um bônus (mastery).</p>';
      }
      if (tab === 'carreira') {
        const lv = st.job.level, next = CAREER[lv + 1];
        const cur = st.jobPlace ? JOBS[st.jobPlace] : null;
        const shiftInfo = cur ? cur.shifts[st.jobShift] : null;
        const wageNow = st.jobWage();
        const todayH = st.workHoursToday();
        const shiftNow = currentShift(g.clock);
        return `<h3>Carreira</h3>
          <div class="row"><span class="ico">💼</span><div class="grow"><b>${st.career.title}</b><small>Salário base: §${st.wage}/hora</small></div></div>
          <div class="row"><span class="ico">📈</span><div class="grow"><b>${next ? 'Próximo cargo: ' + next.title : 'Topo da carreira!'}</b><small>${next ? `${CAREER[lv].xp} → ${next.xp} XP` : 'Você chegou ao topo'}</small>${meter(st.jobProgress() * 100, 'blue')}</div></div>
          <h3>Seu emprego</h3>
          ${cur
            ? `<div class="row"><span class="ico">${cur.icon}</span><div class="grow"><b>${cur.name}</b><small>Habilidade: ${SKILLS.find((k) => k.id === cur.skill).name}</small></div><span class="pill">§${wageNow}/hora</span></div>
              <div class="row"><span class="ico">🕒</span><div class="grow"><b>Turno ${shiftInfo.label}</b><small>${shiftInfo.hours} · desgaste ×${shiftInfo.drain}</small></div>
              <button class="btn small" data-act="shiftJob" data-arg="${st.jobShift === 'day' ? 'night' : 'day'}">Trocar turno</button></div>
              <div class="row"><span class="ico">⏱️</span><div class="grow"><b>Horas hoje</b><small>${todayH}h · renda hoje §${st.earnings.today}</small></div><span class="pill">${st.stats.workHours}h total</span></div>
              <div class="row"><span class="ico">💰</span><div class="grow"><b>Renda total</b><small>§${Math.round(st.earnings.total)}</small></div></div>`
            : `<div class="row"><span class="ico">🔎</span><div class="grow"><b>Sem emprego fixo</b><small>Candidate-se a uma vaga abaixo e trabalhe no local para ser contratado.</small></div></div>`}
          <h3>Quadro de vagas</h3>
          ${Object.entries(JOBS).map(([id, j]) => {
            const mine = st.jobPlace === id;
            const candidate = !!st.jobAvailable[id];
            const isNow = cur && id === cur.id;
            return `<div class="row"><span class="ico">${j.icon}</span><div class="grow"><b>${j.name}</b>
              <small>${SKILLS.find((k) => k.id === j.skill).name} · base ×${String(j.mult).replace('.', ',')} · dia §${Math.round(st.wage * j.mult)} / noite §${Math.round(st.wage * j.mult * j.shifts.night.mult)}</small></div>
              ${mine ? '<span class="pill">Você trabalha</span>' : candidate ? '<span class="pill blue">Candidatado</span>' : `<button class="btn small" data-act="applyJob" data-arg="${id}">Candidatar</button>`}</div>`;
          }).join('')}
          <h3>Expediente</h3>
          <p>Dia: seg–sáb, 9h–17h. Noite: seg–sáb, a partir das 16h/17h. O turno da noite paga mais (×1.3–1.4) mas consome mais energia. ${shiftNow === 'night' ? '<b>Turno da noite ativo agora.</b>' : '<b>Turno do dia ativo agora.</b>'} Fora de expediente, dá para trabalhar em casa (metade do salário).</p>
          <h3>Cargos</h3>
          ${CAREER.map((c, i) => `<div class="row"><span class="ico">${i === lv ? '⭐' : '▫️'}</span><div class="grow"><b>${c.title}</b><small>§${c.wage}/hora</small></div>${i === lv ? '<span class="pill">Atual</span>' : ''}</div>`).join('')}`;
      }
      if (tab === 'relacoes') {
        const rows = Object.entries(st.rels).sort((a, b) => b[1].friend - a[1].friend);
        if (!rows.length) return '<div class="empty">Você ainda não conheceu ninguém.<br>Clique em um morador para conversar!</div>';
        return '<h3>Relacionamentos</h3>' + rows.map(([id, r]) => {
          const online = id.startsWith('p:') && g.actors.getPlayer(id.slice(2));
          const status = PlayerState.statusLabel(r);
          return `<div class="row"><div class="grow"><b>${esc(r.name)}</b> ${status ? `<span class="pill love">${status}</span>` : ''}
            <small>${PlayerState.friendLabel(r.friend)} · amizade ${Math.round(r.friend)}${r.romance > 0 ? ' · romance ' + Math.round(r.romance) : ''}</small>
            ${meter(r.friend, 'blue')}${r.romance > 0 ? meter(r.romance, 'love') : ''}</div>
            ${online ? `<button class="btn small" data-act="wave" data-arg="${id.slice(2)}" title="Acenar">👋</button><button class="btn small" data-act="visit" data-arg="${id.slice(2)}" title="Visitar a casa">🏠</button>` : `<span class="pill gray">${r.npc ? 'Morador' : 'off-line'}</span>`}</div>`;
        }).join('');
      }
      // aspiração
      if (tab === 'aspiracao') {
        return '<h3>Aspirações</h3><p>Metas de longo prazo. Ao cumprir cada faixa, você ganha recompensas e bônus passivos.</p>'
          + ASPIRATIONS.map((a) => {
            const tier = st.aspirationTierOf(a.id);
            const score = st.aspirationScoreOf(a.id);
            const next = a.tiers[tier];
            const prev = tier ? a.tiers[tier - 1].need : 0;
            const pct = next ? clamp((score - prev) / (next.need - prev) * 100, 0, 100) : 100;
            return `<div class="asp">
              <div class="row"><span class="ico">${a.icon}</span><div class="grow"><b>${a.name}</b><small>${esc(a.desc)}</small></div></div>
              <div class="row" style="padding-left:0"><span class="pill">${tier} de ${a.tiers.length} faixas</span><span class="pill">${Math.round(score)} pts</span></div>
              ${next ? `<div class="meter ${tier ? 'blue' : ''}"><i style="width:${pct}%"></i></div><small>Próximo: ${next.label} (${next.need} pts)</small>` : '<div class="pill gold">Concluída! 🏆</div>'}
              <div class="asp-tiers">${a.tiers.map((t, i) => `<div class="asp-tier ${i < tier ? 'on' : ''}"><span class="ic">${i < tier ? '🏅' : '▫️'}</span><b>${t.label}</b><small>+§${t.reward}</small></div>`).join('')}</div>
            </div>`;
          }).join('');
      }
      // inventário
      const has = Object.entries(GIFTS).filter(([k]) => st.items[k] > 0);
      const riding = g.player && g.player.riding;
      const bikeRow = st.items.bike > 0
        ? `<div class="row"><span class="ico">🚲</span><div class="grow"><b>Bicicleta</b><small>${riding ? 'Você está pedalando' : 'Pronta para usar'}</small></div><button class="btn small" data-act="bike">${riding ? 'Descer' : 'Montar'}</button></div>` : '';
      const petRow = st.pet
        ? `<div class="row"><span class="ico">${PET_KINDS[st.pet.kind].icon}</span><div class="grow"><b>${esc(st.pet.name)}</b><small>${PET_KINDS[st.pet.kind].name} · fome ${Math.round(st.pet.hunger)} · carinho ${Math.round(st.pet.love)}</small>${meter(st.pet.hunger, 'gold')}${meter(st.pet.love, 'love')}</div></div>` : '';
      return '<h3>Equipamentos e pet</h3>' + (bikeRow + petRow || '<div class="empty">Você não tem bicicleta nem pet.<br>Compre na Loja do bairro!</div>')
        + '<h3>Presentes</h3>' + (has.length
        ? has.map(([k, it]) => `<div class="row"><span class="ico">${it.icon}</span><div class="grow"><b>${it.name}</b><small>Clique na pessoa e escolha "Dar presente"</small></div><span class="pill">× ${st.items[k]}</span></div>`).join('')
        : '<div class="empty">Você não tem presentes.<br>Compre na Loja do bairro!</div>');
    },
  },

  goals: {
    title: '🎯 Metas',
    render(g) {
      const st = g.state;
      return `<p>Complete metas para ganhar dinheiro extra. <b>${st.completedGoals}/${GOALS.length}</b> concluídas.</p>`
        + GOALS.map((gl) => `<div class="goal ${st.goals[gl.id] ? 'done' : ''}"><span class="ic"><span>${gl.icon}</span></span><span class="grow">${gl.text}</span><span class="reward">+§${gl.reward}</span></div>`).join('');
    },
  },

  phone: {
    title: '📱 Telefone',
    render(g) {
      const st = g.state;
      const unread = st.unreadCount();
      const rows = st.messages.length
        ? st.messages.slice().reverse().map((m) => `<div class="mem"><span class="ic">${m.icon}</span><div class="grow"><b>${esc(m.from)}</b><small>${esc(m.text)}</small></div><small>${esc(m.time)}</small></div>`).join('')
        : '<div class="empty">Nenhum contato ainda.<br>Converse com moradores para receber mensagens!</div>';
      return `<div class="row"><span class="ico">👤</span><div class="grow"><b>${esc(st.name)}</b><small>${st.age} anos · aniversário no dia ${st.birthdayDay}</small></div></div>`
        + `<div class="row"><span class="ico">📩</span><div class="grow"><b>${st.messages.length} mensagens</b><small>${unread ? unread + ' não lidas' : ' todas lidas'}</small></div>`
          + (unread ? `<button class="btn small" data-act="readMsg">Ler</button>` : '') + '</div>'
        + `<h3>Conversas</h3><div class="memlist">${rows}</div>`
        + `<h3>Aniversário</h3><p>Seu aniversário é no dia <b>${st.birthdayDay}</b> do ciclo. No dia, você envelhece e ganha um presente.</p>`
        + `<div style="margin-top:10px"><button class="btn block" data-act="setBirthday" data-arg="${(st.birthdayDay % 30) + 1}">Trocar dia do aniversário</button></div>`;
    },
  },

  build: {
    title: '🏗️ Construir',
    render(g, tab, ui) {
      const st = g.state;
      const items = Object.entries(CATALOG).filter(([, d]) => d.build && d.cat === ui.cat);
      return `<div class="row" style="padding-top:0"><span class="ico">💰</span><div class="grow"><b>${fmtMoney(st.money)}</b><small>Clique num móvel e depois no chão da sua casa</small></div></div>
        <div class="cats" style="margin-top:10px">${CATEGORIES.map((c) => `<button data-act="cat" data-arg="${c.id}" class="${c.id === ui.cat ? 'on' : ''}">${c.icon} ${c.name}</button>`).join('')}</div>
        <div class="cat-grid">${items.map(([id, d]) => `<button class="cat-item ${d.price > st.money ? 'no' : ''}" data-act="place" data-arg="${id}" title="${esc(d.desc || '')}"><span class="ic">${d.icon}</span><b>${d.name}</b><small>§${d.price}</small></button>`).join('')}</div>
        <p style="margin-top:12px">💡 Clique num móvel já colocado para <b>girar</b>, <b>mover</b> ou <b>vender</b> (80% do preço). Móveis colocados fora da casa, no jardim, também valem!</p>`;
    },
  },

  online: {
    title: '👥 Jogadores',
    render(g) {
      const list = [...g.actors.players.values()];
      const me = `<div class="row"><span class="ico">🟢</span><div class="grow"><b>${esc(g.state.name)}</b><small>Você · ${esc(LOT_BY_ID[g.lotId] ? LOT_BY_ID[g.lotId].name : '')}</small></div></div>`;
      const others = list.length ? list.map((a) => {
        const lot = LOT_BY_ID[a.lot];
        return `<div class="row"><span class="ico">🧑</span><div class="grow"><b>${esc(a.name)}</b><small>${lot ? esc(lot.name) : 'passeando'}</small></div>
          <button class="btn small" data-act="wave" data-arg="${a.uid}" title="Acenar">👋</button>
          <button class="btn small" data-act="visit" data-arg="${a.uid}" title="Visitar a casa">🏠</button></div>`;
      }).join('') : '<div class="empty">Ninguém mais on-line agora.<br>Chame os amigos para o bairro!</div>';
      return `<h3>No bairro agora</h3>${me}${others}
        <h3>Dica</h3><p>As casas dos outros jogadores ficam abertas: entre e visite. Você também pode ver os móveis que eles colocam.</p>`;
    },
  },

  map: {
    title: '🗺️ Mapa da cidade',
    render(g, tab, ui) {
      const p = g.player, st = g.state;
      const sel = ui.mapSel && LOT_BY_ID[ui.mapSel] ? ui.mapSel : g.lotId;
      const selLot = LOT_BY_ID[sel];
      const isl = islandOf(g);
      const houseRow = (l) => {
        const mine = l.id === g.lotId, owned = st.homes.includes(l.id), canBuy = st.money >= l.price;
        const tag = mine ? '🏠 Morada' : owned ? '✅ Comprada' : '🏷️ Disponível';
        const cls = mine ? 'pill' : owned ? 'pill' : canBuy ? 'pill gold' : 'pill gray';
        const btn = mine
          ? `<button class="btn small" data-act="center" title="Ir para a sua casa">📍</button>`
          : owned ? `<button class="btn small gold" data-act="moveHome" data-arg="${l.id}" title="Morar aqui">🏠 Morar</button>`
            : `<button class="btn small ${canBuy ? 'gold' : ''}" data-act="buyHome" data-arg="${l.id}" ${canBuy ? '' : 'disabled'} title="Comprar">§${l.price}</button>`;
        return `<div class="row maprow${l.id === sel ? ' sel' : ''}"><span class="ico">🏠</span><div class="grow"><b>${esc(l.name)}</b><small>${esc(l.desc || '')} · ${l.beds} quarto(s) · ${l.baths} banheiro(s)</small></div><span class="${cls}">${tag}</span>${btn}</div>`;
      };
      const placeRow = (l) => {
        const d = Math.hypot(l.door.x - p.x, l.door.z - p.z), fare = taxiFare(d), near = d < 5;
        return `<div class="row maprow${l.id === sel ? ' sel' : ''}"><span class="ico">${LOT_ICONS[l.type] || '📍'}</span><div class="grow"><b>${esc(l.name)}</b><small>${near ? 'Você está aqui' : Math.round(d) + ' m · táxi §' + fare}</small></div>
          <button class="btn small" data-act="walkTo" data-arg="${l.id}" title="Ir a pé (ou de bicicleta)">🚶</button>
          <button class="btn small ${!near && st.money >= fare ? 'gold' : ''}" data-act="taxi" data-arg="${l.id}" title="Ir de táxi" ${near || st.money < fare ? 'disabled' : ''}>🚕</button></div>`;
      };
      const houses = LOTS.filter((l) => l.island === isl.id && l.type === 'house');
      const places = LOTS.filter((l) => l.island === isl.id && l.type !== 'house' && !l.decor && l.door);
      const now = WEATHERS[g.weather] || WEATHERS.sun;
      const others = ISLANDS.filter((i) => i.id !== isl.id);
      const ferries = others.map((i) => `<button class="btn small" data-act="ferry" data-arg="${i.id}" title="Balsa até ${esc(i.name)}">${i.icon} ${esc(i.name)}</button>`).join('');
      // Ficha da casa selecionada (detalhes + comprar/morar)
      let ficha = '';
      if (selLot && selLot.type === 'house') {
        const mine = selLot.id === g.lotId, owned = st.homes.includes(selLot.id), canBuy = st.money >= selLot.price;
        ficha = `<div class="ficha-casa"><div class="row"><span class="ico">🏠</span><div class="grow"><b>${esc(selLot.name)}</b><small>${esc(selLot.desc || '')}</small></div></div>
          <div class="row"><span class="ico">🛏️</span><div class="grow"><b>${selLot.beds} quarto(s) · ${selLot.baths} banheiro(s)</b></div></div>
          <div class="row"><span class="ico">💰</span><div class="grow"><b>${mine ? 'Sua morada' : owned ? 'Casa comprada' : 'Preço: §' + selLot.price}</b><small>Dinheiro: ${fmtMoney(st.money)}</small></div></div>
          ${mine ? `<button class="btn small" data-act="center" title="Ir para casa">📍 Ir</button>`
            : owned ? `<button class="btn small gold" data-act="moveHome" data-arg="${selLot.id}">🏠 Morar aqui</button>`
              : `<button class="btn ${canBuy ? 'gold' : ''}" data-act="buyHome" data-arg="${selLot.id}" ${canBuy ? '' : 'disabled'}>Comprar §${selLot.price}</button>`}</div>`;
      }
      return `<div class="mapbox">${mapSVG(g, sel)}</div>${ficha}
        <p class="maphint">Casas <b>douradas</b> são para comprar · <b>verdes</b> são suas · <b>roxa</b> é onde mora. Toque em uma casa para ver detalhes. <b>${now.icon} ${now.name}</b> agora.</p>
        <h3>🏠 Casas nesta ilha</h3>${houses.map(houseRow).join('') || '<div class="empty">Nenhuma casa nesta ilha.</div>'}
        <h3>📍 Locais</h3>${places.map(placeRow).join('')}
        <h3>⛴️ Balsa para outra ilha</h3><div class="ferries">${ferries}</div>`;
    },
  },

  shop: {
    title: '🛍️ Loja de presentes',
    render(g) {
      const st = g.state;
      const bike = st.items.bike > 0
        ? `<div class="shop-item"><span class="ic">🚲</span><div class="grow"><b>Bicicleta</b><small>Você já tem uma. Tecla X ou botão 🚲 para montar.</small></div><span class="pill">Sua</span></div>`
        : `<div class="shop-item"><span class="ic">🚲</span><div class="grow"><b>Bicicleta</b><small>Pedale pela cidade muito mais rápido.</small></div><button class="btn small ${st.money >= BIKE.price ? 'gold' : ''}" data-act="buyBike" ${st.money >= BIKE.price ? '' : 'disabled'}>§${BIKE.price}</button></div>`;
      const pet = st.pet
        ? `<div class="row"><span class="ico">${PET_KINDS[st.pet.kind].icon}</span><div class="grow"><b>${esc(st.pet.name)}</b><small>${PET_KINDS[st.pet.kind].name} · fome ${Math.round(st.pet.hunger)} · carinho ${Math.round(st.pet.love)}</small>${meter(st.pet.hunger, 'gold')}${meter(st.pet.love, 'love')}</div><button class="btn small" data-act="petDo" data-arg="feed" title="Alimentar (§5)">🥣</button></div>`
        : `<div class="shop-item"><span class="ic">🐶</span><div class="grow"><b>Cachorro</b><small>Adote um amigo fiel para a sua casa.</small></div><button class="btn small" data-act="adopt" data-arg="dog">Adotar</button></div>
          <div class="shop-item"><span class="ic">🐱</span><div class="grow"><b>Gato</b><small>Adote um companheiro tranquilo.</small></div><button class="btn small" data-act="adopt" data-arg="cat">Adotar</button></div>`;
      return `<p>Compre presentes e entregue a alguém para aumentar a amizade e o romance. <b>${fmtMoney(st.money)}</b></p>`
        + Object.entries(GIFTS).map(([k, it]) => `<div class="shop-item"><span class="ic">${it.icon}</span><div class="grow"><b>${it.name}</b><small>+${it.friend} amizade${it.romance ? ' · +' + it.romance + ' romance' : ''}${k === 'ring' ? ' · necessário para casar' : ''}</small></div>
          <button class="btn small ${it.price > st.money ? '' : 'gold'}" data-act="buy" data-arg="${k}" ${it.price > st.money ? 'disabled' : ''}>§${it.price}</button></div>`).join('')
        + '<h3>Equipamentos</h3>' + bike
        + '<h3>Adote um pet</h3>' + pet
        + '<h3>Você tem</h3>' + (Object.entries(GIFTS).some(([k]) => st.items[k] > 0)
          ? Object.entries(GIFTS).filter(([k]) => st.items[k] > 0).map(([k, it]) => `<div class="row"><span class="ico">${it.icon}</span><div class="grow"><b>${it.name}</b></div><span class="pill">× ${st.items[k]}</span></div>`).join('')
          : '<div class="empty">Nenhum presente ainda.</div>');
    },
  },

  settings: {
    title: '⚙️ Configurações',
    render(g) {
      const st = g.state;
      const gfxPref = store.get('bv_gfx', 'auto');
      const sw = (on, act, arg) => `<button class="sw ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}" role="switch" aria-checked="${on}"></button>`;
      const rows = (icon, label, sub, on, act, arg) => `<div class="row"><span class="ico">${icon}</span><div class="grow"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</div>${sw(on, act, arg)}`;
      return `<div class="sect">
        <h3>📈 Gráficos</h3>
        <div class="gfx-grid">
          ${GFX.map(([id, name]) => `<button class="gfx-opt ${id === gfxPref ? 'on' : ''}" data-act="gfxset" data-arg="${id}"><b>${name}</b><small>${id === 'auto' ? 'Adapta ao aparelho' : id === 'high' ? 'Máximo de qualidade' : id === 'medium' ? 'Equilíbrio' : 'Leve, ideal para celular'}</small></button>`).join('')}
        </div>
        ${rows('🌗', 'Sombras', 'Sombras direcionais — pesam GPU em aparelhos mais fracos', st.settings.gfxShadows, 'tgl', 'gfxShadows')}
        ${rows('✨', 'Efeitos pós', 'Bloom, oclusão de ambiente e gradação — alto custo de fillrate', st.settings.gfxPost, 'tgl', 'gfxPost')}
        ${rows('☁️', 'Nuvens', 'Nuvens dinâmicas no céu', st.settings.gfxClouds, 'tgl', 'gfxClouds')}
        ${rows('🔆', 'Detalhe de sombra', 'Mapa de sombra mais nítido — mais memória de GPU', st.settings.gfxShadowDetail, 'tgl', 'gfxShadowDetail')}
      </div>
      <div class="sect">
        <h3>⚙️ Mecânicas</h3>
        <p class="note">Desligue sistemas para aliviar a carga de processamento e rodar melhor em dispositivos móveis.</p>
        ${rows('👥', 'Moradores da cidade', 'NPCs e sua IA — pathfinding e conversas', st.settings.npcs, 'tgl', 'npcs')}
        ${rows('🌐', 'Outros jogadores', 'Multiplayer em tempo real — sync de posições', st.settings.players, 'tgl', 'players')}
        ${rows('🌙', 'Ciclo dia/noite', 'Avanço do relógio e céu noturno', st.settings.dayNight, 'tgl', 'dayNight')}
        ${rows('🌧️', 'Clima', 'Mudanças de tempo e chuva', st.settings.weather, 'tgl', 'weather')}
        ${rows('🐾', 'Animal de estimação', 'Pet e suas animações', st.settings.pets, 'tgl', 'pets')}
        ${rows('🎉', 'Eventos de vida', 'Memórias, feriados e eventos aleatórios', st.settings.lifeEvents, 'tgl', 'lifeEvents')}
      </div>
      <div class="sect">
        <h3>🎵 Som</h3>
        ${rows('🔊', 'Efeitos sonoros', 'Efeitos de interação e ação', st.settings.sound, 'sound')}
        ${rows('🎵', 'Música ambiente', 'Trilha do bairro', st.settings.music, 'music')}
      </div>
      <div class="sect">
        <h3>🤖 Autonomia</h3>
        <div class="cats">${AUTONOMY.map((n, i) => `<button data-act="autonomy" data-arg="${i}" class="${st.autonomy === i ? 'on' : ''}">${n}</button>`).join('')}</div>
      </div>
      <div class="sect">
        <h3>💾 Conta</h3>
        <p class="note">Seu progresso fica salvo neste navegador. Não troque de navegador se quiser continuar de onde parou.</p>
        <button class="btn danger block" data-act="logout">Sair e trocar de morador</button>`;
    },
  },
};

export { ACTIONS, SOCIAL, actionBlock, isWorkTime };
