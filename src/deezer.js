import { setTimeout as esperar } from 'node:timers/promises';
import { separar } from './memoria.js';

const API = 'https://api.deezer.com';
const INTERVALO_MS = 110; // o Deezer aceita 50 consultas a cada 5 s
const EDICOES = 4;        // a mesma música sai em vários discos, e nem todos têm o BPM
const MIN_FAS = 300; // evita confundir uma palavra do título com um artista obscuro

const GENEROS = [
  [/samba|pagode/, 'pagode'], [/sertanejo/, 'sertanejo'], [/mpb/, 'mpb'], [/bossa/, 'bossa nova'], [/axe/, 'axe'], [/forro/, 'forro'], [/baile|funk bras/, 'funk'],
  [/gospel|crist/, 'gospel'], [/metal/, 'metal'], [/techno|house/, 'house'], [/trance/, 'trance'], [/dubstep/, 'dubstep'], [/dance/, 'edm'], [/electro/, 'electro'], [/reggaeton/, 'reggaeton'],
  [/reggae/, 'reggae'], [/rap|hip hop/, 'hip hop'], [/r b/, 'r&b'], [/soul/, 'soul'], [/disco/, 'disco'], [/jazz/, 'jazz'], [/blues/, 'blues'], [/classic/, 'musica classica'],
  [/indie|alternativ/, 'indie'], [/rock/, 'rock'], [/pop/, 'pop'],
];

/** Artistas parecidos pela API pública do Deezer, que não exige chave nem cadastro. */
export function criarDeezer({ fetchImpl = fetch, intervalo = INTERVALO_MS } = {}) {
  async function consultar(rota) {
    const r = await fetchImpl(`${API}${rota}`, { signal: AbortSignal.timeout(10_000) });
    const d = await r.json().catch(() => null);
    // O Deezer devolve erros (como excesso de consultas) com HTTP 200.
    if (!r.ok || !d || d.error) throw new Error(`O Deezer não respondeu (${d?.error?.message ?? r.status}).`);
    return d;
  }
  const chamar = async (rota) => (await consultar(rota)).data ?? [];
  let vez = 0;
  /** A análise da fila faz muitas consultas: vão espaçadas, para não passar do limite. */
  async function semPressa(rota) {
    const falta = Math.max(0, vez - Date.now());
    vez = Date.now() + falta + intervalo;
    if (falta) await esperar(falta);
    return consultar(rota);
  }
  // Há perfis homônimos: entre os de nome igual, vale o mais seguido.
  async function encontrar(artista) {
    const achados = await chamar(`/search/artist?limit=10&q=${encodeURIComponent(artista)}`);
    return { achados, igual: achados.filter((a) => separar(a.name) === separar(artista)).sort((a, b) => b.nb_fan - a.nb_fan)[0] };
  }
  return {
    /** Títulos das músicas mais ouvidas do artista. */
    async principais(artista) {
      const { igual } = await encontrar(artista);
      return igual ? (await chamar(`/artist/${igual.id}/top?limit=50`)).map((m) => m.title_short ?? m.title) : [];
    },
    /** Nome oficial, se existir um artista conhecido com exatamente esse nome. */
    async artistaExato(nome) {
      const achados = await chamar(`/search/artist?limit=10&q=${encodeURIComponent(nome)}`);
      const iguais = achados.filter((a) => separar(a.name) === separar(nome) && a.nb_fan >= MIN_FAS);
      return iguais.sort((a, b) => b.nb_fan - a.nb_fan)[0]?.name ?? null;
    },
    async artistaDaMusica(musica) {
      return (await chamar(`/search/track?limit=1&q=${encodeURIComponent(musica)}`))[0]?.artist?.name ?? null;
    },
    /** { bpm, ganho, estilo } de uma música do YouTube, ou null se o Deezer não tem certeza de qual é. */
    async faixa({ artista, titulo, canal = '', comEstilo = false }) {
      const noVideo = ` ${separar(`${titulo} ${canal}`)} `;
      const colado = separar(canal).replaceAll(' ', '');
      const limpo = separar(titulo.replace(/[([].*?[)\]]/g, ' ').replace(/\b(?:official|oficial|video|videoclipe|clipe|audio|lyrics?|hd|4k)\b/gi, ' '));
      const nome = separar(artista);
      const busca = ` ${limpo} `.includes(` ${nome} `) ? limpo : `${nome} ${limpo}`;
      const achadas = (await semPressa(`/search/track?limit=10&q=${encodeURIComponent(busca.slice(0, 150))}`)).data ?? [];
      const ehEla = (m) => {
        const musica = separar(m.title_short ?? m.title);
        const autor = separar(m.artist?.name ?? '');
        if (!musica || !autor || !noVideo.includes(` ${musica} `)) return false;
        // Um remix tem outro andamento: só vale se o vídeo também for um.
        if (/\b(?:remix|mix|sped up|slowed)\b/.test(separar(m.title)) && !/\b(?:remix|mix|sped up|slowed)\b/.test(noVideo)) return false;
        return noVideo.includes(` ${autor} `) || autor === nome || (autor.length >= 5 && colado.startsWith(autor.replaceAll(' ', '')));
      };
      const edicoes = achadas.filter(ehEla).slice(0, EDICOES);
      if (!edicoes.length) return null;
      let ganho = null;
      let bpm = null;
      for (const m of edicoes) {
        const d = await semPressa(`/track/${Number(m.id)}`);
        ganho ??= Number.isFinite(d.gain) && d.gain ? d.gain : null;
        if (d.bpm > 0) { bpm = d.bpm; break; }
      }
      let estilo = null;
      if (comEstilo && edicoes[0].album?.id) {
        const nomes = ((await semPressa(`/album/${Number(edicoes[0].album.id)}`)).genres?.data ?? []).map((g) => separar(g.name));
        estilo = GENEROS.find(([re]) => nomes.some((g) => re.test(g)))?.[1] ?? null;
      }
      return { bpm, ganho, estilo };
    },
    /** [{ nome, peso }], do mais ao menos parecido. Lista vazia se o artista não é conhecido. */
    async similares(artista) {
      const { achados, igual } = await encontrar(artista);
      const escolhido = igual ?? achados[0];
      if (!escolhido) return [];
      const lista = await chamar(`/artist/${escolhido.id}/related?limit=40`);
      return lista.map((a, i) => ({ nome: a.name.replace(/\s*\([^)]*\)$/, ''), peso: 1 - i / lista.length }));
    },
  };
}
