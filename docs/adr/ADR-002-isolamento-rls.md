# ADR-002 — Isolamento entre condomínios por RLS

**Situação:** aceita.

## Decisão
Um banco, um esquema, todas as tabelas com `condominio_id`. O isolamento é feito pelo Postgres (Row Level Security), não pelo app:
- `meus_condominios()` e `tem_nivel(condominio, nivel)` (security definer) leem `membros` do usuário logado;
- cada tabela tem política com o nível mínimo para ler e para escrever;
- FKs compostas `(id, condominio_id)` impedem ligar dados de condomínios diferentes;
- aprovação dupla (gestor + síndico, pessoas diferentes) garantida por gatilho;
- auditoria por gatilho, sem update/delete.

## Verificação
`nucleo/db/test/isolamento.test.mjs` roda as migrações num Postgres em WebAssembly (PGlite) e confere 20 casos: leitura e escrita cruzada bloqueadas, perfis, aprovação dupla, auditoria, preferências, caminho de arquivos.

## Alternativas descartadas
Um banco por condomínio (caro e difícil de manter); isolamento só no app (um erro de código vaza dados).
