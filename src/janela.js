import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';

/** Abre o player em um perfil próprio do Brave, que libera o início automático do som sem afetar o seu navegador. */
export function abrirJanela(porta) {
  const perfil = fileURLToPath(new URL('../dados/brave', import.meta.url));
  mkdirSync(perfil, { recursive: true, mode: 0o700 });
  const processo = spawn(process.env.NAVEGADOR || 'brave-browser', [
    `--user-data-dir=${perfil}`, '--autoplay-policy=no-user-gesture-required', '--no-first-run',
    `--app=http://localhost:${porta}`,
    // Grupo próprio: o comando do Brave é um script, e encerrar só ele deixaria a janela aberta.
  ], { stdio: 'ignore', detached: true });
  let encerrado = false;
  const fim = new Promise((ok) => {
    processo.once('exit', () => { encerrado = true; ok(); });
    processo.once('error', (e) => {
      encerrado = true;
      console.error(`Não consegui abrir o Brave (${e.message}). Abra http://localhost:${porta} no navegador.`);
      ok();
    });
  });
  return {
    fim,
    async fechar() {
      if (encerrado) return;
      try { process.kill(-processo.pid, 'SIGTERM'); } catch { return; }
      await Promise.race([fim, esperar(3000, null, { ref: false })]);
    },
  };
}

/** Executa a limpeza uma vez, com Ctrl+C, encerramento ou terminal fechado. */
export function aoEncerrar(limpar) {
  let encerrando = false;
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sinal, async () => {
      if (encerrando) return;
      encerrando = true;
      try { await limpar(); } finally { process.exit(0); }
    });
  }
}
