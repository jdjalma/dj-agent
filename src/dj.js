import { EventEmitter } from 'node:events';
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { gravarJson, lerJson } from './arquivo.js';
import { AJUSTES, ajustarEstilo, ehGenero, ehOutroEstilo, formatoNatural } from './estilos.js';
import { estiloDoVideo } from './interpretar.js';
import { Memoria, separar } from './memoria.js';
import { montarSet, perfil, planejarTroca } from './mixagem.js';

const MAX_ERROS_SEGUIDOS = 5;
const MAX_HISTORICO = 300;
const ESTILO_PADRAO = 'melodic techno';
const MAX_SUGESTOES = 50;
export const MAX_LISTADOS = 10;
const MAX_ANTERIORES = 20;
const MAX_RETOMADAS = 3;
const ERRO_TRANSMISSAO = 5; // o YouTube cortou no meio; os outros códigos são de vídeo que não toca
const SO_DONO = new Set(['pular', 'pausar', 'continuar', 'parar', 'volume', 'naocurtir', 'esquecer', 'anterior', 'errado', 'limpar', 'misturar', 'ensinarbpm', 'embaralhar', 'porartista', 'agente', 'comagente', 'semagente', 'aprendido', 'falhas', 'semefeitos', 'comefeitos', 'sofaixas', 'sosets', 'formatolivre']);
const OUVIU_S = 300;
const PULOU_CEDO_S = 180;
// Cada busca gasta 1% da cota diária do YouTube.
const MAX_BUSCAS_PARECIDOS = 5;
const ARTISTAS_POR_PEDIDO = 3;
const QUANTIDADE = { set: 3, faixas: 10 };
// Uma rodada de parecidos gasta até 5 buscas, então rende uma fila maior.
const QUANTIDADE_PARECIDOS = { set: 6, faixas: 15 };
const CANDIDATOS_PARECIDOS = 12;
const QUANTIDADE_ADICIONAR = { set: 1, faixas: 5 };
const DURACAO_MAX_FAIXA_S = 900;
const MAX_FILA = 1000;
const SUGERIR = 10;
const MIN_AGENTE = 3;         // com menos que isso na fila, o agente completa
const ARTISTAS_DA_FILA = 5;   // em quantos artistas da fila as sugestões se baseiam
const PARECIDOS_POR_VEZ = 4;  // artistas parecidos consultados ao mesmo tempo
const MAX_CANAIS = 50;
const PRAZO_ANALISE_MS = 6000; // quanto "misturar" espera pelo BPM do que ainda não foi analisado
const ANALISAR_ATE = 200;      // quantos itens da fila são analisados com antecedência
const LOTE_ANALISE = 8;
const TENTAR_ANALISE_MS = 30_000;
const MIN_DO_CANAL = 3; // com menos que isso, completa com uma busca pelo nome

/** O nome aparece inteiro no título ou no canal? */
const citaArtista = (v, nome) => ` ${separar(`${v.titulo} ${v.canal}`)} `.includes(` ${separar(nome)} `);

export const AJUDA = `🎧 É só pedir:
• toca melodic techno por 2 horas
• algo para trabalhar, um rock, um pagode
• mais animado, mais calmo, mais romântico (a partir do que toca)
• toca Boris Brejcha
• pula para algo parecido com Day Din e Captain Hook
• toca a música Strobe deadmau5 (só ela)
• aquela que fala já senti saudade já fiz muita coisa errada (trecho da letra)
• toca Tim Maia (músicas), toca set do Alok (set longo)
• só músicas, só sets (fica valendo), formato livre
• músicas parecidas com a música Strobe
• adiciona deep house
• ou mande um link do YouTube ou YouTube Music (música, álbum, playlist ou artista)
• sugestões (pelo que está na fila), completa a fila, liga o agente (completa sozinho)
• mistura a fila (monto um set por BPM, energia e clima), aleatório (só sorteia), essa é 150 bpm (me ensina o andamento), organiza por artista, toca músicas do Astrix no aleatório

Se algo já toca, mostro a sugestão para você ouvir antes. Para ir direto:
• toca agora techno
• depois toca Astrix
• prévia de deep house

Me ensine: /curti, /naocurti, "mais disso". Veja em /aprendido, apague com /esquecer nome.

Entendi errado? Mande "não era isso" que eu volto.

Comandos: /agora /fila /sugestoes /completar /agente /misturar /bpm /aleatorio /porartista /limpar /pular /anterior /pausar /continuar /volume 60 /parar`;

export function formatarTempo(seg) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, '0')}` : m ? `${m} min` : `${Math.floor(seg)} s`;
}

/** Escolhe vídeos em ordem de relevância, evitando repetidos, até cobrir a duração pedida. */
export function escolher(videos, { minutos, jaTocados = new Set(), quantidade = 3 } = {}) {
  const ineditos = videos.filter((v) => !jaTocados.has(v.videoId));
  const base = ineditos.length ? ineditos : videos;
  if (!minutos) return base.slice(0, quantidade);

  const alvo = minutos * 60;
  const escolhidos = [];
  let falta = alvo;
  for (const v of base) {
    if (falta <= alvo * 0.1) break;
    if (v.segundos <= falta + alvo * 0.15) {
      escolhidos.push(v);
      falta -= v.segundos;
    }
  }
  if (falta > alvo * 0.1) {
    const sobra = base.filter((v) => !escolhidos.includes(v) && v.segundos >= falta).sort((a, b) => a.segundos - b.segundos)[0];
    if (sobra) escolhidos.push(sobra);
  }
  return escolhidos;
}

/** Possíveis nomes de artista em um vídeo, do mais ao menos provável. */
export function candidatosArtista({ titulo, canal }) {
  const limpar = (t) => t.replace(/[([].*?[)\]]/g, ' ').replace(/[^\p{L}\p{N}&.' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const partes = titulo.split(/\s[-–—]\s|[@|:●◉•]|\s(?:live|at|dj set|set|b2b|feat\.?|ft\.?|x|&|vs\.?)\s/i).map(limpar).filter(Boolean);
  const dono = limpar(canal.replace(/\b(official|oficial|music|musica|vevo|topic|tv|channel)\b/gi, ' '));
  // Título sem separador costuma ser só o nome da música: aí o canal é a melhor pista.
  const ordem = partes.length > 1 ? [...partes.slice(0, 3), dono] : [dono, ...partes];
  // "Jorge Ben no Vinil" → também tenta "Jorge Ben no" e "Jorge Ben".
  const comecos = partes.slice(0, 2).flatMap((p) => {
    const palavras = p.split(' ').slice(0, 5);
    return palavras.map((_, i) => palavras.slice(0, palavras.length - i).join(' ')).filter((t) => t.includes(' '));
  });
  return [...new Set([...ordem, ...comecos])].filter((n) => n.length > 1 && !ehGenero(separar(n)));
}

const junto = (t) => separar(t).replaceAll(' ', '');
/** O canal é do próprio artista? Conta "TimMaiaVEVO" e deixa de fora coletâneas e canais de fãs. */
const canalDoArtista = (canal, artista) => citaArtista({ titulo: '', canal }, artista) || (junto(artista).length >= 5 && junto(canal).startsWith(junto(artista)));

/** O artista mais provável de um item da fila, para agrupar. Não consulta nada. */
function artistaDe(v) {
  if (v.origem && !ehGenero(v.origem) && citaArtista(v, v.origem)) return v.origem;
  const nomes = candidatosArtista(v);
  return nomes.find((n) => canalDoArtista(v.canal, n)) ?? nomes[0] ?? v.canal;
}

/** Junta as músicas de cada artista, na ordem em que estavam antes de misturar. */
function agruparPorArtista(lista) {
  const grupos = new Map();
  const emOrdem = lista.map((v, i) => ({ v, n: v.ordem ?? MAX_FILA + i })).sort((a, b) => a.n - b.n);
  for (const { v } of emOrdem) {
    const k = junto(artistaDe(v));
    grupos.set(k, [...(grupos.get(k) ?? []), v]);
  }
  return [...grupos.values()].flat();
}

/** Alterna as listas (1º de cada, 2º de cada…) para nenhum artista dominar a fila. */
export function intercalar(listas) {
  const vistos = new Map();
  for (let i = 0; i < Math.max(0, ...listas.map((l) => l.length)); i++) {
    for (const l of listas) if (l[i] && !vistos.has(l[i].videoId)) vistos.set(l[i].videoId, l[i]);
  }
  return [...vistos.values()];
}

function embaralhar(lista) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

const SEM_BASE = 'Preciso de uma base: toque algo ou ponha uma música na fila.';
const SEM_SUGESTOES = 'Não achei nada novo sem gastar pesquisas. Ponha outros artistas na fila, ou mande o link de um artista.';

/** As respostas vão para o Telegram: erros internos podem conter caminhos do PC, então só aparecem no terminal. */
const mensagemPublica = (e) => (e.constructor === Error && !e.code ? e.message : 'Algo deu errado. Tente de novo.');

const VERSAO = /\b(?:karaok[eê]|instrumental|playback|remix|mtg|cover|aula|como tocar|cifra|react|reaction)\b/i;

export class Dj extends EventEmitter {
  #cadeia = Promise.resolve();

  constructor({ youtube, interpretar, arquivo, similares = null, memoria = new Memoria(), analise = null }) {
    super();
    Object.assign(this, { youtube, interpretar, arquivo, similares, memoria, analise });
    this.estado = { atual: null, fila: [], tocando: false, volume: 70, posicao: 0, radio: null, historico: [], anteriores: [], formato: null };
    this.ultimoPedido = null;
    this.retomada = { videoId: null, vezes: 0, posicao: 0 };
    this.sugestoes = new Map();
    this.agindo = null; // a procura do agente em andamento
    this.canais = new Map(); // o que já foi aberto do canal de cada artista
    this.analisando = null; // a análise antecipada da fila, em andamento
    this.refinar = null;    // ordem do último set montado antes de medir todos os BPMs
    this.troca = null;      // como entrar na música atual
    this.anteriorTocada = null;
    this.efeitosRecentes = [];
    this.errosSeguidos = 0;
    this.playerConectado = false;
    if (arquivo) {
      // Volta pausado: reiniciar o programa não deve ligar o som sozinho.
      const salvo = lerJson(arquivo);
      // Antes, tudo virava set: o que ficou programado assim é refeito no formato certo.
      if (!('formato' in salvo) && salvo.radio?.modo === 'set' && formatoNatural(salvo.radio.busca) === 'faixas') {
        salvo.radio.modo = 'faixas';
        salvo.fila = (salvo.fila ?? []).filter((v) => v.manual);
      }
      Object.assign(this.estado, salvo, { tocando: false });
    }
  }

  /** Um pedido por vez, para dois comandos não mexerem na fila ao mesmo tempo. */
  #emOrdem(fn) {
    const p = this.#cadeia.then(fn);
    this.#cadeia = p.catch(() => {});
    return p;
  }

  #salvar() {
    if (this.arquivo) gravarJson(this.arquivo, this.estado);
  }

  #mudou() {
    this.#salvar();
    this.#prepararTroca();
    this.emit('estado', this.estado);
    this.analisarFila();
  }

  /** Andamento, energia e clima de um item, com o que já se sabe dele. */
  perfilDe(v) {
    const dados = this.analise?.saber(v);
    if (!Object.keys(this.memoria.dados.bpms).length) return perfil(v, dados);
    return perfil(v, { ...dados, ensinado: this.memoria.bpmEnsinado(v.videoId), doArtista: v.segundos <= DURACAO_MAX_FAIXA_S ? this.memoria.bpmDoArtista(artistaDe(v)) : null });
  }

  /** "128 BPM · alegre", com ~ no que é estimado. Sem BPM nem estilo, não inventa um clima. */
  descreverSom(v) {
    const { bpm, estimado, estilo, clima } = this.perfilDe(v);
    if (!bpm && !estilo) return this.analise?.falta(v) ? 'medindo…' : 'sem BPM';
    return `${bpm ? `${estimado ? '~' : ''}${Math.round(bpm)} BPM · ` : ''}${clima}`;
  }

  /** Quando a música muda, decide como sair da anterior e entrar nela. */
  #prepararTroca() {
    const { atual } = this.estado;
    if (!atual || atual.uid === this.troca?.uid) return;
    const sai = this.anteriorTocada;
    this.anteriorTocada = atual;
    const plano = planejarTroca(sai && this.perfilDe(sai), this.perfilDe(atual), { momento: atual.momento, recentes: this.efeitosRecentes });
    this.troca = { uid: atual.uid, ...plano };
    this.efeitosRecentes = [...this.efeitosRecentes, plano.efeito].slice(-3);
  }

  /** Analisa a fila por fora da cadeia e com antecedência, para a mistura e as trocas já saberem o BPM. */
  analisarFila() {
    if (!this.analise || this.analisando) return;
    const proximas = () => [this.estado.atual, ...this.estado.fila.slice(0, ANALISAR_ATE)].filter((v) => v && this.analise.falta(v)).slice(0, LOTE_ANALISE);
    if (!proximas().length) return;
    this.analisando = (async () => {
      for (let lote; (lote = proximas()).length;) {
        await this.analise.analisar(lote, artistaDe, { juntas: 2 });
        this.emit('estado', this.estado); // a página vai mostrando os BPMs
      }
      if (this.refinar) await this.#emOrdem(() => this.#refinarSet());
      return true;
    })()
      .catch((erro) => {
        console.warn(`[análise] ${erro.message}`);
        setTimeout(() => this.analisarFila(), TENTAR_ANALISE_MS).unref();
      })
      .then((deuCerto) => {
        this.analisando = null;
        if (deuCerto) this.analisarFila(); // algo pode ter entrado na fila bem no fim
      });
  }

  #ensinarBpm(bpm) {
    const { atual, fila } = this.estado;
    if (!atual) return 'Não há nada tocando. Mande o BPM enquanto a música toca.';
    if (!(bpm >= 50 && bpm <= 220)) return 'Esse BPM não parece certo. Mande um número de 50 a 220, assim: essa é 150 bpm.';
    const artista = artistaDe(atual);
    this.memoria.ensinarBpm(atual.videoId, artista, bpm);
    this.#mudou();
    const outras = fila.filter((v) => junto(artistaDe(v)) === junto(artista) && this.perfilDe(v).estimado).length;
    return `📏 Anotado: ${atual.titulo} tem ${bpm} BPM.${outras ? `\nVale como estimativa para ${outras === 1 ? 'outra música' : `outras ${outras} músicas`} de ${artista} na fila. Mande "mistura a fila" para refazer a ordem.` : ''}`;
  }

  /** Refaz o set quando chegam os BPMs que faltavam, se ninguém mexeu na fila desde então. */
  #refinarSet() {
    const antes = this.estado.fila.map((v) => v.uid).join();
    const intacta = antes && this.refinar?.endsWith(antes);
    this.refinar = null;
    if (!intacta) return;
    const texto = this.#misturar();
    this.emit('aviso', `📏 Terminei de medir os BPMs e refiz a ordem.\n${texto}`);
  }

  /** Monta um set com a fila: abertura, subida, pico e respiro, com andamentos e climas que se encaixam. */
  #misturar() {
    const e = this.estado;
    if (e.fila.length < 2) return `${e.fila.length ? 'Só há um item na fila' : 'A fila está vazia'}: não tenho o que misturar.`;
    const fila = e.fila.map(({ seguida, ...v }, i) => ({ ...v, ordem: v.ordem ?? i }));
    const arrumar = (lista, de) => montarSet(lista, { perfilDe: (v) => this.perfilDe(v), artistaDe: (v) => junto(artistaDe(v)), de });
    // O que as pessoas pediram continua antes do que o DJ escolheu.
    const pedidas = arrumar(fila.filter((v) => v.manual), e.atual);
    e.fila = [...pedidas, ...arrumar(fila.filter((v) => !v.manual), pedidas.at(-1) ?? e.atual)];
    const medindo = this.analise && e.fila.slice(0, ANALISAR_ATE).some((v) => this.analise.falta(v));
    this.refinar = medindo ? e.fila.map((v) => v.uid).join() : null;
    this.#mudou();
    const contar = (v) => `${v.titulo} (${this.descreverSom(v).replace(' · ', ', ')})`;
    const marcos = [['🌅 Começa', e.fila[0]], ['🔥 Primeiro pico', e.fila.slice(1, -1).find((v) => v.momento === 'pico')], ['🌙 Fecha', e.fila.at(-1)]].filter(([, v]) => v);
    const medidas = e.fila.filter((v) => !this.perfilDe(v).estimado).length;
    return `🎛 Montei um set com a fila, por BPM, energia e clima:\n${marcos.map(([nome, v]) => `${nome}: ${contar(v)}`).join('\n')}\n📏 BPM medido em ${medidas} de ${e.fila.length}${medidas < e.fila.length ? '; no resto (~), estimo pelo estilo' : ''}.${medindo ? '\n⏳ Ainda estou medindo: quando terminar, refaço a ordem.' : ''}`;
  }

  pedir(texto) {
    return this.#emOrdem(async () => {
      try {
        return await this.#executar(await this.#entender(texto), texto);
      } catch (e) {
        console.error('[dj]', e.message);
        return `⚠️ ${mensagemPublica(e)}`;
      }
    });
  }

  async #entender(texto) {
    const p = await this.interpretar(texto);
    const e = this.estado;
    return p.senao && !e.atual && !e.ultimo && !e.historico.length ? p.senao : p;
  }

  async #executar(p, texto) {
    const e = this.estado;
    switch (p.acao) {
      case 'tocar':
      case 'adicionar': return this.#tocar(p, texto);
      case 'pular': {
        // Parado ou no fim da fila: parte da última música que tocou.
        const jaParado = !e.atual;
        if (jaParado && !(await this.#recuperarUltimo())) return 'Ainda não toquei nada. Peça um estilo.';
        if (!jaParado && e.posicao < Math.min(PULOU_CEDO_S, e.atual.segundos / 3)) this.memoria.pontuar(e.atual, -1);
        return this.#pularParaParecido();
      }
      case 'pausar':
        if (!e.atual) return 'Não há nada tocando.';
        e.tocando = false; this.#mudou();
        return '⏸ Pausado.';
      case 'continuar':
        if (!e.atual && !(await this.#recuperarUltimo())) return 'Ainda não toquei nada. Peça um estilo.';
        e.tocando = true; this.#mudou();
        return `▶️ ${this.#descrever(e.atual)}${this.#avisoPlayer()}`;
      case 'parar':
        if (!e.atual) return 'Já está parado.';
        e.ultimo = { atual: e.atual, fila: e.fila, radio: e.radio, comDuracao: e.comDuracao, posicao: e.posicao };
        Object.assign(e, { atual: null, fila: [], tocando: false, radio: null, posicao: 0 }); this.#mudou();
        return '⏹ Parei. Para voltar de onde estava, mande "toca novamente".';
      case 'limpar': {
        const quantas = e.fila.length;
        if (!quantas) return 'A fila já está vazia.';
        // Sem tempo marcado, o DJ escolhe algo parecido quando a atual acabar.
        Object.assign(e, { fila: [], comDuracao: false }); this.#mudou();
        return `🧹 Fila limpa: ${quantas === 1 ? 'saiu 1 item' : `saíram ${quantas} itens`}.${e.atual ? ` Continua: ${this.#descrever(e.atual)}\nDepois dela, escolho algo parecido.` : ''}\nFoi sem querer? Mande "não era isso".`;
      }
      case 'misturar': return this.#misturar();
      case 'ensinarbpm': return this.#ensinarBpm(p.valor);
      case 'bpm': {
        if (!e.atual) return 'Não há nada tocando.';
        const { bpm, estimado, clima } = this.perfilDe(e.atual);
        return `📏 ${e.atual.titulo}: ${bpm ? `${estimado ? '~' : ''}${Math.round(bpm)} BPM${estimado ? ' (estimativa)' : ''}` : 'não sei o BPM'}, clima ${clima}.\nEstá errado? Mande assim: essa é 150 bpm.`;
      }
      case 'porartista':
      case 'embaralhar': {
        const misturar = p.acao === 'embaralhar';
        this.refinar = null; // a pessoa escolheu outra ordem
        if (e.fila.length < 2) return `${e.fila.length ? 'Só há um item na fila' : 'A fila está vazia'}: não tenho o que ${misturar ? 'embaralhar. Peça assim: toca músicas do Astrix no aleatório' : 'organizar'}.`;
        // O que as pessoas pediram continua antes do que o DJ escolheu.
        const fila = e.fila.map(({ seguida, momento, ...v }, i) => (misturar ? { ...v, ordem: v.ordem ?? i } : v));
        const arrumar = misturar ? embaralhar : agruparPorArtista;
        e.fila = [...arrumar(fila.filter((v) => v.manual)), ...arrumar(fila.filter((v) => !v.manual))]; this.#mudou();
        return `${misturar ? '🔀 Fila embaralhada' : '🎤 Fila organizada por artista'}. A próxima é: ${this.#descrever(e.fila[0])}`;
      }
      case 'sugestoes': return (await this.#listarSugestoes(texto)).texto;
      case 'completar': return this.#responderCompletar(await this.#combinaComFila(SUGERIR));
      case 'agente':
      case 'comagente':
      case 'semagente':
        e.agente = p.acao === 'agente' ? !e.agente : p.acao === 'comagente'; this.#mudou();
        if (!e.agente) return '🤖 Agente desligado.';
        this.#acionarAgente();
        return `🤖 Agente ligado: quando a fila tiver menos de ${MIN_AGENTE} itens, ponho músicas que combinam com ela, sem gastar pesquisas.`;
      case 'volume':
        e.volume = Math.min(100, Math.max(0, p.valor ?? e.volume + p.delta)); this.#mudou();
        return `🔊 Volume em ${e.volume}%.`;
      case 'agora':
        if (!e.atual) return 'Não há nada tocando.';
        return `${e.tocando ? '▶️' : '⏸'} ${this.#descrever(e.atual)}\n${formatarTempo(e.posicao)} de ${formatarTempo(e.atual.segundos)}${this.#avisoPlayer()}`;
      case 'fila': return this.verFila();
      case 'curtir':
        if (!e.atual) return 'Não há nada tocando.';
        this.memoria.pontuar(e.atual, 3);
        return `👍 Anotado: ${e.atual.titulo}`;
      case 'naocurtir': {
        if (!e.atual) return 'Não há nada tocando.';
        this.memoria.pontuar(e.atual, -2, -3);
        let proxima = '';
        if (!e.fila.length && !e.radio) proxima = `\n${await this.#pularParaParecido()}`;
        else {
          await this.#avancar();
          if (e.atual) proxima = `\n⏭ ${this.#descrever(e.atual)}`;
        }
        if (!e.atual) e.ultimo = null;
        this.#salvar();
        return `👎 Não toco mais esse.${proxima}`;
      }
      case 'anterior': {
        const volta = e.anteriores.pop();
        if (!volta) return 'Não tenho uma anterior para voltar.';
        if (e.atual) e.fila.unshift(e.atual);
        Object.assign(e, { atual: { ...volta, uid: randomUUID() }, posicao: 0, tocando: true, ultimo: null });
        this.#mudou();
        return `⏮ ${this.#descrever(e.atual)}${this.#avisoPlayer()}`;
      }
      case 'sofaixas':
      case 'sosets':
      case 'formatolivre': {
        e.formato = { sofaixas: 'faixas', sosets: 'set' }[p.acao] ?? null;
        this.#aplicarFormato();
        this.#mudou();
        if (!e.formato) return '🎚 Formato livre: sets na eletrônica, músicas no resto.';
        const trocar = e.atual && (e.atual.segundos > DURACAO_MAX_FAIXA_S) === (e.formato === 'faixas');
        return `${e.formato === 'faixas' ? '🎵 Combinado: só músicas daqui pra frente.' : '🎚 Combinado: só sets daqui pra frente.'}${trocar ? ' Mande "pular" para trocar já.' : ''}`;
      }
      case 'semefeitos':
      case 'comefeitos':
        e.semEfeitos = p.acao === 'semefeitos'; this.#mudou();
        return e.semEfeitos ? '🎚 Sem efeitos: uma música abaixa e a outra entra.' : '🎚 Efeitos ligados nas trocas.';
      case 'errado': return this.#desfazer();
      case 'linkdesconhecido': return 'Só abro links de vídeos, álbuns, playlists e artistas do YouTube ou do YouTube Music. Se for outro site, mande o nome da música.';
      case 'conversa': return '🎧 Tamo junto! É só pedir a próxima.';
      case 'aprendido': return this.memoria.resumo();
      case 'falhas': return this.memoria.falhas();
      case 'esquecer':
        if (!p.alvo) return 'Diga o que esquecer: /esquecer nome do artista, ou /esquecer tudo.';
        return this.memoria.esquecer(p.alvo) ? `🧹 Esqueci: ${p.alvo}` : `Não sei nada sobre "${p.alvo}".`;
      case 'ajuda': return AJUDA;
      default:
        this.memoria.registrarFalha(texto, 'não entendi');
        return `Não entendi.\n\n${AJUDA}`;
    }
  }

  async #descobrirArtista(v) {
    if (v.parecidoDe) return v.origem;
    // A origem pode ser o texto do pedido ("strobe deadmau5"), então também precisa ser conferida.
    const origem = v.origem && !ehGenero(v.origem) && citaArtista(v, v.origem) ? [v.origem] : [];
    if (!this.similares) return origem[0] ?? null;
    try {
      for (const nome of new Set([...origem, ...candidatosArtista(v)])) {
        const artista = await this.similares.artistaExato(nome);
        if (artista) return artista;
      }
    } catch (erro) {
      console.warn(`[deezer] ${erro.message}`);
    }
    return null;
  }

  /** Sem artista conhecido: outro do mesmo estilo, do mesmo pedido ou, por fim, do mesmo canal. */
  async #buscarMesmoEstilo(v, modo) {
    const termos = [v.estilo ?? estiloDoVideo(v), v.origem, v.canal].filter(Boolean);
    for (const termo of new Set(termos)) {
      const videos = (await this.#procurar(termo, modo)).filter((x) => x.videoId !== v.videoId && this.#inedito(x));
      if (videos.length) return { videos: videos.map((x) => ({ ...x, origem: termo })), nota: `\n🔎 No mesmo estilo: ${termo}`, radio: { busca: termo, modo } };
    }
    return null;
  }

  /** Pular segue a fila, seja de quem for. Só sem fila é que leva a algo parecido com o que toca. */
  async #pularParaParecido() {
    const e = this.estado;
    const atual = e.atual;
    let nota = '';
    if (!e.fila.length) this.#aplicarFormato();
    if (!e.fila.length && !e.radio?.artistas) {
      const modo = this.#formatoDepoisDe(atual);
      const artista = await this.#descobrirArtista(atual);
      let achado = null;
      try {
        achado = artista && await this.#seguirArtista(atual, artista, modo);
        if (!achado && !e.radio) achado = await this.#buscarMesmoEstilo(atual, modo);
      } catch (erro) {
        nota = `\n⚠️ ${mensagemPublica(erro)}`;
      }
      if (achado) {
        const restante = Math.max(0, atual.segundos - e.posicao);
        e.fila = escolher(achado.videos, { quantidade: QUANTIDADE_PARECIDOS[modo], minutos: e.comDuracao ? Math.max(1, restante / 60) : undefined })
          .map((v) => ({ ...v, uid: randomUUID() }));
        e.radio = e.comDuracao ? null : achado.radio ?? { busca: artista, artistas: [artista], modo };
        nota = achado.nota;
      } else if (!e.radio && !nota) nota = '\nNão achei nada parecido com esse.';
    }
    await this.#avancar();
    return e.atual ? `⏭ ${this.#descrever(e.atual)}${nota}` : `A fila acabou.${nota}`;
  }

  /** Devolve { videos, nota? }. Cada vídeo leva a origem (artista ou estilo) para o aprendizado. */
  /** Busca e marca cada vídeo com o formato pedido, para o "próximo" continuar nele. */
  async #procurar(termo, modo) {
    return (await this.youtube.buscar(termo, modo)).map((v) => ({ ...v, formato: modo === 'set' ? 'set' : 'faixas' }));
  }

  /** Com formato fixado, sai da fila o que o DJ escolheu no outro; o que a pessoa pôs fica. */
  #aplicarFormato() {
    const e = this.estado;
    if (!e.formato || e.comDuracao) return;
    e.fila = e.fila.filter((v) => v.manual || v.formato === e.formato);
    if (e.radio) e.radio = { ...e.radio, modo: e.formato };
  }

  /** Formato do que vem depois: o que você fixou, o que pediu ou o natural do estilo. */
  #formatoDepoisDe(v) {
    if (this.estado.formato) return this.estado.formato;
    if (v.formato) return v.formato;
    return v.segundos > DURACAO_MAX_FAIXA_S ? formatoNatural(`${v.origem ?? ''} ${v.estilo ?? ''}`.toLowerCase()) : 'faixas';
  }

  async #buscar({ busca, artistas, modo = 'set' }) {
    const por = async (termo) => (await this.#procurar(termo, modo))
      .filter((v) => !this.memoria.videoRejeitado(v.videoId)).map((v) => ({ ...v, origem: termo }));
    if (!artistas) {
      const videos = await por(busca);
      // Em músicas avulsas a busca mistura outros artistas; se o pedido é um nome, fica só ele.
      const doArtista = modo === 'faixas' && !ehGenero(busca) ? videos.filter((v) => citaArtista(v, busca)) : [];
      return { videos: doArtista.length >= 3 ? doArtista : videos };
    }
    const parecidos = await this.#buscarParecidos(artistas, modo);
    if (parecidos) return parecidos;
    return {
      videos: intercalar(await Promise.all(artistas.map(por))),
      nota: this.similares ? '\n🔎 Não achei parecidos, então toco os próprios artistas.' : '',
    };
  }

  /** Depois de um artista: parecidos já buscados, o canal dele e, só então, pesquisas novas. */
  async #seguirArtista(v, artista, modo) {
    return await this.#buscarParecidos([artista], modo, 0)
      ?? await this.#doCanal(v, artista, modo)
      ?? await this.#buscarParecidos([artista], modo);
  }

  /** O mesmo para o rádio: o que dá para tocar sem gastar pesquisa, ou null. */
  async #semPesquisar(radio, v) {
    const modo = radio.modo ?? 'set';
    if (radio.artistas) {
      const parecidos = await this.#buscarParecidos(radio.artistas, modo, 0);
      if (parecidos) return parecidos;
    } else if (this.youtube.temGuardada?.(radio.busca, modo)) {
      const videos = (await this.#buscar(radio)).videos.filter((x) => this.#inedito(x));
      if (videos.length) return { videos };
    }
    if (!v || !this.youtube.canal) return null;
    const artista = await this.#descobrirArtista(v);
    return artista && this.#doCanal(v, artista, modo);
  }

  /** Inéditas do canal do artista: abrir um canal não conta como pesquisa. Falhar aqui nunca impede o resto. */
  async #doCanal(v, artista, modo) {
    // Quem acabou de dizer "não curti" não quer mais do mesmo.
    if (!this.youtube.canal || this.memoria.videoRejeitado(v.videoId) || this.memoria.gostoPor(artista) < 0) return null;
    const chave = `${modo}:${junto(artista)}`;
    let videos = this.canais.get(chave);
    if (!videos) {
      try {
        videos = await this.#abrirCanal(v, artista, modo);
      } catch (erro) {
        console.warn(`[canal] ${erro.message}`);
        return null;
      }
      this.canais.set(chave, videos);
      if (this.canais.size > MAX_CANAIS) this.canais.delete(this.canais.keys().next().value);
    }
    const ineditos = videos.filter((x) => x.videoId !== v.videoId && this.#inedito(x));
    if (!ineditos.length) return null;
    return { videos: embaralhar(ineditos).map((x) => ({ ...x, origem: artista, formato: modo === 'set' ? 'set' : 'faixas' })), nota: `\n🔎 Mais de ${artista}, do canal dele` };
  }

  async #abrirCanal(v, artista, modo) {
    // Os canais "Topic", do YouTube Music, não abrem.
    if (!/ - Topic$/i.test(v.canal) && canalDoArtista(v.canal, artista)) {
      const id = v.canalId ?? (await this.youtube.porId(v.videoId))?.canalId;
      const canal = id && await this.youtube.canal(id, modo);
      if (canal?.videos.length) return canal.videos;
    }
    const nome = junto(artista);
    if (!/^[a-z0-9]{3,}$/.test(nome)) return [];
    const conhecidas = [...new Set((await this.similares?.principais?.(artista) ?? []).map(separar))].filter((t) => t.length >= 4 && t !== separar(artista));
    if (!conhecidas.length) return [];
    for (const ref of [`@${nome}`, `@${nome}official`, `@${nome}oficial`]) {
      const canal = await this.youtube.canal(ref, modo);
      if (!canal || !canalDoArtista(canal.nome, artista)) continue;
      // O endereço é um palpite e pode ser de um homônimo: o canal precisa ter músicas conhecidas do artista.
      const provas = conhecidas.filter((t) => canal.videos.some((x) => citaArtista({ ...x, canal: '' }, t)));
      if (provas.length >= MIN_DO_CANAL) return canal.videos;
    }
    return [];
  }

  /** [{ nome, peso }] pelo Deezer, que não gasta cota. Lista vazia se ele não conhece ou não responde. */
  async #parecidosDe(artista) {
    const salva = this.memoria.similaresSalvos(artista);
    if (salva) return salva;
    try {
      const lista = await this.similares.similares(artista);
      if (lista.length) this.memoria.salvarSimilares(artista, lista);
      return lista;
    } catch (erro) {
      console.warn(`[deezer] ${erro.message}`);
      return [];
    }
  }

  /** Inéditas de um artista sem pesquisar: o que já foi buscado ou o canal dele. Lista vazia se não der. */
  async #gratisDe(artista, modo, v = { videoId: '', titulo: '', canal: ' - Topic' }) {
    if (this.youtube.temGuardada?.(artista, modo)) {
      const videos = (await this.#procurar(artista, modo)).filter((x) => citaArtista(x, artista) && this.#inedito(x));
      if (videos.length) return embaralhar(videos).map((x) => ({ ...x, origem: artista }));
    }
    return (await this.#doCanal(v, artista, modo))?.videos ?? [];
  }

  /** Músicas que combinam com a fila: dos artistas dela e dos parecidos com eles. Nunca pesquisa no YouTube. */
  async #combinaComFila(quantidade) {
    const e = this.estado;
    const base = [e.atual, ...e.fila].filter(Boolean);
    const longos = base.filter((v) => v.segundos > DURACAO_MAX_FAIXA_S).length;
    const modo = e.formato ?? (longos * 2 > base.length ? 'set' : 'faixas');
    const grupos = new Map();
    for (const v of base) {
      const g = grupos.get(junto(artistaDe(v))) ?? { v, peso: 0 };
      g.peso += v.manual ? 2 : 1; // o que as pessoas pediram diz mais que o que o DJ escolheu
      grupos.set(junto(artistaDe(v)), g);
    }
    const principais = [...grupos.values()].sort((a, b) => b.peso - a.peso).slice(0, ARTISTAS_DA_FILA);
    const artistas = new Map();
    for (const [i, nome] of (await Promise.all(principais.map(({ v }) => this.#descobrirArtista(v)))).entries()) {
      if (nome && !artistas.has(nome)) artistas.set(nome, principais[i].v);
    }
    const listas = await Promise.all([...artistas].map(([nome, v]) => this.#gratisDe(nome, modo, v)));
    if (this.similares) {
      const parecidos = await Promise.all([...artistas.keys()].map((nome) => this.#parecidosDe(nome)));
      const candidatos = this.memoria.ordenarCandidatos(parecidos, [...artistas.keys()]).slice(0, CANDIDATOS_PARECIDOS);
      const usados = [];
      while (candidatos.length && usados.length < PARECIDOS_POR_VEZ) {
        const lote = candidatos.splice(0, PARECIDOS_POR_VEZ);
        for (const [i, videos] of (await Promise.all(lote.map((nome) => this.#gratisDe(nome, modo)))).entries()) {
          if (videos.length) { listas.push(videos); usados.push(lote[i]); }
        }
      }
      if (usados.length) this.memoria.marcarUso(usados); // da próxima vez, dá lugar a outros
    }
    if (e.radio && !e.radio.artistas && this.youtube.temGuardada?.(e.radio.busca, modo)) {
      listas.push((await this.#procurar(e.radio.busca, modo)).filter((v) => this.#inedito(v)).map((v) => ({ ...v, origem: e.radio.busca })));
    }
    const naFila = new Set(base.map((v) => v.videoId));
    return intercalar(embaralhar(listas.map((l) => l.filter((v) => !naFila.has(v.videoId))))).slice(0, quantidade);
  }

  /** Põe no fim da fila o que foi achado. Devolve os itens novos. */
  #completar(achadas) {
    const e = this.estado;
    // A fila pode ter mudado durante a procura.
    const naFila = new Set([e.atual, ...e.fila].map((v) => v?.videoId));
    const novas = achadas.filter((v) => !naFila.has(v.videoId) && this.#inedito(v)).slice(0, MAX_FILA - e.fila.length).map((v) => ({ ...v, uid: randomUUID() }));
    if (!novas.length) return novas;
    e.fila = [...e.fila, ...novas];
    if (e.atual) this.#mudou(); else this.#iniciarProximo();
    return novas;
  }

  #responderCompletar(achadas) {
    if (!this.estado.atual && !this.estado.fila.length) return SEM_BASE;
    const novas = this.#completar(achadas);
    if (!novas.length) return SEM_SUGESTOES;
    return `✨ Completei a fila com ${novas.length} ${novas.length === 1 ? 'item' : 'itens'}:\n${novas.map((v) => this.#descrever(v)).join('\n')}`;
  }

  /** O agente procura por fora da cadeia, para nada esperar por ele, e só entra nela para pôr na fila. */
  #acionarAgente() {
    const precisa = () => this.estado.agente && this.estado.atual && !this.estado.comDuracao && this.estado.fila.length < MIN_AGENTE;
    if (this.agindo || !precisa()) return;
    this.agindo = this.#combinaComFila(SUGERIR)
      .then((achadas) => this.#emOrdem(() => { if (precisa()) this.#completar(achadas); }))
      .catch((erro) => console.error('[agente]', erro.message))
      .finally(() => { this.agindo = null; });
  }

  async #listarSugestoes(texto) {
    if (!this.estado.atual && !this.estado.fila.length) return { texto: SEM_BASE };
    const itens = await this.#combinaComFila(SUGERIR);
    if (!itens.length) return { texto: SEM_SUGESTOES };
    const dados = { itens, postas: new Set(), texto };
    return this.#mostrarLista(this.#guardar(dados), dados);
  }

  #mostrarLista(id, { itens, postas }) {
    return {
      texto: `✨ Combinam com a sua fila:\n${itens.map((v, i) => `${postas.has(i) ? '✅' : `${i + 1}.`} ${this.#descrever(v)}`).join('\n')}`,
      lista: { id, itens: itens.map((v, i) => ({ titulo: v.titulo, posta: postas.has(i) })) },
    };
  }

  /** qual: a posição na lista ou 'todas'. Só põe na fila, nunca interrompe. */
  #porDaLista(id, dados, qual) {
    const quais = dados.itens.map((_, i) => i).filter((i) => !dados.postas.has(i) && (qual === 'todas' || qual === String(i)));
    if (!quais.length) return { alerta: 'Essa já foi para a fila.' };
    if (this.estado.fila.length + quais.length > MAX_FILA) return { alerta: 'A fila está cheia.' };
    this.#aplicar({ p: { lista: true }, candidatos: quais.map((i) => dados.itens[i]), nota: '' }, 'fim');
    quais.forEach((i) => dados.postas.add(i));
    return this.#mostrarLista(id, dados);
  }

  /** Sets de artistas parecidos com os citados. Devolve null se não der para descobrir. maxBuscas 0: só os já buscados. */
  async #buscarParecidos(citados, modo, maxBuscas = MAX_BUSCAS_PARECIDOS) {
    if (!this.similares) return null;
    const listas = [];
    for (const artista of citados) listas.push(await this.#parecidosDe(artista));
    const achados = [];
    const candidatos = this.memoria.ordenarCandidatos(listas, citados).slice(0, CANDIDATOS_PARECIDOS);
    const gratis = (nome) => this.youtube.temGuardada?.(nome, modo) ?? false;
    let gastas = 0;
    // Entre os mais parecidos, primeiro os que já foram buscados: não gastam cota.
    for (const nome of [...candidatos.filter(gratis), ...candidatos.filter((n) => !gratis(n))]) {
      if (!gratis(nome) && ++gastas > maxBuscas) break;
      try {
        // A busca do YouTube é aproximada: só vale vídeo que cita mesmo o artista.
        const videos = (await this.#procurar(nome, modo))
          .filter((v) => citaArtista(v, nome) && this.#inedito(v));
        if (videos.length) achados.push({ nome, videos: videos.map((v) => ({ ...v, origem: nome, parecidoDe: citados })) });
      } catch (erro) {
        if (!achados.length) throw erro;
        break;
      }
      if (achados.length === ARTISTAS_POR_PEDIDO) break;
    }
    if (!achados.length) return null;
    const nomes = achados.map((a) => a.nome);
    this.memoria.marcarUso(nomes);
    return { videos: intercalar(achados.map((a) => a.videos)), nota: `\n🔎 Parecidos com ${citados.join(' e ')}: ${nomes.join(', ')}` };
  }

  #inedito(v) {
    return !this.estado.historico.includes(v.videoId) && !this.memoria.videoRejeitado(v.videoId);
  }

  async #tocar(p, texto) {
    const plano = await this.#preparar(p, texto);
    if (plano.erro) return plano.erro;
    const quando = p.acao === 'adicionar' ? 'fim' : p.quando === 'seguida' ? 'seguida' : 'agora';
    return this.#aplicar(plano, quando, QUANTIDADE_ADICIONAR[plano.p.modo] ?? 1);
  }

  /** Descobre o que atende ao pedido, sem mexer no que toca: { p, candidatos, nota } ou { erro }. */
  async #preparar(p, texto) {
    const e = this.estado;
    if (e.formato && p.modo !== 'faixa' && !p.formatoDito && !p.modoFixo) p = { ...p, modo: e.formato };
    if (p.parecidoAtual) {
      const origem = e.atual && (await this.#descobrirArtista(e.atual) ?? e.atual.origem);
      if (!origem) return { erro: 'Não sei de que artista é esse. Diga assim: parecido com Day Din.' };
      const modo = p.modoFixo ? p.modo : this.#formatoDepoisDe(e.atual);
      p = { ...p, modo, busca: origem, ...(!ehGenero(origem) && { artistas: [origem] }) };
    }
    let aviso = '';
    if (p.surpresa) {
      const gostos = this.memoria.preferidos();
      if (gostos.length) p = { ...p, busca: gostos[Math.floor(Math.random() * gostos.length)] };
      aviso = `\n🎲 Escolhi pelo seu gosto: ${p.busca}`;
    }
    if (p.ajuste) {
      const v = e.atual ?? e.ultimo?.atual;
      // O pedido anterior ("pagode romantico") diz mais do que as etiquetas do vídeo.
      const base = v && ([v.origem].find((o) => o && (ehGenero(o) || ehOutroEstilo(o))) ?? v.estilo ?? estiloDoVideo(v));
      const alvo = ajustarEstilo(base, p.ajuste);
      const modo = v ? this.#formatoDepoisDe(v) : formatoNatural(alvo);
      aviso = `\n🎚 ${AJUSTES[p.ajuste].nome[0].toUpperCase()}${AJUSTES[p.ajuste].nome.slice(1)}: ${base && base !== alvo ? `de ${base} para ` : ''}${alvo}`;
      p = { ...p, modo, busca: alvo };
    }
    // "Dimitri Vegas e Like Mike" é uma dupla, não dois artistas.
    if (p.artistas?.length === 2 && this.similares?.artistaExato) {
      const dupla = await this.similares.artistaExato(p.artistas.join(' & ')).catch(() => null);
      if (dupla) p = { ...p, busca: dupla, artistas: [dupla] };
    }
    if (p.musica) {
      const artista = await this.similares?.artistaDaMusica(p.musica);
      if (!artista) {
        this.memoria.registrarFalha(texto, 'não conheço a música');
        return { erro: `Não encontrei a música "${p.busca}". Tente com o nome do artista junto.` };
      }
      p = { ...p, busca: artista, artistas: [artista] };
    }
    if (p.videoId) {
      const v = await this.youtube.porId(p.videoId);
      return v ? { p, candidatos: [v], nota: '' } : { erro: 'Esse vídeo não pode tocar fora do YouTube. Tente outro.' };
    }
    if (p.playlistId) {
      const lista = await this.youtube.playlist(p.playlistId);
      if (!lista) return { erro: 'Não consegui abrir essa playlist. Ela precisa ser pública ou não listada; os "mixes" automáticos do YouTube também não abrem.' };
      const videos = lista.videos.filter((v) => !this.memoria.videoRejeitado(v.videoId)).map((v) => ({ ...v, formato: 'faixas' }));
      if (!videos.length) return { erro: `Nenhuma música de "${lista.titulo}" pode tocar fora do YouTube.` };
      const fora = lista.total - videos.length;
      const tempo = formatarTempo(videos.reduce((s, v) => s + v.segundos, 0));
      return { p, candidatos: p.embaralhar ? embaralhar(videos) : videos, nota: `\n💿 ${lista.titulo}: ${videos.length} ${videos.length === 1 ? 'música' : 'músicas'}, ${tempo}${p.embaralhar ? ', em ordem aleatória' : ''}${fora > 0 ? ` (${fora} ${fora === 1 ? 'ficou' : 'ficaram'} de fora)` : ''}` };
    }
    if (p.canalId) return this.#prepararCanal(p);
    const achado = await this.#buscar(p);
    const { videos } = achado;
    const nota = `${aviso}${p.letra ? '\n🔎 Encontrei pelo trecho da letra.' : ''}${achado.nota ?? ''}`;
    if (!videos.length) {
      this.memoria.registrarFalha(texto, 'não achei');
      return { erro: `Não achei nada para "${p.busca}". Tente outro estilo.` };
    }
    if (p.letra) videos.sort((a, b) => VERSAO.test(a.titulo) - VERSAO.test(b.titulo)); // a original primeiro
    if (p.modo === 'faixa') return { p, candidatos: videos, nota };
    const naFila = e.atual ? [e.atual, ...e.fila].map((v) => v.videoId) : [];
    const jaTocados = new Set([...e.historico, ...naFila]);
    const ineditos = videos.filter((v) => !jaTocados.has(v.videoId));
    const validos = ineditos.length ? ineditos : videos;
    const base = p.embaralhar ? embaralhar(validos) : validos;
    // Com duração, os que melhor completam o tempo pedido vêm primeiro.
    const primeiros = p.minutos ? escolher(base, { minutos: p.minutos }) : [];
    return { p, candidatos: [...primeiros, ...base.filter((v) => !primeiros.includes(v))], nota };
  }

  /** Link de artista: as músicas do canal dele, embaralhadas. */
  async #prepararCanal(p) {
    const canal = await this.youtube.canal(p.canalId);
    if (!canal) return { erro: 'Não encontrei esse artista no YouTube. Confira o link ou mande o nome dele.' };
    const { nome } = canal;
    let videos = canal.videos.filter((v) => !this.memoria.videoRejeitado(v.videoId));
    if (videos.length < MIN_DO_CANAL) {
      try {
        const achados = (await this.#buscar({ busca: nome, modo: 'faixas' })).videos;
        videos = [...videos, ...achados.filter((a) => !videos.some((v) => v.videoId === a.videoId))];
      } catch (erro) {
        if (!videos.length) throw erro;
      }
    }
    if (!videos.length) return { erro: `Não achei músicas de "${nome}" que possam tocar fora do YouTube.` };
    const tempo = formatarTempo(videos.reduce((s, v) => s + v.segundos, 0));
    return {
      p, candidatos: embaralhar(videos).map((v) => ({ ...v, origem: nome, formato: 'faixas' })),
      nota: `\n🔀 ${nome}: ${videos.length} ${videos.length === 1 ? 'música' : 'músicas'}, ${tempo}, em ordem aleatória`,
    };
  }

  /** Põe o plano para tocar: 'agora', em 'seguida' ou no 'fim' da fila. */
  #aplicar({ p, candidatos, nota }, quando, quantidade = 1) {
    const e = this.estado;
    const [primeiro, ...resto] = candidatos;
    const lista = p.playlistId || p.canalId || p.lista; // toca inteira
    const sozinho = p.videoId || lista || p.modo === 'faixa' || p.quantidade;
    const agora = quando === 'agora' || !e.atual;
    let itens = lista ? candidatos.map((v) => ({ ...v, manual: true })) : p.quantidade ? candidatos.slice(0, p.quantidade) : [primeiro];
    if (p.minutos && !sozinho) {
      const falta = p.minutos - primeiro.segundos / 60;
      if (falta > p.minutos * 0.1) itens.push(...escolher(resto, { minutos: falta }));
    } else if (!sozinho) itens = candidatos.slice(0, agora ? QUANTIDADE[p.modo] : quantidade);
    itens = itens.map((v) => ({ ...v, uid: randomUUID() }));
    this.errosSeguidos = 0;

    if (!agora) {
      if (e.fila.length + itens.length > MAX_FILA) return `A fila está cheia: cabem ${MAX_FILA} itens. Espere um pouco ou mande "limpa a fila".`;
      itens = itens.map((v) => ({ ...v, manual: true, ...(quando === 'seguida' && { seguida: true }) }));
      // Vários "em seguida" tocam na ordem em que foram pedidos.
      const fimDosSeguintes = e.fila.findIndex((v) => !v.seguida);
      // "Na fila" é depois do que as pessoas pediram e antes do que o DJ escolheu sozinho.
      const posicao = quando === 'fim' ? e.fila.findLastIndex((v) => v.manual) + 1 : fimDosSeguintes < 0 ? e.fila.length : fimDosSeguintes;
      e.fila.splice(posicao, 0, ...itens);
      this.#mudou();
      const titulo = quando === 'seguida' ? '✅ Vai tocar depois da atual' : `📥 Na fila, ${posicao + 1}ª a tocar`;
      const pausado = e.tocando ? '' : '\n\n⏸ O som está pausado. Mande /continuar, ou /pular para ir à próxima.';
      return `${titulo}:\n${itens.slice(0, MAX_LISTADOS).map((v) => this.#descrever(v)).join('\n')}${itens.length > MAX_LISTADOS ? `\n… e mais ${itens.length - MAX_LISTADOS}` : ''}${nota}${pausado}`;
    }
    // Uma música, link ou lista só passa na frente. Um novo estilo troca o que o DJ escolheu, mas não o que as pessoas puseram.
    const fora = (lista) => (v) => !lista.some((x) => x.videoId === v.videoId); // a mesma música não toca duas vezes
    const mantidos = sozinho ? e.fila.filter(fora(itens)) : e.fila.filter((v) => v.manual).filter(fora([itens[0]]));
    if (!sozinho) itens = [itens[0], ...itens.slice(1).filter(fora(mantidos))];
    e.fila = sozinho ? [...itens, ...mantidos] : [itens[0], ...mantidos, ...itens.slice(1)];
    if (!sozinho || !mantidos.length) {
      e.comDuracao = Boolean(p.minutos);
      // Sem duração pedida, segue como rádio: quando a fila acaba, busca mais do mesmo estilo.
      e.radio = !sozinho && !p.minutos ? { busca: p.busca, artistas: p.artistas, modo: p.modo } : null;
    }
    this.#iniciarProximo();
    const total = itens.reduce((s, v) => s + v.segundos, 0);
    const resumo = p.minutos ? `\n⏱ ${formatarTempo(total)} em ${itens.length} ${p.modo === 'faixas' ? 'música(s)' : 'set(s)'}` : e.radio && !sozinho ? '\n📻 Sigo nesse estilo até você parar.' : '';
    const fica = mantidos.length ? `\n📋 A fila continua, com ${mantidos.length} ${mantidos.length === 1 ? 'item' : 'itens'} que já ${mantidos.length === 1 ? 'estava' : 'estavam'} nela.` : '';
    return `▶️ ${this.#descrever(e.atual)}${nota}${resumo}${fica}${this.#avisoPlayer()}`;
  }

  /**
   * Como pedir(), mas não interrompe o que toca: devolve { texto, sugestao? | confirmacao? } para a pessoa decidir.
   * Sem controle (admins do grupo que não são o dono), só pede, consulta e põe na fila.
   */
  async pedirComPrevia(texto, { controle = true } = {}) {
    const resposta = await this.#emOrdem(async () => {
      try {
        return await this.#processar(await this.#entender(texto), texto, controle);
      } catch (e) {
        console.error('[dj]', e.message);
        return { texto: `⚠️ ${mensagemPublica(e)}` };
      }
    });
    if (!resposta.procurar) return resposta;
    // Leva alguns segundos: fora da cadeia, "pular" e o fim da música não precisam esperar.
    try {
      return await resposta.procurar();
    } catch (e) {
      console.error('[dj]', e.message);
      return { texto: `⚠️ ${mensagemPublica(e)}` };
    }
  }

  async #processar(p, texto, controle) {
    if (!controle && SO_DONO.has(p.acao)) return { texto: '🔒 Só o dono do DJ pode fazer isso.' };
    if (p.acao === 'desconhecida') return this.#tirarDuvida(p, texto);
    // O mesmo trecho pode estar em mais de uma música: mostra antes de tocar.
    if (p.letra && !p.quando) p = { ...p, quando: 'previa' };
    // Consultar não conta como pedido: "não era isso" continua valendo para o anterior.
    if (p.acao === 'sugestoes') return { procurar: () => this.#listarSugestoes(texto) };
    if (p.acao === 'completar') {
      return { procurar: async () => {
        const achadas = await this.#combinaComFila(SUGERIR);
        return this.#emOrdem(() => ({ texto: this.#responderCompletar(achadas) }));
      } };
    }
    if (p.acao === 'misturar') {
      return { procurar: async () => {
        // Sem resposta a tempo, a mistura sai com a estimativa.
        await this.analise?.analisar(this.estado.fila.slice(0, ANALISAR_ATE), artistaDe, { prazo: PRAZO_ANALISE_MS }).catch((erro) => console.warn(`[análise] ${erro.message}`));
        return this.#emOrdem(async () => ({ texto: await this.#lembrando(texto, () => this.#misturar(), true) }));
      } };
    }
    if (p.acao === 'fila' || p.acao === 'agora') return { texto: await this.#executar(p, texto) };
    const imediato = !this.estado.atual || p.quando === 'seguida' || (p.quando === 'agora' && controle);
    if (p.acao !== 'tocar' || (imediato && p.quando !== 'previa')) {
      return { texto: p.acao === 'errado' ? await this.#desfazer() : await this.#lembrando(texto, () => this.#executar(p, texto), ['limpar', 'embaralhar', 'porartista'].includes(p.acao)) };
    }
    const plano = await this.#preparar(p, texto);
    return plano.erro ? { texto: plano.erro } : this.#sugerir(plano, texto);
  }

  /** O que toca e o que vem depois. Só consulta: não interfere no "não era isso". */
  verFila(inicio = 0) {
    const { atual, fila, radio, tocando } = this.estado;
    const agora = atual ? `${tocando ? '▶️' : '⏸'} ${this.#descrever(atual)}\n\n` : '';
    if (!fila.length) return `${agora}${radio ? `Fila vazia. Quando acabar, busco mais ${radio.busca}.` : 'A fila está vazia.'}`;
    const linhas = fila.slice(inicio, inicio + MAX_LISTADOS).map((v, i) => `${inicio + i + 1}. ${this.#descrever(v)}`);
    const depois = fila.length - inicio - MAX_LISTADOS;
    if (depois > 0) linhas.push(`… e mais ${depois}`);
    return `${agora}📋 A seguir:\n${linhas.join('\n')}`;
  }

  /** Toca agora um item da fila, e o resto continua na mesma ordem. Devolve { texto }, ou { alerta } se nada mudou. */
  tocarDaFila(uid, { controle = true } = {}) {
    return this.#emOrdem(async () => {
      const e = this.estado;
      if (!controle) return { alerta: 'Só o dono pode escolher o que toca agora.' };
      const item = e.fila.find((v) => v.uid === uid);
      if (!item) return { alerta: 'Essa música não está mais na fila.' };
      return { texto: await this.#lembrando(`escolher na fila: ${item.titulo}`, async () => {
        e.fila = [item, ...e.fila.filter((v) => v !== item)];
        this.errosSeguidos = 0;
        this.#iniciarProximo();
        return `▶️ ${this.#descrever(item)}${this.#avisoPlayer()}`;
      }) };
    });
  }

  /** Guarda como estava antes do pedido, para "não era isso" poder voltar. */
  async #lembrando(texto, fazer, soFila = false) {
    const e = this.estado;
    const antes = e.atual && { atual: e.atual, fila: [...e.fila], radio: e.radio, comDuracao: e.comDuracao, posicao: e.posicao, tocando: e.tocando };
    const resposta = await fazer();
    if (soFila) {
      const { fila, radio, comDuracao } = antes || {};
      this.ultimoPedido = { texto, filaAntes: fila?.length ? { fila, radio, comDuracao } : null };
      return resposta;
    }
    this.ultimoPedido = { texto, antes: antes && e.atual?.uid !== antes.atual.uid ? antes : null };
    return resposta;
  }

  #desfazer() {
    const u = this.ultimoPedido;
    this.ultimoPedido = null;
    if (!u) return 'Me conte de outro jeito o que você quer ouvir.';
    if (u.filaAntes) {
      const e = this.estado;
      const jaFoi = new Set([e.atual, ...e.anteriores].map((v) => v?.uid));
      const antes = u.filaAntes.fila.filter((v) => !jaFoi.has(v.uid));
      // O que entrou na fila depois continua nela.
      Object.assign(e, u.filaAntes, { fila: [...antes, ...e.fila.filter((v) => !antes.some((a) => a.uid === v.uid))] });
      this.#mudou();
      return `↩️ A fila voltou, com ${this.estado.fila.length} ${this.estado.fila.length === 1 ? 'item' : 'itens'}.`;
    }
    this.memoria.registrarFalha(u.texto, 'entendi errado');
    if (!u.antes) return 'Anotei que entendi errado. Me conte de outro jeito o que você quer.';
    Object.assign(this.estado, u.antes, { atual: { ...u.antes.atual, uid: randomUUID() } });
    this.#mudou();
    return `↩️ Desculpe! Voltei para: ${this.#descrever(this.estado.atual)}\nMe conte de outro jeito o que você quer.`;
  }

  #guardar(dados) {
    const id = randomBytes(6).toString('hex');
    this.sugestoes.set(id, dados);
    if (this.sugestoes.size > MAX_SUGESTOES) this.sugestoes.delete(this.sugestoes.keys().next().value);
    return id;
  }

  #sugerir(plano, texto) {
    const dados = { ...plano, texto };
    return this.#mostrarSugestao(this.#guardar(dados), dados);
  }

  /** Nome solto de artista vira sugestão; erro de digitação e o resto viram pergunta. Nunca mexe no som. */
  async #tirarDuvida({ talvez, palpite, rotulo }, texto) {
    if (talvez) {
      const artista = await this.similares?.artistaExato(talvez).catch(() => null);
      if (artista) {
        const plano = await this.#preparar({ acao: 'tocar', modo: 'set', busca: artista }, texto);
        if (!plano.erro) return this.#sugerir(plano, texto);
      }
    }
    if (!palpite && !talvez) return { texto: await this.#executar({ acao: 'desconhecida' }, texto) };
    const confirmar = palpite ?? { acao: 'tocar', modo: 'faixa', busca: talvez };
    return {
      texto: palpite ? `🤔 Você quis dizer "${rotulo}"?` : `🤔 Não tenho certeza. Procuro "${talvez}" no YouTube?`,
      confirmacao: { id: this.#guardar({ confirmar, texto }) },
    };
  }

  /** acao: 'agora', 'seguida', 'fim', 'outra', 'errado', 'sim' ou 'nao'. Devolve uma resposta ou { alerta } se nada mudou. */
  escolherSugestao(id, acao, { controle = true } = {}) {
    return this.#emOrdem(async () => {
      try {
        const plano = this.sugestoes.get(id);
        if (!plano) return { alerta: 'Essa sugestão já foi usada ou expirou. Peça de novo.' };
        if (plano.itens) return this.#porDaLista(id, plano, String(acao));
        if (acao === 'errado' || acao === 'nao') {
          this.sugestoes.delete(id);
          this.memoria.registrarFalha(plano.texto, acao === 'errado' ? 'entendi errado' : 'não entendi');
          return { texto: 'Anotado. Me conte de outro jeito o que você quer ouvir.' };
        }
        if (plano.confirmar) {
          if (acao !== 'sim') return { alerta: 'Opção desconhecida.' };
          this.sugestoes.delete(id);
          return await this.#processar(plano.confirmar, plano.texto, controle);
        }
        if (acao === 'outra') {
          if (plano.candidatos.length < 2) return { alerta: 'Não tenho outra. Tente um pedido diferente.' };
          plano.candidatos.shift();
          return this.#mostrarSugestao(id, plano);
        }
        if (acao !== 'agora' && acao !== 'seguida' && acao !== 'fim') return { alerta: 'Opção desconhecida.' };
        if (acao === 'agora' && !controle && this.estado.atual) return { alerta: 'Só o dono pode trocar o que está tocando. Use "Tocar depois desta".' };
        this.sugestoes.delete(id);
        return { texto: await this.#lembrando(plano.texto, () => this.#aplicar(plano, acao)) };
      } catch (e) {
        console.error('[dj]', e.message);
        return { alerta: mensagemPublica(e) };
      }
    });
  }

  #mostrarSugestao(id, { p, candidatos, nota }) {
    const { videoId, titulo, canal, segundos } = candidatos[0];
    // O começo costuma ser só introdução: a prévia abre um pouco adiante.
    const inicio = Math.floor(Math.min(segundos * 0.25, 900));
    return {
      texto: `🎵 ${titulo} (${formatarTempo(segundos)})\n${canal}${nota}`,
      sugestao: { id, videoId, inicio, link: `https://youtu.be/${videoId}?t=${inicio}`, temOutra: candidatos.length > 1 && !p.videoId && !p.playlistId && !p.canalId },
    };
  }

  /** Volta ao que foi parado (com a fila) ou à última música que chegou ao fim. */
  async #recuperarUltimo() {
    const e = this.estado;
    let u = e.ultimo;
    if (!u && e.historico.length) {
      const v = await this.youtube.porId(e.historico.at(-1));
      if (v) u = { atual: v, fila: [], radio: null, comDuracao: false, posicao: 0 };
    }
    if (!u) return false;
    Object.assign(e, u, { atual: { ...u.atual, uid: randomUUID() }, ultimo: null });
    this.errosSeguidos = 0;
    return true;
  }

  #iniciarProximo() {
    const e = this.estado;
    const anterior = e.atual;
    if (anterior) e.anteriores = [...e.anteriores, anterior].slice(-MAX_ANTERIORES);
    e.atual = e.fila.shift() ?? null;
    e.ultimo = !e.atual && anterior ? { atual: anterior, fila: [], radio: null, comDuracao: false, posicao: 0 } : null;
    e.posicao = 0;
    e.tocando = Boolean(e.atual);
    if (e.atual) e.historico = [...e.historico.filter((id) => id !== e.atual.videoId), e.atual.videoId].slice(-MAX_HISTORICO);
    this.#mudou();
    this.#acionarAgente();
  }

  async #avancar() {
    const e = this.estado;
    if (!e.fila.length && e.radio) {
      try {
        const { videos } = await this.#semPesquisar(e.radio, e.atual) ?? await this.#buscar(e.radio);
        e.fila = escolher(videos.filter((v) => v.videoId !== e.atual?.videoId), { jaTocados: new Set(e.historico), quantidade: (e.radio.artistas ? QUANTIDADE_PARECIDOS : QUANTIDADE)[e.radio.modo ?? 'set'] }).map((v) => ({ ...v, uid: randomUUID() }));
      } catch (erro) {
        this.emit('aviso', `⚠️ ${mensagemPublica(erro)}`);
      }
    }
    // Só quem pediu um tempo ("por 2 horas") quer que o som acabe.
    if (!e.fila.length && e.atual && !e.comDuracao) await this.#garantirProxima();
    this.#iniciarProximo();
  }

  /** O DJ não deixa a pista em silêncio: parecidos, depois o mesmo estilo e, sem busca, algo que já tocou. */
  async #garantirProxima() {
    const e = this.estado;
    const modo = this.#formatoDepoisDe(e.atual);
    try {
      const achado = await this.#acharSemelhantes(e.atual, modo)
        ?? { videos: (await this.#procurar(ESTILO_PADRAO, modo)).filter((v) => v.videoId !== e.atual.videoId), radio: { busca: ESTILO_PADRAO, modo } };
      e.fila = achado.videos.slice(0, QUANTIDADE_PARECIDOS[modo]).map((v) => ({ ...v, uid: randomUUID() }));
      if (e.fila.length) e.radio = achado.radio;
    } catch (erro) {
      this.emit('aviso', `⚠️ ${mensagemPublica(erro)} Enquanto isso, repito o que já tocou.`);
    }
    if (!e.fila.length) {
      const repetir = e.anteriores.filter((v) => v.videoId !== e.atual.videoId && !this.memoria.videoRejeitado(v.videoId)).slice(-5);
      e.fila = (repetir.length ? repetir : [e.atual]).map((v) => ({ ...v, uid: randomUUID(), contado: false }));
    }
  }

  async #acharSemelhantes(v, modo) {
    const artista = await this.#descobrirArtista(v);
    const achado = artista && await this.#seguirArtista(v, artista, modo);
    if (achado) return { ...achado, radio: { busca: artista, artistas: [artista], modo } };
    return this.#buscarMesmoEstilo(v, modo);
  }

  /** Eventos da página. O uid evita que um aviso atrasado pule a faixa errada. */
  eventoPlayer({ tipo, uid, posicao, codigo }) {
    return this.#emOrdem(async () => {
      const e = this.estado;
      if (!e.atual || uid !== e.atual.uid) return;
      if (tipo === 'posicao' && Number.isFinite(posicao) && posicao >= 0) {
        e.posicao = posicao;
        if (posicao > 5) this.errosSeguidos = 0;
        if (!e.atual.contado && posicao >= Math.min(OUVIU_S, e.atual.segundos / 2)) {
          e.atual.contado = true;
          this.memoria.pontuar(e.atual, 1);
        }
        if (posicao > this.retomada.posicao + 90) this.retomada.vezes = 0;
        this.#salvar();
      } else if (tipo === 'fim') {
        await this.#avancar();
      } else if (tipo === 'erro') {
        if (Number.isFinite(posicao) && posicao > 1) e.posicao = posicao;
        this.#registrar(`erro ${Number(codigo)} em ${e.atual.videoId} aos ${Math.round(e.posicao)} s`);
        if (Number(codigo) === ERRO_TRANSMISSAO && this.#retomar()) return;
        if (++this.errosSeguidos >= MAX_ERROS_SEGUIDOS) {
          e.tocando = false; this.#mudou();
          this.emit('aviso', '⚠️ Vários vídeos seguidos falharam. Pausei: confira o player no PC.');
        } else {
          const falhou = e.atual.titulo;
          // Nunca fica mudo por causa de um erro: sem fila, procura algo parecido.
          const resposta = e.fila.length || e.radio ? (await this.#avancar(), e.atual ? `⏭ ${this.#descrever(e.atual)}` : 'A fila acabou.') : await this.#pularParaParecido();
          if (this.errosSeguidos === 1) this.emit('aviso', `⚠️ O YouTube não deixou tocar "${falhou}".\n${resposta}`);
        }
      } else if (tipo === 'bloqueado') {
        this.emit('aviso', '🔇 O navegador bloqueou o início automático. Clique em "Iniciar som" na página do player.');
      }
    });
  }

  /** O YouTube cortou no meio: recarrega do mesmo ponto. Da segunda vez, recarrega a página toda. */
  #retomar() {
    const e = this.estado;
    const r = this.retomada;
    if (r.videoId !== e.atual.videoId) Object.assign(r, { videoId: e.atual.videoId, vezes: 0 });
    if (r.vezes >= MAX_RETOMADAS) return false;
    r.vezes++;
    r.posicao = e.posicao;
    this.#registrar(`retomando (${r.vezes}/${MAX_RETOMADAS})`);
    e.atual = { ...e.atual, uid: randomUUID() };
    if (r.vezes > 1) { this.#salvar(); this.emit('recarregar'); } else this.#mudou();
    return true;
  }

  #registrar(texto) {
    console.warn(`[player] ${texto}`);
    if (this.arquivo) appendFileSync(join(dirname(this.arquivo), 'player.log'), `${new Date().toISOString()} ${texto}\n`, { mode: 0o600 });
  }

  #descrever(v) {
    return `${v.titulo} (${formatarTempo(v.segundos)})`;
  }

  #avisoPlayer() {
    return this.playerConectado ? '' : '\n\n⚠️ O player não está aberto no PC. Rode: npm run player';
  }
}
