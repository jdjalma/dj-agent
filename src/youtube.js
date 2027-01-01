import { ehOutroEstilo, formatoNatural } from './estilos.js';
import { estiloDoVideo } from './interpretar.js';

const API = 'https://www.googleapis.com/youtube/v3';
const MAX_PLAYLIST = 200;
const VALIDADE_CACHE_MS = 6 * 3600_000;

export function duracaoIso(iso = '') {
  const m = iso.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

export function tocavel(v, regiao) {
  const restricao = v.contentDetails?.regionRestriction;
  return (
    v.status?.embeddable !== false &&
    v.snippet?.liveBroadcastContent === 'none' &&
    v.contentDetails?.contentRating?.ytRating !== 'ytAgeRestricted' &&
    !restricao?.blocked?.includes(regiao) &&
    (!restricao?.allowed || restricao.allowed.includes(regiao)) &&
    duracaoIso(v.contentDetails?.duration) >= 60
  );
}

const NAO_E_MUSICA = /\b(dj ?set|live ?set|full ?set|podcast|interview|entrevista|tutorial|how to|reaction|react|after ?movie|teaser|trailer|preview|megamix|mixtape|documentary|review|karaoke)\b/i;

/** Deixa só o que parece música avulsa, sem a mesma faixa repetida. */
export function soFaixas(videos) {
  const vistos = new Set();
  return videos.filter((v) => {
    const k = v.titulo.toLowerCase().replace(/[([].*?[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (v.segundos < 120 || v.segundos > 900 || NAO_E_MUSICA.test(v.titulo) || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

const FILTROS = {
  set: { maxResults: '50', videoDuration: 'long' },
  faixas: { maxResults: '50', videoDuration: 'medium', videoCategoryId: '10' },
  faixa: { maxResults: '10' },
};

export function criarYoutube({ chave, regiao = 'BR', fetchImpl = fetch }) {
  const cache = new Map();

  async function chamar(recurso, params) {
    const r = await fetchImpl(`${API}/${recurso}?${new URLSearchParams(params)}`, {
      headers: { 'x-goog-api-key': chave },
      signal: AbortSignal.timeout(15_000),
    }).catch((e) => {
      console.error(`[youtube] ${recurso}: ${e.name}`);
      throw new Error('Não consegui falar com o YouTube. Confira a internet e a YOUTUBE_API_KEY.');
    });
    if (r.ok) return r.json();
    const erro = (await r.json().catch(() => ({}))).error;
    const motivo = erro?.errors?.[0]?.reason ?? '';
    console.error(`[youtube] ${recurso}: HTTP ${r.status} ${motivo} ${erro?.message ?? ''}`);
    if (/quota|rateLimit/i.test(motivo) || r.status === 429) throw new Error('A cota diária de buscas do YouTube acabou. Você ainda pode mandar links.');
    if (r.status === 400 || r.status === 403) throw new Error('O YouTube recusou a chave. Confira YOUTUBE_API_KEY e se a YouTube Data API v3 está ativada.');
    throw Object.assign(new Error('O YouTube não respondeu à busca. Tente de novo.'), { status: r.status });
  }

  async function detalhes(ids) {
    if (!ids.length) return [];
    const { items = [] } = await chamar('videos', { part: 'snippet,contentDetails,status', id: ids.join(',') });
    const porId = new Map(items.map((v) => [v.id, v]));
    return ids.map((id) => porId.get(id)).filter((v) => v && tocavel(v, regiao)).map((v) => ({
      videoId: v.id,
      titulo: v.snippet.title,
      canal: v.snippet.channelTitle,
      segundos: duracaoIso(v.contentDetails.duration),
      estilo: estiloDoVideo({ titulo: v.snippet.title, canal: v.snippet.channelTitle, tags: v.snippet.tags }),
    }));
  }

  return {
    async porId(videoId) {
      return (await detalhes([videoId]))[0];
    },
    /** { titulo, videos, total } na ordem da playlist, ou null se ela não existe ou é privada. */
    async playlist(id) {
      const ids = [];
      let total = 0;
      try {
        for (let pageToken = ''; pageToken !== undefined && ids.length < MAX_PLAYLIST;) {
          const d = await chamar('playlistItems', { part: 'contentDetails', maxResults: '50', playlistId: id, ...(pageToken && { pageToken }) });
          ids.push(...(d.items ?? []).map((i) => i.contentDetails.videoId));
          total = d.pageInfo?.totalResults ?? ids.length;
          pageToken = d.nextPageToken;
        }
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
      const unicos = [...new Set(ids)];
      const lotes = Array.from({ length: Math.ceil(unicos.length / 50) }, (_, i) => unicos.slice(i * 50, i * 50 + 50));
      const [info, ...videos] = await Promise.all([chamar('playlists', { part: 'snippet', id }), ...lotes.map(detalhes)]);
      return { titulo: (info.items?.[0]?.snippet.title ?? 'Playlist').replace(/^Album - /, ''), videos: videos.flat(), total };
    },
    async buscar(busca, modo = 'set') {
      const chaveCache = `${modo}:${busca}`;
      const salvo = cache.get(chaveCache);
      if (salvo && Date.now() - salvo.em < VALIDADE_CACHE_MS) return salvo.videos;
      const { items = [] } = await chamar('search', {
        part: 'id', type: 'video', videoEmbeddable: 'true', regionCode: regiao,
        ...FILTROS[modo],
        // O filtro "medium" só traz de 4 a 20 min: bom para eletrônica, mas esconde a maioria das músicas de 3 min.
        ...(modo === 'faixas' && formatoNatural(busca) === 'faixas' && { videoDuration: 'any' }),
        // Rock, pagode etc. não têm "dj set": o equivalente são as coletâneas.
        q: modo !== 'set' ? busca : ehOutroEstilo(busca) ? `${busca} as melhores mix` : `${busca} dj set`,
      });
      let videos = await detalhes(items.map((i) => i.id.videoId).filter(Boolean));
      if (modo === 'faixas') videos = soFaixas(videos);
      if (modo === 'set') videos = videos.filter((v) => !/\b(how to|tutorial|reaction|react)\b/i.test(v.titulo));
      cache.set(chaveCache, { em: Date.now(), videos });
      return videos;
    },
  };
}
