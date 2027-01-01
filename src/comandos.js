// Comandos do dia a dia, do jeito que as pessoas falam. Recebe texto já sem acentos e em minúsculas.

const SAUDACAO = '(?:oi+|ola|opa|eai|e ai|ei|hey|fala(?: ai)?|salve|bom dia|boa tarde|boa noite|dj|mano|cara|galera|pessoal|gente|por favor|pf|pfv|entao)';
const FINAL = /[, ]+(?:por favor|pf|pfv|por gentileza|ai|(?:pra|para) (?:mim|gente|nos|galera|nois)|mano|cara|dj|galera|obrigad[oa]|valeu|vlw|rapidinho|entao)$/;
const COISA = '(?:musica|faixa|set|som|coisa)';

/** Tira cumprimento e cortesia, e troca "dá pra tocar", "bora de" etc. por "toca". */
export function limparCortesia(texto) {
  let t = texto.replace(new RegExp(`^(?:${SAUDACAO}\\b[, !]*)+(?=\\S)`), '');
  for (let antes; antes !== t;) { antes = t; t = t.replace(FINAL, ''); }
  return t
    .replace(/^(?:sera que )?(?:voce |vc |ce )?(?:pode(?:ria)?|consegue|da (?:pra|para)|tem como|quero que (?:voce|vc)|queria que (?:voce|vc))(?: (?:voce|vc))? (?:tocar|toque|colocar|coloque|botar|bote|por|ouvir|escutar|rodar|mandar|soltar)\s+(?=\S)/, 'toca ')
    .replace(/^(?:sera que )?(?:voce |vc )?(?:pode(?:ria)?|consegue|da (?:pra|para)|tem como|quero|queria) (?=(?:par|paus|pul|aument|abaix|baix|diminu|deslig|mut|pass|troc|mud|avanc|limp|esvazi|zer|embaralh|mistur)[a-z]*(?: |$))/, '')
    .replace(/^(?:(?:quero|queria|gostaria de|vamos|vamo|bora|vou|to a fim de|tava querendo) )?(?:ouvir|escutar)\s+(?=\S)/, 'toca ')
    .replace(/^(?:vamos|vamo|bora|partiu|vai)(?: (?:de|com|tocar))\s+(?=\S)/, 'toca ')
    .replace(/^(?:colocar|botar|rodar|bote|coloque|escuta|ouve)\s+(?=\S)/, 'toca ')
    .replace(/^agora (?=(?:uma?|uns|umas|mais|menos|so|toca|bota|coloca|poe|algo) )/, '')
    .trim();
}

const q = (...partes) => new RegExp(`^(?:${partes.join('|')})$`);
const ESSA = '(?:d?ess[ae]|d?est[ae]|isso|disso|aquel[ae])';
const BOM = '(?:boa|bom|top|foda|massa|lind[ao]|otim[ao]|sensacional|demais|incrivel|animal|brab[ao]|perfeit[ao]|dahora|da hora|show)';
const RUIM = '(?:ruim|chat[ao]|pessim[ao]|horrivel|fei[ao]|(?:um )?lixo|(?:uma )?bosta|(?:uma )?merda)';

const TABELA = [
  ['errado', q('nao (?:era|e|foi) (?:isso|ess[ae])(?: (?:que )?(?:eu )?pedi)?', '(?:ta |esta )?errad[oa]', '(?:voce |vc )?entendeu errado', 'nada a ver', 'desfaz(?:er)?', '(?:eu )?nao pedi (?:isso|ess[ae])')],
  ['anterior', q(
    `(?:(?:volta|voltar|volte|toca|coloca|bota)(?: (?:pra|para))? )?(?:a |o )?(?:${COISA} )?(?:anterior|passad[ao]|de antes)`,
    `(?:volta|voltar|volte) (?:uma|(?:pra|para) tras)(?: ${COISA})?`)],
  ['fila', q(
    '(?:(?:mostra|ver|ve|cade|qual e|qual|como (?:esta|ta)) )?(?:a )?(?:fila|lista|playlist)',
    'o que (?:vem|toca|vai tocar|vai vir|tem)(?: (?:agora|depois|a seguir|na fila|em seguida))+', `qual(?: e| vai ser)?(?: a| o)? proxim[ao](?: ${COISA})?`, `(?:quais )?(?:as )?proximas(?: musicas)?`)],
  ['agora', q(
    'agora', 'status',
    `(?:que|qual|q)(?: e)?(?: o)?(?: nome| titulo)?(?: (?:${ESSA}|a|o|da|do))? ?(?:musica|som|set|faixa|dj|artista|banda)(?: (?:e|${ESSA}|que|esta|ta|tocando|rolando|agora|atual|ai))*`,
    `(?:qual|quem) e ${ESSA}(?: ai)?`, `(?:o )?nome d(?:a|essa|esta) (?:musica|faixa)`, `quem (?:e|canta|toca|(?:esta|ta) (?:tocando|cantando))(?: (?:${ESSA}|agora|o dj|o artista|musica))*`,
    '(?:o )?que(?: e que)? (?:esta|ta) (?:tocando|rolando)(?: agora| ai)?')],
  ['pular', q(
    `(?:(?:toca|coloca|bota|poe|manda|vai|passa|pass[ae]r|pul[ae]r?)(?: (?:pra|para))? )?(?:a |o )?proxim[ao](?: ${COISA})?`,
    `(?:pul[ae]r?|pass[ae]r?|troca|trocar|troque|muda|mudar|mude|avanc[ae]r?|skip|next)(?: (?:de|a|o|${ESSA}))?(?: ${COISA})?`,
    `(?:(?:toca|coloca|bota|poe|quero|manda) )?outr[ao](?: ${COISA})?`, `nao quero(?: mais)? ${ESSA}(?: ${COISA})?`, `${ESSA}(?: ${COISA})? nao`,
    `(?:pul[ae]|passa|troca|muda) ${ESSA} (?:porcaria|merda|bosta|porra|droga|chatice|coisa chata)`)],
  ['pausar', q(
    `(?:paus(?:a|ar|e)|pause)(?: (?:a|o|${ESSA}))?(?: ${COISA})?(?: um (?:pouco|pouquinho|minuto|momento|instante))?`, '(?:da|de|dar)(?: um)? paus[ae]', 'silencio', 'quieto',
    '(?:espera|pera|perai|calma|segura)(?: (?:ai|um (?:pouco|pouquinho|minuto|momento|instante)))*')],
  ['parar', q(`(?:par(?:a|ar|e)|stop|deslig(?:a|ar|ue)|encerr(?:a|ar|e)|chega)(?: (?:tudo|ja|de tocar|de musica|(?:a|o|${ESSA}) ?(?:${COISA}|festa|fila|playlist)?))?`)],
  ['curtir', q(
    `(?:eu )?(?:curti|curtir|gostei|amei|adorei|like)(?: (?:muito|demais|pra caramba|${ESSA}(?: aqui)?(?: ${COISA})?|de ${ESSA}))*`,
    `(?:que|${ESSA})(?: ${COISA})?(?: (?:e|ta|esta|ficou))?(?: (?:muito|mto|mt|mais))? ?${BOM}(?: demais)?`, `(?:muito )?(?:top|foda|boa|bom|massa|dahora)(?: demais)?(?: ${ESSA}(?: ${COISA})?)?`)],
  ['naocurtir', q(
    `(?:eu )?(?:nao ?(?:curti|gostei|gosto)|detestei|odiei|odeio|dislike)(?: (?:muito|nada|${ESSA}(?: aqui)?(?: ${COISA})?|de ${ESSA}))*`,
    `(?:que|${ESSA})(?: ${COISA})?(?: (?:e|ta|esta))?(?: (?:muito|mto|mt))? ?${RUIM}(?: demais)?`, `tira (?:isso|${ESSA})(?: ${COISA})?(?: dai)?`, `nao (?:toca|toque)(?: mais)? (?:isso|${ESSA})(?: ${COISA})?`, 'que (?:horror|nojo|saco)', 'credo')],
  ['limpar', q('(?:limp(?:a|ar|e)|esvazi(?:a|ar|e)|zer(?:a|ar|e)|apag(?:a|ar|ue)|remov(?:e|er|a))(?: toda)?(?: (?:a|essa|minha))? (?:fila|lista|playlist)(?: (?:toda|inteira))?', 'limp(?:a|ar)', '(?:tir(?:a|ar|e)|remov(?:e|er|a)|apag(?:a|ar|ue)) (?:tudo|todas?|todas as musicas|as musicas) da (?:fila|lista|playlist)')],
  ['misturar', q(
    '(?:mistur(?:a|ar|e)|mix(?:a|ar|e|agem))(?: (?:tudo|ai|(?:a |essa |minha )?(?:fila|lista|playlist)|(?:as |os )?(?:musicas|itens))(?: (?:toda|da fila))?)?',
    '(?:mont(?:a|ar|e)|faz|fazer|faca) (?:um |o )?set (?:com|da) (?:a |essa |minha )?(?:fila|lista|playlist)')],
  ['embaralhar', q(
    'embaralh(?:a|ar|e)(?: (?:tudo|ai|(?:a |essa |minha )?(?:fila|lista|playlist)|(?:as |os )?(?:musicas|itens))(?: (?:toda|da fila))?)?',
    '(?:(?:toca|tocar|toque|coloca|bota|poe|deixa|liga|ativa)(?: (?:tudo|a fila|as musicas))? )?(?:(?:no|em|o) )?(?:modo |ordem )?(?:aleatori[oa]|shuffle)', '(?:fila|lista|playlist) aleatoria')],
  ['porartista', q('(?:(?:organiz|orden|agrup|restaur|arrum|separ)(?:a|ar|e)|junt(?:a|ar|e)|volt(?:a|ar|e)) (?:a |as |os |essa |minha )?(?:(?:fila|lista|playlist|musicas|itens)(?: da fila)? )?por artistas?', '(?:restaur|organiz|orden|arrum)(?:a|ar|e) (?:a |essa |minha )?(?:fila|lista|playlist)', '(?:(?:fila|lista|playlist) )?por ?artistas?')],
  ['sugestoes', q('(?:(?:me )?(?:da|de|mostra|ver|quero|lista) )?(?:(?:as|umas?|algumas) )?sugest(?:ao|oes)(?: (?:da|de|pra|para)(?: a)? (?:fila|musicas?))?', '(?:me )?(?:sugere|sugira|sugerir|recomenda|recomende)(?: (?:algo|algumas|umas|uma|mais))?(?: musicas?)?', 'o que combina(?: com (?:a|essa|minha) fila)?')],
  ['completar', q('(?:complet|preench|aument|estic)(?:a|ar|e) (?:a |essa |minha )?(?:fila|lista|playlist)', 'completar', '(?:adiciona|coloca|bota|poe) (?:mais )?(?:as )?sugest(?:ao|oes)(?: (?:na|a) fila)?')],
  ['semagente', q('(?:deslig|desativ|par|tir)(?:a|ar|e|ue)(?: com)? (?:o )?(?:agente|piloto automatico)', '(?:sem|agente) (?:agente|desligado)')],
  ['comagente', q('(?:lig|ativ)(?:a|ar|e|ue) (?:o )?(?:agente|piloto automatico)', 'com agente', 'agente ligado')],
  ['agente', q('agente', 'piloto automatico')],
  ['sofaixas', q('(?:(?:toca|toque|quero|coloca|bota|poe) )?(?:so|somente|apenas) (?:as )?(?:musicas|faixas)(?: (?:avulsas|normais))?(?: (?:agora|a partir de agora|daqui (?:pra|para) frente))?', '(?:sem|chega de|nao quero(?: mais)?|para (?:com|de tocar)(?: os)?|nao toca(?: mais)?) sets?')],
  ['sosets', q('(?:(?:toca|toque|quero|coloca|bota|poe) )?(?:so|somente|apenas) (?:os )?sets(?: (?:agora|a partir de agora|daqui (?:pra|para) frente))?')],
  ['formatolivre', q('(?:toca |pode tocar )?(?:musicas e sets|sets e musicas)', 'formato (?:livre|automatico|normal)')],
  ['semefeitos', q('(?:toca |coloca |deixa )?sem (?:os )?efeitos?', '(?:tira|desliga|para com|remove) (?:o|os|esse|esses)? ?efeitos?')],
  ['comefeitos', q('(?:toca |coloca |deixa )?com (?:os )?efeitos?', '(?:liga|volta|ativa|coloca|poe) (?:o|os|com os)? ?efeitos?')],
  ['aprendido', q('(?:o )?(?:que (?:voce |vc )?)?(?:ja )?aprend(?:ido|eu)')],
  ['falhas', q('falhas', '(?:seus )?erros')],
  // Os (?!…) evitam que uma risada comprida trave a análise, tentando todas as divisões possíveis.
  ['conversa', q('(?:(?:valeu|vlw|obrigad[oa]|brigad[oa]|tmj|blz|beleza|ok|okay|certo|isso|isso ai|k{2,}(?!k)|(?:ha)+(?!ha)|rs+|bom dia|boa tarde|boa noite|tudo bem|tudo bom|galera|pessoal|gente|dj|mano|demais)[, ]*)+')],
  ['ajuda', q('ajuda', 'help', 'start', 'oi+', 'ola', 'opa', 'como (?:funciona|(?:eu )?(?:uso|peco)|usa)(?: isso)?', 'o que (?:voce|vc) (?:faz|sabe fazer)', 'comandos')],
];

const QUANTO = '(?: (?:mais )?(?:so )?(um pouco|um pouquinho|um tiquinho|pouco|bastante|muito|bem|mais))?';
const SOBE = '(?:aument(?:a|ar|e)|sobe|subir|suba|levanta)';
const DESCE = '(?:abaix(?:a|ar|e)|baix(?:a|ar|e)|diminu(?:i|ir|a)|desce)';
const NIVEIS = { maximo: 100, talo: 100, metade: 50, meio: 50, minimo: 10, zero: 0, mudo: 0 };

function volume(t) {
  const fixo = t.match(new RegExp(`^(?:(?:coloca|deixa|poe|bota|toca|${SOBE}|${DESCE}) )?(?:(?:o )?(?:volume|vol|som) ?)?(?:(?:no|na|em|pra|para|a|ate|ate o) )?(?:(\\d{1,3}) ?(%|por cento)?|(${Object.keys(NIVEIS).join('|')}))$`));
  // Número solto só vale com "volume", "aumenta" etc.: "toca 24" é um pedido.
  if (fixo && (/\b(?:volume|vol|som)\b/.test(t) || (new RegExp(`^(?:${SOBE}|${DESCE})`).test(t)) || fixo[2])) {
    return { acao: 'volume', valor: Math.min(100, fixo[3] ? NIVEIS[fixo[3]] : Number(fixo[1])) };
  }
  if (/^(?:mut(?:a|ar|e)|mudo|tira o som|sem som)$/.test(t)) return { acao: 'volume', valor: 0 };
  if (/^(?:qual o )?(?:volume|vol)$/.test(t)) return { acao: 'volume', delta: 0 };
  const passo = (m) => (/pouc|pouq|tiq/.test(m ?? '') ? 10 : /bastante|muito|bem/.test(m ?? '') ? 30 : 15);
  for (const [verbo, sinal, adj] of [[SOBE, 1, 'alto'], [DESCE, -1, 'baixo']]) {
    const m = t.match(new RegExp(`^${verbo}(?: (?:mais|o|a|esse|essa|isso))*(?: (?:volume|som|musica))?${QUANTO}$`));
    if (m) return { acao: 'volume', delta: sinal * passo(m[1]) };
    if (sinal > 0 && /^mais (?:volume|som)$/.test(t)) return { acao: 'volume', delta: 15 };
    if (new RegExp(`^(?:um pouco )?mais ${adj}$`).test(t)) return { acao: 'volume', delta: sinal * 15 };
  }
  if (/^(?:o som |o volume |a musica )?(?:(?:ta|esta) )?(?:muito |mto |meio )?alt[oa](?: demais)?$/.test(t)) return { acao: 'volume', delta: -15 };
  if (/^(?:o som |o volume |a musica )?(?:(?:ta|esta) )?(?:muito |mto |meio )?baix[oa](?: demais)?$|^nao (?:to|estou|da pra|consigo) (?:ouvindo|escutando|ouvir|escutar)(?: nada| direito)?$/.test(t)) return { acao: 'volume', delta: 15 };
  return null;
}

/** "essa é 150 bpm". Precisa ser a frase toda: "toca techno 150 bpm" é um pedido. */
function bpm(t) {
  if (/^(?:(?:qual|quantos)(?: e)?(?: o)? )?bpm(?: (?:dessa|desta|da|dela|essa|tem)(?: musica)?(?: tem)?)?$/.test(t)) return { acao: 'bpm' };
  const m = t.match(new RegExp(`^(?:(?:${ESSA}|a|o|ela)(?: ${COISA})? )?(?:(?:e|tem|toca a|ta em|esta em) )?(?:(?:o )?bpm(?: (?:dela|dessa|desta|certo))?(?: e)? (\\d{1,3})|(\\d{1,3}) ?bpm)$`));
  return m ? { acao: 'ensinarbpm', valor: Number(m[1] ?? m[2]) } : null;
}

export function entenderComando(t) {
  const b = bpm(t);
  if (b) return b;
  const v = volume(t);
  if (v) return v;
  const acao = TABELA.find(([, re]) => re.test(t))?.[0];
  return acao ? { acao } : null;
}

/** Distância de edição que conta letras trocadas de lugar como um erro só. */
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const PALAVRAS = ['proxima', 'proximo', 'pular', 'pula', 'pausar', 'pausa', 'continuar', 'continua', 'parar', 'aumentar', 'aumenta', 'abaixar', 'abaixa', 'diminui', 'anterior', 'curti', 'gostei', 'fila', 'outra', 'limpar', 'embaralhar', 'misturar', 'aleatorio'];

/** Comando mais próximo de um texto com erro de digitação. Serve para perguntar, nunca para executar direto. */
export function palpiteComando(t) {
  if (t.length < 4 || t.includes(' ')) return null;
  const perto = PALAVRAS.map((p) => [p, distancia(t, p)]).filter(([p, n]) => n <= (p.length >= 7 ? 2 : 1)).sort((a, b) => a[1] - b[1])[0];
  if (!perto) return null;
  return { palpite: perto[0] === 'continua' || perto[0] === 'continuar' ? { acao: 'continuar' } : entenderComando(perto[0]), rotulo: perto[0] };
}
