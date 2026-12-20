-- =====================================================================
-- ALTAVISTA · Núcleo multi-condomínio · migração 0003
-- Correção sem custo encontrada no Lote 1: não era possível apagar um condomínio.
--
-- Causa 1: no delete em cascata, o gatilho tg_auditar das tabelas filhas tentava gravar
--          em "auditoria" com o condominio_id que acabava de ser apagado, e a FK recusava.
-- Causa 2: propostas, equipamentos, planos_preventivos e ordens_servico só tinham FKs
--          compostas (sem cascata) para outras tabelas do mesmo condomínio, e nenhuma FK
--          direta para condominios: a cascata parava nelas.
--
-- Quem apaga condomínio: só o dono do banco (SQL editor / service_role). Continua sem
-- política de delete para "authenticated" (o app não apaga condomínio).
-- A exclusão fica registrada em condominios_excluidos (fora do condomínio, não some junto).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Auditoria: no delete em cascata do condomínio não há onde gravar (o condomínio e a
--    auditoria dele somem juntos); o registro da exclusão vai para condominios_excluidos.
--    Em qualquer outro caso continua igual à 0001.
-- ---------------------------------------------------------------------
create or replace function public.tg_auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare linha jsonb := to_jsonb(coalesce(new, old));
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.condominios c where c.id = (linha->>'condominio_id')::uuid) then
    return old;
  end if;
  insert into public.auditoria(condominio_id, user_id, acao, tabela, registro, detalhe)
  values ((linha->>'condominio_id')::uuid, auth.uid(), lower(tg_op), tg_table_name, linha->>'id',
          case when tg_op = 'UPDATE' then jsonb_build_object('antes', to_jsonb(old), 'depois', to_jsonb(new)) else linha end);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- 2. Cascata completa: FK direta para condominios nas tabelas que só tinham FK composta.
--    As FKs compostas continuam (impedem ligar dados de condomínios diferentes).
-- ---------------------------------------------------------------------
alter table public.propostas          add constraint propostas_condominio_fkey          foreign key (condominio_id) references public.condominios(id) on delete cascade;
alter table public.equipamentos       add constraint equipamentos_condominio_fkey       foreign key (condominio_id) references public.condominios(id) on delete cascade;
alter table public.planos_preventivos add constraint planos_preventivos_condominio_fkey foreign key (condominio_id) references public.condominios(id) on delete cascade;
alter table public.ordens_servico     add constraint ordens_servico_condominio_fkey     foreign key (condominio_id) references public.condominios(id) on delete cascade;

-- ---------------------------------------------------------------------
-- 3. Registro das exclusões de condomínio (sem FK: sobrevive à exclusão).
--    RLS ligada e nenhuma política: só o dono do banco lê.
-- ---------------------------------------------------------------------
create table public.condominios_excluidos (
  id bigint generated always as identity primary key,
  condominio_id uuid not null,
  nome text not null,
  cnpj text,
  resumo jsonb not null,
  por_papel text not null default current_user,
  por_usuario uuid default auth.uid(),
  em timestamptz not null default now()
);
alter table public.condominios_excluidos enable row level security;
revoke all on public.condominios_excluidos from authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on public.condominios_excluidos from anon'; end if;
end $$;

create or replace function public.tg_condominio_excluido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.condominios_excluidos(condominio_id, nome, cnpj, resumo)
  values (old.id, old.nome, old.cnpj, jsonb_build_object(
    'membros',        (select count(*) from public.membros where condominio_id = old.id),
    'ocorrencias',    (select count(*) from public.ocorrencias where condominio_id = old.id),
    'ordens_servico', (select count(*) from public.ordens_servico where condominio_id = old.id),
    'equipamentos',   (select count(*) from public.equipamentos where condominio_id = old.id),
    'auditoria',      (select count(*) from public.auditoria where condominio_id = old.id)));
  return old;
end $$;
create trigger registrar_exclusao before delete on public.condominios for each row execute function public.tg_condominio_excluido();
