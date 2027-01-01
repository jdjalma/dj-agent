// Efeitos de transição feitos na hora, sem arquivos. O YouTube não deixa processar o áudio dos vídeos,
// então o efeito toca por cima da troca.
const Efeitos = (() => {
  function ruido(ctx, seg) {
    const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seg), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return Object.assign(ctx.createBufferSource(), { buffer: b });
  }
  const ganho = (ctx, saida) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(saida); return g; };

  function subida(ctx, saida, t, dur) {
    const n = ruido(ctx, dur);
    const f = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' });
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(250, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ganho(ctx, saida);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + dur * 0.95);
    g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(f).connect(g);
    n.start(t); n.stop(t + dur);
    impacto(ctx, saida, t + dur);
  }

  function impacto(ctx, saida, t) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.6);
    const g = ganho(ctx, saida);
    g.gain.setValueAtTime(0.8, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g); o.start(t); o.stop(t + 1.2);
    const n = ruido(ctx, 1.5);
    const f = Object.assign(ctx.createBiquadFilter(), { type: 'highpass' });
    f.frequency.value = 3000;
    const gn = ganho(ctx, saida);
    gn.gain.setValueAtTime(0.25, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    n.connect(f).connect(gn); n.start(t); n.stop(t + 1.5);
  }

  function scratch(ctx, saida, t) {
    // Vai e volta do disco: o filtro sobe e desce rápido, com cortes no volume.
    const golpes = [0, 0.16, 0.3, 0.42, 0.52, 0.74];
    const n = ruido(ctx, 1.2);
    const f = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' });
    f.Q.value = 5;
    const g = ganho(ctx, saida);
    f.frequency.setValueAtTime(600, t);
    golpes.forEach((x, i) => {
      const a = t + x;
      const fim = a + (i === golpes.length - 1 ? 0.3 : 0.09);
      f.frequency.setValueAtTime(i % 2 ? 2800 : 500, a);
      f.frequency.exponentialRampToValueAtTime(i % 2 ? 500 : 2800, fim);
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(3, a + 0.015);
      g.gain.linearRampToValueAtTime(0, fim);
    });
    n.connect(f).connect(g); n.start(t); n.stop(t + 1.2);
  }

  function suave(ctx, saida, t, dur) {
    const n = ruido(ctx, dur);
    const f = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' });
    f.frequency.setValueAtTime(400, t);
    f.frequency.linearRampToValueAtTime(1800, t + dur / 2);
    f.frequency.linearRampToValueAtTime(300, t + dur);
    const g = ganho(ctx, saida);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.3, t + dur / 2);
    g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(f).connect(g); n.start(t); n.stop(t + dur);
  }

  /** Toca o efeito com o ponto alto no meio da troca, que dura `troca` segundos. */
  function tocar(ctx, nome, troca, nivel, t = ctx.currentTime + 0.02) {
    const saida = ctx.createGain();
    saida.gain.value = nivel;
    saida.connect(ctx.destination);
    const meio = troca / 2;
    if (nome === 'subida') subida(ctx, saida, t, meio);
    else if (nome === 'scratch') scratch(ctx, saida, t + Math.max(0, meio - 1));
    else if (nome === 'suave') suave(ctx, saida, t, troca);
  }
  return { tocar };
})();
