# Stack do produto e compatibilidade com o Lovable

> **Atualização 21/12/2026:** o dono pediu alinhamento à stack do Washô (Vite SPA + React
> Router + Supabase JS/Auth + CSS próprio). Benchmark, lacunas e plano em
> [`auditoria/WASHO-BENCHMARK.md`](auditoria/WASHO-BENCHMARK.md). Este documento descreve a
> stack **vigente** (Next.js) até a migração de runtime ser aprovada e executada; governança,
> CI e ferramentas já foram alinhados.

O Lavô foi implementado com a mesma família de tecnologia que o Lovable usa para gerar
aplicações React: **React 19 + TypeScript + Tailwind CSS + Radix/shadcn + Lucide +
React Hook Form + Zod**, com dados relacionais e autenticação preparados para **Supabase**.

## O que veio do stack Lovable

| Camada | Lovable | Lavô | Observação |
|---|---|---|---|
| UI | React + Vite | React 19 + Next.js App Router | A camada de UI é a mesma; o Next foi mantido por já ter backend, rotas e server actions funcionando. |
| Estilo | Tailwind + shadcn/ui | Tailwind 4 + componentes com anatomia shadcn (Radix + variantes tipadas) | `components/ui` é a biblioteca local equivalente. |
| Ícones | Lucide | Lucide (`strokeWidth={1.8}`) | |
| Formulários | React Hook Form + Zod | React Hook Form + Zod 4 | Schemas compartilhados em `lib/schemas.ts`. |
| Toasts | Sonner | Provider próprio (`components/ui/toast`) com `role=status` | API equivalente a `toast({ title, description, tone })`. |
| Dados | Supabase (Postgres, Auth, Storage) | `server/db/store.ts` com provider `file` (JSON) ou `postgres` (Supabase, tabela `lavo_state`) + schema Prisma/RLS em `prisma/` | O demo roda sem credenciais. A fase 1.5 já permite persistência durável definindo `LAVO_DB_PROVIDER=postgres` + `DATABASE_URL`; o schema normalizado/RLS é a fase 2. |
| Autenticação | Supabase Auth | Sessão JWT em cookie httpOnly + scrypt | Troca por Supabase Auth sem mudar as telas. |
| Fotos | Supabase Storage | `server/storage/local.ts` + `GET /api/fotos/[id]` | Interface pronta para trocar por URL assinada do bucket privado. |
| Gráficos | Recharts | SVG próprio com tokens | Sem dependência extra; mesma leitura visual. |
| Datas | date-fns | `Intl` + helpers em `lib/format.ts` | Fuso `America/Sao_Paulo` explícito. |
| Rotas | React Router | App Router (arquivos em `app/`) | URLs equivalentes. |

## Por que não migrar para Vite agora

1. **Supabase exige um projeto e credenciais** (`NEXT_PUBLIC_SUPABASE_URL`, `ANON_KEY`). Não há
   credenciais neste ambiente; um app Vite + Supabase sem elas não abriria nenhuma tela.
2. O runtime atual já entrega **autenticação real, RBAC, isolamento por tenant, server actions,
   upload de fotos e dados persistentes** — uma migração para SPA exigiria reescrever essa camada
   e perderia a demonstração funcional.
3. A camada visual é 100% React/Tailwind/shadcn, então a migração para Vite se resume a trocar o
   roteador e o adaptador de dados, sem refazer as telas.

## Como conectar o Supabase/Postgres

1. Aplicar `prisma/schema.prisma` e `prisma/migrations/0001_init/migration.sql` (RLS por
   `app.tenant_id`).
2. Definir `DATABASE_URL`, `DIRECT_URL` e as chaves do Supabase no `.env.local`.
3. Trocar o adaptador em `server/db/store.ts` por um cliente `@supabase/supabase-js`/Prisma que
   faça `set_config('app.tenant_id', ..., true)` em cada transação.
4. Para Auth: substituir `server/actions/auth.ts` pelo `supabase.auth` ou manter o fluxo atual
   (scrypt + JWT) apontando para a tabela `users`.
5. Para fotos: trocar `server/storage/local.ts` por upload assinado no bucket privado.

## Decisões visuais

- Tema claro por padrão, com sidebar verde-escura e acento menta, conforme a galeria de telas.
- Tipografia maior que o PDF de design system (corpo 14, título 24, display 32) para refletir as
  telas do produto; os tokens continuam centralizados em `styles/tokens.css`.
- Dois temas suportados; o escuro é uma inversão coerente com os mesmos tokens.
- Nenhum valor de cor/raio/tamanho fora dos tokens — verificado por `npm run check:tokens`.
