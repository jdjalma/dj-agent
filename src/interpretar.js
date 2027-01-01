// Transforma texto livre em uma ação: { acao, busca?, minutos?, modo?, valor?, videoId?, quando? }
import { distancia, entenderComando, limparCortesia, palpiteComando } from './comandos.js';
import { ajustarEstilo, ehGenero, ESTILOS, formatoNatural } from './estilos.js';

// quando: 'agora' (interrompe), 'seguida' (logo após a atual) ou 'previa' (só mostra).

const normalizar = (t) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const CLIMAS = [
  [/\b(dormir|sono|meditar|meditacao)\b/, 'ambient'],
  [/\b(relax|relaxar|relaxante|relaxad[oa]|calm[oa]s?|calminh[oa]|tranquil[oa]s?|suave|leve|chill|de boa)\b/, 'chill deep house'],
  [/\b(foco|focar|concentrar|concentracao|trabalhar|trabalho|estudar|estudo|programar|codar)\b/, 'progressive house'],
  [/\b(treinar|treino|academia|correr|corrida|malhar|pesad[oa]s?|porrada|pancadao)\b/, 'hard techno'],
  [/\b(churrasco|praia|piscina|verao|sol)\b/, 'tropical house'],
  [/\b(jantar|romantic[oa]s?|namorar)\b/, 'vocal deep house'],
  [/\b(dirigir|estrada|viajar|viagem)\b/, 'progressive house'],
  [/\b(animad[oa]s?|animar|festa|dancar|dancante|agitad[oa]s?|alegre|balada|pra cima)\b/, 'tech house'],
];
// "algo calmo" é clima; "toca Tranquility Base" e "a música Festa" são nomes.
const ADJETIVOS = [
  [/^(?:animad[oa]s?|agitad[oa]s?|alegres?|rapid[oa]s?|dancantes?|pra cima|enérgic[oa]|energic[oa]|energia)$/, 'animado', 'calmo'],
  [/^(?:calm[oa]s?|calminh[oa]s?|lent[oa]s?|lentinh[oa]s?|tranquil[oa]s?|suaves?|leves?|devagar|relaxantes?|relax|de boa|baixo astral)$/, 'calmo', 'animado'],
  [/^(?:romantic[oa]s?|apaixonad[oa]s?|melos[oa]s?|de amor)$/, 'romantico', null],
  [/^(?:pesad[oa]s?|fortes?|porrada|pancada|hard|agressiv[oa]s?)$/, 'pesado', 'calmo'],
];
const PEDE_CLIMA = /^(?:(?:um|uma|uns|umas) )?(?:algo|coisas?|alguma coisa|som|musicas?|set|negocio|mais|bem)\b|^(?:pra|para) /;

/** Estilo mais citado em um vídeo. O título vale mais que as etiquetas; entre genérico e específico, fica o específico. */
export function estiloDoVideo({ titulo, canal = '', tags = [] }) {
  const fontes = [[titulo, 3], [canal, 1], ...tags.map((t) => [t, 1])].map(([t, peso]) => [normalizar(t).replace(/[-_]/g, ' '), peso]);
  const nota = (e) => fontes.reduce((s, [t, peso]) => s + (new RegExp(`\\b${e}\\b`).test(t) ? peso : 0), 0);
  // "pop" aparece nas etiquetas de quase tudo, então não diz nada.
  const achados = ESTILOS.filter((e) => e !== 'pop').map((e) => [e, nota(e)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([e]) => e);
  // "techno" sempre aparece junto de "melodic techno": fica o específico.
  return achados.find((e) => e !== achados[0] && ` ${e} `.includes(` ${achados[0]} `)) ?? achados[0] ?? null;
}

const APELIDOS = { psy: 'psytrance', progressivo: 'progressive house', 'd&b': 'dnb', 'drum n bass': 'drum and bass', eletronico: 'melodic techno' };
const PALAVRAS_ESTILO = [...new Set(ESTILOS.flatMap((e) => e.split(' ')))].filter((p) => p.length >= 5);

/** "tecno" → "techno". Só corrige se o resultado inteiro for um estilo conhecido. */
function corrigirEstilo(t) {
  if (APELIDOS[t]) return APELIDOS[t];
  if (ESTILOS.includes(t) || t.length < 4) return t;
  const c = t.split(' ').map((p) => (p.length < 4 ? p : PALAVRAS_ESTILO.find((e) => distancia(p, e) <= 1) ?? p)).join(' ');
  return ESTILOS.includes(c) ? c : t;
}

const PADRAO = 'melodic techno';
const TOCAR = '(?:tocar?|toque|bota|coloca|poe)';
const MOMENTOS = [
  [/^(?:previa|preview)(?: (?:de|do|da))?\s+(.+)$/, 'previa'],
  [new RegExp(`^(?:depois|em seguida|a seguir)(?: disso)?,?(?: ${TOCAR})?\\s+(.+)$`), 'seguida'],
  [new RegExp(`^${TOCAR} (.+?),? (?:depois|em seguida|a seguir)$`), 'seguida'],
  [new RegExp(`^${TOCAR} (?:agora|ja)\\s+(.+)$`), 'agora'],
  [new RegExp(`^${TOCAR} (.+?),? agora(?: mesmo)?$`), 'agora'],
];

const NUMEROS = { uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
const QTD = `(\\d+(?:[.,]\\d+)?|${Object.keys(NUMEROS).join('|')})`;
const RE_HORAS = new RegExp(`\\b(?:por |durante |de )?(?:umas |uns )?${QTD} ?(?:horas?|hrs?|h)(?: e (meia)| ?e? ?(\\d{1,2}) ?(?:minutos?|min|m)?)?(?![a-z0-9])`);
const RE_RELOGIO = /\b(?:por |durante )(\d{1,2}):([0-5]\d)\b/;
const RE_ATE = /\bate (?:a |as |o )?(?:(meia ?noite)|(meio ?dia)|(\d{1,2})(?::([0-5]\d)|h([0-5]\d)?| horas)?(?: da (manha|tarde|noite))?)$/;
const SEM_FIM = /\s*\b(?:a noite (?:toda|inteira)|o dia (?:todo|inteiro)|sem parar|direto)$/;
const RE_MINUTOS = /\b(?:por |durante |de )?(?:umas |uns )?(\d+) ?(?:minutos?|mins?)\b/;
const RE_MEIA = /\b(?:por |durante |de )?meia hora\b/;

/** Minutos até um horário: "até meia-noite", "até as 23h". */
function minutosAte(m, agora) {
  let hora = m[1] ? 24 : m[2] ? 12 : Number(m[3]);
  if (hora > 24) return undefined;
  if (hora < 12 && /tarde|noite/.test(m[6] ?? '')) hora += 12;
  const alvo = new Date(agora);
  alvo.setHours(hora, Number(m[4] ?? m[5] ?? 0), 0, 0);
  // Sem dizer manhã ou noite, "até as 10" às 21h é 22h, e não 10h de amanhã.
  if (alvo <= agora && hora < 12 && !m[6]) alvo.setHours(alvo.getHours() + 12);
  if (alvo <= agora) alvo.setDate(alvo.getDate() + 1);
  return (alvo - agora) / 60_000;
}

function extrairDuracao(texto, agora) {
  texto = texto.replace(SEM_FIM, '');
  // "até as 23h" é um horário; conferido antes para não virar 23 horas de música.
  const ate = texto.match(RE_ATE);
  let m = ate ?? texto.match(RE_HORAS);
  let minutos;
  if (ate) minutos = minutosAte(ate, agora);
  else if (!m && (m = texto.match(RE_RELOGIO))) minutos = Number(m[1]) * 60 + Number(m[2]);
  else if (m) {
    const horas = NUMEROS[m[1]] ?? Number(m[1].replace(',', '.'));
    minutos = horas * 60 + (m[2] ? 30 : Number(m[3] ?? 0));
  } else if ((m = texto.match(RE_MEIA))) minutos = 30;
  else if ((m = texto.match(RE_MINUTOS))) minutos = Number(m[1]);
  if (!m) return { resto: texto };
  const resto = (texto.slice(0, m.index) + ' ' + texto.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim().replace(/^d[eoa] /, '');
  return { resto, minutos: limitarMinutos(minutos) };
}

const limitarMinutos = (n) => (Number.isFinite(n) && n > 0 ? Math.min(720, Math.max(5, Math.round(n))) : undefined);

export function extrairVideoId(texto) {
  return texto.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|live\/|embed\/|shorts\/))([\w-]{11})(?![\w-])/)?.[1];
}

/** Álbum ou playlist. Num link de música dentro de uma playlist, vale só a música. */
export function extrairPlaylistId(texto) {
  return texto.match(/youtube\.com\/\S*[?&]list=([\w-]{2,})/)?.[1];
}

/** Página de artista ou canal: '@nome', 'UC…' ou 'user/nome'. */
export function extrairCanal(texto) {
  const [, nome, id, tipo, antigo] = texto.match(/youtube\.com\/(?:@([^\s/?#]+)|(?:channel|browse)\/(UC[\w-]{22})(?![\w-])|(c|user)\/([^\s/?#]+))/) ?? [];
  if (id) return id;
  const bruto = nome ?? antigo;
  if (!bruto) return undefined;
  let limpo = bruto;
  try { limpo = decodeURIComponent(bruto); } catch { /* já veio sem codificação */ }
  return tipo === 'user' ? `user/${limpo}` : `@${limpo}`;
}

const ALEATORIO = '(?:aleatori[oa]s?|aleatoriamente|embaralhad[oa]s?|shuffle)';
const ALEATORIO_NO_FIM = new RegExp(`^(.+?),?(?: (?:no|na|em|de|modo|ordem|forma))* ${ALEATORIO}$`);
const ALEATORIO_NO_COMECO = new RegExp(`^(?:(?:(?:toca|toque|coloca|bota|poe) )?(?:(?:no|em) )?(?:modo |ordem )?${ALEATORIO}|embaralh(?:a|ar|e)),? (?:as )?(.+)$`);

/** "músicas do X no aleatório": o mesmo pedido, em outra ordem. Uma música só não tem o que embaralhar. */
function pedidoAleatorio(texto, de) {
  const sorte = texto.match(new RegExp(`^(?:(?:toca|toque|quero|coloca|bota|poe|manda) )?(?:(?:um|uma|uns|umas|algo|alguma coisa|qualquer) ?)?(musicas?|faixas?|sons?|sets?)? ?${ALEATORIO}$`));
  if (sorte) return { acao: 'tocar', modo: /^(?:musica|faixa)/.test(sorte[1] ?? '') ? 'faixas' : 'set', busca: PADRAO, surpresa: true };
  const fim = texto.match(ALEATORIO_NO_FIM)?.[1];
  const comeco = texto.match(ALEATORIO_NO_COMECO)?.[1];
  // "toca a música Aleatório" é um título.
  if (fim ? /\b(?:a|o) (?:musica|faixa|som)$/.test(fim) : !comeco) return null;
  const p = de(fim ?? (/^(?:toca|toque|adicion)/.test(comeco) ? comeco : `toca ${comeco}`));
  return (p.acao === 'tocar' || p.acao === 'adicionar') && p.modo !== 'faixa' ? { ...p, embaralhar: true } : null;
}

const comQuando = (p, quando) => (p.acao === 'tocar' ? { ...p, quando } : p);

/** "mais animado", "menos pesado", "um techno mais calmo": muda a partir do que toca ou do estilo citado. */
function pedidoRelativo(texto) {
  if (/^(?:(?:isso |isto |aqui |a festa )?(?:ta|esta) (?:muito |meio |bem )?(?:parad[oa]|chat[oa]|devagar|desanimad[oa]|lent[oa]|calm[oa]|mort[oa])(?: demais)?\b.*|anima(?: (?:isso|ai|a festa|a galera))*|mais animacao|da uma (?:animada|acelerada)|levanta a galera|acelera(?: isso)?)$/.test(texto)) return { ajuste: 'animado' };
  if (/^(?:(?:isso |isto |aqui |a festa )?(?:ta|esta) (?:muito |meio |bem )?(?:agitad[oa]|pesad[oa]|rapid[oa]|animad[oa])(?: demais)?|(?:muito |mto )?(?:agitad[oa]|pesad[oa])(?: (?:isso|demais|essa|esse))+|acalma(?: (?:isso|ai|a galera))*|da uma (?:acalmada|maneirada)|desacelera(?: isso)?)$/.test(texto)) return { ajuste: 'calmo' };
  const m = texto.match(/^(?:(?:toca|toque|coloca|bota|poe|quero|queria|manda|solta|deixa)\s+)?(?:(?:um|uma|uns|umas|algo|alguma coisa|coisa|outr[ao]|som|musicas?|set|isso|agora|so|pouco|pouquinho|bem)\s+)*(.*?)\s*(?:um (?:pouco|pouquinho) )?(?:bem |muito )?(mais|menos) (.+)$/);
  if (!m) return null;
  const [, estilo, sinal, adjetivo] = m;
  const regra = ADJETIVOS.find(([re]) => re.test(adjetivo));
  const ajuste = regra && (sinal === 'mais' ? regra[1] : regra[2]);
  if (!ajuste) return null;
  if (!estilo) return { ajuste };
  const base = corrigirEstilo(estilo);
  return ehGenero(base) ? { busca: ajustarEstilo(base, ajuste) } : null;
}

const semPalpite = { acao: 'desconhecida' };
const CONECTA = '(?:parecid[oa]s? (?:com|a)|similar(?:es)? (?:a|ao|com)|semelhantes? (?:a|ao)|(?:n?o |do )?(?:mesmo )?estilo(?: (?:de|do|da))?|n?a (?:linha|pegada|vibe|onda|levada) (?:de|do|da)|que nem|igual(?: a| ao)?|tipo)';

// "aquela que fala X", "qual a música que diz X", "aquela assim: X".
const PEDE_TRECHO = /^(?:(?:tocar?|toque|coloca|bota|poe|quero|adiciona|procura|acha|conhece|sabe|qual(?: e)?|como (?:se )?chama|quem (?:e que )?canta)\s+)*(?:(?:a|o|uma|aquel[ae]|essa|esta)\s+)?(?:(?:musica|som|parte|trecho)\s+)?(?:que (?:fala|diz|canta|comeca)|assim|(?:d|c)?o(?:m o)? trecho|(?:da|com a) letra)(?:\s+(?:assim|isso|com|que))*\s*[:,]?\s+(.+)$/;
const QUEM_CANTA = /^(?:quem (?:e que )?canta|de quem e)\s+(?:a )?(?:musica )?(.+)$/;
const COM_VERBO = /^(tocar?|toque|coloca|bota|poe|quero|adiciona)\s+(?:(?:a |aquela )?musica\s+)?(.+)$/;
// Palavras de frase cantada, que quase não aparecem em nomes de artista ou de estilo.
const DE_FRASE = /\b(?:eu|voce|tu|ele|ela|nos|me|te|se|meus?|minhas?|teus?|tuas?|seus?|suas?|que|nao|ja|quando|mas|foi|vou|vai|sou|por|porque|i|im|you|my|your|we|dont)\b/;
const NAO_E_LETRA = /\b(?:sets?|mix|live|ao vivo|show|musicas?|faixas?|som|volume|fila|melhor(?:es)?|sucessos|classicos|anos \d+|toca|toque|pula)\b/;

/** Reconhece um trecho de letra. A busca do YouTube encontra a música pelo que é cantado. */
function trechoDeLetra(texto, agora) {
  const achou = (busca, quando) => ({ acao: /^adicion/.test(texto) ? 'adicionar' : 'tocar', modo: 'faixa', busca: busca.replace(/["“”]/g, '').trim(), letra: true, ...(quando && { quando }) });
  const palavras = (t) => t.split(' ').length;
  const pergunta = /^(?:qual|quem|como|de quem|conhece|sabe)\b/.test(texto);
  const pedido = texto.match(PEDE_TRECHO)?.[1];
  // "que fala de amor" é um assunto, e não um trecho.
  if (pedido && palavras(pedido) >= 2 && !/^(?:de|do|da|sobre)\b/.test(pedido)) return achou(pedido, pergunta && 'previa');
  const cantada = texto.match(QUEM_CANTA)?.[1];
  if (cantada && palavras(cantada) >= 3) return achou(cantada, 'previa');
  if (pergunta) return null;

  const comVerbo = texto.match(COM_VERBO);
  const trecho = comVerbo?.[2] ?? texto;
  if (palavras(trecho) < (comVerbo ? 5 : 6) || !DE_FRASE.test(trecho) || NAO_E_LETRA.test(trecho) || PEDE_CLIMA.test(trecho)
    || new RegExp(CONECTA).test(trecho) || ESTILOS.some((g) => ` ${trecho} `.includes(` ${g} `)) || extrairDuracao(trecho, agora).minutos
    || /^agora\b|\b(?:agora|depois|em seguida|a seguir)$|^(?:uma?|algo|qualquer) que\b/.test(trecho) || pedidoRelativo(texto)) return null;
  if (comVerbo) return achou(trecho);
  // Sem "toca", pode ser só conversa: mostra o que achou, mas não troca o som.
  return /^(?:isso|aqui|ta|cansei|chega|tira|nao (?:quero|gost|precis|era|foi|e))\b/.test(texto) ? null : achou(trecho, 'previa');
}

/** opcoes.agora: relógio, para "até meia-noite". */
export function interpretarPorRegras(original, { agora = new Date() } = {}) {
  const de = (t) => interpretarPorRegras(t, { agora });
  const bruto = original.trim().replace(/^\/(\w+)(?:@\w+)?/, '$1');
  const inteiro = normalizar(bruto).replace(/[!?.…]+$/, '').replace(/[!?]+ /g, ' ').trim();
  if (!inteiro) return semPalpite;

  const pedeMais = /^(adicion\w*|(?:coloca|poe|bota) na fila)\b/.test(inteiro);
  const videoId = extrairVideoId(bruto);
  const playlistId = !videoId && extrairPlaylistId(bruto);
  const canalId = !videoId && !playlistId && extrairCanal(bruto);
  if (videoId || playlistId || canalId) {
    const quando = MOMENTOS.find(([re]) => re.test(inteiro))?.[1];
    return { acao: pedeMais ? 'adicionar' : 'tocar', ...(videoId ? { videoId } : playlistId ? { playlistId } : { canalId }), ...(quando && { quando }),
      // O canal vem do envio mais novo ao mais antigo, que não é uma ordem para ouvir.
      ...((canalId || (playlistId && /\b(?:aleatori|embaralh|shuffle)/.test(inteiro.replace(/\S*:\/\/\S+/g, '')))) && { embaralhar: true }) };
  }

  if (/https?:\/\//.test(inteiro)) return { acao: 'linkdesconhecido' };

  // Comandos são testados antes e depois de tirar a cortesia: "oi" é ajuda, "oi, pula essa" é pular.
  const comando = entenderComando(inteiro);
  if (comando) return comando;
  const texto = limparCortesia(inteiro);
  const limpo = entenderComando(texto);
  if (limpo) return limpo;
  const aleatorio = pedidoAleatorio(texto, de);
  if (aleatorio) return aleatorio;
  const letra = trechoDeLetra(texto, agora);
  if (letra) return letra;
  if (/^nao\b/.test(texto)) return semPalpite;

  const [momento, quando] = MOMENTOS.map(([re, qd]) => [texto.match(re), qd]).find(([m]) => m) ?? [];
  if (momento) return comQuando(de(`toca ${momento[1]}`), quando);

  // "pule para a próxima que seja X" é um pedido novo, não só um pular.
  const troca = /^(?:pul[ae]r?|passa|passe|troca|troque|muda|mude)\b(?: (?:essa|esse|esta|este|a|o|de))?(?: (?:musica|set|faixa|estilo|som))?(?: (?:para|pra|por|e))?(?: (?:toca|toque|coloca|bota))?(?: (?:a|o|um|uma))?(?: proxim[ao])?(?: (?:musica|set|faixa))?(?: que (?:seja|e))?\s+(?=\S)/;
  if (troca.test(texto)) return comQuando(de(`toca ${texto.replace(troca, '')}`), 'agora');

  const esquecer = texto.match(/^esquec(?:er?|a)(?: (?:o |a )?(.+))?$/);
  if (esquecer) return { acao: 'esquecer', alvo: esquecer[1] ?? '' };

  const acao = pedeMais ? 'adicionar' : 'tocar';
  // "isso é eletrônica, quero um pagode": o pedido é o que vem depois do comentário.
  if (/^(?:isso|ess[ae]|aqui|esta|ta|estou|to|ja|cansei|chega|tira|sai|agora|hoje|a gente|eu)\b/.test(texto)) {
    const pedido = texto.match(/^.+[ ,]((?:toca|toque|quero|queria|coloca|coloque|bota|poe|pula|troca|muda) .+)$/)?.[1];
    const p = pedido && de(pedido);
    if (p && p.acao !== 'desconhecida') return p;
  }
  const comeco = '(?:(?:toca|quero|coloca|bota|poe|manda|adiciona) )?';
  if (new RegExp(`^${comeco}(?:(?:algo|alguma coisa|mais|uma?|outr[ao]|musicas?|som|set) )*(?:parecid[oa]s?(?: com (?:ess[ae]|est[ae]|isso|isto)(?: (?:musica|set|faixa|som))?)?|(?:n?esse|n?esta|n?essa|do mesmo|no mesmo) (?:mesmo )?(?:estilo|vibe|pegada|linha)|dess[ae]s?|desse (?:estilo|tipo)|do mesmo|disso|assim)$`).test(texto)
    && !/^(?:dess[ae]s?|disso|assim)$/.test(texto)) return { acao, modo: 'set', parecidoAtual: true };
  // "toca só uma música": sai dos sets e segue com faixas no mesmo estilo.
  if (/^(?:toca|toque|quero|coloca|bota)? ?(?:so|somente|apenas) (?:(?:uma?|as) )?(?:musicas?|faixas?)(?: (?:avulsas?|normal|normais))?$/.test(texto)) {
    return { acao, modo: 'faixas', parecidoAtual: true, modoFixo: true };
  }
  if (/^(?:(?:toca|toque|coloca|bota|poe|manda|quero) )?(?:qualquer (?:coisa|uma?|musica|som)|o que (?:voce |vc )?quiser|(?:uma )?surpresa|alguma coisa|algo(?: (?:bom|legal|novo))?)$|^(?:me )?surpreend[ae](?: me)?$|^(?:voce|vc) (?:escolhe|decide|que sabe)$/.test(texto)) {
    return { acao, modo: 'set', busca: PADRAO, surpresa: true };
  }
  const relativo = pedidoRelativo(texto);
  if (relativo) return { acao, modo: formatoNatural(relativo.busca), ...relativo };

  // Retomar o que está pausado, e não procurar uma música chamada "novamente".
  const oSom = '(?: (?:a |o |essa |esta |esse |este |mesma |a mesma )?(?:musica|som|set|faixa|pausad[ao]|musica pausada|que (?:estava|tava)(?: tocando| pausad[ao])?))?';
  const deNovo = '(?:novamente|de ?novo|outra vez|de volta)';
  const retomar = [
    `(?:pode |volta a |voltar a |volte a )?(?:tocar?|toque|play)${oSom} ${deNovo}`,
    `(?:pode )?(?:volt(?:a|ar|e)|retom(?:a|ar|e)|continu(?:a|ar|e)|segue|despaus(?:a|ar|e)|solta|play|da play|da o play|tira (?:o|do) pause)(?: (?:a tocar|tocando|com))?${oSom}(?: ${deNovo})?`,
    `(?:pode|volta a|voltar a|volte a) tocar${oSom}`,
  ];
  if (retomar.some((re) => new RegExp(`^${re}$`).test(texto))) return { acao: 'continuar' };
  // Só "toca": retoma se houver algo; senão, começa com o estilo padrão.
  if (new RegExp(`^(?:tocar?|toque)${oSom}(?: agora)?$`).test(texto)) return { acao: 'continuar', senao: { acao: 'tocar', modo: 'set', busca: PADRAO } };

  // Verbos fracos também servem para outras coisas ("quero água"): só valem se o resto for claramente música.
  const verboFraco = /^(?:(?:quero|queria|manda|mete|solta|roda|arruma|(?:toca|coloca|bota|poe) mais)\b)(?: (?:ai|um|uma|uns|umas))*\s+(?=\S)/;
  const fraco = verboFraco.test(texto);
  const verbo = /^(?:(?:me )?(?:tocar?|toque|bota|coloca|poe|play)|adicion\w*)\b(?: (?:na fila|ai|mais))*\s*/;
  const temVerbo = !fraco && verbo.test(texto);
  let { resto, minutos } = extrairDuracao(texto.replace(fraco ? verboFraco : verbo, ''), agora);
  const comum = { ...(minutos && { minutos }) };

  // "3 músicas do X" = exatamente três.
  const contadas = resto.match(new RegExp(`^(\\d{1,2}|${Object.keys(NUMEROS).filter((n) => NUMEROS[n] > 1).join('|')}) (musicas|faixas|sets)\\b(?: d[eoa]s?)?\\s*`));
  const quantidade = contadas ? Math.min(20, NUMEROS[contadas[1]] ?? Number(contadas[1])) : 0;
  if (quantidade) {
    resto = resto.slice(contadas[0].length);
    comum.quantidade = quantidade;
  }

  // "músicas do X" = fila de faixas avulsas; "a música X" = só aquela; sem isso, sets.
  const plural = /^(?:(?:umas?|uns|as|algumas|varias|so|somente|apenas|mais) )*(?:musicas|faixas|tracks)\b(?: (?:d[eoa]s?|com))?(?:\s+|$)|,? (?:so|somente|apenas|em) (?:as )?(?:musicas|faixas)$/;
  const umaParecida = new RegExp(`^(?:uma? |outra )?(?:musica|faixa) (?=${CONECTA} )`);
  const umaDo = /^(?:as?|uma?|alguma|algo|alguma coisa|qualquer uma|qualquer coisa|outra|mais uma) d[eoa]s? (?=\S)/;
  const avulsas = plural.test(resto) || umaParecida.test(resto) || (/^(?:as?|uma?|alguma|qualquer uma|outra|mais uma) d/.test(resto) && umaDo.test(resto)) || contadas?.[2] === 'musicas' || contadas?.[2] === 'faixas';
  // Conferido antes de tirar "músicas": "músicas pra festa" é clima, "a música Festa" não.
  const pedeClima = PEDE_CLIMA.test(resto);
  resto = resto.replace(plural, '').replace(umaParecida, '').replace(umaDo, '').trim();
  // Disse "set", "músicas" ou um tempo? Vale isso. Senão, depende do estilo.
  const pediuSet = /\b(?:sets?|mix|mixtape|coletanea|live set)\b/.test(texto);
  const dito = avulsas || pediuSet ? { formatoDito: true } : {};
  const modoPara = (busca) => (avulsas ? 'faixas' : pediuSet || minutos ? 'set' : formatoNatural(busca));

  const parecido = resto.match(new RegExp(`(?:^|\\s)${CONECTA}\\s+(.+)$`));
  if (parecido && /^(?:(?:um|uma|uns|algo|alguma coisa|outr[ao]|som|set|musica|bem|mais) ?)*$/.test(resto.slice(0, parecido.index))) {
    const musica = parecido[1].match(/^(?:a |uma )?(?:musica|faixa) (.+)$/)?.[1];
    if (musica) return { acao, modo: 'faixas', busca: musica, musica: musica.replace(/ (?:d[eoa]s?|by) /g, ' '), ...comum };
    const artistas = parecido[1].split(/\s*,\s*(?:e |ou )?|\s+(?:e|ou)\s+/)
      .map((a) => corrigirEstilo(a.replace(/^(?:o|a|os|as|do|da|de|com) /, '').trim())).filter(Boolean).slice(0, 3);
    if (artistas.some((a) => /^(?:ess[ae]|est[ae]|isto|isso)\b/.test(a))) return semPalpite;
    if (artistas.length && artistas.every(ehGenero)) return { acao, modo: modoPara(artistas.join(' ')), busca: artistas.join(' '), ...dito, ...comum };
    if (artistas.length) return { acao, modo: modoPara(), busca: artistas.join(' e '), artistas, ...dito, ...comum };
  }

  const genero = ESTILOS.filter((g) => new RegExp(`\\b${g}\\b`).test(resto)).sort((a, b) => b.length - a.length)[0];
  const achouClima = CLIMAS.find(([re]) => re.test(resto));
  const clima = achouClima && (pedeClima || resto.replace(achouClima[0], '').trim() === '') ? achouClima[1] : null;

  const faixa = !avulsas && !clima && resto.match(/^(?:a |uma |aquela |essa |esta )?(?:musica|faixa) (?!eletronica|pra |para )(?:d[eoa] )?(.+)$/);
  if (faixa) return { acao, modo: 'faixa', busca: faixa[1] };
  const lancamento = resto.match(/^a (?:nova|ultima|mais nova|mais recente)(?: musica)? d[eoa] (.+)$/);
  if (lancamento) return { acao, modo: 'faixa', busca: `${lancamento[1]} nova musica` };

  resto = resto
    .replace(/^(?:um|uma|uns|umas|o|a|algo|alguma coisa|aquel[ae])\b\s*/, '')
    .replace(/^(?:sets?|mix|som)\b(?: (?:de|do|da))?\s*/, '')
    .replace(/\b(?:musicas? )?eletronicas?\b/, '')
    .replace(/\s+(?:novamente|de ?novo|outra vez)$/, '')
    .trim();
  resto = corrigirEstilo(resto);

  const reconhecido = genero || clima || minutos || avulsas || ESTILOS.includes(resto);
  if (!temVerbo && !reconhecido) return naoEntendi(texto, resto);
  // "toca Sequence do Major7": título e artista, sem falar em set.
  const tituloEArtista = temVerbo && !avulsas && !genero && !clima && !minutos
    && /^\S.* d[oa] \S/.test(resto) && !/\b(?:melhor(?:es)?|set|show|live|ao vivo|classicos|sucessos)\b/.test(resto) && !/\b(?:set|mix|som)\b/.test(texto);
  if (tituloEArtista) return { acao, modo: 'faixa', busca: resto };
  // Com clima, o texto em português atrapalha a busca; com gênero ou artista, ajuda.
  const busca = clima ? genero ?? clima : resto || PADRAO;
  return { acao, modo: modoPara(busca), busca, ...dito, ...comum };
}

/** Sem certeza: deixa pistas para perguntar à pessoa. */
function naoEntendi(texto, resto) {
  const palpite = palpiteComando(texto);
  const pergunta = /^(?:qual|quais|quem|como|quando|onde|por ?que|o? ?que|nao|quanto|sera)\b/.test(texto);
  const talvez = !pergunta && resto.split(' ').length <= 6 && resto.length >= 2 ? resto : null;
  return { acao: 'desconhecida', ...palpite, ...(talvez && { talvez }) };
}

const ESQUEMA = {
  type: 'object',
  properties: {
    acao: { type: 'string', enum: ['tocar', 'adicionar', 'pular', 'pausar', 'continuar', 'parar', 'fila', 'agora', 'desconhecida'] },
    modo: { type: 'string', enum: ['set', 'faixas', 'faixa'] },
    busca: { type: 'string' },
    minutos: { type: 'integer' },
  },
  required: ['acao', 'modo', 'busca', 'minutos'],
};

const INSTRUCAO = `Você é um DJ de música eletrônica. Converta o pedido em JSON.
"busca": termos curtos para achar no YouTube (subgênero, artista ou clima traduzido para um subgênero em inglês), sem duração.
"modo": "set" para sets longos, "faixas" se pedir várias músicas avulsas ou "faixa" para uma música específica.
"minutos": duração pedida, ou 0 se não foi dita. "acao": "adicionar" só se pedir para pôr na fila.`;

export function criarInterprete({ ollamaModel, ollamaUrl, fetchImpl = fetch } = {}) {
  return async function interpretar(texto) {
    const regras = interpretarPorRegras(texto);
    const precisaIa = regras.acao === 'desconhecida' || (regras.modo && !regras.letra && !regras.artistas && !regras.musica && !regras.parecidoAtual);
    if (!ollamaModel || !precisaIa) return regras;
    try {
      const r = await fetchImpl(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model: ollamaModel, stream: false, think: false, format: ESQUEMA, options: { temperature: 0 },
          messages: [{ role: 'system', content: INSTRUCAO }, { role: 'user', content: texto.slice(0, 500) }],
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = JSON.parse((await r.json()).message.content);
      if (!ESQUEMA.properties.acao.enum.includes(d.acao)) return regras;
      if (d.acao !== 'tocar' && d.acao !== 'adicionar') return { acao: d.acao };
      const busca = String(d.busca ?? '').trim().slice(0, 100) || regras.busca || PADRAO;
      const minutos = regras.minutos ?? limitarMinutos(Number(d.minutos));
      return { acao: d.acao, modo: regras.formatoDito ? regras.modo : ['faixa', 'faixas'].includes(d.modo) ? d.modo : minutos ? 'set' : formatoNatural(busca), busca, ...(regras.formatoDito && { formatoDito: true }), ...(minutos && { minutos }), ...(regras.quando && { quando: regras.quando }), ...(regras.embaralhar && { embaralhar: true }) };
    } catch (e) {
      console.warn(`[ia] Ollama indisponível, usando regras: ${e.message}`);
      return regras;
    }
  };
}
