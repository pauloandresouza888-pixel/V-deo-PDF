// Porto Lumina — orquestração do jogo (cliente).

import * as THREE from 'three';
import { Stage } from './render/stage.js';
import { WorldView } from './world.js';
import { Actors, LocalPlayer, setNpcRange } from './actors.js';
import { PlayerState, NEEDS, GIFTS, GOALS, jobOf, BIKE, PET_KINDS, taxiFare, ASPIRATIONS, EMOTIONS, EMOTION_BY_ID, PERK_BONUS, MEMORY_KINDS, SKILL_NAMES } from './state.js';
import { Net } from './net.js';
import { Overlay } from './overlay.js';
import { UI } from './ui.js';
import { BuildMode } from './build.js';
import { Input } from './input.js';
import { Action, ActionRunner, ACTIONS, SOCIAL, applySocial, isWorkTime, actionBlock, relIdOf, partnerNear } from './actions.js';
import { audio } from './audio.js';
import { applyNight, updateMovie, updateTV, updateShowerWaters } from './render/furniture.js';
import { Avatar } from './render/character.js';
import { CATALOG } from '/shared/catalog.js';
import { LOT_BY_ID, HOUSE_IDS, defaultHouseFurniture, W, H, PREVIEW_SPOT, findLotAt, ISLAND_BY_ID, LOTS, CITY_NAME, K } from '/shared/world.js';
import { weatherAt, WEATHERS } from '/shared/weather.js';
import { Pet } from './pet.js';
import { NPCS } from '/shared/npcs.js';
import { setAvatarDetail, setAvatarBudget, avatarModel, NPC_AVATARS } from './render/avatars.js';
import { pick, store, clamp, WEEKDAYS, isMobile } from './util.js';

const TIME_RATE = 2; // minutos de jogo por segundo real
const EMOTES = {
  wave: ['wave', '👋'], dance: ['dance', '💃'], cheer: ['cheer', '🎉'],
  love: ['love', '❤️'], sad: ['sad', '😢'], angry: ['angry', '😠'],
};
const INVITE_TEXT = {
  hug: 'te dar um abraço', flirt: 'paquerar você', kiss: 'te beijar',
  date: 'sair com você', askOut: 'namorar com você', propose: 'casar com você',
};
const _v = new THREE.Vector3();

export class Game {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    this.state = new PlayerState();
    this.audio = audio;
    this.overlay = new Overlay(this);
    this.fx = this.overlay;     // apelidos usados pelas ações e pelo modo de construção
    this.labels = this.overlay;
    this.actors = new Actors(this);
    this.world = new WorldView(this.stage);
    this.runner = new ActionRunner(this);
    this.net = new Net();
    this.ui = new UI(this);
    this.build = new BuildMode(this);
    this.input = new Input(this);
    this.clock = { gameTime: 10.5 * 60, day: 1, weekday: 0, hour: 10, minute: 30 };
    this.started = false;
    this.uid = null; this.lotId = null; this.player = null; this.preview = null; this.island = 'paraiso';
    this.mobile = isMobile();
    this.streamT = 0;
    this.socialLock = null; this.faint = null; this.hungerZero = 0;
    this.lastDay = 1; this.reminded = -1; this.shiftEnd = -1;
    this.pet = null; this.petWarn = -1;
    this.weather = 'sun'; this.indoors = false; this.rainT = 0;
    this.netT = 0; this.saveT = 0; this.goalT = 0; this.errT = 0;
    this.last = performance.now();
    this.onStarted = null;
    this.THREE = THREE;

    this.frames = 0; this.errN = 0; this.ready = false; this.frozen = false;
    this.onFatal = null;
  }

  /**
   * Prepara o mundo em etapas (a tela de carregamento mostra o progresso entre elas) e liga o laço
   * principal. Chamar uma única vez, logo depois do construtor.
   */
  async init(progress = async () => {}) {
    // Dispositivos móveis: memória da GPU limitada — menos modelos na memória, texturas pequenas
    // e vizinhos carregados só quando se aproximam (sem pré-carregar a ilha toda).
    if (isMobile()) {
      setAvatarDetail('low');
      setAvatarBudget(4);            // celular: menos modelos de avatar na memória da GPU
      setNpcRange(80);
      // Celular: qualidade alta (4+) desliga pós-processamento e sombras (os dois maiores
      // consumidores de fillrate/memória que derrubam a GPU do iPhone). Mantemos pelo menos 4.
      this.stage.applyQuality(Math.max(this.stage.q, 4));
      this.stage.noPost = true;      // no celular: pós-processamento desligado em qualquer nível
    } else {
      setAvatarDetail(this.stage.q <= 1 ? 'high' : this.stage.q <= 3 ? 'medium' : 'low');
    }
    await progress(0.3, 'Construindo as ilhas…');
    // Celular: monta só a ilha atual (o mundo completo tem milhões de triângulos e estoura a memória da GPU)
    const lotFurniture = Object.fromEntries(HOUSE_IDS.map((id) => [id, defaultHouseFurniture(id)]));
    this.world.build(lotFurniture, this.mobile ? this.island : null);
    this.stage.setLamps(this.world.lampSpots());
    await progress(0.62, 'Acordando os vizinhos…');
    for (const def of NPCS) this.actors.addNpc(def);
    await progress(0.8, 'Ligando os semáforos…');
    this._bindState();
    this._bindNet();
    window.addEventListener('pagehide', () => this._flush());
    window.addEventListener('beforeunload', () => this._flush());
    this._loop = this._loop.bind(this);
    this.last = performance.now();
    requestAnimationFrame(this._loop);
    this.ready = true;
    await progress(0.9, 'Aquecendo os motores…');
    await this.firstFrames(2, 25000);
  }

  /** Resolve depois de n quadros desenhados (ou depois do tempo limite, para a abertura nunca travar). */
  firstFrames(n = 2, limit = 25000) {
    const f0 = this.frames, t0 = performance.now();
    return new Promise((res) => {
      const tick = () => (this.frames >= f0 + n || performance.now() - t0 > limit ? res() : setTimeout(tick, 60));
      tick();
    });
  }

  // ───────────────────────── Tela inicial
  setPreview(look, islandId) {
    if (!this.preview) {
      this.preview = new Avatar(look, { gem: false });      // na tela inicial o nome fica no lugar do cristal
      this.stage.scene.add(this.preview.root);
    } else this.preview.setLook(look);
    const isl = ISLAND_BY_ID[islandId] || ISLAND_BY_ID.paraiso;
    if (isl.id !== this._warmIsland) { this._warmIsland = isl.id; this._warm(isl.id); }
    const sp = isl.preview || PREVIEW_SPOT;
    this.previewIsland = isl.id;
    // Em telas largas o personagem fica à direita do menu; em telas em pé, no alto (acima da folha do menu)
    const wide = window.innerWidth >= 760;
    const rig = this.stage.rig;
    this.preview.root.position.set(sp.x, 0, sp.z);
    rig.orbitDist = wide ? 6.6 : 10;
    rig.orbitPitch = wide ? 0.3 : 0.6;
    rig.orbitLook = wide ? 1.05 : 0;
    rig.setOrbit(sp.x, sp.z, wide ? { x: -1.25, z: 0 } : { x: 0, z: -5 }, !this._previewed);
    this._previewed = true;
  }

  /** Baixa em segundo plano, um por vez, os modelos dos vizinhos da ilha (para entrar no jogo sem espera). */
  async _warm(islandId) {
    if (isMobile()) return;                 // no celular: carrega por demanda, sem pré-carregar a ilha
    const gen = (this._warmGen = (this._warmGen || 0) + 1);
    await new Promise((r) => setTimeout(r, 1500));
    for (const id of new Set(NPCS.filter((d) => d.island === islandId).map((d) => NPC_AVATARS[d.id]).filter(Boolean))) {
      if (gen !== this._warmGen || this.started) return;
      try { await avatarModel(id); } catch (e) { /* tenta de novo ao entrar */ }
      await new Promise((r) => setTimeout(r, 90));
    }
  }

  /** Conecta ao servidor e entra no bairro. */
  start({ name, look, token, island, move }) {
    this.net.connect({ token: token || null, name, look, island: island || null, move: !!move });
    clearTimeout(this._startTimer);
    this._startTimer = setTimeout(() => {
      if (this.started) return;
      const l = document.getElementById('loading');
      l.querySelector('span').textContent = 'Não foi possível conectar ao servidor. Verifique a conexão e tente de novo.';
      l.querySelector('.spinner').style.display = 'none';
      l.querySelector('button').classList.remove('hidden');
    }, 9000);
  }

  /** Desiste da conexão e devolve o controle para o menu inicial. */
  cancelStart() {
    clearTimeout(this._startTimer);
    this.net.close();
    const l = document.getElementById('loading');
    l.querySelector('span').textContent = 'Carregando o bairro…';
    l.querySelector('.spinner').style.display = '';
    l.querySelector('button').classList.add('hidden');
  }

  // ───────────────────────── Estado
  _bindState() {
    const st = this.state, ui = this.ui;
    st.on('money', (n) => { if (this.started && Math.abs(n) >= 1) ui.toast(n > 0 ? `+§${Math.round(n)}` : `−§${Math.abs(Math.round(n))}`, n > 0 ? '💰' : '💸', n > 0 ? 'gold' : ''); });
    st.on('skill', ({ id, level }) => {
      const names = { cooking: 'Culinária', charisma: 'Carisma', logic: 'Lógica', fitness: 'Fitness', creativity: 'Criatividade' };
      ui.toast(`${names[id]} subiu para o nível ${level}!`, '⭐', 'gold');
      audio.play('levelup');
      st.remember(`${names[id]}: nível ${level}`, 'levelup');
      if (this.player) this.overlay.confetti(this.player.x, this.player.z);
    });
    st.on('promotion', (c) => {
      ui.toast(`Promoção! Agora você é ${c.title} (§${c.wage}/h).`, '📈', 'gold');
      audio.play('levelup');
      st.addMoney(100 * st.job.level);
      st.remember(`Promocionado a ${c.title}`, 'promotion');
      st.addRep(1.5);
      if (this.player) this.overlay.confetti(this.player.x, this.player.z);
    });
    st.on('rep', ({ level }) => {
      ui.toast(`Sua reputação subiu: ${level.icon} ${level.name}!`, '🌟', 'gold');
      st.remember(`Reputação: ${level.name}`, 'reputation');
      if (this.player) this.overlay.confetti(this.player.x, this.player.z);
    });
    st.on('aspiration', ({ id, tiers }) => {
      for (const t of tiers) {
        ui.toast(`Aspiração: ${t.aspiration.name} — ${t.tier.label} (+§${t.tier.reward})`, '🎖️', 'gold');
        st.addMoney(t.tier.reward);
        st.remember(`${t.tier.label} (${t.aspiration.name})`, 'aspiration');
      }
      audio.play('levelup');
      if (this.player && tiers.length) this.overlay.confetti(this.player.x, this.player.z);
    });
    st.on('birthday', ({ age, gift }) => {
      ui.toast(`🎂 Feliz aniversário! Você completou ${age} anos (+§${gift}).`, '🎂', 'gold');
      audio.play('levelup');
      if (this.player) this.overlay.confetti(this.player.x, this.player.z);
    });
    st.on('message', ({ from, text, icon }) => {
      st._unread = (st._unread || 0) + 1;
      ui.toast(`${icon} ${from}: ${text}`, icon, '');
      audio.play('notify');
    });
  }

  // ───────────────────────── Rede
  _bindNet() {
    const n = this.net, ui = this.ui;
    n.on('init', (m) => this._onInit(m));
    n.on('join', (m) => {
      if (!this.started) return;
      const p = m.player;
      this.actors.addPlayer(p.uid, p.name, p.look, p.lot, p.x, p.z, p.yaw);
      ui.sys(`${p.name} entrou no bairro.`);
      ui.toast(`${p.name} chegou ao bairro!`, '👋');
      audio.play('notify');
    });
    n.on('leave', (m) => {
      const a = this.actors.getPlayer(m.uid);
      if (!a) return;
      ui.sys(`${a.name} saiu.`);
      this.actors.removePlayer(m.uid);
    });
    n.on('movehome', (m) => {
      if (!this.started || !m.ok) return;
      this._applyMoveHome(m);
    });
    n.on('ps', (m) => {
      if (!this.started) return;
      for (const [uid, x, z, yaw, pose, mood] of m.l) {
        const a = this.actors.getPlayer(uid);
        if (a) { a.net(x, z, yaw, pose); a.avatar.setMood(mood); }
      }
    });
    n.on('ns', (m) => {
      if (!this.started) return;
      for (const [id, x, z, yaw, pose, vis] of m.l) this.actors.setNpc(id, x, z, yaw, pose, vis);
    });
    n.on('time', (m) => {
      const diff = m.time - this.clock.gameTime;
      this.clock.gameTime += Math.abs(diff) > 30 ? diff : diff * 0.2;
    });
    n.on('chat', (m) => {
      if (!this.started) return;
      const mine = m.uid === this.uid;
      ui.addChat(mine ? 'Você' : m.name, m.text, mine ? 'me' : '');
      const a = mine ? this.player : this.actors.getPlayer(m.uid);
      if (a) this.overlay.say(a, m.text);
      if (!mine) audio.play('chat');
    });
    n.on('emote', (m) => {
      if (!this.started) return;
      const a = this.actors.getPlayer(m.uid);
      if (!a) return;
      const p = this.player;
      if (m.kind === 'music') {
        if (Math.hypot(a.x - p.x, a.z - p.z) < 14 * K) { this.state.addNeed('fun', 8); this.overlay.emoji(a.x, a.z, '🎵'); }
        return;
      }
      if (m.kind === 'react') {
        this.overlay.say(a, pick(['Oi!', 'Olá!', '😄', 'Oi, tudo bem?', 'Que bom te ver!']));
        this.state.addNeed('social', 5);
        this.state.addRel('p:' + a.uid, a.name, { friend: 2 });
        // se estiver parado, responde ao gesto (abraço, beijo, conversa…)
        const def = SOCIAL[m.act];
        if (def && m.to === this.uid && !this.runner.current && !this.runner.queue.length && !this.faint) {
          p.targetYaw = Math.atan2(a.x - p.x, a.z - p.z);
          p.playEmote(def.pose || 'wave', 2.6);
        }
        return;
      }
      const e = EMOTES[m.kind];
      if (e) { a.playEmote(e[0], 3.2); this.overlay.emoji(a.x, a.z, e[1]); }
    });
    n.on('invite', (m) => this._onInvite(m));
    n.on('invReply', (m) => {
      const a = this.runner.current;
      if (a && a.social) a.onReply(m.ok);
    });
    n.on('lot', (m) => {
      if (!this.started) return;
      if (m.lotId === this.lotId && this.build.active) ui.toast('Outro morador alterou os móveis da casa!', '🏗️');
      this.world.setLotFurniture(m.lotId, m.furniture);
      this.build.onLotChanged();
    });
    n.on('loot', (m) => {
      if (!m.loot || m.loot.island !== this.island) return;
      this.world.setLoot(m.loot);
      if (this.started) { ui.toast('Uma caixa-surpresa apareceu na ilha!', '🎁', 'gold'); audio.play('notify'); }
    });
    n.on('lootGone', (m) => { if (!m || m.island === this.island) this.world.clearLoot(); });
    n.on('lootWon', (m) => this._onLootWon(m.prize));
    n.on('profile', (m) => {
      const a = this.actors.getPlayer(m.uid);
      if (a) { a.name = m.name; a.setLook(m.look); this.overlay.setName(a, m.name); }
    });
    n.on('kick', (m) => { ui.toast(m.reason || 'Sessão encerrada.', '⚠️', 'bad'); n.manualClose = true; });
    n.on('close', () => { if (this.started) ui.toast('Conexão perdida. Reconectando…', '📡', 'bad'); });
    n.on('open', () => { if (this.started) ui.toast('Reconectado!', '✅', 'good'); });
  }

  _onInit(m) {
    const first = !this.started;
    const st = this.state;
    this.uid = m.uid; this.lotId = m.lotId;
    this.island = LOT_BY_ID[m.lotId] ? LOT_BY_ID[m.lotId].island : 'paraiso';
    this.islands = m.islands || null;
    store.set('bv_token', m.token);
    if (first) { const pr = store.get('bv_profile', null); if (pr && pr.name) store.set('bv_profile', { ...pr, island: this.island }); }
    const hadSave = m.state && Object.keys(m.state).length > 0;
    if (hadSave) st.load(m.state); else st.reset();
    st.name = m.name; st.look = m.look;
    // Casa atual é considerada "sua" (adquirida) no início
    if (m.lotId && !st.homes.includes(m.lotId)) st.homes.push(m.lotId);
    st.homeId = m.lotId || st.homeId;
    st.lastBillDay = Math.max(st.lastBillDay || 1, this.clock.day);
    if (st.stats.workDay !== this.clock.day) { st.stats.workDay = this.clock.day; st.stats.workHoursToday = 0; }
    const snd = store.get('bv_sound', null);          // preferência escolhida no menu inicial
    if (snd !== null) st.settings.sound = !!snd;
    audio.setEnabled(st.settings.sound !== false);

    for (const id of Object.keys(m.lots)) {
      if (this.mobile) this.world.defineFurniture(id, m.lots[id]);      // celular: monta por streaming
      else this.world.setLotFurniture(id, m.lots[id], false);
    }
    this.world.rebuildGrid();
    for (const uid of [...this.actors.players.keys()]) this.actors.removePlayer(uid);
    for (const p of m.players) this.actors.addPlayer(p.uid, p.name, p.look, p.lot, p.x, p.z, p.yaw);
    for (const [id, x, z, yaw, pose, vis] of m.npcs) this.actors.setNpc(id, x, z, yaw, pose, vis);
    this.world.setLoot(m.loot && (!m.loot.island || m.loot.island === this.island) ? m.loot : null);
    this.clock.gameTime = m.time;
    this._syncClock();

    if (first) {
      const lot = LOT_BY_ID[m.lotId];
      this.player = new LocalPlayer(this, st.look, st.name);
      this.player.x = lot.door.x; this.player.z = lot.door.z;
      this.player.yaw = this.player.targetYaw = lot.face === 'S' ? 0 : Math.PI;
      this.overlay.attach(this.player, 'me', '');
      if (this.preview) this.preview.root.visible = false;
      this.stage.rig.setGame(this.player.x, this.player.z, { dist: 22, pitch: 0.86, yaw: 0 });
      this.stage.rig.follow = this.player;
      this.started = true;
      if (this.mobile) this.world.streamFurniture(this.player.x, this.player.z);  // monta a mobília do entorno
      this.lastDay = this.clock.day;
      document.getElementById('start').classList.add('hidden');
      document.getElementById('loading').classList.add('hidden');
      this.ui.show();
      this._syncPet();
      this.applySettings();   // aplica gráficos e toggles de mecânica no jogo em curso
      const isl = ISLAND_BY_ID[this.island];
      this.ui.sys(`Bem-vindo a ${isl ? isl.name : CITY_NAME}! Clique no chão para andar e nos objetos para interagir.`);
      if (st.settings.music) audio.setMusic(true);
      if (!st.tutorial.help) {
        st.tutorial.help = true;
        setTimeout(() => this.ui.showHelp(), 900);
      }
      if (this.onStarted) this.onStarted();
    } else {
      this.player.setLook(st.look);
    }
  }

  _flush() {
    if (!this.started) return;
    this.net.send({ t: 'save', state: this.state.toJSON() });
    if (this.build.active) this.build._push();
  }

  // ───────────────────────── Laço principal
  _loop(now) {
    requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt <= 0) return;
    if (dt > 0.1) dt = 0.1;
    try {
      this.update(dt);
      if (!this.frozen) this.stage.render();      // "frozen" é usado nas capturas de tela
      this.frames++;
      this.errN = 0;
    } catch (e) {
      console.error(e);
      this.errN++;
      this.errT -= dt;
      if (this.errT <= 0) { this.errT = 8; if (this.started) this.ui.toast('Ocorreu um erro interno. Se o jogo travar, recarregue a página.', '⚠️', 'bad'); }
      // Erros seguidos em todos os quadros: o jogo não tem como continuar sozinho
      if (this.errN >= 20 && this.onFatal) { const f = this.onFatal; this.onFatal = null; f(e); }
    }
  }

  _syncClock() {
    const c = this.clock;
    c.day = Math.floor(c.gameTime / 1440) + 1;
    c.weekday = (c.day - 1) % 7;
    const m = ((c.gameTime % 1440) + 1440) % 1440;
    c.hour = Math.floor(m / 60);
    c.minute = Math.floor(m % 60);
  }

  update(dt) {
    const st = this.state;
    // Mecânicas desligadas: o jogador pôde desativar sistemas para rodar melhor em dispositivos móveis.
    if (!st.settings.dayNight) {
      // Céu congelado no dia (sem avanço do relógio e sem ciclo dia/noite).
      this.clock.gameTime = this._frozenTime ?? this.clock.gameTime;
      this._frozenTime = this.clock.gameTime;
    } else {
      this.clock.gameTime += dt * TIME_RATE;
      this._frozenTime = this.clock.gameTime;
    }
    this._syncClock();
    const wk = st.settings.weather ? weatherAt(this.clock.gameTime) : 'sun';
    if (wk !== this.weather) {
      this.weather = wk;
      this.stage.setWeather(wk);
      if (this.started && st.settings.weather) this.ui.toast(wk === 'rain' ? 'Começou a chover!' : wk === 'cloud' ? 'O céu ficou nublado.' : 'O sol voltou!', WEATHERS[wk].icon);
    }
    this.stage.setHour(this.clock.hour + this.clock.minute / 60);
    applyNight(this.stage.night);
    updateMovie(performance.now() / 1000);
    updateTV(performance.now() / 1000);
    updateShowerWaters(dt);

    if (this.started) {
      const st = this.state, p = this.player;
      st.tickNeeds(dt * TIME_RATE, this.runner.asleep);
      // Emosião atualiza junto das necessidades; reputação acompanha o humor.
      st.tickEmotion(dt * TIME_RATE);
      this._reputation(dt);
      if (st.settings.lifeEvents) {
        this._applyHoliday(dt);
        this._lifeEvents(dt);
        this._messages(dt);
      }
      this._needs(dt);
      this.runner.update(dt);
      if (this.socialLock) this._updateSocialLock();
      p.update(dt);
      if (this.mobile) {  // streaming de mobília: monta/descarta conforme o jogador se move
        this.streamT -= dt;
        if (this.streamT <= 0) { this.streamT = 2; this.world.streamFurniture(p.x, p.z); }
      }
      p.avatar.setMood(st.mood);
      this._daily();
      this.netT += dt;
      if (this.netT >= 0.1) {
        this.netT = 0;
        this.net.send({ t: 'p', x: p.x, z: p.z, yaw: p.yaw, pose: p.currentPose, mood: st.mood });
      }
      this.saveT += dt;
      if (this.saveT >= 5) { this.saveT = 0; this.net.send({ t: 'save', state: st.toJSON() }); }
      this.goalT += dt;
      if (this.goalT >= 1) { this.goalT = 0; this._checkGoals(); }
      this._tickPet(dt);
      const sh = findLotAt(p.x, p.z), shell = sh && sh.shell;
      this.indoors = !!(shell && p.x >= shell.x0 && p.x <= shell.x1 + 1 && p.z >= shell.z0 && p.z <= shell.z1 + 1);
      // Dentro de casa a câmera se aproxima; ao sair, volta à distância anterior
      if (this.indoors !== this._wasIndoors) {
        this._wasIndoors = this.indoors;
        const rig = this.stage.rig;
        if (this.indoors) { this._distOut = rig.goalDist; if (rig.goalDist > 17) rig.goalDist = 16; }
        else if (this._distOut) { rig.goalDist = this._distOut; this._distOut = 0; }
      }
      this.rainT += dt;
      if (this.rainT >= 0.3) { this.rainT = 0; audio.setRain(this.stage.wet, this.indoors); }
    } else if (this.preview) {
      this.preview.root.rotation.y = Math.sin(performance.now() / 2500) * 0.25;
      this.preview.update(dt, 'idle');
    }

    // Atualiza atores: NPCs e outros jogadores só se as mecânicas estiverem ligadas.
    if (st.settings.npcs) for (const a of this.actors.npcs.values()) { if (a.visible) a.update(dt); }
    if (st.settings.players) for (const a of this.actors.players.values()) a.update(dt);
    if (st.settings.pets && this.pet) this.pet.update(dt);
    this.world.focus = this.player;
    this.world.update(dt, this.stage.rig.yaw, this.clock.gameTime / 60);
    this.input.update(dt);
    this.stage.update(dt);
    this.overlay.update(dt);
    this.ui.update(dt);
  }

  _checkGoals() {
    const done = this.state.checkGoals({ furnitureCount: this.lotId ? this.world.inLot(this.lotId).length : 0 });
    for (const gl of done) {
      this.ui.toast(`Meta concluída: ${gl.text} (+§${gl.reward})`, '🎯', 'gold');
      audio.play('success');
      this.state.remember(gl.text, 'goal');
      this.overlay.confetti(this.player.x, this.player.z);
    }
    // Aspirações: verifica periodicamente (já que dependem de stats acumuladas).
    const aspir = this.state.checkAllAspirations();
    if (Object.keys(aspir).length) this.ui.refreshPanel();
    if (done.length) this.ui.refreshPanel();
  }

  // ───────────────────────── Reputação
  /** A reputação acompanha o humor e as necessidades críticas (quando tratadas). */
  _reputation(dt) {
    const st = this.state;
    const m = st.mood;
    // humor alto levanta a reputação, humor baixo a derruba (lentamente)
    const rate = (m - 0.5) * 0.004;     // pontos por minuto de jogo
    const before = st.reputation;
    st.reputation = Math.max(0, Math.min(100, st.reputation + rate * dt * TIME_RATE));
    // necessidades muito baixas prejudicam a imagem (baixa reputação)
    for (const n of NEEDS) {
      if (st.needs[n.id] < 12) st.reputation = Math.max(0, st.reputation - 0.02 * dt * TIME_RATE);
    }
  }

  // ───────────────────────── Feriados e eventos de vida
  /** Aplica os bônus do feriado do dia (necessidades, reputação). */
  _applyHoliday(dt) {
    const st = this.state, hol = st.todaysHoliday();
    if (!hol) return;
    const gm = dt * TIME_RATE;
    if (hol.mod.energy) st.addNeed('energy', 0.06 * gm * (1 + hol.mod.energy));
    if (hol.mod.fun) st.addNeed('fun', 0.05 * gm * hol.mod.fun);
    if (hol.mod.social) st.addNeed('social', 0.05 * gm * hol.mod.social);
    if (hol.mod.rep) st.addRep(0.02 * gm * (1 + hol.mod.rep));
  }

  /** Disparo periódico de eventos de vida aleatórios (espaçado, com chance). */
  _lifeEvents(dt) {
    const st = this.state;
    if (st.stats.lifeEventsToday >= 3) return;
    this.lifeT = (this.lifeT || 0) + dt * TIME_RATE;
    if (this.lifeT < 24) return;             // a cada ~24 min de jogo, checa
    this.lifeT = 0;
    if (Math.random() < 0.55) {
      const ev = st.rollLifeEvent();
      if (ev) {
        st.stats.lifeEventsToday++;
        this.ui.toast(`${ev.icon} ${ev.text}`, ev.icon, ev.money && ev.money[0] > 0 ? 'gold' : '');
        audio.play(ev.money && ev.money[0] > 0 ? 'coin' : 'notify');
      }
    }
  }

  /** Mensagens do telefone: moradores mandam mensagens ocasionalmente. */
  _messages(dt) {
    const st = this.state;
    this.msgT = (this.msgT || 0) + dt * TIME_RATE;
    if (this.msgT < 90) return;              // a cada ~90 min de jogo, checa
    this.msgT = 0;
    if (st.messages.length > 35) return;    // não sobrecarregar
    // fonte: um NPC por perto ou um conhecido com alguma relação
    const senders = [];
    const p = this.player;
    for (const a of this.actors.npcs) {
      if (a.visible !== false && !a.gone && Math.hypot(a.x - p.x, a.z - p.z) < 120 * K) senders.push(a);
    }
    for (const [id, r] of Object.entries(st.rels)) {
      if (r.friend > 10) { const uid = id.slice(2); const a = id.startsWith('npc:') ? this.actors.getNpc(uid) : this.actors.getPlayer(uid); if (a && a.visible !== false) senders.push(a); }
    }
    if (!senders.length || Math.random() > 0.5) return;
    const a = pick(senders);
    const lines = {
      chat: ['E aí, tudo bem?', 'Que bom te ver por aqui!', 'Vem conversar um pouco?'],
      compliment: ['Você está batendo recordes!', 'Sua fama cresce a cada dia.'],
      invite: ['Temos um plano hoje, vem?', 'Vamos tomar um café?'],
      gift: ['Posso lhe dar algo?', 'Trouxe um presentinho pra você.'],
    };
    const kind = pick(Object.keys(lines));
    st.addMessage(a.name, pick(lines[kind]), a.isNpc ? '🧑' : '👤');
  }

  // ───────────────────────── Necessidades críticas
  _needs(dt) {
    const st = this.state, n = st.needs, p = this.player;
    if (this.faint) {
      this.faint.t -= dt;
      if (this.faint.t <= 0) {
        const k = this.faint.kind;
        this.faint = null;
        this.runner.paused = false;
        p.setPose('idle');
        if (k === 'energy') { n.energy = 22; this.ui.toast('Você desmaiou de sono e acordou no chão.', '😵', 'bad'); }
        else { n.hunger = 20; st.addMoney(-25); this.ui.toast('Você desmaiou de fome. Despesas médicas: −§25', '🏥', 'bad'); }
      }
      return;
    }
    if (n.bladder <= 0) {
      n.bladder = 45;
      st.addNeed('hygiene', -50); st.addNeed('fun', -25); st.addNeed('social', -15);
      this.overlay.emoji(p.x, p.z, '💦');
      this.ui.toast('Ops! Você não aguentou e se molhou…', '😳', 'bad');
      audio.play('fail');
    }
    if (n.energy <= 0) this._faint('energy');
    else if (n.hunger <= 0) {
      this.hungerZero += dt;
      if (this.hungerZero > 10) { this.hungerZero = 0; this._faint('hunger'); }
    } else this.hungerZero = 0;
  }

  _faint(kind) {
    if (this.faint) return;
    this.dismount(true);
    this.runner.clear();
    this.runner.paused = true;
    this.player.stop();
    this.player.setPose('faint');
    this.faint = { kind, t: 6 };
    this.overlay.emoji(this.player.x, this.player.z, '💫');
    audio.play('fail');
  }

  // ───────────────────────── Eventos do dia
  _daily() {
    const c = this.clock, st = this.state;
    st.setCurDay(c.day);
    if (c.day !== this.lastDay) {
      this.lastDay = c.day;
      st.stats.workHoursToday = 0;
      st.stats.workDay = c.day;
      st.stats.lifeEventsToday = 0;
      this.ui.toast(`${WEEKDAYS[c.weekday]} — Dia ${c.day}`, '📅');
      if (st.lastBillDay < c.day) {
        const bill = 40 + Math.round(this._furnitureValue() * 0.02);
        st.lastBillDay = c.day;
        st.addMoney(-bill);
        this.ui.toast(`Contas da casa: −§${bill}${st.money < 0 ? '. Você ficou no vermelho!' : ''}`, '🧾', st.money < 0 ? 'bad' : '');
      }
    }
    // Feriado do dia: aviso único por dia
    const hol = st.todaysHoliday();
    if (hol && this._lastHoliday !== c.day) {
      this._lastHoliday = c.day;
      this.ui.toast(`${hol.icon} ${hol.name}! ${hol.desc}`, hol.icon, 'gold');
      audio.play('notify');
    }
    // Aniversário do personagem
    if (st.isBirthday(c.day) && this._lastBirthday !== c.day) {
      this._lastBirthday = c.day;
      const b = st.celebrateBirthday(c.day);
    }
    if (c.weekday < 5) {
      if (c.hour === 8 && c.minute >= 45 && this.reminded !== c.day) {
        this.reminded = c.day;
        this.ui.toast('Hora de ir trabalhar! O expediente começa às 9h.', '💼');
        audio.play('notify');
      }
      if (c.hour === 17 && this.shiftEnd !== c.day) {
        this.shiftEnd = c.day;
        this.ui.toast('Expediente encerrado!', '🏠');
      }
    }
  }

  _furnitureValue() {
    if (!this.lotId) return 0;
    let v = 0;
    for (const f of this.world.lotFurniture[this.lotId] || []) v += (CATALOG[f.type] ? CATALOG[f.type].price : 0);
    return v;
  }

  // ───────────────────────── Interação
  enqueue(id, target, opts) {
    return this.runner.add(new Action(this, id, target, opts));
  }

  click(x, y) {
    if (!this.started || this.faint) return;
    if (this.build.active) { this.build.click(x, y); return; }
    const rig = this.stage.rig;
    const ray = rig.ray(x, y);
    const a = this.actors.pick(ray);
    const f = this.world.pick(ray);
    const pt = this.pet ? this.pet.pick(ray) : null;
    if (pt && (!a || pt.dist < a.dist) && (!f || pt.dist < f.dist)) { this._petMenu(x, y); return; }
    if (a && (!f || a.dist < f.dist)) { this._actorMenu(a.actor, x, y); return; }
    if (f) {
      if (f.loot) { this._lootClick(); return; }
      this._furnitureMenu(f.inst, x, y);
      return;
    }
    const gp = rig.groundPoint(x, y);
    if (gp) {
      this.enqueue('walk', { kind: 'point', x: clamp(gp.x, 1.5, W - 1.5), z: clamp(gp.z, 1.5, H - 1.5) });
      rig.follow = this.player;
    }
  }

  rightClick() {
    if (!this.started) return;
    if (this.build.placing) { this.build._cancelPlacing(); return; }
    if (this.runner.busy) { this.runner.clear(); this.ui.toast('Ações canceladas.', '✋'); }
  }

  escape() {
    if (!document.getElementById('menu').classList.contains('hidden')) { this.ui.closeMenu(); return; }
    if (this.build.placing) { this.build._cancelPlacing(); return; }
    if (this.build.active) { this.build.exit(); return; }
    if (this.ui.panel) { this.ui.closePanel(); return; }
    if (this.runner.busy) { this.runner.clear(); this.ui.toast('Ações canceladas.', '✋'); }
  }

  centerCamera() {
    if (!this.started) return;
    this.stage.rig.follow = this.player;
    this.stage.rig.resetYaw();
  }

  hover(x, y) {
    const tip = document.getElementById('tooltip');
    const cv = this.stage.canvas;
    if (!this.started) { tip.classList.add('hidden'); return; }
    const rig = this.stage.rig;
    const ray = rig.ray(x, y);
    if (this.build.active) {
      tip.classList.add('hidden');
      if (this.build.placing) { this.build.pointerMove(x, y); cv.style.cursor = 'crosshair'; return; }
      const f = this.world.pick(ray);
      if (f && f.inst && f.inst.lot === this.lotId) { this.world.highlight(f.inst); cv.style.cursor = 'pointer'; } else { this.world.clearHighlight(); cv.style.cursor = 'default'; }
      return;
    }
    const a = this.actors.pick(ray);
    const f = this.world.pick(ray);
    const pt = this.pet ? this.pet.pick(ray) : null;
    let name = '', sub = '';
    if (pt && (!a || pt.dist < a.dist) && (!f || pt.dist < f.dist)) {
      const P = this.pet;
      this.world.highlightBox(new THREE.Box3(new THREE.Vector3(P.x - 0.4, 0, P.z - 0.4), new THREE.Vector3(P.x + 0.4, 0.9, P.z + 0.4)), 0xff9f1c);
      name = P.name; sub = `${PET_KINDS[P.kind].name} · clique para interagir`;
      cv.style.cursor = 'pointer';
    } else if (a && (!f || a.dist < f.dist)) {
      const act = a.actor;
      const box = new THREE.Box3(new THREE.Vector3(act.x - 0.45, 0, act.z - 0.45), new THREE.Vector3(act.x + 0.45, 2.1, act.z + 0.45));
      this.world.highlightBox(box, act.isLocal ? 0x2ec27e : 0x3d8bfd);
      name = act.isLocal ? 'Você' : act.name;
      sub = act.isLocal ? 'Clique para ver opções' : (act.isNpc ? act.role : 'Jogador');
      cv.style.cursor = 'pointer';
    } else if (f) {
      if (f.loot) { name = 'Caixa-surpresa'; sub = 'Clique para abrir!'; this.world.clearHighlight(); }
      else {
        this.world.highlight(f.inst);
        name = f.inst.item.label || f.inst.def.name;
        const lot = LOT_BY_ID[f.inst.lot];
        sub = f.inst.public ? (lot ? lot.name : '') : (f.inst.lot === this.lotId ? 'Sua casa' : lot ? lot.name : '');
      }
      cv.style.cursor = 'pointer';
    } else {
      this.world.clearHighlight();
      cv.style.cursor = 'default';
    }
    if (name) {
      tip.innerHTML = '';
      tip.appendChild(document.createTextNode(name));
      if (sub) { const s = document.createElement('small'); s.textContent = sub; tip.appendChild(s); }
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
      tip.classList.remove('hidden');
    } else tip.classList.add('hidden');
  }

  _furnitureMenu(inst, x, y) {
    const acts = inst.item.acts || inst.def.actions || [];
    const items = [];
    for (const id of acts) {
      const def = ACTIONS[id];
      if (!def) continue;
      const why = actionBlock(this, id, { kind: 'furniture', inst });
      const label = id === 'work' ? `Trabalhar (${jobOf(inst).name})` : def.label;
      items.push({
        icon: def.icon, label, small: why || (def.cost ? '§' + def.cost : ''), disabled: !!why,
        onClick: () => { this.enqueue(id, { kind: 'furniture', inst }, { label }); this.stage.rig.follow = this.player; },
      });
    }
    if (!items.length) items.push({ icon: '👀', label: 'Só olhar', onClick: () => {} });
    const lot = LOT_BY_ID[inst.lot];
    const sub = inst.public ? (lot ? lot.name : '') : (inst.lot === this.lotId ? 'Sua casa' : (lot ? lot.name : ''));
    audio.play('click');
    this.ui.openMenu(x, y, inst.item.label || inst.def.name, sub, items);
  }

  _actorMenu(actor, x, y) {
    const st = this.state;
    audio.play('click');
    if (actor === this.player) { this._selfMenu(x, y); return; }
    const relId = relIdOf(actor);
    const rel = st.rels[relId];
    const items = [];
    for (const id of ['chat', 'compliment', 'joke', 'wave', 'hug', 'flirt', 'kiss', 'date', 'askOut', 'propose', 'insult']) {
      const def = SOCIAL[id];
      if (def.setStatus && rel && (rel.status === def.setStatus || rel.status === 'married')) continue;
      const why = actionBlock(this, id, { kind: 'actor', actor });
      items.push({
        icon: def.icon, label: def.label, small: why || '', disabled: !!why,
        onClick: () => { this.enqueue(id, { kind: 'actor', actor }); this.stage.rig.follow = this.player; },
      });
    }
    for (const [k, it] of Object.entries(GIFTS)) {
      if (st.items[k] <= 0) continue;
      items.push({
        icon: it.icon, label: 'Dar ' + it.name.toLowerCase(), small: '×' + st.items[k],
        onClick: () => this.enqueue('gift', { kind: 'actor', actor }, { giftId: k, label: 'Dar ' + it.name.toLowerCase(), icon: it.icon }),
      });
    }
    const sub = actor.isNpc ? actor.role : (rel ? PlayerState.friendLabel(rel.friend) : 'Jogador');
    this.ui.openMenu(x, y, actor.name, sub, items);
  }

  _selfMenu(x, y) {
    const st = this.state;
    const items = [
      { icon: '👤', label: 'Perfil e habilidades', onClick: () => this.ui.openPanel('profile') },
      { icon: '🎯', label: 'Metas', small: `${st.completedGoals}/${GOALS.length}`, onClick: () => this.ui.openPanel('goals') },
      { icon: '📍', label: 'Centralizar câmera', onClick: () => this.centerCamera() },
    ];
    if (this.weather === 'rain' && !this.indoors) {
      items.push({ icon: '💃', label: 'Dançar na chuva', onClick: () => this.enqueue('danceRain', { kind: 'point', x: this.player.x, z: this.player.z }) });
    }
    const partner = partnerNear(this);
    if (partner) {
      items.push({ icon: '💕', label: 'Passear a dois', small: partner.a.name, onClick: () => this.enqueue('dateWalk', { kind: 'point', x: this.player.x, z: this.player.z }) });
    }
    // Treino com professor: oferece as habilidades ensinadas no lote atual
    const trainSkills = this._trainSkills();
    if (trainSkills.length) {
      items.push({ sep: true, icon: '📚', label: 'Treinar com professor', small: trainSkills.map((s) => SKILL_NAMES[s]).join(', '), onClick: () => this._pickTrain(x, y, trainSkills) });
    }
    // Pesca: disponível na praia ou no porto
    const lot = this.lotId ? LOT_BY_ID[this.lotId] : null;
    if (lot && ['beach', 'port'].includes(lot.type)) {
      items.push({ icon: '🎣', label: 'Pescar', onClick: () => this.enqueue('fish', { kind: 'point', x: this.player.x, z: this.player.z }) });
    }
    // Festa: apenas em casa
    if (lot && lot.type === 'house' && this.state.canAfford(40)) {
      items.push({ icon: '🎉', label: 'Dar uma festa', small: '§40', onClick: () => this.enqueue('party', { kind: 'point', x: this.player.x, z: this.player.z }) });
    }
    if (st.items.bike > 0) {
      items.push({ icon: '🚲', label: this.player.riding ? 'Descer da bicicleta' : 'Montar na bicicleta', onClick: () => this.toggleBike() });
    }
    if (this.runner.busy) items.push({ sep: true }, { icon: '✋', label: 'Cancelar ações', danger: true, onClick: () => this.runner.clear() });
    items.push({ sep: true }, {
      icon: '🤖', label: 'Autonomia', small: ['Desligada', 'Emergências', 'Total'][st.autonomy],
      onClick: () => { st.autonomy = (st.autonomy + 1) % 3; this.ui.toast('Autonomia: ' + ['desligada', 'só emergências', 'total'][st.autonomy], '🤖'); },
    });
    this.ui.openMenu(x, y, st.name, st.moodLabel + ' ' + st.moodEmoji, items);
  }

  /** Habilidades que podem ser treinadas no lote atual (local público de treino). */
  _trainSkills() {
    const lot = this.lotId ? LOT_BY_ID[this.lotId] : null;
    if (!lot) return [];
    const map = { school: ['logic', 'creativity'], library: ['logic'], gym: ['fitness'], restaurant: ['cooking'], studio: ['creativity'] };
    return map[lot.type] || [];
  }

  /** Menu para escolher qual habilidade treinar com o professor. */
  _pickTrain(x, y, skills) {
    const items = skills.map((s) => ({
      icon: '📚', label: `Treinar ${SKILL_NAMES[s]}`, small: `§25 · +XP`,
      onClick: () => { this.state._trainSkill = s; this.enqueue('train', { kind: 'point', x: this.player.x, z: this.player.z }); },
    }));
    items.push({ icon: '❌', label: 'Voltar', danger: true, onClick: () => this._selfMenu(x, y) });
    this.ui.openMenu(x, y, 'Treinar com professor', 'Escolha a habilidade', items);
  }

  _lootClick() {
    const loot = this.world.loot;
    if (!loot) return;
    this.enqueue('loot', { kind: 'point', x: loot.x, z: loot.z });
    this.stage.rig.follow = this.player;
  }

  _onLootWon(prize) {
    const st = this.state, p = this.player;
    if (prize.kind === 'money') {
      st.addMoney(prize.amount);
      this.ui.toast(`Você encontrou §${prize.amount} na caixa-surpresa!`, '🎁', 'gold');
      this.overlay.text(p.x, p.z, '+§' + prize.amount, 'money');
    } else {
      const it = GIFTS[prize.item];
      st.items[prize.item] = (st.items[prize.item] || 0) + (prize.qty || 1);
      this.ui.toast(`Você ganhou ${it.name}!`, it.icon, 'gold');
    }
    audio.play('success');
    this.overlay.confetti(p.x, p.z);
    this.ui.refreshPanel();
  }

  buyGift(k) {
    const it = GIFTS[k], st = this.state;
    if (!it) return;
    // Reputação dá descontos na loja: 0 (desconhecido) = 1.05×, 100 (lenda) = 0.85×.
    const repDiscount = 1.05 - 0.20 * (st.reputation / 100);
    const price = Math.max(1, Math.round(it.price * repDiscount));
    if (!st.spend(price)) { this.ui.toast('Dinheiro insuficiente.', '💸', 'bad'); audio.play('error'); return; }
    st.items[k] = (st.items[k] || 0) + 1;
    audio.play('buy');
    this.ui.toast(`${it.name} comprado! Clique em alguém para entregar.`, it.icon, 'good');
  }

  // ───────────────────────── Bicicleta, mapa e táxi
  toggleBike() {
    if (!this.started || this.faint) return;
    const p = this.player;
    if (p.riding) { this.dismount(); return; }
    if (!(this.state.items.bike > 0)) { this.ui.openPanel('shop'); this.ui.toast('Compre uma bicicleta na loja para pedalar.', '🚲'); return; }
    if (this.build.active) return;
    this.runner.clear();
    p.setRiding(true); p.setPose('rideStop');
    this.audio.play('bell');
    this.ui.toast('Você montou na bicicleta! Clique no chão para pedalar.', '🚲', 'good');
  }

  dismount(silent = false) {
    const p = this.player;
    if (!p || !p.riding) return;
    p.setRiding(false);
    if (p.pose === 'ride' || p.pose === 'rideStop') p.setPose('idle');
    if (!silent) this.ui.toast('Você desceu da bicicleta.', '🚲');
  }

  buyBike() {
    const st = this.state;
    if (st.items.bike > 0) return;
    if (!st.spend(BIKE.price)) { this.ui.toast('Dinheiro insuficiente.', '💸', 'bad'); this.audio.play('error'); return; }
    st.items.bike = 1;
    this.audio.play('buy');
    this.ui.toast('Bicicleta comprada! Use o botão 🚲 (ou a tecla X) para montar.', '🚲', 'good');
    this.ui.refreshPanel();
  }

  /** Vai a pé (ou de bicicleta) até a porta de um lugar. */
  walkTo(lotId) {
    const lot = LOT_BY_ID[lotId];
    if (!lot || !this.started || this.faint) return;
    if (lot.island !== this.island) { this.ferryTo(lot.island, () => this.walkTo(lotId)); return; }
    this.runner.clear();
    this.enqueue('walk', { kind: 'point', x: lot.door.x, z: lot.door.z });
    this.stage.rig.follow = this.player;
    this.ui.closePanel();
    this.ui.toast(`Indo até ${lot.name}…`, this.player.riding ? '🚲' : '🚶');
  }

  /** Compra uma casa (se ainda não possui) — desconta o dinheiro e registra a posse. */
  buyHome(lotId) {
    const lot = LOT_BY_ID[lotId];
    if (!lot || lot.type !== 'house' || !lot.price) return { ok: false, msg: 'Não é uma casa.' };
    const st = this.state;
    if (st.homes.includes(lotId)) return { ok: true, msg: 'Você já possui esta casa.', owned: true };
    // Reputação dá descontos em imóveis: 0 (desconhecido) = 1.05×, 100 (lenda) = 0.88×.
    const repDiscount = 1.05 - 0.17 * (st.reputation / 100);
    const price = Math.max(1, Math.round(lot.price * repDiscount));
    if (st.money < price) return { ok: false, msg: `Precisa de mais §${price - Math.round(st.money)}.`, short: price - st.money };
    st.money = Math.round(st.money - price);
    if (!st.homes.includes(lotId)) st.homes.push(lotId);
    st.homeId = lotId;
    st.remember(`Casa "${lot.name}" adquirida`, 'house');
    st.addRep(2);
    this.audio.play('coin');
    this.ui.toast(`Casa "${lot.name}" comprada!`, '🏠', 'good');
    return { ok: true, msg: 'Casa comprada!', owned: false };
  }

  /** Mora em uma casa (compra se precisar) — muda a casa atual e vai para lá. */
  moveHome(lotId) {
    const lot = LOT_BY_ID[lotId];
    if (!lot || lot.type !== 'house' || !this.started || this.faint) return;
    const st = this.state;
    if (!st.homes.includes(lotId)) { const r = this.buyHome(lotId); if (!r.ok) return; }
    if (lot.island !== this.island) { this.ferryTo(lot.island, () => this._teleportHome(lot)); return; }
    this._teleportHome(lot);
  }

  /** Aplica a mudança de casa confirmada pelo servidor: teleporta para a nova casa. */
  _applyMoveHome(m) {
    const lot = LOT_BY_ID[m.lotId];
    if (!lot) return;
    this.lotId = m.lotId;
    this.state.homeId = m.lotId;
    this._teleportHome(lot);
    this.ui.toast(`Você mora agora em ${lot.name}.`, '🏠', 'good');
  }

  /** Teleporta o personagem para a porta da casa e ajusta a câmera. */
  _teleportHome(lot) {
    const p = this.player;
    this.runner.clear();
    this.dismount(true);
    p.stop();
    p.x = lot.door.x; p.z = lot.door.z;
    p.yaw = p.targetYaw = lot.face === 'S' ? 0 : Math.PI;
    p.setPose('idle');
    this.stage.rig.follow = p;
    this.island = lot.island;
    this.net.send({ t: 'movehome', lotId: lot.id });
    this.ui.closePanel();
  }

  /** Metrô: viagem rápida até um lugar público da mesma ilha. */
  subwayTo() {
    const p = this.player;
    if (!this.started || this.faint) return;
    const places = LOTS.filter((l) => l.island === this.island && !l.decor && l.type !== 'house' && l.door);
    if (!places.length) return;
    const far = places.filter((l) => Math.hypot(l.door.x - p.x, l.door.z - p.z) > 25 * K);
    const lot = pick(far.length ? far : places);
    this.ui.fade(() => {
      this.runner.clear();
      this.dismount(true);
      p.stop();
      p.x = lot.door.x; p.z = lot.door.z;
      p.yaw = p.targetYaw = lot.face === 'S' ? 0 : Math.PI;
      p.setPose('idle');
      this.stage.rig.follow = p;
      this.ui.toast(`Metrô até ${lot.name}.`, '🚇');
    });
  }

  /** Balsa: viagem gratuita até o porto de outra ilha. */
  ferryTo(islandId, then = null) {
    const isl = ISLAND_BY_ID[islandId], p = this.player;
    if (!isl || !this.started || this.faint) return;
    if (islandId === this.island) { if (then) then(); return; }
    const go = () => {
      this.runner.clear();
      this.dismount(true);
      p.stop();
      p.x = isl.port.x; p.z = isl.port.z;
      p.yaw = p.targetYaw = isl.port.yaw || 0;
      p.setPose('idle');
      this.island = isl.id;
      this.world.clearLoot();
      if (this.mobile) this.world.rebuildIsland(isl.id, this.world.lotFurniture);
      this.stage.rig.follow = p;
      this.ui.toast(`Balsa até ${isl.name}.`, '⛴️');
      this.fx.emoji(p.x, p.z, '⛴️');
      if (this.pet) this.pet.place(p.x + 1.2, p.z);
      if (then) then();
    };
    if (this.ui.closePanel) this.ui.closePanel();
    this.ui.fade(go);
  }

  /** Táxi: viagem instantânea até a porta de um lugar. */
  taxiTo(lotId) {
    const lot = LOT_BY_ID[lotId], st = this.state, p = this.player;
    if (!lot || !this.started || this.faint) return;
    const d = Math.hypot(lot.door.x - p.x, lot.door.z - p.z);
    if (d < 5) { this.ui.toast('Você já está aí.', '🚕'); return; }
    const other = lot.island !== this.island;
    const fare = taxiFare(d);
    if (!st.spend(fare)) { this.ui.toast('Dinheiro insuficiente para o táxi.', '💸', 'bad'); this.audio.play('error'); return; }
    this.runner.clear();
    this.audio.play('car');
    this.ui.closePanel();
    this.ui.fade(() => {
      this.dismount(true);
      p.stop();
      p.x = lot.door.x; p.z = lot.door.z;
      p.yaw = p.targetYaw = lot.face === 'S' ? 0 : Math.PI;
      p.setPose('idle');
      if (other) { this.island = lot.island; this.world.clearLoot(); if (this.mobile) this.world.rebuildIsland(lot.island, this.world.lotFurniture); }
      this.stage.rig.follow = p;
      st.stats.taxiRides++;
      this.ui.toast(`${other ? 'Táxi até outra ilha' : 'Táxi até ' + lot.name}: −§${fare}`, '🚕');
      this.fx.emoji(p.x, p.z, '🚕');
    });
  }

  // ───────────────────────── Configurações de mecânica
  /** Aplica os toggles de mecânica: visibilidade de NPCs e de pets conforme as configurações. */
  applyMechanics() {
    const st = this.state;
    // NPCs: quando a mecânica está desligada, eles não aparecem nem se atualizam.
    for (const a of this.actors.npcs.values()) {
      a.visible = st.settings.npcs;
      if (a.root) a.root.visible = a.visible;
    }
    // Pet: esconde o animal quando a mecânica está desligada (sem remover o estado).
    if (this.pet) {
      this.pet.visible = st.settings.pets;
      if (this.pet.root) this.pet.root.visible = this.pet.visible;
    }
  }

  /** Sincroniza as opções ópticas e de mecânica das configurações com o render e o jogo. */
  applySettings() {
    const st = this.state;
    this.stage.setGfxOpts({
      shadows: st.settings.gfxShadows,
      post: st.settings.gfxPost,
      clouds: st.settings.gfxClouds,
      shadowDetail: st.settings.gfxShadowDetail,
    });
    this.applyMechanics();
    // Refaz a hora/clima para refletir os toggles de ciclo dia-noite e clima.
    if (!st.settings.dayNight) this.stage.setHour(12);
    if (!st.settings.weather) this.stage.setWeather('sun');
  }

  // ───────────────────────── Pet
  _syncPet() {
    if (this.pet) { this.pet.remove(); this.pet = null; }
    const d = this.state.pet;
    if (!d || !this.started) return;
    this.pet = new Pet(this, d);
    this.overlay.attach(this.pet, 'pet', PET_KINDS[d.kind].name);
    this.pet.tagY = d.kind === 'cat' ? 0.82 : 0.95;
  }

  adoptPet(kind, name) {
    const st = this.state, def = PET_KINDS[kind];
    if (!def || st.pet) return false;
    st.pet = { kind, name: String(name || def.defaultName).trim().slice(0, 14) || def.defaultName, hunger: 70, love: 50, energy: 80, color: Math.floor(Math.random() * 4) };
    this._syncPet();
    this.audio.play('levelup'); this.audio.play(def.sound);
    this.ui.toast(`${st.pet.name} agora faz parte da família!`, def.icon, 'gold');
    st.remember(`Adotou ${def.name}: ${st.pet.name}`, 'pet');
    st.addRep(1.5);
    this.overlay.confetti(this.player.x, this.player.z);
    this.ui.refreshPanel();
    return true;
  }

  _tickPet(dt) {
    const st = this.state, pt = st.pet, P = this.pet, p = this.player;
    if (!pt || !P) return;
    const gm = dt * TIME_RATE;
    pt.hunger = clamp(pt.hunger - 0.045 * gm, 0, 100);
    pt.love = clamp(pt.love - 0.02 * gm, 0, 100);
    pt.energy = clamp(pt.energy + (P.state === 'sleep' ? 0.3 : -0.025) * gm, 0, 100);
    // A companhia do pet (bem tratado e por perto) ajuda o social
    if (pt.love >= 30 && pt.hunger > 20 && Math.hypot(P.x - p.x, P.z - p.z) < 4 * K) st.addNeed('social', 0.02 * gm);
    const slot = Math.floor(this.clock.gameTime / 180);
    if (pt.hunger < 25 && this.petWarn !== slot) {
      this.petWarn = slot;
      this.ui.toast(`${pt.name} está com fome! Clique nele para alimentar.`, '🥣', 'bad');
      this.audio.play(PET_KINDS[pt.kind].sound);
    }
  }

  _petMenu(x, y) {
    const pt = this.state.pet, P = this.pet, def = PET_KINDS[pt.kind];
    audio.play('click');
    const hungry = pt.hunger < 15;
    const items = [
      { icon: '🤚', label: 'Acariciar', small: hungry ? 'Com fome' : '', disabled: hungry, onClick: () => this.petDo('pet') },
      { icon: '🎾', label: 'Brincar', small: hungry ? 'Com fome' : '', disabled: hungry, onClick: () => this.petDo('play') },
      { icon: '🥣', label: 'Alimentar', small: '§5', disabled: !this.state.canAfford(5), onClick: () => this.petDo('feed') },
      { sep: true },
      P.follow
        ? { icon: '🐾', label: 'Ficar aqui', onClick: () => this.petDo('stay') }
        : { icon: '📣', label: 'Chamar para me seguir', onClick: () => this.petDo('call') },
    ];
    this.ui.openMenu(x, y, pt.name, `${def.name} · fome ${Math.round(pt.hunger)} · carinho ${Math.round(pt.love)}`, items);
  }

  petDo(id) {
    const st = this.state, pt = st.pet, P = this.pet, p = this.player;
    if (!pt || !P) return;
    this.dismount(true);
    if (id === 'pet') {
      P.pet(); st.stats.petPets++;
      st.addNeed('fun', 10); st.addNeed('social', 6);
      pt.love = clamp(pt.love + 8, 0, 100);
      this.fx.hearts(P.x, P.z, 3); this.audio.play('love');
      p.playEmote('use', 1.4);
    } else if (id === 'play') {
      P.play(7); st.stats.petPlays++;
      st.addNeed('fun', 26); st.addNeed('social', 14); st.addNeed('energy', -4);
      pt.love = clamp(pt.love + 6, 0, 100); pt.energy = clamp(pt.energy - 12, 0, 100); pt.hunger = clamp(pt.hunger - 6, 0, 100);
      this.fx.emoji(P.x, P.z, '🎾'); this.audio.play(PET_KINDS[pt.kind].sound);
      p.playEmote('cheer', 2.2);
      this.ui.toast(`${pt.name} adorou brincar!`, '🎾', 'good');
    } else if (id === 'feed') {
      if (!st.spend(5)) { this.ui.toast('Dinheiro insuficiente.', '💸', 'bad'); this.audio.play('error'); return; }
      P.feed(); st.stats.petFeeds++;
      pt.hunger = clamp(pt.hunger + 55, 0, 100); pt.energy = clamp(pt.energy + 10, 0, 100);
      this.fx.emoji(P.x, P.z, '🥣'); this.audio.play('eat');
    } else if (id === 'call') {
      P.call(); this.audio.play(PET_KINDS[pt.kind].sound);
      this.ui.toast(`${pt.name} está te seguindo.`, '🐾');
    } else if (id === 'stay') {
      P.stay();
      this.ui.toast(`${pt.name} vai ficar por aqui.`, '🐾');
    }
    this.ui.refreshPanel();
  }

  // ───────────────────────── Social
  _onInvite(m) {
    const from = this.actors.getPlayer(m.from);
    const def = SOCIAL[m.kind];
    if (!from || !def || !def.consent || this.faint) return;
    const gift = m.gift && GIFTS[m.gift] ? ` e trouxe ${GIFTS[m.gift].name.toLowerCase()}` : '';
    audio.play('notify');
    this.ui.confirm(
      `${from.name} quer ${INVITE_TEXT[m.kind] || def.label.toLowerCase()}!`,
      `Se você aceitar, o que está fazendo será interrompido${gift}.`,
      'Aceitar', 'Recusar', def.icon,
    ).then((ok) => {
      if (!this.actors.getPlayer(m.from)) return;
      this.net.send({ t: 'invReply', to: m.from, ok, kind: m.kind });
      if (ok) this._respondSocial(from, def, m.gift);
    });
  }

  _respondSocial(from, def, gift) {
    const p = this.player;
    this.runner.clear();
    this.runner.paused = true;
    p.stop();
    p.setPose(def.pose);
    p.targetYaw = Math.atan2(from.x - p.x, from.z - p.z);
    this.socialLock = { actor: from, def, gift, until: performance.now() + def.dur * 1000 };
    this.overlay.say(p, pick(['Claro!', 'Sim!', 'Com certeza!', 'Vamos!']));
    if (def.hearts) this.overlay.hearts((p.x + from.x) / 2, (p.z + from.z) / 2, 4);
    audio.play(def.setStatus || def.id === 'kiss' ? 'kiss' : 'pop');
  }

  _updateSocialLock() {
    const L = this.socialLock, p = this.player;
    if (L.actor && !L.actor.gone) p.targetYaw = Math.atan2(L.actor.x - p.x, L.actor.z - p.z);
    if (performance.now() < L.until) return;
    this.socialLock = null;
    this.runner.paused = false;
    p.setPose('idle');
    const r = applySocial(this, L.def, 'p:' + L.actor.uid, L.actor.name, false, L.gift);
    if (L.def.setStatus) {
      this.ui.toast(L.def.id === 'propose' ? `💍 Você casou com ${L.actor.name}!` : `💘 Você e ${L.actor.name} estão namorando!`, '💖', 'gold');
      audio.play('levelup');
      this.overlay.confetti(p.x, p.z);
    } else if (L.def.id === 'gift') this.ui.toast('Você adorou o presente!', '🎁', 'good');
    else if (r.friend >= 20 && r.friend - (L.def.fx.friend || 0) < 20) this.ui.toast(`🤝 ${L.actor.name} agora é seu amigo!`, '🎉', 'good');
  }

  emote(kind) {
    const e = EMOTES[kind];
    if (!this.started || !e) return;
    this.player.playEmote(e[0], 3.2);
    this.overlay.emoji(this.player.x, this.player.z, e[1]);
    this.net.send({ t: 'emote', kind });
    audio.play('pop');
  }

  sendChat(text) {
    if (text.startsWith('/')) {
      const [cmd, ...rest] = text.slice(1).split(' ');
      const map = { acenar: 'wave', wave: 'wave', dancar: 'dance', dance: 'dance', festa: 'cheer', cheer: 'cheer', amor: 'love', love: 'love', triste: 'sad', sad: 'sad', raiva: 'angry', angry: 'angry' };
      if (cmd === 'ajuda' || cmd === 'help') this.ui.sys('Comandos: /acenar /dancar /festa /amor /triste /raiva /me <ação>');
      else if (map[cmd]) this.emote(map[cmd]);
      else if (cmd === 'me' && rest.length) this.net.send({ t: 'chat', text: '*' + rest.join(' ') + '*' });
      else this.ui.sys('Comando desconhecido. Use /ajuda.');
      return;
    }
    this.net.send({ t: 'chat', text });
  }

  visit(uid) {
    const a = this.actors.getPlayer(uid);
    const lot = a && LOT_BY_ID[a.lot];
    if (!lot) return;
    this.runner.clear();
    this.enqueue('walk', { kind: 'point', x: lot.door.x, z: lot.door.z });
    this.stage.rig.follow = this.player;
    this.ui.toast(`Indo visitar a casa de ${a.name}…`, '🏠');
  }

  // ───────────────────────── Visual
  previewLook(look) { if (this.player) this.player.setLook(look); }

  applyLook(look) {
    this.state.look = { ...look };
    this.player.setLook(this.state.look);
    this.net.send({ t: 'profile', name: this.state.name, look: this.state.look });
    store.set('bv_profile', { name: this.state.name, look: this.state.look });
    audio.play('success');
  }

  logout() {
    this._flush();
    store.del('bv_token');
    store.del('bv_profile');
    this.net.close();
    location.reload();
  }

  // ───────────────────────── Autonomia
  autonomyThink() {
    const st = this.state, level = st.autonomy;
    if (!level || this.faint || this.socialLock || this.build.active) return;
    const p = this.player;
    const th = level === 1 ? 16 : 45;
    let worst = null, wv = th;
    for (const n of NEEDS) { const v = st.needs[n.id]; if (v < wv) { wv = v; worst = n.id; } }
    let plan = null;
    if (worst) plan = this._planNeed(worst);
    else if (level === 2 && isWorkTime(this.clock) && (st.stats.workHoursToday || 0) < 3) {
      plan = this._planNeed('work');
    } else if (level === 2 && st.needs.social < 50) {
      // vida social: conversar com um NPC por perto
      const npc = this.actors.nearest(p.x, p.z, (a) => a.isNpc && a.visible !== false, 50 * K);
      if (npc) plan = { id: 'chat', actor: npc };
    }
    if (!plan) return;
    const target = plan.actor ? { kind: 'actor', actor: plan.actor } : { kind: 'furniture', inst: plan.inst };
    this.runner.add(new Action(this, plan.id, target));
  }

  _planNeed(need) {
    const g = this, st = g.state, p = g.player, own = g.lotId;
    const dist = (i) => Math.hypot(i.cx - p.x, i.cz - p.z);
    const acts = (inst, id) => (inst.item.acts || inst.def.actions || []).includes(id);
    const near = (types, maxDist = 70, act = null) => {
      let best = null, bd = maxDist;
      for (const inst of g.world.items) {
        if (inst.dead || !types.includes(inst.type)) continue;
        if (act && !acts(inst, act)) continue;
        let d = dist(inst);
        if (inst.lot === own) d *= 0.6;
        if (d < bd) { bd = d; best = inst; }
      }
      return best;
    };
    switch (need) {
      case 'hunger': {
        if (st.mealReady) { const t = near(['diningTable'], 30, 'eat'); if (t) return { id: 'eat', inst: t }; }
        if (st.canAfford(10)) { const s = near(['stove']); if (s && dist(s) < 9) return { id: 'cook', inst: s }; }
        if (st.canAfford(4)) { const f = near(['fridge']); if (f) return { id: 'snack', inst: f }; }
        if (st.canAfford(9)) { const c = near(['cafeCounter'], 60, 'cake'); if (c) return { id: 'cake', inst: c }; }
        if (st.canAfford(22)) { const r = near(['diningTable'], 90, 'meal'); if (r) return { id: 'meal', inst: r }; }
        return null;
      }
      case 'energy': {
        const b = near(['bed']);
        if (b) return { id: 'sleep', inst: b };
        const h = near(['hospitalBed'], 40);
        if (h) return { id: 'rest', inst: h };
        const s = near(['sofa', 'armchair', 'bench'], 30);
        return s ? { id: 'sit', inst: s } : null;
      }
      case 'bladder': { const t = near(['toilet']); return t ? { id: 'useToilet', inst: t } : null; }
      case 'hygiene': {
        const s = near(['shower']);
        if (s) return { id: 'shower', inst: s };
        const b = near(['bathtub']);
        if (b) return { id: 'bath', inst: b };
        const k = near(['sink'], 25);
        return k ? { id: 'washHands', inst: k } : null;
      }
      case 'fun': {
        for (const [types, id, max] of [
          [['tv'], 'watchTV', 50], [['theaterSeat'], 'watchMovie', 80], [['bookshelf'], 'read', 50],
          [['desk'], 'playGames', 50], [['chessTable'], 'chess', 50], [['musicStool'], 'playGuitar', 50],
          [['bench'], 'peopleWatch', 50], [['easel'], 'paint', 50],
        ]) {
          if (id === 'watchMovie' && !st.canAfford(20)) continue;
          const i = near(types, max);
          if (i) return { id, inst: i };
        }
        return null;
      }
      case 'social': {
        const npc = g.actors.nearest(p.x, p.z, (a) => a.isNpc, 60 * K);
        if (npc) return { id: 'chat', actor: npc };
        const pl = g.actors.nearest(p.x, p.z, (a) => !a.isNpc, 60 * K);
        if (pl) return { id: 'wave', actor: pl };
        const plant = near(['plant'], 20);
        return plant ? { id: 'talkPlant', inst: plant } : null;
      }
      case 'work': {
        // Qualquer posto de trabalho do bairro (escritório, mercado, restaurante, hospital, escola, fábrica)
        let best = null, bd = Infinity;
        for (const inst of g.world.items) {
          if (inst.dead || !acts(inst, 'work') || !inst.slots.length) continue;
          const s = inst.slots[0];
          const d = dist(inst);
          if (d < bd && !g.actors.near(s.x, s.z, 0.7, p)) { bd = d; best = inst; }
        }
        return best ? { id: 'work', inst: best } : null;
      }
      default: return null;
    }
  }
}

void _v;