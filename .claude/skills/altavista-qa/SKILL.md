---
name: altavista-qa
description: Verificação obrigatória antes de entregar qualquer mudança do ALTAVISTA (banco, app novo e sistema Apps Script).
---
# QA ALTAVISTA

## Núcleo novo
```bash
cd nucleo/db && npm install && npm test          # isolamento RLS (PGlite)
cd ../app && npm install && npx tsc -p . && npx vite build
npx vite preview --port 4173 &                   # em outro terminal
python3 testes/e2e.py                            # Playwright: deve terminar com TUDO OK
```
Olhar as capturas `/tmp/n1..n4*.png` (computador e celular).

## Sistema atual (Apps Script)
- `node --check` no Code.gs; `verifica.py` no Index.html.
- Testes Playwright do simulador `/tmp/t` (login 0001/2580).

## Lista de conferência
- Usuário de um condomínio não vê nada de outro.
- Colaborador não vê telas de supervisor/gestor.
- Voltar e Início funcionam em toda tela.
- Nenhum item pago foi ativado; se o módulo usa algo pago, aparece o selo "$ tem custo" e o item em Custos.
- Sem erros no console.
