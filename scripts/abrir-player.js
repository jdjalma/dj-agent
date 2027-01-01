// Reabre a janela do player quando ela foi fechada com o dj-agent ainda rodando.
import { config } from '../src/config.js';
import { abrirJanela, aoEncerrar } from '../src/janela.js';

const janela = abrirJanela(config.porta);
aoEncerrar(() => janela.fechar());
await janela.fim;
process.exit(0);
