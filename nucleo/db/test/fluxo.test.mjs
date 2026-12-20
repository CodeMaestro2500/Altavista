// A19 + A20: numeração de OS e fluxo completo da ocorrência / cotação avulsa com aprovação dupla.
import { abrirBanco, ferramentas, U } from './_comum.mjs';
const db = await abrirBanco();
const { como, teste, deveFalhar, igual, fim } = ferramentas(db);
for (const id of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [id]);
const ano = new Date().getFullYear();

// A1 admin · A2 zelador · A3 síndico · A4 gestor · A5 supervisor · A6 segundo gestor
const A = (await como(U.A1, "select public.criar_condominio('Unique','Admin') id")).rows[0].id;
await como(U.A1, "insert into membros(condominio_id,user_id,nome,perfil,matricula,sindico) values ($1,$2,'Zelador','COLABORADOR','0102',false),($1,$3,'Sindico','SUPERVISOR','0200',true),($1,$4,'Gestor','GESTOR','0300',false),($1,$5,'Supervisor','SUPERVISOR','0400',false),($1,$6,'Gestor 2','GESTOR','0301',false)", [A, U.A2, U.A3, U.A4, U.A5, U.A6]);
const amb = (await como(U.A1, "insert into ambientes(condominio_id,codigo,nome) values ($1,'H','Hall') returning id", [A])).rows[0].id;
const eq = (await como(U.A4, "insert into equipamentos(condominio_id,ambiente_id,nome) values ($1,$2,'Bomba 1') returning id", [A, amb])).rows[0].id;
const linha = async id => (await db.query('select * from ocorrencias where id=$1', [id])).rows[0];

console.log('A19 · Numeração de OS');
await teste('cria OS e numera OS-AAAA-0001, OS-AAAA-0002', async () => {
  const a = (await como(U.A4, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo) values ($1,'PREVENTIVA',$2,'Limpeza') returning numero", [A, eq])).rows[0].numero;
  const b = (await como(U.A2, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo) values ($1,'CORRETIVA',$2,'Ruído') returning numero", [A, eq])).rows[0].numero;
  igual([a, b], [`OS-${ano}-0001`, `OS-${ano}-0002`], 'números');
});
await teste('cotação avulsa numera CT-AAAA-0001', async () => igual((await como(U.A4, "insert into ocorrencias(condominio_id,titulo,origem) values ($1,'Pintura','AVULSA') returning processo", [A])).rows[0].processo, `CT-${ano}-0001`, 'processo'));

console.log('A20 · Fluxo normal com as duas aprovações');
const oc = (await como(U.A5, "insert into ocorrencias(condominio_id,ambiente_id,titulo) values ($1,$2,'Vazamento') returning id, processo", [A, amb])).rows[0];
await teste('supervisor abre a ocorrência e leva para Em cotação', async () => { await como(U.A5, "update ocorrencias set status='COTACAO' where id=$1", [oc.id]); igual((await linha(oc.id)).status, 'COTACAO', 'status'); });
await como(U.A4, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor) values ($1,$2,1,'Hidro A',350),($1,$2,2,'Hidro B',420)", [A, oc.id]);
await teste('não vai para aprovação sem proposta escolhida', () => deveFalhar(como(U.A5, "update ocorrencias set status='APROVACAO' where id=$1", [oc.id]), 'Escolha uma proposta'));
await teste('gestor escolhe a proposta 1: valor vem da proposta (350)', async () => {
  await como(U.A4, "update ocorrencias set proposta_escolhida=1, status='APROVACAO' where id=$1", [oc.id]);
  const r = await linha(oc.id); igual([r.status, Number(r.valor_aprovado)], ['APROVACAO', 350], 'status/valor');
});
await teste('só a aprovação do gestor não basta para executar', async () => {
  await como(U.A4, `update ocorrencias set aprov_gestor='{"ok":true}' where id=$1`, [oc.id]);
  await deveFalhar(como(U.A4, "update ocorrencias set status='EXECUCAO' where id=$1", [oc.id]), 'precisam aprovar');
});
await teste('recusa do síndico (ok=false) impede a execução', async () => {
  await como(U.A3, `update ocorrencias set aprov_sindico='{"ok":false,"obs":"caro"}' where id=$1`, [oc.id]);
  await deveFalhar(como(U.A4, "update ocorrencias set status='EXECUCAO' where id=$1", [oc.id]), 'precisam aprovar');
});
await teste('trocar a proposta zera as aprovações', async () => {
  await como(U.A4, "update ocorrencias set proposta_escolhida=2 where id=$1", [oc.id]);
  const r = await linha(oc.id); igual([Number(r.valor_aprovado), r.aprov_gestor, r.aprov_sindico], [420, null, null], 'valor/aprov');
});
await teste('gestor e síndico aprovam e o supervisor leva para Em execução', async () => {
  await como(U.A4, `update ocorrencias set aprov_gestor='{"ok":true}' where id=$1`, [oc.id]);
  await como(U.A3, `update ocorrencias set aprov_sindico='{"ok":true}' where id=$1`, [oc.id]);
  await como(U.A5, "update ocorrencias set status='EXECUCAO' where id=$1", [oc.id]);
  const r = await linha(oc.id); igual([r.status, r.aprov_gestor.por, r.aprov_sindico.por, r.contratada_em], ['EXECUCAO', U.A4, U.A3, null], 'execução');
});
await teste('em execução o valor não muda', () => deveFalhar(como(U.A4, "update ocorrencias set proposta_escolhida=1 where id=$1", [oc.id]), 'não mudam'));
await teste('concluir grava concluida_em pelo banco (o do navegador é ignorado)', async () => {
  await como(U.A5, "update ocorrencias set status='CONCLUIDA', concluida_em='2000-01-01' where id=$1", [oc.id]);
  const r = await linha(oc.id); igual([r.status, new Date(r.concluida_em).getFullYear()], ['CONCLUIDA', ano], 'conclusão');
});
await teste('supervisor não reabre; gestor reabre e a conclusão é limpa', async () => {
  await deveFalhar(como(U.A5, "update ocorrencias set status='EXECUCAO' where id=$1", [oc.id]), 'Só gestor');
  await como(U.A4, "update ocorrencias set status='EXECUCAO' where id=$1", [oc.id]);
  igual([(await linha(oc.id)).status, (await linha(oc.id)).concluida_em], ['EXECUCAO', null], 'reaberta');
});
await teste('Concluída só a partir de Em execução', async () => {
  const x = (await como(U.A5, "insert into ocorrencias(condominio_id,titulo) values ($1,'Teste') returning id", [A])).rows[0].id;
  await deveFalhar(como(U.A4, "update ocorrencias set status='CONCLUIDA' where id=$1", [x]), 'Não é possível passar de Aberta para Concluída');
});
await teste('supervisor não cancela; gestor cancela', async () => {
  const x = (await como(U.A5, "insert into ocorrencias(condominio_id,titulo) values ($1,'Duplicada') returning id", [A])).rows[0].id;
  await deveFalhar(como(U.A5, "update ocorrencias set status='CANCELADA' where id=$1", [x]), 'Só gestor');
  await como(U.A4, "update ocorrencias set status='CANCELADA' where id=$1", [x]);
});

console.log('A20 · Aprovação: pessoas diferentes e carimbo do banco');
const ct = (await como(U.A4, "select id from ocorrencias where origem='AVULSA'")).rows[0].id;
await como(U.A4, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor) values ($1,$2,1,'Pinta Já',1500.50)", [A, ct]);
await como(U.A4, "update ocorrencias set proposta_escolhida=1, status='APROVACAO' where id=$1", [ct]);
await teste('o "em" e o "por" enviados pelo navegador são descartados', async () => {
  await como(U.A4, `update ocorrencias set aprov_gestor='{"ok":true,"por":"${U.A3}","em":"2000-01-01"}' where id=$1`, [ct]);
  const g = (await linha(ct)).aprov_gestor; igual([g.por, new Date(g.em).getFullYear()], [U.A4, ano], 'carimbo');
});
await teste('o mesmo gestor não aprova como síndico (não é síndico)', () => deveFalhar(como(U.A4, `update ocorrencias set aprov_sindico='{"ok":true}' where id=$1`, [ct]), 'síndico'));
await teste('aprovação fora de Aguardando aprovação é recusada', async () => {
  const x = (await como(U.A5, "insert into ocorrencias(condominio_id,titulo) values ($1,'Sem cotação') returning id", [A])).rows[0].id;
  await deveFalhar(como(U.A4, `update ocorrencias set aprov_gestor='{"ok":true}' where id=$1`, [x]), 'Aguardando aprovação');
});
await teste('cotação avulsa com as duas aprovações vira Contratada (contratada_em pelo banco)', async () => {
  await como(U.A3, `update ocorrencias set aprov_sindico='{"ok":true}' where id=$1`, [ct]);
  await como(U.A4, "update ocorrencias set status='EXECUCAO' where id=$1", [ct]);
  const r = await linha(ct); igual([r.status, Number(r.valor_aprovado), !!r.contratada_em], ['EXECUCAO', 1500.5, true], 'contratada');
});
await teste('mensagem de valor em formato brasileiro (R$ 1.500,50)', async () => {
  const x = (await como(U.A4, "insert into ocorrencias(condominio_id,titulo) values ($1,'Valor') returning id", [A])).rows[0].id;
  await como(U.A4, "insert into propostas(condominio_id,ocorrencia_id,numero,empresa,valor) values ($1,$2,1,'Z',1500.50)", [A, x]);
  await deveFalhar(como(U.A4, "update ocorrencias set proposta_escolhida=1, valor_aprovado=150050 where id=$1", [x]), 'R$ 1.500,50');
});

console.log('A20 · OS ligada a ocorrência');
await teste('OS não se liga a ocorrência que não está Em execução', async () => {
  const x = (await como(U.A5, "insert into ocorrencias(condominio_id,titulo) values ($1,'Sem aprovação') returning id", [A])).rows[0].id;
  await deveFalhar(como(U.A4, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo,ocorrencia_id) values ($1,'CORRETIVA',$2,'x',$3)", [A, eq, x]), 'Em execução');
});
await teste('OS se liga a ocorrência Em execução', async () => { await como(U.A4, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo,ocorrencia_id) values ($1,'CORRETIVA',$2,'Trocar registro',$3)", [A, eq, oc.id]); });
await teste('OS não troca o vínculo para ocorrência não aprovada', async () => {
  const x = (await como(U.A5, "insert into ocorrencias(condominio_id,titulo) values ($1,'Outra') returning id", [A])).rows[0].id;
  await deveFalhar(como(U.A4, "update ordens_servico set ocorrencia_id=$2 where ocorrencia_id=$1", [oc.id, x]), 'Em execução');
});

fim();
