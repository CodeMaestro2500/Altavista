---
name: altavista-modulo
description: Passo a passo para criar ou evoluir um módulo do ALTAVISTA no núcleo novo (banco + app), seguindo o contrato de módulo.
---
# Criar um módulo

Leia antes: `altavista-padroes` e `docs/contrato-de-modulo.md`.

1. **Catálogo** — acrescente o item em `nucleo/catalogo-modulos.json` (fonte única; o app lê dele e `node nucleo/scripts/catalogo.mjs gerar-gas` gera o bloco para o Code.gs): id, grupo, nome, descrição, ícone, cor, nível mínimo, `situacao` (`breve` enquanto não existe tela).
2. **Custo** — se o módulo depender de serviço pago, acrescente ou reutilize um item em `CUSTOS` com `modulos: [id]`. Use `bloqueia: true` só se o módulo não funcionar sem o serviço. Não contrate nada.
3. **Banco** — nova migração `nucleo/db/migrations/NNNN_<modulo>.sql`:
   - tabelas com `condominio_id`, PK `id`, `unique (id, condominio_id)`, FKs compostas;
   - incluir a tabela no laço de políticas RLS com o nível correto;
   - gatilhos `tg_atualizado` e `tg_auditar`; `tg_numerar` se tiver número.
4. **Teste de isolamento** — acrescentar casos em `nucleo/db/test/` (outro condomínio não lê, não escreve, não liga). `npm test` em `nucleo/db`.
5. **Dados** — métodos novos na interface `Repositorio` (`src/dados/tipos.ts`), implementados em `local.ts` (demonstração) e `supabase.ts`.
6. **Tela** — `src/telas/<Modulo>.tsx`, rota em `App.tsx`, `situacao: 'pronto'`.
7. **QA** — seguir `altavista-qa`.
