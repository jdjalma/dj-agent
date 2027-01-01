import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { criarYoutube } from '../src/youtube.js';
import { Dj } from '../src/dj.js';

const LINK = 'https://music.youtube.com/playlist?list=OLAK5uy_AbCdEf-123&si=x&drli=1';
const v = (id) => ({ videoId: id, titulo: id, canal: 'c', segundos: 240 });

test('reconhece links de playlist', () => {
  assert.deepEqual(r(LINK), { acao: 'tocar', playlistId: 'OLAK5uy_AbCdEf-123' });
  assert.deepEqual(r(`adiciona ${LINK}`), { acao: 'adicionar', playlistId: 'OLAK5uy_AbCdEf-123' });
  assert.equal(r(`depois ${LINK}`).quando, 'seguida');
  assert.deepEqual(r('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM123'), { acao: 'tocar', videoId: 'dQw4w9WgXcQ' });
  assert.equal(r('https://open.spotify.com/track/abc').acao, 'linkdesconhecido');
});

test('o álbum toca inteiro, na ordem, e pular vai à próxima dele', async () => {
  const faixas = Array.from({ length: 12 }, (_, i) => v(`f${i}`));
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: {
    buscar: async (b) => [v(`${b}1`), v(`${b}2`)], porId: async (id) => v(id), playlist: async (id) => (id.startsWith('OLAK') ? { titulo: 'Disco', videos: faixas, total: 13 } : null) } });
  await dj.pedir(LINK);
  assert.deepEqual([dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId), faixas.map((x) => x.videoId));
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'f1');
  await dj.pedir('limpar');
  await dj.pedir('toca agora pagode');
  const d = await dj.pedirComPrevia(LINK);
  assert.match(d.texto, /Disco: 12 músicas, .*\(1 ficou de fora\)/);
  assert.equal(d.sugestao.temOutra, false);
  assert.match((await dj.escolherSugestao(d.sugestao.id, 'fim')).texto, /e mais 2/);
  assert.equal(dj.estado.fila.filter((x) => x.manual).length, 12);
  assert.match((await dj.pedirComPrevia('https://www.youtube.com/playlist?list=PLprivada123')).texto, /Não consegui abrir/);
});

test('reconhece links de artista', () => {
  const casos = {
    'https://music.youtube.com/@OzricTentaclesOfficial': '@OzricTentaclesOfficial', 'https://www.youtube.com/@Alok/videos?x=1': '@Alok',
    'https://music.youtube.com/channel/UCsbWPmIwbmnvM-DykpEfwzA': 'UCsbWPmIwbmnvM-DykpEfwzA', 'https://youtube.com/user/astrix': 'user/astrix',
    'https://youtube.com/@Jo%C3%A3o': '@João',
  };
  for (const [link, canalId] of Object.entries(casos)) assert.deepEqual(r(link), { acao: 'tocar', canalId, embaralhar: true }, link);
  assert.equal(r('adiciona https://youtube.com/@Alok').acao, 'adicionar');
  assert.equal(r(`${LINK} aleatório`).embaralhar, true);
  assert.equal(r('https://youtube.com/playlist?list=PLshuffle').embaralhar, undefined);
});

test('link de artista toca o canal embaralhado e completa se houver poucas', async () => {
  const faixas = Array.from({ length: 30 }, (_, i) => v(`f${i}`));
  const buscas = [];
  let videos = faixas;
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: {
    buscar: async (b) => { buscas.push(b); return [v('b1'), v('b2'), v('f0')]; }, canal: async (c) => (c === '@Banda' ? { nome: 'Banda', videos } : null) } });
  const ids = () => [dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId);
  const resposta = await dj.pedir('https://music.youtube.com/@Banda');
  assert.match(resposta, /Banda: 30 músicas, 2h00, em ordem aleatória/);
  assert.notDeepEqual(ids(), faixas.map((x) => x.videoId));
  assert.deepEqual(ids().sort(), faixas.map((x) => x.videoId).sort());
  assert.deepEqual(buscas, []);
  videos = faixas.slice(0, 1);
  await dj.pedir('limpar');
  await dj.pedir('https://music.youtube.com/@Banda');
  assert.deepEqual(ids().sort(), ['b1', 'b2', 'f0']);
  assert.match(await dj.pedir('https://music.youtube.com/@Ninguem'), /Não encontrei esse artista/);
});

test('canal: só as músicas, com o nome limpo; null se não existe', async () => {
  const fetchImpl = async (url) => {
    const u = new URL(url); const q = u.searchParams; const recurso = u.pathname.split('/').at(-1);
    const ok = (d) => ({ ok: true, json: async () => d });
    if (recurso === 'channels') return ok(q.get('forHandle') === '@Banda' ? { items: [{ snippet: { title: 'Banda Official' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] } : {});
    if (recurso === 'playlistItems') return ok({ items: ['Canção', 'Interview'].map((videoId) => ({ contentDetails: { videoId } })) });
    return ok({ items: q.get('id').split(',').map((id) => ({ id, snippet: { title: id, channelTitle: 'c', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT4M' } })) });
  };
  const y = criarYoutube({ chave: 'k', fetchImpl });
  const c = await y.canal('@Banda');
  assert.equal(c.nome, 'Banda');
  assert.deepEqual(c.videos.map((x) => x.titulo), ['Canção']);
  assert.equal(await y.canal('@Nada'), null);
});

test('aleatório: comando e parte do pedido', () => {
  for (const t of ['aleatório', '/aleatorio', 'embaralha', 'embaralha a fila', 'mistura a fila', 'misturar os itens da fila', 'toca no aleatório', 'modo aleatório', 'pode embaralhar', 'ativa o shuffle']) assert.deepEqual(r(t), { acao: 'embaralhar' }, t);
  for (const t of ['toca músicas do Astrix no aleatório', 'toca músicas do Astrix em ordem aleatória', 'aleatório músicas do Astrix', 'embaralha as músicas do Astrix']) {
    const { acao, busca, modo, embaralhar } = r(t);
    assert.deepEqual({ acao, busca, modo, embaralhar }, { acao: 'tocar', busca: 'astrix', modo: 'faixas', embaralhar: true }, t);
  }
  assert.equal(r('toca agora músicas do Astrix aleatório').quando, 'agora');
  assert.equal(r('toca uma música aleatória').surpresa, true);
  assert.equal(r('toca a música Aleatório').busca, 'aleatorio');
});

test('embaralhar a fila não mexe no som, mantém os pedidos na frente e pode ser desfeito', async () => {
  const faixas = Array.from({ length: 30 }, (_, i) => v(`f${i}`));
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: { buscar: async (b) => [v(`${b}1`), v(`${b}2`), v(`${b}3`)], playlist: async () => ({ titulo: 'D', videos: faixas, total: 30 }) } });
  const ids = () => dj.estado.fila.map((x) => x.videoId);
  await dj.pedirComPrevia('toca rock');
  await dj.pedirComPrevia(`depois ${LINK}`);
  const antes = ids();
  const { uid } = dj.estado.atual;
  assert.match((await dj.pedirComPrevia('aleatório', { controle: false })).texto, /Só o dono/);
  assert.match((await dj.pedirComPrevia('aleatório')).texto, /Fila embaralhada/);
  assert.notDeepEqual(ids(), antes);
  assert.deepEqual(ids().toSorted(), antes.toSorted());
  assert.deepEqual(ids().slice(30).toSorted(), ['rock2', 'rock3']);
  assert.equal(dj.estado.atual.uid, uid);
  // A próxima já tocou: desfazer não a repete.
  await dj.eventoPlayer({ tipo: 'fim', uid });
  const tocou = dj.estado.atual.videoId;
  await dj.pedirComPrevia('não era isso');
  assert.deepEqual(ids(), antes.filter((id) => id !== tocou));
});

test('por artista: junta e recupera a ordem de antes de misturar', async () => {
  for (const t of ['por artista', '/porartista', 'organiza a fila por artista', 'restaurar fila por artista', 'restaura a fila', 'organizar fila por artista']) assert.deepEqual(r(t), { acao: 'porartista' }, t);
  const m = (id, titulo, canal = 'x') => ({ ...v(id), titulo, canal });
  const videos = [m('a1', 'Astrix - Um'), m('b1', 'Um Nome', 'Banda - Topic'), m('a2', 'Astrix - Dois'), m('c1', 'Cara & Outro - Um'), m('b2', 'Dois', 'Banda - Topic'), m('a3', 'Astrix - Três'), m('c2', 'Dois', 'CaraVEVO')];
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: { porId: async (id) => v(id), playlist: async () => ({ titulo: 'D', videos, total: 7 }) } });
  await dj.pedirComPrevia('https://youtu.be/dQw4w9WgXcQ');
  await dj.pedirComPrevia(`depois ${LINK}`);
  for (let i = 0; i < 3; i++) await dj.pedirComPrevia('mistura a fila');
  assert.match((await dj.pedirComPrevia('por artista', { controle: false })).texto, /Só o dono/);
  assert.match((await dj.pedirComPrevia('por artista')).texto, /organizada por artista/);
  assert.deepEqual(dj.estado.fila.map((x) => x.videoId), ['a1', 'a2', 'a3', 'b1', 'b2', 'c1', 'c2']);
  assert.equal(dj.estado.atual.videoId, 'dQw4w9WgXcQ');
});

test('lê todas as páginas da playlist e trata a que não existe', async () => {
  const chamadas = [];
  const fetchImpl = async (url) => {
    const u = new URL(url); const q = u.searchParams; const recurso = u.pathname.split('/').at(-1); chamadas.push(recurso);
    const ok = (d) => ({ ok: true, json: async () => d });
    if (q.get('playlistId') === 'naoexiste') return { ok: false, status: 404, json: async () => ({}) };
    if (recurso === 'playlistItems') {
      const ini = Number(q.get('pageToken') ?? 0);
      return ok({ pageInfo: { totalResults: 60 }, nextPageToken: ini ? undefined : '50', items: Array.from({ length: ini ? 10 : 50 }, (_, i) => ({ contentDetails: { videoId: `v${ini + i}` } })) });
    }
    if (recurso === 'playlists') return ok({ items: [{ snippet: { title: 'Album - X' } }] });
    const ids = q.get('id').split(','); assert.ok(ids.length <= 50);
    return ok({ items: ids.map((id) => ({ id, snippet: { title: id, channelTitle: 'c', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT4M' } })) });
  };
  const y = criarYoutube({ chave: 'k', fetchImpl });
  const p = await y.playlist('PL1');
  assert.equal(p.titulo, 'X');
  assert.deepEqual([p.videos.length, p.videos[0].videoId, p.videos[59].videoId], [60, 'v0', 'v59']);
  assert.equal(await y.playlist('naoexiste'), null);
});
