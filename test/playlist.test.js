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
  await dj.pedir('toca agora pagode');
  const d = await dj.pedirComPrevia(LINK);
  assert.match(d.texto, /Disco: 12 músicas, .*\(1 ficou de fora\)/);
  assert.equal(d.sugestao.temOutra, false);
  assert.match((await dj.escolherSugestao(d.sugestao.id, 'fim')).texto, /e mais 2/);
  assert.equal(dj.estado.fila.filter((x) => x.manual).length, 12);
  assert.match((await dj.pedirComPrevia('https://www.youtube.com/playlist?list=PLprivada123')).texto, /Não consegui abrir/);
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
