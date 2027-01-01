const $ = (id) => document.getElementById(id);

// Dois decks: o próximo entra em um enquanto o atual sai no outro.
const TROCA_FIM_S = 9;       // duração da passagem quando a música está acabando
const TROCA_PEDIDO_S = 5;    // e quando alguém pediu a troca
const AVISO_FIM_S = 16;      // quanto antes do fim chamar a próxima (sobra tempo para carregar)
const ESPERA_MAX_MS = 20_000;

const decks = [];            // { yt, uid, ganho, posicao, aplicado }
let ativo = 0;               // deck que o público ouve
let entrando = null;         // { deck, desde }: carregando, ainda sem som
let passagem = null;         // { sai, entra, t0, dur }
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
  Object.assign(d, { uid: item.uid, videoId: item.videoId, posicao, ganho: 0, aplicado: 0 });
  d.yt.setVolume(0);
  const video = { videoId: item.videoId, startSeconds: Math.floor(posicao) };
  if (tocar) d.yt.loadVideoById(video); else d.yt.cueVideoById(video);
}

function trocarPara(item, posicao, tocar) {
  // Uma passagem em andamento é encerrada: quem estava entrando vira o atual.
  if (passagem) { esvaziar(decks[passagem.sai]); decks[passagem.entra].ganho = 1; passagem = null; }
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
  const dur = acabando ? TROCA_FIM_S : TROCA_PEDIDO_S;
  if (i === sai || !tocandoNo(decks[sai])) {
    if (i !== sai) esvaziar(decks[sai]);
    passagem = { sai: null, entra: i, t0: performance.now(), dur: 1.5 };
  } else {
    passagem = { sai, entra: i, t0: performance.now(), dur };
    if (estado.efeito) efeito(estado.efeito, dur);
  }
  acabando = false;
  ativo = i;
  mostrarDeck();
}

function efeito(nome, dur) {
  try {
    audio ??= new AudioContext();
    audio.resume();
    Efeitos.tocar(audio, nome, dur, (estado.volume / 100) * 0.6);
  } catch (e) { console.warn('efeito', e.message); }
}

// Mesa de som: um só lugar define o volume dos dois decks.
setInterval(() => {
  if (!estado || decks.length < 2) return;
  mestre += Math.sign(estado.volume - mestre) * Math.min(3, Math.abs(estado.volume - mestre));
  if (passagem) {
    const p = Math.min(1, (performance.now() - passagem.t0) / 1000 / passagem.dur);
    // Curva de potência constante: o volume total não cai no meio da troca.
    decks[passagem.entra].ganho = Math.sin((p * Math.PI) / 2);
    if (passagem.sai !== null) decks[passagem.sai].ganho = Math.cos((p * Math.PI) / 2);
    if (p === 1) {
      if (passagem.sai !== null) esvaziar(decks[passagem.sai]);
      passagem = null;
    }
  }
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

function aplicar() {
  if (!estado) return;
  const { atual, fila, tocando, volume, posicao } = estado;
  $('titulo').textContent = atual?.titulo ?? 'Nada tocando';
  $('situacao').textContent = !atual ? 'Faça um pedido' : `${tocando ? 'Tocando' : 'Pausado'} · ${atual.canal} · volume ${volume}%`;
  $('fila').replaceChildren(...fila.map((v) => Object.assign(document.createElement('li'), { textContent: v.titulo })));
  document.title = atual && tocando ? `▶ ${atual.titulo}` : 'dj-agent';
  if (decks.length < 2) return;

  if (!atual) {
    if (entrando) { esvaziar(decks[entrando.deck]); entrando = null; }
    if (passagem) { if (passagem.sai !== null) esvaziar(decks[passagem.sai]); passagem = null; }
    const d = decks[ativo];
    if (tocandoNo(d)) saida ??= { deck: ativo, t0: performance.now(), dur: acabando ? 10 : 1.5, de: d.ganho };
    else esvaziar(d);
    acabando = false;
    return;
  }
  if (!decks.some((d) => d.uid === atual.uid)) trocarPara(atual, posicao, tocando);
  else if (tocando) {
    for (const d of decks) if (d.uid && ![1, 3].includes(d.yt.getPlayerState())) d.yt.playVideo();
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

function mostrar(d) {
  $('resposta').textContent = d.texto ?? d.alerta ?? d.erro;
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
