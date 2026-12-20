// A21 (OS por nível, autoria, membros, Storage) e A22 (salvar_modulos numa transação).
import { abrirBanco, ferramentas, U } from './_comum.mjs';
const db = await abrirBanco();
const { como, teste, deveFalhar, igual, fim } = ferramentas(db);
for (const id of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [id]);

// A1 admin · A2 zelador · A3 síndico · A4 gestor · A5 supervisor · B1 admin do condomínio B
const A = (await como(U.A1, "select public.criar_condominio('Unique','Admin') id")).rows[0].id;
const B = (await como(U.B1, "select public.criar_condominio('Condomínio B','Admin B') id")).rows[0].id;
await como(U.A1, "insert into membros(condominio_id,user_id,nome,perfil,matricula,sindico) values ($1,$2,'Zelador','COLABORADOR','0102',false),($1,$3,'Sindico','SUPERVISOR','0200',true),($1,$4,'Gestor','GESTOR','0300',false),($1,$5,'Supervisor','SUPERVISOR','0400',false)", [A, U.A2, U.A3, U.A4, U.A5]);
const amb = (await como(U.A1, "insert into ambientes(condominio_id,codigo,nome) values ($1,'H','Hall') returning id", [A])).rows[0].id;
const eq = (await como(U.A4, "insert into equipamentos(condominio_id,ambiente_id,nome) values ($1,$2,'Bomba 1') returning id", [A, amb])).rows[0].id;
const os = (await como(U.A2, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo) values ($1,'PREVENTIVA',$2,'Limpeza do filtro') returning id", [A, eq])).rows[0].id;
const linhaOS = async () => (await db.query('select * from ordens_servico where id=$1', [os])).rows[0];

console.log('A21 · Ordem de serviço por nível');
await teste('colaborador preenche checklist, peças usadas e observação', async () => {
  await como(U.A2, `update ordens_servico set checklist='[{"item":"filtro","ok":true}]', pecas='1 vedação', obs='feito', tempo_min=30 where id=$1`, [os]);
  igual((await linhaOS()).pecas, '1 vedação', 'peças');
});
await teste('colaborador gravando custo → erro', () => deveFalhar(como(U.A2, 'update ordens_servico set custo=150 where id=$1', [os]), 'ficam com o gestor'));
await teste('colaborador mudando status → erro', () => deveFalhar(como(U.A2, "update ordens_servico set status='CONCLUIDA' where id=$1", [os]), 'ficam com o gestor'));
await teste('colaborador criando OS com custo → erro', () => deveFalhar(como(U.A2, "insert into ordens_servico(condominio_id,tipo,equipamento_id,titulo,custo) values ($1,'CORRETIVA',$2,'x',10)", [A, eq]), 'sem custo'));
await teste('supervisor também não grava custo', () => deveFalhar(como(U.A5, 'update ordens_servico set custo=150 where id=$1', [os]), 'ficam com o gestor'));
await teste('gestor conclui com custo: executado_por = gestor, mesmo enviando outro', async () => {
  await como(U.A4, "update ordens_servico set status='CONCLUIDA', custo=150.5, executado_por=$2 where id=$1", [os, U.A2]);
  const r = await linhaOS(); igual([r.status, Number(r.custo), r.executado_por, !!r.concluida_em], ['CONCLUIDA', 150.5, U.A4, true], 'conclusão');
});
await teste('OS concluída só volta para Aberta', () => deveFalhar(como(U.A4, "update ordens_servico set status='ANDAMENTO' where id=$1", [os]), 'reaberta'));
await teste('reabrir guarda "custo anterior R$ 150,50" no histórico e zera custo e conclusão', async () => {
  await como(U.A4, "update ordens_servico set status='ABERTA' where id=$1", [os]);
  const r = await linhaOS(); igual([r.custo, r.concluida_em, r.executado_por], [null, null, null], 'zerado');
  const h = (await db.query("select texto, por from historico where registro=$1", [os])).rows[0];
  if (!h || !h.texto.includes('Custo anterior R$ 150,50') || h.por !== U.A4) throw new Error('histórico: ' + JSON.stringify(h));
});
await teste('número da OS não muda', () => deveFalhar(como(U.A4, "update ordens_servico set numero='OS-1999-0001' where id=$1", [os]), 'não muda'));

console.log('A21 · Membros');
await teste('último admin se rebaixando → erro', () => deveFalhar(como(U.A1, "update membros set perfil='COLABORADOR' where user_id=$1 and condominio_id=$2", [U.A1, A]), 'próprio perfil'));
await teste('admin não se desativa', () => deveFalhar(como(U.A1, 'update membros set ativo=false where user_id=$1 and condominio_id=$2', [U.A1, A]), 'próprio perfil'));
await teste('com dois admins, um rebaixa o outro; o que sobra não se rebaixa nem é rebaixado', async () => {
  await como(U.A1, "update membros set perfil='ADMIN' where user_id=$1 and condominio_id=$2", [U.A4, A]);
  await como(U.A4, "update membros set perfil='GESTOR' where user_id=$1 and condominio_id=$2", [U.A1, A]);
  await deveFalhar(como(U.A4, "update membros set perfil='GESTOR' where user_id=$1 and condominio_id=$2", [U.A4, A]), 'próprio perfil');
  await deveFalhar(db.query("update membros set perfil='GESTOR' where user_id=$1 and condominio_id=$2", [U.A4, A]), 'pelo menos um administrador');
  await deveFalhar(db.query("delete from membros where user_id=$1 and condominio_id=$2", [U.A4, A]), 'pelo menos um administrador');
  await db.query("update membros set perfil='ADMIN' where user_id=$1 and condominio_id=$2", [U.A1, A]);
  await como(U.A1, "update membros set perfil='GESTOR' where user_id=$1 and condominio_id=$2", [U.A4, A]);
  igual((await db.query("select user_id from membros where condominio_id=$1 and perfil='ADMIN'", [A])).rows.map(r => r.user_id), [U.A1], 'admins');
});
await teste('gestor ou admin não pode ser marcado como síndico', () => deveFalhar(como(U.A1, 'update membros set sindico=true where user_id=$1 and condominio_id=$2', [U.A4, A]), 'síndico aprovador não pode ser'));
await teste('síndico não pode ser promovido a gestor sem tirar a marca', () => deveFalhar(como(U.A1, "update membros set perfil='GESTOR' where user_id=$1 and condominio_id=$2", [U.A3, A]), 'síndico aprovador não pode ser'));
await teste('admin marca o supervisor como síndico (caminho normal)', async () => { await como(U.A1, 'update membros set sindico=true where user_id=$1 and condominio_id=$2', [U.A5, A]); });

console.log('A21 · Autoria em Custos');
await teste('custos_analise.por é o nome de quem está logado', async () => {
  await como(U.A1, "insert into custos_analise(condominio_id,item,status,por) values ($1,'ia','ANALISE','Fulano')", [A]);
  igual((await db.query("select por from custos_analise where item='ia'")).rows[0].por, 'Admin', 'por');
});

console.log('A21 · Storage por pasta do condomínio');
const B2 = (await como(U.B1, "select public.criar_condominio('Condomínio B2','Admin B') id")).rows[0].id;
await teste('zelador envia foto na pasta do próprio condomínio', async () => { await como(U.A2, "insert into storage.objects(bucket_id,name) values ('arquivos',$1)", [`${A}/ocorrencias/foto.jpg`]); });
await teste('arquivo em pasta de outro condomínio → negado', () => deveFalhar(como(U.A2, "insert into storage.objects(bucket_id,name) values ('arquivos',$1)", [`${B2}/ocorrencias/foto.jpg`]), 'row-level security'));
await teste('pasta que não é de condomínio → negado', () => deveFalhar(como(U.A2, "insert into storage.objects(bucket_id,name) values ('arquivos','qualquer/coisa/x.jpg')"), 'row-level security'));
await teste('admin de B2 não lê arquivos de A', async () => {
  await como(U.B1, "insert into storage.objects(bucket_id,name) values ('arquivos',$1)", [`${B2}/manut/manual.pdf`]);
  igual((await como(U.B1, 'select name from storage.objects')).rows.map(r => r.name), [`${B2}/manut/manual.pdf`], 'objetos');
});
await teste('zelador não apaga arquivo (apagar é GESTOR+)', async () => {
  await como(U.A2, 'delete from storage.objects');
  igual((await db.query('select count(*)::int n from storage.objects where name like $1', [A + '/%'])).rows[0].n, 1, 'arquivos de A');
});

console.log('A22 · salvar_modulos em transação');
await como(U.A1, "select public.salvar_modulos($1,'padrao',array['dash','limpeza','manut','mods','custos'])", [A]);
const ligados = async () => (await db.query('select modulo from modulos_condominio where condominio_id=$1 and ligado order by modulo', [A])).rows.map(r => r.modulo);
await teste('admin salva os módulos ligados', async () => igual(await ligados(), ['custos', 'dash', 'limpeza', 'manut', 'mods'], 'ligados'));
await teste('desligar um módulo não apaga a linha (ligado = false)', async () => {
  await como(U.A1, "select public.salvar_modulos($1,'',array['dash','manut','mods','custos'])", [A]);
  igual(await ligados(), ['custos', 'dash', 'manut', 'mods'], 'ligados');
  igual((await db.query("select perfil_modulos p from condominios where id=$1", [A])).rows[0].p, 'personalizado', 'perfil');
});
await teste('falha simulada no insert não desliga os módulos', async () => {
  await db.exec(`create function public.tg_falha_teste() returns trigger language plpgsql as $$ begin if new.modulo = 'falhar' then raise exception 'falha simulada'; end if; return new; end $$;
                 create trigger falha_teste before insert on public.modulos_condominio for each row execute function public.tg_falha_teste();`);
  await deveFalhar(como(U.A1, "select public.salvar_modulos($1,'x',array['dash','falhar'])", [A]), 'falha simulada');
  await db.exec('drop trigger falha_teste on public.modulos_condominio; drop function public.tg_falha_teste();');
  igual(await ligados(), ['custos', 'dash', 'manut', 'mods'], 'ligados depois da falha');
});
await teste('gestor não salva módulos', () => deveFalhar(como(U.A4, "select public.salvar_modulos($1,'x',array['dash'])", [A]), 'Só o administrador'));

fim();
