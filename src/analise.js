const MAX_GUARDADAS = 3000;
const MAX_FAIXA_S = 900; // um set não é uma música do catálogo
const AO_MESMO_TEMPO = 6;

/** O andamento e a força de cada música. Ficam só na memória: os termos do Deezer não permitem montar uma base com os dados dele. */
export class Analise {
  #andamento = new Map();

  constructor({ fonte }) {
    this.fonte = fonte;
    this.dados = new Map();
  }

  saber(v) {
    return this.dados.get(v.videoId);
  }

  falta(v) {
    return v.segundos <= MAX_FAIXA_S && !this.dados.has(v.videoId);
  }

  #uma(v, artista) {
    if (!this.#andamento.has(v.videoId)) {
      this.#andamento.set(v.videoId, this.fonte.faixa({ artista, titulo: v.titulo, canal: v.canal, comEstilo: !v.estilo })
        .then((d) => { this.dados.set(v.videoId, { ...d }); })
        .finally(() => this.#andamento.delete(v.videoId)));
    }
    return this.#andamento.get(v.videoId);
  }

  /** Consulta o que falta. Para no primeiro erro ou quando o prazo acaba: o que não veio é estimado pelo estilo. */
  async analisar(videos, artistaDe, { prazo = Infinity, juntas = AO_MESMO_TEMPO } = {}) {
    const fila = videos.filter((v) => this.falta(v));
    if (!fila.length) return;
    const limite = Date.now() + prazo;
    let erro = null;
    const trabalhar = async () => {
      while (fila.length && !erro && Date.now() < limite) {
        const v = fila.shift();
        try { await this.#uma(v, artistaDe(v)); } catch (e) { erro = e; }
      }
    };
    const tudo = Promise.all(Array.from({ length: juntas }, trabalhar));
    let relogio;
    const fim = prazo === Infinity ? tudo : Promise.race([tudo, new Promise((ok) => { relogio = setTimeout(ok, prazo); })]);
    await fim;
    clearTimeout(relogio);
    for (const id of this.dados.keys()) { if (this.dados.size <= MAX_GUARDADAS) break; this.dados.delete(id); }
    if (erro) throw erro;
  }
}
