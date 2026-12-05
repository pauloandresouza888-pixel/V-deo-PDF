// Moradores (NPCs) do bairro e suas rotinas. Módulo puro — usado pelo servidor.

export const NPCS = [
  {
    id: 'cida', name: 'Dona Cida', role: 'Barista do café', work: 'barista', home: 'casa3', offset: 0,
    look: { skin: 2, hair: 1, hairColor: 1, shirt: 6, pants: 4, glasses: false },
    bio: 'Faz o melhor café da cidade e sabe da vida de todo mundo.',
  },
  {
    id: 'beto', name: 'Beto', role: 'Garçom', work: 'waiter', home: 'casa4', offset: 12,
    look: { skin: 3, hair: 0, hairColor: 0, shirt: 0, pants: 0, glasses: false },
    bio: 'Sempre de bom humor, conta as piadas mais ruins do bairro.',
  },
  {
    id: 'otavio', name: 'Seu Otávio', role: 'Chefe do escritório', work: 'boss', home: 'casa7', offset: -10,
    look: { skin: 1, hair: 0, hairColor: 8, shirt: 5, pants: 5, glasses: true },
    bio: 'Exigente, mas justo. Promove quem trabalha com bom humor.',
  },
  {
    id: 'lara', name: 'Lara', role: 'Analista', work: 'coworker', home: 'casa8', offset: 25,
    look: { skin: 0, hair: 4, hairColor: 2, shirt: 4, pants: 1, glasses: true },
    bio: 'Viciada em planilhas e em fofocas do café.',
  },
  {
    id: 'tati', name: 'Tati', role: 'Personal trainer', work: 'trainer', home: 'casa14', offset: -20,
    look: { skin: 4, hair: 3, hairColor: 5, shirt: 3, pants: 5, glasses: false },
    bio: 'Não aceita desculpa. Mas também dá os melhores abraços.',
  },
  {
    id: 'jorge', name: 'Seu Jorge', role: 'Dono da loja', work: 'shopkeeper', home: 'casa13', offset: 5,
    look: { skin: 5, hair: 0, hairColor: 8, shirt: 2, pants: 2, glasses: true },
    bio: 'Vende de tudo um pouco e adora receber presentes.',
  },
  {
    id: 'nina', name: 'Nina', role: 'Músico de rua', work: 'musician', home: 'residencial', offset: 40,
    look: { skin: 1, hair: 5, hairColor: 6, shirt: 7, pants: 3, glasses: false },
    bio: 'Toca violão no parque e sonha em gravar um disco.',
  },
  {
    id: 'caio', name: 'Caio', role: 'Jardineiro', work: 'gardener', home: 'casa9', offset: -30,
    look: { skin: 2, hair: 0, hairColor: 3, shirt: 3, pants: 2, glasses: false },
    bio: 'Cuida das flores do parque e conversa com as plantas.',
  },
  {
    id: 'manuel', name: 'Chef Manuel', role: 'Cozinheiro do restaurante', work: 'chef', home: 'casa10', offset: -15,
    look: { skin: 3, hair: 0, hairColor: 4, shirt: 7, pants: 0, glasses: false },
    bio: 'Cozinha com amor e nunca revela o segredo do molho.',
  },
  {
    id: 'neide', name: 'Dona Neide', role: 'Caixa do mercado', work: 'cashier', home: 'casa15', offset: 8,
    look: { skin: 4, hair: 2, hairColor: 8, shirt: 1, pants: 4, glasses: true },
    bio: 'Sabe o preço de tudo e a história de todos.',
  },
  {
    id: 'helena', name: 'Dra. Helena', role: 'Médica', work: 'doctor', home: 'casa16', offset: -5,
    look: { skin: 0, hair: 1, hairColor: 2, shirt: 7, pants: 5, glasses: true },
    bio: 'Cuida de todo mundo, mas esquece de descansar.',
  },
  {
    id: 'rui', name: 'Prof. Rui', role: 'Professor', work: 'teacher', home: 'casa5', offset: 18,
    look: { skin: 1, hair: 0, hairColor: 7, shirt: 4, pants: 2, glasses: true },
    bio: 'Ensina matemática com histórias de futebol.',
  },
  {
    id: 'tonho', name: 'Tonho', role: 'Operário da fábrica', work: 'worker', home: 'casa6', offset: -25,
    look: { skin: 5, hair: 0, hairColor: 0, shirt: 3, pants: 1, glasses: false },
    bio: 'Trabalha duro, mas canta o dia inteiro.',
  },
  {
    id: 'lia', name: 'Lia', role: 'Pintora', work: 'artist', home: 'casa11', offset: 30,
    look: { skin: 2, hair: 5, hairColor: 3, shirt: 6, pants: 3, glasses: false },
    bio: 'Pinta telas coloridas e vê arte em tudo.',
  },
  {
    id: 'guiomar', name: 'Dona Guiomar', role: 'Bibliotecária', work: 'librarian', home: 'casa12', offset: -12,
    look: { skin: 1, hair: 2, hairColor: 8, shirt: 5, pants: 4, glasses: true },
    bio: 'Já leu todos os livros da biblioteca. Todos mesmo.',
  },
  {
    id: 'zeca', name: 'Zeca', role: 'Barbeiro', work: 'barber', home: 'residencial', offset: 22,
    look: { skin: 3, hair: 0, hairColor: 1, shirt: 0, pants: 5, glasses: false },
    bio: 'Corta o cabelo e a barba, e ainda dá conselhos de vida.',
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
