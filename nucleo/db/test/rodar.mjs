// npm test: roda todos os arquivos *.test.mjs desta pasta, um por vez, e falha se qualquer um falhar.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const pasta = fileURLToPath(new URL('.', import.meta.url));
const arquivos = readdirSync(pasta).filter(f => f.endsWith('.test.mjs')).sort();
const ruins = [];
for (const f of arquivos) {
  console.log(`\n=== ${f}`);
  const r = spawnSync(process.execPath, [pasta + f], { stdio: 'inherit' });
  if (r.status !== 0) ruins.push(f);
}
console.log(`\n${arquivos.length - ruins.length} de ${arquivos.length} arquivos de teste passaram${ruins.length ? ' · FALHARAM: ' + ruins.join(', ') : ''}`);
process.exit(ruins.length ? 1 : 0);
