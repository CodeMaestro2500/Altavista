# ADR-001 — Banco do núcleo novo: Supabase (Postgres)

**Situação:** aceita (escolha delegada pela diretoria em 19/12/2026). **Contratação: não feita.**

## Contexto
O sistema atual usa Google Sheets + Apps Script, bom para um condomínio mas sem isolamento real entre vários condomínios, sem consultas pesadas e com limites de cota.

## Decisão
Usar Postgres gerenciado pelo Supabase: autenticação, Row Level Security, Storage e API prontos. O código não depende de nada exclusivo do Supabase além de `auth.uid()`, então pode ir para outro Postgres.

## Consequências
- Plano gratuito existe, mas tem limites (pausa por inatividade, espaço). Plano pago a partir de cerca de US$ 25/mês por projeto. Ver "Custos e contratações" no app.
- **Até a diretoria criar o projeto**, o app roda em modo demonstração (dados no próprio aparelho).
- Para ligar: criar o projeto, aplicar `nucleo/db/migrations/*.sql`, definir `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no build.
