import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const ARQUIVOS = {
  '/': ['index.html', 'text/html'],
  '/efeitos.js': ['efeitos.js', 'text/javascript'],
  '/player.js': ['player.js', 'text/javascript'],
  '/estilo.css': ['estilo.css', 'text/css'],
};

// Só o código deste projeto e o player do YouTube rodam na página, e nenhum site pode embuti-la.
const SEGURANCA = {
  'content-security-policy': [
    "default-src 'none'", "script-src 'self' https://www.youtube.com", "style-src 'self'", "img-src 'self' data:",
    "connect-src 'self'", 'frame-src https://www.youtube.com', "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'",
  ].join('; '),
  'x-content-type-options': 'nosniff',
  // O YouTube exige saber a origem da página para liberar o player embutido.
  'referrer-policy': 'strict-origin-when-cross-origin',
};

async function lerJson(req) {
  let corpo = '';
  for await (const parte of req) {
    corpo += parte;
    if (corpo.length > 10_000) throw new Error('grande demais');
  }
  return JSON.parse(corpo);
}

export function criarServidor(dj, porta) {
  let player = null; // só a última página aberta toca, para não sair som dobrado

  const comSom = (v) => {
    const { bpm, estimado, clima } = dj.perfilDe(v);
    return { ...v, som: `${bpm ? `${estimado ? '~' : ''}${Math.round(bpm)} BPM · ` : ''}${clima}` };
  };
  const publico = ({ atual, fila, tocando, volume, posicao, semEfeitos, agente }) => ({
    atual: atual && comSom(atual), fila: fila.map(comSom), tocando, volume, posicao, agente: Boolean(agente), troca: atual && !semEfeitos ? dj.troca : null,
  });
  const enviar = (res, evento, dados) => res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
  dj.on('estado', (e) => player && enviar(player, 'estado', publico(e)));

  dj.on('recarregar', () => player && enviar(player, 'recarregar', {}));

  const servidor = createServer(async (req, res) => {
    const responder = (status, dados) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(dados));
    };
    for (const [nome, valor] of Object.entries(SEGURANCA)) res.setHeader(nome, valor);
    try {
      // Impede que outros sites abertos no navegador comandem o player.
      const hosts = [`localhost:${porta}`, `127.0.0.1:${porta}`];
      const origem = req.headers.origin;
      if (!hosts.includes(req.headers.host) || (origem && !hosts.some((h) => origem === `http://${h}`))) return responder(403, { erro: 'Acesso negado' });

      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && Object.hasOwn(ARQUIVOS, pathname)) {
        const [nome, tipo] = ARQUIVOS[pathname];
        const conteudo = await readFile(new URL(`../public/${nome}`, import.meta.url));
        res.writeHead(200, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'no-cache' });
        return res.end(conteudo);
      }
      if (req.method === 'GET' && pathname === '/api/eventos') {
        // "same-site" também fica de fora: seria outro programa em localhost, em outra porta.
        if (!['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return responder(403, { erro: 'Acesso negado' });
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        if (player) { enviar(player, 'substituido', {}); player.end(); }
        player = res;
        dj.playerConectado = true;
        enviar(res, 'estado', publico(dj.estado));
        const pulso = setInterval(() => res.write(': ok\n\n'), 20_000);
        res.on('close', () => {
          clearInterval(pulso);
          if (player === res) { player = null; dj.playerConectado = false; }
        });
        return;
      }
      if (req.method === 'POST' && ['/api/pedido', '/api/escolha', '/api/fila', '/api/player'].includes(pathname)) {
        if (!req.headers['content-type']?.startsWith('application/json')) return responder(415, { erro: 'Envie JSON' });
        let dados;
        try { dados = await lerJson(req); } catch { return responder(400, { erro: 'JSON inválido' }); }
        if (pathname === '/api/player') {
          await dj.eventoPlayer(dados ?? {});
          return responder(200, { ok: true });
        }
        if (pathname === '/api/escolha') return responder(200, await dj.escolherSugestao(String(dados?.id), dados?.acao));
        if (pathname === '/api/fila') return responder(200, await dj.tocarDaFila(String(dados?.uid)));
        if (typeof dados?.texto !== 'string') return responder(400, { erro: 'Falta o texto' });
        return responder(200, await dj.pedirComPrevia(dados.texto.slice(0, 500)));
      }
      responder(404, { erro: 'Não encontrado' });
    } catch (e) {
      console.error('[servidor]', e);
      if (!res.headersSent) responder(500, { erro: 'Erro interno' });
    }
  });
  servidor.encerrarPlayer = () => { if (player) { enviar(player, 'encerrar', {}); player.end(); } };
  return new Promise((ok, falha) => {
    servidor.once('error', falha);
    servidor.listen(porta, '127.0.0.1', () => ok(servidor));
  });
}
