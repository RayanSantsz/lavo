# Pull Request

## Resumo

<!-- O que muda e por quê, em 2–4 linhas. -->

## Tipo de mudança

- [ ] Funcionalidade (`feature`)
- [ ] Correção de bug (`bug`)
- [ ] Endurecimento ou correção de segurança (`security`)
- [ ] Privacidade / LGPD (`privacy`)
- [ ] Refatoração sem mudança de comportamento (`refactor`)
- [ ] Documentação (`documentation`)
- [ ] Testes e QA (`test`)
- [ ] Design, Design System, responsividade ou acessibilidade (`design`, `accessibility`)
- [ ] Banco de dados, migração, RLS ou função (`database`)
- [ ] Infraestrutura, CI/CD ou governança (`ci/cd`, `governance`)
- [ ] Atualização de dependência (`dependencies`)
- [ ] Mudança incompatível (`breaking-change`)

## Escopo

- Rotas/módulos afetados:
- Papéis afetados (proprietário, gerente, atendente, técnico, público):
- Decisão de produto/arquitetura relacionada (`docs/DECISIONS.md`):
- Fora de escopo:

## Checklist de arquitetura (Lavô — Next.js App Router)

- [ ] Código novo no lugar certo: página em `app/`, componente em `components/`, regra em
      `domain/`, consulta em `server/data/queries.ts`, ação em `server/actions/`.
- [ ] Módulos de servidor usam `server-only` e segredo não chega ao cliente.
- [ ] `tenantId` vem somente da sessão; toda leitura/escrita filtra a empresa.
- [ ] Server action segue `requireActionUser → assertCan → mutateDb/mutateDbForTenant → AuditLog`.
- [ ] Consultas usam `withDb(tenantId, db => …)`; sem cache global de módulo.
- [ ] Sem `any` novo; `import type` para tipos; nomes e textos em pt-BR.
- [ ] O **herói da landing congelado** (`components/ui/pendulum-wipe-hero.tsx` e `#topo` de
      `app/site/page.tsx`) não foi alterado.
- [ ] Nenhuma regra do ESLint foi desligada sem justificativa neste PR.

## Checklist de Design System e UI

- [ ] Estilo só com tokens (`styles/tokens.css` / `styles/landing.css`); `npm run check:tokens`
      verde. Sem cor, fonte, raio ou sombra fora do sistema.
- [ ] Fontes Baloo 2 e Onest preservadas.
- [ ] Componentes de `components/ui` reutilizados; nenhum padrão visual novo sem decisão.
- [ ] Estados de carregando, vazio, erro e sem permissão tratados.
- [ ] Revisado nos temas claro e escuro.

## Checklist de acessibilidade

- [ ] Navegação por teclado, foco visível e ordem de foco lógica.
- [ ] Todo campo tem rótulo; botão só com ícone tem `aria-label`.
- [ ] Diálogos/menus fecham com Esc, prendem foco e devolvem o foco ao abridor.
- [ ] Contraste AA e alvo de toque ≥ 24 px (WCAG 2.2 AA).

## Checklist de responsividade

- [ ] Revisado em 360, 390, 768, 1024 e 1440 px sem overflow horizontal.
- [ ] Testado em tema claro e escuro quando houver UI.

## Checklist de segurança e LGPD

- [ ] Sem segredo, senha, token ou PII em código, log, auditoria, teste ou captura.
- [ ] Permissões conferidas no servidor (não só escondidas na UI).
- [ ] Dados pessoais: minimização, consentimento/revogação e retenção respeitados.
- [ ] Links públicos e exportações não vazam dados de outro tenant.
- [ ] Mudança sensível (auth, sessão, permissão, RLS, LGPD, segredos, CI/deploy) marcada para
      segunda revisão.

## Checklist de banco de dados (se aplicável)

- [ ] Migração aditiva/reversível e testada no staging/harness (0002); nenhum DDL aplicado no
      Supabase publicado por script.
- [ ] `tenant_id` e RLS considerados; funções `SECURITY DEFINER` com `search_path` fixo e grants
      mínimos.
- [ ] Plano de rollback descrito abaixo.

## Como foi testado?

- [ ] `npm run verify`
- [ ] `npm run build`
- [ ] `npm run qa:telas`
- [ ] `npm run test:e2e` (banco isolado `.data/e2e`)
- [ ] `npm run perf:smoke` (quando afetar leitura/render)
- [ ] `node scripts/stage-relacional.mjs --reset` (quando afetar banco/RLS)
- [ ] Outros:

## Checklist de documentação e commits

- [ ] Documentos afetados atualizados (`README.md`, `docs/`, `CHANGELOG.md`).
- [ ] Commits em Conventional Commits pt-BR, focados e sem misturar refatoração com comportamento.

## Evidências

<!-- Links, saídas de comando, capturas (sem PII), relatórios em docs/auditoria/. -->

## Plano de rollback

<!-- Como voltar se der errado: deployment anterior, flag, restore, etc. -->

## Notas para revisão

<!-- Pontos de atenção, trade-offs e decisões. -->
