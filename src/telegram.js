import { setTimeout as esperar } from 'node:timers/promises';
import { gravarJson, lerJson } from './arquivo.js';

const IDADE_MAXIMA_S = 120;
const VALIDADE_ADMIN_MS = 60_000;
const VER_FILA = { text: '📋 Ver fila', callback_data: 'q' };
const MISTURAR = { text: '🔀 Misturar fila', callback_data: 'm' };
const ESCOLHAS = { a: 'agora', s: 'seguida', f: 'fim', o: 'outra', x: 'errado', y: 'sim', n: 'nao' };

/** Decide o que fazer com a mensagem. Não consulta o Telegram: quem é admin é conferido depois. */
export function avaliarMensagem(msg, { donoId, grupoId, bot = '', agora = Date.now() / 1000 }) {
  const ignorar = { tipo: 'ignorar' };
  if (msg?.migrate_to_chat_id && msg.chat.id === grupoId) return { tipo: 'migrar', grupoId: msg.migrate_to_chat_id };
  // Pedido feito com o PC desligado não deve começar a tocar horas depois.
  if (!msg?.text || agora - msg.date > IDADE_MAXIMA_S) return ignorar;
  const ehDono = Boolean(donoId) && String(msg.from?.id) === donoId;

  if (msg.chat.type === 'private') {
    if (!donoId) return { tipo: 'responder', texto: `Seu ID é ${msg.from.id}. Coloque em TELEGRAM_USER_ID no arquivo .env e reinicie o dj-agent.` };
    return ehDono ? { tipo: 'pedido', texto: msg.text.slice(0, 500) } : ignorar;
  }
  if (msg.chat.type !== 'group' && msg.chat.type !== 'supergroup') return ignorar;

  // No grupo, só comandos e menções: a conversa normal não vira pedido.
  const comando = msg.text.match(/^\/(\w+)(?:@(\w+))?\s*([\s\S]*)$/);
  const mencao = `@${bot}`.toLowerCase();
  let texto;
  if (comando) {
    if (comando[2] && comando[2].toLowerCase() !== bot.toLowerCase()) return ignorar;
    texto = `/${comando[1]} ${comando[3]}`.trim();
  } else if (bot && msg.text.toLowerCase().startsWith(`${mencao} `)) texto = msg.text.slice(mencao.length).trim();
  else return ignorar;

  if (texto === '/ativar' || texto === '/desativar') return ehDono ? { tipo: texto.slice(1) } : ignorar;
  return msg.chat.id === grupoId ? { tipo: 'pedido', texto: texto.slice(0, 500) } : ignorar;
}

export function teclado({ id, link, temOutra }) {
  return { inline_keyboard: [
    [{ text: '🎧 Prévia', url: link }, { text: '📋 Copiar link', copy_text: { text: link } }],
    [{ text: '▶️ Tocar agora', callback_data: `a:${id}` }, { text: '➕ Tocar depois desta', callback_data: `s:${id}` }],
    [{ text: '📥 Pôr na fila', callback_data: `f:${id}` }, VER_FILA],
    [...(temOutra ? [{ text: '🔄 Ver outra sugestão', callback_data: `o:${id}` }] : []), { text: '❌ Não era isso', callback_data: `x:${id}` }],
  ] };
}

const tecladoSimNao = ({ id }) => ({ inline_keyboard: [[{ text: '✅ Sim', callback_data: `y:${id}` }, { text: '❌ Não', callback_data: `n:${id}` }]] });

export function criarBot({ token, donoId, dj, arquivo, fetchImpl = fetch }) {
  const dados = { grupoId: null, ...(arquivo ? lerJson(arquivo) : {}) };
  const admins = new Map();
  let usuario = '';

  async function chamar(metodo, corpo = {}, limite = 15_000) {
    const r = await fetchImpl(`https://api.telegram.org/bot${token}/${metodo}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(limite),
    }).catch((e) => {
      // O endereço contém o token, e a mensagem original pode repeti-lo no terminal.
      throw new Error(e.name === 'TimeoutError' ? 'O Telegram demorou a responder' : 'Sem conexão com o Telegram');
    });
    const d = await r.json();
    if (!d.ok) throw Object.assign(new Error(d.description), { codigo: d.error_code });
    return d.result;
  }
  const tentar = (metodo, corpo) => chamar(metodo, corpo).catch((e) => console.error(`[telegram] ${metodo} falhou: ${e.message}`));

  const conteudo = ({ texto, sugestao, confirmacao, comFila, misturar }) => ({
    text: texto.slice(0, 4000),
    link_preview_options: sugestao ? { url: sugestao.link, prefer_small_media: true } : { is_disabled: true },
    ...(sugestao && { reply_markup: teclado(sugestao) }),
    ...(confirmacao && { reply_markup: tecladoSimNao(confirmacao) }),
    ...(comFila && !sugestao && !confirmacao && { reply_markup: { inline_keyboard: [[VER_FILA]] } }),
    ...(misturar && { reply_markup: { inline_keyboard: [[MISTURAR]] } }),
  });
  /** A lista da fila, com o botão de misturar quando há o que misturar. */
  const mensagemFila = () => ({ texto: dj.verFila(), misturar: dj.estado.fila.length > 1 });
  const responder = (msg, resposta) => tentar('sendMessage', {
    chat_id: msg.chat.id,
    ...conteudo(resposta),
    ...(msg.chat.type !== 'private' && { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } }),
  });

  function definirGrupo(id) {
    dados.grupoId = id;
    if (arquivo) gravarJson(arquivo, dados);
  }

  async function ehAdmin(chatId, userId) {
    const salvo = admins.get(userId);
    if (salvo && Date.now() - salvo.em < VALIDADE_ADMIN_MS) return salvo.sim;
    const membro = await tentar('getChatMember', { chat_id: chatId, user_id: userId });
    if (!membro) return false;
    const sim = ['creator', 'administrator'].includes(membro.status);
    admins.set(userId, { sim, em: Date.now() });
    return sim;
  }

  async function tratarMensagem(msg) {
    const r = avaliarMensagem(msg, { donoId, grupoId: dados.grupoId, bot: usuario });
    switch (r.tipo) {
      case 'responder': return responder(msg, { texto: r.texto });
      case 'migrar': return definirGrupo(r.grupoId);
      case 'ativar':
        definirGrupo(msg.chat.id);
        return responder(msg, { texto: '🎧 Grupo ativado. Admins podem pedir com /tocar, por exemplo:\n/tocar algo parecido com Day Din' });
      case 'desativar':
        if (msg.chat.id !== dados.grupoId) return;
        definirGrupo(null);
        return responder(msg, { texto: 'Grupo desativado.' });
      case 'pedido': {
        const dono = String(msg.from?.id) === donoId;
        const anonimo = msg.sender_chat?.id === msg.chat.id; // admin que escreve em nome do grupo
        if (!dono && !anonimo && !(await ehAdmin(msg.chat.id, msg.from.id))) return;
        const resposta = await dj.pedirComPrevia(r.texto, { controle: dono });
        return responder(msg, resposta.texto === dj.verFila() ? mensagemFila() : { ...resposta, comFila: true });
      }
    }
  }

  async function tratarClique(q) {
    const avisar = (text) => tentar('answerCallbackQuery', { callback_query_id: q.id, ...(text && { text, show_alert: true }) });
    const chat = q.message?.chat;
    const dono = Boolean(donoId) && String(q.from.id) === donoId;
    const noGrupo = chat && chat.id === dados.grupoId;
    // Membros sem permissão de escrever ainda conseguem clicar, então a checagem é aqui.
    if (!chat || !(dono && (noGrupo || chat.type === 'private')) && !(noGrupo && await ehAdmin(chat.id, q.from.id))) {
      return avisar('Só admins do grupo podem escolher. A prévia é liberada para todos.');
    }
    if (q.data === VER_FILA.callback_data) {
      await avisar();
      // Mensagem nova: a sugestão continua lá para ser escolhida.
      return responder(q.message, mensagemFila());
    }
    if (q.data === MISTURAR.callback_data) {
      const antes = dj.estado.fila;
      const { texto } = await dj.pedirComPrevia('embaralhar', { controle: dono });
      if (dj.estado.fila === antes) return avisar(texto); // não é o dono, ou não havia o que misturar
      await tentar('answerCallbackQuery', { callback_query_id: q.id, text: '🔀 Fila misturada' });
      return tentar('editMessageText', { chat_id: chat.id, message_id: q.message.message_id, ...conteudo(mensagemFila()) });
    }
    const [letra, id] = String(q.data).split(':');
    const r = await dj.escolherSugestao(id, ESCOLHAS[letra], { controle: dono });
    if (r.alerta) return avisar(r.alerta);
    await avisar();
    const autor = noGrupo && !r.sugestao ? `\n👤 ${q.from.first_name}` : '';
    await tentar('editMessageText', { chat_id: chat.id, message_id: q.message.message_id, ...conteudo({ ...r, texto: r.texto + autor, comFila: true }) });
  }

  async function conectar() {
    usuario = (await chamar('getMe')).username;
    await chamar('setMyCommands', { commands: [
      ['tocar', 'Ex.: /tocar algo parecido com Day Din'], ['agora', 'O que está tocando'], ['fila', 'Próximos'], ['pular', 'Próximo'], ['anterior', 'Voltar à anterior'],
      ['pausar', 'Pausar'], ['continuar', 'Continuar'], ['volume', 'Ex.: /volume 60'], ['aleatorio', 'Embaralhar a fila'], ['limpar', 'Limpar a fila sem parar o som'], ['parar', 'Parar tudo'],
      ['curti', 'Gostei deste'], ['naocurti', 'Não tocar mais este'], ['aprendido', 'O que já aprendi'],
      ['falhas', 'Pedidos que não entendi'], ['ajuda', 'Exemplos de pedidos'],
    ].map(([command, description]) => ({ command, description })) });
    return usuario;
  }

  return {
    chamar, conectar,
    avisarDono: (texto) => donoId && tentar('sendMessage', { chat_id: donoId, text: texto }),
    tratar: (u) => (u.callback_query ? tratarClique(u.callback_query) : tratarMensagem(u.message)),
  };
}

export async function iniciarTelegram(opcoes) {
  const bot = criarBot(opcoes);
  opcoes.dj.on('aviso', bot.avisarDono);
  let offset = 0;
  let conectado = false;
  for (;;) {
    try {
      if (!conectado) {
        console.log(`[telegram] Conectado como @${await bot.conectar()}`);
        conectado = true;
      }
      for (const u of await bot.chamar('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, 60_000)) {
        offset = u.update_id + 1;
        await bot.tratar(u);
      }
    } catch (e) {
      if (e.codigo === 401 || e.codigo === 404) {
        console.error('[telegram] Token recusado. Confira TELEGRAM_BOT_TOKEN. A página local continua funcionando.');
        return;
      }
      console.warn(`[telegram] ${e.message}. Nova tentativa em 5 s.`);
      await esperar(5000);
    }
  }
}
