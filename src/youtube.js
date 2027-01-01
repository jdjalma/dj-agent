import { gravarJson, lerJson } from './arquivo.js';
import { ehOutroEstilo, formatoNatural } from './estilos.js';
import { estiloDoVideo } from './interpretar.js';

const API = 'https://www.googleapis.com/youtube/v3';
const MAX_PLAYLIST = 200;
const DIA_MS = 24 * 3600_000;
const VALIDADE_CACHE_MS = 7 * DIA_MS;
const VALIDADE_CURTA_MS = DIA_MS;      // lançamentos mudam rápido
const VALIDADE_VAZIA_MS = 3600_000;    // não achou nada: vale tentar de novo logo
const GUARDAR_MS = 30 * DIA_MS;        // sem cota, um resultado antigo é melhor que nenhum
const MAX_CACHE = 200;

const chaveDe = (busca, modo) => `${modo}:${busca.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()}`;
const validade = (chave, { videos }) => (!videos.length ? VALIDADE_VAZIA_MS : /nova musica$/.test(chave) ? VALIDADE_CURTA_MS : VALIDADE_CACHE_MS);

/** A cota diária renova à meia-noite do Pacífico. Devolve a hora local, como "5h". */
export function horaDaRenovacao(agora = new Date()) {
  const la = new Date(agora.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const falta = new Date(la).setHours(24, 0, 0, 0) - la;
  const quando = new Date(Math.round((agora.getTime() + falta) / 60_000) * 60_000);
  return `${quando.getHours()}h${quando.getMinutes() ? String(quando.getMinutes()).padStart(2, '0') : ''}`;
}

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

const NAO_E_MUSICA = /\b(dj ?set|live ?set|full ?set|podcast|interview|entrevista|tutorial|how to|reaction|react|after ?movie|teaser|trailer|preview|megamix|mixtape|documentary|review|karaoke|tour (?:promo|montage|dates))\b/i;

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

// Canais misturam clipes com bastidores: episódios e vídeos cheios de hashtags não são música.
const EXTRA_DE_CANAL = /\b(?:ep|temp)\.\s?\d|\bepis[oó]dio\b|#\w+.*#\w+|\b(?:making of|bastidores|behind the scenes)\b/i;

/** Deixa só os mixes longos. */
const soSets = (videos) => videos.filter((v) => v.segundos > 1200 && !/\b(podcast|interview|entrevista|tutorial|how to|reaction|react|documentary|review)\b/i.test(v.titulo));

const FILTROS = {
  set: { maxResults: '50', videoDuration: 'long' },
  faixas: { maxResults: '50', videoDuration: 'medium', videoCategoryId: '10' },
  faixa: { maxResults: '10' },
};

/** arquivo: onde guardar as buscas, para não gastar cota de novo ao reiniciar. */
export function criarYoutube({ chave, regiao = 'BR', arquivo, fetchImpl = fetch }) {
  const cache = new Map(Object.entries(arquivo ? lerJson(arquivo) : {}).filter(([, v]) => Array.isArray(v?.videos) && Date.now() - v.em < GUARDAR_MS));
  const valido = (k) => { const s = cache.get(k); return s && Date.now() - s.em < validade(k, s) ? s : null; };

  function guardar(k, videos) {
    cache.delete(k); // volta para o fim: os mais antigos saem primeiro
    cache.set(k, { em: Date.now(), videos });
    while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
    if (!arquivo) return;
    try { gravarJson(arquivo, Object.fromEntries(cache)); } catch (e) { console.warn(`[youtube] não guardei a busca: ${e.code}`); }
  }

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
    if (/quota|limit/i.test(motivo) || r.status === 429) {
      const unidade = erro?.details?.find((d) => d.metadata?.quota_unit)?.metadata.quota_unit ?? '';
      // O mesmo código serve para o limite do dia e o de curta duração; a unidade ("1/d/…", "1/min/…") diz qual é.
      const doDia = unidade ? unidade.includes('/d/') : /quotaExceeded|dailyLimit/i.test(motivo);
      console.error(`[youtube] limite ${doDia ? 'diário' : 'de curta duração'} ${unidade}`);
      throw Object.assign(new Error(doDia
        ? `As buscas gratuitas do YouTube acabaram por hoje. Voltam às ${horaDaRenovacao()}. Até lá, mande links ou repita pedidos recentes.`
        : 'Muitas buscas em pouco tempo. Espere um minuto e peça de novo.'), { limite: true });
    }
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
      canalId: v.snippet.channelId,
      segundos: duracaoIso(v.contentDetails.duration),
      estilo: estiloDoVideo({ titulo: v.snippet.title, canal: v.snippet.channelTitle, tags: v.snippet.tags }),
    }));
  }

  /** { ids, total } de uma playlist, ou null se ela não existe ou é privada. */
  async function lerLista(id) {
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
    return { ids: [...new Set(ids)], total };
  }
  const emLotes = async (ids) => (await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => detalhes(ids.slice(i * 50, i * 50 + 50))))).flat();

  return {
    /** Esta busca já está guardada e não gasta cota? */
    temGuardada: (busca, modo = 'set') => Boolean(valido(chaveDe(busca, modo))),
    async porId(videoId) {
      return (await detalhes([videoId]))[0];
    },
    /** { titulo, videos, total } na ordem da playlist, ou null se ela não existe ou é privada. */
    async playlist(id) {
      const lista = await lerLista(id);
      if (!lista) return null;
      const [info, videos] = await Promise.all([chamar('playlists', { part: 'snippet', id }), emLotes(lista.ids)]);
      return { titulo: (info.items?.[0]?.snippet.title ?? 'Playlist').replace(/^Album - /, ''), videos, total: lista.total };
    },
    /** { nome, videos } com as músicas (ou sets) publicadas no canal, ou null se ele não existe. ref: '@nome', 'UC…' ou 'user/nome'. */
    async canal(ref, modo = 'faixas') {
      const filtro = ref.startsWith('@') ? { forHandle: ref } : ref.startsWith('user/') ? { forUsername: ref.slice(5) } : { id: ref };
      const canal = (await chamar('channels', { part: 'snippet,contentDetails', ...filtro })).items?.[0];
      if (!canal) return null;
      const envios = canal.contentDetails?.relatedPlaylists?.uploads;
      const lista = envios ? await lerLista(envios) : null;
      const nome = canal.snippet.title.replace(/\s*-\s*topic$|\s+(?:official|oficial)(?:\s+channel)?$|\s*vevo$/i, '').trim();
      return { nome: nome || canal.snippet.title, videos: (modo === 'set' ? soSets : soFaixas)(await emLotes(lista?.ids ?? [])).filter((v) => !EXTRA_DE_CANAL.test(v.titulo)) };
    },
    async buscar(busca, modo = 'set') {
      const k = chaveDe(busca, modo);
      const salvo = valido(k);
      if (salvo) return salvo.videos;
      try {
        const videos = await procurar(busca, modo);
        guardar(k, videos);
        return videos;
      } catch (e) {
        const antigo = cache.get(k);
        if (e.limite && antigo?.videos.length) return antigo.videos;
        throw e;
      }
    },
  };

  async function procurar(busca, modo) {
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
    return videos;
  }
}
