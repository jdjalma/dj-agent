// O ouvido do DJ: que andamento, energia e clima cada música tem, em que ordem contam uma história e como ir de uma a outra.
import { ENERGIA, ESTILOS } from './estilos.js';
import { estiloDoVideo } from './interpretar.js';
import { separar } from './memoria.js';

/** estilo: [BPM típico, brilho de 0 (sombrio) a 1 (alegre), família, energia (a da eletrônica está em estilos.js)] */
const TIPICO = {
  ambient: [80, 0.45, 'delicada'], downtempo: [95, 0.45, 'delicada'], 'chill deep house': [115, 0.5, 'eletronica'], 'vocal deep house': [120, 0.6, 'eletronica'],
  'organic house': [118, 0.5, 'eletronica'], 'deep house': [121, 0.5, 'eletronica'], 'tropical house': [110, 0.8, 'eletronica'], 'melodic house': [122, 0.5, 'eletronica'],
  'progressive house': [124, 0.5, 'eletronica'], minimal: [126, 0.35, 'eletronica'], synthwave: [105, 0.5, 'eletronica'], garage: [132, 0.6, 'eletronica'],
  'afro house': [121, 0.6, 'eletronica'], 'melodic techno': [123, 0.35, 'eletronica'], house: [124, 0.7, 'eletronica'], electro: [126, 0.5, 'eletronica'],
  'minimal techno': [128, 0.3, 'eletronica'], breakbeat: [130, 0.5, 'eletronica'], 'acid house': [125, 0.5, 'eletronica'], 'tech house': [127, 0.6, 'eletronica'],
  techno: [134, 0.25, 'eletronica'], trance: [138, 0.6, 'eletronica'], edm: [128, 0.8, 'eletronica'], 'progressive trance': [136, 0.5, 'eletronica'],
  'goa trance': [144, 0.5, 'eletronica'], 'acid techno': [140, 0.25, 'eletronica'], dubstep: [140, 0.25, 'eletronica'], jungle: [165, 0.45, 'eletronica'],
  'liquid dnb': [174, 0.6, 'eletronica'], dnb: [174, 0.4, 'eletronica'], 'drum and bass': [174, 0.4, 'eletronica'], 'drum & bass': [174, 0.4, 'eletronica'],
  psytrance: [143, 0.45, 'eletronica'], 'hard techno': [150, 0.2, 'eletronica'], hardstyle: [152, 0.5, 'eletronica'],
  'samba rock': [110, 0.8, 'brasil', 6], 'bossa nova': [125, 0.6, 'delicada', 2], mpb: [95, 0.5, 'delicada', 3], samba: [100, 0.85, 'brasil', 6], pagode: [90, 0.75, 'brasil', 5],
  axe: [135, 0.95, 'brasil', 8], forro: [110, 0.8, 'brasil', 6], piseiro: [115, 0.85, 'brasil', 7], sertanejo: [125, 0.55, 'brasil', 5], arrocha: [85, 0.45, 'brasil', 4],
  brega: [110, 0.6, 'brasil', 5], funk: [130, 0.7, 'urbana', 8], gospel: [80, 0.6, 'delicada', 4], 'rock nacional': [125, 0.5, 'rock', 6], 'rock classico': [120, 0.55, 'rock', 6],
  'pop rock': [118, 0.65, 'rock', 6], 'hard rock': [125, 0.45, 'rock', 8], 'heavy metal': [140, 0.2, 'rock', 9], metal: [140, 0.15, 'rock', 9], punk: [170, 0.5, 'rock', 9],
  indie: [118, 0.5, 'rock', 5], rock: [122, 0.5, 'rock', 7], reggae: [78, 0.75, 'jamaica', 4], reggaeton: [94, 0.75, 'urbana', 7], dub: [72, 0.4, 'jamaica', 3],
  salsa: [95, 0.9, 'brasil', 7], jazz: [115, 0.5, 'delicada', 3], blues: [90, 0.35, 'delicada', 3], soul: [98, 0.6, 'urbana', 4], 'r&b': [90, 0.5, 'urbana', 4], rnb: [90, 0.5, 'urbana', 4],
  disco: [118, 0.95, 'urbana', 7], 'hip hop': [92, 0.45, 'urbana', 5], rap: [90, 0.4, 'urbana', 6], trap: [140, 0.3, 'urbana', 6], pop: [115, 0.7, 'urbana', 6], 'musica classica': [90, 0.45, 'delicada', 2],
};
const CALMAS = /\b(?:acustic[oa]|acoustic|unplugged|romantic[oa]s?|tranquil[oa]s?|piano|ballad|balada romantica|lofi|chill)\b/;
const FORTES = /\b(?:remix|festa|rave|hard|pesad[oa]s?|animad[oa]s?|peak time|extended)\b/;
const entre = (min, x, max) => Math.min(max, Math.max(min, x));
const citado = (t) => ESTILOS.filter((e) => ` ${t} `.includes(` ${e} `)).sort((a, b) => b.length - a.length)[0];

/** { bpm, estimado, energia, brilho, familia, estilo, clima } do que se sabe da música. `dados` pode faltar: { bpm, ganho, estilo } da análise, e
 * `ensinado` e `doArtista`, os BPMs que a pessoa ensinou para a música e para outras do mesmo artista. */
export function perfil(v, dados) {
  const pedido = String(v.origem ?? '').toLowerCase();
  const doVideo = v.estilo === undefined ? estiloDoVideo(v) : v.estilo;
  const estilo = [doVideo, citado(pedido), dados?.estilo].find((e) => Object.hasOwn(TIPICO, e ?? '')) ?? null;
  const [tipico, brilho, familia, base = ENERGIA[estilo]] = TIPICO[estilo] ?? [null, 0.5, 'outra', 5];
  const texto = separar(`${v.titulo} ${pedido}`);
  const noTitulo = Number(String(v.titulo).match(/\b(\d{2,3}) ?bpm\b/i)?.[1]) || null;
  let bpm = [noTitulo, dados?.bpm].find((b) => b >= 50 && b <= 220) ?? null;
  const ensinado = dados?.ensinado ?? null;
  const estimado = !bpm && !ensinado;
  // Medidores contam metade ou o dobro com frequência: vale o que faz sentido para o estilo.
  if (bpm && tipico) bpm = [bpm, bpm * 2, bpm / 2].sort((a, b) => Math.abs(Math.log(a / tipico)) - Math.abs(Math.log(b / tipico)))[0];
  bpm = ensinado ?? bpm ?? dados?.doArtista ?? null;
  let energia = base;
  if (bpm) energia += tipico ? entre(-1.5, (bpm / tipico - 1) * 6, 1.5) : entre(-2, (bpm - 115) / 25, 2);
  if (Number.isFinite(dados?.ganho) && dados.ganho < 0) energia += entre(-1.5, (dados.ganho + 10) / 2, 1); // gravações densas soam mais fortes
  if (CALMAS.test(texto)) energia -= 2;
  if (FORTES.test(texto)) energia += 1;
  energia = entre(1, energia, 10);
  // Fora da eletrônica e do rock pesado, acima disso quase sempre é o dobro do que se dança.
  if (!ensinado && !(estimado && dados?.doArtista) && bpm > 165 && familia !== 'eletronica' && !['punk', 'metal', 'heavy metal'].includes(estilo)) bpm /= 2;
  const clima = energia <= 3.5 ? (brilho < 0.45 ? 'introspectivo' : 'calmo') : energia <= 5.5 ? (brilho < 0.45 ? 'hipnótico' : 'leve')
    : energia <= 7.5 ? (brilho < 0.55 ? 'envolvente' : 'alegre') : brilho < 0.55 ? 'intenso' : 'festivo';
  return { bpm: bpm ?? tipico, estimado, energia, brilho, familia, estilo, clima };
}

/**
 * Quanto o andamento muda, em oitavas. 70 e 140 BPM casam, porque um é o dobro do outro, mas só
 * entre músicas de força parecida: uma leve de 78 no meio de duas fortes de 150 derruba a pista.
 */
export function distanciaBpm(a, b) {
  if (!a?.bpm || !b?.bpm) return 0.1;
  const d = Math.log2(b.bpm / a.bpm);
  const dobro = 0.04 + 0.05 * Math.abs(a.energia - b.energia);
  return Math.min(Math.abs(d), Math.abs(d - 1) + dobro, Math.abs(d + 1) + dobro);
}

const ONDA = 40; // de quantas em quantas músicas a noite sobe e respira
const FASES = [['abertura', 0.2, 0.1, 0.3], ['subida', 0.6, 0.3, 0.8], ['pico', 0.85, 0.95, 1], ['respiro', 1, 0.5, 0.35]];

/** Um lugar por música: { momento, altura, surpresa }. Filas longas têm várias ondas, cada uma com seu pico. */
function desenharArco(n, jaQuente) {
  const ondas = Math.max(1, Math.round(n / ONDA));
  return Array.from({ length: n }, (_, i) => {
    const onda = Math.floor((i * ondas) / n);
    const ini = Math.ceil((onda * n) / ondas);
    const tamanho = Math.ceil(((onda + 1) * n) / ondas) - ini;
    let u = (i - ini + 0.5) / tamanho;
    // Com a pista já quente, ou depois da primeira onda, não se volta para a abertura.
    if (onda || jaQuente) u = 0.2 + u * 0.8;
    const f = FASES.findIndex(([, fim]) => u <= fim);
    const [momento, fim, de, ate] = FASES[f];
    const p = (u - (FASES[f - 1]?.[1] ?? 0)) / (fim - (FASES[f - 1]?.[1] ?? 0));
    const ultima = onda === ondas - 1 && momento === 'respiro';
    // A surpresa vem no meio da subida: outro estilo, no mesmo andamento.
    return { momento: ultima ? 'despedida' : momento, altura: (ultima ? 0.4 - 0.3 * p : de + (ate - de) * p), surpresa: tamanho >= 6 && i - ini === Math.floor(tamanho * 0.45) };
  });
}

const SALTO = 0.1; // em oitavas, cerca de 7%: a partir daí a quebra de andamento é evidente

/** Quanto incomoda passar de uma música à outra. */
function atrito(a, b, surpresa) {
  // O andamento manda: uma quebra de BPM se ouve mais que uma troca de estilo.
  const d = distanciaBpm(a.p, b.p);
  let custo = d / 0.03 + (d > SALTO ? 4 : 0);
  custo += Math.abs(a.p.brilho - b.p.brilho) * 2 + Math.max(0, Math.abs(a.p.energia - b.p.energia) - 2.5);
  if (a.artista === b.artista) custo += 4;
  const mudou = a.p.estilo !== b.p.estilo;
  return custo + (surpresa && d < 0.05 ? (mudou ? -2.5 : 0) : a.p.familia !== b.p.familia ? 1.2 : mudou ? 0.3 : 0);
}

const MAX_CONTAS = 6_000_000; // limita o tempo da montagem em filas enormes

/** Ordena músicas de BPM conhecido ou estimado, seguindo o arco. */
function ordenar(itens, inicio, acaso) {
  const n = itens.length;
  if (!n) return [];
  const energias = itens.map((x) => x.e).sort((a, b) => a - b);
  const arco = desenharArco(n, Boolean(inicio) && inicio.p.energia >= energias[n >> 1]);
  // O lugar mais alto do arco pede a energia da música mais forte da fila, e assim por diante.
  arco.map((a, i) => [a.altura, i]).sort((a, b) => a[0] - b[0]).forEach(([, i], k) => { arco[i].alvo = energias[k]; });
  const custoEm = (set, i, x = set[i]) => {
    const d = Math.abs(x.e - arco[i].alvo);
    const antes = set[i - 1] ?? inicio;
    return 0.6 * d + 0.2 * d * d + (antes ? atrito(antes, x, arco[i].surpresa) : 0); // um pouco fora do lugar passa; muito, não
  };
  const resta = [...itens];
  let set = [];
  for (let i = 0; i < n; i++) {
    let melhor = 0;
    let menor = Infinity;
    for (let j = 0; j < resta.length; j++) {
      const c = custoEm(set, i, resta[j]);
      if (c < menor) { menor = c; melhor = j; }
    }
    set.push(resta.splice(melhor, 1)[0]);
  }
  // A escolha passo a passo deixa as sobras para o fim. Mudar blocos inteiros de lugar, ou virá-los, corrige isso.
  const trecho = (l, de, ate) => { let s = 0; for (let i = de; i <= ate && i < n; i++) s += custoEm(l, i); return s; };
  const total = Math.min(30_000, Math.ceil(MAX_CONTAS / n));
  for (let k = 0; k < total && n > 2; k++) {
    const [a, b, c] = [acaso(), acaso(), acaso()].map((x) => Math.floor(x * (n + 1))).sort((x, y) => x - y);
    if (a === b) continue;
    const novo = acaso() < 0.5
      ? [...set.slice(0, a), ...set.slice(a, b).reverse(), ...set.slice(b)]
      : [...set.slice(0, a), ...set.slice(b, c), ...set.slice(a, b), ...set.slice(c)];
    const piora = trecho(novo, a, c) - trecho(set, a, c);
    // No começo aceita piorar um pouco, para não ficar preso em uma ordem só razoável.
    const calor = 3 * (1 - k / (total * 0.8));
    if (piora <= 0 || (calor > 0 && acaso() < Math.exp(-piora / calor))) set = novo;
  }
  // Quem ficou ali só pelo andamento não ganha troca de pico.
  return set.map((x, i) => ({ ...x, momento: arco[i].momento === 'pico' && x.e < energias[n >> 1] ? 'subida' : arco[i].momento }));
}

/**
 * Monta o set: abre, sobe, chega ao pico e respira, com andamentos que se encaixam e sem repetir artista em seguida.
 * Devolve os itens com o `momento` de cada um. O acaso faz cada mistura sair diferente.
 */
export function montarSet(lista, { perfilDe, artistaDe = () => Symbol('x'), de = null, acaso = Math.random }) {
  const itens = lista.map((v) => { const p = perfilDe(v); return { v, p, artista: artistaDe(v), e: p.energia + (acaso() - 0.5) * 1.2 }; });
  const inicio = de && { p: perfilDe(de), artista: artistaDe(de) };
  const set = ordenar(itens.filter((x) => x.p.bpm), inicio, acaso);
  // Sem BPM nem estilo, a música entra por último, onde o clima combina. Antes disso ela disfarçaria um salto entre as vizinhas.
  for (const x of itens.filter((i) => !i.p.bpm)) {
    const custo = (i) => {
      const perto = [set[i - 1] ?? inicio, set[i]].filter(Boolean);
      const salto = perto.length === 2 ? distanciaBpm(perto[0].p, perto[1].p) * 20 : 0;
      return acaso() + salto + perto.reduce((s, y) => s + Math.abs(y.p.energia - x.p.energia) + (y.artista === x.artista || !y.p.bpm ? 4 : 0), 0) / (perto.length || 1);
    };
    const onde = Array.from({ length: set.length + 1 }, (_, i) => [custo(i), i]).sort((a, b) => a[0] - b[0])[0][1];
    set.splice(onde, 0, { ...x, momento: (set[onde] ?? set[onde - 1])?.momento ?? 'subida' });
  }
  return set.map(({ v, momento }) => ({ ...v, momento }));
}

/** nome: [como mostrar, duração em tempos da música, como a atual some] */
const EFEITOS = {
  suave: ['onda suave', 12, 'suave'], sinos: ['sinos', 12, 'suave'], eco: ['eco', 8, 'eco'], freio: ['freio de disco', 4, 'queda'],
  subida: ['subida com impacto', 16, 'corte'], virada: ['virada de bateria', 8, 'picotar'], bumbo: ['ponte de bumbo', 8, 'corte'], scratch: ['scratch', 4, 'queda'],
  batucada: ['batucada', 8, 'suave'], palmas: ['palmas', 8, 'suave'], sirene: ['sirene dub', 8, 'eco'],
};
// Por família: o que usar para subir a energia e o que usar para manter.
const REPERTORIO = {
  eletronica: [['subida', 'virada', 'bumbo'], ['bumbo', 'eco', 'scratch', 'subida']],
  brasil: [['batucada', 'virada', 'palmas'], ['batucada', 'palmas', 'eco']],
  urbana: [['scratch', 'virada', 'subida'], ['scratch', 'palmas', 'eco']],
  rock: [['virada', 'subida', 'freio'], ['virada', 'freio', 'eco']],
  jamaica: [['sirene', 'virada', 'eco'], ['sirene', 'eco', 'suave']],
  delicada: [['sinos', 'suave', 'eco'], ['suave', 'sinos', 'eco']],
  outra: [['subida', 'virada', 'eco'], ['eco', 'suave', 'palmas']],
};
const MAX_TROCA_S = 7;

/** Como ir de uma música à outra. `recentes` são os últimos efeitos usados, para não repetir. */
export function planejarTroca(sai, entra, { momento, recentes = [], acaso = Math.random } = {}) {
  const salto = sai ? entra.energia - sai.energia : 0;
  const [subir, manter] = REPERTORIO[entra.familia];
  let opcoes;
  if (entra.energia <= 3.5) opcoes = salto <= -3 ? ['freio', 'eco', 'suave'] : ['sinos', 'suave', 'eco'];
  else if (salto <= -2 || momento === 'respiro' || momento === 'despedida') opcoes = ['eco', 'freio', 'suave'];
  else if (salto >= 2 || momento === 'pico') opcoes = subir;
  // O bumbo muda de andamento aos poucos: é ele que costura músicas de velocidades diferentes.
  else if (entra.familia === 'eletronica' && distanciaBpm(sai, entra) > 0.06) opcoes = ['bumbo', 'virada', 'eco'];
  else opcoes = manter;
  const novas = opcoes.filter((o) => !recentes.slice(-2).includes(o));
  const efeito = (novas.length ? novas : opcoes)[Math.floor(acaso() * (novas.length || opcoes.length))];
  const [rotulo, tempos, curva] = EFEITOS[efeito];
  const para = Math.round(entra.bpm ?? sai?.bpm ?? 110);
  const bpm = Math.round(sai?.bpm ?? para);
  // Um número inteiro de tempos, para o efeito cair no andamento da música.
  let duracao = (tempos * 60) / bpm;
  while (duracao > MAX_TROCA_S) duracao /= 2;
  const entrada = entra.energia <= 3.5 ? 2.5 : curva === 'corte' || curva === 'picotar' ? 0.15 : 0.7;
  return { efeito, rotulo, curva, bpm, para, duracao, entrada };
}
