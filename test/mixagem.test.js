import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Analise } from '../src/analise.js';
import { criarDeezer } from '../src/deezer.js';
import { Dj } from '../src/dj.js';
import { ESTILOS } from '../src/estilos.js';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { montarSet, perfil, planejarTroca } from '../src/mixagem.js';

const v = (id, extra = {}) => ({ videoId: id, titulo: id, canal: 'c', segundos: 300, estilo: null, ...extra });
/** Acaso repetível, para o teste não depender da sorte. */
const sorteio = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const Efeitos = runInNewContext(`${readFileSync(new URL('../public/efeitos.js', import.meta.url), 'utf8')};Efeitos`, { setTimeout: () => {} });

test('perfil: usa o BPM medido, corrige metade e dobro, e estima pelo estilo', () => {
  assert.equal(perfil(v('a', { estilo: 'soul' }), { bpm: 180 }).bpm, 90);
  assert.equal(perfil(v('a', { estilo: 'techno' }), { bpm: 66 }).bpm, 132);
  assert.equal(perfil(v('Faixa 128 BPM')).bpm, 128);
  assert.deepEqual([perfil(v('a', { estilo: 'psytrance' })).bpm, perfil(v('a', { estilo: 'psytrance' })).estimado], [143, true]);
  assert.equal(perfil(v('a')).bpm, null);
  assert.ok(perfil(v('a', { origem: 'pagode romantico' })).energia < perfil(v('a', { origem: 'pagode' })).energia);
  assert.ok(perfil(v('a', { estilo: 'rock' }), { ganho: -7 }).energia > perfil(v('a', { estilo: 'rock' }), { ganho: -15 }).energia);
  for (const estilo of ESTILOS) { const p = perfil(v('a', { estilo })); assert.ok(p.bpm && p.energia >= 1 && p.energia <= 10 && p.estilo === estilo, estilo); }
});

test('montar o set: sobe até o pico, respira no fim, encaixa os BPMs e não perde nada', () => {
  const estilos = ['deep house', 'melodic house', 'house', 'tech house', 'techno', 'trance', 'psytrance'];
  const lista = Array.from({ length: 28 }, (_, i) => v(`m${i}`, { estilo: estilos[i % 7], artista: `a${i % 9}` }));
  const perfilDe = (x) => perfil(x);
  const salto = (l) => l.slice(1).reduce((s, x, i) => s + Math.abs(perfilDe(x).bpm - perfilDe(l[i]).bpm), 0);
  const ordens = new Set();
  for (let s = 1; s <= 10; s++) {
    const set = montarSet(lista, { perfilDe, artistaDe: (x) => x.artista, acaso: sorteio(s * 999) });
    assert.deepEqual(set.map((x) => x.videoId).toSorted(), lista.map((x) => x.videoId).toSorted());
    const media = (m) => { const l = set.filter((x) => x.momento === m); return l.reduce((t, x) => t + perfilDe(x).energia, 0) / l.length; };
    assert.ok(media('abertura') < media('subida') && media('subida') < media('pico') && media('despedida') < media('pico'));
    const sorte = sorteio(s * 77);
    const sorteada = lista.map((x) => [sorte(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    assert.ok(salto(set) < salto(sorteada) * 0.6, 'os BPMs deveriam saltar bem menos que num sorteio');
    assert.ok(set.slice(1).filter((x, i) => x.artista === set[i].artista).length <= 1);
    ordens.add(set.map((x) => x.videoId).join());
  }
  assert.equal(ordens.size, 10, 'cada mistura surpreende com uma ordem nova');
  assert.deepEqual(montarSet([], { perfilDe }), []);
  const inicio = performance.now();
  montarSet(Array.from({ length: 1000 }, (_, i) => v(`g${i}`, { estilo: estilos[i % 7] })), { perfilDe });
  assert.ok(performance.now() - inicio < 3000);
});

test('a troca combina com o momento e não repete o efeito', () => {
  const p = (estilo) => perfil(v('a', { estilo }));
  const opcoes = (sai, entra, extra) => new Set(Array.from({ length: 60 }, () => planejarTroca(sai && p(sai), p(entra), extra).efeito));
  for (const e of opcoes('bossa nova', 'mpb')) assert.ok(['sinos', 'suave', 'eco'].includes(e), e);
  for (const e of opcoes('psytrance', 'ambient')) assert.ok(['freio', 'eco', 'suave'].includes(e), e);
  for (const e of opcoes('deep house', 'techno')) assert.ok(['subida', 'virada', 'bumbo'].includes(e), e);
  assert.ok(opcoes('samba', 'pagode').has('batucada'));
  assert.ok(!opcoes('samba', 'pagode', { recentes: ['batucada'] }).has('batucada'));
  for (const estilo of ESTILOS) {
    const t = planejarTroca(null, p(estilo));
    assert.ok(Efeitos.nomes.includes(t.efeito) && t.duracao > 1 && t.duracao <= 7, estilo);
  }
  const ponte = planejarTroca(p('techno'), p('techno'), { acaso: () => 0 });
  assert.deepEqual([ponte.efeito, ponte.bpm, ponte.para], ['bumbo', 134, 134]);
});

test('a música que sai sempre termina em silêncio, sem passar do volume dela', () => {
  for (const curva of ['suave', 'corte', 'queda', 'eco', 'picotar']) {
    for (let p = 0; p < 1; p += 0.01) { const g = Efeitos.saida(curva, p, 4, 128); assert.ok(g >= 0 && g <= 1, `${curva} ${p}`); }
    assert.ok(Efeitos.saida(curva, 0, 4, 128) > 0.9);
    assert.equal(Efeitos.saida(curva, 1, 4, 128), 0);
  }
});

test('Deezer: acha a edição com BPM e recusa remix e homônimos', async () => {
  const faixas = { 1: { bpm: 0, gain: -9 }, 2: { bpm: 122.1, gain: -8 }, 3: { bpm: 150, gain: -5 }, 4: { bpm: 99, gain: -5 } };
  const m = (id, title, artista) => ({ id, title, title_short: title.replace(/ \(.*/, ''), artist: { name: artista }, album: { id: 7 } });
  const pedidos = [];
  const fetchImpl = async (url) => {
    const rota = new URL(url).pathname; pedidos.push(rota);
    const d = rota === '/search/track' ? { data: [m(3, 'Hear Me Now (X Remix)', 'Alok'), m(4, 'Hear Me Now', 'Outro'), m(1, 'Hear Me Now', 'Alok'), m(2, 'Hear Me Now', 'Alok')] }
      : rota === '/album/7' ? { genres: { data: [{ name: 'Dance' }] } } : faixas[rota.split('/').at(-1)];
    return { ok: true, json: async () => d };
  };
  const deezer = criarDeezer({ fetchImpl, intervalo: 0 });
  assert.deepEqual(await deezer.faixa({ artista: 'Alok', titulo: 'Alok - Hear Me Now (Official Video)', canal: 'Alok', comEstilo: true }), { bpm: 122.1, ganho: -9, estilo: 'edm' });
  assert.ok(!pedidos.includes('/track/3') && !pedidos.includes('/track/4'));
  assert.equal(await deezer.faixa({ artista: 'Alok', titulo: 'Alok - Outra Coisa' }), null);
});

test('a análise não repete consultas e respeita o prazo', async () => {
  let consultas = 0;
  const fonte = { faixa: async () => { consultas++; return { bpm: 128, ganho: -9, estilo: null }; } };
  const a = new Analise({ fonte });
  await a.analisar([v('a'), v('b'), v('set', { segundos: 7200 })], () => 'x');
  await a.analisar([v('a')], () => 'x');
  assert.equal(consultas, 2);
  assert.equal(a.saber(v('a')).bpm, 128);
  const lenta = new Analise({ fonte: { faixa: () => new Promise(() => {}) } });
  await lenta.analisar([v('a')], () => 'x', { prazo: 20 });
  const caida = new Analise({ fonte: { faixa: async () => { throw new Error('limite'); } } });
  await assert.rejects(caida.analisar([v('a')], () => 'x'), /limite/);
  assert.equal(caida.falta(v('a')), true);
});

test('misturar: monta o set pela página ou Telegram, guarda os pedidos na frente e pode ser desfeito', async () => {
  for (const t of ['mistura a fila', 'misturar', 'misturar os itens da fila', 'pode misturar a fila', 'mixa a fila', 'monta um set com a fila', '/misturar']) assert.deepEqual(r(t), { acao: 'misturar' }, t);
  for (const t of ['toca mix de techno', 'set do Alok', 'toca Mistura Fina']) assert.notEqual(r(t).acao, 'misturar', t);
  const estilos = ['psytrance', 'ambient', 'techno', 'deep house', 'house', 'trance'];
  const videos = estilos.map((estilo, i) => v(`v${i}`, { estilo }));
  const bpms = { v0: 145, v2: 134 };
  let falhar = false;
  const fonte = { faixa: async ({ titulo }) => { if (falhar) throw new Error('fora do ar'); return bpms[titulo] ? { bpm: bpms[titulo], ganho: null, estilo: null } : null; } };
  const dj = new Dj({ interpretar: async (t) => r(t), analise: new Analise({ fonte }), youtube: { porId: async (id) => v(id, { estilo: 'ambient' }), playlist: async () => ({ titulo: 'D', videos, total: 6 }) } });
  await dj.pedirComPrevia('https://youtu.be/dQw4w9WgXcQ');
  await dj.pedirComPrevia('depois https://www.youtube.com/playlist?list=PLabcdefghijkl');
  const antes = dj.estado.fila.map((x) => x.videoId);
  const { uid } = dj.estado.atual;
  assert.match((await dj.pedirComPrevia('misturar', { controle: false })).texto, /Só o dono/);
  const { texto } = await dj.pedirComPrevia('misturar');
  assert.match(texto, /Montei um set/);
  assert.match(texto, /medido em 2 de 6/);
  assert.equal(dj.estado.atual.uid, uid);
  const ids = dj.estado.fila.map((x) => x.videoId);
  assert.deepEqual(ids.toSorted(), antes.toSorted());
  assert.ok(ids.indexOf('v1') < ids.indexOf('v2'), 'a calma vem antes da forte');
  await dj.pedirComPrevia('não era isso');
  assert.deepEqual(dj.estado.fila.map((x) => x.videoId), antes);
  falhar = true;
  dj.analise.dados.clear();
  assert.match((await dj.pedirComPrevia('misturar')).texto, /medido em 0 de 6/);
  const trocaAntes = dj.troca;
  await dj.eventoPlayer({ tipo: 'fim', uid });
  assert.equal(dj.troca.uid, dj.estado.atual.uid);
  assert.notEqual(dj.troca.efeito, trocaAntes.efeito);
});

test('fila variada: 101 ou 140 não vêm logo depois de 160 quando há caminho melhor', () => {
  const bpms = [118, 138, 124, 94, 92, 138, 154, 90, 150, 124, 126, 106, 104, 130, 105, 141, 160, 138, 90, 126, 78, 160, 128, 122, 101, 140, 128, 138, 122, 90];
  const estilos = ['rock', 'psytrance', 'rap', 'pop', 'house'];
  const lista = bpms.map((bpm, i) => v(`b${i}`, { bpm, estilo: estilos[i % 5] }));
  const perfilDe = (x) => ({ ...perfil(x), bpm: x.bpm, estimado: false });
  for (let s = 1; s <= 10; s++) {
    const set = montarSet(lista, { perfilDe, acaso: sorteio(s * 31) }).map((x) => x.bpm);
    const quebras = set.slice(1).filter((b, i) => { const d = Math.log2(b / set[i]); return Math.min(Math.abs(d), Math.abs(d - 1), Math.abs(d + 1)) > 0.18; }); // 160 → 140 já conta
    assert.ok(quebras.length <= 3, set.join(' '));
  }
  assert.equal(perfil(v('a'), { bpm: 184 }).bpm, 92);
  assert.equal(perfil(v('a', { estilo: 'dnb' }), { bpm: 174 }).bpm, 174);
});

test('música sem BPM não esconde um salto, e uma leve não entra entre duas fortes só por ter metade do BPM', () => {
  const dados = { a: [118, 5], b: [120, 6], c: [150, 8], d: [154, 8.5], e: [78, 4], f: [122, 6], g: [126, 6.5], h: [null, 5], i: [90, 5], j: [158, 9], k: [138, 7.5], l: [130, 7] };
  const lista = Object.keys(dados).map((id) => v(id));
  const perfilDe = (x) => ({ bpm: dados[x.videoId][0], energia: dados[x.videoId][1], brilho: 0.5, familia: 'outra', estilo: null, estimado: false });
  for (let s = 1; s <= 10; s++) {
    const ids = montarSet(lista, { perfilDe, acaso: sorteio(s * 53) }).map((x) => x.videoId);
    const bpm = ids.map((id) => dados[id][0]);
    const n = bpm.indexOf(null);
    if (n > 0 && n < bpm.length - 1) assert.ok(Math.abs(Math.log2(bpm[n + 1] / bpm[n - 1])) < 0.2, bpm.join(' '));
    const perto = [bpm[bpm.indexOf(78) - 1], bpm[bpm.indexOf(78) + 1]].filter(Boolean);
    assert.ok(!perto.every((b) => b >= 150) || perto.length < 2, bpm.join(' '));
  }
});

test('refaz o set quando termina de medir, mas não se alguém mexeu na fila', async () => {
  for (const mexeu of [false, true]) {
    const videos = Array.from({ length: 12 }, (_, i) => v(`v${i}`));
    let liberar; let pronto = false;
    const porta = new Promise((ok) => { liberar = () => { pronto = true; ok(); }; });
    const fonte = { faixa: async ({ titulo }) => { if (!pronto) await porta; return { bpm: Number(titulo.slice(1)) % 2 ? 90 : 130, ganho: null, estilo: null }; } };
    const dj = new Dj({ interpretar: async (t) => r(t), analise: new Analise({ fonte }), youtube: { porId: async (id) => v(id), playlist: async () => ({ titulo: 'D', videos, total: 12 }) } });
    const avisos = []; dj.on('aviso', (a) => avisos.push(a));
    await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
    await dj.pedir('adiciona https://www.youtube.com/playlist?list=PLabcdefghijkl');
    assert.match(await dj.pedir('misturar'), /refaço a ordem/);
    if (mexeu) await dj.pedir('por artista');
    const antes = dj.estado.fila.map((x) => x.uid).join();
    liberar();
    await dj.analisando;
    assert.equal(avisos.length, mexeu ? 0 : 1);
    if (mexeu) { assert.equal(dj.estado.fila.map((x) => x.uid).join(), antes); continue; }
    const bpms = dj.estado.fila.map((x) => dj.perfilDe(x).bpm);
    assert.ok(bpms.slice(1).filter((b, i) => b !== bpms[i]).length <= 2, bpms.join(' '));
  }
});

test('BPM ensinado: vale para a música e serve de estimativa para o artista', async () => {
  for (const t of ['essa é 150 bpm', 'bpm 150', '/bpm 150', '150 bpm', '150bpm', 'essa música tem 150 BPM', 'o bpm dela é 150', 'esta é 150 bpm']) assert.deepEqual(r(t), { acao: 'ensinarbpm', valor: 150 }, t);
  for (const t of ['bpm', '/bpm', 'qual o bpm', 'qual o bpm dessa música']) assert.deepEqual(r(t), { acao: 'bpm' }, t);
  for (const t of ['toca techno 150 bpm', 'volume 50', 'toca 150']) assert.ok(!['ensinarbpm', 'bpm'].includes(r(t).acao), t);
  const m = (id, canal = 'Tromo - Topic') => v(id, { titulo: `Faixa ${id}`, canal, estilo: 'trance' });
  const videos = [m('b'), m('c'), m('d', 'Outro - Topic')];
  const analise = new Analise({ fonte: { faixa: async ({ titulo }) => ({ bpm: titulo === 'Faixa c' ? 140 : null, ganho: null, estilo: null }) } });
  const dj = new Dj({ interpretar: async (t) => r(t), analise, youtube: { porId: async () => m('a'), playlist: async () => ({ titulo: 'D', videos, total: 3 }) } });
  assert.match(await dj.pedir('bpm 150'), /nada tocando/);
  await dj.pedir('https://youtu.be/dQw4w9WgXcQ');
  await dj.pedir('adiciona https://www.youtube.com/playlist?list=PLabcdefghijkl');
  while (dj.analisando) await dj.analisando;
  assert.match(await dj.pedir('bpm 400'), /50 a 220/);
  assert.match((await dj.pedirComPrevia('bpm 170', { controle: false })).texto, /Só o dono/);
  assert.match((await dj.pedirComPrevia('bpm')).texto, /~138 BPM \(estimativa\)/);
  assert.match((await dj.pedirComPrevia('essa é 170 bpm')).texto, /170 BPM[\s\S]*outra música de Tromo/);
  const som = (id) => { const p = dj.perfilDe([dj.estado.atual, ...dj.estado.fila].find((x) => x.videoId === id)); return [p.bpm, p.estimado]; };
  assert.deepEqual([som('a'), som('b'), som('c'), som('d')], [[170, false], [170, true], [140, false], [138, true]]);
  await dj.pedir('/esquecer Tromo');
  assert.deepEqual(som('a'), [138, true]);
});

test('fila salva: mede ao abrir, mostra aos poucos e não inventa clima', async () => {
  const fonte = { faixa: async ({ titulo }) => (titulo === 'x19' ? null : { bpm: 128, ganho: null, estilo: 'house' }) };
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: {}, analise: new Analise({ fonte }) });
  dj.estado.fila = Array.from({ length: 20 }, (_, i) => v(`x${i}`, { uid: `u${i}` }));
  assert.equal(dj.descreverSom(dj.estado.fila[0]), 'medindo…');
  const medidas = [];
  dj.on('estado', (e) => medidas.push(e.fila.filter((x) => !dj.perfilDe(x).estimado).length));
  dj.analisarFila();
  await dj.analisando;
  assert.deepEqual(medidas, [8, 16, 19]);
  assert.equal(dj.descreverSom(dj.estado.fila[0]), '128 BPM · alegre');
  assert.equal(dj.descreverSom(dj.estado.fila[19]), 'sem BPM');
});
