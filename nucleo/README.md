# ALTAVISTA — núcleo novo (multi-condomínio)

Convive com o sistema atual (Apps Script). Nada aqui foi contratado; o que tem custo aparece na tela **Custos e contratações**.

```
nucleo/db   banco Postgres: migrações + testes de isolamento (PGlite)
nucleo/app  app React (Vite, Tailwind, dnd-kit, motion)
```

## Rodar
```bash
cd nucleo/db  && npm install && npm test
cd nucleo/app && npm install && npm run dev
```
Sem `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` o app abre em **modo demonstração** (dados no navegador).

Usuários de demonstração (condomínio Unique Pinheiros). A tela de login só lista estes usuários em `npm run dev` ou com `?demo=1` no endereço (ex.: `/nucleo/demo/?demo=1`); no build publicado sem `?demo=1` a lista não aparece. No modo Supabase ela nunca aparece. Atenção: no modo demonstração os PINs continuam dentro do JavaScript (é o que permite entrar sem banco), então a demonstração nunca deve ter dados reais.

| Login | PIN | Perfil |
|---|---|---|
| 0001 | 2580 | Administrador |
| 0300 | 1234 | Gestor |
| 0200 | 1234 | Síndico (supervisor) |
| 0102 | 1111 | Zelador (colaborador) |

## Pronto nesta entrega
Login, guarda de rota por perfil e módulo, Início com botões e divisões arrastáveis (Favoritos, Personalizar, gaveta), Módulos do condomínio (ligar/desligar, modelos por porte), Custos e contratações, Voltar/Início, controle por perfil. Demais módulos aparecem como "em breve" e são construídos um a um (skill `altavista-modulo`).

## Regras que o banco garante (migração 0002, Lote 1: A19–A22)
- **Numeração**: OC-, CT- e OS-AAAA-NNNN por condomínio (OS voltou a ser criada; antes falhava sempre).
- **Fluxo da ocorrência/cotação** (mesma matriz do sistema atual): Aberta ↔ Em cotação → Aguardando aprovação (só com proposta escolhida) → Em execução/Contratada (só com gestor **e** síndico aprovando, pessoas diferentes) → Concluída. Cancelar, reabrir e reativar: só GESTOR+.
- **Aprovação carimbada pelo banco**: o app manda só `{"ok": true|false, "obs": "..."}`; `por` e `em` são de quem está logado. Trocar proposta ou valor derruba as aprovações; depois de aprovado o valor não muda; o valor aprovado é sempre o da proposta escolhida; propostas só mudam em Aberta/Em cotação.
- **OS**: ligada a ocorrência só se ela estiver Em execução. Colaborador e supervisor preenchem checklist, peças usadas (texto), tempo e observação; status, custo, prazo e responsável são do GESTOR+. Reabrir guarda o custo anterior no histórico.
- **Autoria**: `criado_por`, `historico.por`, `executado_por` e `custos_analise.por` são sempre de quem está logado.
- **Membros**: ninguém muda o próprio perfil, situação ou marca de síndico; o condomínio nunca fica sem ADMIN ativo; síndico aprovador não pode ser GESTOR nem ADMIN.
- **Storage**: bucket privado `arquivos`, caminho `<condominio_id>/<modulo>/<arquivo>`; ler/enviar só membros do condomínio da pasta, substituir/apagar GESTOR+.
- **Módulos do condomínio**: gravados pela função `salvar_modulos()` numa transação só.
- No app, toda tela passa por uma guarda de rota única (`App.tsx`): perfil abaixo do mínimo → "Sem acesso"; módulo desligado → "Módulo desligado".

## Migração 0003 — apagar condomínio
O dono do banco apaga um condomínio e tudo dele some (antes a auditoria tentava gravar durante a cascata e o banco recusava; algumas tabelas também não tinham cascata). A exclusão fica em `condominios_excluidos`. O app continua sem poder apagar condomínio.

## Catálogo único de módulos (A38)
`nucleo/catalogo-modulos.json` é a lista única de módulos do núcleo e do sistema atual. Ver `docs/contrato-de-modulo.md` e `node scripts/catalogo.mjs`.

`npm test` roda todos os arquivos `test/*.test.mjs` (isolamento, fluxo, permissões e os casos do agente de Qualidade).

Docs: `docs/contrato-de-modulo.md`, `docs/adr/`. Skills: `.claude/skills/`.
