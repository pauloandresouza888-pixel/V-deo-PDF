// Estado do jogador: necessidades, dinheiro, habilidades, carreira, relacionamentos, metas.

import { clamp, Emitter, store } from './util.js';

export const NEEDS = [
  { id: 'hunger', name: 'Fome', icon: '🍔', color: '#f4a261', decay: 0.062 },
  { id: 'energy', name: 'Energia', icon: '⚡', color: '#f2b705', decay: 0.046 },
  { id: 'hygiene', name: 'Higiene', icon: '🧼', color: '#3fb6e8', decay: 0.055 },
  { id: 'bladder', name: 'Banheiro', icon: '🚽', color: '#7bc47f', decay: 0.080 },
  { id: 'fun', name: 'Diversão', icon: '🎮', color: '#f78fb3', decay: 0.062 },
  { id: 'social', name: 'Social', icon: '💬', color: '#a78bfa', decay: 0.052 },
];
export const NEED_BY_ID = Object.fromEntries(NEEDS.map((n) => [n.id, n]));

// ───────────────────────── Emoções
// Estado emocional do personagem, derivado das necessidades e de eventos recentes.
// A emoção dominante modifica desempenho (trabalho/atividades), ganho de habilidades e
// a taxa de decadência das necessidades — além de guiar as reações sociais.
export const EMOTIONS = [
  { id: 'happy',     name: 'Feliz',    icon: '😄', color: '#ffd166', decay: 0.030, bonus: { fun: 0.04, social: 0.06 } },
  { id: 'calm',      name: 'Tranquilo', icon: '🙂', color: '#7bc47f', decay: 0.020, bonus: { energy: 0.05 } },
  { id: 'focused',   name: 'Focado',   icon: '🎯', color: '#3fb6e8', decay: 0.025, bonus: { fun: -0.02, social: -0.03 } },
  { id: 'energized', name: 'Energizado', icon: '⚡', color: '#f2b705', decay: 0.035, bonus: { energy: 0.08, fun: 0.03 } },
  { id: 'bored',     name: 'Entediado', icon: '😐', color: '#9aa0a6', decay: 0.040, bonus: { fun: -0.06, social: -0.03 } },
  { id: 'sad',       name: 'Triste',   icon: '😢', color: '#6aa9ff', decay: 0.050, bonus: { fun: -0.10, social: -0.05, energy: -0.03 } },
  { id: 'angry',     name: 'Bravo',    icon: '😠', color: '#ef476f', decay: 0.060, bonus: { fun: -0.08, social: -0.10 } },
  { id: 'embarrassed', name: 'Envergonhado', icon: '😳', color: '#c084fc', decay: 0.055, bonus: { fun: -0.06, social: -0.06 } },
];
export const EMOTION_BY_ID = Object.fromEntries(EMOTIONS.map((e) => [e.id, e]));

// ───────────────────────── Reputação e memórias
/** Faixas de reputação na cidade. Afeta reações de moradores, salários e preços. */
export const REP_LEVELS = [
  { min: 0,   name: 'Desconhecido',   icon: '🌑', mult: 0.95 },
  { min: 20,  name: 'Familiar',       icon: '🌘', mult: 1.0 },
  { min: 45,  name: 'Bom cidadão',    icon: '🌗', mult: 1.05 },
  { min: 70,  name: 'Muito bem quisto', icon: '🌞', mult: 1.1 },
  { min: 90,  name: 'Lenda local',    icon: '🌟', mult: 1.18 },
];
export const repLevelOf = (v) => REP_LEVELS.reduce((acc, l, i) => (v >= l.min ? i : acc), 0);
/** Quantidade máxima de memórias recordadas (as mais antigas são descartadas). */
export const MAX_MEMORIES = 30;
export const MEMORY_KINDS = {
  levelup: { icon: '⭐', label: 'Habilidade' },
  promotion: { icon: '📈', label: 'Carreira' },
  goal: { icon: '🎯', label: 'Meta' },
  aspiration: { icon: '🎖️', label: 'Aspiração' },
  social: { icon: '💬', label: 'Social' },
  gift: { icon: '🎁', label: 'Presente' },
  house: { icon: '🏡', label: 'Casa' },
  pet: { icon: '🐾', label: 'Pet' },
  money: { icon: '💰', label: 'Financeiro' },
};

export const SKILLS = [
  { id: 'cooking', name: 'Culinária', icon: '🍳', desc: 'Refeições melhores.' },
  { id: 'charisma', name: 'Carisma', icon: '💬', desc: 'Relações sociais mais fortes.' },
  { id: 'logic', name: 'Lógica', icon: '🧠', desc: 'Produtividade no trabalho.' },
  { id: 'fitness', name: 'Fitness', icon: '💪', desc: 'Mais disposição.' },
  { id: 'creativity', name: 'Criatividade', icon: '🎨', desc: 'Pinturas mais valiosas.' },
  { id: 'gardening', name: 'Horticultura', icon: '🌱', desc: 'Cultivar e vender produtos.' },
  { id: 'fishing', name: 'Pesca', icon: '🎣', desc: 'Pescar e vender peixe.' },
];
/** Mapa de id -> nome das habilidades (para mensagens/ações). */
export const SKILL_NAMES = Object.fromEntries(SKILLS.map((s) => [s.id, s.name]));
// XP necessário para atingir cada nível (0..10)
export const SKILL_XP = [0, 15, 40, 80, 140, 220, 320, 450, 600, 800, 1000];

/**
 * Mastery de habilidades — em níveis-chave (5, 8, 10) cada habilidade concede um
 * bônus passivo concreto, aprofundando o sistema de habilidades e ligando-o a
 * carreira, aspirações e atividades.
 */
export const SKILL_MASTERY = {
  cooking: {
    5:  { label: 'Chefe doméstico',  eff: 'Refeições satisfazem mais.', mod: { mealHunger: 0.12 } },
    8:  { label: 'Cozinheiro experiente', eff: 'Cozinhar custa menos.', mod: { cookCost: -0.2 } },
    10: { label: 'Mestre da cozinha', eff: 'Refeições em dobro de necessidade.', mod: { mealHunger: 0.25, cookXp: 0.4 } },
  },
  charisma: {
    5:  { label: 'Carismático',  eff: 'Ganhos sociais +15%.', mod: { social: 0.15 } },
    8:  { label: 'Empático',     eff: 'Amizade cresce mais.', mod: { friend: 0.2 } },
    10: { label: 'Mestre dos relacionamentos', eff: 'Romance e status mais fortes.', mod: { romance: 0.25, friend: 0.1 } },
  },
  logic: {
    5:  { label: 'Analítico',  eff: 'Salário +10%.', mod: { wage: 0.1 } },
    8:  { label: 'Estrategista', eff: 'Estudo dá mais XP.', mod: { studyXp: 0.4 } },
    10: { label: 'Mente brilhante', eff: 'Salário +8% e XP de trabalho +.', mod: { wage: 0.08, jobXp: 0.3 } },
  },
  fitness: {
    5:  { label: 'Atido',      eff: 'Treino consome menos energia.', mod: { workoutDrain: -0.2 } },
    8:  { label: 'Atleta',     eff: 'Recuperação de energia +.', mod: { energyRegen: 0.15 } },
    10: { label: 'Lenda dos treinos', eff: 'Treino dá mais necessidade e XP.', mod: { workoutXp: 0.4, workoutFun: 0.15 } },
  },
  creativity: {
    5:  { label: 'Artista promissor', eff: 'Pinturas valem +10%.', mod: { paintPay: 0.1 } },
    8:  { label: 'Artista consagrado', eff: 'Pinturas valem +20%.', mod: { paintPay: 0.2 } },
    10: { label: 'Mestre das artes', eff: 'Pinturas +30% e XP +.', mod: { paintPay: 0.3, paintXp: 0.4 } },
  },
  gardening: {
    5:  { label: 'Jardineiro dedicado',  eff: 'Colheitas mais rentáveis.', mod: { harvestPay: 0.15 } },
    8:  { label: 'Mestre das plantas',  eff: 'Colheitas +25% e cresce mais rápido.', mod: { harvestPay: 0.25, growSpeed: 0.2 } },
    10: { label: 'Lenda da horticultura', eff: 'Colheitas +40%, XP + e sem sementes.', mod: { harvestPay: 0.4, growSpeed: 0.3, freeSeeds: 1 } },
  },
  fishing: {
    5:  { label: 'Pescador atento',  eff: 'Peixe mais valioso.', mod: { fishPay: 0.15 } },
    8:  { label: 'Pescador experiente', eff: 'Mais capturas.', mod: { fishPay: 0.25, fishCatch: 0.15 } },
    10: { label: 'Lenda das águas',  eff: 'Peixe +40%, captura + e sem custo.', mod: { fishPay: 0.4, fishCatch: 0.2, freeFish: 1 } },
  },
};
/** Retorna os bônus de mastery acumulados até o nível atual de uma habilidade. */
export const masteryOf = (skills, id) => {
  const out = {};
  const lv = skillLevelFromXp(skills[id]);
  const m = SKILL_MASTERY[id];
  if (!m) return out;
  for (const [lvl, def] of Object.entries(m)) if (Number(lvl) <= lv) Object.assign(out, def.mod);
  return out;
};
/** Bônus de mastery combinados de todas as habilidades. */
export const masteryAll = (skills) => {
  const out = {};
  for (const id of Object.keys(SKILL_MASTERY)) Object.assign(out, masteryOf(skills, id));
  return out;
};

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

export const GOALS = [  { id: 'eat', icon: '🍔', text: 'Coma alguma coisa', reward: 20, test: (s) => s.stats.meals >= 1 },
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

/**
 * Aspirações — metas de longo prazo em faixas (estilo Inzoi). Cada aspiração acumula
 * "pontuação" em categorias e, ao atingir um limiar, concede uma recompensa (dinheiro,
 * bônus passivo ou símbolo de status). A recompensa é concedida uma vez por faixa.
 */
export const ASPIRATIONS = [
  {
    id: 'career', icon: '💼', name: 'Ambiente corporativo', desc: 'Suba na carreira e construa uma trajetória sólida.',
    score: (s) => (s.job.level * 100) + s.stats.workHours * 2,
    tiers: [
      { need: 100,  reward: 100,  label: 'Primeiros passos' },
      { need: 300,  reward: 250,  label: 'Profissional estabelecido', perk: 'work' },
      { need: 700,  reward: 600,  label: 'Especialista', perk: 'work' },
      { need: 1200, reward: 1200, label: 'Executivo de elite', perk: 'work' },
    ],
  },
  {
    id: 'social', icon: '💬', name: 'Vida social', desc: 'Construa amizades sólidas e relacionamentos.',
    score: (s) => Object.values(s.rels).reduce((a, r) => a + Math.max(0, r.friend) + Math.max(0, r.romance) * 0.6, 0),
    tiers: [
      { need: 60,   reward: 80,   label: 'Popular' },
      { need: 180,  reward: 200,  label: 'Bem relacionado', perk: 'social' },
      { need: 400,  reward: 500,  label: 'Figura central', perk: 'social' },
      { need: 800,  reward: 1000, label: 'Mestre dos contatos', perk: 'social' },
    ],
  },
  {
    id: 'artist', icon: '🎨', name: 'Talento artístico', desc: 'Desenvolva habilidades artísticas e venda seu trabalho.',
    score: (s) => s.skills.creativity + s.skills.cooking * 0.5 + s.stats.paintings * 25,
    tiers: [
      { need: 80,   reward: 90,   label: 'Amador dedicado' },
      { need: 250,  reward: 250,  label: 'Artista reconhecido', perk: 'art' },
      { need: 600,  reward: 600,  label: 'Mestre das artes', perk: 'art' },
      { need: 1200, reward: 1500, label: 'Lenda artística', perk: 'art' },
    ],
  },
  {
    id: 'lifestyle', icon: '🏡', name: 'Vida equilibrada', desc: 'Cuide das necessidades e da casa.',
    score: (s) => Object.values(s.needs).reduce((a, v) => a + Math.max(0, v - 50), 0) * 2 + s.completedGoals * 30 + (s.homes.length ? 100 : 0),
    tiers: [
      { need: 120,  reward: 90,   label: 'Autocuidado' },
      { need: 350,  reward: 250,  label: 'Vida equilibrada', perk: 'life' },
      { need: 800,  reward: 600,  label: 'Exemplar de bem-estar', perk: 'life' },
      { need: 1500, reward: 1200, label: 'Mestre da vida', perk: 'life' },
    ],
  },
  {
    id: 'wealth', icon: '💰', name: 'Prosperidade', desc: 'Acumule riqueza e patrimônio.',
    score: (s) => s.money + s.stats.paintings * 20 + s.earnings.total * 0.2 + s.homes.length * 500,
    tiers: [
      { need: 3000,  reward: 150,  label: 'Começando a prosperar' },
      { need: 10000, reward: 400,  label: 'Bem de vida', perk: 'money' },
      { need: 25000, reward: 1000, label: 'Riquinho', perk: 'money' },
      { need: 60000, reward: 2500, label: 'Mecenas da cidade', perk: 'money' },
    ],
  },
];
export const ASPIRATION_BY_ID = Object.fromEntries(ASPIRATIONS.map((a) => [a.id, a]));
/** Bônus passivo: quanto maior o tier de um perk conquistado, maior o multiplicador. */
export const PERK_BONUS = (s) => {
  const out = { work: 0, social: 0, art: 0, life: 0, money: 0 };
  for (const a of ASPIRATIONS) {
    const tier = s.aspirationTier ? s.aspirationTier[a.id] || 0 : 0;
    a.tiers.forEach((t, i) => {
      if (t.perk && tier >= i + 1) out[t.perk] = Math.max(out[t.perk], i + 1);
    });
  }
  return out;
};

// ───────────────────────── Eventos de vida
/**
 * Eventos de vida aleatórios — mantêm o mundo vivo e acrescentam imprevisibilidade
 * típica de simuladores de vida. Cada evento tem um efeito e uma frequência (weight).
 */
export const LIFE_EVENTS = [
  { id: 'inheritance', icon: '📜', text: 'Você herdou uma pequena quantia de um parente distante.', weight: 6, money: [150, 400], rep: 0, mem: 'herdança' },
  { id: 'lottery', icon: '🎟️', text: 'Seu bilhete de loteria foi premiado!', weight: 3, money: [80, 250], rep: 0, mem: 'premiação de loteria' },
  { id: 'findMoney', icon: '💰', text: 'Você encontrou dinheiro no chão.', weight: 10, money: [20, 90], rep: 0, mem: 'encontrou dinheiro' },
  { id: 'gift', icon: '🎁', text: 'Um amigo lhe deixou um pequeno presente.', weight: 9, money: [0, 0], rep: 1, need: { fun: 10, social: 8 }, mem: 'recebeu um presente' },
  { id: 'inspiration', icon: '💡', text: 'Uma inspiração repentina! Você aprendeu algo novo.', weight: 9, skill: 'creativity', skillXp: 25, rep: 0, mem: 'momento de inspiração' },
  { id: 'windfall', icon: '💸', text: 'Um trabalho extra rendeu um bônus.', weight: 7, money: [40, 140], rep: 0, mem: 'bônus de trabalho extra' },
  { id: 'sickness', icon: '🤒', text: 'Você sentiu uma indisposição e perdeu algumas necessidades.', weight: 6, money: [-30, 0], need: { energy: -18, hunger: -12, hygiene: -10 }, rep: -1, mem: 'indisposição' },
  { id: 'strangerHelp', icon: '🤝', text: 'Um stranger ajudou você — você se sente reconfortado.', weight: 8, rep: 1, need: { social: 14, fun: 8 }, mem: 'ajudado por um stranger' },
  { id: 'donate', icon: '🎗️', text: 'Você doou para uma causa e ganhou respeito na cidade.', weight: 5, money: [-50, -20], rep: 3, mem: 'doou para uma causa' },
  { id: 'hardWork', icon: '💪', text: 'Sua dedicação rendeu frutos — você aprimorou uma habilidade.', weight: 7, skill: 'logic', skillXp: 20, rep: 1, mem: 'dedicação recompensada' },
  { id: 'discovery', icon: '🗺️', text: 'Sua fama cresceu — mais moradores conhecem você.', weight: 5, rep: 2, need: { social: 6 }, mem: 'ganhou notoriedade' },
  { id: 'findItem', icon: '🎒', text: 'Você encontrou um item útil.', weight: 6, item: 'chocolate', rep: 0, mem: 'encontrou um item' },
];

// ───────────────────────── Feriados e festivais
/**
 * Calendário de dias especiais (ciclo de 30 dias de jogo). Cada feriado concede
 * um bônus no dia e um aviso.
 */
export const HOLIDAYS = [
  { day: 1,  icon: '🎉', name: 'Ano Novo',     desc: 'Bônus de energia para começar o ano.', mod: { energy: 0.15 } },
  { day: 8,  icon: '💝', name: 'Dia do Romance', desc: 'Romance cresce mais rápido hoje.', mod: { romance: 0.3 } },
  { day: 14, icon: '🎨', name: 'Festa das Artes', desc: 'Pinturas e criatividade valem mais.', mod: { art: 0.2 } },
  { day: 20, icon: '🎪', name: 'Festival da Cidade', desc: 'Diversão e social em dobro.', mod: { fun: 0.25, social: 0.2 } },
  { day: 25, icon: '👨‍👩‍👧', name: 'Dia da Família', desc: 'Reputação cresce mais rápido.', mod: { rep: 0.3 } },
];
/** Bônus do feriado ativo no dia atual (null se não for dia de feriado). */
export const holidayOf = (day) => {
  const mod = 30;
  const d = ((day - 1) % mod) + 1;
  return HOLIDAYS.find((h) => h.day === d) || null;
};

export function skillLevelFromXp(xp) {
  let lv = 0;
  for (let i = 1; i < SKILL_XP.length; i++) if (xp >= SKILL_XP[i]) lv = i;
  return lv;
}

const DEFAULT_STATS = {
  meals: 0, sleeps: 0, showers: 0, chats: 0, workHours: 0, workHoursToday: 0, workDay: 0, furnitureBought: 0, paintings: 0,
  workouts: 0, gifts: 0, kisses: 0, movies: 0, studies: 0, haircuts: 0, rainDances: 0, bikeDist: 0, taxiRides: 0, petPets: 0, petPlays: 0, petFeeds: 0,
  lifeEventsToday: 0, dates: 0, harvests: 0, petTrains: 0, fishes: 0, parties: 0,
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
    this.emotion = 'calm';             // emoção dominante do personagem
    this.emotionT = 0;                  // tempo acumulado na emoção (para decadência natural)
    this.reputation = 0;                // reputação na cidade (0..100)
    this.memories = [];                 // registro de eventos significativos
    this.aspirationTier = {};           // { idAspiração: tierConquistado }
    this.aspirationScore = {};          // { idAspiração: pontuação acumulada }
    this.money = 600;
    this.homes = [];           // ids das casas que o jogador comprou (pode morar em qualquer uma)
    this.homeId = null;        // id da casa em que mora atualmente
    this.job = { level: 0, xp: 0 };
    this.skills = { cooking: 0, charisma: 0, logic: 0, fitness: 0, creativity: 0, gardening: 0, fishing: 0 };
    this.garden = { plantedDay: 0, watered: false };   // ciclo de horticultura
    this.messages = [];                                  // telefone: mensagens recebidas
    this.age = 22;                                       // idade do personagem
    this.birthdayDay = 1;                                // dia do calendário do aniversário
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
    this.settings = {
      sound: true, music: false,
      // Mecânicas que afetam desempenho/carga: podem ser desligadas para rodar melhor em dispositivos móveis.
      npcs: true,       // moradores da cidade (AI e pathfinding)
      players: true,    // outros jogadores em tempo real (multiplayer)
      dayNight: true,   // ciclo dia/noite e céu
      weather: true,    // clima e precipitação (chuva)
      pets: true,       // animal de estimação
      lifeEvents: true, // eventos de vida, memórias e feriados
      // Gráficos: controles individuais além da predefinição (Alto/Médio/Baixo).
      gfxShadows: true,    // sombras direcionais
      gfxPost: true,       // efeitos pós (bloom, TAA, oclusão de ambiente)
      gfxClouds: true,     // nuvens dinâmicas no céu
      gfxShadowDetail: true, // detalhe de sombra (mapa maior)
    };
    // Resgata toggles persistidos (localStorage) para manter a preferência entre sessões.
    for (const k of Object.keys(this.settings)) {
      const v = store.get('bv_opt_' + k);
      if (typeof v === 'boolean') this.settings[k] = v;
    }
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
    if (Array.isArray(s.homes)) this.homes = s.homes.filter((x) => typeof x === 'string');
    if (typeof s.homeId === 'string') this.homeId = s.homeId;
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
    if (s.garden && typeof s.garden === 'object') {
      this.garden = { plantedDay: Number(s.garden.plantedDay) || 0, watered: !!s.garden.watered };
    }
    if (Array.isArray(s.messages)) {
      this.messages = s.messages.filter((m) => m && typeof m === 'object').slice(-40).map((m) => ({
        from: String(m.from || 'Alguém').slice(0, 16), text: String(m.text || '').slice(0, 120), icon: String(m.icon || '💬'), time: String(m.time || ''),
      }));
    }
    if (Number.isFinite(s.age)) this.age = clamp(s.age, 18, 90);
    if (Number.isFinite(s.birthdayDay)) this.birthdayDay = clamp(Math.round(s.birthdayDay), 1, 30);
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
    if (typeof s.emotion === 'string' && EMOTION_BY_ID[s.emotion]) this.emotion = s.emotion;
    if (Number.isFinite(s.emotionT)) this.emotionT = Math.max(0, s.emotionT);
    if (Number.isFinite(s.reputation)) this.reputation = clamp(s.reputation, 0, 100);
    if (Array.isArray(s.memories)) {
      this.memories = s.memories.filter((m) => m && typeof m === 'object').slice(-MAX_MEMORIES).map((m) => ({
        t: String(m.t || ''), icon: String(m.icon || '✨'), text: String(m.text || '').slice(0, 60),
      }));
    }
    if (s.aspirationTier && typeof s.aspirationTier === 'object') this.aspirationTier = { ...s.aspirationTier };
    if (s.aspirationScore && typeof s.aspirationScore === 'object') this.aspirationScore = { ...s.aspirationScore };
  }

  toJSON() {
    return {
      name: this.name, look: this.look, needs: this.needs, money: this.money, job: this.job,
      skills: this.skills, rels: this.rels, items: this.items, pet: this.pet, goals: this.goals, stats: this.stats,
      homes: this.homes, homeId: this.homeId,
      jobTitle: this.jobTitle, jobPlace: this.jobPlace, jobShift: this.jobShift,
      jobAvailable: this.jobAvailable, applyMsg: this.applyMsg, workHistory: this.workHistory, earnings: this.earnings,
      autonomy: this.autonomy, lastBillDay: this.lastBillDay, settings: this.settings, tutorial: this.tutorial,
      emotion: this.emotion, emotionT: this.emotionT, reputation: this.reputation,
      memories: this.memories, aspirationTier: this.aspirationTier, aspirationScore: this.aspirationScore,
      garden: this.garden, messages: this.messages, age: this.age, birthdayDay: this.birthdayDay,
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
    const eb = this.emotionBonus();                 // emoção ajusta a taxa de decadência
    const adj = 1 - eb.decay * 0.5;               // emoções densas aceleram/retardam levemente
    for (const n of NEEDS) {
      if (n.id === 'energy' && asleep) this.addNeed('energy', 0.42 * gameMin);
      else {
        const delta = -n.decay * gameMin * (asleep ? 0.4 : 1) * adj;
        // bônus da emoção para necessidades específicas
        this.addNeed(n.id, delta + (eb[n.id] || 0) * gameMin * 0.5);
      }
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

  // ── Emoções
  /** Emoção dominante, considerando necessidades e humor. */
  get emotion() { return this._emotion || this._computeEmotion(); }
  set emotion(v) { if (EMOTION_BY_ID[v]) this._emotion = v; }
  _computeEmotion() {
    const n = this.needs, m = this.mood;
    if (n.energy < 25) return 'sad';
    if (n.hunger < 20) return 'sad';
    if (n.fun < 25) return 'bored';
    if (n.social < 25) return 'bored';
    if (n.bladder < 20) return 'embarrassed';
    if (m >= 0.85) return 'happy';
    if (m >= 0.65) return n.energy > 70 ? 'energized' : 'happy';
    if (m >= 0.45) return 'calm';
    return 'bored';
  }
  /** Atualiza a emoção com base nas necessidades e eventos. */
  tickEmotion(gameMin) {
    // a emoção deve refletir o estado atual, a menos que um evento tenha imposto uma
    const cur = this._computeEmotion();
    // transição gradual: emoções negativas somem mais rápido quando o problema é sanado
    if (this._emotion && this._emotion !== cur) {
      this.emotionT += gameMin;
      if (this.emotionT > 6) { this._emotion = cur; this.emotionT = 0; }
    } else { this._emotion = cur; }
    return this._emotion;
  }
  /** Imponh uma emoção por um evento (decresce naturalmente via tickEmotion). */
  setEmotion(id, durMin = 8) {
    if (!EMOTION_BY_ID[id]) return;
    this._emotion = id; this.emotionT = 0; this._emotionHold = durMin;
  }
  /** Bônus de decadência/efeito da emoção atual (afeta necessidades e desempenho). */
  emotionBonus() {
    const e = EMOTION_BY_ID[this.emotion] || EMOTION_BY_ID.calm;
    return { decay: e.decay, ...e.bonus };
  }

  // ── Reputação
  get repLevel() { return REP_LEVELS[repLevelOf(this.reputation)]; }
  /** Adiciona reputação (delta pode ser negativo). */
  addRep(d) {
    const before = repLevelOf(this.reputation);
    this.reputation = clamp(this.reputation + d, 0, 100);
    if (repLevelOf(this.reputation) !== before) this.emit('rep', { level: this.repLevel });
    return this.reputation;
  }
  /** Multiplicador de preços/salário pela reputação. */
  get repMult() { return this.repLevel.mult; }

  // ── Memórias
  /** Registra um evento significativo. */
  remember(text, kind = 'levelup') {
    const k = MEMORY_KINDS[kind] || MEMORY_KINDS.levelup;
    this.memories.push({ t: this._clockStr(), icon: k.icon, text: text.slice(0, 60) });
    if (this.memories.length > MAX_MEMORIES) this.memories.splice(0, this.memories.length - MAX_MEMORIES);
  }
  _clockStr() {
    // um marcador simples de sequência (o horário exato é mostrado pelo jogo se disponível)
    return new Date().toISOString().slice(0, 16).replace('T', ' ');
  }

  // ── Aspirações
  /** Pontuação atual de uma aspiração. */
  aspirationScoreOf(id) {
    const a = ASPIRATION_BY_ID[id];
    if (!a) return 0;
    const base = this.aspirationScore[id] || 0;
    return base + Math.round(a.score(this));
  }
  /** Tier já conquistado (0 = nenhum). */
  aspirationTierOf(id) { return this.aspirationTier[id] || 0; }
  /** Verifica e concede os tiers conquistados de uma aspiração. Retorna os novos tiers. */
  checkAspiration(id) {
    const a = ASPIRATION_BY_ID[id];
    if (!a) return [];
    const score = this.aspirationScoreOf(id);
    this.aspirationScore[id] = Math.max(this.aspirationScore[id] || 0, score);
    const won = [];
    for (let i = 0; i < a.tiers.length; i++) {
      if (this.aspirationTier[id] && this.aspirationTier[id] > i) continue;
      if (score >= a.tiers[i].need && !(this.aspirationTier[id] > i)) {
        this.aspirationTier[id] = Math.max(this.aspirationTier[id] || 0, i + 1);
        won.push({ tier: a.tiers[i], index: i, aspiration: a });
      }
    }
    if (won.length) this.emit('aspiration', { id, tiers: won });
    return won;
  }
  /** Verifica todas as aspirações; retorna { id: [tiersRecémConquistados] }. */
  checkAllAspirations() {
    const out = {};
    for (const a of ASPIRATIONS) {
      const won = this.checkAspiration(a.id);
      if (won.length) out[a.id] = won;
    }
    return out;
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

  // ── Mastery de habilidades
  /** Bônus de mastery acumulados para uma habilidade. */
  mastery(id) { return masteryOf(this.skills, id); }
  /** Bônus combinado de mastery (todas as habilidades). */
  masteryAll() { return masteryAll(this.skills); }

  // ── Horticultura
  /** Semente gratuita se o mestre de horticultura for nível 10. */
  seedCost() { return this.mastery('gardening').freeSeeds ? 0 : 5; }
  /** Planta uma semente no dia atual. */
  plantCrop(day) {
    if (this.garden.plantedDay === day) return false;
    this.garden.plantedDay = day; this.garden.watered = false;
    this.emit('garden', { action: 'plant' });
    return true;
  }
  /** Rega a planta (se plantada hoje). */
  waterCrop(day) {
    if (this.garden.plantedDay !== day) return false;
    this.garden.watered = true;
    this.emit('garden', { action: 'water' });
    return true;
  }
  /** Colheita: a planta está pronta no dia seguinte à sementeira. */
  harvestCrop(day, mastery) {
    if (!this.garden.plantedDay || this.garden.plantedDay >= day) return null;
    const m = mastery || this.mastery('gardening');
    const grow = 1 + (m.growSpeed || 0);
    const base = 18 + this.skillLevel('gardening') * 4;
    const pay = Math.round(base * grow * (1 + (m.harvestPay || 0)));
    this.garden.plantedDay = 0; this.garden.watered = false;
    this.emit('garden', { action: 'harvest', pay });
    return pay;
  }
  /** A colheita está pronta (dia seguinte à sementeira). */
  cropReady(day) { return !!this.garden.plantedDay && this.garden.plantedDay < day; }

  // ── Telefone / mensagens
  /** Registra uma mensagem recebida. */
  addMessage(from, text, icon = '💬') {
    this.messages.push({ from: String(from).slice(0, 16), text: String(text).slice(0, 120), icon, time: this._clockStr() });
    if (this.messages.length > 40) this.messages.splice(0, this.messages.length - 40);
    this.emit('message', { from, text, icon });
  }
  unreadCount() { return this._unread || 0; }
  markMessagesRead() { this._unread = 0; this.emit('messages-read'); }

  // ── Aniversário e idade
  /** Hoje é o dia do aniversário? */
  isBirthday(day) { return this.birthdayDay === (((day - 1) % 30) + 1); }
  /** Celebra o aniversário: envelhece e concede um presente. */
  celebrateBirthday(day) {
    this.age = Math.min(90, this.age + 1);
    const gift = 80 + this.age * 10;
    this.addMoney(gift);
    this.remember(`Aniversário: ${this.age} anos`, 'money');
    this.emit('birthday', { age: this.age, gift });
    return { age: this.age, gift };
  }

  // ── Eventos de vida
  /** Rolagem de um evento de vida (retorno null se nenhum ocorrer). Aplica o efeito. */
  rollLifeEvent(rng = Math.random) {
    const pool = LIFE_EVENTS.filter((e) => !this.stats.lifeEventsToday || this.stats.lifeEventsToday < 3);
    if (!pool.length) return null;
    const total = pool.reduce((a, e) => a + e.weight, 0);
    let roll = rng() * total, chosen = null;
    for (const e of pool) { roll -= e.weight; if (roll <= 0) { chosen = e; break; } }
    if (!chosen) return null;
    // aplicar efeito
    if (chosen.money) {
      const [lo, hi] = chosen.money;
      this.addMoney(Math.round(lo + Math.random() * (hi - lo)));
    }
    if (chosen.need) for (const k in chosen.need) this.addNeed(k, chosen.need[k]);
    if (chosen.skill && chosen.skillXp) this.addSkill(chosen.skill, chosen.skillXp);
    if (chosen.item && this.items[chosen.item] != null) this.items[chosen.item]++;
    if (chosen.rep) this.addRep(chosen.rep);
    this.remember(`${chosen.icon} ${chosen.mem}`, 'money');
    return chosen;
  }

  // ── Feriados
  /** Bônus do feriado ativo hoje. */
  todaysHoliday() { return holidayOf(this._curDay || 1); }
  /** Define o dia atual (usado pelo jogo para feriados). */
  setCurDay(day) { this._curDay = day; }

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
    // uma vaga por lugar: randomiza se o local ainda tem vaga.
    // Reputação ajuda a conseguir: 0 (desconhecido) = 0.65, 100 (lenda) = 0.92.
    const repChance = 0.65 + 0.27 * (this.reputation / 100);
    const slot = Math.random() < repChance;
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
