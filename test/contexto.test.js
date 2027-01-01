import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { ajustarEstilo } from '../src/estilos.js';
import { Dj } from '../src/dj.js';

const v = (id, extra = {}) => ({ videoId: id, titulo: id, canal: 'c', segundos: 3600, ...extra });
function montar(extra = {}) {
  const buscas = [];
  const dj = new Dj({ interpretar: async (t) => r(t), youtube: {
    buscar: async (b) => { buscas.push(b); return Array.from({ length: 6 }, (_, i) => v(`${b}${i}`)); }, porId: async (id) => v(id) }, ...extra });
  return { dj, buscas, diz: (t, o) => dj.pedirComPrevia(t, o) };
}

test('muda a energia a partir do estilo', () => {
  const casos = [['deep house', 'animado', 'tech house'], ['techno', 'animado', 'psytrance'], ['techno', 'calmo', 'melodic house'], ['psytrance', 'calmo', 'techno'],
    ['deep house', 'pesado', 'psytrance'], ['techno', 'romantico', 'vocal deep house'], ['hardstyle', 'animado', 'hardstyle'], ['ambient', 'calmo', 'ambient'],
    ['pagode', 'animado', 'pagode animado'], ['pagode romantico', 'animado', 'pagode animado'], ['rock', 'romantico', 'rock romantico'], ['rock', 'pesado', 'heavy metal'], [null, 'calmo', 'chill deep house']];
  for (const [base, ajuste, alvo] of casos) assert.equal(ajustarEstilo(base, ajuste), alvo, `${base} ${ajuste}`);
});

test('"mais animado" parte do que está tocando', async () => {
  const { dj, buscas, diz } = montar();
  await diz('toca pagode');
  const d = await diz('toca algo mais romântico');
  assert.ok(d.sugestao);
  assert.match(d.texto, /Mais romântico: de pagode para pagode romantico/);
  assert.equal(dj.estado.atual.videoId, 'pagode0');
  await dj.escolherSugestao(d.sugestao.id, 'agora');
  await diz('agora mais animado');
  assert.deepEqual(buscas, ['pagode', 'pagode romantico', 'pagode animado']);
});

test('usa o estilo do vídeo quando o pedido foi um artista', async () => {
  const { dj, diz } = montar();
  dj.youtube.porId = async (id) => v(id, { estilo: 'deep house' });
  await diz('https://youtu.be/dQw4w9WgXcQ');
  assert.match((await diz('tá muito parado')).texto, /de deep house para tech house/);
});

test('"não era isso" volta ao que tocava e registra', async () => {
  const { dj, diz } = montar();
  await diz('toca techno');
  await dj.eventoPlayer({ tipo: 'posicao', uid: dj.estado.atual.uid, posicao: 200 });
  await diz('toca agora house');
  assert.equal(dj.estado.atual.videoId, 'house0');
  assert.match((await diz('não era isso')).texto, /Voltei para: techno0/);
  assert.equal(dj.estado.posicao, 200);
  assert.match(dj.memoria.falhas(), /toca agora house \(entendi errado\)/);
  const { sugestao } = await diz('toca trance');
  await dj.escolherSugestao(sugestao.id, 'errado');
  assert.match(dj.memoria.falhas(), /toca trance \(entendi errado\)/);
});

test('anterior volta e mantém a atual na fila', async () => {
  const { dj, diz } = montar();
  await diz('toca techno');
  assert.match((await diz('anterior')).texto, /Não tenho/);
  await diz('toca agora house');
  await diz('volta a anterior');
  assert.equal(dj.estado.atual.videoId, 'techno0');
  assert.equal(dj.estado.fila[0].videoId, 'house0');
});

test('na dúvida pergunta, sem mexer no som', async () => {
  const { dj, diz } = montar({ similares: { artistaExato: async (n) => (n === 'vintage culture' ? 'Vintage Culture' : null), similares: async () => [] } });
  await diz('toca techno');
  const { uid } = dj.estado.atual;
  const erro = await diz('proxma');
  assert.match(erro.texto, /Você quis dizer "proxima"/);
  assert.match((await diz('Vintage Culture')).texto, /Vintage Culture0/);
  const livre = await diz('strobe deadmau5');
  assert.match(livre.texto, /Procuro "strobe deadmau5"/);
  assert.equal(dj.estado.atual.uid, uid);
  assert.match((await dj.escolherSugestao(erro.confirmacao.id, 'sim', { controle: false })).texto, /Só o dono/);
  await dj.escolherSugestao(livre.confirmacao.id, 'nao');
  assert.match(dj.memoria.falhas(), /strobe deadmau5 \(não entendi\)/);
  const outra = await diz('proxma');
  await dj.escolherSugestao(outra.confirmacao.id, 'sim');
  assert.notEqual(dj.estado.atual.uid, uid);
});

test('quantidade pedida é exata', async () => {
  const { dj, diz } = montar();
  await diz('toca 3 músicas do Alok');
  assert.equal(1 + dj.estado.fila.length, 3);
  assert.equal(dj.estado.radio, null);
});

test('entende horários', () => {
  const as = (h, m = 0) => ({ agora: new Date(2027, 0, 1, h, m) });
  assert.equal(r('toca techno até meia noite', as(21, 30)).minutos, 150);
  assert.equal(r('toca techno até as 23h', as(21)).minutos, 120);
  assert.equal(r('toca techno até as 10', as(21)).minutos, 60);
  assert.equal(r('toca techno até as 2 da manhã', as(23)).minutos, 180);
});

test('erro de transmissão retoma do mesmo ponto antes de desistir', async () => {
  const { dj, diz } = montar();
  const recargas = [];
  const avisos = [];
  dj.on('recarregar', () => recargas.push(1));
  dj.on('aviso', (a) => avisos.push(a));
  await diz('toca a música X');
  const erro = () => dj.eventoPlayer({ tipo: 'erro', codigo: 5, uid: dj.estado.atual.uid, posicao: 43 });
  const { uid } = dj.estado.atual;
  await erro();
  assert.equal(dj.estado.atual.videoId, 'x0');
  assert.notEqual(dj.estado.atual.uid, uid);
  assert.equal(dj.estado.posicao, 43);
  await erro(); await erro();
  assert.equal(recargas.length, 2);
  assert.equal(dj.estado.atual.videoId, 'x0');
  await erro();
  assert.notEqual(dj.estado.atual?.videoId, 'x0');
  assert.equal(avisos.length, 1);
});

test('trecho de letra com nada tocando também mostra antes', async () => {
  const { dj, diz } = montar();
  const { sugestao } = await diz('toca já senti saudade já fiz muita coisa errada');
  assert.ok(sugestao);
  assert.equal(dj.estado.atual, null);
  await dj.escolherSugestao(sugestao.id, 'agora');
  assert.ok(dj.estado.atual);
  await diz('toca agora eu sei que vou te amar');
  assert.match(dj.estado.atual.videoId, /^eu sei/);
});

test('trecho de letra: mostra a original antes do karaokê, sem trocar o som', async () => {
  const { dj, diz } = montar();
  await diz('toca techno');
  dj.youtube.buscar = async (b, modo) => { assert.equal(modo, 'faixa'); return [v('k', { titulo: 'Bom Senso Karaoke' }), v('o', { titulo: 'Tim Maia - Bom Senso' })]; };
  const d = await diz('já senti saudade já fiz muita coisa errada');
  assert.match(d.texto, /^🎵 Tim Maia - Bom Senso[\s\S]*trecho da letra/);
  assert.equal(dj.estado.atual.videoId, 'techno0');
});

test('limpar a fila mantém o som, pode ser desfeito e é só do dono', async () => {
  for (const t of ['limpa a fila', 'limpar fila', '/limpar', 'esvazia a fila', 'pode limpar a fila por favor', 'tira tudo da fila']) assert.equal(r(t).acao, 'limpar', t);
  const { dj, diz } = montar();
  assert.match((await diz('limpa a fila')).texto, /já está vazia/);
  await diz('toca techno');
  await diz('adiciona house');
  const { uid } = dj.estado.atual;
  const antes = dj.estado.fila.map((x) => x.videoId);
  assert.match((await diz('limpa a fila', { controle: false })).texto, /Só o dono/);
  assert.equal(dj.estado.fila.length, antes.length);
  assert.match((await diz('limpa a fila')).texto, new RegExp(`saíram ${antes.length} itens`));
  assert.equal(dj.estado.fila.length, 0);
  assert.equal(dj.estado.atual.uid, uid);
  assert.equal(dj.estado.tocando, true);
  await diz('/fila');
  await diz('não era isso');
  assert.deepEqual(dj.estado.fila.map((x) => x.videoId), antes);
  assert.equal(dj.estado.atual.uid, uid, 'desfazer não mexe no som');
  await diz('limpa a fila');
  await dj.eventoPlayer({ tipo: 'fim', uid });
  assert.ok(dj.estado.atual, 'o som não para quando a atual acaba');
});

test('pôr na fila respeita a ordem dos pedidos e passa na frente do que o DJ escolheu', async () => {
  const { dj, diz } = montar();
  await diz('toca techno');
  const doDj = dj.estado.fila.length;
  for (const [pedido, acao] of [['toca house', 'fim'], ['toca trance', 'fim'], ['toca dubstep', 'seguida']]) {
    const { sugestao } = await diz(pedido);
    const resposta = await dj.escolherSugestao(sugestao.id, acao, { controle: false });
    if (pedido === 'toca trance') assert.match(resposta.texto, /Na fila, 2ª a tocar/);
  }
  assert.deepEqual(dj.estado.fila.slice(0, 3).map((x) => x.origem), ['dubstep', 'house', 'trance']);
  assert.equal(dj.estado.fila.length, doDj + 3);
  assert.equal(dj.estado.atual.origem, 'techno');
});
