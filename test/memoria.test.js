import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { estiloDoVideo, interpretarPorRegras as r } from '../src/interpretar.js';
import { candidatosArtista, Dj } from '../src/dj.js';
import { Memoria } from '../src/memoria.js';
import { soFaixas } from '../src/youtube.js';
import { criarDeezer } from '../src/deezer.js';

const v = (videoId, titulo) => ({ videoId, titulo, canal: 'c', segundos: 3600 });
function montar(similares, { videos = (a) => [v(`${a}-1`, `${a} live`), v(`${a}-2`, `${a} set`)], memoria = new Memoria() } = {}) {
  const buscas = [];
  const dj = new Dj({
    memoria, interpretar: async (t) => r(t),
    similares: similares && { artistaExato: async (n) => (n.toLowerCase() in similares ? n : null), similares: async (a) => similares[a.toLowerCase()] ?? [] },
    youtube: { buscar: async (a) => { buscas.push(a); return videos(a); } },
  });
  return { dj, buscas, memoria };
}
const tocando = (dj) => [dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId);
const PARECIDOS = { 'day din': [{ nome: 'Ritmo', peso: 1 }, { nome: 'Captain Hook', peso: 0.9 }, { nome: 'Fabio Fusco', peso: 0.5 }], 'captain hook': [{ nome: 'Fabio Fusco', peso: 0.9 }, { nome: 'Flegma', peso: 0.8 }] };

test('entende os comandos de aprendizado', () => {
  assert.equal(r('/curti').acao, 'curtir');
  assert.equal(r('gostei').acao, 'curtir');
  assert.equal(r('/naocurti').acao, 'naocurtir');
  assert.equal(r('não gostei dessa').acao, 'naocurtir');
  assert.deepEqual(r('/esquecer Day Din'), { acao: 'esquecer', alvo: 'day din' });
  for (const t of ['mais disso', 'toca algo parecido com essa', 'pule para algo parecido com isso']) assert.equal(r(t).parecidoAtual, true, t);
  assert.deepEqual(r('toca algo tipo psytrance'), { acao: 'tocar', modo: 'set', busca: 'psytrance' });
});

test('parecido com: toca outros artistas, não os citados', async () => {
  const { dj, buscas } = montar(PARECIDOS);
  const resposta = await dj.pedir('pule para a proxima que seja parecido com day din e captain hook');
  assert.deepEqual(buscas, ['Fabio Fusco', 'Ritmo', 'Flegma']);
  assert.deepEqual(tocando(dj).slice(0, 3), ['Fabio Fusco-1', 'Ritmo-1', 'Flegma-1']);
  assert.match(resposta, /Parecidos com day din e captain hook: Fabio Fusco, Ritmo, Flegma/);
});

test('descarta vídeo que não cita o artista', async () => {
  const { dj } = montar(PARECIDOS, { videos: (a) => (a === 'Ritmo' ? [v('x', 'outra coisa')] : [v(a, `${a} @ Ozora`)]) });
  await dj.pedir('parecido com day din e captain hook');
  await dj.pedir('toca algo parecido com day din e captain hook');
  assert.ok(!tocando(dj).includes('x'));
});

test('músicas avulsas: fila maior, só do artista, e mantém o modo', async () => {
  const faixas = Array.from({ length: 14 }, (_, i) => ({ videoId: `f${i}`, titulo: i === 1 ? 'Outro' : `Astrix ${i}`, canal: 'c', segundos: 420 }));
  const { dj } = montar({ astrix: [{ nome: 'Ritmo', peso: 1 }] });
  const modos = [];
  dj.youtube.buscar = async (a, modo) => { modos.push(modo); return a === 'Ritmo' ? [{ ...faixas[0], videoId: 'r', titulo: 'Ritmo x' }] : faixas; };
  await dj.pedir('toca músicas do Astrix');
  assert.equal(tocando(dj).length, 10);
  assert.ok(!tocando(dj).includes('f1'));
  for (let i = 0; i < 10; i++) await dj.eventoPlayer({ tipo: 'fim', uid: dj.estado.atual.uid });
  assert.equal(dj.estado.atual.videoId, 'f11', 'reabastece sem repetir');
  await dj.pedir('mais disso');
  assert.equal(dj.estado.atual.videoId, 'r');
  assert.ok(modos.every((m) => m === 'faixas'));
});

test('pular sem fila: vai para algo parecido com o que toca', async () => {
  const base = (modo) => (a) => a === 'techno' ? [v('g1', 'Day Din @ Ozora'), v('g2', 'Nada a ver')] : [v(`${a}-1`, `${a} live`), v(`${a}-2`, `${a} set`)];
  const { dj, buscas } = montar(PARECIDOS, { videos: base() });
  await dj.pedir('toca techno');
  await dj.pedir('limpar');
  assert.match(await dj.pedir('pular'), /Ritmo live.*\n.*Parecidos com Day Din/);
  const gastas = buscas.length;
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'Captain Hook-1');
  assert.equal(buscas.length, gastas, 'seguir na fila parecida não gasta busca');
});

test('pular segue a fila que o DJ montou, sem trocar nem gastar busca', async () => {
  const musicas = Array.from({ length: 12 }, (_, i) => v(`m${i}`, `Day Din - Faixa ${i}`));
  for (const pedido of ['toca techno', 'toca techno por 6 horas', 'toca 5 músicas de techno']) {
    const { dj, buscas } = montar(PARECIDOS, { videos: () => musicas });
    await dj.pedir(pedido);
    const antes = tocando(dj);
    const gastas = buscas.length;
    assert.ok(antes.length > 2, pedido);
    await dj.pedir('pular');
    assert.deepEqual(tocando(dj), antes.slice(1), pedido);
    assert.equal(buscas.length, gastas, pedido);
  }
});

test('pular depois de um link ou música única também acha parecidos', async () => {
  const { dj } = montar({ 'day din': PARECIDOS['day din'] });
  dj.youtube.porId = async () => ({ ...v('dQw4w9WgXcQ', 'Uma Musica'), canal: 'Day Din Official' });
  await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(dj.estado.radio, null);
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'Ritmo-1');
});

test('pular respeita o que você pôs na fila e a duração pedida', async () => {
  const { dj } = montar({ 'day din': PARECIDOS['day din'] }, { videos: (a) => (a === 'techno' ? [v('g1', 'Day Din @ Ozora'), v('g2', 'Nada a ver')] : [v(`${a}-1`, `${a} live`)]) });
  await dj.pedir('toca techno por 2 horas');
  await dj.pedir('adiciona house');
  await dj.pedir('pular');
  assert.deepEqual(tocando(dj).slice(0, 2), ['house-1', 'g2']);
  assert.equal(dj.estado.radio, null);
});

test('pular não confunde o texto do pedido com o artista', async () => {
  const { dj } = montar({ 'day din': PARECIDOS['day din'] }, { videos: (a) => (a === 'strobe day din' ? [v('s', 'Day Din - Strobe Day Din')] : [v(`${a}-1`, `${a} live`)]) });
  await dj.pedir('toca a música Strobe Day Din');
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'Ritmo-1');
});

test('pular sem fila e sem artista conhecido: outra do mesmo estilo', async () => {
  const { dj, buscas } = montar({}, { videos: (a) => [v(`${a}-1`, 'X'), v(`${a}-2`, 'Y')] });
  dj.youtube.porId = async (id) => ({ ...v(id, 'Pedradas do vinil'), estilo: 'samba rock' });
  await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
  assert.match(await dj.pedir('próximo'), /No mesmo estilo: samba rock/);
  assert.deepEqual(buscas, ['samba rock']);
  assert.equal(dj.estado.atual.videoId, 'samba rock-1');
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'samba rock-2');
});

test('pular depois que tudo terminou ou foi parado parte da última', async () => {
  for (const acabar of ['fim', 'parar']) {
    const { dj, memoria } = montar({ 'day din': PARECIDOS['day din'] });
    dj.youtube.porId = async () => v('dQw4w9WgXcQ', 'Day Din - Algo');
    await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
    dj.estado.comDuracao = true; // só assim o som acaba sozinho
    if (acabar === 'fim') await dj.eventoPlayer({ tipo: 'fim', uid: dj.estado.atual.uid });
    else await dj.pedir('parar');
    assert.equal(dj.estado.atual, null);
    await dj.pedir('pular');
    assert.equal(dj.estado.atual.videoId, 'Ritmo-1');
    assert.equal(dj.estado.tocando, true);
    assert.deepEqual(memoria.dados.videos, {}, 'não conta como rejeição');
  }
});

test('descobre estilo e artista em títulos difíceis', () => {
  assert.equal(estiloDoVideo({ titulo: 'Melodic Techno Mix', tags: ['techno', 'house'] }), 'melodic techno');
  assert.equal(estiloDoVideo({ titulo: 'Sem pista', tags: ['MPB', 'samba-rock', 'Samba Rock'] }), 'samba rock');
  assert.equal(estiloDoVideo({ titulo: 'Nada' }), null);
  assert.ok(candidatosArtista({ titulo: 'Jorge Ben no Vinil: Pedradas', canal: 'x y' }).includes('Jorge Ben'));
});

test('pular sem saber o artista segue a fila', async () => {
  const { dj } = montar({}, { videos: () => [v('g1', 'Mix Qualquer'), v('g2', 'Outro')] });
  await dj.pedir('toca techno');
  await dj.pedir('pular');
  assert.equal(dj.estado.atual.videoId, 'g2');
});

test('filtra o que não é música avulsa', () => {
  const f = (titulo, segundos = 400) => ({ titulo, segundos });
  assert.deepEqual(soFaixas([f('A - B (Original Mix)'), f('A - B [HQ]'), f('A DJ Set'), f('A - Longa', 1000), f('A - C')]).map((x) => x.titulo), ['A - B (Original Mix)', 'A - C']);
});

test('sem Deezer ou sem parecidos, toca os citados', async () => {
  for (const s of [null, {}]) {
    const { dj } = montar(s);
    await dj.pedir('toca algo parecido com day din');
    assert.equal(dj.estado.atual.videoId, 'day din-1');
  }
});

test('aprende ouvindo, pulando e com não curti', async () => {
  const { dj, memoria } = montar(PARECIDOS);
  await dj.pedir('toca algo parecido com day din');
  const { uid, origem } = dj.estado.atual;
  await dj.eventoPlayer({ tipo: 'posicao', uid, posicao: 310 });
  await dj.eventoPlayer({ tipo: 'posicao', uid, posicao: 320 });
  assert.equal(memoria.gostoPor(origem), 1);
  await dj.pedir('pular');
  assert.equal(memoria.gostoPor(origem), 1, 'pular depois de ouvir não pune');
  const segundo = dj.estado.atual;
  await dj.pedir('pular');
  assert.equal(memoria.gostoPor(segundo.origem), -1);
  await dj.pedir('toca techno');
  const ruim = dj.estado.atual.videoId;
  await dj.pedir('não curti');
  assert.notEqual(dj.estado.atual.videoId, ruim);
  await dj.pedir('toca techno');
  assert.ok(!tocando(dj).includes(ruim));
});

test('artista rejeitado sai das sugestões', () => {
  const m = new Memoria();
  m.pontuar({ videoId: 'a', origem: 'Ritmo' }, -3);
  assert.deepEqual(m.ordenarCandidatos([PARECIDOS['day din']], ['Day.Din']), ['Captain Hook', 'Fabio Fusco']);
});

test('mais disso usa o artista que está tocando', async () => {
  const { dj, buscas } = montar({ ...PARECIDOS, 'boris brejcha': [{ nome: 'Ann Clue', peso: 1 }] });
  await dj.pedir('toca boris brejcha');
  await dj.pedir('mais disso');
  assert.deepEqual(buscas, ['boris brejcha', 'Ann Clue']);
});

test('guarda em disco, registra falhas e esquece', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'dj-'));
  try {
    const arquivo = join(pasta, 'memoria.json');
    const { dj } = montar(PARECIDOS, { memoria: new Memoria(arquivo) });
    await dj.pedir('toca algo parecido com day din');
    await dj.pedir('curti');
    await dj.pedir('qual a previsão do tempo');
    const relida = new Memoria(arquivo);
    assert.equal(relida.gostoPor(dj.estado.atual.origem), 3);
    assert.match(relida.falhas(), /previsão do tempo/);
    assert.ok(relida.similaresSalvos('Day.Din'));
    assert.equal(relida.esquecer('day din'), true);
    assert.equal(new Memoria(arquivo).similaresSalvos('day din'), null);
  } finally {
    rmSync(pasta, { recursive: true });
  }
});

test('não sugere parceria do próprio artista citado', () => {
  assert.deepEqual(new Memoria().ordenarCandidatos([[{ nome: 'Boris Brejcha & Deniz Bul', peso: 1 }, { nome: 'Ann Clue', peso: 0.5 }]], ['boris brejcha']), ['Ann Clue']);
});

test('Deezer: escolhe o perfil certo e trata erros', async () => {
  const deezer = criarDeezer({ fetchImpl: async (url) => Response.json({ data: url.includes('/search/')
    ? [{ id: 9, name: 'Outro', nb_fan: 999 }, { id: 1, name: 'Day Din', nb_fan: 2 }, { id: 2, name: 'Day.Din', nb_fan: 50 }]
    : url.includes('/artist/2/') ? [{ name: 'Durs' }, { name: 'Headroom (SA)' }] : [] }) });
  assert.deepEqual(await deezer.similares('day din'), [{ nome: 'Durs', peso: 1 }, { nome: 'Headroom', peso: 0.5 }]);
  assert.deepEqual(await criarDeezer({ fetchImpl: async () => Response.json({ data: [] }) }).similares('x'), []);
  await assert.rejects(criarDeezer({ fetchImpl: async () => Response.json({ error: { message: 'Quota' } }) }).similares('x'), /Quota/);
});
