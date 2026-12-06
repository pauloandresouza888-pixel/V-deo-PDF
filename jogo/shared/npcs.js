// Moradores (NPCs) do arquipélago e suas rotinas. Módulo puro — usado pelo servidor.

/** Turnos: 'day' (padrão), 'night' (trabalha à tarde/noite), 'free' (autônomo, manhãs), 'student'. */
const N = (id, island, name, role, work, home, offset, look, bio, shift = 'day') => ({
  id, island, name, role, work, home: `${island}-${home}`, offset, look, bio, shift,
});

export const NPCS = [
  // ───────── Ilha do Paraíso
  N('cida', 'paraiso', 'Dona Cida', 'Barista do quiosque', 'barista', 'casa1', 0,
    { skin: 2, hair: 1, hairColor: 1, shirt: 6, pants: 4, glasses: false },
    'Faz o melhor café da ilha e sabe da vida de todo mundo.'),
  N('beto', 'paraiso', 'Beto', 'Garçom', 'waiter', 'casa2', 12,
    { skin: 3, hair: 0, hairColor: 0, shirt: 0, pants: 0, glasses: false },
    'Sempre de bom humor, conta as piadas mais ruins da praia.'),
  N('manuel', 'paraiso', 'Chef Manuel', 'Cozinheiro', 'chef', 'casa3', -15,
    { skin: 3, hair: 0, hairColor: 4, shirt: 7, pants: 0, glasses: false },
    'Cozinha com amor e nunca revela o segredo do molho.'),
  N('neide', 'paraiso', 'Dona Neide', 'Caixa do mercadinho', 'cashier', 'casa4', 8,
    { skin: 4, hair: 2, hairColor: 8, shirt: 1, pants: 4, glasses: true },
    'Sabe o preço de tudo e a história de todos.'),
  N('helena', 'paraiso', 'Dra. Helena', 'Médica do postinho', 'doctor', 'casa5', -5,
    { skin: 0, hair: 1, hairColor: 2, shirt: 7, pants: 5, glasses: true },
    'Cuida de todo mundo, mas esquece de descansar.'),
  N('rui', 'paraiso', 'Prof. Rui', 'Professor', 'teacher', 'casa6', 18,
    { skin: 1, hair: 0, hairColor: 7, shirt: 4, pants: 2, glasses: true },
    'Ensina matemática com histórias de futebol.'),
  N('tati', 'paraiso', 'Tati', 'Personal trainer', 'trainer', 'casa1', -20,
    { skin: 4, hair: 3, hairColor: 5, shirt: 3, pants: 5, glasses: false },
    'Não aceita desculpa. Mas também dá os melhores abraços.'),
  N('lia', 'paraiso', 'Lia', 'Pintora', 'artist', 'casa2', 30,
    { skin: 2, hair: 5, hairColor: 3, shirt: 6, pants: 3, glasses: false },
    'Pinta telas coloridas e vê arte em tudo.'),
  N('nina', 'paraiso', 'Nina', 'Músico de rua', 'musician', 'casa3', 40,
    { skin: 1, hair: 5, hairColor: 6, shirt: 7, pants: 3, glasses: false },
    'Toca violão na praça e sonha em gravar um disco.', 'night'),
  N('caio', 'paraiso', 'Caio', 'Jardineiro', 'gardener', 'casa4', -30,
    { skin: 2, hair: 0, hairColor: 3, shirt: 3, pants: 2, glasses: false },
    'Cuida das flores da praça e conversa com as plantas.', 'free'),
  N('zeca', 'paraiso', 'Seu Zeca', 'Pescador', 'fisherman', 'casa5', -45,
    { skin: 5, hair: 0, hairColor: 8, shirt: 2, pants: 1, glasses: false },
    'Sai antes do sol e volta com histórias do mar.', 'free'),
  N('lara', 'paraiso', 'Lara', 'Analista da cooperativa', 'coworker', 'casa6', 25,
    { skin: 0, hair: 4, hairColor: 2, shirt: 4, pants: 1, glasses: true },
    'Viciada em planilhas e em fofocas do quiosque.'),
  N('jorge', 'paraiso', 'Seu Jorge', 'Dono da loja', 'shopkeeper', 'casa1', 5,
    { skin: 5, hair: 0, hairColor: 8, shirt: 2, pants: 2, glasses: true },
    'Vende de tudo um pouco e adora receber presentes.'),
  N('lurdinha', 'paraiso', 'Dona Lurdinha', 'Vendedora de lanche', 'vendor', 'casa2', -8,
    { skin: 4, hair: 2, hairColor: 1, shirt: 1, pants: 3, glasses: false },
    'Cachorro-quente com molho especial e um sorriso de graça.'),
  N('tonho', 'paraiso', 'Tonho', 'Operário', 'worker', 'casa3', -25,
    { skin: 5, hair: 0, hairColor: 0, shirt: 3, pants: 1, glasses: false },
    'Trabalha duro, mas canta o dia inteiro.'),
  N('guiomar', 'paraiso', 'Dona Guiomar', 'Bibliotecária', 'librarian', 'casa4', -12,
    { skin: 1, hair: 2, hairColor: 8, shirt: 5, pants: 4, glasses: true },
    'Já leu todos os livros da biblioteca. Todos mesmo.'),
  N('otavio', 'paraiso', 'Seu Otávio', 'Chefe da cooperativa', 'boss', 'casa5', -10,
    { skin: 1, hair: 0, hairColor: 8, shirt: 5, pants: 5, glasses: true },
    'Exigente, mas justo. Promove quem trabalha com bom humor.'),

  // ───────── Cidade Costeira
  N('margot', 'litoral', 'Dona Margot', 'Barista do café', 'barista', 'casa1', 10,
    { skin: 0, hair: 2, hairColor: 4, shirt: 6, pants: 4, glasses: false },
    'Conhece cada cliente pelo nome e pelo pedido.'),
  N('gil', 'litoral', 'Gil', 'Garçom', 'waiter', 'casa2', -18,
    { skin: 2, hair: 0, hairColor: 1, shirt: 0, pants: 0, glasses: false },
    'Serve o prato antes de você terminar de pedir.'),
  N('tiao', 'litoral', 'Tião', 'Barbeiro', 'barber', 'casa3', 22,
    { skin: 3, hair: 0, hairColor: 1, shirt: 0, pants: 5, glasses: false },
    'Corta o cabelo e a barba, e ainda dá conselhos de vida.'),
  N('diva', 'litoral', 'Dona Diva', 'Caixa do mercado', 'cashier', 'casa4', 14,
    { skin: 4, hair: 1, hairColor: 8, shirt: 1, pants: 4, glasses: true },
    'Conversa com todo mundo na fila e nunca perde a conta.'),
  N('arnaldo', 'litoral', 'Seu Arnaldo', 'Dono da loja', 'shopkeeper', 'casa5', -6,
    { skin: 5, hair: 0, hairColor: 7, shirt: 2, pants: 2, glasses: true },
    'Guarda de tudo: de prego a chapéu de sol.'),
  N('celina', 'litoral', 'Dra. Celina', 'Chefe do escritório', 'boss', 'casa6', -22,
    { skin: 1, hair: 4, hairColor: 2, shirt: 5, pants: 5, glasses: true },
    'Adora o mar e planilhas bem-feitas, nessa ordem.'),
  N('pedro', 'litoral', 'Pedro', 'Analista', 'coworker', 'casa1', 33,
    { skin: 2, hair: 0, hairColor: 3, shirt: 4, pants: 1, glasses: false },
    'Corre na orla antes do expediente e chega cedo.'),
  N('rosa', 'litoral', 'Chef Rosa', 'Cozinheira do restaurante', 'chef', 'casa2', -12,
    { skin: 3, hair: 3, hairColor: 5, shirt: 7, pants: 0, glasses: false },
    'O peixe é sempre fresco: ela conhece os barcos pelo nome.'),
  N('lauro', 'litoral', 'Dr. Lauro', 'Médico', 'doctor', 'casa3', 6,
    { skin: 1, hair: 0, hairColor: 8, shirt: 7, pants: 5, glasses: true },
    'Receita: praia, sol e um pouco de paciência.'),
  N('marta', 'litoral', 'Profa. Marta', 'Professora', 'teacher', 'casa4', -28,
    { skin: 2, hair: 1, hairColor: 6, shirt: 4, pants: 2, glasses: true },
    'Leva a turma para estudar na praia em dia de sol.'),
  N('nando', 'litoral', 'Nando', 'Operário do porto', 'worker', 'casa5', -35,
    { skin: 5, hair: 0, hairColor: 0, shirt: 3, pants: 1, glasses: false },
    'Sabe de cor o horário de cada balsa.'),
  N('bel', 'litoral', 'Bel', 'Pintora ao ar livre', 'artist', 'casa6', 28,
    { skin: 0, hair: 5, hairColor: 3, shirt: 6, pants: 3, glasses: false },
    'Pinta o pôr do sol do calçadão todos os dias.'),
  N('cau', 'litoral', 'Cau', 'Músico do calçadão', 'musician', 'casa1', 48,
    { skin: 3, hair: 5, hairColor: 0, shirt: 7, pants: 3, glasses: false },
    'Toca samba na orla até o último navio sair.', 'night'),
  N('ze', 'litoral', 'Zé', 'Jardineiro do parque', 'gardener', 'casa2', -40,
    { skin: 4, hair: 0, hairColor: 3, shirt: 3, pants: 2, glasses: false },
    'As árvores do parque linear são filhas dele.', 'free'),
  N('tico', 'litoral', 'Tico', 'Pescador do porto', 'fisherman', 'casa3', -50,
    { skin: 5, hair: 0, hairColor: 8, shirt: 2, pants: 1, glasses: false },
    'Conta que já pescou um peixe maior que a balsa.', 'free'),
  N('carmem', 'litoral', 'Dona Carmem', 'Lanche do calçadão', 'vendor', 'casa4', -4,
    { skin: 4, hair: 2, hairColor: 1, shirt: 1, pants: 3, glasses: false },
    'Pipoca quentinha e água de coco gelada.'),

  // ───────── Metrópole
  N('henrique', 'metropole', 'Dr. Henrique', 'Diretor do escritório', 'boss', 'casa1', -14,
    { skin: 1, hair: 0, hairColor: 8, shirt: 5, pants: 5, glasses: true },
    'Fala em metas, mas sorri quando alguém traz café.'),
  N('bruna', 'metropole', 'Bruna', 'Analista', 'coworker', 'casa2', 20,
    { skin: 0, hair: 4, hairColor: 2, shirt: 4, pants: 1, glasses: true },
    'Resolve tudo com uma planilha e um emoji.'),
  N('igor', 'metropole', 'Igor', 'Estagiário', 'coworker', 'casa3', 44,
    { skin: 2, hair: 0, hairColor: 0, shirt: 4, pants: 0, glasses: false },
    'Chega cedo, sai tarde e ainda acha tempo para o jogo.', 'student'),
  N('max', 'metropole', 'Max', 'Barbeiro', 'barber', 'casa4', 16,
    { skin: 3, hair: 0, hairColor: 1, shirt: 0, pants: 5, glasses: false },
    'Corte moderno, conversa antiga.'),
  N('valdir', 'metropole', 'Seu Valdir', 'Lojista', 'shopkeeper', 'casa1', 4,
    { skin: 5, hair: 0, hairColor: 7, shirt: 2, pants: 2, glasses: true },
    'Tem o que você precisa antes de você saber que precisa.'),
  N('sonia', 'metropole', 'Sônia', 'Caixa do mercado', 'cashier', 'casa2', -9,
    { skin: 4, hair: 2, hairColor: 8, shirt: 1, pants: 4, glasses: true },
    'Rápida no caixa e rápida na fofoca.'),
  N('kenji', 'metropole', 'Chef Kenji', 'Cozinheiro', 'chef', 'casa3', -16,
    { skin: 1, hair: 0, hairColor: 0, shirt: 7, pants: 0, glasses: false },
    'Prepara o prato em silêncio e serve com um aceno.'),
  N('livia', 'metropole', 'Dra. Lívia', 'Médica', 'doctor', 'casa4', 2,
    { skin: 0, hair: 1, hairColor: 2, shirt: 7, pants: 5, glasses: true },
    'Trabalha no hospital e corre no parque aos fins de semana.'),
  N('andre', 'metropole', 'Prof. André', 'Professor', 'teacher', 'casa1', 24,
    { skin: 3, hair: 0, hairColor: 4, shirt: 4, pants: 2, glasses: true },
    'Explica a cidade como se fosse uma aula de geografia.'),
  N('ivone', 'metropole', 'Dona Ivone', 'Bibliotecária', 'librarian', 'casa2', -11,
    { skin: 1, hair: 2, hairColor: 8, shirt: 5, pants: 4, glasses: true },
    'A biblioteca é o lugar mais silencioso — e o mais vivo — da cidade.'),
  N('rafa', 'metropole', 'Rafa', 'Personal trainer', 'trainer', 'casa3', -24,
    { skin: 4, hair: 3, hairColor: 5, shirt: 3, pants: 5, glasses: false },
    'Mais uma repetição! Você consegue!'),
  N('guto', 'metropole', 'Guto', 'Grafiteiro', 'artist', 'casa4', 36,
    { skin: 2, hair: 5, hairColor: 6, shirt: 6, pants: 3, glasses: false },
    'Transforma muros cinzentos em telas gigantes.', 'free'),
  N('val', 'metropole', 'Val', 'Operário', 'worker', 'casa1', -30,
    { skin: 5, hair: 0, hairColor: 0, shirt: 3, pants: 1, glasses: false },
    'Constrói a cidade e conhece cada esquina.'),
  N('dora', 'metropole', 'Dora', 'Musicista', 'musician', 'casa2', 52,
    { skin: 1, hair: 5, hairColor: 6, shirt: 7, pants: 3, glasses: false },
    'Toca na praça e o metrô inteiro para para ouvir.', 'night'),
  N('moura', 'metropole', 'Sargento Moura', 'Policial', 'police', 'casa3', 8,
    { skin: 3, hair: 0, hairColor: 1, shirt: 5, pants: 0, glasses: false },
    'Ronda a praça e conhece todo mundo pelo nome.'),
  N('juca', 'metropole', 'Seu Juca', 'Pipoca da praça', 'vendor', 'casa4', -2,
    { skin: 4, hair: 0, hairColor: 8, shirt: 1, pants: 3, glasses: false },
    'Pipoca com muito sal e um conselho de graça.'),
  N('nilo', 'metropole', 'Nilo', 'Jardineiro', 'gardener', 'casa1', -38,
    { skin: 2, hair: 0, hairColor: 3, shirt: 3, pants: 2, glasses: false },
    'Cuida do parque como se fosse a sala de casa.', 'free'),

  // ───────── Subúrbio
  N('zelia', 'suburbio', 'Dona Zélia', 'Barista do café da vila', 'barista', 'casa1', 6,
    { skin: 2, hair: 1, hairColor: 1, shirt: 6, pants: 4, glasses: false },
    'Bolo de fubá às quatro e café coado na hora.'),
  N('leo', 'suburbio', 'Léo', 'Garçom', 'waiter', 'casa2', -20,
    { skin: 3, hair: 0, hairColor: 0, shirt: 0, pants: 0, glasses: false },
    'Sabe o pedido de todo mundo antes de perguntar.'),
  N('celia', 'suburbio', 'Dona Célia', 'Caixa do mercado', 'cashier', 'casa3', 15,
    { skin: 4, hair: 2, hairColor: 8, shirt: 1, pants: 4, glasses: true },
    'Anota fiado num caderno e nunca esquece.'),
  N('ademir', 'suburbio', 'Seu Ademir', 'Bibliotecário', 'librarian', 'casa4', -13,
    { skin: 1, hair: 0, hairColor: 8, shirt: 5, pants: 4, glasses: true },
    'Lê para as crianças todo sábado de manhã.'),
  N('duda', 'suburbio', 'Duda', 'Personal trainer', 'trainer', 'casa5', -26,
    { skin: 4, hair: 3, hairColor: 5, shirt: 3, pants: 5, glasses: false },
    'Treina no parque e incentiva até quem só quer observar.'),
  N('silvia', 'suburbio', 'Profa. Sílvia', 'Professora', 'teacher', 'casa6', 21,
    { skin: 0, hair: 1, hairColor: 2, shirt: 4, pants: 2, glasses: true },
    'Dá aula na escola da vila e passeia com a turma no parque.'),
  N('neco', 'suburbio', 'Neco', 'Barbeiro', 'barber', 'casa7', 26,
    { skin: 3, hair: 0, hairColor: 1, shirt: 0, pants: 5, glasses: false },
    'A barbearia é o ponto de encontro da rua.'),
  N('dirceu', 'suburbio', 'Seu Dirceu', 'Dono da mercearia', 'shopkeeper', 'casa8', 3,
    { skin: 5, hair: 0, hairColor: 7, shirt: 2, pants: 2, glasses: true },
    'Entrega em casa e ainda empresta a escada.'),
  N('elza', 'suburbio', 'Dra. Elza', 'Chefe do escritório', 'boss', 'casa9', -17,
    { skin: 1, hair: 4, hairColor: 8, shirt: 5, pants: 5, glasses: true },
    'Organiza o bairro inteiro em etiquetas coloridas.'),
  N('tomas', 'suburbio', 'Tomás', 'Analista', 'coworker', 'casa10', 31,
    { skin: 2, hair: 0, hairColor: 3, shirt: 4, pants: 1, glasses: false },
    'Trabalha de casa às vezes e não perde o horário.'),
  N('biu', 'suburbio', 'Biu', 'Operário', 'worker', 'casa11', -32,
    { skin: 5, hair: 0, hairColor: 0, shirt: 3, pants: 1, glasses: false },
    'Conserta tudo: do portão ao telhado do vizinho.'),
  N('mel', 'suburbio', 'Mel', 'Músico', 'musician', 'casa12', 46,
    { skin: 1, hair: 5, hairColor: 6, shirt: 7, pants: 3, glasses: false },
    'Anima as noites do parque com violão e pandeiro.', 'night'),
  N('anisio', 'suburbio', 'Seu Anísio', 'Jardineiro', 'gardener', 'casa1', -42,
    { skin: 4, hair: 0, hairColor: 8, shirt: 3, pants: 2, glasses: false },
    'Os canteiros da vila são obra dele.', 'free'),
  N('neusa', 'suburbio', 'Dona Neusa', 'Lanche do parque', 'vendor', 'casa2', -7,
    { skin: 4, hair: 2, hairColor: 1, shirt: 1, pants: 3, glasses: false },
    'Salgado quentinho e um papo demorado.'),
];

export const NPC_BY_ID = Object.fromEntries(NPCS.map((n) => [n.id, n]));

/**
 * O que o NPC deve fazer num dado horário do dia (minutos desde 00:00).
 * 'home' | 'breakfast' | 'work' | 'lunch' | 'leisure'
 * @param dow dia da semana (0 = segunda … 6 = domingo); no fim de semana ninguém de expediente trabalha.
 */
export function npcPlan(npc, tod, dow = 0) {
  const t = (((tod + (npc.offset || 0)) % 1440) + 1440) % 1440;
  const weekend = dow >= 5;
  switch (npc.shift) {
    case 'night':                               // trabalha à tarde e à noite
      if (t < 600 || t >= 1470) return 'home';  // 01:30 – 10:00
      if (t < 960) return 'leisure';             // 10:00 – 16:00
      return 'work';                             // 16:00 – 01:30
    case 'free':                                // autônomo: trabalha de manhã, vive a tarde
      if (t < 420 || t >= 1290) return 'home';  // 21:30 – 07:00
      if (t < 690) return weekend ? 'leisure' : 'work';
      if (t < 780) return 'lunch';
      return 'leisure';
    case 'student':
      if (t < 450 || t >= 1290) return 'home';
      if (t < 750) return weekend ? 'leisure' : 'work';
      if (t < 810) return 'lunch';
      return 'leisure';
    default:
      if (t < 390 || t >= 1350) return 'home';  // 06:30 – 22:30
      if (t < 480) return 'breakfast';          // até 08:00
      if (weekend) return t < 780 ? 'leisure' : 'lunch';
      if (t < 720) return 'work';               // 08:00 – 12:00
      if (t < 780) return 'lunch';              // 12:00 – 13:00
      if (t < 1080) return 'work';              // 13:00 – 18:00
      return 'leisure';                         // 18:00 – 22:30
  }
}

// Falas dos NPCs (o cliente escolhe uma ao acaso)
export const NPC_LINES = {
  chat: ['Oi! Tudo bem?', 'Como foi o seu dia?', 'Adoro esse lugar!', 'Você viu o céu hoje?', 'Depois passa no café!', 'Que dia lindo!', 'Sabe de alguma novidade?'],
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
  // papo de cada ilha
  island: {
    paraiso: ['Já tomou água de coco hoje?', 'A água está uma delícia!', 'Olha que pôr do sol!', 'Aqui o tempo anda devagar.', 'Vamos jogar vôlei na praia?'],
    litoral: ['A balsa das cinco está atrasada de novo.', 'Corrida na orla hoje?', 'O peixe do restaurante está fresco.', 'Essa brisa do mar é tudo de bom.', 'Já viu o porto hoje?'],
    metropole: ['O metrô está cheio hoje.', 'Tem show na praça mais tarde!', 'Essa cidade nunca dorme.', 'Trânsito na avenida, fuja!', 'Tem um café novo no quarteirão.'],
    suburbio: ['Café da vila com bolo de fubá!', 'As crianças estão no parque.', 'Aqui todo mundo se conhece.', 'Vai ter música no parque hoje.', 'Que silêncio bom...'],
  },
};

/** Sorteia uma fala para o NPC, misturando as gerais com as da ilha. */
export function npcLine(kind, island) {
  const base = NPC_LINES[kind] || NPC_LINES.chat;
  const extra = kind === 'chat' || kind === 'greet' ? (NPC_LINES.island[island] || []) : [];
  const all = base.concat(extra);
  return all[Math.floor(Math.random() * all.length)];
}
