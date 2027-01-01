import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { Dj } from '../src/dj.js';

function montar(extra = {}) {
  const buscas = [];
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: {
    buscar: async (b, modo) => {
      buscas.push([b, modo]);
      return Array.from({ length: 12 }, (_, i) => ({ videoId: `${b}-${modo}-${i}`, titulo: `${b} ${i}`, canal: 'c', segundos: modo === 'set' ? 3600 : 200 }));
    },
    porId: async (id) => ({ videoId: id, titulo: id, canal: 'c', segundos: 3600 }) }, ...extra });
  return { dj, buscas, modo: () => dj.estado.atual.videoId.split('-').at(-2) };
}

test('músicas por padrão; sets na eletrônica ou quando pedidos', () => {
  const casos = {
    'toca Tim Maia': 'faixas', 'toca pagode': 'faixas', 'toca um rock': 'faixas', 'toca mpb': 'faixas', 'toca pagode animado': 'faixas',
    'toca algo parecido com Jorge Ben': 'faixas', 'toca techno': 'set', 'algo para trabalhar': 'set', 'toca set do Alok': 'set',
    'toca um set de pagode': 'set', 'toca músicas de techno': 'faixas', 'toca pagode por 2 horas': 'set', 'um pagode mais animado': 'faixas',
  };
  for (const [texto, modo] of Object.entries(casos)) assert.equal(r(texto).modo, modo, texto);
  for (const [texto, acao] of [['só músicas', 'sofaixas'], ['toca só músicas', 'sofaixas'], ['chega de sets', 'sofaixas'], ['só sets', 'sosets'], ['formato livre', 'formatolivre']]) assert.equal(r(texto).acao, acao, texto);
  assert.equal(r('toca só músicas do Astrix').acao, 'tocar');
});

test('próximo segue o que foi pedido', async () => {
  const { dj, modo } = montar();
  await dj.pedir('toca Tim Maia');
  for (let i = 0; i < 3; i++) { await dj.pedir('pular'); assert.equal(modo(), 'faixas'); }
  await dj.pedir('toca set do Alok');
  await dj.pedir('pular');
  assert.equal(modo(), 'set');
  // Link de um vídeo longo que não é eletrônico: o próximo é música.
  await dj.pedir('limpar');
  await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
  await dj.pedir('pular');
  assert.equal(modo(), 'faixas');
});

test('"só músicas" fica valendo, mas o pedido explícito vence', async () => {
  const { dj, modo } = montar();
  await dj.pedir('toca techno');
  await dj.pedir('adiciona house');
  const resposta = await dj.pedir('só músicas');
  assert.match(resposta, /só músicas.*pular/);
  assert.deepEqual(dj.estado.fila.map((v) => v.origem), ['house'], 'o que a pessoa pôs na fila fica');
  await dj.pedir('toca trance');
  assert.equal(modo(), 'faixas');
  await dj.pedir('toca um set de trance');
  assert.equal(modo(), 'set');
  await dj.pedir('pular');
  assert.equal(modo(), 'set', 'os sets pedidos continuam na fila');
  await dj.pedir('limpar');
  await dj.pedir('pular');
  assert.equal(modo(), 'faixas', 'sem fila, volta ao formato combinado');
  await dj.pedir('formato livre');
  await dj.pedir('toca techno');
  assert.equal(modo(), 'set');
  assert.match((await dj.pedirComPrevia('só músicas', { controle: false })).texto, /Só o dono/);
});

test('estado salvo por versões antigas não prende o DJ em sets', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'dj-'));
  t.after(() => rmSync(pasta, { recursive: true }));
  const arquivo = join(pasta, 'estado.json');
  const longo = { videoId: 'x', titulo: 'x', canal: 'c', segundos: 18000, origem: 'monkey jhayam' };
  writeFileSync(arquivo, JSON.stringify({ atual: longo, fila: [longo], radio: { busca: 'monkey jhayam', modo: 'set' }, historico: [], volume: 70 }));
  const { dj, modo } = montar({ arquivo });
  await dj.pedir('pular');
  assert.equal(modo(), 'faixas');
});
