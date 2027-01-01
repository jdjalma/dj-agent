import { separar } from './memoria.js';

const API = 'https://api.deezer.com';
const MIN_FAS = 300; // evita confundir uma palavra do título com um artista obscuro

/** Artistas parecidos pela API pública do Deezer, que não exige chave nem cadastro. */
export function criarDeezer({ fetchImpl = fetch } = {}) {
  async function chamar(rota) {
    const r = await fetchImpl(`${API}${rota}`, { signal: AbortSignal.timeout(10_000) });
    const d = await r.json().catch(() => null);
    // O Deezer devolve erros (como excesso de consultas) com HTTP 200.
    if (!r.ok || !d || d.error) throw new Error(`O Deezer não respondeu (${d?.error?.message ?? r.status}).`);
    return d.data ?? [];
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
