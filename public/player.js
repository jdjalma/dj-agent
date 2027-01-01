const $ = (id) => document.getElementById(id);

// Dois decks: o próximo carrega mudo em um enquanto o atual toca no outro. As músicas nunca soam juntas.
const SEM_EFEITO = { curva: 'suave', bpm: 120, duracao: 4, entrada: 0.6 };
const SAIDA_PEDIDO_S = 3;    // quem pediu a troca não espera mais que isso para a atual sumir
const AVISO_FIM_S = 16;      // quanto antes do fim chamar a próxima (sobra tempo para carregar)
const ESPERA_MAX_MS = 20_000;

const decks = [];            // { yt, uid, ganho, posicao, aplicado }
let ativo = 0;               // deck que o público ouve
let entrando = null;         // { deck, desde }: carregando, ainda sem som
let passagem = null;         // { sai, entra, fase: 'espera' | 'saindo' | 'entrando', t0, dur, de, troca }
let saida = null;            // { deck, t0, dur, de }: some aos poucos quando tudo acaba
let estado = null;           // último estado recebido do servidor
let mestre = 0;              // volume geral, que se aproxima do pedido aos poucos
let fimAvisado = null;
let acabando = false;        // a troca veio do fim da música, e não de um pedido
let audio = null;
let fonte = null;

const post = (rota, dados) =>
  fetch(rota, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados) });
const avisar = (tipo, uid, extra = {}) => post('/api/player', { tipo, uid, ...extra }).catch(() => {});
const tocandoNo = (d) => d?.uid && d.yt.getPlayerState() === 1;
const mostrarDeck = () => decks.forEach((_, i) => $(`deck${i}`).parentElement.classList.toggle('visivel', i === ativo));

function esvaziar(d) {
  d.uid = null;
  d.ganho = 0;
  d.yt.stopVideo();
}

function carregar(i, item, posicao, tocar) {
  const d = decks[i];
  Object.assign(d, { uid: item.uid, videoId: item.videoId, posicao, inicio: posicao, ganho: 0, aplicado: 0 });
  d.yt.setVolume(0);
  const video = { videoId: item.videoId, startSeconds: Math.floor(posicao) };
  if (tocar) d.yt.loadVideoById(video); else d.yt.cueVideoById(video);
}

/** Quem ainda esperava para entrar sai; quem já tinha entrado fica. */
function cancelarPassagem() {
  if (!passagem) return;
  if (passagem.sai !== null) esvaziar(decks[passagem.entra]);
  else decks[passagem.entra].ganho = 1;
  passagem = null;
}

function trocarPara(item, posicao, tocar) {
  cancelarPassagem();
  saida = null;
  const temSom = tocandoNo(decks[ativo]);
  if (!temSom || !tocar) {
    if (entrando) { esvaziar(decks[entrando.deck]); entrando = null; }
    carregar(ativo, item, posicao, tocar);
    if (tocar) entrando = { deck: ativo, desde: Date.now() };
    else decks[ativo].ganho = 1;
    return;
  }
  // O atual segue tocando até o novo realmente começar.
  const outro = 1 - ativo;
  carregar(outro, item, posicao, true);
  entrando = { deck: outro, desde: Date.now() };
}

function comecou(i) {
  if (entrando?.deck !== i) return;
  entrando = null;
  $('iniciar').hidden = true;
  const sai = ativo;
  if (i === sai || !tocandoNo(decks[sai])) {
    if (i !== sai) esvaziar(decks[sai]);
    entrar(i, 1.5);
  } else {
    // Já carregou: volta ao ponto inicial e espera a atual terminar.
    const novo = decks[i];
    novo.yt.pauseVideo();
    novo.yt.seekTo(novo.inicio, true);
    const troca = estado.troca ?? SEM_EFEITO;
    let dur = troca.duracao;
    if (!acabando) while (dur > SAIDA_PEDIDO_S) dur /= 2; // pela metade, continua no andamento
    passagem = { sai, entra: i, fase: 'espera', noFim: acabando, troca, dur };
  }
  acabando = false;
}

function entrar(i, dur) {
  passagem = { sai: null, entra: i, fase: 'entrando', t0: performance.now(), dur };
  ativo = i;
  mostrarDeck();
}

function avancarPassagem() {
  const agora = performance.now();
  if (!estado.tocando) { if (passagem.t0) passagem.t0 += 50; return; }
  if (passagem.fase === 'espera') {
    const atual = decks[passagem.sai];
    const resta = atual.yt.getDuration() - atual.yt.getCurrentTime();
    if (passagem.noFim && resta > passagem.dur + 0.3 && atual.yt.getPlayerState() !== 0) return;
    Object.assign(passagem, { fase: 'saindo', t0: agora, de: atual.ganho });
    if (passagem.troca.efeito) efeito(passagem.troca, passagem.dur);
    return;
  }
  const p = Math.min(1, (agora - passagem.t0) / 1000 / passagem.dur);
  if (passagem.fase === 'saindo') {
    const { sai, entra, de, dur, troca } = passagem;
    decks[sai].ganho = de * Efeitos.saida(troca.curva, p, dur, troca.bpm);
    if (p < 1) return;
    esvaziar(decks[sai]);
    decks[entra].yt.playVideo();
    entrar(entra, troca.entrada);
    return;
  }
  decks[passagem.entra].ganho = Math.sin((p * Math.PI) / 2);
  if (p === 1) passagem = null;
}

function efeito(troca, dur) {
  try {
    audio ??= new AudioContext();
    audio.resume();
    Efeitos.tocar(audio, troca, dur, (estado.volume / 100) * 0.6);
  } catch (e) { console.warn('efeito', e.message); }
}

// Mesa de som: um só lugar define o volume dos dois decks.
setInterval(() => {
  if (!estado || decks.length < 2) return;
  mestre += Math.sign(estado.volume - mestre) * Math.min(3, Math.abs(estado.volume - mestre));
  if (passagem) avancarPassagem();
  if (saida) {
    const p = Math.min(1, (performance.now() - saida.t0) / 1000 / saida.dur);
    decks[saida.deck].ganho = saida.de * (1 - p);
    if (p === 1) { esvaziar(decks[saida.deck]); saida = null; }
  }
  for (const d of decks) {
    const v = Math.round(mestre * d.ganho);
    if (v !== d.aplicado) { d.aplicado = v; d.yt.setVolume(v); }
  }
}, 50);

function mostrarBloqueio() {
  if (!$('iniciar').hidden) return;
  $('iniciar').hidden = false;
  avisar('bloqueado', estado?.atual?.uid);
}

let filaNaTela = '';
function mostrarFila(fila) {
  // Só redesenha quando muda, para não perder o foco de quem navega pelo teclado.
  const agora = fila.map((v) => v.uid + v.som).join();
  if (agora === filaNaTela) return;
  filaNaTela = agora;
  $('fila').replaceChildren(...fila.map((v) => {
    const botao = Object.assign(document.createElement('button'), { type: 'button', textContent: v.titulo, title: 'Tocar agora' });
    botao.addEventListener('click', () => enviar('/api/fila', { uid: v.uid }));
    const item = document.createElement('li');
    botao.append(Object.assign(document.createElement('small'), { textContent: ` ${v.som}` }));
    item.append(botao);
    return item;
  }));
}

function aplicar() {
  if (!estado) return;
  const { atual, fila, tocando, volume, posicao } = estado;
  $('titulo').textContent = atual?.titulo ?? 'Nada tocando';
  $('situacao').textContent = !atual ? 'Faça um pedido' : `${tocando ? 'Tocando' : 'Pausado'} · ${atual.canal} · ${atual.som} · volume ${volume}%`;
  mostrarFila(fila);
  $('agente').setAttribute('aria-pressed', estado.agente);
  $('agente').textContent = estado.agente ? 'Agente ligado' : 'Agente desligado';
  document.title = atual && tocando ? `▶ ${atual.titulo}` : 'dj-agent';
  if (decks.length < 2) return;

  if (!atual) {
    if (entrando) { esvaziar(decks[entrando.deck]); entrando = null; }
    cancelarPassagem();
    const d = decks[ativo];
    if (tocandoNo(d)) saida ??= { deck: ativo, t0: performance.now(), dur: acabando ? 10 : 1.5, de: d.ganho };
    else esvaziar(d);
    acabando = false;
    return;
  }
  if (!decks.some((d) => d.uid === atual.uid)) trocarPara(atual, posicao, tocando);
  else if (tocando) {
    const mudo = passagem && passagem.sai !== null ? decks[passagem.entra] : null; // espera a vez dele
    for (const d of decks) if (d !== mudo && d.uid && ![1, 3].includes(d.yt.getPlayerState())) d.yt.playVideo();
  } else for (const d of decks) if (d.uid) d.yt.pauseVideo();
}

function criarDeck(i) {
  return new Promise((pronto) => {
    const yt = new YT.Player(`deck${i}`, {
      playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => pronto({ yt, uid: null, ganho: 0, posicao: 0, aplicado: null }),
        onStateChange: ({ data }) => {
          const d = decks[i];
          if (!d?.uid) return;
          if (data === YT.PlayerState.PLAYING) comecou(i);
          if (data === YT.PlayerState.ENDED) avisar('fim', d.uid);
        },
        // O servidor ignora erros do deck que já está saindo.
        onError: ({ data }) => decks[i]?.uid && avisar('erro', decks[i].uid, { codigo: data, posicao: decks[i].posicao }),
        onAutoplayBlocked: mostrarBloqueio,
      },
    });
  });
}

window.onYouTubeIframeAPIReady = async () => {
  decks.push(...await Promise.all([criarDeck(0), criarDeck(1)]));
  mostrarDeck();
  conectar();
};

function pararTudo(mensagem) {
  estado = null;
  entrando = passagem = saida = null;
  decks.forEach(esvaziar);
  $('situacao').textContent = mensagem;
  window.close(); // só funciona na janela própria do player; em aba comum fica o aviso
}

function conectar() {
  fonte = new EventSource('/api/eventos');
  fonte.addEventListener('estado', (e) => { estado = JSON.parse(e.data); aplicar(); });
  fonte.addEventListener('substituido', () => {
    fonte.close();
    pararTudo('O player foi aberto em outra janela. Recarregue para tocar aqui.');
  });
  fonte.addEventListener('recarregar', () => location.reload());
  fonte.addEventListener('encerrar', () => pararTudo('O dj-agent foi encerrado.'));
  fonte.onerror = () => { $('situacao').textContent = 'Sem conexão com o dj-agent. Tentando de novo…'; };
}

setInterval(() => {
  if (!estado?.atual || decks.length < 2) return;
  for (const d of decks) if (tocandoNo(d)) d.posicao = d.yt.getCurrentTime() || d.posicao;
  const d = decks[ativo];
  if (estado.tocando && d.uid === estado.atual.uid && tocandoNo(d) && fimAvisado !== d.uid) {
    const total = d.yt.getDuration();
    if (total > 60 && total - d.posicao <= AVISO_FIM_S) {
      fimAvisado = d.uid;
      acabando = true;
      avisar('fim', d.uid);
    }
  }
  if (entrando && estado.tocando && Date.now() - entrando.desde > ESPERA_MAX_MS) {
    const novo = decks[entrando.deck];
    // Com outro deck tocando, não é bloqueio do navegador: o vídeo novo travou.
    if (tocandoNo(decks[1 - entrando.deck])) { avisar('erro', novo.uid, { codigo: 5, posicao: novo.posicao }); entrando.desde = Date.now(); }
    else if ([-1, 5].includes(novo.yt.getPlayerState())) mostrarBloqueio();
  }
}, 1000);
setInterval(() => {
  const d = decks[ativo];
  if (estado?.atual && d?.uid === estado.atual.uid && tocandoNo(d)) avisar('posicao', d.uid, { posicao: d.posicao });
}, 10_000);

let sugestao = null;
let confirmacao = null;
let lista = null;

function mostrarLista(nova) {
  lista = nova ?? null;
  $('lista').hidden = !lista;
  $('lista-itens').replaceChildren(...(lista?.itens ?? []).map((v, i) => {
    const botao = Object.assign(document.createElement('button'), { type: 'button', textContent: `${v.posta ? '✅' : '➕'} ${v.titulo}`, disabled: v.posta });
    botao.addEventListener('click', () => enviar('/api/escolha', { id: lista.id, acao: String(i) }));
    const item = document.createElement('li');
    item.append(botao);
    return item;
  }));
  $('lista-todas').disabled = !lista || lista.itens.every((v) => v.posta);
}
$('lista-todas').addEventListener('click', () => lista && enviar('/api/escolha', { id: lista.id, acao: 'todas' }));

function mostrar(d) {
  // A lista já mostra os títulos: repetir o texto seria ruído.
  $('resposta').textContent = d.lista ? '✨ Combinam com a sua fila. Clique para pôr na fila:' : d.texto ?? d.alerta ?? d.erro;
  mostrarLista(d.lista);
  sugestao = d.sugestao ?? null;
  confirmacao = d.confirmacao ?? null;
  $('sugestao').hidden = !sugestao;
  $('confirmacao').hidden = !confirmacao;
  $('outra').hidden = !sugestao?.temOutra;
  $('previa-video').replaceChildren();
}

async function enviar(rota, dados) {
  $('resposta').textContent = 'Procurando…';
  try {
    mostrar(await (await post(rota, dados)).json());
  } catch {
    $('resposta').textContent = 'O dj-agent não respondeu. Ele está rodando?';
  }
}
const pedir = (texto) => enviar('/api/pedido', { texto });
document.querySelectorAll('[data-escolha]').forEach((b) =>
  b.addEventListener('click', () => sugestao && enviar('/api/escolha', { id: sugestao.id, acao: b.dataset.escolha })));
document.querySelectorAll('[data-confirma]').forEach((b) =>
  b.addEventListener('click', () => confirmacao && enviar('/api/escolha', { id: confirmacao.id, acao: b.dataset.confirma })));
$('previa').addEventListener('click', () => {
  if (!sugestao) return;
  const quadro = document.createElement('iframe');
  quadro.src = `https://www.youtube.com/embed/${sugestao.videoId}?autoplay=1&mute=1&start=${sugestao.inicio}`;
  quadro.allow = 'autoplay';
  quadro.title = 'Prévia sem som';
  $('previa-video').replaceChildren(quadro);
});
$('pedido').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = $('texto').value.trim();
  if (texto) { pedir(texto); $('texto').value = ''; }
});
document.querySelectorAll('[data-pedido]').forEach((b) => b.addEventListener('click', () => pedir(b.dataset.pedido)));
$('iniciar').addEventListener('click', () => { $('iniciar').hidden = true; audio?.resume(); decks.forEach((d) => d.uid && d.yt.playVideo()); });

const api = document.createElement('script');
api.src = 'https://www.youtube.com/iframe_api';
api.onerror = () => { $('situacao').textContent = 'Não consegui carregar o player do YouTube. Verifique a internet.'; };
document.head.append(api);
