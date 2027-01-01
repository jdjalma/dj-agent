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

test('a fila acabou: usa o canal do artista antes de pesquisar', async () => {
  const faixa = (videoId, titulo, canal = 'Banda Official') => ({ videoId, titulo, canal, canalId: 'UC1', segundos: 240 });
  const montar = (canais, atual = faixa('a', 'Banda - A')) => {
    const buscas = []; const abertos = [];
    const dj = new Dj({
      interpretar: async (t) => r(t),
      similares: { artistaExato: async (n) => (n === 'Banda' ? n : null), similares: async () => [{ nome: 'Outra', peso: 1 }], principais: async () => ['Estrada', 'Saudade', 'Janela'] },
      youtube: {
        buscar: async (b) => { buscas.push(b); return [1, 2, 3].map((n) => faixa(`${b}${n}`, `${b} - ${n}`)); }, temGuardada: () => false,
        canal: async (ref) => { abertos.push(ref); return canais[ref] ?? null; },
      },
    });
    Object.assign(dj.estado, { atual: { ...atual, uid: 'u', formato: 'faixas' }, tocando: true });
    return { dj, buscas, abertos, ids: () => [dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId).sort() };
  };
  const videos = ['a', 'b', 'c', 'd'].map((n) => faixa(n, `Banda - ${n}`));

  const normal = montar({ UC1: { nome: 'Banda', videos } });
  await normal.dj.eventoPlayer({ tipo: 'fim', uid: 'u' });
  assert.deepEqual(normal.ids(), ['b', 'c', 'd'], 'só inéditas, sem a que acabou de tocar');
  assert.deepEqual(normal.buscas, []);
  for (let i = 0; i < 3; i++) await normal.dj.pedir('pular');
  assert.deepEqual(normal.buscas, ['Outra'], 'esgotado o canal, pesquisa');
  assert.deepEqual(normal.abertos, ['UC1'], 'não abre o canal de novo');

  // Canal "Topic" não abre: tenta o oficial pelo nome, e homônimo não vale.
  const topic = montar({ '@banda': { nome: 'Banda', videos }, '@bandaofficial': { nome: 'Banda', videos: [faixa('x', 'Estrada (Ao Vivo)'), faixa('y', 'Banda - Saudade'), faixa('z', 'Janela')] } }, faixa('a', 'Banda - A', 'Banda - Topic'));
  await topic.dj.eventoPlayer({ tipo: 'fim', uid: 'u' });
  assert.deepEqual(topic.ids(), ['x', 'y', 'z']);
  assert.deepEqual(topic.buscas, []);

  // Canal de coletânea não é o do artista, e quem não curtiu não recebe mais do mesmo.
  const fas = montar({ UC1: { nome: 'Top Hits', videos } }, faixa('a', 'Banda - A', 'Top Hits'));
  await fas.dj.eventoPlayer({ tipo: 'fim', uid: 'u' });
  assert.deepEqual(fas.buscas, ['Outra']);
  const ruim = montar({ UC1: { nome: 'Banda', videos } });
  await ruim.dj.pedir('não curti');
  assert.deepEqual(ruim.buscas, ['Outra']);
});
