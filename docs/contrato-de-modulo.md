# Contrato de módulo

Todo módulo do ALTAVISTA cumpre estes pontos, para poder ser ligado ou desligado por condomínio sem quebrar o resto.

| Item | Regra |
|---|---|
| Identidade | `id` curto e único no catálogo (`catalogo.ts`) |
| Ligação | Ativo só se houver linha em `modulos_condominio` com `ativo = true` (o Início e o menu leem daí) |
| Permissão | Nível mínimo (COLABORADOR, SUPERVISOR, GESTOR, ADMIN); a tela e a RLS usam o mesmo nível |
| Dados | Tabelas próprias com `condominio_id`; liga a outros módulos só por FK composta `(id, condominio_id)` |
| Auditoria | Gatilho `tg_auditar` em toda tabela de negócio |
| Arquivos | Storage em `<condominio_id>/<modulo>/...` |
| Custo | Se depende de serviço pago, declara em `CUSTOS`; nunca contrata sozinho |
| Navegação | Botão no Início; Voltar e Início na tela |
| Indicadores | Expõe números para o Dashboard (filtro por módulo) |
| Testes | Isolamento no banco + roteiro no e2e |

Módulos que dependem uns dos outros (ex.: Ocorrência → Cotação → Ordem de serviço) mostram o vínculo, mas cada um continua funcionando se o outro estiver desligado.
