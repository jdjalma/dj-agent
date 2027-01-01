import { gravarJson, lerJson } from './arquivo.js';

const VALIDADE_SIMILARES_MS = 30 * 86400_000;
const DESCANSO_MS = 24 * 3600_000;
const LIMITE_REJEICAO = -3;
const MAX_FALHAS = 200;

export const separar = (t) =>
  String(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** O que o DJ aprendeu: gosto por artista e vídeo, artistas parecidos e pedidos que falharam. */
export class Memoria {
  constructor(arquivo) {
    this.arquivo = arquivo;
    this.dados = { gosto: {}, videos: {}, similares: {}, usados: {}, bpms: {}, falhas: [], ...(arquivo ? lerJson(arquivo) : {}) };
  }

  #gravar() {
    if (this.arquivo) gravarJson(this.arquivo, this.dados);
  }

  pontuar(item, pontosArtista, pontosVideo = pontosArtista) {
    const { gosto, videos } = this.dados;
    const k = separar(item.origem ?? '');
    if (k) gosto[k] = { nome: item.origem, pontos: Math.max(-10, Math.min(20, (gosto[k]?.pontos ?? 0) + pontosArtista)) };
    videos[item.videoId] = (videos[item.videoId] ?? 0) + pontosVideo;
    this.#gravar();
  }

  /** Artistas e estilos de que a pessoa gosta, do mais ao menos. */
  preferidos = () => Object.values(this.dados.gosto).filter((g) => g.pontos >= 2).sort((a, b) => b.pontos - a.pontos).slice(0, 8).map((g) => g.nome);
  gostoPor = (nome) => this.dados.gosto[separar(nome)]?.pontos ?? 0;
  videoRejeitado = (id) => (this.dados.videos[id] ?? 0) <= LIMITE_REJEICAO;

  /** BPM que a pessoa ensinou. */
  ensinarBpm(videoId, artista, bpm) {
    this.dados.bpms[videoId] = { bpm, artista };
    this.#gravar();
  }

  bpmEnsinado = (videoId) => (Object.hasOwn(this.dados.bpms, videoId) ? this.dados.bpms[videoId].bpm : null);

  /** O BPM do meio entre os ensinados para o artista, ou null. */
  bpmDoArtista(artista) {
    const k = separar(artista);
    const b = Object.values(this.dados.bpms).filter((x) => separar(x.artista) === k).map((x) => x.bpm).sort((x, y) => x - y);
    return b[b.length >> 1] ?? null;
  }

  similaresSalvos(artista) {
    const s = this.dados.similares[separar(artista)];
    return s && Date.now() - s.em < VALIDADE_SIMILARES_MS ? s.lista : null;
  }

  salvarSimilares(artista, lista) {
    this.dados.similares[separar(artista)] = { nome: artista, lista, em: Date.now() };
    this.#gravar();
  }

  marcarUso(nomes) {
    for (const n of nomes) this.dados.usados[separar(n)] = Date.now();
    this.#gravar();
  }

  /** Junta as listas de parecidos e ordena por semelhança, gosto e novidade. */
  ordenarCandidatos(listas, citados) {
    const fora = citados.map((c) => ` ${separar(c)} `);
    const soma = new Map();
    for (const { nome, peso } of listas.flat()) {
      const k = separar(nome);
      if (!k || fora.some((c) => ` ${k} `.includes(c)) || this.gostoPor(nome) <= LIMITE_REJEICAO) continue;
      soma.set(k, { nome, nota: (soma.get(k)?.nota ?? 0) + peso });
    }
    for (const [k, c] of soma) {
      c.nota *= 1 + 0.15 * this.gostoPor(c.nome);
      if (Date.now() - (this.dados.usados[k] ?? 0) < DESCANSO_MS) c.nota *= 0.2;
    }
    return [...soma.values()].sort((a, b) => b.nota - a.nota).map((c) => c.nome);
  }

  registrarFalha(texto, motivo) {
    this.dados.falhas = [...this.dados.falhas, { texto, motivo, em: new Date().toISOString() }].slice(-MAX_FALHAS);
    this.#gravar();
  }

  resumo() {
    const g = Object.values(this.dados.gosto).sort((a, b) => b.pontos - a.pontos);
    const listar = (l) => l.slice(0, 10).map((x) => `${x.nome} (${x.pontos > 0 ? '+' : ''}${x.pontos})`).join(', ') || 'nada ainda';
    return [
      `👍 Você gosta: ${listar(g.filter((x) => x.pontos > 0))}`,
      `👎 Evito: ${listar(g.filter((x) => x.pontos < 0).reverse())}`,
      `🔗 Conheço os parecidos de: ${Object.values(this.dados.similares).filter((s) => s.lista.length).map((s) => s.nome).slice(-15).join(', ') || 'ninguém ainda'}`,
      `❓ Pedidos que falharam: ${this.dados.falhas.length}${this.dados.falhas.length ? ' (/falhas)' : ''}`,
    ].join('\n');
  }

  falhas() {
    return this.dados.falhas.slice(-10).map((f) => `• ${f.texto} (${f.motivo})`).join('\n') || 'Nenhum pedido falhou até agora.';
  }

  esquecer(alvo) {
    const k = separar(alvo);
    if (k === 'tudo') {
      this.dados = { gosto: {}, videos: {}, similares: {}, usados: {}, bpms: {}, falhas: [] };
      this.#gravar();
      return true;
    }
    const existia = [this.dados.gosto, this.dados.similares, this.dados.usados].map((o) => Object.hasOwn(o, k) && delete o[k]).some(Boolean)
      | Object.entries(this.dados.bpms).filter(([, b]) => separar(b.artista) === k).map(([id]) => delete this.dados.bpms[id]).length;
    if (existia) this.#gravar();
    return Boolean(existia);
  }
}
