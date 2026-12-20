// Casos do agente de Qualidade (relatório qualidade.md, núcleo banco itens 3 a 6), trazidos de
// /home/claude/aval/tmp-qualidade/db/test/qa_extra.test.mjs. Lá eles só imprimiam "PASSOU (falha de segurança?)";
// aqui cada brecha é um teste que exige o bloqueio no banco (A20 e A21 do parecer de aprovação).
import { abrirBanco, ferramentas, U } from './_comum.mjs';
const db = await abrirBanco();
const { como, teste, deveFalhar, igual, fim } = ferramentas(db);
for (const id of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [id]);

// A1 admin · A2 zelador · A3 síndico (supervisor) · A4 gestor · A5 supervisor comum
const A = (await como(U.A1, "select public.criar_condominio('Unique','Admin') id")).rows[0].id;
await como(U.A1, "insert into membros(condominio_id,user_id,nome,perfil,matricula,sindico) values ($1,$2,'Zelador','COLABORADOR','0102',false),($1,$3,'Sindico','SUPERVISOR','0200',true),($1,$4,'Gestor','GESTOR','0300',false),($1,$5,'Supervisor','SUPERVISOR','0400',false)", [A, U.A2, U.A3, U.A4, U.A5]);
const amb = (await como(U.A1, "insert into ambientes(condominio_id,codigo,nome) values ($1,'H','Hall') returning id", [A])).rows[0].id;
const oc = (await como(U.A4, "insert into ocorrencias(condominio_id,ambiente_id,titulo) values ($1,$2,'Bomba') returning id", [A, amb])).rows[0].id;
await como(U.A4, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor) values ($1,$2,1,'X',210)", [A, oc]);
const st = async id => (await db.query('select status, valor_aprovado, aprov_gestor, aprov_sindico from ocorrencias where id=$1', [id])).rows[0];

console.log('1. Pular etapa (A20)');
await teste('supervisor não coloca EXECUCAO sem aprovações', () => deveFalhar(como(U.A5, "update ocorrencias set status='EXECUCAO' where id=$1", [oc]), 'Não é possível passar'));
await teste('supervisor não marca CONCLUIDA a partir de Aberta', () => deveFalhar(como(U.A5, "update ocorrencias set status='CONCLUIDA' where id=$1", [oc]), 'Não é possível passar'));
await teste('ocorrência continua Aberta', async () => igual((await st(oc)).status, 'ABERTA', 'status'));

console.log('2. "por" forjado (A20)');
await como(U.A4, "update ocorrencias set status='APROVACAO', proposta_escolhida=1, valor_aprovado=210 where id=$1", [oc]);
await teste('gestor grava aprov_gestor com por do admin: o banco grava o gestor', async () => {
  await como(U.A4, `update ocorrencias set aprov_gestor='{"por":"${U.A1}"}' where id=$1`, [oc]);
  igual((await st(oc)).aprov_gestor.por, U.A4, 'por');
});
await teste('síndico aprova (carimbo do banco)', async () => {
  await como(U.A3, `update ocorrencias set aprov_sindico='{"por":"qualquer"}' where id=$1`, [oc]);
  igual((await st(oc)).aprov_sindico.por, U.A3, 'por');
});

console.log('3. Valor depois de aprovado (A20)');
await teste('supervisor não altera valor_aprovado (210 → 21000)', () => deveFalhar(como(U.A5, "update ocorrencias set valor_aprovado=21000 where id=$1", [oc]), 'Só gestor'));
await teste('gestor também não põe valor diferente do da proposta', () => deveFalhar(como(U.A4, "update ocorrencias set valor_aprovado=21000 where id=$1", [oc]), 'valor aprovado tem de ser'));
await teste('valor e aprovações continuam os de antes', async () => { const r = await st(oc); igual([Number(r.valor_aprovado), !!r.aprov_gestor, !!r.aprov_sindico], [210, true, true], 'valor/aprov'); });
await teste('gestor não altera a proposta aprovada', () => deveFalhar(como(U.A4, "update propostas set valor=21000 where ocorrencia_id=$1", [oc]), 'propostas não mudam'));

console.log('4. Mesma pessoa nos dois lados (A20/A21)');
await teste('admin não se marca como síndico', () => deveFalhar(como(U.A1, "update membros set sindico=true where user_id=$1 and condominio_id=$2", [U.A1, A]), 'síndico aprovador não pode ser'));
await teste('processo novo não nasce em APROVACAO', () => deveFalhar(como(U.A1, "insert into ocorrencias(condominio_id,titulo,status) values ($1,'Portão','APROVACAO')", [A]), 'começa em Aberta'));
const oc2 = (await como(U.A4, "insert into ocorrencias(condominio_id,titulo) values ($1,'Portão') returning id", [A])).rows[0].id;
await como(U.A4, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor) values ($1,$2,1,'Y',90)", [A, oc2]);
await como(U.A4, "update ocorrencias set status='APROVACAO', proposta_escolhida=1 where id=$1", [oc2]);
await teste('gestor não aprova os dois lados forjando o por do outro', () => deveFalhar(como(U.A4, `update ocorrencias set aprov_gestor='{"por":"${U.A4}"}', aprov_sindico='{"por":"${U.A3}"}', status='EXECUCAO' where id=$1`, [oc2]), 'síndico'));

console.log('5. Colaborador e OS (A19/A21)');
const eq = (await como(U.A4, "insert into equipamentos(condominio_id,ambiente_id,nome) values ($1,$2,'Bomba 1') returning id", [A, amb])).rows[0].id;
let os;
await teste('colaborador cria OS e ela recebe número OS-AAAA-0001', async () => {
  os = (await como(U.A2, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo) values ($1,'CORRETIVA',$2,'vazando') returning id, numero", [A, eq])).rows[0];
  igual(os.numero, `OS-${new Date().getFullYear()}-0001`, 'número');
});
await teste('dono do banco também cria OS', async () => { await db.query("insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo) values ($1,'CORRETIVA',$2,'como superusuário')", [A, eq]); });
await teste('colaborador não cancela OS', () => deveFalhar(como(U.A2, "update ordens_servico set status='CANCELADA' where id=$1", [os.id]), 'ficam com o gestor'));
await teste('colaborador não grava custo nem executado_por de outro', () => deveFalhar(como(U.A2, "update ordens_servico set custo=99999, executado_por=$2 where id=$1", [os.id, U.A4]), 'ficam com o gestor'));
await teste('colaborador não cria OS já CONCLUIDA', () => deveFalhar(como(U.A2, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo,status) values ($1,'CORRETIVA',$2,'x','CONCLUIDA')", [A, eq]), 'começa em Aberta'));

console.log('6. Autor forjado (A21)');
await teste('histórico "em nome do gestor" fica com o autor real', async () => {
  const h = (await como(U.A2, "insert into historico(condominio_id,tabela,registro,por,texto) values ($1,'ocorrencias',$2,$3,'aprovei') returning id", [A, oc, U.A4])).rows[0].id;
  igual((await db.query('select por from historico where id=$1', [h])).rows[0].por, U.A2, 'por');
});
await teste('criado_por de outro é trocado por quem criou', async () => {
  const id = (await como(U.A5, "insert into ocorrencias(condominio_id,titulo,criado_por) values ($1,'x',$2) returning id", [A, U.A4])).rows[0].id;
  igual((await db.query('select criado_por from ocorrencias where id=$1', [id])).rows[0].criado_por, U.A5, 'criado_por');
});

console.log('7. Condomínio sem administrador (A21)');
await teste('único admin não se rebaixa', () => deveFalhar(como(U.A1, "update membros set perfil='COLABORADOR' where user_id=$1 and condominio_id=$2", [U.A1, A]), 'próprio perfil'));
await teste('admin continua ADMIN', async () => igual((await db.query('select perfil from membros where user_id=$1', [U.A1])).rows[0].perfil, 'ADMIN', 'perfil'));

fim();
