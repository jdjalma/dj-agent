import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { Dj } from '../src/dj.js';
import { avaliarMensagem, criarBot } from '../src/telegram.js';

const v = (id, min = 60) => ({ videoId: id, titulo: id, canal: 'c', segundos: min * 60 });
const novoDj = () => new Dj({ interpretar: async (t) => r(t), youtube: {
  buscar: async (b) => Array.from({ length: 6 }, (_, i) => v(`${b}${i}`)), porId: async (id) => v(id) } });
const ids = (dj) => [dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId);

test('com algo tocando, o pedido não interrompe', async () => {
  const dj = novoDj();
  assert.equal((await dj.pedirComPrevia('toca techno')).sugestao, undefined);
  assert.equal(dj.estado.atual.videoId, 'techno0');
  const { sugestao, texto } = await dj.pedirComPrevia('toca house');
  assert.match(texto, /house0/);
  assert.equal(sugestao.link, 'https://youtu.be/house0?t=900');
  assert.deepEqual(ids(dj), ['techno0', 'techno1', 'techno2']);
  assert.match((await dj.escolherSugestao(sugestao.id, 'outra')).texto, /house1/);
  await dj.escolherSugestao(sugestao.id, 'agora');
  assert.deepEqual(ids(dj), ['house1', 'house2', 'house3']);
  assert.ok((await dj.escolherSugestao(sugestao.id, 'agora')).alerta, 'não toca duas vezes');
});

test('em seguida respeita a ordem dos pedidos', async () => {
  const dj = novoDj();
  await dj.pedirComPrevia('toca techno');
  const a = (await dj.pedirComPrevia('toca house')).sugestao;
  const b = (await dj.pedirComPrevia('toca trance')).sugestao;
  await dj.escolherSugestao(a.id, 'seguida');
  await dj.escolherSugestao(b.id, 'seguida');
  await dj.pedirComPrevia('depois toca ambient');
  assert.deepEqual(ids(dj), ['techno0', 'house0', 'trance0', 'ambient0', 'techno1', 'techno2']);
});

test('avisa quando a escolha entra na fila com o som pausado', async () => {
  const dj = novoDj();
  await dj.pedirComPrevia('toca techno');
  assert.doesNotMatch((await dj.pedirComPrevia('depois toca house')).texto, /pausado/);
  await dj.pedirComPrevia('pausar');
  const { sugestao } = await dj.pedirComPrevia('toca trance');
  assert.match((await dj.escolherSugestao(sugestao.id, 'seguida')).texto, /depois da atual[\s\S]*trance0[\s\S]*pausado/);
});

test('tocar de novo retoma a música pausada, sem sugerir outra', async () => {
  const frases = ['toca novamente', 'tocar novamente', 'toca de novo', 'toca a música novamente', 'toca a mesma música de novo', 'volta a tocar', 'volta a música',
    'pode tocar', 'pode voltar a tocar', 'continua', 'continua tocando', 'continua a música', 'retoma', 'despausa', 'solta o som', 'da play', 'play', 'toca', '/tocar', 'toca a música', 'toca a que estava tocando', '/continuar'];
  const dj = novoDj();
  await dj.pedirComPrevia('toca techno');
  const { uid } = dj.estado.atual;
  for (const f of frases) {
    await dj.pedirComPrevia('pausar');
    const d = await dj.pedirComPrevia(f);
    assert.equal(d.sugestao, undefined, f);
    assert.equal(dj.estado.tocando, true, f);
    assert.equal(dj.estado.atual.uid, uid, f);
  }
});

test('tocar de novo recupera o que foi parado ou terminou', async () => {
  const dj = novoDj();
  await dj.pedirComPrevia('toca techno');
  await dj.eventoPlayer({ tipo: 'posicao', uid: dj.estado.atual.uid, posicao: 100 });
  const antes = ids(dj);
  for (const volta of ['toca novamente', 'toca']) {
    await dj.pedirComPrevia('para a música');
    assert.equal(dj.estado.atual, null);
    await dj.pedirComPrevia('parar');
    await dj.pedirComPrevia(volta);
    assert.deepEqual(ids(dj), antes);
    assert.equal(dj.estado.posicao, 100);
    assert.equal(dj.estado.tocando, true);
  }
  await dj.pedirComPrevia('limpar');
  await dj.pedirComPrevia('toca agora a música Sequence');
  const { videoId, uid } = dj.estado.atual;
  dj.estado.comDuracao = true;
  await dj.eventoPlayer({ tipo: 'fim', uid });
  assert.equal(dj.estado.atual, null);
  await dj.pedirComPrevia('toca novamente');
  assert.equal(dj.estado.atual.videoId, videoId);
  assert.equal(dj.estado.posicao, 0);
});

test('tocar de novo usa o histórico quando só ele existe', async () => {
  const dj = novoDj();
  assert.match((await dj.pedirComPrevia('toca novamente')).texto, /Ainda não toquei/);
  dj.estado.historico = ['a', 'b'];
  await dj.pedirComPrevia('toca novamente');
  assert.equal(dj.estado.atual.videoId, 'b');
});

test('só "toca" com nada na fila começa o estilo padrão; pedidos reais continuam valendo', async () => {
  const dj = novoDj();
  await dj.pedirComPrevia('toca');
  assert.equal(dj.estado.atual.videoId, 'melodic techno0');
  for (const f of ['toca a música Sequence', 'toca música eletrônica', 'toca techno de novo', 'toca New Order']) assert.equal(r(f).acao, 'tocar', f);
  assert.equal(r('toca techno de novo').busca, 'techno');
});

test('prévia com nada tocando só mostra; "toca agora" vai direto', async () => {
  const dj = novoDj();
  assert.ok((await dj.pedirComPrevia('prévia de techno')).sugestao);
  assert.equal(dj.estado.atual, null);
  await dj.pedirComPrevia('toca techno');
  await dj.pedirComPrevia('toca agora house');
  assert.equal(dj.estado.atual.videoId, 'house0');
});

test('quem não é dono não corta a música', async () => {
  const dj = novoDj();
  const semControle = { controle: false };
  await dj.pedirComPrevia('toca techno', semControle);
  for (const t of ['pular', 'parar', 'volume 10', 'não curti']) assert.match((await dj.pedirComPrevia(t, semControle)).texto, /Só o dono/);
  const { sugestao } = await dj.pedirComPrevia('toca agora house', semControle);
  assert.ok((await dj.escolherSugestao(sugestao.id, 'agora', semControle)).alerta);
  assert.equal(dj.estado.atual.videoId, 'techno0');
  await dj.escolherSugestao(sugestao.id, 'seguida', semControle);
  assert.equal(dj.estado.fila[0].videoId, 'house0');
});

const ctx = { donoId: '1', grupoId: -5, bot: 'MeuDjBot', agora: 1001 };
const msg = (text, de = 1, chat = { id: de, type: 'private' }) => ({ message_id: 9, text, date: 1000, from: { id: de, first_name: `U${de}` }, chat });
const grupo = { id: -5, type: 'supergroup' };

test('Telegram: quais mensagens viram pedido', () => {
  const tipo = (m, c = ctx) => avaliarMensagem(m, c).tipo;
  assert.equal(tipo(msg('techno')), 'pedido');
  assert.equal(tipo(msg('techno', 2)), 'ignorar');
  assert.equal(tipo(msg('techno'), { ...ctx, agora: 9000 }), 'ignorar');
  assert.match(avaliarMensagem(msg('oi', 7), { ...ctx, donoId: '' }).texto, /7/);
  assert.equal(tipo(msg('bom dia', 2, grupo)), 'ignorar');
  assert.equal(avaliarMensagem(msg('/tocar@meudjbot techno', 2, grupo), ctx).texto, '/tocar techno');
  assert.equal(avaliarMensagem(msg('@MeuDjBot toca techno', 2, grupo), ctx).texto, 'toca techno');
  assert.equal(tipo(msg('/tocar@outrobot techno', 2, grupo)), 'ignorar');
  assert.equal(tipo(msg('/tocar techno', 2, { id: -6, type: 'group' })), 'ignorar');
  assert.equal(tipo(msg('/ativar', 1, { id: -6, type: 'group' })), 'ativar');
  assert.equal(tipo(msg('/ativar', 2, { id: -6, type: 'group' })), 'ignorar');
  assert.equal(avaliarMensagem({ ...msg('', 1, grupo), migrate_to_chat_id: -100 }, ctx).grupoId, -100);
});

test('tocar agora mantém a fila', async () => {
  const faixa = (videoId) => ({ videoId, titulo: videoId, canal: 'c', segundos: 240 });
  const novo = () => new Dj({ interpretar: async (t) => r(t), youtube: {
    buscar: async (b) => [1, 2, 3, 4].map((n) => faixa(`${b}${n}`)), porId: async (id) => faixa(id),
    playlist: async () => ({ titulo: 'P', videos: [faixa('p1'), faixa('p2')], total: 2 }) } });
  const ids = (dj) => [dj.estado.atual, ...dj.estado.fila].map((x) => x.videoId);
  const agora = async (dj, texto) => dj.escolherSugestao((await dj.pedirComPrevia(texto)).sugestao.id, 'agora');

  const dj = novo();
  await dj.pedirComPrevia('toca rock');
  await dj.pedirComPrevia('depois https://youtu.be/aaaaaaaaaaa');
  const resposta = await agora(dj, 'https://music.youtube.com/watch?v=oVTpMi0-keo&drli=1');
  assert.match(resposta.texto, /A fila continua, com 4 itens/);
  assert.deepEqual(ids(dj), ['oVTpMi0-keo', 'aaaaaaaaaaa', 'rock2', 'rock3', 'rock4']);
  assert.match(dj.verFila(), /1\. aaaaaaaaaaa/);
  assert.equal(dj.estado.radio.busca, 'rock', 'no fim da fila, segue no estilo de antes');
  await agora(dj, 'https://youtu.be/aaaaaaaaaaa');
  assert.deepEqual(ids(dj), ['aaaaaaaaaaa', 'rock2', 'rock3', 'rock4'], 'não repete a que já estava na fila');
  await agora(dj, 'https://www.youtube.com/playlist?list=PLabc');
  assert.deepEqual(ids(dj), ['p1', 'p2', 'rock2', 'rock3', 'rock4']);

  const outro = novo();
  await outro.pedirComPrevia('toca rock');
  await outro.pedirComPrevia('depois https://youtu.be/aaaaaaaaaaa');
  await agora(outro, 'toca pagode');
  assert.deepEqual(ids(outro), ['pagode1', 'aaaaaaaaaaa', 'pagode2', 'pagode3', 'pagode4']);
  assert.equal(outro.estado.radio.busca, 'pagode');
});

test('Telegram: fluxo no grupo, com admin, membro comum e dono', async () => {
  const dj = novoDj();
  const chamadas = [];
  const bot = criarBot({ token: 't', donoId: '1', dj, fetchImpl: async (url, o) => {
    const metodo = url.split('/').at(-1);
    const corpo = JSON.parse(o.body);
    chamadas.push({ metodo, ...corpo });
    return Response.json({ ok: true, result: metodo === 'getMe' ? { username: 'MeuDjBot' } : { status: corpo.user_id === 2 ? 'administrator' : 'member' } });
  } });
  const ultima = (m) => chamadas.filter((c) => c.metodo === m).at(-1);
  const manda = (t, de) => bot.tratar({ message: { ...msg(t, de, grupo), date: Date.now() / 1000 } });
  const clica = (data, de) => bot.tratar({ callback_query: { id: 'q', data, from: { id: de, first_name: `U${de}` }, message: { message_id: 50, chat: grupo } } });
  await bot.conectar();
  await manda('/ativar', 1);
  await manda('/tocar techno', 3);
  assert.equal(dj.estado.atual, null, 'membro comum não pede');
  await manda('/tocar techno', 2);
  assert.equal(dj.estado.atual.videoId, 'techno0');
  await manda('/tocar house', 2);
  const [[previa, copiar], [agora, seguida]] = ultima('sendMessage').reply_markup.inline_keyboard;
  assert.match(previa.url, /^https:\/\/youtu\.be\/house0/);
  assert.equal(copiar.copy_text.text, previa.url);
  await clica(seguida.callback_data, 3);
  assert.match(ultima('answerCallbackQuery').text, /Só admins/);
  await clica(agora.callback_data, 2);
  assert.match(ultima('answerCallbackQuery').text, /Só o dono/);
  assert.equal(dj.estado.atual.videoId, 'techno0');
  await clica(agora.callback_data, 1);
  assert.equal(dj.estado.atual.videoId, 'house0');
  assert.match(ultima('editMessageText').text, /U1/);
  assert.deepEqual(ultima('editMessageText').reply_markup.inline_keyboard.flat().map((b) => b.callback_data), ['q'], 'depois de escolher, só resta ver a fila');
  const enviadas = () => chamadas.filter((c) => c.metodo === 'sendMessage').length;
  const antes = enviadas();
  await clica('q', 3);
  assert.equal(enviadas(), antes, 'membro comum não vê a fila');
  await clica('q', 2);
  assert.match(ultima('sendMessage').text, /▶️ house0[\s\S]*A seguir:\n1\. house1/);
  await manda('/fila', 1);
  assert.deepEqual(ultima('sendMessage').reply_markup.inline_keyboard.flat().map((b) => b.callback_data), [...dj.estado.fila.map((x) => `p:${x.uid}`), 'm', 'g', 'u']);
  dj.estado.fila = Array.from({ length: 30 }, (_, i) => ({ ...v(`x${i}`), uid: `x${i}` }));
  const ordem = ids(dj);
  await clica('m', 2);
  assert.match(ultima('answerCallbackQuery').text, /Só o dono/);
  assert.deepEqual(ids(dj), ordem);
  await clica('m', 1);
  assert.notDeepEqual(ids(dj), ordem);
  assert.deepEqual(ids(dj).toSorted(), ordem.toSorted());
  assert.equal(dj.estado.atual.videoId, ordem[0], 'a atual segue tocando');
  assert.ok(ultima('editMessageText').text.startsWith(dj.verFila()));
  await manda('@MeuDjBot não era isso', 1);
  assert.deepEqual(ids(dj), ordem);
  // Folhear e escolher pelo número.
  await clica('l:10', 2);
  const pagina = ultima('editMessageText');
  assert.match(pagina.text, /\n11\. x10 [\s\S]*20\. x19 [\s\S]*e mais 10/);
  const botoes = pagina.reply_markup.inline_keyboard.flat();
  assert.deepEqual(botoes.filter((b) => b.callback_data.startsWith('l:')).map((b) => b.callback_data), ['l:0', 'l:20']);
  assert.ok(botoes.every((b) => Buffer.byteLength(b.callback_data) <= 64), 'limite do Telegram');
  const doze = botoes.find((b) => b.text === '12').callback_data;
  await clica(doze, 2);
  assert.match(ultima('answerCallbackQuery').text, /Só o dono/);
  await clica(doze, 1);
  assert.deepEqual(ids(dj), ['x11', ...ordem.slice(1).filter((x) => x !== 'x11')], 'o resto da fila continua');
  await clica(doze, 1);
  assert.match(ultima('answerCallbackQuery').text, /não está mais na fila/);
  await clica('l:abc', 1);
  assert.match(ultima('editMessageText').text, /\n1\. x0 /);
  dj.estado.fila = [];
  await manda('/agora', 1);
  assert.ok(ultima('sendMessage').reply_markup, 'aparece mesmo com a fila vazia');
});
