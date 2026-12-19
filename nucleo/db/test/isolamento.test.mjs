// Testes de isolamento multi-condomínio e permissões (rodar: node test/isolamento.test.mjs)
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db = new PGlite();
const sql = f => readFileSync(new URL(f, import.meta.url), 'utf8');
await db.exec(sql('./00_auth_stub.sql'));
await db.exec(sql('../migrations/0001_nucleo.sql'));

const U = { A1: '00000000-0000-0000-0000-0000000000a1', A2: '00000000-0000-0000-0000-0000000000a2', A3: '00000000-0000-0000-0000-0000000000a3',
            A4: '00000000-0000-0000-0000-0000000000a4', B1: '00000000-0000-0000-0000-0000000000b1' };
for (const id of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [id]);

async function como(uid, q, params = []) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
  await db.exec('set role authenticated');
  try { return await db.query(q, params); } finally { await db.exec('reset role'); }
}
let ok = 0, falhou = 0;
async function teste(nome, fn) { try { await fn(); ok++; console.log('  ok  ', nome); } catch (e) { falhou++; console.log('  FALHOU', nome, '→', e.message); } }
async function deveFalhar(p, trecho) { try { await p; } catch (e) { if (!trecho || e.message.includes(trecho)) return; throw new Error('erro diferente: ' + e.message); } throw new Error('deveria ter sido recusado'); }
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };

// Montagem: dois condomínios, cada um com seu admin
const A = (await como(U.A1, "select public.criar_condominio('Unique Pinheiros','Admin A') as id")).rows[0].id;
const B = (await como(U.B1, "select public.criar_condominio('Condomínio B','Admin B') as id")).rows[0].id;
await como(U.A1, "insert into membros(condominio_id,user_id,nome,perfil,matricula) values ($1,$2,'Zelador A','COLABORADOR','0102'),($1,$3,'Síndico A','SUPERVISOR','0200'),($1,$4,'Gestor A','GESTOR','0300')", [A, U.A2, U.A3, U.A4]);
await como(U.A1, "update membros set sindico = true where condominio_id = $1 and user_id = $2", [A, U.A3]);
const ambA = (await como(U.A1, "insert into ambientes(condominio_id,codigo,nome) values ($1,'HALL','Hall social') returning id", [A])).rows[0].id;
const ambB = (await como(U.B1, "insert into ambientes(condominio_id,codigo,nome) values ($1,'HALL','Hall B') returning id", [B])).rows[0].id;
const fornA = (await como(U.A1, "insert into fornecedores(condominio_id,empresa) values ($1,'Elétrica Silva') returning id", [A])).rows[0].id;
const ocA = (await como(U.A1, "insert into ocorrencias(condominio_id,ambiente_id,titulo) values ($1,$2,'Lâmpada queimada') returning id, processo", [A, ambA])).rows[0];
const ocB = (await como(U.B1, "insert into ocorrencias(condominio_id,ambiente_id,titulo) values ($1,$2,'Vazamento B') returning id, processo", [B, ambB])).rows[0];

console.log('Isolamento entre condomínios');
await teste('admin A só enxerga o próprio condomínio', async () => igual((await como(U.A1, 'select nome from condominios')).rows.map(r => r.nome), ['Unique Pinheiros'], 'condomínios'));
await teste('admin A não lê ocorrências do condomínio B', async () => igual((await como(U.A1, 'select titulo from ocorrencias')).rows.map(r => r.titulo), ['Lâmpada queimada'], 'ocorrências'));
await teste('admin A não grava ocorrência no condomínio B', () => deveFalhar(como(U.A1, "insert into ocorrencias(condominio_id,titulo) values ($1,'invasão')", [B]), 'row-level security'));
await teste('admin A não se inclui como membro do condomínio B', () => deveFalhar(como(U.A1, "insert into membros(condominio_id,user_id,nome,perfil) values ($1,$2,'X','ADMIN')", [B, U.A2]), 'row-level security'));
await teste('admin B não liga proposta à ocorrência do condomínio A', () => deveFalhar(como(U.B1, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor) values ($1,$2,1,'Y',10)", [B, ocA.id])));
await teste('ocorrência de A não usa ambiente do condomínio B', () => deveFalhar(como(U.A1, "insert into ocorrencias(condominio_id,ambiente_id,titulo) values ($1,$2,'x')", [A, ambB])));
await teste('admin B não altera ocorrência de A (0 linhas afetadas)', async () => { await como(U.B1, "update ocorrencias set titulo='hack' where id=$1", [ocA.id]); igual((await como(U.A1, 'select titulo from ocorrencias where id=$1', [ocA.id])).rows[0].titulo, 'Lâmpada queimada', 'título'); });
await teste('numeração independente por condomínio', async () => { const ano = new Date().getFullYear(); igual([ocA.processo, ocB.processo], [`OC-${ano}-0001`, `OC-${ano}-0001`], 'processos'); });

console.log('Permissões por perfil');
await teste('zelador (colaborador) não vê ocorrências (nível supervisor)', async () => igual((await como(U.A2, 'select count(*)::int n from ocorrencias')).rows[0].n, 0, 'linhas'));
await teste('zelador não cadastra fornecedor', () => deveFalhar(como(U.A2, "insert into fornecedores(condominio_id,empresa) values ($1,'Z')", [A]), 'row-level security'));
await teste('zelador vê ambientes do seu condomínio', async () => igual((await como(U.A2, 'select codigo from ambientes')).rows.map(r => r.codigo), ['HALL'], 'ambientes'));
await teste('ninguém lê contadores direto', async () => igual((await como(U.A1, 'select count(*)::int n from contadores').catch(e => ({ rows: [{ n: 'negado' }] }))).rows[0].n, 'negado', 'contadores'));

console.log('Aprovação dupla');
await como(U.A4, "insert into propostas(condominio_id,ocorrencia_id,numero,fornecedor_id,empresa,valor) values ($1,$2,1,$3,'Elétrica Silva',210)", [A, ocA.id, fornA]);
await teste('gestor registra aprovação do gestor', async () => { await como(U.A4, `update ocorrencias set proposta_escolhida=1, valor_aprovado=210, status='APROVACAO', aprov_gestor='{"por":"${U.A4}"}' where id=$1`, [ocA.id]); });
await teste('gestor não registra a aprovação do síndico', () => deveFalhar(como(U.A4, `update ocorrencias set aprov_sindico='{"por":"${U.A4}"}' where id=$1`, [ocA.id]), 'síndico'));
await teste('síndico registra a aprovação do síndico', async () => { await como(U.A3, `update ocorrencias set aprov_sindico='{"por":"${U.A3}"}' where id=$1`, [ocA.id]); });

console.log('Auditoria e preferências');
await teste('auditoria registrou as ações do condomínio A', async () => { const n = (await como(U.A1, 'select count(*)::int n from auditoria')).rows[0].n; if (n < 5) throw new Error('só ' + n + ' registros'); });
await teste('auditoria de A não mostra ações de B', async () => igual((await como(U.A1, 'select count(*)::int n from auditoria where condominio_id=$1', [B])).rows[0].n, 0, 'linhas de B'));
await teste('ninguém apaga a auditoria', async () => { await como(U.A1, 'delete from auditoria').catch(() => {}); const n = (await como(U.A1, 'select count(*)::int n from auditoria')).rows[0].n; if (n < 5) throw new Error('apagou'); });
await como(U.A1, "insert into preferencias_inicio(condominio_id,user_id,favoritos) values ($1,$2,'{dash}')", [A, U.A1]);
await teste('zelador não lê o Início personalizado do admin', async () => igual((await como(U.A2, 'select count(*)::int n from preferencias_inicio')).rows[0].n, 0, 'linhas'));
await teste('arquivo precisa ficar na pasta do próprio condomínio', () => deveFalhar(como(U.A1, "insert into arquivos(condominio_id,tabela,registro,caminho) values ($1,'ocorrencias',$2,$3)", [A, ocA.id, B + '/foto.jpg']), 'check'));

console.log(`\n${ok} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
