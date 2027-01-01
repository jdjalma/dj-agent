import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function lerJson(arquivo) {
  try {
    return JSON.parse(readFileSync(arquivo, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    console.warn(`[dados] Não consegui ler ${arquivo}: ${e.message}`);
    // Guarda o arquivo ilegível em vez de sobrescrever o que foi aprendido.
    if (e instanceof SyntaxError) renameSync(arquivo, `${arquivo}.ilegivel-${Date.now()}`);
    return {};
  }
}

/** Só o dono da conta no PC pode ler o que é gravado. */
export function gravarJson(arquivo, dados) {
  mkdirSync(dirname(arquivo), { recursive: true, mode: 0o700 });
  writeFileSync(`${arquivo}.tmp`, JSON.stringify(dados, null, 1), { mode: 0o600 });
  renameSync(`${arquivo}.tmp`, arquivo);
}
