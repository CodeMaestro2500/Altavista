#!/usr/bin/env node
// Catálogo único de módulos do ALTAVISTA (nucleo/catalogo-modulos.json).
//   node scripts/catalogo.mjs verificar              confere o JSON (ids, grupos, níveis, cores, ícones, custos, perfis)
//   node scripts/catalogo.mjs comparar <Code.gs>     compara com ADM_GRUPOS / ADM_CATALOGO / ADM_PADRAO / ADM_PERFIS / ADM_CUSTOS
//                                                    do sistema atual; sai com erro (1) se houver qualquer diferença
//   node scripts/catalogo.mjs gerar-gas              imprime o bloco ADM_GRUPOS … ADM_PERFIS para colar no Code.gs
// Só lê arquivos; não altera o Code.gs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const lerCatalogo = () => JSON.parse(readFileSync(RAIZ + 'catalogo-modulos.json', 'utf8'));
const NIVEIS = ['COLABORADOR', 'SUPERVISOR', 'GESTOR', 'ADMIN'];
const SITUACOES = ['pronto', 'atual', 'breve'];

/** Lista expandida de módulos ligados por perfil de condomínio (mesma regra do app/src/catalogo.ts). */
export function expandirPerfis(cat) {
  const todos = cat.modulos.map(m => m.id), out = {};
  for (const p of cat.perfis) {
    out[p.k] = p.todos ? todos.filter(k => !(p.exceto ?? []).includes(k)) : [...new Set([...(p.ligados ?? []), ...(p.base ? out[p.base] ?? [] : []), ...(p.mais ?? [])])];
  }
  return out;
}

/** Problemas internos do JSON (lista vazia = ok). Cores, ícones e custos são lidos do código do app. */
export function verificar(cat = lerCatalogo()) {
  const erros = [], ids = new Set(), grupos = new Set(cat.grupos.map(g => g.nome));
  const ts = readFileSync(RAIZ + 'app/src/catalogo.ts', 'utf8'), icones = readFileSync(RAIZ + 'app/src/ui/Icone.tsx', 'utf8');
  const cores = (ts.match(/export type Cor = ([^;]+);/)?.[1] ?? '').match(/'([a-z]+)'/g)?.map(x => x.slice(1, -1)) ?? [];
  const custos = [...ts.slice(ts.indexOf('const CUSTOS_BASE')).matchAll(/\{ k: '([a-z]+)'/g)].map(x => x[1]);
  const temIcone = n => new RegExp(`[{,\\s]${n}: '`).test(icones);
  for (const m of cat.modulos) {
    const q = (cond, msg) => { if (!cond) erros.push(`${m.id}: ${msg}`); };
    q(/^[a-z]{2,12}$/.test(m.id), 'id deve ter de 2 a 12 letras minúsculas');
    q(!ids.has(m.id), 'id repetido'); ids.add(m.id);
    q(grupos.has(m.grupo), `grupo "${m.grupo}" não existe em grupos`);
    q(m.nome?.trim() && m.descricao?.trim(), 'nome e descrição são obrigatórios');
    q(NIVEIS.includes(m.nivel), `nível "${m.nivel}" inválido`);
    q(SITUACOES.includes(m.situacao), `situação "${m.situacao}" inválida`);
    q(typeof m.fixo === 'boolean', 'fixo deve ser true/false');
    q(!m.fixo || m.nivel === 'ADMIN', 'módulo fixo é sempre de ADMIN');
    q(cores.includes(m.cor), `cor "${m.cor}" não existe em Cor (catalogo.ts)`);
    q(temIcone(m.icone), `ícone "${m.icone}" não existe em ui/Icone.tsx`);
    q(Array.isArray(m.custo) && m.custo.every(k => custos.includes(k)), `custo desconhecido: ${m.custo}`);
    q(m.atual && typeof m.atual.tela === 'string' && m.atual.icone, 'atual.tela e atual.icone são obrigatórios');
    q(m.situacao !== 'breve' || m.atual?.tela === '', 'situação "breve" não pode ter tela no sistema atual');
    q(m.situacao !== 'atual' || m.atual?.tela, 'situação "atual" precisa da tela do sistema atual (atual.tela)');
  }
  const perfis = expandirPerfis(cat);
  for (const p of cat.perfis) {
    if (p.base && !perfis[p.base]) erros.push(`perfil ${p.k}: base "${p.base}" não vem antes`);
    for (const k of [...(p.ligados ?? []), ...(p.mais ?? []), ...(p.exceto ?? [])]) if (!ids.has(k)) erros.push(`perfil ${p.k}: módulo "${k}" não existe`);
  }
  for (const k of cat.favoritos_padrao) if (!ids.has(k)) erros.push(`favoritos_padrao: módulo "${k}" não existe`);
  return erros;
}

/** Lê os blocos do Code.gs (só os literais de dados, num contexto isolado). */
export function lerGas(caminho) {
  const src = readFileSync(caminho, 'utf8');
  const bloco = nome => { const i = src.indexOf(`const ${nome} = `); if (i < 0) throw new Error(`${nome} não encontrado em ${caminho}`); return src.slice(i, src.indexOf('\n];', i) + 3); };
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(['ADM_GRUPOS', 'ADM_CATALOGO', 'ADM_CUSTOS'].map(bloco).join('\n') + '\nthis.r = { ADM_GRUPOS, ADM_CATALOGO, ADM_CUSTOS };', ctx);
  const padrao = src.match(/const ADM_PADRAO = (\[[\s\S]*?\]);/)?.[1];
  const r = ctx.r; r.ADM_PADRAO = padrao ? vm.runInNewContext(padrao) : null;
  const iP = src.indexOf('const ADM_PERFIS = {');
  if (iP >= 0) {
    const txt = src.slice(iP, src.indexOf('\n};', iP) + 3);
    vm.runInContext(`${txt}\nthis.r.ADM_PERFIS = ADM_PERFIS;`, Object.assign(ctx, { ADM_PADRAO: r.ADM_PADRAO }));
  }
  return r;
}

/** Diferenças entre o JSON e o sistema atual: [{onde, id, campo, nucleo, atual}]. */
export function comparar(caminhoGas, cat = lerCatalogo()) {
  const g = lerGas(caminhoGas), d = [], add = (onde, id, campo, nucleo, atual) => d.push({ onde, id, campo, nucleo, atual });
  const gN = cat.grupos.map(x => [x.nome, x.cor, x.largo ? 2 : 1].join('|')), gA = g.ADM_GRUPOS.map(x => x.join('|'));
  if (gN.join() !== gA.join()) add('grupos', '-', 'lista', gN.join('; '), gA.join('; '));
  const A = new Map(g.ADM_CATALOGO.map(x => [x[0], x])), N = new Map(cat.modulos.map(m => [m.id, m]));
  for (const id of N.keys()) if (!A.has(id)) add('modulos', id, 'existe', 'sim', 'não');
  for (const id of A.keys()) if (!N.has(id)) add('modulos', id, 'existe', 'não', 'sim');
  for (const [id, m] of N) {
    const a = A.get(id); if (!a) continue;
    const par = [['grupo', m.grupo, a[1]], ['nome', m.nome, a[2]], ['descricao', m.descricao, a[3]], ['icone (sistema atual)', m.atual.icone, a[4]],
      ['cor', m.cor, a[5]], ['tela (sistema atual)', m.atual.tela, a[6]], ['nivel', m.nivel, a[7]], ['fixo', m.fixo, !!a[8]]];
    for (const [campo, x, y] of par) if (x !== y) add('modulos', id, campo, x, y);
  }
  const ordemN = cat.modulos.map(m => m.id).filter(k => A.has(k)), ordemA = g.ADM_CATALOGO.map(x => x[0]).filter(k => N.has(k));
  if (ordemN.join() !== ordemA.join()) add('modulos', '-', 'ordem', 'ordem do JSON', 'ordem diferente');
  const perfis = expandirPerfis(cat);
  if (g.ADM_PERFIS) for (const p of cat.perfis) {
    const a = g.ADM_PERFIS[p.k]?.on; if (!a) { add('perfis', p.k, 'existe', 'sim', 'não'); continue; }
    const so = (x, y) => x.filter(k => !y.includes(k));
    const n = perfis[p.k], fN = so(n, a), fA = so(a, n);
    if (fN.length || fA.length) add('perfis', p.k, 'ligados', fN.length ? 'só no núcleo: ' + fN.join(', ') : '-', fA.length ? 'só no atual: ' + fA.join(', ') : '-');
    if (g.ADM_PERFIS[p.k].nome !== p.nome) add('perfis', p.k, 'nome', p.nome, g.ADM_PERFIS[p.k].nome);
  }
  for (const c of g.ADM_CUSTOS) {
    const n = cat.modulos.filter(m => m.custo.includes(c[0])).map(m => m.id).sort().join(', '), a = [...c[6]].sort().join(', ');
    if (n !== a) add('custos', c[0], 'modulos', n, a);
  }
  return d;
}

/** Bloco para colar no Code.gs no lugar de ADM_GRUPOS … ADM_PERFIS (mesmo formato de hoje). */
export function gerarGas(cat = lerCatalogo()) {
  const q = v => typeof v === 'string' ? `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : String(v);
  const arr = (xs, ind = '') => '[' + xs.map(q).join(', ') + ']';
  const L = [];
  L.push('// GERADO de nucleo/catalogo-modulos.json por: node scripts/catalogo.mjs gerar-gas — altere lá, não aqui.');
  L.push('// [grupo, cor, largura (2 = linha inteira, 1 = meia linha)]');
  L.push('const ADM_GRUPOS = [\n' + cat.grupos.map(g => '  ' + arr([g.nome, g.cor, g.largo ? 2 : 1])).join(',\n') + '\n];');
  L.push("// [id, grupo ('' = destaque), título, descrição, ícone, cor, tela que abre ('' = em breve), perfil mínimo, fixo]");
  L.push('const ADM_CATALOGO = [\n' + cat.modulos.map(m => '  ' + arr([m.id, m.grupo, m.nome, m.descricao, m.atual.icone, m.cor, m.atual.tela, m.nivel, m.fixo ? 1 : 0])).join(',\n') + '\n];');
  L.push('// Perfis de condomínio: lista dos módulos LIGADOS. "padrao" = básico da administração (vem ligado na instalação).');
  L.push('const ADM_FIXOS = ADM_CATALOGO.filter(m => m[8]).map(m => m[0]);');
  const pad = cat.perfis.find(p => p.k === 'padrao');
  L.push('const ADM_PADRAO = ' + arr(pad.ligados) + ';');
  const expr = p => p.k === 'padrao' ? 'ADM_PADRAO'
    : p.todos ? (p.exceto?.length ? `ADM_CATALOGO.map(m => m[0]).filter(k => ${arr(p.exceto)}.indexOf(k) < 0)` : 'ADM_CATALOGO.map(m => m[0])')
    : p.base === 'padrao' && !p.ligados ? `ADM_PADRAO.concat(${arr(p.mais ?? [])})` : arr(expandirPerfis(cat)[p.k]);
  L.push('const ADM_PERFIS = {\n' + cat.perfis.map(p => `  ${p.k}: { nome: ${q(p.nome)}, on: ${expr(p)} }`).join(',\n') + '\n};');
  return L.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'verificar') {
    const e = verificar(); const cat = lerCatalogo();
    if (e.length) { console.error(e.join('\n')); process.exit(1); }
    console.log(`Catálogo ok: ${cat.modulos.length} módulos, ${cat.grupos.length} grupos, ${cat.perfis.length} perfis.`);
  } else if (cmd === 'comparar' && arg) {
    const d = comparar(arg);
    if (!d.length) { console.log('Catálogo igual nos dois sistemas.'); process.exit(0); }
    console.log('| Onde | Id | Campo | Núcleo (JSON) | Sistema atual |\n|---|---|---|---|---|');
    for (const x of d) console.log(`| ${x.onde} | ${x.id} | ${x.campo} | ${x.nucleo} | ${x.atual} |`);
    console.error(`\n${d.length} diferença(s). Para alinhar o sistema atual: node scripts/catalogo.mjs gerar-gas`);
    process.exit(1);
  } else if (cmd === 'gerar-gas') {
    console.log(gerarGas());
  } else {
    console.error('uso: node scripts/catalogo.mjs verificar | comparar <Code.gs> | gerar-gas'); process.exit(2);
  }
}
