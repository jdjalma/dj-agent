// Efeitos de transição feitos na hora, sem arquivos, no andamento das músicas. O YouTube não deixa processar o áudio
// dos vídeos, então o efeito toca por cima da saída da atual e termina no instante em que a próxima entra.
const Efeitos = (() => {
  let chiado = null;
  /** Um ruído só, reaproveitado em todos os efeitos. */
  function ruido(ctx) {
    if (chiado?.sampleRate !== ctx.sampleRate) {
      chiado = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = chiado.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return Object.assign(ctx.createBufferSource(), { buffer: chiado, loop: true });
  }
  const ganho = (ctx, saida) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(saida); return g; };

  /** Um som curto: ataque imediato e queda. */
  function golpe(ctx, saida, fonte, t, dur, forca) {
    const g = ganho(ctx, saida);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(forca, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fonte.connect(g);
  }
  function nota(ctx, saida, t, { de, ate = de, dur, forca, tipo = 'sine', queda = dur }) {
    const o = Object.assign(ctx.createOscillator(), { type: tipo });
    o.frequency.setValueAtTime(de, t);
    if (ate !== de) o.frequency.exponentialRampToValueAtTime(ate, t + queda);
    golpe(ctx, saida, o, t, dur, forca);
    o.start(t); o.stop(t + dur);
  }
  function sopro(ctx, saida, t, { filtro, freq, q = 1, dur, forca }) {
    const n = ruido(ctx);
    const f = Object.assign(ctx.createBiquadFilter(), { type: filtro });
    f.frequency.value = freq;
    f.Q.value = q;
    golpe(ctx, saida, n.connect(f), t, dur, forca);
    n.start(t, Math.random()); n.stop(t + dur);
  }

  const bumboEm = (ctx, s, t, forca = 0.9) => nota(ctx, s, t, { de: 150, ate: 45, queda: 0.12, dur: 0.3, forca });
  const caixaEm = (ctx, s, t, forca = 0.4) => { sopro(ctx, s, t, { filtro: 'highpass', freq: 1500, dur: 0.14, forca }); nota(ctx, s, t, { de: 210, ate: 150, dur: 0.1, forca: forca * 0.7 }); };
  const chimbalEm = (ctx, s, t, forca = 0.15) => sopro(ctx, s, t, { filtro: 'highpass', freq: 7000, dur: 0.05, forca });
  const palmaEm = (ctx, s, t, forca = 0.5) => [0, 0.012, 0.026].forEach((x, i) => sopro(ctx, s, t + x, { filtro: 'bandpass', freq: 1400, q: 1.2, dur: i === 2 ? 0.16 : 0.02, forca }));
  function impacto(ctx, s, t) {
    nota(ctx, s, t, { de: 150, ate: 38, queda: 0.6, dur: 1.2, forca: 0.8 });
    sopro(ctx, s, t, { filtro: 'highpass', freq: 3000, dur: 1.5, forca: 0.25 });
  }
  /** Repetições que somem aos poucos, como um delay no andamento. */
  function comEco(ctx, saida, tempo, retorno = 0.45) {
    const entrada = ctx.createGain();
    const atraso = ctx.createDelay(2);
    const volta = ctx.createGain();
    atraso.delayTime.value = Math.min(1.9, tempo);
    volta.gain.value = retorno;
    entrada.connect(saida);
    entrada.connect(atraso).connect(volta).connect(atraso);
    volta.connect(saida);
    return entrada;
  }

  /** Cada efeito recebe o começo `t`, quanto falta para a troca (`dur`) e a duração de um tempo da música (`b`). */
  const REPERTORIO = {
    subida(ctx, s, t, { dur, b }) {
      const n = ruido(ctx);
      const f = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' });
      f.Q.value = 1.5;
      f.frequency.setValueAtTime(250, t);
      f.frequency.exponentialRampToValueAtTime(7000, t + dur);
      const g = ganho(ctx, s);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + dur * 0.95);
      g.gain.linearRampToValueAtTime(0, t + dur);
      n.connect(f).connect(g); n.start(t); n.stop(t + dur);
      for (let x = Math.max(0, dur - 2 * b); x < dur - 0.02; x += b / 4) caixaEm(ctx, s, t + x, 0.08 + 0.2 * (x / dur));
      impacto(ctx, s, t + dur);
    },
    virada(ctx, s, t, { dur, b }) {
      // As batidas dobram de velocidade até a troca.
      for (let x = 0; x < dur - 0.02;) {
        const p = x / dur;
        caixaEm(ctx, s, t + x, 0.15 + 0.35 * p);
        if (p < 0.5) bumboEm(ctx, s, t + x, 0.5);
        x += p < 0.5 ? b : p < 0.75 ? b / 2 : b / 4;
      }
      impacto(ctx, s, t + dur);
    },
    bumbo(ctx, s, t, { dur, b, bFinal }) {
      // Sai no andamento de uma música e chega no da outra.
      for (let x = 0; x < dur - 0.02;) {
        const p = x / dur;
        const passo = b + (bFinal - b) * p;
        bumboEm(ctx, s, t + x, 0.5 + 0.4 * p);
        if (x + passo / 2 < dur) chimbalEm(ctx, s, t + x + passo / 2, 0.1 + 0.15 * p);
        x += passo;
      }
      sopro(ctx, s, t + dur, { filtro: 'highpass', freq: 5000, dur: 1, forca: 0.2 });
    },
    scratch(ctx, s, t, { dur }) {
      // Vai e volta do disco: o filtro sobe e desce rápido, com cortes no volume.
      const golpes = [0, 0.16, 0.3, 0.42, 0.52, 0.74];
      const ini = t + Math.max(0, dur - 1.04);
      const n = ruido(ctx);
      const f = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' });
      f.Q.value = 5;
      const g = ganho(ctx, s);
      golpes.forEach((x, i) => {
        const a = ini + x;
        const fim = a + (i === golpes.length - 1 ? 0.3 : 0.09);
        f.frequency.setValueAtTime(i % 2 ? 2800 : 500, a);
        f.frequency.exponentialRampToValueAtTime(i % 2 ? 500 : 2800, fim);
        g.gain.setValueAtTime(0, a);
        g.gain.linearRampToValueAtTime(3, a + 0.015);
        g.gain.linearRampToValueAtTime(0, fim);
      });
      n.connect(f).connect(g); n.start(ini); n.stop(ini + 1.2);
    },
    freio(ctx, s, t, { dur }) {
      // O prato perde força: o tom cai até parar.
      const o = Object.assign(ctx.createOscillator(), { type: 'sawtooth' });
      o.frequency.setValueAtTime(320, t);
      o.frequency.exponentialRampToValueAtTime(28, t + dur);
      const f = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' });
      f.frequency.setValueAtTime(2200, t);
      f.frequency.exponentialRampToValueAtTime(90, t + dur);
      const g = ganho(ctx, s);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.35, t + 0.05);
      g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(f).connect(g); o.start(t); o.stop(t + dur);
    },
    eco(ctx, s, t, { dur, b }) {
      const e = comEco(ctx, s, b * 0.75, 0.55);
      for (const x of [0, 2 * b]) if (x < dur - b) { nota(ctx, e, t + x, { de: 660, ate: 440, dur: 0.18, forca: 0.55, tipo: 'triangle' }); sopro(ctx, e, t + x, { filtro: 'bandpass', freq: 1800, q: 2, dur: 0.12, forca: 0.5 }); }
    },
    sirene(ctx, s, t, { dur, b }) {
      const e = comEco(ctx, s, b * 0.75, 0.5);
      const o = Object.assign(ctx.createOscillator(), { type: 'square' });
      const meio = Math.max(b, dur * 0.6);
      for (let x = 0; x < meio; x += b) {
        o.frequency.setValueAtTime(420, t + x);
        o.frequency.linearRampToValueAtTime(880, t + x + b / 2);
        o.frequency.linearRampToValueAtTime(420, t + x + b);
      }
      const g = ganho(ctx, e);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.1, t + 0.08);
      g.gain.setValueAtTime(0.1, t + meio * 0.8);
      g.gain.linearRampToValueAtTime(0, t + meio);
      o.connect(g); o.start(t); o.stop(t + meio);
    },
    batucada(ctx, s, t, { dur, b }) {
      // Surdo no tempo, tamborim no contratempo e agogô anunciando a entrada.
      const tamborim = [0, 2, 3, 5, 7, 8, 10, 11, 13, 15];
      const passo = b / 4;
      for (let i = 0; i * passo < dur - 0.02; i++) {
        const em = t + i * passo;
        const forca = 0.4 + 0.6 * ((i * passo) / dur);
        if (i % 8 === 4) nota(ctx, s, em, { de: 95, ate: 62, dur: 0.35, forca: 0.7 * forca });
        if (i % 8 === 0) nota(ctx, s, em, { de: 125, ate: 90, dur: 0.2, forca: 0.45 * forca });
        if (tamborim.includes(i % 16)) nota(ctx, s, em, { de: 900, ate: 620, dur: 0.06, forca: 0.3 * forca, tipo: 'triangle' });
        chimbalEm(ctx, s, em, (i % 4 ? 0.06 : 0.12) * forca);
      }
      [[1, 980], [0.5, 1310]].forEach(([x, de]) => dur > x * b && nota(ctx, s, t + dur - x * b, { de, dur: 0.25, forca: 0.2, tipo: 'square' }));
    },
    palmas(ctx, s, t, { dur, b }) {
      for (let i = 0; i * b < dur - 0.02; i++) palmaEm(ctx, s, t + i * b, 0.5 + 0.6 * ((i * b) / dur));
      if (dur > b) palmaEm(ctx, s, t + dur - b / 2, 1.1);
    },
    sinos(ctx, s, t, { dur, b }) {
      const e = comEco(ctx, s, b, 0.35);
      const notas = [523.25, 659.25, 783.99, 987.77, 1174.66];
      const passo = Math.min(b, dur / (notas.length + 1));
      notas.forEach((de, i) => { const em = t + i * passo; nota(ctx, e, em, { de, dur: 1.8, forca: 0.14 }); nota(ctx, e, em, { de: de * 2, dur: 0.9, forca: 0.04 }); });
    },
    suave(ctx, s, t, { dur }) {
      const total = dur * 1.5;
      const n = ruido(ctx);
      const f = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' });
      f.frequency.setValueAtTime(400, t);
      f.frequency.linearRampToValueAtTime(1800, t + dur);
      f.frequency.linearRampToValueAtTime(300, t + total);
      const g = ganho(ctx, s);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3, t + dur);
      g.gain.linearRampToValueAtTime(0, t + total);
      n.connect(f).connect(g); n.start(t); n.stop(t + total);
    },
  };

  /** Toca o efeito planejado. `dur` é quanto falta para a próxima música entrar. */
  function tocar(ctx, { efeito, bpm, para }, dur, nivel, t = ctx.currentTime + 0.02) {
    if (!Object.hasOwn(REPERTORIO, efeito)) return;
    const saida = ctx.createGain();
    saida.gain.value = nivel;
    // Vários sons juntos podem estourar: o compressor segura os picos.
    saida.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    REPERTORIO[efeito](ctx, saida, t, { dur, b: 60 / bpm, bFinal: 60 / para });
    setTimeout(() => saida.disconnect(), (dur + 5) * 1000);
  }

  /** Volume da música que sai, de 1 a 0, conforme a troca avança (p de 0 a 1). */
  function saida(curva, p, dur, bpm) {
    if (p >= 1) return 0;
    const tempos = (p * dur * bpm) / 60;
    if (curva === 'corte') return p < 0.85 ? 1 - 0.45 * p : 0.62 * (1 - (p - 0.85) / 0.15);
    if (curva === 'queda') return p < 0.5 ? 1 : (1 - p) * 2;
    if (curva === 'eco') return 0.62 ** Math.floor(tempos) * (1 - 0.5 * (tempos % 1)) * (1 - p * 0.3);
    if (curva === 'picotar') return p < 0.5 ? 1 - 0.3 * p : (tempos * 2) % 1 < 0.55 ? 0.85 * (1 - (p - 0.5)) : 0.08;
    return Math.cos((p * Math.PI) / 2);
  }
  return { tocar, saida, nomes: Object.keys(REPERTORIO) };
})();
