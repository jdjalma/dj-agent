import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretarPorRegras as r } from '../src/interpretar.js';
import { Dj } from '../src/dj.js';
import { criarBot } from '../src/telegram.js';

const faixa = (videoId, titulo, canal) => ({ videoId, titulo, canal, canalId: `UC${canal}`, segundos: 240 });
const do_ = (artista, n = 6) => Array.from({ length: n }, (_, i) => faixa(`${artista}${i}`, `${artista} - Faixa ${i}`, artista));
function montar() {
  const buscas = [];
  const canais = { UCBanda: do_('Banda'), '@vizinha': do_('Vizinha') };
  const dj = new Dj({
    interpretar: async (t) => r(t),
    similares: {
      artistaExato: async (n) => (['Banda', 'Vizinha'].includes(n) ? n : null),
      similares: async () => [{ nome: 'Vizinha', peso: 1 }, { nome: 'Sem Canal', peso: 0.9 }],
      principais: async () => ['Faixa 1', 'Faixa 2', 'Faixa 3'],
    },
    youtube: {
      buscar: async (b) => { buscas.push(b); return do_(b); }, temGuardada: () => false,
      porId: async (id) => do_('Banda').find((v) => v.videoId === id),
      canal: async (ref) => (canais[ref] ? { nome: canais[ref][0].canal, videos: canais[ref] } : null),
    },
  });
  return { dj, buscas, ids: () => dj.estado.fila.map((v) => v.videoId) };
}

test('entende sugestões, completar e agente', () => {
  const casos = {
    sugestoes: ['sugestões', '/sugestoes', 'me dá sugestões', 'me sugere músicas', 'sugestões da fila', 'recomenda algo'],
    completar: ['completa a fila', '/completar', 'adiciona sugestões na fila'],
    agente: ['/agente', 'agente'], comagente: ['liga o agente', 'ativar agente'], semagente: ['desliga o agente', 'desativar o piloto automático', 'agente desligado'],
  };
  for (const [acao, textos] of Object.entries(casos)) for (const t of textos) assert.deepEqual(r(t), { acao }, t);
  assert.equal(r('toca a música Agente').acao, 'tocar');
});

test('sugestões vêm dos artistas da fila e dos parecidos, sem pesquisar', async () => {
  const { dj, buscas, ids } = montar();
  assert.match((await dj.pedirComPrevia('sugestões')).texto, /Preciso de uma base/);
  Object.assign(dj.estado, { atual: { ...do_('Banda')[0], uid: 'u' }, tocando: true });
  const s = await dj.pedirComPrevia('sugestões', { controle: false });
  const titulos = s.lista.itens.map((v) => v.titulo);
  assert.equal(titulos.length, 10);
  assert.ok(titulos.some((t) => t.startsWith('Banda')) && titulos.some((t) => t.startsWith('Vizinha')));
  assert.ok(!titulos.includes('Banda - Faixa 0'), 'não sugere a que está tocando');
  assert.deepEqual(ids(), [], 'só mostra');
  const d = await dj.escolherSugestao(s.lista.id, '2', { controle: false });
  assert.equal(dj.estado.fila[0].titulo, titulos[2]);
  assert.equal(d.lista.itens[2].posta, true);
  assert.ok((await dj.escolherSugestao(s.lista.id, '2')).alerta);
  assert.ok((await dj.escolherSugestao(s.lista.id, '99')).alerta);
  await dj.escolherSugestao(s.lista.id, 'todas');
  assert.equal(new Set(ids()).size, 10);
  assert.equal(ids().length, 10, 'sem repetir');
  assert.equal(dj.estado.atual.uid, 'u', 'não interrompe');
  assert.deepEqual(buscas, []);
});

test('o agente completa a fila quando ela está acabando, sem pesquisar', async () => {
  const { dj, buscas, ids } = montar();
  Object.assign(dj.estado, { atual: { ...do_('Banda')[0], uid: 'u' }, fila: [{ ...do_('Banda')[1], uid: 'b', manual: true }], tocando: true });
  assert.match((await dj.pedirComPrevia('liga o agente', { controle: false })).texto, /Só o dono/);
  assert.match((await dj.pedirComPrevia('agente')).texto, /Agente ligado/);
  await dj.agindo;
  assert.ok(ids().length >= 9);
  assert.equal(ids()[0], 'Banda1', 'o que a pessoa pôs continua na frente');
  assert.equal(new Set([...ids(), 'Banda0']).size, ids().length + 1);
  assert.deepEqual(buscas, []);

  await dj.pedirComPrevia('agente');
  dj.estado.fila = dj.estado.fila.slice(0, 2);
  await dj.pedirComPrevia('pular');
  await dj.agindo;
  assert.equal(ids().length, 1, 'desligado, não mexe');
  await dj.pedirComPrevia('liga o agente');
  await dj.agindo;
  Object.assign(dj.estado, { comDuracao: true, fila: dj.estado.fila.slice(0, 2) });
  await dj.pedirComPrevia('pular');
  await dj.agindo;
  assert.equal(ids().length, 1, 'com tempo pedido, o som acaba na hora certa');
});

test('Telegram: sugestões com botões', async () => {
  const { dj, ids } = montar();
  Object.assign(dj.estado, { atual: { ...do_('Banda')[0], uid: 'u' }, tocando: true });
  const chamadas = [];
  const bot = criarBot({ token: 't', donoId: '1', dj, fetchImpl: async (url, o) => { chamadas.push({ metodo: url.split('/').at(-1), ...JSON.parse(o.body) }); return Response.json({ ok: true, result: {} }); } });
  const clica = (data) => bot.tratar({ callback_query: { id: 'q', data, from: { id: 1, first_name: 'U' }, message: { message_id: 5, chat: { id: 1, type: 'private' } } } });
  const teclas = (m) => chamadas.filter((c) => c.metodo === m).at(-1).reply_markup.inline_keyboard.flat();
  await clica('u');
  const botoes = teclas('sendMessage');
  assert.ok(botoes.every((b) => Buffer.byteLength(b.callback_data) <= 64));
  await clica(botoes[0].callback_data);
  assert.equal(ids().length, 1);
  assert.equal(teclas('editMessageText').length, botoes.length - 1, 'a escolhida sai dos botões');
  await clica(botoes.find((b) => b.text.includes('Todas')).callback_data);
  assert.equal(ids().length, 10);
  assert.deepEqual(teclas('editMessageText').map((b) => b.callback_data), ['u', 'q']);
});

test('pular não espera a procura das sugestões', async () => {
  const { dj, ids } = montar();
  let soltar;
  const original = dj.youtube.canal;
  dj.youtube.canal = async (ref) => { await new Promise((ok) => { soltar = ok; }); dj.youtube.canal = original; return original(ref); };
  const [a, b] = do_('Banda');
  Object.assign(dj.estado, { atual: { ...a, uid: 'u' }, fila: [{ ...b, uid: 'b' }], tocando: true });
  const pedido = dj.pedirComPrevia('completa a fila');
  while (!soltar) await new Promise(setImmediate);
  await dj.pedirComPrevia('pular');
  assert.equal(dj.estado.atual.uid, 'b');
  soltar();
  assert.match((await pedido).texto, /Completei a fila/);
  assert.ok(ids().length && !ids().includes('Banda0') && !ids().includes('Banda1'), 'confere a fila de novo antes de pôr');
});
