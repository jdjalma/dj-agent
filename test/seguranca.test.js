import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gravarJson } from '../src/arquivo.js';
import { Dj } from '../src/dj.js';
import { interpretarPorRegras } from '../src/interpretar.js';
import { criarServidor } from '../src/servidor.js';
import { criarBot } from '../src/telegram.js';
import { criarYoutube } from '../src/youtube.js';

const interpretar = async (t) => interpretarPorRegras(t);

test('o servidor recusa outros sites e envia cabeçalhos de proteção', async (t) => {
  const porta = 18199;
  const s = await criarServidor(new Dj({ youtube: {}, interpretar }), porta);
  t.after(() => { s.closeAllConnections(); s.close(); });
  const pedir = (path, headers = {}, method = 'GET') => new Promise((ok, falha) => {
    request({ host: '127.0.0.1', port: porta, path, method, headers: { host: `localhost:${porta}`, ...headers } }, (r) => { r.destroy(); ok(r); }).on('error', falha).end();
  });
  const pagina = await pedir('/');
  assert.equal(pagina.statusCode, 200);
  assert.match(pagina.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(pagina.headers['x-content-type-options'], 'nosniff');
  assert.equal((await pedir('/', { host: 'evil.com' })).statusCode, 403);
  assert.equal((await pedir('/', { origin: 'https://evil.com' })).statusCode, 403);
  assert.equal((await pedir('/../.env')).statusCode, 404);
  assert.equal((await pedir('/api/pedido', { 'content-type': 'text/plain' }, 'POST')).statusCode, 415);
  assert.equal((await pedir('/api/fila', { 'content-type': 'application/json', origin: 'https://evil.com' }, 'POST')).statusCode, 403);
  for (const site of ['cross-site', 'same-site']) assert.equal((await pedir('/api/eventos', { 'sec-fetch-site': site })).statusCode, 403);
});

test('erros não revelam chave, token nem caminhos do PC', async () => {
  const fetchImpl = async () => { throw new TypeError('falha com SEGREDO'); };
  await assert.rejects(criarBot({ token: 'SEGREDO', dj: {}, fetchImpl }).chamar('getMe'), (e) => !/SEGREDO/.test(e.message));
  await assert.rejects(criarYoutube({ chave: 'SEGREDO', fetchImpl }).buscar('x'), (e) => !/SEGREDO/.test(e.message));
  const dj = new Dj({ interpretar, youtube: { buscar: async () => { throw Object.assign(new Error("EACCES: '/home/fulano/x'"), { code: 'EACCES' }); } } });
  assert.doesNotMatch((await dj.pedirComPrevia('toca techno')).texto, /fulano/);
});

test('dados gravados só podem ser lidos pelo dono', { skip: process.platform === 'win32' }, (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'dj-'));
  t.after(() => rmSync(pasta, { recursive: true }));
  const arquivo = join(pasta, 'dados', 'x.json');
  gravarJson(arquivo, {});
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  assert.equal(statSync(join(pasta, 'dados')).mode & 0o777, 0o700);
});

test('texto comprido ou repetido não trava o DJ', () => {
  const textos = ['k', 'ha', 'rs', 'oi ', 'valeu ', 'ok,', 'mais ', 'essa ', 'toca ', 'curti muito ', 'quem canta ', 'por 1 ', '&list', 'youtube.com/watch?a&', 'por artista ', 'aleatorio ']
    .flatMap((p) => ['', 'toca ', 'isso '].map((inicio) => `${(inicio + p.repeat(500)).slice(0, 490)} zz 9`));
  // Em outro processo: uma regex travada não deixaria nem o limite de tempo do teste agir.
  const codigo = `import(${JSON.stringify(new URL('../src/interpretar.js', import.meta.url).href)}).then(({ interpretarPorRegras }) => ${JSON.stringify(textos)}.forEach((t) => interpretarPorRegras(t)))`;
  execFileSync(process.execPath, ['-e', codigo], { timeout: 20_000 });
});

test('admins do grupo não leem os pedidos nem o gosto do dono', async () => {
  const dj = new Dj({ youtube: {}, interpretar });
  dj.memoria.registrarFalha('pedido privado', 'não entendi');
  for (const t of ['/falhas', '/aprendido']) assert.match((await dj.pedirComPrevia(t, { controle: false })).texto, /Só o dono/);
  assert.match((await dj.pedirComPrevia('/falhas')).texto, /pedido privado/);
});
