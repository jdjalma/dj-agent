const env = process.env;

export const config = {
  youtubeKey: env.YOUTUBE_API_KEY?.trim() ?? '',
  telegramToken: env.TELEGRAM_BOT_TOKEN?.trim() ?? '',
  telegramUserId: env.TELEGRAM_USER_ID?.trim() ?? '',
  abrirPlayer: env.ABRIR_PLAYER?.trim().toLowerCase() !== 'nao',
  porta: Number(env.PORTA) || 8095,
  regiao: env.REGIAO?.trim() || 'BR',
  ollamaModel: env.OLLAMA_MODEL?.trim() ?? '',
  ollamaUrl: (env.OLLAMA_URL?.trim() || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
};
