# ADR-002 — Isolamento entre condomínios por RLS

**Situação:** aceita.

## Decisão
Um banco, um esquema, todas as tabelas com `condominio_id`. O isolamento é feito pelo Postgres (Row Level Security), não pelo app:
- `meus_condominios()` e `tem_nivel(condominio, nivel)` (security definer) leem `membros` do usuário logado;
- cada tabela tem política com o nível mínimo para ler e para escrever;
- FKs compostas `(id, condominio_id)` impedem ligar dados de condomínios diferentes;
- aprovação dupla (gestor + síndico, pessoas diferentes) garantida por gatilho; desde a migração 0002 o banco **carimba** quem aprovou (`por = auth.uid()`, `em = now()`) e ignora o que o navegador manda;
- fluxo da ocorrência/cotação no banco (gatilho `tg_fluxo`, a mesma matriz do sistema atual): nenhuma tela consegue pular a aprovação, mudar o valor depois de aprovado ou concluir sem passar por Em execução;
- autoria (`criado_por`, `historico.por`, `executado_por`, `custos_analise.por`) sempre de quem está logado;
- OS: custo e status só GESTOR+; condomínio nunca fica sem ADMIN ativo; ninguém muda o próprio perfil; síndico aprovador não pode ser GESTOR/ADMIN;
- Storage: políticas em `storage.objects` pela primeira pasta do caminho (`<condominio_id>/...`);
- chamadas sem usuário (`auth.uid()` nulo: SQL editor, service_role, migrações) não passam pelas regras de fluxo, só pelas restrições de tabela;
- auditoria por gatilho, sem update/delete.

## Verificação
`npm test` em `nucleo/db` roda todas as migrações num Postgres em WebAssembly (PGlite) e executa todos os `test/*.test.mjs`:
- `isolamento` (20): leitura e escrita cruzada bloqueadas, perfis, aprovação dupla, auditoria, preferências, caminho de arquivos;
- `fluxo` (22): numeração de OS, matriz de transições, aprovação carimbada, valor travado, OS ligada só a ocorrência Em execução;
- `permissoes` (25): OS por nível, membros/último admin, autoria, Storage por pasta, `salvar_modulos` em transação;
- `qa_extra` (21): as brechas achadas pelo agente de Qualidade, agora exigindo bloqueio.

## Alternativas descartadas
Um banco por condomínio (caro e difícil de manter); isolamento só no app (um erro de código vaza dados).
