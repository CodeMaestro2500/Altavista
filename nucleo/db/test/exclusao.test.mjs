// Migração 0003: o dono do banco apaga um condomínio e tudo dele some; o outro condomínio fica intacto.
// Antes, a auditoria tentava gravar durante o delete em cascata e o banco recusava.
import { abrirBanco, ferramentas, U } from './_comum.mjs';
const db = await abrirBanco();
const { como, teste, deveFalhar, igual, fim } = ferramentas(db);
for (const id of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [id]);

// Preenche um condomínio com uma linha em cada tabela (inclusive processo aprovado com OS ligada).
async function popular(admin, gestor, sindico, zelador, nome, sufixo) {
  const C = (await como(admin, `select public.criar_condominio($1,'Admin') id`, [nome])).rows[0].id;
  await como(admin, "insert into membros(condominio_id,user_id,nome,perfil,matricula,sindico) values ($1,$2,'Gestor','GESTOR','0300',false),($1,$3,'Sindico','SUPERVISOR','0200',true),($1,$4,'Zelador','COLABORADOR','0102',false)", [C, gestor, sindico, zelador]);
  await como(admin, "select public.salvar_modulos($1,'padrao',array['dash','manut','ocorr','mods','custos'])", [C]);
  await como(admin, "insert into preferencias_inicio(condominio_id,user_id,favoritos) values ($1,$2,'{dash}')", [C, admin]);
  await como(admin, "insert into custos_analise(condominio_id,item,status) values ($1,'ia','ANALISE')", [C]);
  const amb = (await como(admin, "insert into ambientes(condominio_id,codigo,nome) values ($1,'H','Hall') returning id", [C])).rows[0].id;
  const forn = (await como(gestor, "insert into fornecedores(condominio_id,empresa) values ($1,$2) returning id", [C, 'Hidro ' + sufixo])).rows[0].id;
  const eq = (await como(gestor, "insert into equipamentos(condominio_id,ambiente_id,nome,responsavel,fornecedor_id) values ($1,$2,'Bomba 1','FORNECEDOR',$3) returning id", [C, amb, forn])).rows[0].id;
  const plano = (await como(gestor, "insert into planos_preventivos(condominio_id,equipamento_id,tarefa,periodicidade_dias) values ($1,$2,'Limpeza',30) returning id", [C, eq])).rows[0].id;
  const oc = (await como(gestor, "insert into ocorrencias(condominio_id,ambiente_id,titulo) values ($1,$2,'Vazamento') returning id", [C, amb])).rows[0].id;
  await como(gestor, "update ocorrencias set status='COTACAO' where id=$1", [oc]);
  await como(gestor, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor,fornecedor_id) values ($1,$2,1,'Hidro',350,$3)", [C, oc, forn]);
  await como(gestor, "update ocorrencias set proposta_escolhida=1, status='APROVACAO' where id=$1", [oc]);
  await como(gestor, `update ocorrencias set aprov_gestor='{"ok":true}' where id=$1`, [oc]);
  await como(sindico, `update ocorrencias set aprov_sindico='{"ok":true}' where id=$1`, [oc]);
  await como(gestor, "update ocorrencias set status='EXECUCAO' where id=$1", [oc]);
  const os = (await como(gestor, "insert into ordens_servico(condominio_id,tipo,equipamento_id,plano_id,ocorrencia_id,titulo) values ($1,'CORRETIVA',$2,$3,$4,'Trocar selo') returning id", [C, eq, plano, oc])).rows[0].id;
  await como(zelador, "insert into historico(condominio_id,tabela,registro,texto) values ($1,'ordens_servico',$2,'Peça pedida')", [C, os]);
  await como(zelador, "insert into arquivos(condominio_id,tabela,registro,caminho) values ($1,'ordens_servico',$2,$3)", [C, os, C + '/manut/foto.jpg']);
  return C;
}

const A = await popular(U.A1, U.A4, U.A3, U.A2, 'Unique Pinheiros', 'A');
const B = await popular(U.B1, U.A5, U.A6, U.A2, 'Outro', 'B'); // A2 trabalha nos dois condomínios

// Todas as tabelas do esquema public que têm condominio_id (menos o próprio registro de exclusões).
const tabelas = (await db.query(`select table_name t from information_schema.columns
  where table_schema='public' and column_name='condominio_id' and table_name <> 'condominios_excluidos' order by 1`)).rows.map(r => r.t);
const contar = async C => { const o = {}; for (const t of tabelas) o[t] = (await db.query(`select count(*)::int n from public.${t} where condominio_id=$1`, [C])).rows[0].n; return o; };
const antesA = await contar(A), antesB = await contar(B);

console.log('Antes de apagar');
await teste('o condomínio A tem linha em todas as tabelas', () => {
  const vazias = tabelas.filter(t => !antesA[t]); if (vazias.length) throw new Error('sem dados em: ' + vazias.join(', '));
});

console.log('O app não apaga condomínio');
await teste('admin do condomínio (authenticated) não apaga: nenhuma linha some', async () => {
  igual((await como(U.A1, 'delete from condominios where id=$1', [A])).affectedRows ?? 0, 0, 'linhas apagadas');
  igual((await db.query('select count(*)::int n from condominios where id=$1', [A])).rows[0].n, 1, 'condomínio A');
});
await teste('admin não lê o registro de exclusões', () => deveFalhar(como(U.A1, 'select * from condominios_excluidos'), 'permission denied'));

console.log('Dono do banco apaga');
await teste('dono do banco apaga condomínio e tudo dele some', async () => {
  await db.exec('reset role');
  await db.query('delete from condominios where id=$1', [A]);
  igual((await db.query('select count(*)::int n from condominios where id=$1', [A])).rows[0].n, 0, 'condomínio A');
  const depois = await contar(A), sobrou = tabelas.filter(t => depois[t]);
  if (sobrou.length) throw new Error('sobrou em: ' + sobrou.map(t => `${t}=${depois[t]}`).join(', '));
});
await teste('o outro condomínio fica exatamente igual', async () => igual(await contar(B), antesB, 'contagens de B'));
await teste('a equipe do outro condomínio continua (zelador que estava nos dois)', async () =>
  igual((await como(U.A2, 'select count(*)::int n from condominios')).rows[0].n, 1, 'condomínios do zelador'));
await teste('a exclusão fica registrada fora do condomínio, com o resumo', async () => {
  const r = (await db.query('select nome, resumo from condominios_excluidos where condominio_id=$1', [A])).rows;
  igual([r.length, r[0].nome, r[0].resumo.ocorrencias, r[0].resumo.ordens_servico, r[0].resumo.membros], [1, 'Unique Pinheiros', 1, 1, 4], 'registro');
});
await teste('auditoria continua gravando normalmente no outro condomínio', async () => {
  const n0 = (await db.query('select count(*)::int n from auditoria where condominio_id=$1', [B])).rows[0].n;
  await como(U.B1, "insert into ambientes(condominio_id,codigo,nome) values ($1,'G','Garagem')", [B]);
  igual((await db.query('select count(*)::int n from auditoria where condominio_id=$1', [B])).rows[0].n, n0 + 1, 'auditoria de B');
});
await teste('auditoria continua sem poder ser apagada pelo app', () => deveFalhar(como(U.B1, 'delete from auditoria where condominio_id=$1', [B]), 'permission denied'));

fim();
