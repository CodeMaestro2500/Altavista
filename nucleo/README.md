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

Usuários de demonstração (condomínio Unique Pinheiros):

| Login | PIN | Perfil |
|---|---|---|
| 0001 | 2580 | Administrador |
| 0300 | 1234 | Gestor |
| 0200 | 1234 | Síndico (supervisor) |
| 0102 | 1111 | Zelador (colaborador) |

## Pronto nesta entrega
Login, Início com botões e divisões arrastáveis (Favoritos, Personalizar, gaveta), Módulos do condomínio (ligar/desligar, modelos por porte), Custos e contratações, Voltar/Início, controle por perfil. Demais módulos aparecem como "em breve" e são construídos um a um (skill `altavista-modulo`).

Docs: `docs/contrato-de-modulo.md`, `docs/adr/`. Skills: `.claude/skills/`.
