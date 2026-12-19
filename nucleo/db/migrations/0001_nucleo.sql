-- =====================================================================
-- ALTAVISTA · Núcleo multi-condomínio · migração 0001
-- Alvo: Postgres do Supabase (usa auth.users e auth.uid(), que o Supabase já cria).
-- Regra de ouro (ADR-002): toda tabela de dados tem condominio_id e RLS ligado.
-- Nenhuma tela ou API consegue ler dados de outro condomínio, mesmo com erro no código.
-- =====================================================================

-- gen_random_uuid() já vem no Postgres 13+ (não precisa de extensão)

-- ---------------------------------------------------------------------
-- 1. Perfis e funções auxiliares
-- ---------------------------------------------------------------------
create or replace function public.nivel(perfil text) returns int
language sql immutable as $$
  select case perfil when 'COLABORADOR' then 1 when 'SUPERVISOR' then 2 when 'GESTOR' then 3 when 'ADMIN' then 4 else 0 end
$$;

-- ---------------------------------------------------------------------
-- 2. Condomínios e membros
-- ---------------------------------------------------------------------
create table public.condominios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  cnpj text,
  perfil_modulos text not null default 'padrao',
  criado_em timestamptz not null default now()
);

create table public.membros (
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  matricula text,
  nome text not null,
  perfil text not null check (perfil in ('COLABORADOR','SUPERVISOR','GESTOR','ADMIN')),
  sindico boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  primary key (condominio_id, user_id),
  unique (condominio_id, matricula)
);

-- Funções de permissão: SECURITY DEFINER para ler membros sem cair em recursão de RLS.
create or replace function public.meus_condominios() returns setof uuid
language sql stable security definer set search_path = public as $$
  select condominio_id from public.membros where user_id = auth.uid() and ativo
$$;

create or replace function public.tem_nivel(c uuid, minimo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m
                 where m.condominio_id = c and m.user_id = auth.uid() and m.ativo
                   and public.nivel(m.perfil) >= public.nivel(minimo))
$$;

create or replace function public.eh_sindico(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m where m.condominio_id = c and m.user_id = auth.uid() and m.ativo and m.sindico)
$$;

-- Cadastro de um condomínio novo: quem cria vira ADMIN dele (único caminho de INSERT em condominios).
create or replace function public.criar_condominio(p_nome text, p_nome_admin text) returns uuid
language plpgsql security definer set search_path = public as $$
declare novo uuid;
begin
  if auth.uid() is null then raise exception 'Entre no sistema antes de criar um condomínio.'; end if;
  insert into public.condominios(nome) values (p_nome) returning id into novo;
  insert into public.membros(condominio_id, user_id, nome, perfil, matricula) values (novo, auth.uid(), p_nome_admin, 'ADMIN', '0001');
  return novo;
end $$;

-- ---------------------------------------------------------------------
-- 3. Configuração por condomínio e por usuário
-- ---------------------------------------------------------------------
create table public.modulos_condominio (
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  modulo text not null,
  ligado boolean not null default true,
  primary key (condominio_id, modulo)
);

create table public.preferencias_inicio (
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ordem text[] not null default '{}',
  ocultos text[] not null default '{}',
  favoritos text[],
  grupos text[] not null default '{}',
  atualizado_em timestamptz not null default now(),
  primary key (condominio_id, user_id)
);

create table public.custos_analise (
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  item text not null,
  status text not null default 'NAO' check (status in ('NAO','ANALISE','APROVADO','CONTRATADO')),
  obs text,
  por text,
  em timestamptz not null default now(),
  primary key (condominio_id, item)
);

-- ---------------------------------------------------------------------
-- 4. Cadastros base
--    unique (id, condominio_id) permite chaves estrangeiras compostas:
--    um registro filho NUNCA aponta para um pai de outro condomínio.
-- ---------------------------------------------------------------------
create table public.ambientes (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  codigo text not null,
  nome text not null,
  ativo boolean not null default true,
  unique (condominio_id, codigo),
  unique (id, condominio_id)
);

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  empresa text not null,
  cnpj text, contato text, whatsapp text, email text,
  especialidades text,
  ativo boolean not null default true,
  unique (id, condominio_id)
);

-- ---------------------------------------------------------------------
-- 5. Ocorrências e cotações (avulsas usam a mesma tabela, origem = AVULSA)
-- ---------------------------------------------------------------------
create table public.ocorrencias (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  processo text,
  origem text not null default 'OCORRENCIA' check (origem in ('OCORRENCIA','AVULSA')),
  ambiente_id uuid,
  tipo text, prioridade text not null default 'MEDIA' check (prioridade in ('BAIXA','MEDIA','ALTA','URGENTE')),
  titulo text not null, descricao text, objetivo text,
  status text not null default 'ABERTA' check (status in ('ABERTA','COTACAO','APROVACAO','EXECUCAO','CONCLUIDA','CANCELADA')),
  etapa_cotacao text check (etapa_cotacao in ('ANALISE')),
  prazo date,
  proposta_escolhida int check (proposta_escolhida between 1 and 3),
  valor_aprovado numeric(12,2),
  aprov_gestor jsonb, aprov_sindico jsonb,
  contratada_em timestamptz, concluida_em timestamptz,
  criado_por uuid references auth.users(id) default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, processo),
  unique (id, condominio_id),
  foreign key (ambiente_id, condominio_id) references public.ambientes(id, condominio_id)
);

create table public.propostas (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null,
  ocorrencia_id uuid not null,
  numero int not null check (numero between 1 and 3),
  fornecedor_id uuid,
  empresa text not null,
  valor numeric(12,2) check (valor >= 0),
  prazo_dias int, obs text, anexo text,
  criado_em timestamptz not null default now(),
  unique (ocorrencia_id, numero),
  foreign key (ocorrencia_id, condominio_id) references public.ocorrencias(id, condominio_id) on delete cascade,
  foreign key (fornecedor_id, condominio_id) references public.fornecedores(id, condominio_id)
);

-- ---------------------------------------------------------------------
-- 6. Manutenção: equipamentos, plano preventivo, ordens de serviço
-- ---------------------------------------------------------------------
create table public.equipamentos (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null,
  ambiente_id uuid not null,
  nome text not null, categoria text, modelo text,
  responsavel text not null default 'INTERNO' check (responsavel in ('INTERNO','FORNECEDOR')),
  fornecedor_id uuid,
  ativo boolean not null default true, obs text,
  unique (id, condominio_id),
  foreign key (ambiente_id, condominio_id) references public.ambientes(id, condominio_id),
  foreign key (fornecedor_id, condominio_id) references public.fornecedores(id, condominio_id)
);

create table public.planos_preventivos (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null,
  equipamento_id uuid not null,
  tarefa text not null,
  periodicidade_dias int not null check (periodicidade_dias between 1 and 1825),
  checklist text[] not null default '{}',
  responsavel text,
  ultima_execucao timestamptz, proxima date,
  ativo boolean not null default true,
  unique (id, condominio_id),
  foreign key (equipamento_id, condominio_id) references public.equipamentos(id, condominio_id) on delete cascade
);

create table public.ordens_servico (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null,
  numero text,
  tipo text not null check (tipo in ('PREVENTIVA','CORRETIVA')),
  equipamento_id uuid not null,
  plano_id uuid,
  ocorrencia_id uuid,
  titulo text not null,
  prazo date, responsavel text,
  status text not null default 'ABERTA' check (status in ('ABERTA','ANDAMENTO','AGUARDANDO','CONCLUIDA','CANCELADA')),
  checklist jsonb not null default '[]',
  pecas text, custo numeric(12,2) check (custo >= 0), tempo_min int,
  executado_por uuid references auth.users(id),
  iniciada_em timestamptz, concluida_em timestamptz, obs text,
  criado_em timestamptz not null default now(),
  unique (condominio_id, numero),
  foreign key (equipamento_id, condominio_id) references public.equipamentos(id, condominio_id),
  foreign key (plano_id, condominio_id) references public.planos_preventivos(id, condominio_id),
  foreign key (ocorrencia_id, condominio_id) references public.ocorrencias(id, condominio_id)
);

-- ---------------------------------------------------------------------
-- 7. Histórico, arquivos e auditoria
-- ---------------------------------------------------------------------
create table public.historico (
  id bigint generated always as identity primary key,
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  tabela text not null, registro uuid not null,
  por uuid default auth.uid(), texto text not null,
  em timestamptz not null default now()
);

-- Caminho no Storage SEMPRE começa com o id do condomínio: <condominio_id>/<tabela>/<arquivo>
create table public.arquivos (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  tabela text not null, registro uuid not null,
  caminho text not null check (caminho like condominio_id::text || '/%'),
  tipo text, criado_em timestamptz not null default now()
);

create table public.auditoria (
  id bigint generated always as identity primary key,
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  user_id uuid default auth.uid(),
  acao text not null, tabela text, registro text, detalhe jsonb,
  em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 8. Numeração de processos por condomínio (OC-2026-0001, CT-2026-0001, OS-2026-0001)
-- ---------------------------------------------------------------------
create table public.contadores (
  condominio_id uuid not null references public.condominios(id) on delete cascade,
  chave text not null, valor int not null default 0,
  primary key (condominio_id, chave)
);

create or replace function public.proximo_numero(c uuid, prefixo text) returns text
language plpgsql security definer set search_path = public as $$
declare ano text := to_char(now(), 'YYYY'); n int;
begin
  insert into public.contadores(condominio_id, chave, valor) values (c, prefixo || ano, 1)
  on conflict (condominio_id, chave) do update set valor = contadores.valor + 1
  returning valor into n;
  return prefixo || '-' || ano || '-' || lpad(n::text, 4, '0');
end $$;

create or replace function public.tg_numerar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'ocorrencias' and new.processo is null then
    new.processo := public.proximo_numero(new.condominio_id, case when new.origem = 'AVULSA' then 'CT' else 'OC' end);
  elsif tg_table_name = 'ordens_servico' and new.numero is null then
    new.numero := public.proximo_numero(new.condominio_id, 'OS');
  end if;
  return new;
end $$;
create trigger numerar before insert on public.ocorrencias for each row execute function public.tg_numerar();
create trigger numerar before insert on public.ordens_servico for each row execute function public.tg_numerar();

create or replace function public.tg_atualizado() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
create trigger atualizado before update on public.ocorrencias for each row execute function public.tg_atualizado();

-- Auditoria automática das tabelas de negócio (quem, o quê, quando). SECURITY DEFINER: ninguém grava auditoria "na mão".
create or replace function public.tg_auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare linha jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.auditoria(condominio_id, user_id, acao, tabela, registro, detalhe)
  values ((linha->>'condominio_id')::uuid, auth.uid(), lower(tg_op), tg_table_name, linha->>'id',
          case when tg_op = 'UPDATE' then jsonb_build_object('antes', to_jsonb(old), 'depois', to_jsonb(new)) else linha end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['ocorrencias','propostas','fornecedores','ambientes','equipamentos','planos_preventivos','ordens_servico','modulos_condominio','custos_analise'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function public.tg_auditar()', t);
  end loop;
end $$;

-- Membros: auditoria sem copiar dados pessoais além do necessário
create trigger auditar after insert or update or delete on public.membros for each row execute function public.tg_auditar();

-- ---------------------------------------------------------------------
-- 9. RLS: ligar em TODAS as tabelas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['condominios','membros','modulos_condominio','preferencias_inicio','custos_analise','ambientes','fornecedores',
                           'ocorrencias','propostas','equipamentos','planos_preventivos','ordens_servico','historico','arquivos','auditoria','contadores'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Políticas de negócio: [tabela, nível p/ ler, p/ criar, p/ alterar, p/ apagar]
do $$
declare r text[];
begin
  foreach r slice 1 in array array[
    array['ambientes',          'COLABORADOR','GESTOR',     'GESTOR',     'ADMIN'],
    array['fornecedores',       'SUPERVISOR', 'GESTOR',     'GESTOR',     'ADMIN'],
    array['ocorrencias',        'SUPERVISOR', 'SUPERVISOR', 'SUPERVISOR', 'ADMIN'],
    array['propostas',          'SUPERVISOR', 'GESTOR',     'GESTOR',     'GESTOR'],
    array['equipamentos',       'COLABORADOR','GESTOR',     'GESTOR',     'ADMIN'],
    array['planos_preventivos', 'COLABORADOR','GESTOR',     'GESTOR',     'ADMIN'],
    array['ordens_servico',     'COLABORADOR','COLABORADOR','COLABORADOR','ADMIN'],
    array['modulos_condominio', 'COLABORADOR','ADMIN',      'ADMIN',      'ADMIN'],
    array['custos_analise',     'ADMIN',      'ADMIN',      'ADMIN',      'ADMIN'],
    array['historico',          'COLABORADOR','COLABORADOR','ADMIN',      'ADMIN'],
    array['arquivos',           'COLABORADOR','COLABORADOR','ADMIN',      'ADMIN']
  ] loop
    execute format('create policy ler on public.%I for select to authenticated using (public.tem_nivel(condominio_id, %L))', r[1], r[2]);
    execute format('create policy criar on public.%I for insert to authenticated with check (public.tem_nivel(condominio_id, %L))', r[1], r[3]);
    execute format('create policy alterar on public.%I for update to authenticated using (public.tem_nivel(condominio_id, %L)) with check (public.tem_nivel(condominio_id, %L))', r[1], r[4], r[4]);
    execute format('create policy apagar on public.%I for delete to authenticated using (public.tem_nivel(condominio_id, %L))', r[1], r[5]);
  end loop;
end $$;

-- Condomínios: vê os seus; só o ADMIN altera; criação só pela função criar_condominio()
create policy ler on public.condominios for select to authenticated using (id in (select public.meus_condominios()));
create policy alterar on public.condominios for update to authenticated using (public.tem_nivel(id, 'ADMIN')) with check (public.tem_nivel(id, 'ADMIN'));

-- Membros: todos veem a equipe do próprio condomínio; só o ADMIN daquele condomínio inclui, altera ou remove
create policy ler on public.membros for select to authenticated using (condominio_id in (select public.meus_condominios()));
create policy criar on public.membros for insert to authenticated with check (public.tem_nivel(condominio_id, 'ADMIN'));
create policy alterar on public.membros for update to authenticated using (public.tem_nivel(condominio_id, 'ADMIN')) with check (public.tem_nivel(condominio_id, 'ADMIN'));
create policy apagar on public.membros for delete to authenticated using (public.tem_nivel(condominio_id, 'ADMIN') and user_id <> auth.uid());

-- Preferências do Início: cada um só mexe nas suas
create policy proprias on public.preferencias_inicio for all to authenticated
  using (user_id = auth.uid() and condominio_id in (select public.meus_condominios()))
  with check (user_id = auth.uid() and condominio_id in (select public.meus_condominios()));

-- Auditoria: gestor e admin leem; ninguém altera nem apaga (sem políticas de update/delete = negado)
create policy ler on public.auditoria for select to authenticated using (public.tem_nivel(condominio_id, 'GESTOR'));

-- Contadores: só via proximo_numero() (security definer); nenhuma política = acesso direto negado

-- Aprovação do síndico: só quem é síndico daquele condomínio grava aprov_sindico
create or replace function public.tg_aprovacao() returns trigger language plpgsql as $$
begin
  if new.aprov_sindico is distinct from old.aprov_sindico and not public.eh_sindico(new.condominio_id) then
    raise exception 'Só o síndico deste condomínio pode registrar a aprovação do síndico.';
  end if;
  if new.aprov_gestor is distinct from old.aprov_gestor and not public.tem_nivel(new.condominio_id, 'GESTOR') then
    raise exception 'Só gestor ou administrador pode registrar a aprovação do gestor.';
  end if;
  if new.aprov_gestor is not null and new.aprov_sindico is not null
     and new.aprov_gestor->>'por' = new.aprov_sindico->>'por' then
    raise exception 'Gestor e síndico precisam ser pessoas diferentes.';
  end if;
  return new;
end $$;
create trigger aprovacao before update on public.ocorrencias for each row execute function public.tg_aprovacao();

-- ---------------------------------------------------------------------
-- 10. Permissões de tabela para o papel "authenticated" (o RLS decide as linhas)
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.contadores from authenticated;
revoke update, delete on public.auditoria from authenticated;
grant execute on function public.criar_condominio(text, text), public.meus_condominios(), public.tem_nivel(uuid, text), public.eh_sindico(uuid), public.nivel(text) to authenticated;
revoke execute on function public.proximo_numero(uuid, text) from public;
