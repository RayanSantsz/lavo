# Lavô — SPA (Fase B do alinhamento de stack)

Aplicação Vite + React Router que vai substituir o app Next na **stack do Washô**, mantendo o
design, os tokens e as fontes do Lavô. **O Next no diretório raiz segue em produção até a
paridade** (Fase D); esta pasta não é publicada ainda.

## Stack

| Camada | Escolha |
| --- | --- |
| Build | Vite 8.4 + React 19.3 + TypeScript 6.0 (strict, `verbatimModuleSyntax`) |
| Rotas | React Router DOM 7.18 (SPA, rotas carregadas sob demanda nas próximas fases) |
| Dados/Auth | `@supabase/supabase-js` 2.120 (Supabase Auth + PostgREST/RPC/RLS) |
| Cache/Forms | TanStack Query 5.108; React Hook Form 7.93 + Zod 4.6 |
| Estilo | CSS próprio do Lavô (`styles/tokens.css` + `styles/landing.css`); fontes Baloo 2, Onest e Manrope via Google Fonts; **sem Tailwind** |
| Qualidade | ESLint 10 flat com fronteiras de camada; Prettier 3.10; Vitest 5.1 (jsdom); Playwright 1.66 |

Arquitetura: `src/app` (shell/rotas/guards), `src/shared` (api/contexts/ui/hooks/utils),
`src/features/<feature>/{domain,services,hooks,components,pages}` — `domain` é TypeScript puro,
`services` é o único que fala com o Supabase (regras impostas por `eslint.config.js`).

## Rodando

```powershell
cd D:\Lavô\web
npm install
Copy-Item .env.example .env.local   # preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm run dev                         # http://localhost:5173
```

Sem as variáveis do Supabase o app não quebra: `/entrar` mostra o layout aprovado e avisa que
falta configuração ao tentar entrar.

## Scripts

| Script | O que faz |
| --- | --- |
| `npm run dev` | Vite em `localhost:5173` |
| `npm run build` | `tsc --noEmit` + build em `dist/` |
| `npm run preview` | serve o build |
| `npm run lint` | ESLint (inclui fronteiras de camada) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest (domínio) |

## O que já existe (Fase B — fundação)

- Configs Vite/Vitest/TS/ESLint, `index.html` com as fontes do Lavô, `vercel.json` (SPA + CSP).
- Cliente Supabase, `QueryClient`, `SessaoProvider` (sessão Supabase Auth) e guards de rota.
- `/entrar` com o **mesmo layout e CSS do login aprovado** (aside, foto `auth-lounge.jpg`, card,
  campos, botão mint, links) usando React Hook Form + Zod + Supabase Auth.
- Placeholders de `/cadastro`, `/recuperar`, `/termos`, `/privacidade`, `/site` e uma página
  inicial autenticada de fundação.
- Teste de domínio de credenciais (e-mail normalizado, senha mínima, destino seguro).

## Pendente (não fazer deploy ainda)

- **Fase C:** migrar autenticação (Supabase Auth), perfis/tenant, RLS/RPCs e o domínio/serviços.
- **Fase D:** telas por módulo com paridade visual (QA 390/768/1440) e o herói da landing
  congelado preservado.
- **Fase E:** fotos (Storage/URL assinada), busca, CEP/CNPJ, CSV/PDF, exportação LGPD, health e
  cutover do deploy (manter o Next anterior para rollback).
- O build copia `../public` inteiro (`publicDir`); otimizar imagens/recortar assets na Fase E.
