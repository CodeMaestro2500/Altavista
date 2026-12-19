---
name: altavista-padroes
description: Regras fixas do ALTAVISTA (multi-condomínio, segurança, layout, idioma). Ler antes de qualquer mudança no núcleo ou no sistema atual.
---
# Padrões ALTAVISTA

## Regras que nunca mudam
- Todo dado de negócio tem `condominio_id`. Nenhuma consulta sem ele; o isolamento é garantido pela RLS no Postgres, não pela tela.
- Relações entre tabelas usam chave composta `(id, condominio_id)` para impedir ligar dados de condomínios diferentes.
- Perfis por condomínio: COLABORADOR < SUPERVISOR < GESTOR < ADMIN, mais a marca `sindico`. Aprovação dupla: gestor e síndico, pessoas diferentes.
- Toda alteração em tabela de negócio grava `auditoria` (gatilho). Auditoria não se edita nem se apaga.
- Arquivos no Storage ficam em `<condominio_id>/...`.
- **Nada que tenha custo é contratado pelo sistema ou pelo desenvolvedor.** Item pago entra em `CUSTOS` (app) / `ADM_CUSTOS` (Apps Script) e aparece na tela "Custos e contratações" para o responsável analisar.

## Layout
- Faixa azul (marinho #0B1F3A): só a marca "ALTAVISTA — Sistemas e Integração", usuário e Sair.
- Logo abaixo: faixa compacta do condomínio (logo/mascote + nome).
- Tela inicial = botões de módulo em divisões; Favoritos primeiro; botões e divisões arrastáveis; "Personalizar" para tirar/repor.
- Toda tela fora do Início tem Voltar e Início.
- Dashboard é um módulo (botão), com filtro por módulo.

## Idioma e texto
- Interface em português do Brasil, frases curtas, sem jargão técnico para o operador.
- Numeração: OC-AAAA-NNNN (ocorrência), CT-AAAA-NNNN (cotação), OS-AAAA-NNNN (ordem de serviço), por condomínio.

## Sistema atual (Apps Script)
- HTML do cliente sem `//`, `/*` ou `*/` (rodar `verifica.py`).
- Funções de API retornam `{ok, data | error}` e chamam `auth_(token, {tela})`.
