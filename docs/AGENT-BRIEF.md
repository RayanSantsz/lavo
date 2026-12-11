# Lavô — Briefing para agentes

Leia este arquivo inteiro antes de editar. O projeto é um SaaS real (não uma maquete) em
`D:\Lavô`, com dados de demonstração persistentes em `.data/db.json`.

## Estado atual

- Next.js 16 (App Router) + React 19 + TypeScript estrito + Tailwind CSS 4.
- Design System implementado em `components/ui` e `styles/tokens.css`.
- Autenticação por cookie assinado (`jose`), senha com scrypt, RBAC e multi-tenant.
- Dados em repositório JSON (`server/db/store.ts` + `server/db/seed.ts`) atrás de
  `server/data/queries.ts`. A produção usará PostgreSQL + RLS (documentado em `prisma/`).
- Login de demonstração: `marcos@lavo.com.br` / `lavo1234` (tenant `tnt_nimbus`, 2 tenants no seed).
- `npm run typecheck` passa. O dev server roda em `http://localhost:3001` (a porta 3000 é de outro app).
  **Não inicie nem mate servidores.**

## Regras inegociáveis

1. **Nunca** use cor, raio, sombra, fonte ou espaçamento fora dos tokens. Use classes semânticas:
   `bg-canvas`, `bg-surface`, `border-border`, `text-fg`, `text-fg-soft`, `text-fg-muted`,
   `text-accent`, `bg-primary text-on-primary`, `rounded-field|card|modal|pill`, `shadow-e1|e2|e3`,
   `text-display|title|subtitle|body|caption`, `z-sticky|dropdown|drawer|modal|toast`.
   Proibido `bg-[#...]`, `text-[13px]`, `rounded-[10px]`, `p-[13px]`, `style={{ color }}` etc.
2. Texto de interface em **pt-BR**. Moeda BRL, datas `dd/MM/yyyy`, fuso `America/Sao_Paulo`
   (use `lib/format.ts`). Centavos inteiros, nunca float.
3. Alvo de toque ≥ 44 px, foco visível, `aria-*` corretos, ícones Lucide `strokeWidth={1.8}`.
4. Multi-tenant: **toda** leitura/escrita filtra `tenantId` da sessão. Nunca aceite tenant do cliente.
   Toda action chama `requireActionUser()` + `assertCan(role, action)` + grava `AuditLog`.
5. Não invente requisitos. Decisões vão em `docs/DECISIONS.md` (não edite se não for seu arquivo).
6. Não altere arquivos de outro agente. Não rode `npm install`, `next dev`, `next build`, formatação
   global ou correções fora do seu escopo.

## Estrutura útil

```
app/(app)/...            telas autenticadas (layout com sidebar/topbar)
app/(auth)/...           entrar, cadastro, recuperar
app/design-system        catálogo do DS (não é o produto)
app/api/search|cep|cnpj  rotas auxiliares existentes
components/ui            biblioteca do DS (NÃO MODIFICAR sem autorização)
components/feature/*     componentes de domínio
domain/*                 regras puras (status da OS, preços, permissões, planos)
lib/*                    formatadores, máscaras, validadores, schemas Zod, cn
server/actions/*         server actions
server/data/queries.ts   consultas prontas com escopo de tenant
server/db/store.ts       readDb / mutateDb
server/db/seed.ts        dados demo (não editar)
docs/CONTRACTS.md        assinaturas que os agentes de UI devem importar
```

## Padrões de tela

- Páginas são Server Components `async`; `params` e `searchParams` são **Promises** no Next 16.
- Use `requireUser()` no topo (o layout já protege, mas mantenha o padrão).
- Cabeçalho: `<PageHeader eyebrow title description actions />`.
- Toda lista tem estado vazio (`EmptyState`), carregando (`loading.tsx` com `TableSkeleton`) e erro
  (borda de erro com "Tentar novamente" quando aplicável).
- Ações primárias: `LinkButton` ou `Button`. Nunca use `<a>` para navegação interna.
- Tabelas: `TableWrap/Table/THead/TBody/TR/TH/TD`; em < 640 px ofereça versão em cards.
- Filtros e busca por URL (`SearchForm`, `Pagination`), sem estado local desnecessário.
- Confirmações destrutivas: `ConfirmDialog` com motivo quando aplicável.
- Feedback: `useToast()` (provider no layout raiz).
- `cn()` de `lib/cn.ts` já entende os tokens de texto.

## Comandos

- `npm run typecheck` (não falhe por erros fora dos seus arquivos; reporte-os)
- `npm run test` (Vitest; só o agente de testes mexe na configuração)
- `npx eslint <seus arquivos>` se necessário.

## Entrega

Ao terminar, responda com: arquivos criados/alterados, decisões, como testar manualmente, e
pendências. Não declare pronto sem `npm run typecheck` limpo **nos seus arquivos**.
