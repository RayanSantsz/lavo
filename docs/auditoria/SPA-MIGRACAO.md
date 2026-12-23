# Migração da SPA — Fases B–E

**Status em 21/12/2026:** Fase B concluída (fundação da SPA); Fase C em andamento (domínio puro
portado e testado + testes de UI/guardas do login; bundle inicial em 147 kB gzip com rotas lazy).
O app Next segue em produção; nada foi publicado; o DDL da 0002 no
Supabase continua **em espera** de decisão do dono.

## Quadro de fases

| Fase | Escopo | Estado | Evidência |
| --- | --- | --- | --- |
| A | Governança, PR, CI e ferramentas | Concluída (`20bdb5b`) | `npm run verify` verde; workflows em `.github/` |
| B | Fundação SPA em `web/` | Concluída (`3db0d1c`) | build, typecheck, lint, 4 testes, captura `/entrar` 1440/390 |
| C | Domínio, dados, RLS/RPC/auth | Em andamento | 150 testes (domínio + guardas/login); bundle inicial 147 kB gzip; ADR-017 |
| D | Telas por módulo com paridade visual | Não iniciada | — |
| E | APIs, Storage e cutover | Não iniciada | — |

## Fase B — fundação entregue

- `web/`: Vite 8.4 + React 19.3 + React Router 7.18 + TypeScript 6.0 strict + TanStack Query 5.108
  + React Hook Form 7.93/Zod 4.6 + `@supabase/supabase-js` 2.120; ESLint 10 flat com fronteiras de
  camada (`domain` não importa UI/React/Supabase); Vitest 5.1; Prettier 3.10.
- CSS próprio do Lavô: `app.css` importa `styles/tokens.css` e `styles/landing.css`; fontes
  Baloo 2 (títulos), Onest e Manrope (Google Fonts no `index.html`); tema `lavo-theme` aplicado
  antes da primeira pintura; **sem Tailwind**.
- `/entrar` com o mesmo layout aprovado do Next (aside, foto `auth-lounge.jpg`, card `lv-auth__*`,
  campos `lv-field`, botão `lv-btn lv-btn--mint`, links) usando RHF + Zod + Supabase Auth;
  guards `RotaProtegida`/`RotaPublica`; placeholders de `/cadastro`, `/recuperar`, `/termos`,
  `/privacidade`, `/site` e página inicial autenticada de fundação.
- Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app não quebra e explica o que falta.
- Captura: `docs/auditoria/capturas/spa-login-desktop.png`. No preview, 1440 e 390 sem overflow
  horizontal, fontes aplicadas (`Baloo 2`/`Onest`) e sem erros de console.
- `tsconfig.json`/`eslint.config.mjs` da raiz ignoram `web/` (o Next não compila nem lint a SPA).
- `web/vercel.json` pronto (rewrites SPA + CSP/headers), **não publicado**.

## Fase C — fatia 1 (domínio puro)

Domínio portado do app Next para `web/src/features/*/domain` e `web/src/shared/domain`, sem
dependência de React, Router, Query ou Supabase (regra no ESLint):

| Origem (Next) | Destino (SPA) |
| --- | --- |
| `domain/entities.ts` (tipos de negócio) | `features/{configuracoes,clientes,equipamentos,orcamentos,ordens,agenda,estoque,financeiro,auditoria}/domain/entities.ts` |
| `domain/work-order/status.ts` | `features/ordens/domain/status.ts` |
| `domain/checklists.ts` | `features/ordens/domain/checklists.ts` |
| `domain/quote.ts` | `features/orcamentos/domain/quote.ts` |
| `domain/catalog-templates.ts` | `features/orcamentos/domain/catalog-templates.ts` |
| `domain/contracts.ts` | `features/equipamentos/domain/contracts.ts` |
| `domain/plans.ts`, `domain/permissions.ts` | `features/configuracoes/domain/{plans,permissions}.ts` |
| `domain/services.ts` + helpers de climatização | `shared/domain/servicos.ts` |
| `lib/masks.ts`, `lib/validators.ts` | `shared/domain/{masks,validators}.ts` |
| `lib/schemas.ts` | **pendente** (fatia 2) |

Mudanças conscientes:

- `User` não carrega `passwordHash` nem `sessionVersion`: credenciais e sessão são do Supabase
  Auth (ADR-017).
- `publicQuoteUrl(token, baseUrl)` recebe a base explicitamente; o domínio não lê `env`
  (`VITE_APP_URL` fica na camada de ambiente/serviço).
- `Photo`, `DatabaseShape` e `SessionUser` não foram portados: os dois últimos são do store em
  arquivo/Next auth; `Photo` entra junto do Storage (Fase E).

Cobertura migrada (11 arquivos, 141 testes): transições/etapas/progresso de OS, checklists de
climatização, totais e deslocamento de orçamento, expiração derivada, mensagem de WhatsApp,
permissões por papel, planos, recorrência de contratos, máscaras, validadores (CPF/CNPJ/CEP/
telefone/e-mail), serviços/linhas e modelos de catálogo.

Detalhe de teste: o Vitest passou a rodar com ambiente padrão `node` (domínio é TS puro; 141
testes em 1,25 s). Testes de UI devem declarar `// @vitest-environment jsdom` no arquivo.

## Decisões e pendências do dono

- **Supabase Auth (ADR-017):** adotado para a SPA, coerente com a stack aprovada. Isso altera
  parte da 0002 (que nasceu para o JWT próprio): `app_current_tenant()` via `auth.uid()`,
  `users`/perfil sem `password_hash`/`session_version`, `app_login_lookup`/`app_signup`
  substituídos por onboarding autenticado.
- **DDL da 0002 em produção:** continua **sem aplicação**. Em 21/12/2026 só existia
  `lavo_state` no Supabase; aplicar a 0002 inteira agora derrubaria o app Next (linhas que travam
  `lavo_state` e revogam `lavo_app`). Opções para o dono: expand seguro (sem travar `lavo_state`)
  ou janela de cutover. O backup cifrado mais recente cobre o estado atual.
- **Sem credenciais Supabase locais:** o login real da SPA só é testável após configurar
  `web/.env.local` (ou Supabase local, que exige Docker — ausente nesta máquina).
- **Resend/Asaas/WhatsApp/Storage:** seguem dependendo de contas/chaves do dono.

## Registro de flake E2E (pós-upgrade Playwright 1.66.1)

- 1ª execução completa com Playwright 1.66.1: 20/22; os 2 erros foram POST de server action
  (`next-action`) sem resposta (status `-1` no trace), botão preso em "Carregando".
- Reexecução isolada dos 2 specs: 8/8 verdes. Reexecução completa seguinte: **22/22 em 3,0 min**.
- Conclusão: flake de transporte no headless novo, não regressão de produto. Monitorar; CI já
  usa `retries: 1`.

## Evidências

```text
cd D:\Lavô\web
npm run typecheck   -> ok
npm run lint        -> 0 erros, 0 warnings
npm test            -> 11 arquivos, 141 testes, 1.25 s
npm run build       -> ok (dist gerado)
cd D:\Lavô
npm run test:e2e    -> 22 passed (3.0 min)
```

## Próximos passos (Fase C)

1. Portar `lib/schemas.ts` para schemas Zod por feature (clientes, orçamentos, ordens,
   equipamentos, estoque, financeiro, configurações) com testes.
2. Projetar a revisão de auth/RLS da 0002 para Supabase Auth (SQL versionado + harness local,
   sem aplicar em produção) e registrar no ADR-017.
3. Implementar repositórios/RPCs Supabase e hooks TanStack Query por feature.
4. Entrar na Fase D (telas) só com a fundação de dados validada; herói da landing congelado e
   intocado.
