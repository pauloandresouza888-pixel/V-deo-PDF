// Clima do bairro — função pura do tempo de jogo, para que todos os jogadores vejam o mesmo céu.
// Um bloco de clima dura WEATHER_BLOCK_MIN minutos de jogo (6 horas de jogo = 3 minutos reais).

export const WEATHER_BLOCK_MIN = 360;

export const WEATHERS = {
  sun: { name: 'Sol', icon: '☀️' },
  cloud: { name: 'Nublado', icon: '⛅' },
  rain: { name: 'Chuva', icon: '🌧️' },
};

// Primeiro dia: sol de manhã, chuva à tarde (para dar para conhecer) e céu nublado à noite.
const FIRST_DAY = { 0: 'cloud', 1: 'sun', 2: 'rain', 3: 'cloud' };

function hash(n) {
  let x = (Math.imul(n | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13; x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export const weatherBlock = (gameMin) => Math.floor(Math.max(0, gameMin) / WEATHER_BLOCK_MIN);

/** Clima ('sun' | 'cloud' | 'rain') em um instante do jogo (minutos desde o dia 1, 00:00). */
export function weatherAt(gameMin) {
  const block = weatherBlock(gameMin);
  if (block in FIRST_DAY) return FIRST_DAY[block];
  const r = hash(block);
  return r < 0.5 ? 'sun' : r < 0.76 ? 'cloud' : 'rain';
}

/** Minutos de jogo até a próxima troca de clima. */
export const weatherChangesIn = (gameMin) => (weatherBlock(gameMin) + 1) * WEATHER_BLOCK_MIN - Math.max(0, gameMin);
