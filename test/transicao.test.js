import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { efeitoPara } from '../src/estilos.js';
import { Dj } from '../src/dj.js';

const v = (id, extra = {}) => ({ videoId: id, titulo: id, canal: 'c', segundos: 300, ...extra });
const montar = (buscar) => new Dj({ interpretar: async (t) => r(t), youtube: { buscar, porId: async (id) => v(id, { estilo: 'samba' }) } });
const fim = (dj) => dj.eventoPlayer({ tipo: 'fim', uid: dj.estado.atual.uid });

test('o som não para: link ou música única seguem no mesmo estilo', async () => {
  const buscas = [];
  const dj = montar(async (b) => { buscas.push(b); return [v(`${b}1`), v(`${b}2`)]; });
  await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
  await fim(dj);
  assert.equal(dj.estado.atual.videoId, 'samba1');
  assert.equal(dj.estado.tocando, true);
  await fim(dj); await fim(dj);
  assert.ok(dj.estado.atual);
  assert.deepEqual([...new Set(buscas)], ['samba']);
});

test('sem busca disponível, repete o que já tocou em vez de calar', async () => {
  const dj = montar(async () => [v('a'), v('b')]);
  await dj.pedir('toca 2 músicas do Alok');
  dj.youtube.buscar = async () => { throw new Error('cota'); };
  const avisos = [];
  dj.on('aviso', (a) => avisos.push(a));
  await fim(dj); await fim(dj);
  assert.equal(dj.estado.atual.videoId, 'a');
  assert.match(avisos[0], /cota/);
  const so = montar(async () => { throw new Error('cota'); });
  await so.pedir('https://youtu.be/dQw4w9WgXcQ');
  await fim(so);
  assert.equal(so.estado.atual.videoId, 'dQw4w9WgXcQ');
});

test('com tempo pedido, acaba quando o tempo acaba', async () => {
  const dj = montar(async () => [v('a', { segundos: 3600 })]);
  await dj.pedir('toca techno por 1 hora');
  await fim(dj);
  assert.equal(dj.estado.atual, null);
});

test('efeito combina com o estilo e pode ser desligado', async () => {
  assert.equal(efeitoPara({ uid: 'aa', origem: 'pagode romantico' }), 'suave');
  assert.deepEqual([efeitoPara({ uid: '00', estilo: 'techno' }), efeitoPara({ uid: '01', estilo: 'techno' })], ['subida', 'scratch']);
  const dj = montar(async () => [v('a')]);
  await dj.pedir('sem efeitos');
  assert.equal(dj.estado.semEfeitos, true);
  await dj.pedir('com efeitos');
  assert.equal(dj.estado.semEfeitos, false);
});
