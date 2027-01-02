import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { Dj } from './dj.js';
import { criarInterprete } from './interpretar.js';
import { Analise } from './analise.js';
import { criarDeezer } from './deezer.js';
import { Memoria } from './memoria.js';
import { abrirJanela, aoEncerrar } from './janela.js';
import { criarServidor } from './servidor.js';
import { iniciarTelegram } from './telegram.js';
import { criarYoutube } from './youtube.js';

if (!config.youtubeKey) {
  console.error('Falta YOUTUBE_API_KEY no arquivo .env. Veja o passo a passo no README.md.');
  process.exit(1);
}

const deezer = criarDeezer();
const dj = new Dj({
  youtube: criarYoutube({ chave: config.youtubeKey, regiao: config.regiao, arquivo: fileURLToPath(new URL('../dados/buscas.json', import.meta.url)) }),
  interpretar: criarInterprete(config),
  similares: deezer,
  analise: new Analise({ fonte: deezer }),
  memoria: new Memoria(fileURLToPath(new URL('../dados/memoria.json', import.meta.url))),
  arquivo: fileURLToPath(new URL('../dados/estado.json', import.meta.url)),
});

let servidor;
try {
  servidor = await criarServidor(dj, config.porta);
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${config.porta} já está em uso. O dj-agent já está aberto?` : e.message);
  process.exit(1);
}
dj.analisarFila(); // os BPMs não ficam gravados: a fila salva é medida de novo ao abrir
const janela = config.abrirPlayer ? abrirJanela(config.porta) : null;
aoEncerrar(async () => {
  servidor.encerrarPlayer(); // alcança também uma janela aberta por "npm run player"
  await janela?.fechar();
});
console.log(`Player: http://localhost:${config.porta}  (Ctrl+C encerra tudo; fechou a janela sem querer? npm run player)`);

if (config.telegramToken) iniciarTelegram({ token: config.telegramToken, donoId: config.telegramUserId, dj, arquivo: fileURLToPath(new URL('../dados/telegram.json', import.meta.url)) });
else console.log('Telegram não configurado: faça os pedidos pela página.');
