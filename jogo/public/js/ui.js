// Interface: HUD, menus de interação, painéis, bate-papo, avisos e modais.

import { NEEDS, SKILLS, CAREER, GIFTS, GOALS, JOBS, PlayerState } from './state.js';
import { CATALOG, CATEGORIES } from '/shared/catalog.js';
import { LOT_BY_ID } from '/shared/world.js';
import { ACTIONS, SOCIAL, actionBlock, isWorkTime } from './actions.js';
import { fmtMoney, fmtClock, WEEKDAYS, el, esc, clamp } from './util.js';
import { SKIN, HAIR_COLORS, SHIRTS, PANTS, HAIR_STYLES } from './render/character.js';

const $ = (id) => document.getElementById(id);

export function lookEditorHTML() {
  return `
    <div class="field"><span>Pele</span><div class="swatches" data-look="skin"></div></div>
    <div class="field"><span>Cabelo</span><div class="pills" data-look="hair"></div></div>
    <div class="field"><span>Cor do cabelo</span><div class="swatches" data-look="hairColor"></div></div>
    <div class="field"><span>Blusa</span><div class="swatches" data-look="shirt"></div></div>
    <div class="field"><span>Calça</span><div class="swatches" data-look="pants"></div></div>
    <label class="check"><input type="checkbox" data-look="glasses"> Usar óculos</label>`;
}

/** Preenche um editor de visual (usado na tela inicial e no modal). */
export function initLookEditor(root, look, onChange) {
  const groups = [
    ['skin', SKIN, 'sw'], ['hair', HAIR_STYLES, 'pill'], ['hairColor', HAIR_COLORS, 'sw'],
    ['shirt', SHIRTS, 'sw'], ['pants', PANTS, 'sw'],
  ];
  for (const [key, items, kind] of groups) {
    const box = root.querySelector(`[data-look="${key}"]`);
    if (!box) continue;
    box.innerHTML = '';
    items.forEach((c, i) => {
      const b = el('button');
      b.type = 'button';
      if (kind === 'sw') b.style.background = c; else b.textContent = c;
      if (i === look[key]) b.className = 'on';
      b.onclick = () => {
        look[key] = i;
        [...box.children].forEach((x, j) => x.classList.toggle('on', j === i));
        onChange();
      };
      box.appendChild(b);
    });
  }
  const chk = root.querySelector('[data-look="glasses"]');
  if (chk) {
    chk.checked = !!look.glasses;
    chk.onchange = () => { look.glasses = chk.checked; onChange(); };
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
    $('moodTip').textContent = low ? `Precisa de: ${NEEDS.find((n) => n.id === low).name}` : 'Humor';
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
      b.classList.toggle('active', (tool === 'build' && g.build.active) || (this.panel && this.panel === tool));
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
      </ul>
      <p>As barras no canto são suas <b>necessidades</b>. Se caírem a zero, você passa mal — e o cristal sobre a cabeça mostra seu humor.</p>
      <div class="actions"><button class="btn primary" data-r="1">Vamos lá!</button></div></div>`;
    m.classList.remove('hidden');
    m.onclick = (e) => { if (e.target.closest('[data-r]') || e.target === m) { m.classList.add('hidden'); m.onclick = null; } };
  }

  openLookEditor() {
    const g = this.game, m = $('modal');
    const tmp = { ...g.state.look };
    m.innerHTML = `<div class="modal-card"><h2>Mudar visual</h2>${lookEditorHTML()}<div class="actions"><button class="btn" data-r="0">Cancelar</button><button class="btn primary" data-r="1">Salvar</button></div></div>`;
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
      case 'look': this.openLookEditor(); break;
      case 'cat': this.cat = arg; this.refreshPanel(); break;
      case 'place': g.build.startPlacing(arg); break;
      case 'buy': g.buyGift(arg); this.refreshPanel(); break;
      case 'wave': g.enqueue('wave', { kind: 'actor', actor: g.actors.getPlayer(arg) }); this.closePanel(); break;
      case 'visit': g.visit(arg); this.closePanel(); break;
      case 'sound': st.settings.sound = !st.settings.sound; g.audio.setEnabled(st.settings.sound); g.audio.play('click'); this.refreshPanel(); break;
      case 'music': st.settings.music = !st.settings.music; g.audio.init(); g.audio.setMusic(st.settings.music); this.refreshPanel(); break;
      case 'logout': g.logout(); break;
      case 'center': g.centerCamera(); break;
      default: break;
    }
  }

  openShop() { this.openPanel('shop'); }
}

const meter = (v, cls = '') => `<div class="meter ${cls}"><i style="width:${clamp(v, 0, 100)}%"></i></div>`;

const PANELS = {
  profile: {
    title: '👤 Perfil',
    tabs: [['perfil', 'Perfil'], ['habilidades', 'Habilidades'], ['carreira', 'Carreira'], ['relacoes', 'Relações'], ['inventario', 'Presentes']],
    render(g, tab) {
      const st = g.state;
      if (tab === 'perfil') {
        const s = st.stats;
        return `<h3>${esc(st.name)}</h3>
          <div class="row"><span class="ico">${st.moodEmoji}</span><div class="grow"><b>${st.moodLabel}</b><small>Humor atual</small></div></div>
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
          <div style="margin-top:14px"><button class="btn block" data-act="look">👕 Mudar visual</button></div>`;
      }
      if (tab === 'habilidades') {
        return '<h3>Habilidades</h3>' + SKILLS.map((sk) => {
          const lv = st.skillLevel(sk.id);
          return `<div class="row"><span class="ico">${sk.icon}</span><div class="grow"><b>${sk.name}</b> <span class="pill">Nível ${lv}</span><small>${sk.desc}</small>${meter(st.skillProgress(sk.id) * 100)}</div></div>`;
        }).join('') + '<p style="margin-top:12px">As habilidades sobem praticando: cozinhando, conversando, trabalhando, malhando e pintando.</p>';
      }
      if (tab === 'carreira') {
        const lv = st.job.level, next = CAREER[lv + 1];
        return `<h3>Carreira</h3>
          <div class="row"><span class="ico">💼</span><div class="grow"><b>${st.career.title}</b><small>Salário: §${st.wage} por hora</small></div></div>
          <div class="row"><span class="ico">📈</span><div class="grow"><b>${next ? 'Próximo cargo: ' + next.title : 'Topo da carreira!'}</b><small>${next ? 'Continue trabalhando para ser promovido' : 'Você chegou ao topo'}</small>${meter(st.jobProgress() * 100, 'blue')}</div></div>
          <h3>Expediente</h3>
          <p>Segunda a sexta, das 9h às 17h. Clique em um posto de trabalho para trabalhar: quanto melhor o seu humor e mais a habilidade do lugar, maior o salário por hora.</p>
          ${Object.values(JOBS).map((j) => `<div class="row"><span class="ico">${j.icon}</span><div class="grow"><b>${j.name}</b><small>${SKILLS.find((k) => k.id === j.skill).name} · salário ×${String(j.mult).replace('.', ',')}</small></div></div>`).join('')}
          <p>Fora do expediente, dá para trabalhar em casa (metade do salário).</p>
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
      // inventário
      const has = Object.entries(GIFTS).filter(([k]) => st.items[k] > 0);
      return '<h3>Presentes</h3>' + (has.length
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

  shop: {
    title: '🛍️ Loja de presentes',
    render(g) {
      const st = g.state;
      return `<p>Compre presentes e entregue a alguém para aumentar a amizade e o romance. <b>${fmtMoney(st.money)}</b></p>`
        + Object.entries(GIFTS).map(([k, it]) => `<div class="shop-item"><span class="ic">${it.icon}</span><div class="grow"><b>${it.name}</b><small>+${it.friend} amizade${it.romance ? ' · +' + it.romance + ' romance' : ''}${k === 'ring' ? ' · necessário para casar' : ''}</small></div>
          <button class="btn small ${it.price > st.money ? '' : 'gold'}" data-act="buy" data-arg="${k}" ${it.price > st.money ? 'disabled' : ''}>§${it.price}</button></div>`).join('')
        + '<h3>Você tem</h3>' + (Object.entries(GIFTS).some(([k]) => st.items[k] > 0)
          ? Object.entries(GIFTS).filter(([k]) => st.items[k] > 0).map(([k, it]) => `<div class="row"><span class="ico">${it.icon}</span><div class="grow"><b>${it.name}</b></div><span class="pill">× ${st.items[k]}</span></div>`).join('')
          : '<div class="empty">Nenhum presente ainda.</div>');
    },
  },

  settings: {
    title: '⚙️ Configurações',
    render(g) {
      const st = g.state;
      return `<div class="row"><span class="ico">🔊</span><div class="grow"><b>Efeitos sonoros</b></div><button class="btn small ${st.settings.sound ? 'primary' : ''}" data-act="sound">${st.settings.sound ? 'Ligado' : 'Desligado'}</button></div>
        <div class="row"><span class="ico">🎵</span><div class="grow"><b>Música ambiente</b></div><button class="btn small ${st.settings.music ? 'primary' : ''}" data-act="music">${st.settings.music ? 'Ligada' : 'Desligada'}</button></div>
        <h3>Autonomia</h3>
        <div class="cats">${AUTONOMY.map((n, i) => `<button data-act="autonomy" data-arg="${i}" class="${st.autonomy === i ? 'on' : ''}">${n}</button>`).join('')}</div>
        <h3>Conta</h3>
        <p>Seu progresso fica salvo neste navegador. Não troque de navegador se quiser continuar de onde parou.</p>
        <button class="btn danger block" data-act="logout">Sair e trocar de morador</button>`;
    },
  },
};

export { ACTIONS, SOCIAL, actionBlock, isWorkTime };
