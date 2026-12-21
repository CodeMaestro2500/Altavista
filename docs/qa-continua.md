# Qualidade contínua (A60) — um comando antes de cada entrega

> Texto para copiar em `altavista/docs/qa-continua.md`.

## O comando
```bash
bash /tmp/t/rodar_todos.sh
```
Na última linha ele mostra **TUDO VERDE** ou **ATENÇÃO: N item(ns) com falha**. O código de saída é o número de falhas, então 0 quer dizer verde. O resumo fica em `/tmp/t/resumo_todos.txt` e a saída de cada teste em `/tmp/t/reg4_<teste>.txt`.

## O que ele roda, em ordem
1. `node --check` numa cópia do `Code.gs`.
2. `verifica.py` no `Index.html`, que não pode ter `//`, `/*` nem `*/`.
3. `node nucleo/scripts/catalogo.mjs comparar Code.gs`: o catálogo de módulos tem de ser igual nos dois sistemas.
4. `npm test` do núcleo (`nucleo/db`, isolamento RLS no PGlite). Se faltar `node_modules`, ele só avisa para rodar `npm install`.
5. Os testes Playwright do sistema atual, **cada um num simulador recém-iniciado** (`/tmp/t/server.js`, porta 8765). O script derruba só esse processo: o `node server.js` cujo diretório é `/tmp/t`.
   - `pw11` a `pw16`: fluxos de tela já existentes.
   - `pw_lote1`: regras críticas, como aprovação dupla, isolamento por torre e valores.
   - `pw_lote2`: ocorrência → aprovação → OS → conclusão, NC → OS e pendência → ocorrência.
   - `pw_lote3`: usabilidade (celular, acessibilidade, quadros).
   - `pw_lote4`: prontuário, garantia, prestação de contas, prazos, nota de fornecedor, funcionamento sem internet e tela no endereço.

Um teste só conta como verde se cumprir as três condições:
- saída 0;
- nenhuma linha "FALHOU";
- a linha de "sem erros de JavaScript" vazia.

## Regras
- Rodar antes de **toda** entrega e colar a última linha no relatório da entrega.
- Teste novo entra na lista `for t in ...` do script.
- Quando uma tela muda de propósito e um teste antigo quebra, o teste é ajustado. Antes, o original fica guardado como `.bak_loteN` e o motivo vai para o relatório do lote.
- Os testes bloqueiam `cdnjs` e `jsdelivr`, então tudo roda como se não houvesse internet (A59).
