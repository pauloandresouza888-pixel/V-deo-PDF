// Estado do jogador: necessidades, dinheiro, habilidades, carreira, relacionamentos, metas.

import { clamp, Emitter } from './util.js';

export const NEEDS = [
  { id: 'hunger', name: 'Fome', icon: '🍔', color: '#f4a261', decay: 0.062 },
  { id: 'energy', name: 'Energia', icon: '⚡', color: '#f2b705', decay: 0.046 },
  { id: 'hygiene', name: 'Higiene', icon: '🧼', color: '#3fb6e8', decay: 0.055 },
  { id: 'bladder', name: 'Banheiro', icon: '🚽', color: '#7bc47f', decay: 0.080 },
  { id: 'fun', name: 'Diversão', icon: '🎮', color: '#f78fb3', decay: 0.062 },
  { id: 'social', name: 'Social', icon: '💬', color: '#a78bfa', decay: 0.052 },
];
export const NEED_BY_ID = Object.fromEntries(NEEDS.map((n) => [n.id, n]));

export const SKILLS = [
  { id: 'cooking', name: 'Culinária', icon: '🍳', desc: 'Refeições melhores.' },
  { id: 'charisma', name: 'Carisma', icon: '💬', desc: 'Relações sociais mais fortes.' },
  { id: 'logic', name: 'Lógica', icon: '🧠', desc: 'Produtividade no trabalho.' },
  { id: 'fitness', name: 'Fitness', icon: '💪', desc: 'Mais disposição.' },
  { id: 'creativity', name: 'Criatividade', icon: '🎨', desc: 'Pinturas mais valiosas.' },
];
// XP necessário para atingir cada nível (0..10)
export const SKILL_XP = [0, 15, 40, 80, 140, 220, 320, 450, 600, 800, 1000];

export const CAREER = [
  { title: 'Estagiário', wage: 12, xp: 0 },
  { title: 'Assistente', wage: 18, xp: 120 },
  { title: 'Analista', wage: 26, xp: 300 },
  { title: 'Coordenador', wage: 36, xp: 600 },
  { title: 'Gerente', wage: 50, xp: 1000 },
  { title: 'Diretor', wage: 70, xp: 1600 },
  { title: 'Presidente', wage: 100, xp: 2500 },
];

/**
 * Locais de trabalho. O salário por hora é o do cargo × multiplicador do lugar × turno × desempenho
 * (humor + habilidade do lugar). Cada emprego oferece dois turnos.
 */
export const JOBS = {
  escritorio: { name: 'Escritório', icon: '🏢', skill: 'logic', mult: 1.0,
    shifts: { day: { mult: 1.0, label: 'Dia', hours: '9h–17h', drain: 1.0 }, night: { mult: 1.35, label: 'Noite', hours: '17h–24h', drain: 1.4 } } },
  mercado: { name: 'Mercado', icon: '🛒', skill: 'charisma', mult: 0.9,
    shifts: { day: { mult: 1.0, label: 'Dia', hours: '9h–17h', drain: 1.0 }, night: { mult: 1.3, label: 'Noite', hours: '17h–24h', drain: 1.35 } } },
  restaurante: { name: 'Restaurante', icon: '🍽️', skill: 'cooking', mult: 1.0,
    shifts: { day: { mult: 1.0, label: 'Dia', hours: '9h–17h', drain: 1.0 }, night: { mult: 1.3, label: 'Noite', hours: '17h–24h', drain: 1.35 } } },
  hospital: { name: 'Hospital', icon: '🏥', skill: 'logic', mult: 1.25,
    shifts: { day: { mult: 1.0, label: 'Dia', hours: '9h–17h', drain: 1.1 }, night: { mult: 1.4, label: 'Noite', hours: '17h–24h', drain: 1.5 } } },
  escola: { name: 'Escola', icon: '🏫', skill: 'creativity', mult: 1.1,
    shifts: { day: { mult: 1.0, label: 'Dia', hours: '9h–17h', drain: 1.0 }, night: { mult: 1.25, label: 'Noite', hours: '17h–24h', drain: 1.3 } } },
  fabrica: { name: 'Fábrica', icon: '🏭', skill: 'fitness', mult: 1.0,
    shifts: { day: { mult: 1.0, label: 'Dia', hours: '8h–16h', drain: 1.1 }, night: { mult: 1.4, label: 'Noite', hours: '16h–23h', drain: 1.5 } } },
};
/** Local de trabalho de um objeto (o campo `job` do item ou o lote onde ele está). */
export const jobOf = (inst) => JOBS[(inst && inst.item && inst.item.job) || (inst && inst.lot)] || JOBS.escritorio;

/** Define se um turno está ativo no horário atual (seg–sáb; a noite engloba até 24h). */
export function shiftActive(shift, clock) {
  if (shift === 'night') {
    // turno da noite: seg–sáb, das 17h até o fim do dia (ou a partir das 16h na fábrica)
    return clock.weekday < 6 && clock.hour >= 16;
  }
  // turno do dia: seg–sáb, até as 17h
  return clock.weekday < 6 && clock.hour < 17;
}
/** Qual turno está ativo num horário (para sugestão no emprego). */
export function currentShift(clock) { return shiftActive('night', clock) ? 'night' : 'day'; }

export const GIFTS = {
  flowers: { name: 'Flores', icon: '💐', price: 20, friend: 8, romance: 6 },
  chocolate: { name: 'Chocolate', icon: '🍫', price: 15, friend: 6, romance: 3 },
  teddy: { name: 'Ursinho', icon: '🧸', price: 45, friend: 12, romance: 10 },
  ring: { name: 'Anel', icon: '💍', price: 300, friend: 5, romance: 25 },
};

/** Equipamento do jogador (comprado na loja). */
export const BIKE = { name: 'Bicicleta', icon: '🚲', price: 180 };

export const isWorkTime = (clock) => clock.weekday < 5 && clock.hour >= 9 && clock.hour < 17;
export const isWeekend = (clock) => clock.weekday >= 6;

/** Preço do táxi conforme a distância (em metros). */
export const taxiFare = (d) => Math.max(5, Math.min(30, Math.round(5 + d * 0.07)));

export const PET_KINDS = {
  dog: { name: 'Cachorro', icon: '🐶', sound: 'bark', defaultName: 'Bolinha' },
  cat: { name: 'Gato', icon: '🐱', sound: 'meow', defaultName: 'Mimi' },
};

export const GOALS = [
  { id: 'eat', icon: '🍔', text: 'Coma alguma coisa', reward: 20, test: (s) => s.stats.meals >= 1 },
  { id: 'sleep', icon: '😴', text: 'Durma na sua cama', reward: 20, test: (s) => s.stats.sleeps >= 1 },
  { id: 'shower', icon: '🚿', text: 'Tome um banho', reward: 20, test: (s) => s.stats.showers >= 1 },
  { id: 'meet', icon: '👋', text: 'Conheça um vizinho: converse com alguém', reward: 30, test: (s) => s.stats.chats >= 1 },
  { id: 'work', icon: '💼', text: 'Trabalhe no escritório (seg–sex, das 9h às 17h)', reward: 60, test: (s) => s.stats.workHours >= 1 },
  { id: 'buy', icon: '🛋️', text: 'Compre um móvel e decore a sua casa', reward: 50, test: (s) => s.stats.furnitureBought >= 1 },
  { id: 'paint', icon: '🎨', text: 'Pinte um quadro no cavalete', reward: 60, test: (s) => s.stats.paintings >= 1 },
  { id: 'gym', icon: '🏋️', text: 'Malhe na academia', reward: 60, test: (s) => s.stats.workouts >= 1 },
  { id: 'friend', icon: '🤝', text: 'Faça um amigo (amizade 20 ou mais)', reward: 80, test: (s) => Object.values(s.rels).some((r) => r.friend >= 20) },
  { id: 'gift', icon: '🎁', text: 'Dê um presente a alguém', reward: 80, test: (s) => s.stats.gifts >= 1 },
  { id: 'skill', icon: '⭐', text: 'Alcance o nível 2 em qualquer habilidade', reward: 80, test: (s) => Object.values(s.skills).some((xp) => skillLevelFromXp(xp) >= 2) },
  { id: 'promo', icon: '📈', text: 'Consiga uma promoção no trabalho', reward: 150, test: (s) => s.job.level >= 1 },
  { id: 'house', icon: '🏡', text: 'Tenha 15 móveis na sua casa', reward: 150, test: (s, ctx) => (ctx.furnitureCount || 0) >= 15 },
  { id: 'love', icon: '💘', text: 'Comece a namorar', reward: 200, test: (s) => Object.values(s.rels).some((r) => r.status === 'dating' || r.status === 'married') },
  { id: 'movie', icon: '🎬', text: 'Assista a um filme no cinema', reward: 60, test: (s) => s.stats.movies >= 1 },
  { id: 'study', icon: '✏️', text: 'Estude na escola ou na biblioteca', reward: 60, test: (s) => s.stats.studies >= 1 },
  { id: 'haircut', icon: '💈', text: 'Corte o cabelo na barbearia', reward: 60, test: (s) => s.stats.haircuts >= 1 },
  { id: 'rich', icon: '💰', text: 'Tenha § 5.000', reward: 300, test: (s) => s.money >= 5000 },
  { id: 'rain', icon: '🌧️', text: 'Dance na chuva', reward: 50, test: (s) => s.stats.rainDances >= 1 },
  { id: 'bike', icon: '🚲', text: 'Compre uma bicicleta', reward: 40, test: (s) => s.items.bike >= 1 },
  { id: 'ride', icon: '🚴', text: 'Pedale 300 metros', reward: 60, test: (s) => s.stats.bikeDist >= 300 },
  { id: 'taxi', icon: '🚕', text: 'Pegue um táxi', reward: 30, test: (s) => s.stats.taxiRides >= 1 },
  { id: 'pet', icon: '🐾', text: 'Adote um pet', reward: 40, test: (s) => !!s.pet },
  { id: 'petplay', icon: '🎾', text: 'Brinque com seu pet 3 vezes', reward: 60, test: (s) => s.stats.petPlays >= 3 },
];

export function skillLevelFromXp(xp) {
  let lv = 0;
  for (let i = 1; i < SKILL_XP.length; i++) if (xp >= SKILL_XP[i]) lv = i;
  return lv;
}

const DEFAULT_STATS = {
  meals: 0, sleeps: 0, showers: 0, chats: 0, workHours: 0, workHoursToday: 0, workDay: 0, furnitureBought: 0, paintings: 0,
  workouts: 0, gifts: 0, kisses: 0, movies: 0, studies: 0, haircuts: 0, rainDances: 0, bikeDist: 0, taxiRides: 0, petPets: 0, petPlays: 0, petFeeds: 0,
};

export class PlayerState extends Emitter {
  constructor() {
    super();
    this.reset();
  }

  reset() {
    this.name = 'Morador';
    this.look = { avatar: 'Female_Adult_01', height: 1 };
    this.needs = { hunger: 78, energy: 86, hygiene: 84, bladder: 80, fun: 68, social: 60 };
    this.money = 600;
    this.job = { level: 0, xp: 0 };
    this.skills = { cooking: 0, charisma: 0, logic: 0, fitness: 0, creativity: 0 };
    this.rels = {};
    this.items = { flowers: 0, chocolate: 0, teddy: 0, ring: 0, bike: 0 };
    this.pet = null;             // { kind: 'dog' | 'cat', name, hunger, love, energy, color }
    this.mealReady = false;      // há uma refeição cozida esperando para ser comida na mesa
    this.goals = {};
    this.stats = { ...DEFAULT_STATS };
    // Emprego (carreira): cargo atribuído + vínculo com o local/turno
    this.jobTitle = null;              // índice do CAREER já adquirido
    this.jobPlace = null;              // chave do JOBS onde o jogador atua
    this.jobShift = 'day';             // turno ativo do emprego: 'day' | 'night'
    this.jobAvailable = {};            // { lugarId: true } — vagas abertas (prazo)
    this.applyMsg = {};                // { lugarId: msg } mensagens de candidatura
    this.workHistory = {};             // { diaYMD: horas } horas trabalhadas por dia
    this.earnings = { total: 0, today: 0 };
    this._lastPromotion = null;
    this.autonomy = 1;
    this.lastBillDay = 1;
    this.settings = { sound: true, music: false };
    this.tutorial = {};
  }

  load(s) {
    if (!s || typeof s !== 'object') return;
    if (typeof s.name === 'string') this.name = s.name.slice(0, 16);
    if (s.look && typeof s.look === 'object') this.look = { ...this.look, ...s.look };
    if (s.needs && typeof s.needs === 'object') {
      for (const n of NEEDS) if (Number.isFinite(s.needs[n.id])) this.needs[n.id] = clamp(s.needs[n.id], 0, 100);
    }
    if (Number.isFinite(s.money)) this.money = Math.round(s.money);
    if (s.job && typeof s.job === 'object') {
      if (Number.isInteger(s.job.level)) this.job.level = clamp(s.job.level, 0, CAREER.length - 1);
      if (Number.isFinite(s.job.xp)) this.job.xp = Math.max(0, s.job.xp);
    }
    if (typeof s.jobTitle === 'number') this.jobTitle = clamp(s.jobTitle, 0, CAREER.length - 1);
    if (typeof s.jobPlace === 'string' && JOBS[s.jobPlace]) this.jobPlace = s.jobPlace;
    if (s.jobShift === 'night' || s.jobShift === 'day') this.jobShift = s.jobShift;
    if (s.jobAvailable && typeof s.jobAvailable === 'object') this.jobAvailable = { ...s.jobAvailable };
    if (s.applyMsg && typeof s.applyMsg === 'object') this.applyMsg = { ...s.applyMsg };
    if (s.workHistory && typeof s.workHistory === 'object') this.workHistory = { ...s.workHistory };
    if (s.earnings && typeof s.earnings === 'object') this.earnings = { total: Math.max(0, Number(s.earnings.total) || 0), today: Math.max(0, Number(s.earnings.today) || 0) };
    if (s.skills && typeof s.skills === 'object') {
      for (const k of Object.keys(this.skills)) if (Number.isFinite(s.skills[k])) this.skills[k] = Math.max(0, s.skills[k]);
    }
    if (s.rels && typeof s.rels === 'object') {
      this.rels = {};
      for (const [id, r] of Object.entries(s.rels)) {
        if (!r || typeof r !== 'object') continue;
        this.rels[id] = {
          name: String(r.name || 'Alguém').slice(0, 16),
          friend: clamp(Number(r.friend) || 0, -100, 100),
          romance: clamp(Number(r.romance) || 0, 0, 100),
          status: r.status === 'dating' || r.status === 'married' ? r.status : '',
          npc: !!r.npc,
        };
      }
    }
    if (s.items && typeof s.items === 'object') {
      for (const k of Object.keys(this.items)) if (Number.isFinite(s.items[k])) this.items[k] = Math.max(0, Math.floor(s.items[k]));
    }
    if (s.pet && typeof s.pet === 'object' && PET_KINDS[s.pet.kind]) {
      const p = s.pet;
      this.pet = {
        kind: p.kind, name: String(p.name || PET_KINDS[p.kind].defaultName).slice(0, 14),
        hunger: clamp(Number(p.hunger) || 0, 0, 100), love: clamp(Number(p.love) || 0, 0, 100), energy: clamp(Number(p.energy) || 0, 0, 100),
        color: ((p.color | 0) % 4 + 4) % 4,
      };
    } else this.pet = null;
    if (s.goals && typeof s.goals === 'object') this.goals = { ...s.goals };
    if (s.stats && typeof s.stats === 'object') {
      for (const k of Object.keys(DEFAULT_STATS)) if (Number.isFinite(s.stats[k])) this.stats[k] = s.stats[k];
    }
    if ([0, 1, 2].includes(s.autonomy)) this.autonomy = s.autonomy;
    if (Number.isFinite(s.lastBillDay)) this.lastBillDay = s.lastBillDay;
    if (s.settings && typeof s.settings === 'object') this.settings = { ...this.settings, ...s.settings };
    if (s.tutorial && typeof s.tutorial === 'object') this.tutorial = { ...s.tutorial };
  }

  toJSON() {
    return {
      name: this.name, look: this.look, needs: this.needs, money: this.money, job: this.job,
      skills: this.skills, rels: this.rels, items: this.items, pet: this.pet, goals: this.goals, stats: this.stats,
      jobTitle: this.jobTitle, jobPlace: this.jobPlace, jobShift: this.jobShift,
      jobAvailable: this.jobAvailable, applyMsg: this.applyMsg, workHistory: this.workHistory, earnings: this.earnings,
      autonomy: this.autonomy, lastBillDay: this.lastBillDay, settings: this.settings, tutorial: this.tutorial,
    };
  }

  // ── Necessidades
  need(id) { return this.needs[id]; }

  addNeed(id, delta) {
    const v = clamp(this.needs[id] + delta, 0, 100);
    this.needs[id] = v;
    return v;
  }

  /** Avança as necessidades. gameMin = minutos de jogo decorridos. */
  tickNeeds(gameMin, asleep) {
    for (const n of NEEDS) {
      if (n.id === 'energy' && asleep) this.addNeed('energy', 0.42 * gameMin);
      else this.addNeed(n.id, -n.decay * gameMin * (asleep ? 0.4 : 1));
    }
  }

  get mood() {
    const w = { hunger: 0.2, energy: 0.2, hygiene: 0.12, bladder: 0.12, fun: 0.18, social: 0.18 };
    let s = 0;
    for (const k in w) s += this.needs[k] * w[k];
    let min = 100;
    for (const k in w) min = Math.min(min, this.needs[k]);
    if (min < 15) s -= (15 - min) * 1.6;
    return clamp(s / 100, 0, 1);
  }
  get moodLabel() {
    const m = this.mood;
    if (m >= 0.85) return 'Radiante';
    if (m >= 0.65) return 'Feliz';
    if (m >= 0.45) return 'Tranquilo';
    if (m >= 0.25) return 'Desconfortável';
    return 'Infeliz';
  }
  get moodEmoji() {
    const m = this.mood;
    if (m >= 0.85) return '😄';
    if (m >= 0.65) return '🙂';
    if (m >= 0.45) return '😐';
    if (m >= 0.25) return '😟';
    return '😫';
  }

  // ── Dinheiro
  addMoney(n) {
    this.money = Math.round(this.money + n);
    this.emit('money', n);
    return this.money;
  }
  canAfford(n) { return this.money >= n; }
  spend(n) {
    if (this.money < n) return false;
    this.addMoney(-n);
    return true;
  }

  // ── Habilidades
  skillLevel(id) { return skillLevelFromXp(this.skills[id]); }
  skillProgress(id) {
    const lv = this.skillLevel(id);
    if (lv >= 10) return 1;
    const a = SKILL_XP[lv], b = SKILL_XP[lv + 1];
    return clamp((this.skills[id] - a) / (b - a), 0, 1);
  }
  addSkill(id, xp) {
    const before = this.skillLevel(id);
    this.skills[id] = Math.min(1100, this.skills[id] + xp);
    const after = this.skillLevel(id);
    if (after > before) { this.emit('skill', { id, level: after }); return true; }
    return false;
  }

  // ── Carreira
  get career() { return CAREER[this.job.level]; }
  get wage() { return this.career.wage; }
  jobProgress() {
    const lv = this.job.level;
    if (lv >= CAREER.length - 1) return 1;
    const a = CAREER[lv].xp, b = CAREER[lv + 1].xp;
    return clamp((this.job.xp - a) / (b - a), 0, 1);
  }
  addJobXp(xp) {
    this.job.xp += xp;
    let promoted = false;
    while (this.job.level < CAREER.length - 1 && this.job.xp >= CAREER[this.job.level + 1].xp) {
      this.job.level++;
      promoted = true;
    }
    if (promoted) this.emit('promotion', this.career);
    return promoted;
  }

  // ── Emprego (candidatura, turno, histórico)
  /** Informações do turno do emprego atual. */
  jobShiftInfo() {
    const job = this.jobPlace ? JOBS[this.jobPlace] : null;
    const shift = (job && job.shifts && job.shifts[this.jobShift]) || null;
    return { place: job, shift };
  }
  /** Renderiza o valor do salário/hora do emprego (cargo × lugar × turno × desempenho). */
  jobWage() {
    const job = this.jobPlace ? JOBS[this.jobPlace] : null;
    if (!job) return this.wage;
    const shift = (job.shifts && job.shifts[this.jobShift]) || { mult: 1 };
    return Math.max(1, Math.round(this.wage * job.mult * (shift.mult || 1)));
  }
  /** Horas trabalhadas hoje. */
  workHoursToday() { return this.stats.workHoursToday || 0; }
  /** Marca o dia de trabalho (para reset diário de horas). */
  markWorkDay(day) {
    if (this.stats.workDay !== day) {
      this.stats.workDay = day;
      this.stats.workHoursToday = 0;
      this.earnings.today = 0;
    }
  }
  /** Adiciona horas trabalhadas no dia e no histórico. */
  addWorkHours(h, clock) {
    this.markWorkDay(clock ? clock.day : this.stats.workDay);   // reseta hora/dia antes de somar
    this.stats.workHours += h;
    this.stats.workHoursToday += h;
    const key = clock ? `${clock.day}` : String(this.stats.workDay);
    this.workHistory[key] = (this.workHistory[key] || 0) + h;
  }
  /** Candidata-se a uma vaga num lugar de trabalho. Retorna { ok, reason, msg }. */
  applyToJob(placeId) {
    const job = JOBS[placeId];
    if (!job) return { ok: false, reason: 'não existe', msg: 'Esse lugar não oferece vaga.' };
    if (this.jobPlace === placeId) return { ok: false, reason: 'já_em', msg: `Você já trabalha no ${job.name}.` };
    if (this.jobAvailable[placeId]) return { ok: false, reason: 'já_candidato', msg: `Você já se candidatou ao ${job.name}.` };
    // uma vaga por lugar: randomiza se o local ainda tem vaga
    const slot = Math.random() < 0.65;
    if (!slot) {
      this.applyMsg[placeId] = 'As vagas estão esgotadas. Tente outro lugar.';
      return { ok: false, reason: 'sem_vaga', msg: 'As vagas estão esgotadas. Tente outro lugar.' };
    }
    this.jobAvailable[placeId] = true;
    this.applyMsg[placeId] = 'Candidatura enviada! Vá até o local no turno correto e trabalhe para assumir.';
    this.emit('job-applied', { placeId, job });
    return { ok: true, msg: `Candidatura enviada ao ${job.name}!` };
  }
  /** Confirma o emprego: atribui o lugar e o turno (aceita candidatura prévia ou contrata direto). */
  acceptJob(placeId, clock) {
    const job = JOBS[placeId];
    if (!job) return { ok: false, msg: 'Lugar inválido.' };
    if (this.jobPlace === placeId) return { ok: false, msg: `Você já trabalha no ${job.name}.` };
    // escolher o turno ativo ou o turno do dia
    const shift = clock ? currentShift(clock) : this.jobShift;
    this.jobPlace = placeId;
    this.jobShift = shift;
    delete this.jobAvailable[placeId];
    this.emit('job-accepted', { placeId, shift });
    return { ok: true, msg: `Contratado(a)! Você agora trabalha no ${job.name} (turno ${job.shifts[shift].label}).` };
  }

  // ── Relacionamentos
  rel(id, name, npc = false) {
    let r = this.rels[id];
    if (!r) {
      r = this.rels[id] = { name: name || 'Alguém', friend: 0, romance: 0, status: '', npc };
      this.emit('rel-new', r);
    } else if (name && r.name !== name) r.name = name;
    return r;
  }
  addRel(id, name, { friend = 0, romance = 0 }, npc = false) {
    const r = this.rel(id, name, npc);
    r.friend = clamp(r.friend + friend, -100, 100);
    r.romance = clamp(r.romance + romance, 0, 100);
    this.emit('rel', { id, r });
    return r;
  }
  static friendLabel(v) {
    if (v >= 80) return 'Melhor amigo';
    if (v >= 50) return 'Bom amigo';
    if (v >= 20) return 'Amigo';
    if (v >= 0) return 'Conhecido';
    if (v >= -30) return 'Antipático';
    return 'Inimigo';
  }
  static statusLabel(r) {
    if (r.status === 'married') return 'Cônjuge 💍';
    if (r.status === 'dating') return 'Namorado(a) 💘';
    if (r.romance >= 60) return 'Paquera 🔥';
    if (r.romance >= 25) return 'Interesse 💕';
    return '';
  }

  // ── Metas
  /** Verifica metas e dá as recompensas. Retorna as metas newly concluídas. */
  checkGoals(ctx = {}) {
    const done = [];
    for (const g of GOALS) {
      if (this.goals[g.id]) continue;
      let ok = false;
      try { ok = !!g.test(this, ctx); } catch { ok = false; }
      if (ok) {
        this.goals[g.id] = true;
        this.addMoney(g.reward);
        done.push(g);
      }
    }
    return done;
  }

  get completedGoals() { return GOALS.filter((g) => this.goals[g.id]).length; }
}
