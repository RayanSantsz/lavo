# Governança do Lavô

Este documento registra como o repositório é administrado: quem decide o quê, como mudanças
entram, como releases são feitos e quais regras valem para segurança, privacidade e dependências.

## 1. Status do repositório

| Item | Valor |
| --- | --- |
| Repositório | `RayanSantsz/lavo` (privado, software proprietário) |
| Branch padrão | `main` |
| Dono do projeto | `@RayanSantsz` (product owner e mantenedor) |
| Produção | Vercel — `https://lavo-six.vercel.app` |
| Banco | Supabase/Postgres (`lavo_state` jsonb; 0002 relacional em preparação) |
| Stack vigente | Next.js 16.5, React 19, TypeScript, Tailwind 4 + tokens, Supabase/Postgres, Vitest, Playwright |
| Benchmark de stack | [`docs/auditoria/WASHO-BENCHMARK.md`](docs/auditoria/WASHO-BENCHMARK.md) |

**Configuração desejada do GitHub (conferir em Settings → Rules):** `main` protegida com PR
obrigatório, checks obrigatórios `Qualidade (Node 22.x)`, `Qualidade (Node 24.x)` e
`Banco (0002 + harness RLS)`, conversas resolvidas, sem force push nem exclusão; issues com
templates oficiais (em branco desabilitadas); auto-merge habilitado para o Dependabot; Dependabot
alerts e secret scanning ligados quando disponíveis.

## 2. Direitos de decisão

| Decisão | Responsável | Consultado | Informado |
| --- | --- | --- | --- |
| Escopo, prioridade e produto | Dono do projeto | Mantenedor | Usuários |
| Arquitetura, padrões técnicos e stack | Mantenedor | Dono do projeto | Usuários |
| Controles de segurança e privacidade | Mantenedor | Dono do projeto | Usuários |
| LGPD, retenção e direitos do titular | Dono do projeto | Jurídico do dono | Usuários |
| Aprovação de release e publicação | Dono do projeto | Mantenedor | Usuários |
| DDL/migração no Supabase publicado | Dono do projeto (executa) | Mantenedor | Usuários |
| Gasto, contratação e credenciais | Dono do projeto | — | — |

Mudanças que afetam segurança, privacidade ou obrigação legal exigem aprovação escrita do dono
antes da implementação. O histórico de decisões técnicas fica em `docs/DECISIONS.md` e
`docs/auditoria/`.

## 3. Gestão de mudanças

### 3.1 Fluxo

1. **Issue:** problema, comportamento esperado, área afetada e risco.
2. **Triagem:** tipo, prioridade e escopo.
3. **Branch:** criada a partir de `main`, seguindo a nomenclatura.
4. **Implementação:** focada e consistente com a arquitetura vigente (Next App Router, RLS por
   tenant, server actions auditadas).
5. **Testes:** unitários/integração e, quando houver UI, E2E/QA de telas.
6. **Documentação:** atualizar os documentos afetados, `CHANGELOG.md` e decisões.
7. **Pull request:** preencher o template oficial com evidências e plano de rollback.
8. **Revisão:** uma aprovação; duas para autenticação, permissões, RLS, LGPD, segredos ou
   migração destrutiva.
9. **Merge:** `main` sempre publicável; squash merge; apagar a branch após o merge.

### 3.2 Branches

| Tipo | Padrão | Exemplo |
| --- | --- | --- |
| Funcionalidade | `feat/<descricao>` | `feat/convite-equipe` |
| Correção | `fix/<descricao>` | `fix/link-expirado` |
| Documentação | `docs/<descricao>` | `docs/governanca` |
| Refatoração | `refactor/<descricao>` | `refactor/indicadores` |
| Testes | `test/<descricao>` | `test/rls-agenda` |
| Tarefa técnica | `chore/<descricao>` | `chore/dependencias` |
| Segurança | `security/<descricao>` | `security/rpc-publica` |
| Banco | `db/<descricao>` | `db/indices-agenda` |
| CI/CD | `ci/<descricao>` | `ci/matriz-node` |

Descrição curta em pt-BR e kebab-case.

### 3.3 Commits

Conventional Commits em português:

```text
feat(financeiro): permite lançar conta a receber na OS entregue
fix(sessao): invalida token após logout
docs: registra benchmark do Washô e plano de stack
refactor(db): remove cache global de consultas
test(e2e): isola banco do Playwright em .data/e2e
chore: atualiza dependências
security: restringe exportação de dados a perfis autorizados
ci: adiciona job de banco com o harness 0002
```

Commits focados: não misture refatoração, formatação e mudança de comportamento no mesmo commit
quando for possível separar.

## 4. Releases e deploy

- Versionamento semântico; abaixo de `1.0.0` é pré-produção.
- `main` é publicável; o deploy é feito na Vercel com aprovação do dono.
- Todo release registra a entrada no `CHANGELOG.md` e, quando houver tag, a release no GitHub.
- Antes de publicar: `npm run verify`, `npm run build` e smoke das rotas principais
  (`/api/health`, `/entrar`, `/`, uma OS e um link público).
- Rollback de código: promover o deployment anterior na Vercel. Rollback de dados:
  [`docs/BACKUP-RESTORE.md`](docs/BACKUP-RESTORE.md).
- DDL no Supabase publicado é executado pelo dono, nunca por script/runtime com `lavo_app`.

## 5. Documentação obrigatória

| Mudança | Documento |
| --- | --- |
| Comportamento visível | `README.md`, `CHANGELOG.md` |
| Arquitetura, camada, rota ou contrato | `docs/ARCHITECTURE.md` / `docs/CONTRACTS.md` |
| Domínio ou regra de negócio | `docs/DOMAIN.md` |
| Banco, RLS, função ou migração | `docs/DATA-MODEL.md`, `prisma/migrations/` e `docs/auditoria/MIGRACAO-BANCO.md` |
| Segurança ou privacidade | `docs/SECURITY.md` e/ou `PRIVACY.md` |
| Operação, incidente ou backup | `docs/OPERATIONS.md`, `docs/RUNBOOK.md`, `docs/BACKUP-RESTORE.md` |
| Design system ou tokens | `styles/tokens.css`, `styles/landing.css` e `docs/` de design |
| Processo, template ou governança | `GOVERNANCE.md`, `CONTRIBUTING.md`, `AGENTS.md` |
| Release | `CHANGELOG.md` |

Documentação em pt-BR; código, comandos e identificadores permanecem como estão.

## 6. Issues e labels

Tipos: `feature`, `bug`, `enhancement`, `documentation`, `refactor`, `security`, `privacy`,
`database`, `ci/cd`, `governance`, `dependencies`, `design`, `accessibility`, `multi-tenant`,
`breaking-change`, `release`. Prioridade: `priority: critical`, `priority: high`,
`priority: medium`, `priority: low`. Apoio: `needs-info`, `good first issue`, `help wanted`,
`question`, `duplicate`, `invalid`, `wontfix`. As labels são sincronizadas por
`.github/workflows/labels.yml`.

Prioridade: `critical` = segurança, perda de dado ou indisponibilidade total; `high` = fluxo
principal bloqueado; `medium` = importante com contorno; `low` = cosmético/backlog.

## 7. Segurança e privacidade

Revisão de segurança/privacidade é obrigatória quando a mudança toca:

- autenticação, sessão, convite, recuperação de senha ou permissões;
- RLS, grants, funções `SECURITY DEFINER`, migrações ou dados pessoais;
- uploads, fotos, links públicos e exportações;
- headers, CSP, proxy ou segredos.

Regras: nenhum segredo no Git/chat/log; `tenantId` sempre da sessão; ação de servidor passa por
`requireActionUser → assertCan → mutateDb → AuditLog`; logs e auditoria sem PII; dados reais não
vão para desenvolvimento, testes ou capturas. Detalhes em [`SECURITY.md`](SECURITY.md) e
[`docs/SECURITY.md`](docs/SECURITY.md).

## 8. Dependências

- Dependabot semanal (npm e GitHub Actions), segunda-feira às 09:00 (America/Sao_Paulo).
- Minor/patch de npm agrupados; major fica para revisão manual.
- `dependabot-auto-merge.yml` liga o auto-merge (squash) de minor/patch depois dos checks
  obrigatórios.
- Toda dependência nova é avaliada por manutenção, licença, tamanho e risco transitivo.
- O lockfile é versionado e o CI usa `npm ci` + `npm audit --omit=dev --audit-level=high`.

## 9. Depreciação e exceções

Mudanças incompatíveis anunciam substituto, caminho de migração e prazo no `CHANGELOG.md` e nos
documentos afetados. Migrações aplicadas não são reescritas. Exceções a esta governança são
registradas no PR ou em issue e aprovadas pelo dono do projeto.

## 10. Contato

Dúvidas de governança: abra uma issue com a label `question` ou fale com o mantenedor. Assuntos de
segurança ou dados pessoais seguem [`SECURITY.md`](SECURITY.md), nunca issue pública.
