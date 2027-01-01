// O repertório do DJ: que estilos existem, a energia de cada um e como ir de um clima a outro.

/** Energia de 1 (para dormir) a 10 (pico da pista). Só na eletrônica trocar de subgênero é o jeito natural de mudar a energia. */
const ENERGIA = {
  ambient: 1, downtempo: 2, 'chill deep house': 3, 'vocal deep house': 4, 'organic house': 4, 'deep house': 4, 'tropical house': 5,
  'melodic house': 5, 'progressive house': 5, minimal: 5, synthwave: 5, garage: 6, 'afro house': 6, 'melodic techno': 5, house: 6, electro: 6,
  'minimal techno': 6, breakbeat: 7, 'acid house': 7, 'tech house': 7, techno: 7, trance: 7, edm: 8, 'progressive trance': 8, 'goa trance': 8,
  'acid techno': 8, dubstep: 8, jungle: 8, 'liquid dnb': 7, dnb: 9, 'drum and bass': 9, 'drum & bass': 9, psytrance: 9, 'hard techno': 9, hardstyle: 10,
};
export const ELETRONICOS = Object.keys(ENERGIA);

const OUTROS = [
  'samba rock', 'bossa nova', 'mpb', 'samba', 'pagode', 'axe', 'forro', 'piseiro', 'sertanejo', 'arrocha', 'brega', 'funk', 'gospel',
  'rock nacional', 'rock classico', 'pop rock', 'hard rock', 'heavy metal', 'metal', 'punk', 'indie', 'rock', 'reggae', 'reggaeton', 'dub', 'salsa',
  'jazz', 'blues', 'soul', 'r&b', 'rnb', 'disco', 'hip hop', 'rap', 'trap', 'pop', 'musica classica',
];
export const ESTILOS = [...ELETRONICOS, ...OUTROS];
export const ehGenero = (t) => ESTILOS.includes(t);

/** "pagode romantico" não é eletrônico; "melodic techno" e nomes de artista seguem como sets de DJ. */
export const ehOutroEstilo = (t) => OUTROS.some((e) => contem(t, e)) && !ELETRONICOS.some((e) => contem(t, e));
/** Na eletrônica o natural é o set mixado; no resto, a música. */
export const formatoNatural = (t) => (ELETRONICOS.some((e) => contem(t ?? '', e)) ? 'set' : 'faixas');
const contem = (t, e) => ` ${t} `.includes(` ${e} `);

// Os degraus por onde o DJ sobe ou desce a energia na eletrônica.
const ESCADA = ['ambient', 'downtempo', 'chill deep house', 'deep house', 'melodic house', 'tech house', 'techno', 'psytrance', 'hard techno', 'hardstyle'];

export const AJUSTES = {
  animado: { nome: 'mais animado', sobe: true, semBase: 'tech house', termo: 'animado' },
  pesado: { nome: 'mais pesado', sobe: true, semBase: 'hard techno', termo: 'pesado' },
  calmo: { nome: 'mais calmo', sobe: false, semBase: 'chill deep house', termo: 'tranquilo' },
  romantico: { nome: 'mais romântico', semBase: 'vocal deep house', termo: 'romantico' },
};

/** O que procurar para deixar o estilo atual mais animado, calmo, pesado ou romântico. */
export function ajustarEstilo(base, ajuste) {
  const a = AJUSTES[ajuste];
  if (!base) return a.semBase;
  const eletronico = ELETRONICOS.find((e) => e === base);
  if (!eletronico) {
    if (ajuste === 'pesado' && /rock|metal|punk/.test(base)) return /metal/.test(base) ? 'death metal' : 'heavy metal';
    // "pagode animado" depois de "pagode romantico": troca o adjetivo em vez de somar.
    const limpo = Object.values(AJUSTES).reduce((t, { termo }) => t.replace(new RegExp(` ?\\b${termo}\\b`), ''), base).trim();
    return `${limpo} ${a.termo}`;
  }
  if (ajuste === 'romantico') return 'vocal deep house';
  const e = ENERGIA[eletronico];
  const degraus = ESCADA.filter((x) => (a.sobe ? ENERGIA[x] > e : ENERGIA[x] < e));
  if (!degraus.length) return eletronico;
  // Dois pontos de energia já se sentem na pista; "pesado" vai direto aos mais fortes.
  const minimo = ajuste === 'pesado' ? Math.max(9, e + 1) : e + 2;
  return a.sobe
    ? degraus.find((x) => ENERGIA[x] >= minimo) ?? degraus.at(-1)
    : degraus.findLast((x) => ENERGIA[x] <= e - 2) ?? degraus[0];
}

const DELICADOS = /romantic|vocal deep|tranquil|mpb|bossa|jazz|blues|soul|gospel|classica|ambient|downtempo|chill/;

/** Efeito que combina com o que vai entrar: nada de sirene em música romântica. */
export function efeitoPara({ uid = '', estilo, origem }) {
  const e = `${origem ?? ''} ${estilo ?? ''}`.toLowerCase();
  if (DELICADOS.test(e)) return 'suave';
  // Alterna conforme a música, para não repetir sempre o mesmo.
  const par = parseInt(uid.slice(0, 2), 16) % 2 === 0;
  return par ? 'subida' : 'scratch';
}
