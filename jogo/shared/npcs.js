// Moradores (NPCs) do bairro e suas rotinas. Módulo puro — usado pelo servidor.

export const NPCS = [
  {
    id: 'cida', name: 'Dona Cida', role: 'Barista do café', work: 'barista', offset: 0,
    look: { skin: 2, hair: 1, hairColor: 1, shirt: 6, pants: 4, glasses: false },
    bio: 'Faz o melhor café da cidade e sabe da vida de todo mundo.',
  },
  {
    id: 'beto', name: 'Beto', role: 'Garçom', work: 'waiter', offset: 12,
    look: { skin: 3, hair: 0, hairColor: 0, shirt: 0, pants: 0, glasses: false },
    bio: 'Sempre de bom humor, conta as piadas mais ruins do bairro.',
  },
  {
    id: 'otavio', name: 'Seu Otávio', role: 'Chefe do escritório', work: 'boss', offset: -10,
    look: { skin: 1, hair: 0, hairColor: 8, shirt: 5, pants: 5, glasses: true },
    bio: 'Exigente, mas justo. Promotiona quem trabalha com bom humor.',
  },
  {
    id: 'lara', name: 'Lara', role: 'Analista', work: 'coworker', offset: 25,
    look: { skin: 0, hair: 4, hairColor: 2, shirt: 4, pants: 1, glasses: true },
    bio: 'Viciada em planilhas e em fofocas do café.',
  },
  {
    id: 'tati', name: 'Tati', role: 'Personal trainer', work: 'trainer', offset: -20,
    look: { skin: 4, hair: 3, hairColor: 5, shirt: 3, pants: 5, glasses: false },
    bio: 'Não aceita desculpa. Mas também dá os melhores abraços.',
  },
  {
    id: 'jorge', name: 'Seu Jorge', role: 'Dono da loja', work: 'shopkeeper', offset: 5,
    look: { skin: 5, hair: 0, hairColor: 8, shirt: 2, pants: 2, glasses: true },
    bio: 'Vende de tudo um pouco e adora receber presentes.',
  },
  {
    id: 'nina', name: 'Nina', role: 'Músico de rua', work: 'musician', offset: 40,
    look: { skin: 1, hair: 5, hairColor: 6, shirt: 7, pants: 3, glasses: false },
    bio: 'Toca violão no parque e sonha em gravar um disco.',
  },
  {
    id: 'caio', name: 'Caio', role: 'Jardineiro', work: 'gardener', offset: -30,
    look: { skin: 2, hair: 0, hairColor: 3, shirt: 3, pants: 2, glasses: false },
    bio: 'Cuida das flores do parque e conversa com as plantas.',
  },
];

export const NPC_BY_ID = Object.fromEntries(NPCS.map((n) => [n.id, n]));

/**
 * O que o NPC deve fazer num dado horário do dia (minutos desde 00:00).
 * 'home' | 'breakfast' | 'work' | 'lunch' | 'leisure'
 */
export function npcPlan(npc, tod) {
  const t = (((tod + (npc.offset || 0)) % 1440) + 1440) % 1440;
  if (t < 390 || t >= 1350) return 'home';     // 06:30 – 22:30
  if (t < 480) return 'breakfast';             // até 08:00
  if (t < 720) return 'work';                  // 08:00 – 12:00
  if (t < 780) return 'lunch';                 // 12:00 – 13:00
  if (t < 1080) return 'work';                 // 13:00 – 18:00
  return 'leisure';                            // 18:00 – 22:30
}

// Falas dos NPCs (o cliente escolhe uma ao acaso)
export const NPC_LINES = {
  chat: ['Oi! Tudo bem?', 'Como foi o seu dia?', 'Adoro esse bairro!', 'Você viu o céu hoje?', 'Depois passa no café!', 'Que dia lindo!', 'Sabe de alguma novidade?'],
  compliment: ['Que gentil!', 'Você também é demais!', 'Obrigado, que elogio lindo!', 'Fiquei sem jeito...'],
  joke: ['Hahaha! Essa é boa!', 'Essa eu já conhecia, mas ri de novo!', 'Você é muito engraçado!', 'Hihihi!'],
  insult: ['O quê?! Que falta de educação!', 'Não gostei nada disso.', 'Respeito, por favor!'],
  hug: ['Que abraço gostoso!', 'Precisava disso!', 'Você dá os melhores abraços!'],
  flirt: ['Você está me paquerando? 😏', 'Ai, que fofo!', 'Assim eu fico sem jeito...'],
  kiss: ['💋', 'Que beijo doce!', 'S2'],
  gift: ['Pra mim?! Que presente lindo!', 'Não precisava! Adorei!', 'Vou guardar com carinho!'],
  refuse: ['Agora não, estou ocupado.', 'Não estou a fim...', 'Hmm, quem sabe outra hora?'],
  refuseLove: ['A gente mal se conhece!', 'Devagar, devagar...', 'Não assim tão rápido!'],
  greet: ['Bom dia!', 'Oi, vizinho!', 'Olá!', 'E aí, tudo certo?'],
};
