// Ações do jogador: definições, fila e execução.

import { GIFTS, jobOf, JOBS, isWorkTime, shiftActive, currentShift, PERK_BONUS, masteryAll, SKILL_NAMES } from './state.js';
import { setShowerWater } from './render/furniture.js';
// isWorkTime vive em state.js (horário de expediente); reexportado para compatibilidade.
export { isWorkTime };
import { pick, clamp } from './util.js';
import { NPC_LINES } from '/shared/npcs.js';
import { LOT_BY_ID, K } from '/shared/world.js';

const PLAYER_LINES = {
  chat: ['Oi! Tudo bem?', 'Como vai?', 'Belo dia hoje!', 'O que você anda fazendo?', 'Gosto de morar aqui!'],
  compliment: ['Você é demais!', 'Adoro o seu estilo!', 'Que pessoa incrível!'],
  joke: [
    'Por que o livro de matemática estava triste? Porque tinha muitos problemas!',
    'O que o zero disse para o oito? Bonito cinto!',
    'Por que a planta não responde? Porque está no modo silencioso!',
    'Qual é o animal que não tem ossos? O polvo, porque é molusco!',
  ],
  insult: ['Aff, que chato!', 'Você é muito esquisito.', 'Ninguém gosta de você.'],
  wave: ['Oi!', 'Olá! 👋', 'E aí!'],
  hug: ['Abraço!', 'Que saudade!'],
  flirt: ['Você é linda(o)…', 'Não consigo parar de pensar em você…', 'Seu sorriso é lindo!'],
  kiss: ['💋'],
  date: ['Vamos sair juntos?', 'Topa um encontro?'],
  askOut: ['Quer namorar comigo?'],
  propose: ['Quer casar comigo?'],
  gift: ['Trouxe isto pra você!'],
};

const need = (g, id, v) => g.state.addNeed(id, v);
const xp = (g, id, v) => g.state.addSkill(id, v);
const fx = (g, a, emoji) => g.fx.emoji(a.player.x, a.player.z, emoji);
const gain = (g, n) => { g.fx.text(g.player.x, g.player.z, (n > 0 ? '+' : '−') + '§' + Math.abs(Math.round(n)), n > 0 ? 'money' : 'bad'); };

/** Encontra o parceiro romântico do jogador por perto (status dating/married, actor visível). */
function partnerNear(g) {
  const st = g.state, p = g.player;
  for (const [id, r] of Object.entries(st.rels)) {
    if (r.status !== 'dating' && r.status !== 'married') continue;
    const uid = id.slice(2);
    let a = null;
    if (id.startsWith('npc:')) a = g.actors.getNpc(uid);
    else a = g.actors.getPlayer(uid);
    if (a && a.visible !== false && !a.gone && Math.hypot(a.x - p.x, a.z - p.z) < 30 * K) return { a, r };
  }
  return null;
}

/** Convidados para uma festa: NPCs e jogadores por perto (com romance se conhecido). */
function partyGuests(g) {
  const st = g.state, p = g.player;
  const out = [];
  const seen = new Set();
  for (const a of g.actors.npcs) {
    if (a.visible === false || a.gone || a === p) continue;
    if (Math.hypot(a.x - p.x, a.z - p.z) > 60 * K) continue;
    const rel = st.rels[relIdOf(a)];
    out.push({ a, romance: rel && rel.romance > 0 });
    seen.add(a.id);
  }
  for (const a of g.actors.players.values()) {
    if (a.visible === false || a.gone || a === p) continue;
    if (Math.hypot(a.x - p.x, a.z - p.z) > 60 * K) continue;
    const rel = st.rels[relIdOf(a)];
    out.push({ a, romance: rel && rel.romance > 0 });
    seen.add(a.uid);
  }
  return out;
}

/** Definições das ações em objetos. */
export const ACTIONS = {
  walk: { label: 'Ir até aqui', icon: '👣', dur: 0 },
  loot: { label: 'Abrir a caixa', icon: '🎁', dur: 0.3, pose: 'use', done: (g) => { if (g.world.loot) g.net.send({ t: 'lootOpen', id: g.world.loot.id }); } },

  sleep: {
    label: 'Dormir', icon: '😴', dur: null, pose: 'sleep', sleep: true,
    until: (g) => g.state.needs.energy >= 99 || g.state.needs.bladder < 4 || g.state.needs.hunger < 3,
    begin: (g, a) => { g.fx.emoji(a.player.x, a.player.z, '💤'); g.audio.play('snore'); a.player.avatar.setBlanket(g.world.blanketOf(a.inst)); },
    done: (g) => { g.state.stats.sleeps++; g.ui.toast('Você acordou descansado.', '☀️', 'good'); },
  },
  nap: {
    label: 'Cochilar', icon: '😪', dur: 40, pose: 'sleep', sleep: true,
    begin: (g, a) => { g.fx.emoji(a.player.x, a.player.z, '💤'); a.player.avatar.setBlanket(g.world.blanketOf(a.inst)); },
    done: (g) => { need(g, 'energy', 12); g.ui.toast('Cochilo revigorante!', '😪', 'good'); },
  },
  snack: {
    label: 'Comer lanche', icon: '🥪', dur: 4, cost: 4, pose: 'eat',
    begin: (g, a) => { a.player.setPose('eat'); g.audio.play('eat'); fx(g, a, '🥪'); },
    done: (g) => { need(g, 'hunger', 35); g.state.stats.meals++; },
  },
  cook: {
    label: 'Cozinhar refeição', icon: '🍳', dur: 8, cost: 10, pose: 'cook',
    begin: (g, a) => { g.audio.play('eat'); fx(g, a, '🍳'); fx(g, a, '♨️'); },
    done: (g, a) => {
      const st = g.state;
      const m = masteryAll(st);
      xp(g, 'cooking', Math.round(9 * (1 + (m.cookXp || 0))));
      // Com mesa por perto, a refeição fica pronta e o personagem vai sentar para comer.
      const table = g.world.inLot(a.inst.lot).find((i) => !i.dead && i.type === 'diningTable' && (i.item.acts || i.def.actions || []).includes('eat'));
      if (table && !st.mealReady) {
        st.mealReady = true;
        g.ui.toast('Refeição pronta! Sente-se à mesa para comer.', '🍽️');
        g.runner.addFirst(new Action(g, 'eat', { kind: 'furniture', inst: table }));
      } else {
        need(g, 'hunger', 70 + 3 * st.skillLevel('cooking') + (m.mealHunger || 0) * 60); need(g, 'fun', 6);
        st.stats.meals++; g.ui.toast('Você comeu direto da panela.', '🍲', 'good');
      }
    },
  },
  eat: {
    label: 'Comer na mesa', icon: '🍽️', dur: 8, pose: 'eatSit',
    can: (g) => (g.state.mealReady ? null : 'Cozinhe uma refeição no fogão antes'),
    begin: (g, a) => { g.audio.play('eat'); g.fx.emoji(a.inst.cx, a.inst.cz, '🍽️', { y: 1.0, dur: 4, rise: 0.05 }); },
    done: (g) => {
      const st = g.state, m = masteryAll(st);
      st.mealReady = false;
      need(g, 'hunger', (75 + 3 * st.skillLevel('cooking')) * (1 + (m.mealHunger || 0))); need(g, 'fun', 8);
      st.stats.meals++; g.ui.toast('Refeição deliciosa!', '🍽️', 'good');
    },
  },
  meal: {
    label: 'Almoçar', icon: '🍝', dur: 9, cost: 22, pose: 'eatSit',
    begin: (g, a) => { g.audio.play('buy'); g.audio.play('eat'); g.fx.emoji(a.inst.cx, a.inst.cz, '🍝', { y: 1.0, dur: 4, rise: 0.05 }); },
    done: (g) => { const m = masteryAll(g.state); need(g, 'hunger', 90 * (1 + (m.mealHunger || 0))); need(g, 'fun', 22); g.state.stats.meals++; g.ui.toast('Prato do dia: uma delícia!', '🍝', 'good'); },
  },
  useToilet: {
    label: 'Usar o vaso', icon: '🚽', dur: 4, pose: 'toilet',
    begin: (g) => g.audio.play('water'),
    done: (g) => { g.state.needs.bladder = 100; },
  },
  shower: {
    label: 'Tomar banho', icon: '🚿', dur: 7, pose: 'shower',
    begin: (g, a) => { g.audio.play('water'); g.fx.emoji(a.player.x, a.player.z, '🫧'); a.fxT = 0.4; setShowerWater(true); },
    // Gotas caindo e vapor enquanto o banho acontece
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 0.55;
      const p = a.player, dx = (Math.random() - 0.5) * 0.5, dz = (Math.random() - 0.5) * 0.5;
      if (Math.random() < 0.6) g.fx.emoji(p.x, p.z, '💧', { y: 2.0, dur: 0.7, rise: -1.6, dx, dz });
      else g.fx.emoji(p.x, p.z, '♨️', { y: 1.9, dur: 1.2, rise: 0.5, dx, dz });
    },
    done: (g, a) => { g.state.needs.hygiene = 100; g.state.stats.showers++; g.ui.toast('Fresquinho!', '✨', 'good'); setShowerWater(false); a.player.setPose('towel'); },
  },
  bath: {
    label: 'Banho de banheira', icon: '🛁', dur: 10, pose: 'bathe',
    begin: (g, a) => { g.audio.play('water'); fx(g, a, '🫧'); a.fxT = 0.8; },
    tick: (g, a, dt) => { a.fxT -= dt; if (a.fxT <= 0) { a.fxT = 1.2; fx(g, a, '🫧'); } },
    done: (g, a) => {
      g.state.needs.hygiene = 100; need(g, 'fun', 18); need(g, 'energy', 6);
      g.state.stats.showers++; g.ui.toast('Que relaxante!', '🛁', 'good');
      a.player.setPose('towel');
    },
  },
  dressUp: {
    label: 'Trocar de roupa', icon: '👕', dur: 3, pose: 'use',
    begin: (g, a) => fx(g, a, '👕'),
    done: (g) => g.ui.openLookEditor(),
  },
  rest: {
    label: 'Descansar', icon: '🛌', dur: 20, pose: 'sleep', sleep: true,
    begin: (g, a) => fx(g, a, '💤'),
    done: (g) => { need(g, 'energy', 16); need(g, 'fun', 4); g.ui.toast('Você descansou e já se sente melhor.', '🛌', 'good'); },
  },
  study: {
    label: 'Estudar', icon: '✏️', dur: 12, pose: 'study',
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '📚'); },
    done: (g) => {
      const m = masteryAll(g.state);
      xp(g, 'logic', Math.round(10 * (1 + (m.studyXp || 0)))); need(g, 'fun', -4); need(g, 'energy', -3);
      g.state.stats.studies++; g.ui.toast('Você estudou bastante!', '🎓', 'good');
    },
  },
  watchMovie: {
    label: 'Assistir filme', icon: '🎬', dur: 25, cost: 20, pose: 'movie',
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '🎬'); },
    done: (g) => { need(g, 'fun', 55); need(g, 'social', 6); g.state.stats.movies++; g.ui.toast('Que filme incrível!', '🍿', 'good'); },
  },
  popcorn: {
    label: 'Comprar pipoca', icon: '🍿', dur: 2, cost: 8, pose: 'use',
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '🍿'); },
    done: (g) => { need(g, 'hunger', 18); need(g, 'fun', 12); },
  },
  haircut: {
    label: 'Cortar o cabelo', icon: '💈', dur: 10, cost: 25, pose: 'barber',
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '✂️'); },
    done: (g) => {
      const look = { ...g.state.look };
      const options = [0, 1, 3, 4, 5].filter((h) => h !== look.hair);
      look.hair = options[Math.floor(Math.random() * options.length)];
      g.applyLook(look);
      need(g, 'hygiene', 12); need(g, 'fun', 15); need(g, 'social', 6);
      g.state.stats.haircuts++; g.ui.toast('Corte novo! Você está de visual novo.', '💈', 'good');
    },
  },
  washHands: {
    label: 'Lavar as mãos', icon: '🧼', dur: 2.5, pose: 'use',
    begin: (g) => g.audio.play('water'),
    done: (g) => { need(g, 'hygiene', 16); },
  },
  sit: {
    label: 'Sentar', icon: '🪑', dur: 30, pose: 'sit',
    done: (g) => { need(g, 'energy', 7); need(g, 'fun', 3); },
  },
  watchTV: {
    label: 'Assistir TV', icon: '📺', dur: 20, pose: 'sit',
    resolve: (g, inst) => {
      if (inst.type !== 'tv') return null;
      const seats = g.world.inLot(inst.lot).filter((i) => i.def.seats && !i.dead && i.type !== 'desk');
      let best = null, bd = 9;
      for (const s of seats) { const d = Math.hypot(s.cx - inst.cx, s.cz - inst.cz); if (d < bd) { bd = d; best = s; } }
      return best ? { inst: best } : null;
    },
    begin: (g, a) => {
      const tv = g.world.findType('tv', a.inst.lot);
      if (tv) { g.world.setTV(tv, true); a.tv = tv; }
      else if (a.inst.type !== 'tv') { g.ui.toast('Relaxando no sofá… (sem TV por perto)', '🛋️'); }
    },
    done: (g, a) => { need(g, 'fun', a.tv ? 36 : 16); need(g, 'social', 2); },
  },
  toggleTV: {
    label: 'Ligar/desligar a TV', icon: '🔌', dur: 0.6, pose: 'use',
    done: (g, a) => { const on = g.world.toggleTV(a.inst.lot); g.audio.play('click'); g.ui.toast(on ? 'TV ligada' : 'TV desligada', '📺'); },
  },
  read: {
    label: 'Ler um livro', icon: '📖', dur: 10, pose: 'read',
    begin: (g, a) => fx(g, a, '📖'),
    done: (g) => { need(g, 'fun', 22); xp(g, 'logic', 7); },
  },
  workHome: {
    label: 'Trabalhar em casa', icon: '💼', dur: 30, pose: 'work',
    done: (g) => {
      const st = g.state, m = masteryAll(st);
      const perf = 0.5 + 0.5 * st.mood + 0.03 * st.skillLevel('logic');
      const pay = Math.round(st.wage * 0.5 * perf * (1 + (m.wage || 0)) * st.repMult);
      st.addMoney(pay); st.addJobXp(6 * perf * (1 + (m.jobXp || 0))); xp(g, 'logic', 5); st.stats.workHours += 1;
      gain(g, pay); g.audio.play('coin'); g.ui.toast(`1 hora de trabalho em casa: +§${pay}`, '💼');
    },
  },
  playGames: {
    label: 'Jogar no computador', icon: '🎮', dur: 12, pose: 'work',
    begin: (g, a) => fx(g, a, '🎮'),
    done: (g) => { need(g, 'fun', 32); },
  },
  work: {
    label: 'Trabalhar', icon: '💼', dur: 30, pose: null,      // pose: a do lugar (caixa, bancada, quadro…)
    slotOk: (g, inst, slot) => inst.type !== 'cashRegister' || slot.index === 0,   // o caixa fica do lado do operador
    can: (g) => {
      // o turno do jogador (se já tem emprego) decide o horário válido
      if (g.state && g.state.jobPlace) {
        const job = JOBS[g.state.jobPlace];
        const shift = g.state.jobShift;
        if (g.clock.weekday >= 6) return 'Fins de semana não há expediente.';
        if (!shiftActive(shift, g.clock)) return `Fora do turno ${job.shifts[shift].label} (${job.shifts[shift].hours})`;
        return null;
      }
      // sem emprego fixo: aceita turno do dia (seg–sáb, 9h–17h)
      if (!isWorkTime(g.clock)) return 'Fora do expediente (seg–sáb, das 9h às 17h). Candidate-se para turnos!';
      return null;
    },
    done: (g, a) => {
      const st = g.state, job = jobOf(a.inst);
      const placeId = Object.keys(JOBS).find((k) => JOBS[k] === job);
      const j = JOBS[placeId];
      // Primeira hora: assume o emprego (confirma a candidatura no local)
      if (!st.jobPlace) {
        const acc = st.acceptJob(placeId, g.clock);
        if (acc.ok) g.ui.toast(acc.msg, j.icon, 'gold');
      }
      const active = st.jobPlace === placeId ? st.jobShift : currentShift(g.clock);
      const shiftInfo = j.shifts[active];
      const perks = PERK_BONUS(st);
      const m = masteryAll(st);
      const perf = (0.5 + 0.5 * st.mood + 0.03 * st.skillLevel(j.skill)) * (1 + 0.05 * (perks.work || 0)) * (1 + (m.wage || 0));
      const pay = Math.round(st.jobWage() * perf * st.repMult);
      st.addMoney(pay); st.addJobXp(13 * perf * (1 + (m.jobXp || 0))); xp(g, j.skill, 5);
      st.addWorkHours(1, g.clock);
      st.earnings.total += pay; st.earnings.today += pay;
      // reputação cresce com trabalho bem feito; noite esgota mais
      st.addRep(0.6);
      need(g, 'energy', -8 * (shiftInfo.drain || 1)); need(g, 'fun', -6 * (shiftInfo.drain || 1));
      gain(g, pay); g.audio.play('coin');
      g.ui.toast(`1h no ${j.name} (${shiftInfo.label}): +§${pay}`, j.icon);
      if (!st.jobPlace && !g.runner.queue.length) g.runner.addFirst(new Action(g, 'work', { kind: 'furniture', inst: a.inst }));
    },
  },
  shoot: {
    label: 'Atirar', icon: '🎯', dur: 1.2, pose: 'shoot',
    begin: (g, a) => { g.audio.play('pop'); a.fxT = 0; },
    tick: (g, a, dt) => {
      // muzzle flash no início do disparo
      a.fxT -= dt;
      if (a.fxT <= 0 && a.t < 0.25) {
        a.fxT = 0.25;
        const p = a.player;
        const yaw = p.targetYaw || 0;
        const fx = p.x + Math.sin(yaw) * 0.5, fz = p.z + Math.cos(yaw) * 0.5;
        g.fx.emoji(fx, fz, '💥', { y: 1.3, dur: 0.25, rise: 0.1 });
        g.fx.emoji(fx, fz, '💨', { y: 1.2, dur: 0.35, rise: 0.05 });
        g.audio.play('pop');
      }
    },
    done: (g) => { need(g, 'fun', 6); need(g, 'energy', -3); },
  },
  paint: {
    label: 'Pintar um quadro', icon: '🎨', dur: 12, pose: 'paint',
    begin: (g, a) => fx(g, a, '🖌️'),
    done: (g, a) => {
      const st = g.state, m = masteryAll(st);
      const hol = st.todaysHoliday();
      const bonus = (a.inst && a.inst.item.bonus) || 1;
      const pay = Math.round((8 + 6 * st.skillLevel('creativity') + Math.floor(Math.random() * 7)) * bonus * (1 + (m.paintPay || 0) + (hol && hol.mod.art ? hol.mod.art : 0)));
      st.addMoney(pay); need(g, 'fun', 25); xp(g, 'creativity', Math.round(11 * (1 + (m.paintXp || 0)))); st.stats.paintings++;
      gain(g, pay); g.audio.play('coin'); g.ui.toast(`Você vendeu a pintura por §${pay}!`, '🖼️', 'gold');
    },
  },
  playGuitar: {
    label: 'Tocar violão', icon: '🎸', dur: 12, pose: 'play',
    begin: (g, a) => { g.net.send({ t: 'emote', kind: 'music' }); },
    done: (g) => { need(g, 'fun', 25); need(g, 'social', 10); xp(g, 'creativity', 7); },
  },
  workout: {
    label: 'Malhar', icon: '🏋️', dur: 12, pose: 'lift',
    begin: (g, a) => { g.audio.play('pop'); },
    done: (g) => {
      const m = masteryAll(g.state);
      const drain = 1 + (m.workoutDrain || 0);          // mastery reduz o desgaste
      need(g, 'fun', 9 * (1 + (m.workoutFun || 0))); need(g, 'hygiene', -18); need(g, 'energy', -9 * drain); need(g, 'hunger', -7);
      xp(g, 'fitness', Math.round(11 * (1 + (m.workoutXp || 0)))); g.state.stats.workouts++; g.ui.toast('Treino concluído!', '💪', 'good');
    },
  },
  chess: {
    label: 'Jogar xadrez', icon: '♟️', dur: 12, pose: 'sit',
    begin: (g, a) => fx(g, a, '♟️'),
    done: (g, a) => {
      need(g, 'fun', 15); xp(g, 'logic', 11);
      if (g.actors.near(a.player.x, a.player.z, 3, a.player)) { need(g, 'social', 14); g.ui.toast('Que partida boa!', '♟️', 'good'); }
    },
  },
  peopleWatch: {
    label: 'Observar o movimento', icon: '👀', dur: 8, pose: 'sit',
    done: (g) => { need(g, 'fun', 11); need(g, 'social', 7); },
  },
  danceRain: {
    label: 'Dançar na chuva', icon: '💃', dur: 8, pose: 'dance',
    can: (g) => (g.weather !== 'rain' ? 'Só dá para dançar na chuva quando chove' : g.indoors ? 'Saia de casa para dançar na chuva' : null),
    begin: (g, a) => { a.player.setPose('dance'); g.audio.play('pop'); g.fx.emoji(a.player.x, a.player.z, '💧'); a.fxT = 0.4; },
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 0.6;
      const p = a.player, dx = (Math.random() - 0.5) * 0.9, dz = (Math.random() - 0.5) * 0.9;
      g.fx.emoji(p.x, p.z, pick(['💧', '🎶', '🎵', '💃']), { y: 1.9, dur: 1.1, rise: 0.6, dx, dz });
    },
    done: (g) => {
      need(g, 'fun', 30); need(g, 'social', 8); need(g, 'energy', -4);
      g.state.stats.rainDances++;
      g.ui.toast('Dançar na chuva é libertador!', '🌧️', 'good');
    },
  },
  wish: {
    label: 'Pedir um desejo', icon: '🌠', dur: 3, cost: 1, pose: 'use',
    begin: (g, a) => fx(g, a, '✨'),
    done: (g) => {
      const r = Math.random();
      if (r < 0.12) { g.state.addMoney(60); g.ui.toast('O universo ouviu você! +§60', '🌠', 'gold'); g.audio.play('coin'); }
      else if (r < 0.5) { need(g, 'fun', 25); g.ui.toast('Desejo pedido com fé. Você se sente melhor.', '✨', 'good'); }
      else g.ui.toast('Só o tempo dirá…', '🌠');
    },
  },
  hugTree: {
    label: 'Abraçar a árvore', icon: '🌳', dur: 4, pose: 'hug',
    done: (g, a) => { need(g, 'fun', 9); g.ui.toast('A árvore também te abraçou.', '🌳', 'good'); },
  },
  smellFlowers: {
    label: 'Cheirar as flores', icon: '🌷', dur: 3, pose: 'use',
    done: (g) => { need(g, 'fun', 7); },
  },
  talkPlant: {
    label: 'Conversar com a planta', icon: '🪴', dur: 5, pose: 'talk',
    begin: (g, a) => g.labels.say(a.player, pick(['Oi, plantinha!', 'Como você está?', 'Você cresce tanto!'])),
    done: (g) => { need(g, 'social', 7); need(g, 'fun', 4); },
  },
  buySoda: {
    label: 'Comprar refrigerante', icon: '🥤', dur: 2, cost: 3, pose: 'use',
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '🥤'); },
    done: (g) => { need(g, 'hunger', 10); need(g, 'fun', 12); need(g, 'bladder', -12); },
  },
  browse: {
    label: 'Olhar a prateleira', icon: '🛍️', dur: 5, pose: 'use',
    done: (g) => { need(g, 'fun', 7); },
  },
  coffee: {
    label: 'Tomar café', icon: '☕', dur: 3, cost: 5, pose: 'use',
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '☕'); },
    done: (g) => { need(g, 'hunger', 12); need(g, 'energy', 26); need(g, 'bladder', -10); },
  },
  cake: {
    label: 'Comer bolo', icon: '🍰', dur: 4, cost: 9, pose: 'eat',
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '🍰'); },
    done: (g) => { need(g, 'hunger', 42); need(g, 'fun', 12); g.state.stats.meals++; },
  },
  shop: {
    label: 'Comprar presentes', icon: '🛍️', dur: 0.4, pose: 'use',
    done: (g) => g.ui.openShop(),
  },

  // ───────── Praia, rua e lazer
  sunbathe: {
    label: 'Pegar sol', icon: '🏖️', dur: 20, pose: 'sunbathe',
    can: (g) => (g.weather === 'rain' ? 'Não dá para pegar sol na chuva' : null),
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '☀️'); },
    done: (g) => { need(g, 'fun', 18); need(g, 'energy', 14); },
  },
  warmUp: {
    label: 'Aquecer as mãos', icon: '🔥', dur: 8, pose: 'warm',
    begin: (g, a) => fx(g, a, '🔥'),
    done: (g) => { need(g, 'fun', 9); need(g, 'social', 4); },
  },
  relax: {
    label: 'Descansar na rede', icon: '🛌', dur: 20, pose: 'relax',
    done: (g) => { need(g, 'energy', 18); need(g, 'fun', 10); },
  },
  look: {
    label: 'Observar a paisagem', icon: '👀', dur: 8, pose: 'look',
    done: (g) => { need(g, 'fun', 9); },
  },
  ferry: {
    label: 'Pegar a balsa', icon: '⛴️', dur: 2.5, pose: 'use', free: true,
    begin: (g, a) => { g.audio.play('click'); fx(g, a, '⛴️'); },
    done: (g, a) => {
      const isl = g.island, order = ['paraiso', 'litoral', 'metropole', 'suburbio'];
      g.ferryTo(order[(order.indexOf(isl) + 1) % order.length]);
    },
  },
  volleyball: {
    label: 'Jogar vôlei', icon: '🏐', dur: 12, pose: 'cheer',
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '🏐'); a.fxT = 0.5; },
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 0.7;
      const p = a.player;
      g.fx.emoji(p.x + Math.sin(p.yaw) * 0.6, p.z + Math.cos(p.yaw) * 0.6, '🏐', { y: 2.3 + Math.random() * 0.8, dur: 0.9, rise: 0.4 });
    },
    done: (g) => { need(g, 'fun', 26); need(g, 'energy', -8); xp(g, 'fitness', 5); },
  },
  buyFood: {
    label: 'Comprar um lanche', icon: '🌭', dur: 3, cost: 7, pose: 'use',
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '🌭'); },
    done: (g) => { need(g, 'hunger', 34); need(g, 'fun', 8); g.state.stats.meals++; },
  },
  swing: {
    label: 'Balançar', icon: '🎠', dur: 12, pose: 'swing',
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '🎠'); },
    done: (g) => { need(g, 'fun', 24); },
  },
  slide: {
    label: 'Escorregar', icon: '🛝', dur: 5, pose: 'slide',
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '🛝'); },
    done: (g) => { need(g, 'fun', 16); },
  },
  playSand: {
    label: 'Brincar na areia', icon: '🏖️', dur: 10, pose: 'playSand',
    begin: (g, a) => fx(g, a, '🪣'),
    done: (g) => { need(g, 'fun', 18); xp(g, 'creativity', 4); },
  },
  subway: {
    label: 'Pegar o metrô', icon: '🚇', dur: 2, pose: 'use', cost: 3,
    begin: (g, a) => { g.audio.play('click'); fx(g, a, '🚇'); },
    done: (g) => g.subwayTo(),
  },
  playPiano: {
    label: 'Tocar piano', icon: '🎹', dur: 14, pose: 'playKeys',
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '🎹'); a.fxT = 0.6; },
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 0.9;
      g.fx.emoji(a.player.x, a.player.z, pick(['🎵', '🎶', '🎼']), { y: 1.9, dur: 1.2, rise: 0.7 });
    },
    done: (g) => { need(g, 'fun', 26); xp(g, 'creativity', 8); },
  },
  dance: {
    label: 'Dançar', icon: '💃', dur: 10, pose: 'dance',
    begin: (g, a) => { g.audio.play('pop'); a.fxT = 0.4; },
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 0.7;
      const p = a.player;
      g.fx.emoji(p.x + (Math.random() - 0.5) * 0.9, p.z + (Math.random() - 0.5) * 0.9, pick(['🎶', '🎵', '💃', '🕺']), { y: 1.9, dur: 1.1, rise: 0.6 });
    },
    done: (g) => { need(g, 'fun', 24); need(g, 'energy', -5); },
  },

  // ───────────────────────── Encontros românticos
  // Requerem um parceiro (namorando/casado) por perto e um local apropriado.
  dateDine: {
    label: 'Sair para jantar', icon: '🍽️', dur: 14, pose: 'eatSit',
    can: (g) => (partnerNear(g) ? null : 'Você precisa de um parceiro por perto'),
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '💑'); const p = partnerNear(g); if (p) g.labels.say(p.a, pick(['Que noite especial!', 'Adoro jantar com você.', 'Cada momento com você é bom.']), 'npc'); },
    done: (g, a) => {
      const st = g.state, p = partnerNear(g);
      const m = masteryAll(st);
      st.addRel(relIdOf(p.a), p.a.name, { friend: 6, romance: 16 * (1 + (m.romance || 0)) }, !!p.a.isNpc);
      need(g, 'fun', 30); need(g, 'social', 22); need(g, 'hunger', 40);
      st.addRep(0.6); st.stats.dates++; st.remember('Jantar romântico com ' + p.a.name, 'social');
      g.audio.play('success'); g.ui.toast('Jantar inesquecível! 💑', '🍽️', 'gold');
      g.fx.hearts(g.player.x, g.player.z, 6);
    },
  },
  dateMovie: {
    label: 'Assistir filme juntos', icon: '🎬', dur: 18, pose: 'sit',
    can: (g) => (partnerNear(g) ? null : 'Você precisa de um parceiro por perto'),
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '🎬'); },
    done: (g, a) => {
      const st = g.state, p = partnerNear(g);
      st.addRel(relIdOf(p.a), p.a.name, { friend: 5, romance: 12 }, !!p.a.isNpc);
      need(g, 'fun', 36); need(g, 'social', 16);
      st.stats.movies++; st.stats.dates++; st.addRep(0.4);
      st.remember('Filme com ' + p.a.name, 'social');
      g.ui.toast('Filme a dois: dosagem de romance! 🎬', '🍿', 'gold');
    },
  },
  dateCoffee: {
    label: 'Café a dois', icon: '☕', dur: 10, pose: 'sit',
    can: (g) => (partnerNear(g) ? null : 'Você precisa de um parceiro por perto'),
    begin: (g, a) => { g.audio.play('buy'); fx(g, a, '☕'); },
    done: (g, a) => {
      const st = g.state, p = partnerNear(g);
      st.addRel(relIdOf(p.a), p.a.name, { friend: 5, romance: 8 }, !!p.a.isNpc);
      need(g, 'fun', 16); need(g, 'social', 18); need(g, 'energy', 10);
      st.stats.dates++; st.addRep(0.3);
      st.remember('Café com ' + p.a.name, 'social');
      g.ui.toast('Café tranquilo a dois ☕', '☕', 'good');
    },
  },
  dateWalk: {
    label: 'Passear a dois', icon: '🚶', dur: 12, pose: 'walk', free: true,
    can: (g) => (partnerNear(g) ? null : 'Você precisa de um parceiro por perto'),
    begin: (g, a) => { fx(g, a, '💕'); },
    done: (g, a) => {
      const st = g.state, p = partnerNear(g);
      st.addRel(relIdOf(p.a), p.a.name, { friend: 4, romance: 10 }, !!p.a.isNpc);
      need(g, 'fun', 20); need(g, 'social', 16); need(g, 'energy', -3);
      st.stats.dates++; st.addRep(0.3);
      st.remember('Passeio com ' + p.a.name, 'social');
      g.ui.toast('Um passeio a dois agradou! 💕', '🚶', 'good');
    },
  },

  // ───────────────────────── Horticultura
  plantSeed: {
    label: 'Plantar semente', icon: '🌱', dur: 4, cost: 5, pose: 'use',
    can: (g) => {
      const st = g.state, d = g.clock.day;
      if (st.garden.plantedDay === d) return 'Já plantou hoje';
      return st.mastery('gardening').freeSeeds ? null : (st.canAfford(5) ? null : '§5 para sementes');
    },
    begin: (g, a) => { fx(g, a, '🌱'); g.audio.play('pop'); },
    done: (g, a) => {
      const st = g.state, m = masteryAll(st);
      const cost = m.freeSeeds ? 0 : 5;
      if (cost > 0) st.spend(cost);
      st.plantCrop(g.clock.day);
      xp(g, 'gardening', 8);
      g.ui.toast('Semente plantada! Regue amanhã e colha no dia seguinte.', '🌱', 'good');
    },
  },
  waterPlant: {
    label: 'Regar a plantação', icon: '💧', dur: 3, pose: 'use',
    can: (g) => (g.state.garden.plantedDay === g.clock.day ? null : 'Não há planta para regar hoje'),
    begin: (g, a) => { g.audio.play('water'); fx(g, a, '💧'); },
    done: (g) => {
      const st = g.state;
      st.waterCrop(g.clock.day);
      xp(g, 'gardening', 5); need(g, 'fun', 6);
      g.ui.toast('Planta regada! Amanhã estará pronta para colher.', '💧', 'good');
    },
  },
  harvest: {
    label: 'Colherar a plantação', icon: '🧺', dur: 5, pose: 'use',
    can: (g) => (g.state.cropReady(g.clock.day) ? null : 'A planta ainda não está pronta (colhe amanhã)'),
    begin: (g, a) => { fx(g, a, '🧺'); g.audio.play('coin'); },
    done: (g) => {
      const st = g.state, m = masteryAll(st);
      const pay = st.harvestCrop(g.clock.day, m);
      st.addMoney(pay); xp(g, 'gardening', 12);
      st.stats.harvests = (st.stats.harvests || 0) + 1;
      st.addRep(0.2); st.remember('Colheita vendida (+§' + pay + ')', 'money');
      gain(g, pay); g.ui.toast(`Colheita! Produtos vendidos: +§${pay}`, '🧺', 'gold');
    },
  },

  // ───────────────────────── Jantar fora (restaurantes públicos)
  dineOut: {
    label: 'Jantar no restaurante', icon: '🍽️', dur: 12, cost: 35, pose: 'eatSit',
    can: (g) => (g.state.canAfford(35) ? null : '§35'),
    begin: (g, a) => { g.audio.play('buy'); g.audio.play('eat'); g.fx.emoji(a.inst.cx, a.inst.cz, '🍽️', { y: 1.0, dur: 4, rise: 0.05 }); },
    done: (g) => {
      const st = g.state, m = masteryAll(st);
      st.spend(35);
      need(g, 'hunger', 85 * (1 + (m.mealHunger || 0))); need(g, 'fun', 18); need(g, 'social', 10);
      st.stats.meals++; st.addRep(0.2);
      g.ui.toast('Uma refeição no restaurante!', '🍽️', 'good');
    },
  },

  // ───────────────────────── Truques de pet
  petTrick: {
    label: 'Ensinar truque', icon: '🐾', dur: 8, pose: 'use',
    can: (g) => (g.state.pet ? null : 'Você não tem um pet'),
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '🐾'); },
    done: (g) => {
      const st = g.state, P = g.pet;
      if (!st.pet || !P) return;
      st.pet.love = clamp(st.pet.love + 10, 0, 100);
      xp(g, 'charisma', 4);
      st.stats.petTrains = (st.stats.petTrains || 0) + 1;
      const tricks = ['Senta! 🐕', 'Dá a pata! 🐾', 'Roda! 🔄', 'Faz o morto! 🐾'];
      g.ui.toast(pick(tricks) + ' Seu pet aprendeu um truque!', '🐾', 'gold');
    },
  },

  // ───────────────────────── Treino com professor
  // Ação de ponto: treinar uma habilidade com um professor no local apropriado.
  train: {
    label: 'Treinar com professor', icon: '📚', dur: 14, cost: 25, pose: 'study',
    can: (g) => {
      const st = g.state;
      if (!st.canAfford(25)) return '§25';
      const lot = g.lotId ? LOT_BY_ID[g.lotId] : null;
      if (!lot) return 'Precisa estar num local de treino (escola, academia, biblioteca, restaurante, ateliê).';
      const ok = { school: ['logic', 'creativity'], library: ['logic'], gym: ['fitness'], restaurant: ['cooking'], studio: ['creativity'] };
      const skills = ok[lot.type];
      if (!skills) return 'Esse local não oferece treinamento.';
      if (!skills.includes(g.state._trainSkill)) return 'Essa habilidade não é ensinada aqui.';
      return null;
    },
    begin: (g, a) => { g.audio.play('pop'); fx(g, a, '📖'); },
    done: (g, a) => {
      const st = g.state, skill = st._trainSkill;
      const m = masteryAll(st);
      const xpGain = Math.round(30 * (1 + (m.studyXp || 0)) * st.repMult);
      st.spend(25);
      st.addSkill(skill, xpGain);
      need(g, 'fun', 6); need(g, 'energy', -4);
      st.stats.studies++;
      st.addRep(0.3);
      g.ui.toast(`Treino com professor: +${xpGain} XP em ${SKILL_NAMES[skill]}.`, '📚', 'gold');
    },
  },

  // ───────────────────────── Pesca
  fish: {
    label: 'Pescar', icon: '🎣', dur: 10, cost: 5, pose: 'use',
    can: (g) => {
      const st = g.state;
      if (!st.mastery('fishing').freeFish && !st.canAfford(5)) return '§5';
      const lot = g.lotId ? LOT_BY_ID[g.lotId] : null;
      if (!lot || !['beach', 'port'].includes(lot.type)) return 'Precisa estar na praia ou no porto para pescar.';
      return null;
    },
    begin: (g, a) => { g.audio.play('water'); a.fxT = 0; },
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 1.0;
      g.fx.emoji(a.player.x, a.player.z, pick(['🎣', '💧', '🐟']), { y: 1.6, dur: 0.9, rise: 0.3 });
    },
    done: (g) => {
      const st = g.state, m = masteryAll(st);
      const free = m.freeFish;
      if (!free) st.spend(5);
      const catchChance = Math.min(0.95, 0.75 + (m.fishCatch || 0));
      const catch_ = Math.random() < catchChance;
      if (catch_) {
        const pay = Math.round((12 + st.skillLevel('fishing') * 5) * (1 + (m.fishPay || 0)));
        st.addMoney(pay);
        need(g, 'hunger', 20); need(g, 'fun', 14);
        st.stats.fishes = (st.stats.fishes || 0) + 1;
        st.addRep(0.2);
        g.audio.play('coin');
        g.ui.toast(`Pesca realizada! Vendeu peixe: +§${pay}`, '🐟', 'gold');
      } else {
        need(g, 'fun', 6);
        g.ui.toast('Nada hoje… tente outra hora.', '🎣');
      }
      xp(g, 'fishing', 9);
    },
  },

  // ───────────────────────── Festa em casa (encontro em grupo)
  party: {
    label: 'Dar uma festa', icon: '🎉', dur: 20, cost: 40, pose: 'party',
    can: (g) => {
      const st = g.state;
      if (!st.canAfford(40)) return '§40';
      const lot = g.lotId ? LOT_BY_ID[g.lotId] : null;
      if (!lot || lot.type !== 'house') return 'A festa só pode ser na sua casa.';
      const guests = partyGuests(g);
      if (guests.length < 1) return 'Não há ninguém por perto para convidar.';
      return null;
    },
    begin: (g, a) => { g.audio.play('buy'); a.fxT = 0; a.guests = partyGuests(g); },
    tick: (g, a, dt) => {
      a.fxT -= dt;
      if (a.fxT > 0) return;
      a.fxT = 0.8;
      g.fx.emoji(a.player.x, a.player.z, pick(['🎉', '🎊', '🎶', '🍾']), { y: 2.0, dur: 1.0, rise: 0.5 });
    },
    done: (g, a) => {
      const st = g.state, guests = a.guests || [];
      st.spend(40);
      // cada convidado ganha relação e o jogador ganha social/diversão
      for (const guest of guests) {
        st.addRel(relIdOf(guest), guest.name, { friend: 6, romance: guest.romance ? 3 : 0 }, !!guest.isNpc);
      }
      need(g, 'fun', 45); need(g, 'social', 35);
      xp(g, 'charisma', 10);
      st.stats.parties = (st.stats.parties || 0) + 1;
      st.addRep(2);
      st.remember(`Festa em casa com ${guests.length} convidados`, 'social');
      g.audio.play('success');
      g.ui.toast(`Festa animada! ${guests.length} convidados, +reputação.`, '🎉', 'gold');
      g.overlay.confetti(g.player.x, g.player.z);
    },
  },
};

/** Ações sociais (alvo = outro personagem). */
export const SOCIAL = {
  chat: {
    label: 'Conversar', icon: '💬', dur: 6, pose: 'talk', line: 'chat', stat: 'chats',
    fx: { friend: 4 }, needs: { social: 18, fun: 4 }, xp: { charisma: 5 },
  },
  compliment: {
    label: 'Elogiar', icon: '🌟', dur: 4, pose: 'talk', line: 'compliment',
    fx: { friend: 6 }, needs: { social: 12 }, xp: { charisma: 4 },
  },
  joke: {
    label: 'Contar piada', icon: '😂', dur: 5, pose: 'talk', line: 'joke',
    fx: { friend: 5 }, needs: { social: 14, fun: 10 }, xp: { charisma: 5 },
  },
  insult: {
    label: 'Falar mal', icon: '😠', dur: 4, pose: 'angry', line: 'insult',
    fx: { friend: -12 }, needs: { social: 3 },
  },
  wave: {
    label: 'Acenar', icon: '👋', dur: 2.5, pose: 'wave', line: 'greet',
    fx: { friend: 2 }, needs: { social: 4 },
  },
  hug: {
    label: 'Abraço', icon: '🤗', dur: 3, pose: 'hug', consent: true, line: 'hug', hearts: true,
    req: (r) => (r.friend >= 20 ? null : 'Amizade 20+'),
    fx: { friend: 6, romance: 2 }, needs: { social: 20, fun: 5 },
  },
  flirt: {
    label: 'Paquerar', icon: '😏', dur: 5, pose: 'talk', consent: true, line: 'flirt', hearts: true,
    req: (r) => (r.friend >= 25 ? null : 'Amizade 25+'),
    fx: { friend: 2, romance: 9 }, needs: { social: 12, fun: 8 }, xp: { charisma: 6 },
  },
  kiss: {
    label: 'Beijo', icon: '💋', dur: 3, pose: 'kiss', consent: true, line: 'kiss', hearts: true, stat: 'kisses',
    req: (r) => (r.romance >= 30 ? null : 'Romance 30+'),
    fx: { friend: 2, romance: 10 }, needs: { social: 18, fun: 15 },
  },
  date: {
    label: 'Pedir encontro', icon: '🌹', dur: 10, pose: 'talk', consent: true, line: 'chat', hearts: true,
    req: (r) => (r.romance >= 20 ? null : 'Romance 20+'),
    fx: { friend: 5, romance: 10 }, needs: { social: 30, fun: 25 },
  },
  askOut: {
    label: 'Pedir namoro', icon: '💘', dur: 5, pose: 'love', consent: true, line: 'chat', hearts: true, setStatus: 'dating',
    req: (r) => (r.romance >= 60 ? null : 'Romance 60+'),
    fx: { friend: 5, romance: 10 }, needs: { social: 25, fun: 20 },
  },
  propose: {
    label: 'Pedir em casamento', icon: '💍', dur: 6, pose: 'love', consent: true, line: 'chat', hearts: true, setStatus: 'married',
    req: (r, st) => (r.romance >= 90 ? (st.items.ring > 0 ? null : 'Você precisa de um anel 💍 (loja)') : 'Romance 90+'),
    fx: { friend: 10, romance: 10 }, needs: { social: 30, fun: 30 },
  },
  gift: {
    label: 'Dar presente', icon: '🎁', dur: 3, pose: 'use', line: 'gift', gift: true,
    fx: { friend: 0 }, needs: { social: 10 },
  },
};
for (const [id, d] of Object.entries(SOCIAL)) d.id = id;

export const relIdOf = (actor) => (actor.isNpc ? 'npc:' + actor.id : 'p:' + actor.uid);

/** Aplica os efeitos de uma ação social sobre o estado local. */
export function applySocial(g, def, relId, name, isNpc, giftId = null) {
  const st = g.state;
  const m = masteryAll(st);
  const mult = (1 + 0.1 * st.skillLevel('charisma')) * (1 + (m.social || 0));
  if (def.needs) for (const k in def.needs) st.addNeed(k, def.needs[k] * (k === 'social' ? mult : 1));
  if (def.xp) for (const k in def.xp) st.addSkill(k, def.xp[k]);
  const f = { friend: def.fx.friend || 0, romance: def.fx.romance || 0 };
  if (giftId && GIFTS[giftId]) {
    f.friend += GIFTS[giftId].friend; f.romance += GIFTS[giftId].romance;
    st.items[giftId] = Math.max(0, st.items[giftId] - 1);
    st.stats.gifts++;
  }
  const hol = st.todaysHoliday();
  const holRom = hol && hol.mod.romance ? hol.mod.romance : 0;
  // Reputação influencia a receptividade: quem é bem quisto ganha mais amizade,
  // quem é desconhecido/arrogante recebe menos. O efeito se amplia com o nível.
  const repFactor = 0.78 + 0.42 * (st.reputation / 100);   // 0.78 (desconhecido) .. 1.20 (lenda)
  const r = st.addRel(relId, name, {
    friend: f.friend * (f.friend > 0 ? mult * (1 + (m.friend || 0)) * repFactor : 1),
    romance: f.romance * (1 + (m.romance || 0) + holRom) * repFactor,
  }, isNpc);
  if (def.setStatus) r.status = def.setStatus;
  if (def.stat) st.stats[def.stat]++;
  // Reputação: interações positivas ajudam, negativas (briga/insult) prejudicam.
  const netFriend = (f.friend || 0);
  if (netFriend > 0) st.addRep(0.25);
  else if (def.id === 'insult') st.addRep(-0.4);
  // Memória dos marcos sociais
  if (def.setStatus) st.remember(`${name}: ${def.setStatus === 'married' ? 'casou com você' : 'namorou com você'}`, 'social');
  else if (netFriend > 0 && r.friend >= 50 && r.friend - (def.fx.friend || 0) < 50) st.remember(`Fez amizade com ${name}`, 'social');
  return r;
}

/** Motivo pelo qual uma ação não pode ser feita (ou null se pode). */
export function actionBlock(g, id, target) {
  const st = g.state;
  if (ACTIONS[id]) {
    const d = ACTIONS[id];
    if (d.cost && !st.canAfford(d.cost)) return `§${d.cost}`;
    if (d.can) return d.can(g, target);
    return null;
  }
  const d = SOCIAL[id];
  if (!d) return 'Indisponível';
  const relId = target.kind === 'actor' ? relIdOf(target.actor) : null;
  const r = relId ? st.rels[relId] : null;
  if (d.req) {
    const why = d.req(r || { friend: 0, romance: 0 }, st);
    if (why) return why;
  }
  return null;
}

export class Action {
  constructor(game, id, target, opts = {}) {
    this.game = game;
    this.id = id;
    this.def = ACTIONS[id] || SOCIAL[id];
    this.target = target;
    this.opts = opts;
    this.label = opts.label || this.def.label;
    this.icon = opts.icon || this.def.icon;
    this.phase = 'idle';
    this.t = 0; this.progress = 0; this.wait = 0; this.repath = 0;
    this.done = false; this.failed = false;
    this.inst = null; this.actor = null; this.slot = null;
  }

  get player() { return this.game.player; }
  get social() { return !!SOCIAL[this.id]; }
  /** Custo desta ação (algumas são encadeadas sem custo, como comer a refeição que acabou de cozinhar). */
  get cost() { return this.opts.free ? 0 : (this.def.cost || 0); }

  begin() {
    const g = this.game, def = this.def, p = this.player;
    if (p.riding && this.id !== 'walk') g.dismount(true);      // só se pedala para ações de andar
    if (this.target.kind === 'point') {
      if (!this._goTo(this.target.x, this.target.z, { pose: 'idle' })) this.fail('Não dá para chegar até lá.');
      else this.phase = 'move';
      return;
    }
    if (this.target.kind === 'furniture') {
      this.inst = this.target.inst;
      if (!this.inst || this.inst.dead) { this.fail('Esse objeto não existe mais.'); return; }
      if (def.resolve) {
        const r = def.resolve(g, this.inst, this);
        if (r && r.inst) this.inst = r.inst;
      }
      this.slot = this._pickSlot(this.inst);
      if (!this.slot) { this.fail('Não há lugar livre para usar isso.'); return; }
      const goal = { yaw: this.slot.yaw, pose: def.pose || this.slot.pose };
      let tx = this.slot.x, tz = this.slot.z;
      if (goal.pose === 'sleep') { tx += Math.sin(goal.yaw) * 0.85; tz += Math.cos(goal.yaw) * 0.85; }
      if (!this._goTo(tx, tz, goal)) this.fail('Não dá para chegar até lá.');
      else this.phase = 'move';
      return;
    }
    if (this.target.kind === 'actor') {
      this.actor = this.target.actor;
      this.phase = 'chase';
      this.repath = 0;
      return;
    }
    this.fail('Alvo inválido.');
  }

  _pickSlot(inst) {
    const p = this.player;
    let best = null, bd = Infinity;
    for (const s of inst.slots) {
      if (this.def.slotOk && !this.def.slotOk(this.game, inst, s)) continue;
      if (this.game.actors.near(s.x, s.z, 0.7, p)) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  _goTo(x, z, goal) {
    const g = this.game, p = this.player, pf = g.world.pf;
    const r = pf.pathTo(Math.floor(p.x), Math.floor(p.z), x, z);
    if (!r) return false;
    const pts = pf.smooth(p.x, p.z, r.points);
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(last.x - x, last.z - z) > 0.01) pts.push({ x, z });
    p.follow(pts, goal);
    return true;
  }

  update(dt) {
    if (this.phase === 'move') {
      if (this.inst && this.inst.dead) { this.fail('O objeto foi removido.'); return; }
      if (this.player.arrived) this._startUse();
      return;
    }
    if (this.phase === 'chase') { this._chase(dt); return; }
    if (this.phase === 'wait') {
      this.wait += dt;
      if (this.actor) this.player.targetYaw = Math.atan2(this.actor.x - this.player.x, this.actor.z - this.player.z);
      if (this.wait > 25) this.fail(`${this.actor ? this.actor.name : 'A pessoa'} não respondeu.`);
      return;
    }
    if (this.phase === 'use') {
      const def = this.def;
      this.t += dt;
      if (def.dur) this.progress = Math.min(1, this.t / def.dur);
      if (def.tick) def.tick(this.game, this, dt);
      if (def.until && def.until(this.game, this)) { this._complete(); return; }
      if (def.dur && this.t >= def.dur) this._complete();
    }
  }

  _startUse() {
    const def = this.def, g = this.game;
    if (this.cost && !g.state.spend(this.cost)) { this.fail('Dinheiro insuficiente.'); return; }
    this.phase = 'use';
    this.t = 0;
    if (def.begin) def.begin(g, this);
    if (def.dur === 0) this._complete();
  }

  _chase(dt) {
    const a = this.actor, p = this.player;
    if (!a || a.gone || a.visible === false) { this.fail('Essa pessoa não está mais aqui.'); return; }
    const d = Math.hypot(a.x - p.x, a.z - p.z);
    if (d < 1.45 * K || (p.arrived && d < 3.4 * K)) {
      p.stop();
      this._startSocial();
      return;
    }
    this.repath -= dt;
    if (this.repath <= 0 || p.arrived) {
      this.repath = 0.5;
      const k = 1.1 / d;
      if (!this._goTo(a.x + (p.x - a.x) * k, a.z + (p.z - a.z) * k, { pose: 'idle' })) this.fail('Não dá para chegar até essa pessoa.');
    }
  }

  _startSocial() {
    const def = this.def, g = this.game, a = this.actor, p = this.player;
    p.targetYaw = Math.atan2(a.x - p.x, a.z - p.z);
    p.setPose('idle');
    if (a.isNpc) {
      g.net.send({ t: 'npc', id: a.id, dur: def.dur + 1.5, x: p.x, z: p.z });
      this._beginSocialUse();
      return;
    }
    g.net.send({ t: 'invite', to: a.uid, kind: this.id, gift: this.opts.giftId || null });
    if (!def.consent) { this._beginSocialUse(); return; }
    this.phase = 'wait';
    this.wait = 0;
    g.ui.toast(`Pedido enviado para ${a.name}…`, '💌');
  }

  /** Resposta do outro jogador a um pedido. */
  onReply(ok) {
    if (this.phase !== 'wait') return;
    if (ok) this._beginSocialUse();
    else this.fail(`${this.actor ? this.actor.name : 'A pessoa'} recusou.`);
  }

  _beginSocialUse() {
    const def = this.def, g = this.game, a = this.actor, p = this.player;
    this.phase = 'use';
    this.t = 0;
    p.stop();
    p.setPose(def.pose);
    p.targetYaw = Math.atan2(a.x - p.x, a.z - p.z);
    g.labels.say(p, pick(PLAYER_LINES[this.id] || ['…']));
    if (!a.isNpc) g.net.send({ t: 'emote', kind: 'react', to: a.uid, act: this.id });
    if (a.isNpc) {
      let line = pick(NPC_LINES[def.line] || NPC_LINES.chat);
      if (def.setStatus) line = this.id === 'propose' ? 'SIM! Claro que sim! 💍' : 'Sim! Vamos namorar! 💘';
      // Reputação: moradores reconhecem quem é bem quisto na cidade.
      const rep = g.state.reputation;
      if (rep >= 70 && !def.setStatus) {
        line = pick([
          'Ah, o(a) famoso(a) da cidade! Aqui é sempre um prazer.',
          'Olha só quem passou — todo mundo conhece você por aqui!',
          'Oi! Já ouvi muito bem de você por aí.',
        ]);
      } else if (rep < 20 && (def.id === 'chat' || def.id === 'wave')) {
        line = pick(['Hm, não temos muita intimidade ainda…', 'Aí está você. Não conheço bem.']);
      }
      g.labels.say(a, line, 'npc');
    }
    if (def.hearts) g.fx.hearts((p.x + a.x) / 2, (p.z + a.z) / 2, 4);
    if (this.id === 'kiss' || def.setStatus) g.audio.play('kiss');
    else if (this.id === 'gift') g.audio.play('buy');
    else g.audio.play('pop');
  }

  _complete() {
    const def = this.def, g = this.game;
    if (this.social) {
      const a = this.actor;
      if (a) {
        const r = applySocial(g, def, relIdOf(a), a.name, !!a.isNpc, this.opts.giftId);
        if (def.setStatus) {
          g.ui.toast(this.id === 'propose' ? `💍 Você casou com ${a.name}!` : `💘 Você e ${a.name} estão namorando!`, '💖', 'gold');
          g.audio.play('levelup'); g.fx.hearts(g.player.x, g.player.z, 10);
        } else if (this.id === 'gift') {
          g.ui.toast(`${a.name} adorou o presente!`, '🎁', 'good');
        } else if (r.friend >= 20 && r.friend - (def.fx.friend || 0) < 20) {
          g.ui.toast(`🤝 ${a.name} agora é seu amigo!`, '🎉', 'good'); g.audio.play('success');
        } else if (r.romance >= 60 && r.romance - (def.fx.romance || 0) < 60 && !r.status) {
          g.ui.toast(`🔥 ${a.name} está caidinho(a) por você!`, '💕', 'gold');
        }
      }
      if (g.player.pose !== 'idle') g.player.setPose('idle');
    } else if (def.done) def.done(g, this);
    this.done = true;
  }

  cancel() {
    const g = this.game, p = this.player;
    if (this.phase === 'use' && this.def.cancel) this.def.cancel(g, this);
    p.stop();
    if (this.phase === 'use' || this.phase === 'wait') p.setPose('idle');
    this.done = true;
    this.cancelled = true;
  }

  fail(msg) {
    this.failed = true;
    this.player.stop();
    if (msg) { this.game.ui.toast(msg, '⚠️', 'bad'); this.game.audio.play('fail'); }
  }
}

export class ActionRunner {
  constructor(game) {
    this.game = game;
    this.queue = [];
    this.current = null;
    this.idle = 0;
    this.paused = false;
  }

  add(action) {
    if (this.queue.length >= 5) { this.game.ui.toast('Sua fila de ações está cheia.', '⚠️'); return false; }
    this.queue.push(action);
    return true;
  }

  addFirst(action) {
    this.queue.unshift(action);
  }

  clear() {
    if (this.current) this.current.cancel();
    this.current = null;
    this.queue.length = 0;
    this.idle = 0;
  }

  cancelCurrent() {
    if (this.current) { this.current.cancel(); this.current = null; }
  }

  cancelAt(index) {
    if (index === 0) { this.cancelCurrent(); return; }
    this.queue.splice(index - 1, 1);
  }

  get busy() { return !!this.current || this.queue.length > 0; }
  get asleep() { return !!(this.current && this.current.def.sleep && this.current.phase === 'use'); }

  list() {
    return this.current ? [this.current, ...this.queue] : this.queue.slice();
  }

  update(dt) {
    if (this.paused) return;
    if (!this.current) {
      if (this.queue.length) {
        this.current = this.queue.shift();
        this.idle = 0;
        this.current.begin();
      } else {
        this.idle += dt;
        if (this.idle > 2.5) { this.idle = 0; this.game.autonomyThink(); }
        return;
      }
    }
    const a = this.current;
    a.update(dt);
    if (a.done || a.failed) {
      if (this.current === a) this.current = null;
      this.idle = 0;
    }
  }
}

export { PLAYER_LINES, clamp, partnerNear, partyGuests };
