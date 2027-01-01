import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarYoutube, horaDaRenovacao } from '../src/youtube.js';
import { Dj } from '../src/dj.js';
import { interpretarPorRegras as r } from '../src/interpretar.js';

const erro = (status, reason, unidade) => ({ ok: false, status, json: async () => ({ error: { message: 'x', errors: [{ reason }], ...(unidade && { details: [{ metadata: { quota_unit: unidade } }] }) } }) });
function falso() {
  const f = { buscas: 0, falha: null };
  f.fetchImpl = async (url) => {
    const u = new URL(url);
    if (f.falha) return f.falha;
    if (u.pathname.endsWith('/search')) { f.buscas++; return { ok: true, json: async () => ({ items: [{ id: { videoId: 'a' } }] }) }; }
    return { ok: true, json: async () => ({ items: [{ id: 'a', snippet: { title: 'A', channelTitle: 'c', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT1H' } }] }) };
  };
  return f;
}

test('separa o limite do dia do limite de curta duração', async () => {
  const casos = [[erro(403, 'quotaExceeded'), /por hoje.*Voltam às \d+h/], [erro(429, 'rateLimitExceeded', '1/d/{project}'), /por hoje/],
    [erro(403, 'rateLimitExceeded'), /Espere um minuto/], [erro(429, 'rateLimitExceeded', '1/min/{project}'), /Espere um minuto/], [erro(403, 'accessNotConfigured'), /recusou a chave/]];
  for (const [falha, texto] of casos) {
    const f = falso(); f.falha = falha;
    await assert.rejects(criarYoutube({ chave: 'k', fetchImpl: f.fetchImpl }).buscar('x'), texto);
  }
});

test('a hora da renovação é a meia-noite do Pacífico', () => {
  const agora = new Date('2027-01-01T16:50:00Z');
  assert.equal(horaDaRenovacao(agora), `${new Date('2027-01-02T08:00:00Z').getHours()}h`);
});

test('buscas ficam guardadas ao reiniciar e servem quando a cota acaba', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'dj-'));
  t.after(() => rmSync(pasta, { recursive: true }));
  const arquivo = join(pasta, 'buscas.json');
  const f = falso();
  const abrir = () => criarYoutube({ chave: 'k', arquivo, fetchImpl: f.fetchImpl });
  await abrir().buscar('Música Boa');
  const y = abrir();
  assert.equal(y.temGuardada('musica boa'), true);
  assert.equal((await y.buscar('musica boa'))[0].videoId, 'a');
  assert.equal(f.buscas, 1);
  const envelhecer = (dias) => { const d = JSON.parse(readFileSync(arquivo)); for (const v of Object.values(d)) v.em = Date.now() - dias * 86400_000; writeFileSync(arquivo, JSON.stringify(d)); };
  envelhecer(10);
  f.falha = erro(403, 'quotaExceeded');
  assert.equal((await abrir().buscar('musica boa'))[0].videoId, 'a', 'vencida, mas ainda útil sem cota');
  f.falha = null;
  await abrir().buscar('musica boa');
  assert.equal(f.buscas, 2, 'com cota, a vencida é refeita');
  envelhecer(31);
  f.falha = erro(403, 'quotaExceeded');
  await assert.rejects(abrir().buscar('musica boa'), /por hoje/);
});

test('parecidos usam primeiro o que já foi buscado', async () => {
  const buscas = [];
  const nomes = ['Um', 'Dois', 'Tres', 'Quatro', 'Cinco'];
  const dj = new Dj({ interpretar: async (t) => r(t), similares: { similares: async () => nomes.map((nome, i) => ({ nome, peso: 1 - i / 10 })), artistaExato: async () => null },
    youtube: { temGuardada: (n) => n === 'Cinco', buscar: async (b) => { buscas.push(b); return [{ videoId: b, titulo: b, canal: b, segundos: 200 }]; } } });
  await dj.pedir('toca algo parecido com Fulano');
  assert.deepEqual(buscas, ['Cinco', 'Um', 'Dois']);
});
