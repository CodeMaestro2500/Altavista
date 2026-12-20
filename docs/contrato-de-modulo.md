# Contrato de módulo

Todo módulo do ALTAVISTA cumpre estes pontos, para poder ser ligado ou desligado por condomínio sem quebrar o resto.

| Item | Regra |
|---|---|
| Identidade | `id` curto (2 a 12 letras minúsculas) e único no catálogo único `nucleo/catalogo-modulos.json` |
| Ligação | Ativo só se houver linha em `modulos_condominio` com `ativo = true` (o Início e o menu leem daí) |
| Permissão | Nível mínimo (COLABORADOR, SUPERVISOR, GESTOR, ADMIN); a tela e a RLS usam o mesmo nível |
| Dados | Tabelas próprias com `condominio_id`; liga a outros módulos só por FK composta `(id, condominio_id)` |
| Auditoria | Gatilho `tg_auditar` em toda tabela de negócio |
| Arquivos | Storage em `<condominio_id>/<modulo>/...` |
| Custo | Se depende de serviço pago, põe a chave do item no campo `custo` do módulo no JSON (o item fica em `CUSTOS`, `app/src/catalogo.ts`); nunca contrata sozinho |
| Navegação | Botão no Início; Voltar e Início na tela |
| Indicadores | Expõe números para o Dashboard (filtro por módulo) |
| Testes | Isolamento no banco + roteiro no e2e |

Módulos que dependem uns dos outros (ex.: Ocorrência → Cotação → Ordem de serviço) mostram o vínculo, mas cada um continua funcionando se o outro estiver desligado.

## Catálogo único (`nucleo/catalogo-modulos.json`)

Fonte de verdade da lista de módulos, para o núcleo novo e para o sistema atual (Apps Script). O app lê o arquivo em `app/src/catalogo.ts` (`MODULOS`, `GRUPOS`, `PERFIS_CONDOMINIO`, `FAVORITOS_PADRAO`, módulos de cada `CUSTOS`); o sistema atual recebe uma cópia gerada por script em `ADM_GRUPOS` … `ADM_PERFIS`.

Cada módulo, uma linha:

| Campo | Significado |
|---|---|
| `id` | identificador curto e único; é o que fica gravado em `modulos_condominio.modulo` |
| `grupo` | divisão do Início; precisa existir em `grupos` |
| `nome`, `descricao` | texto do botão (português, frase curta, sem jargão) |
| `nivel` | perfil mínimo: `COLABORADOR`, `SUPERVISOR`, `GESTOR` ou `ADMIN` (tela e RLS usam o mesmo) |
| `situacao` | `pronto` = funciona no núcleo novo · `atual` = funciona no sistema atual, migração pendente · `breve` = a construir |
| `fixo` | `true` = sempre ligado, não sai em "Módulos do condomínio" (só módulos de ADMIN) |
| `custo` | chaves dos itens de `CUSTOS` de que o módulo depende (`[]` = sem custo). Nada é contratado: o selo "$ tem custo" e a tela Custos se montam daqui |
| `icone`, `cor` | ícone (`ui/Icone.tsx`) e cor (`Cor`) no núcleo |
| `atual.tela`, `atual.icone` | tela que o botão abre no sistema atual (`''` = em breve) e ícone de lá |

Também no arquivo: `grupos` (nome, cor, `largo` = linha inteira), `perfis` (modelos por porte: `ligados`, ou `base` + `mais`, ou `todos` + `exceto`) e `favoritos_padrao`.

Comandos (em `nucleo/`):

```bash
node scripts/catalogo.mjs verificar                     # confere o JSON (também roda no npm test do db)
node scripts/catalogo.mjs comparar ../caminho/Code.gs   # tabela de diferenças com o sistema atual; sai com erro se houver
node scripts/catalogo.mjs gerar-gas > bloco.js          # bloco ADM_GRUPOS … ADM_PERFIS para colar no Code.gs
ALTAVISTA_CODE_GS=../caminho/Code.gs npm test           # (em nucleo/db) inclui a comparação com o sistema atual
```

Regra: módulo novo ou mudança de texto, nível ou situação se faz **só no JSON**; depois `gerar-gas` e colar no Code.gs. `comparar` tem de terminar sem diferenças antes de publicar os dois.

## Apagar um condomínio

Só o dono do banco (SQL editor / service_role) apaga: `delete from condominios where id = '<id>'`. Tudo do condomínio some em cascata (migração 0003) e a exclusão fica registrada em `condominios_excluidos` (nome, resumo, quem, quando), que só o dono do banco lê. Os arquivos do Storage em `<condominio_id>/...` não são apagados pelo banco: remova a pasta no Storage à parte.
