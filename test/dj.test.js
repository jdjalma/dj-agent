import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { interpretarPorRegras as r, criarInterprete } from '../src/interpretar.js';
import { Dj, escolher } from '../src/dj.js';
import { criarYoutube, duracaoIso } from '../src/youtube.js';
import { criarServidor } from '../src/servidor.js';

const v = (videoId, min) => ({ videoId, titulo: videoId, canal: 'c', segundos: min * 60 });
const novoDj = (videos, extra = {}) =>
  new Dj({ youtube: { buscar: async () => videos, porId: async (id) => v(id, 5), ...extra }, interpretar: async (t) => r(t) });

// formatoDito só diz se o formato foi pedido com palavras; é conferido em formato.test.js.
const semMarca = ({ formatoDito, ...p }) => p;

test('entende pedidos', () => {
  const casos = {
    'toca um melodic techno por 2 horas': { acao: 'tocar', modo: 'set', busca: 'melodic techno', minutos: 120 },
    'Toca house por uma hora e meia': { acao: 'tocar', modo: 'set', busca: 'house', minutos: 90 },
    'toca trance 1h30': { acao: 'tocar', modo: 'set', busca: 'trance', minutos: 90 },
    'quero ouvir techno por meia hora': { acao: 'tocar', modo: 'set', busca: 'techno', minutos: 30 },
    '/tocar deep house 45 min': { acao: 'tocar', modo: 'set', busca: 'deep house', minutos: 45 },
    'toca um set do Boris Brejcha': { acao: 'tocar', modo: 'set', busca: 'boris brejcha' },
    'algo para trabalhar': { acao: 'tocar', modo: 'set', busca: 'progressive house' },
    'toca música eletrônica': { acao: 'tocar', modo: 'set', busca: 'melodic techno' },
    'toca a música Strobe deadmau5': { acao: 'tocar', modo: 'faixa', busca: 'strobe deadmau5' },
    'depois toca músicas do Astrix': { acao: 'tocar', modo: 'faixas', busca: 'astrix', quando: 'seguida' },
    'toca techno depois': { acao: 'tocar', modo: 'set', busca: 'techno', quando: 'seguida' },
    'toca agora techno': { acao: 'tocar', modo: 'set', busca: 'techno', quando: 'agora' },
    '/previa de deep house': { acao: 'tocar', modo: 'set', busca: 'deep house', quando: 'previa' },
    'depois https://youtu.be/dQw4w9WgXcQ': { acao: 'tocar', videoId: 'dQw4w9WgXcQ', quando: 'seguida' },
    'adiciona deep house': { acao: 'adicionar', modo: 'set', busca: 'deep house' },
    techno: { acao: 'tocar', modo: 'set', busca: 'techno' },
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3': { acao: 'tocar', videoId: 'dQw4w9WgXcQ' },
    'pule para a proxima que seja parecido com day din e captain hook': { quando: 'agora', acao: 'tocar', modo: 'faixas', busca: 'day din e captain hook', artistas: ['day din', 'captain hook'] },
    'toca algo no estilo do Astrix por 2 horas': { acao: 'tocar', modo: 'set', busca: 'astrix', artistas: ['astrix'], minutos: 120 },
    'adiciona algo tipo Ace Ventura, Liquid Soul e Vini Vici': { acao: 'adicionar', modo: 'faixas', busca: 'ace ventura e liquid soul e vini vici', artistas: ['ace ventura', 'liquid soul', 'vini vici'] },
    'toca músicas do Astrix': { acao: 'tocar', modo: 'faixas', busca: 'astrix' },
    'toca umas músicas de psytrance por 1 hora': { acao: 'tocar', modo: 'faixas', busca: 'psytrance', minutos: 60 },
    'músicas eletrônicas': { acao: 'tocar', modo: 'faixas', busca: 'melodic techno' },
    'toca Astrix, só músicas': { acao: 'tocar', modo: 'faixas', busca: 'astrix' },
    'muda para músicas do Astrix': { quando: 'agora', acao: 'tocar', modo: 'faixas', busca: 'astrix' },
    'adiciona músicas parecidas com Day Din': { acao: 'adicionar', modo: 'faixas', busca: 'day din', artistas: ['day din'] },
    'toca uma música parecida com Day Din': { acao: 'tocar', modo: 'faixas', busca: 'day din', artistas: ['day din'] },
    'toca músicas parecidas com a música Strobe do deadmau5': { acao: 'tocar', modo: 'faixas', busca: 'strobe do deadmau5', musica: 'strobe deadmau5' },
    'muda para psytrance': { quando: 'agora', acao: 'tocar', modo: 'set', busca: 'psytrance' },
    'pule para um techno': { quando: 'agora', acao: 'tocar', modo: 'set', busca: 'techno' },
    'pule': { acao: 'pular' },
    'pule para a próxima': { acao: 'pular' },
    'pular para a próxima música': { acao: 'pular' },
    'próxima': { acao: 'pular' },
    'pula essa música': { acao: 'pular' },
    '/pular@meu_bot': { acao: 'pular' },
    'para a música': { acao: 'parar' },
    'para de tocar': { acao: 'parar' },
    'volume 60': { acao: 'volume', valor: 60 },
    '/volume 250': { acao: 'volume', valor: 100 },
    'aumenta o som': { acao: 'volume', delta: 15 },
    'o que está tocando?': { acao: 'agora' },
    'qual a previsão do tempo': { acao: 'desconhecida' },
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.deepEqual(semMarca(r(texto)), esperado, texto);
});

test('IA refina o pedido e cai para as regras quando falha', async () => {
  const resposta = { acao: 'tocar', modo: 'set', busca: 'dub techno', minutos: 0 };
  const ok = criarInterprete({ ollamaModel: 'x', ollamaUrl: 'http://x', fetchImpl: async () => Response.json({ message: { content: JSON.stringify(resposta) } }) });
  assert.deepEqual(await ok('toca algo esfumaçado por 2 horas'), { acao: 'tocar', modo: 'set', busca: 'dub techno', minutos: 120 });
  const falha = criarInterprete({ ollamaModel: 'x', ollamaUrl: 'http://x', fetchImpl: async () => { throw new Error('fora'); } });
  assert.equal((await falha('toca techno')).busca, 'techno');
});

test('escolhe sets que cobrem a duração, sem repetir', () => {
  const lista = [v('a', 300), v('b', 60), v('c', 62), v('d', 90)];
  assert.deepEqual(escolher(lista, { minutos: 120 }).map((x) => x.videoId), ['b', 'c']);
  assert.deepEqual(escolher([v('a', 300)], { minutos: 60 }).map((x) => x.videoId), ['a']);
  assert.equal(escolher(lista, { jaTocados: new Set(['a']), quantidade: 1 })[0].videoId, 'b');
});

test('avança no fim, ignora aviso atrasado e reabastece a rádio', async () => {
  const dj = novoDj([v('a', 60), v('b', 60), v('c', 60), v('d', 60)]);
  await dj.pedir('toca techno');
  const primeiro = dj.estado.atual.uid;
  await dj.eventoPlayer({ tipo: 'fim', uid: primeiro });
  await dj.eventoPlayer({ tipo: 'fim', uid: primeiro });
  assert.equal(dj.estado.atual.videoId, 'b');
  await dj.pedir('pular');
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'd');
});

test('com vários artistas, intercala os sets', async () => {
  const porArtista = { 'day din': [v('d1', 60), v('d2', 60)], 'captain hook': [v('c1', 60), v('d1', 60)] };
  const dj = novoDj([], { buscar: async (a) => porArtista[a] });
  await dj.pedir('pule para a proxima que seja parecido com day din e captain hook');
  assert.deepEqual([dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId), ['d1', 'c1', 'd2']);
});

test('com duração pedida, para no fim da fila', async () => {
  const dj = novoDj([v('a', 60), v('b', 60)]);
  await dj.pedir('toca techno por 1 hora');
  await dj.eventoPlayer({ tipo: 'fim', uid: dj.estado.atual.uid });
  assert.equal(dj.estado.atual, null);
  assert.equal(dj.estado.tocando, false);
});

test('pausa depois de cinco erros seguidos', async () => {
  const dj = novoDj([v('a', 60), v('b', 60), v('c', 60)]);
  const avisos = [];
  dj.on('aviso', (a) => avisos.push(a));
  await dj.pedir('toca techno');
  for (let i = 0; i < 5; i++) await dj.eventoPlayer({ tipo: 'erro', uid: dj.estado.atual.uid, codigo: 150 });
  assert.equal(dj.estado.tocando, false);
  assert.equal(avisos.length, 2, 'um na primeira falha e outro ao pausar');
  assert.match(avisos[1], /Pausei/);
});

test('falha na busca vira resposta e mantém o que toca', async () => {
  const dj = novoDj([v('a', 60)]);
  await dj.pedir('toca techno');
  dj.youtube.buscar = async () => { throw new Error('cota'); };
  assert.match(await dj.pedir('toca house'), /cota/);
  assert.equal(dj.estado.atual.videoId, 'a');
});

test('YouTube: filtra vídeos que não tocam e guarda a busca', async () => {
  assert.equal(duracaoIso('PT1H2M3S'), 3723);
  const item = (id, extra = {}) => ({ id, snippet: { title: id, channelTitle: 'c', liveBroadcastContent: 'none' }, status: { embeddable: true }, contentDetails: { duration: 'PT1H' }, ...extra });
  let chamadas = 0;
  const yt = criarYoutube({ chave: 'segredo', fetchImpl: async (url, o) => {
    chamadas++;
    assert.ok(!url.includes('segredo'));
    assert.equal(o.headers['x-goog-api-key'], 'segredo');
    return Response.json({ items: url.includes('/search?')
      ? ['a', 'b', 'c'].map((videoId) => ({ id: { videoId } }))
      : [item('c'), item('b', { status: { embeddable: false } }), item('a', { contentDetails: { duration: 'PT1H', regionRestriction: { blocked: ['BR'] } } })] });
  } });
  assert.deepEqual((await yt.buscar('x')).map((x) => x.videoId), ['c']);
  await yt.buscar('x');
  assert.equal(chamadas, 2);
});

test('servidor recusa outros sites', async () => {
  const porta = 18095;
  const s = await criarServidor(novoDj([v('a', 60)]), porta);
  const enviar = (headers) => new Promise((ok, erro) => {
    const q = request({ port: porta, host: '127.0.0.1', path: '/api/pedido', method: 'POST', headers: { 'content-type': 'application/json', ...headers } }, (res) => { res.resume(); ok(res.statusCode); });
    q.on('error', erro);
    q.end('{"texto":"fila"}');
  });
  try {
    assert.equal(await enviar({}), 200);
    assert.equal(await enviar({ origin: `http://localhost:${porta}` }), 200);
    assert.equal(await enviar({ origin: 'https://site.com' }), 403);
    assert.equal(await enviar({ host: 'site.com' }), 403);
    assert.equal(await enviar({ 'content-type': 'text/plain' }), 415);
  } finally {
    s.closeAllConnections();
    s.close();
  }
});
