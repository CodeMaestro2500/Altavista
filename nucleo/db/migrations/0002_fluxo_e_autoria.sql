-- =====================================================================
-- ALTAVISTA · Núcleo multi-condomínio · migração 0002
-- Lote 1 do parecer de aprovação (19/12/2026): A19, A20, A21 e A22 (parte do banco).
--   A19  numeração de OS (tg_numerar corrigido: nenhuma OS era criada)
--   A20  fluxo da ocorrência/cotação no banco (mesma matriz do A1 do sistema atual)
--        e aprovação dupla carimbada pelo banco (o "por" não vem mais do navegador)
--   A21  autoria forçada, OS por nível, condomínio nunca fica sem ADMIN, Storage por pasta
--   A22  salvar_modulos() numa transação só (antes: delete + insert soltos no app)
--
-- Regra geral dos gatilhos: quando auth.uid() é nulo a chamada veio do próprio servidor
-- (SQL editor, service_role, migrações, carga inicial). Nesses casos as regras de fluxo
-- não se aplicam; para o papel "authenticated" (o app) elas valem sempre.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A19 · Numeração: IFs aninhados por tabela. Antes, "tg_table_name = 'ocorrencias' and new.processo"
-- era avaliado também em ordens_servico (que não tem "processo") e toda OS falhava.
-- create or replace mantém os gatilhos "numerar" da 0001 apontando para esta versão.
-- ---------------------------------------------------------------------
create or replace function public.tg_numerar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'ocorrencias' then
    if new.processo is null then
      new.processo := public.proximo_numero(new.condominio_id, case when new.origem = 'AVULSA' then 'CT' else 'OC' end);
    end if;
  elsif tg_table_name = 'ordens_servico' then
    if new.numero is null then
      new.numero := public.proximo_numero(new.condominio_id, 'OS');
    end if;
  end if;
  return new;
end $$;

-- Valor em reais no formato brasileiro (1.500,50), para mensagens e histórico
create or replace function public.brl(v numeric) returns text language sql immutable as $$
  select translate(to_char(v, 'FM999,999,999,990.00'), ',.', '.,')
$$;

-- Nome da etapa como aparece para o operador (mensagens de erro em português simples)
create or replace function public.etapa_nome(s text) returns text language sql immutable as $$
  select case s when 'ABERTA' then 'Aberta' when 'COTACAO' then 'Em cotação' when 'APROVACAO' then 'Aguardando aprovação'
                when 'EXECUCAO' then 'Em execução' when 'CONCLUIDA' then 'Concluída' when 'CANCELADA' then 'Cancelada'
                when 'ANDAMENTO' then 'Em andamento' when 'AGUARDANDO' then 'Aguardando' else coalesce(s, '?') end
$$;

-- ---------------------------------------------------------------------
-- A20 · Matriz de transições (a mesma do A1 / ocPodeIr_ do sistema atual)
--   ABERTA    → COTACAO, APROVACAO*, CANCELADA
--   COTACAO   → ABERTA, APROVACAO*, CANCELADA
--   APROVACAO → COTACAO, EXECUCAO**, CANCELADA
--   EXECUCAO  → CONCLUIDA, CANCELADA
--   CONCLUIDA → EXECUCAO (reabrir, só GESTOR+)
--   CANCELADA → ABERTA   (reativar, só GESTOR+)
--   *  só com proposta escolhida
--   ** só com aprovação do gestor E do síndico, "ok", de pessoas diferentes.
--      Para cotação avulsa, EXECUCAO = "Contratada" (contratada_em é preenchido aqui).
-- Cancelar também é só GESTOR+.
-- ---------------------------------------------------------------------
create or replace function public.ocorrencia_pode_ir(de text, para text) returns boolean language sql immutable as $$
  select (de, para) in (('ABERTA','COTACAO'), ('ABERTA','APROVACAO'), ('ABERTA','CANCELADA'),
                        ('COTACAO','ABERTA'), ('COTACAO','APROVACAO'), ('COTACAO','CANCELADA'),
                        ('APROVACAO','COTACAO'), ('APROVACAO','EXECUCAO'), ('APROVACAO','CANCELADA'),
                        ('EXECUCAO','CONCLUIDA'), ('EXECUCAO','CANCELADA'),
                        ('CONCLUIDA','EXECUCAO'), ('CANCELADA','ABERTA'))
$$;

-- Aprovação: o banco carimba quem aprovou e quando. O app manda só {"ok": true|false, "obs": "..."}.
-- Qualquer "por"/"em" enviado pelo navegador é descartado.
create or replace function public.tg_aprovacao() returns trigger language plpgsql security definer set search_path = public as $$
declare eu uuid := auth.uid();
begin
  if eu is null then return new; end if;

  if new.aprov_gestor is distinct from old.aprov_gestor then
    if not public.tem_nivel(new.condominio_id, 'GESTOR') then
      raise exception 'Só gestor ou administrador pode registrar a aprovação do gestor.';
    end if;
    if new.aprov_gestor is not null then
      if 'APROVACAO' not in (old.status, new.status) then
        raise exception 'A aprovação só é registrada com o processo em Aguardando aprovação.';
      end if;
      new.aprov_gestor := jsonb_build_object('por', eu, 'em', now(),
        'ok', coalesce(new.aprov_gestor->>'ok', 'true') <> 'false', 'obs', left(new.aprov_gestor->>'obs', 500));
    end if;
  end if;

  if new.aprov_sindico is distinct from old.aprov_sindico then
    if not public.eh_sindico(new.condominio_id) then
      raise exception 'Só o síndico deste condomínio pode registrar a aprovação do síndico.';
    end if;
    if new.aprov_sindico is not null then
      if 'APROVACAO' not in (old.status, new.status) then
        raise exception 'A aprovação só é registrada com o processo em Aguardando aprovação.';
      end if;
      new.aprov_sindico := jsonb_build_object('por', eu, 'em', now(),
        'ok', coalesce(new.aprov_sindico->>'ok', 'true') <> 'false', 'obs', left(new.aprov_sindico->>'obs', 500));
    end if;
  end if;

  -- compara com o que JÁ está gravado do outro lado (carimbado pelo banco), não com o que o navegador diz
  if new.aprov_gestor is not null and new.aprov_sindico is not null
     and new.aprov_gestor->>'por' = new.aprov_sindico->>'por' then
    raise exception 'Gestor e síndico precisam ser pessoas diferentes.';
  end if;
  return new;
end $$;
-- o gatilho "aprovacao" da 0001 continua (before update); esta versão substitui a função.

-- Fluxo da ocorrência / cotação avulsa. Roda DEPOIS de "aprovacao" (ordem alfabética dos gatilhos).
create or replace function public.tg_fluxo() returns trigger language plpgsql security definer set search_path = public as $$
declare eu uuid := auth.uid(); v numeric; gestor boolean;
begin
  if eu is null then return new; end if;
  gestor := public.tem_nivel(new.condominio_id, 'GESTOR');

  if tg_op = 'INSERT' then
    new.criado_por := eu;
    new.contratada_em := null; new.concluida_em := null;
    if new.status <> 'ABERTA' then raise exception 'Todo processo novo começa em Aberta.'; end if;
    if new.aprov_gestor is not null or new.aprov_sindico is not null or new.proposta_escolhida is not null or new.valor_aprovado is not null then
      raise exception 'Processo novo não pode vir com proposta escolhida, valor aprovado ou aprovação.';
    end if;
    return new;
  end if;

  -- UPDATE: identidade e autoria não mudam
  if new.criado_por is distinct from old.criado_por then raise exception 'O autor do processo não pode ser alterado.'; end if;
  if new.processo is distinct from old.processo or new.origem is distinct from old.origem then
    raise exception 'O número e a origem do processo não mudam.';
  end if;
  -- datas de contratação/conclusão são do banco, nunca do navegador
  new.contratada_em := old.contratada_em; new.concluida_em := old.concluida_em;

  -- Proposta escolhida e valor aprovado: só GESTOR+, só antes da execução, e o valor é o da proposta
  if new.proposta_escolhida is distinct from old.proposta_escolhida or new.valor_aprovado is distinct from old.valor_aprovado then
    if not gestor then raise exception 'Só gestor ou administrador escolhe a proposta e o valor.'; end if;
    if old.status in ('EXECUCAO','CONCLUIDA','CANCELADA') then
      raise exception 'Com o processo em %, a proposta e o valor não mudam.', public.etapa_nome(old.status);
    end if;
    if new.proposta_escolhida is not null then
      select p.valor into v from public.propostas p where p.ocorrencia_id = new.id and p.numero = new.proposta_escolhida;
      if not found then raise exception 'A proposta % não existe neste processo.', new.proposta_escolhida; end if;
      if v is not null then
        -- trocou a proposta sem mandar valor: o valor passa a ser o da proposta nova
        if new.valor_aprovado is null or (new.proposta_escolhida is distinct from old.proposta_escolhida
                                          and new.valor_aprovado is not distinct from old.valor_aprovado) then
          new.valor_aprovado := v;
        elsif new.valor_aprovado <> v then
          raise exception 'O valor aprovado tem de ser o da proposta escolhida (R$ %). Para mudar o valor, volte o processo para Em cotação e corrija a proposta.', public.brl(v);
        end if;
      end if;
    end if;
    -- valor ou proposta mudou: aprovações antigas caem (só fica a que foi dada agora, já sobre o valor novo)
    if new.proposta_escolhida is distinct from old.proposta_escolhida or new.valor_aprovado is distinct from old.valor_aprovado then
      if new.aprov_gestor is not distinct from old.aprov_gestor then new.aprov_gestor := null; end if;
      if new.aprov_sindico is not distinct from old.aprov_sindico then new.aprov_sindico := null; end if;
    end if;
  end if;

  -- Mudança de etapa
  if new.status is distinct from old.status then
    if not public.ocorrencia_pode_ir(old.status, new.status) then
      raise exception 'Não é possível passar de % para %.', public.etapa_nome(old.status), public.etapa_nome(new.status);
    end if;
    if (new.status = 'CANCELADA' or old.status in ('CONCLUIDA','CANCELADA')) and not gestor then
      raise exception 'Só gestor ou administrador cancela, reabre ou reativa um processo.';
    end if;
    if new.status = 'APROVACAO' and new.proposta_escolhida is null then
      raise exception 'Escolha uma proposta antes de pedir aprovação.';
    end if;
    if new.status = 'EXECUCAO' and old.status = 'APROVACAO' then
      if new.aprov_gestor is null or new.aprov_sindico is null
         or (new.aprov_gestor->>'ok') <> 'true' or (new.aprov_sindico->>'ok') <> 'true'
         or new.aprov_gestor->>'por' = new.aprov_sindico->>'por' then
        raise exception 'Para %, o gestor e o síndico (pessoas diferentes) precisam aprovar.',
          case when new.origem = 'AVULSA' then 'contratar' else 'executar' end;
      end if;
      if new.origem = 'AVULSA' then new.contratada_em := now(); end if;
    end if;
    if new.status = 'CONCLUIDA' then new.concluida_em := now(); end if;
    if old.status = 'CONCLUIDA' then new.concluida_em := null; end if;
    -- voltar para cotação ou reativar: as aprovações antigas não valem mais
    if new.status in ('COTACAO','ABERTA') then new.aprov_gestor := null; new.aprov_sindico := null; end if;
  end if;
  return new;
end $$;
create trigger fluxo before insert or update on public.ocorrencias for each row execute function public.tg_fluxo();

-- Propostas só mudam enquanto o processo está Aberto ou Em cotação (depois disso o valor está em aprovação ou aprovado).
create or replace function public.tg_proposta_travada() returns trigger language plpgsql security definer set search_path = public as $$
declare st text; oc uuid;
begin
  if tg_op = 'DELETE' then oc := old.ocorrencia_id; else oc := new.ocorrencia_id; end if;
  if auth.uid() is null then if tg_op = 'DELETE' then return old; end if; return new; end if;
  if tg_op = 'UPDATE' and new.ocorrencia_id is distinct from old.ocorrencia_id then
    raise exception 'A proposta não muda de processo.';
  end if;
  select o.status into st from public.ocorrencias o where o.id = oc;
  if found and st not in ('ABERTA','COTACAO') then
    raise exception 'Com o processo em %, as propostas não mudam. Volte para Em cotação para corrigir.', public.etapa_nome(st);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger travada before insert or update or delete on public.propostas for each row execute function public.tg_proposta_travada();

-- ---------------------------------------------------------------------
-- A20 + A21 · Ordens de serviço
--   - OS ligada a uma ocorrência só com a ocorrência Em execução (aprovada pelos dois)
--   - colaborador e supervisor: criam OS (Aberta, sem custo) e preenchem checklist, peças usadas (texto),
--     tempo e observação; status, custo, prazo, responsável e vínculos ficam com GESTOR+
--   - executado_por, iniciada_em e concluida_em são do banco
--   - reabrir guarda o custo anterior no histórico e zera custo/conclusão
-- ---------------------------------------------------------------------
create or replace function public.tg_os() returns trigger language plpgsql security definer set search_path = public as $$
declare eu uuid := auth.uid(); gestor boolean; st text;
begin
  if eu is null then return new; end if;
  gestor := public.tem_nivel(new.condominio_id, 'GESTOR');

  if new.ocorrencia_id is not null and (tg_op = 'INSERT' or new.ocorrencia_id is distinct from old.ocorrencia_id) then
    select o.status into st from public.ocorrencias o where o.id = new.ocorrencia_id and o.condominio_id = new.condominio_id;
    if st is distinct from 'EXECUCAO' then
      raise exception 'A OS só pode ser ligada a uma ocorrência Em execução (aprovada pelo gestor e pelo síndico). Situação atual: %.', public.etapa_nome(st);
    end if;
  end if;

  if tg_op = 'INSERT' then
    if not gestor and (new.status <> 'ABERTA' or new.custo is not null) then
      raise exception 'A OS nova começa em Aberta e sem custo; o custo é lançado pelo gestor.';
    end if;
    new.executado_por := case when new.status = 'CONCLUIDA' then eu end;
    new.iniciada_em := case when new.status in ('ANDAMENTO','CONCLUIDA') then now() end;
    new.concluida_em := case when new.status = 'CONCLUIDA' then now() end;
    return new;
  end if;

  -- UPDATE
  if not gestor and (new.status, new.custo, new.prazo, new.responsavel, new.titulo, new.tipo, new.equipamento_id, new.plano_id, new.ocorrencia_id,
                     new.executado_por, new.iniciada_em, new.concluida_em, new.numero, new.condominio_id)
                    is distinct from
                    (old.status, old.custo, old.prazo, old.responsavel, old.titulo, old.tipo, old.equipamento_id, old.plano_id, old.ocorrencia_id,
                     old.executado_por, old.iniciada_em, old.concluida_em, old.numero, old.condominio_id) then
    raise exception 'Você registra checklist, peças usadas, tempo e observação. Status, custo, prazo e responsável ficam com o gestor.';
  end if;
  if new.numero is distinct from old.numero then raise exception 'O número da OS não muda.'; end if;

  new.executado_por := old.executado_por; new.iniciada_em := old.iniciada_em; new.concluida_em := old.concluida_em;
  if new.status is distinct from old.status then
    if old.status in ('CONCLUIDA','CANCELADA') and new.status <> 'ABERTA' then
      raise exception 'OS % só pode ser reaberta (volta para Aberta).', lower(public.etapa_nome(old.status));
    end if;
    if new.status = 'ANDAMENTO' then new.iniciada_em := coalesce(old.iniciada_em, now()); end if;
    if new.status = 'CONCLUIDA' then new.concluida_em := now(); new.executado_por := eu; new.iniciada_em := coalesce(old.iniciada_em, now()); end if;
    if old.status = 'CONCLUIDA' then
      if old.custo is not null then
        insert into public.historico(condominio_id, tabela, registro, por, texto)
        values (new.condominio_id, 'ordens_servico', new.id, eu,
                'OS reaberta. Custo anterior R$ ' || public.brl(old.custo) || ', concluída em ' || to_char(old.concluida_em, 'DD/MM/YYYY HH24:MI') || '.');
      end if;
      new.custo := null; new.concluida_em := null; new.executado_por := null;
    end if;
  end if;
  return new;
end $$;
create trigger fluxo before insert or update on public.ordens_servico for each row execute function public.tg_os();

-- ---------------------------------------------------------------------
-- A21 · Autoria sempre de quem está logado
-- ---------------------------------------------------------------------
create or replace function public.tg_autoria_historico() returns trigger language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then new.por := auth.uid(); new.em := now();
  else new.por := old.por; new.em := old.em; end if;
  return new;
end $$;
create trigger autoria before insert or update on public.historico for each row execute function public.tg_autoria_historico();

-- custos_analise.por mostra o NOME de quem analisou (como já aparece na tela), sempre o do usuário logado
create or replace function public.tg_autoria_custos() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  new.por := (select m.nome from public.membros m where m.condominio_id = new.condominio_id and m.user_id = auth.uid());
  new.em := now();
  return new;
end $$;
create trigger autoria before insert or update on public.custos_analise for each row execute function public.tg_autoria_custos();

-- ---------------------------------------------------------------------
-- A21 · Membros
--   - ninguém muda o próprio perfil, situação (ativo) ou marca de síndico
--   - síndico aprovador não pode ser GESTOR nem ADMIN (mesma regra do A2: senão dois gestores aprovam sozinhos)
--   - o condomínio nunca fica sem ADMIN ativo
-- ---------------------------------------------------------------------
create or replace function public.tg_membros() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('INSERT','UPDATE') and new.sindico and new.perfil in ('GESTOR','ADMIN') then
    raise exception 'O síndico aprovador não pode ser gestor nem administrador: a aprovação dupla exige pessoas diferentes.';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and old.user_id = auth.uid()
     and (new.perfil, new.ativo, new.sindico, new.user_id, new.condominio_id) is distinct from (old.perfil, old.ativo, old.sindico, old.user_id, old.condominio_id) then
    raise exception 'Você não pode alterar o seu próprio perfil, situação ou marca de síndico. Peça a outro administrador.';
  end if;
  return new;
end $$;
create trigger regras before insert or update on public.membros for each row execute function public.tg_membros();

create or replace function public.tg_membros_admin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.condominios c where c.id = old.condominio_id)
     and not exists (select 1 from public.membros m where m.condominio_id = old.condominio_id and m.perfil = 'ADMIN' and m.ativo) then
    raise exception 'O condomínio precisa ter pelo menos um administrador ativo.';
  end if;
  return null;
end $$;
create trigger um_admin after update or delete on public.membros for each row execute function public.tg_membros_admin();

-- ---------------------------------------------------------------------
-- A21 · Storage (Supabase Storage, incluído no plano gratuito): bucket privado "arquivos",
-- caminho sempre <condominio_id>/<modulo>/<arquivo>. Ler e enviar: membro ativo do condomínio da pasta;
-- substituir e apagar: GESTOR+.
-- ---------------------------------------------------------------------
create or replace function public.pasta_condominio(caminho text) returns uuid language sql immutable as $$
  select case when split_part(caminho, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(caminho, '/', 1)::uuid end
$$;

insert into storage.buckets (id, name, public) values ('arquivos', 'arquivos', false) on conflict (id) do nothing;

create policy "altavista ler arquivos do condominio" on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and public.tem_nivel(public.pasta_condominio(name), 'COLABORADOR'));
create policy "altavista enviar arquivos do condominio" on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and public.tem_nivel(public.pasta_condominio(name), 'COLABORADOR') and split_part(name, '/', 3) <> '');
create policy "altavista substituir arquivos do condominio" on storage.objects for update to authenticated
  using (bucket_id = 'arquivos' and public.tem_nivel(public.pasta_condominio(name), 'GESTOR'))
  with check (bucket_id = 'arquivos' and public.tem_nivel(public.pasta_condominio(name), 'GESTOR'));
create policy "altavista apagar arquivos do condominio" on storage.objects for delete to authenticated
  using (bucket_id = 'arquivos' and public.tem_nivel(public.pasta_condominio(name), 'GESTOR'));

-- ---------------------------------------------------------------------
-- A22 · Módulos do condomínio gravados de uma vez (a função roda numa transação só:
-- se qualquer parte falhar, nada muda; antes o app apagava tudo e depois inseria).
-- SECURITY INVOKER: valem as políticas RLS (só ADMIN altera).
-- ---------------------------------------------------------------------
create or replace function public.salvar_modulos(c uuid, p_perfil text, p_ligados text[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.tem_nivel(c, 'ADMIN') then raise exception 'Só o administrador altera os módulos do condomínio.'; end if;
  if p_ligados is null or array_position(p_ligados, null) is not null then raise exception 'Lista de módulos inválida.'; end if;
  update public.condominios set perfil_modulos = coalesce(nullif(trim(p_perfil), ''), 'personalizado') where id = c;
  update public.modulos_condominio set ligado = false where condominio_id = c and not (modulo = any (p_ligados)) and ligado;
  insert into public.modulos_condominio (condominio_id, modulo, ligado)
    select c, x, true from (select distinct unnest(p_ligados) x) l
  on conflict (condominio_id, modulo) do update set ligado = true where public.modulos_condominio.ligado is distinct from true;
end $$;

grant execute on function public.salvar_modulos(uuid, text, text[]), public.pasta_condominio(text),
                          public.etapa_nome(text), public.brl(numeric), public.ocorrencia_pode_ir(text, text) to authenticated;
