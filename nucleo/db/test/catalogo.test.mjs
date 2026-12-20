// A38 · Catálogo único de módulos (nucleo/catalogo-modulos.json).
// 1) o JSON é coerente (ids, grupos, níveis, cores, ícones, custos, perfis);
// 2) o bloco gerado para o Code.gs, lido de volta, é idêntico ao JSON (o "copiar por script" não perde nada);
// 3) com ALTAVISTA_CODE_GS=<caminho do Code.gs>, compara com o sistema atual e falha se divergirem.
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerCatalogo, verificar, gerarGas, comparar, expandirPerfis } from '../../scripts/catalogo.mjs';
import { ferramentas } from './_comum.mjs';
const { teste, igual, fim } = ferramentas(null);
const cat = lerCatalogo();

console.log('Catálogo único');
await teste('JSON sem problemas', () => { const e = verificar(cat); if (e.length) throw new Error(e.join(' · ')); });
await teste('Configurações está no catálogo, fixa e de ADMIN (existe no sistema atual)', () => {
  const c = cat.modulos.find(m => m.id === 'config'); igual([!!c, c?.fixo, c?.nivel], [true, true, 'ADMIN'], 'config');
});
const fixos = cat.modulos.filter(m => m.fixo).map(m => m.id), ligadosPadrao = new Set([...expandirPerfis(cat).padrao, ...fixos]).size;
console.log(`  (total na instalação: ${ligadosPadrao} de ${cat.modulos.length})`);
await teste('modelo Alto padrão liga todos os módulos', () => igual(expandirPerfis(cat).alto.length, cat.modulos.length, 'alto'));
await teste('bloco gerado para o Code.gs, lido de volta, é igual ao JSON', () => {
  const custos = cat.modulos.flatMap(m => m.custo).filter((k, i, a) => a.indexOf(k) === i)
    .map(k => `  ['${k}', '', '', '', '', '', [${cat.modulos.filter(m => m.custo.includes(k)).map(m => `'${m.id}'`).join(', ')}]]`);
  const arq = join(mkdtempSync(join(tmpdir(), 'cat-')), 'Code.gs');
  writeFileSync(arq, gerarGas(cat) + '\nconst ADM_CUSTOS = [\n' + custos.join(',\n') + '\n];\n');
  const d = comparar(arq, cat); if (d.length) throw new Error(JSON.stringify(d));
});
if (process.env.ALTAVISTA_CODE_GS) {
  await teste('sistema atual (ALTAVISTA_CODE_GS) igual ao JSON', () => {
    const d = comparar(process.env.ALTAVISTA_CODE_GS, cat);
    if (d.length) throw new Error(d.map(x => `${x.id}.${x.campo}`).join(', ') + ' — rode: node scripts/catalogo.mjs comparar ' + process.env.ALTAVISTA_CODE_GS);
  });
} else console.log('  (sem ALTAVISTA_CODE_GS: comparação com o sistema atual não roda aqui)');
fim();
