# Baseline de produção — execução 13/12/2026

**Branch:** `chore/baseline-producao`
**Ambiente de verificação:** build de produção local (`next start` na porta 3301)
**Banco:** Supabase Postgres 17.12 (`lavo_state`, uma linha `jsonb`)

> **Área congelada:** o herói da landing (foto, título, CTA, pêndulo, barra e
> animação) está congelado por decisão do dono em 13/12/2026 e registrado em
> `AGENTS.md`. Nenhuma alteração deve ser feita nessa área sem nova referência
> aprovada.

---

## Fase 0 — Baseline e ambiente

| Verificação | Comando | Resultado |
| :--- | :--- | :--- |
| Instalação limpa | `npm ci` | 529 pacotes, 0 vulnerabilidades |
| Qualidade | `npm run verify` | 29 arquivos, **343 testes verdes** (7 skipped de integração relational sem staging), lint/tipos/tokens OK |
| Build | `npm run build` | concluído |
| Saúde | `GET /api/health` | HTTP 200, `status: ok` |
| Banco | `npm run db:check` | **Postgres OK** — `lavo_state/main` existe |
| Backup | `npm run db:backup` | `.data/backups/lavo-state-*.json`, 215,7 KB, JSON válido |
| Segredos | `git ls-files` | apenas `.env.example`; `.env.local` e `.data/` fora do Git |

**Conteúdo do backup:** 11 empresas, 15 usuários, 22 clientes, 34 OS,
22 pagamentos e 69 registros de auditoria. Um segundo backup foi gerado após
as verificações (13:33 UTC); a comparação mostrou **nenhuma mudança de dado de
negócio** — apenas `sessionVersion` do usuário demo (8 → 9, logout).

**Configuração local:** `AUTH_SECRET` e `LAVO_ENABLE_DEMO=1` foram adicionados
apenas ao `.env.local` (não versionado). A conta demo em `NODE_ENV=production`
exige `LAVO_ENABLE_DEMO=1`; a variável foi documentada no `.env.example` e deve
ser desligada no go-live.

---

## Fase 1 — Correções P0/P1

### 1. Herói e header da landing

O build local tinha um layer de conteúdo acima das duas faces do herói, o que
deixava o header sempre claro. O modelo aprovado (o mesmo do deploy
`7c1df5d`) tem o header **dentro de cada face**, alternando tinta no lado claro
e creme no lado escuro.

- `components/ui/pendulum-wipe-hero.tsx` foi restaurado exatamente ao `HEAD`.
- Nenhuma alteração foi feita nas fotos, copy, CTA, pêndulo ou animação.
- O herói passou a ser área congelada em `AGENTS.md`.

### 2. P1 financeiro — OS entregue gera conta a receber

- `createPaymentAction` agora devolve `ok: true` no sucesso.
- Novo componente `components/feature/finance/payment-dialog.tsx` com OS,
  valor, vencimento, forma de pagamento e opção “já recebido”.
- Botão **Lançar conta** no `/financeiro` (somente `finance:write`).
- Cartão **Contas a receber** no detalhe da OS, com lista, baixa de pagamento
  pendente e botão de lançamento.
- Consulta `buildPaymentOrderOptions` em `server/services/payment-orders.ts`:
  ignora OS cancelada, não recontabiliza conta pendente e prioriza entregues.
- AuditLog `payment.created` gravado pelo fluxo existente.
- Regressão: `tests/integration/payment-orders.test.ts` (3 casos).

**Prova ponta a ponta (banco isolado `LAVO_DB_PROVIDER=file`):**

- OS-2128 (entregue) apareceu com saldo **R$ 2.070,00**.
- O formulário lançou a conta e exibiu o toast “Conta lançada”.
- A conta ficou visível no financeiro (`OS-2128`, `2.070,00`) e no detalhe.
- Capturas: `docs/auditoria/capturas/financeiro-form.png`,
  `financeiro-lista.png` e `os-contas-a-receber.png`.

### 3. 404 real em detalhe inexistente

Causa: os `loading.tsx` de segmento enviavam o shell com HTTP 200 antes do
`notFound()`, e `/orcamentos/[id]` tinha uma tela própria de “não encontrado”
com 200.

- Removidos `app/(app)/loading.tsx`, `clientes/loading.tsx`,
  `orcamentos/loading.tsx` e `ordens/loading.tsx`.
- `/orcamentos/[id]` passou a chamar `notFound()`.
- Medição no build de produção: **5/5 rotas inexistentes respondem 404**
  (cliente, orçamento, OS, equipamento, contrato).
- Trade-off: as telas deixam de exibir o esqueleto de carregamento. Um
  indicador de navegação pode ser reavaliado depois, sem reintroduzir o 200.

### 4. Login

- Um único `<h1>` na tela.
- Input de e-mail com 16 px (sem zoom no iOS).
- Layout mobile com formulário acima da dobra (QA).

---

## QA de telas

Relatório completo: [`QA-EXECUCAO.md`](./QA-EXECUCAO.md).

- 101/101 rotas sem erro em 390, 768 e 1440 px.
- Zero erros de console e zero overflow horizontal nas rotas principais.
- Menu mobile da landing abre, monta o efeito líquido e devolve o foco.
- 404 real nas cinco rotas de detalhe inexistente.

## E2E isolado

`playwright.config.ts` agora sobe um servidor próprio na porta **3101**, com
`LAVO_DB_PROVIDER=file` e `LAVO_DATA_DIR=.data/e2e`. O comando apaga o seed
antes de subir, então cada execução começa do zero e **não toca no Supabase**.

- `npm run test:e2e`: **22/22 testes verdes** (desktop + mobile) em 1,6 min.
- Cobre o fluxo crítico completo (cliente → orçamento → aprovação → OS →
  entrega → conta a receber → baixa), climatização, onboarding, logout,
  bloqueio do financeiro para técnico, CRUD de cliente, estoque e APIs internas.
- O teste expôs e a correção fechou um bug real: o cache do provider de arquivo
  era por bundle, então um logout gravado pela ação não invalidava a leitura da
  API (`sessionVersion` velho). `store.ts` agora compara o `mtime` do arquivo.
- O Postgres de produção manteve os mesmos dados de negócio; a única diferença
  observada foi o `sessionVersion` do usuário demo, causada por logout.

---

## Google Maps

Verificado no build de produção em `http://localhost:3001` (origem permitida na
chave):

- O cartão **Localização** do perfil carrega o iframe do Maps Embed API
  (respostas 200), com **Traçar rota** e **Abrir no Google Maps**.
- Na porta 3301 o Google responde **403**: a restrição por referrer da chave
  está ativa. Para testar nessa porta, adicione `http://localhost:3301/*` às
  restrições (não é necessário em produção).
- Sem chave, `mapsEmbedUrl` retorna `null` e o cartão mostra endereço + links
  (coberto por `tests/unit/maps.test.ts`).
- Evidência: `docs/auditoria/capturas/mapa-cliente.png`.

**Pendente do dono:** confirmar que `https://lavo-six.vercel.app/*` e o domínio
final estão nas restrições da chave e configurar
`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` na Vercel.

---

## Preparação da Fase 6 (banco relacional)

- Projeto completo em [`MIGRACAO-BANCO.md`](./MIGRACAO-BANCO.md): 24 tabelas de
  negócio + 4 de controle, IDs `TEXT`, RLS por comando, snapshot + diff,
  espelho por tenant e bucket privado.
- **A-00 corrigido antes do cutover:** o `dbCache` global de `queries.ts` foi
  removido. Os builders recebem o snapshot explicitamente
  (`buildQuoteRows(db, …)`, `buildWorkOrderRows(db, …)`,
  `buildScheduleItems(db, …)`), eliminando o risco de vazamento entre tenants
  quando a leitura passar a ser por tenant.
- Regressão: `tests/integration/tenant-isolation.test.ts` (21 casos, incluindo
  builders com snapshot explícito).

### Implementação no branch `feat/banco-relacional`

- `prisma/migrations/0002_relacional/migration.sql`: 28 tabelas, 99 policies,
  46 FKs compostas, 5 funções `app_*` (3 `SECURITY DEFINER`), RLS `FORCE` e
  zero `DELETE` para `lavo_app`.
- `scripts/stage-relacional.mjs`: aplica a 0002 em schema isolado e prova RLS.
- **Ensaio local (PostgreSQL 17.12 portátil, fora do repo): 39/39 checagens**,
  incluindo leitura por tenant, insert cruzado negado, FK composta, login,
  token público, snapshot e signup.
- `tests/unit/migration-sql.test.ts`: 25 testes estáticos de cobertura/segurança.
- `scripts/import-jsonb.mjs`: importador idempotente do jsonb para as 24 tabelas
  de negócio + espelho, com checksum canônico por tenant.
- **Gate do importador (staging local, 26/26 checagens):**
  - backup real: 11 tenants, 556 linhas, 11/11 checksums iguais
    (agregado `12e36362…f2e`);
  - segunda execução: contagens e checksums idênticos;
  - A/B como `lavo_app`: 0 linhas sem GUC, A não vê B, insert cruzado `42501`;
  - espelho com 13 tenants; truncar → restaurar do espelho → 13/13 checksums
    iguais (agregado `a81678e6…1ca`).
- `verify` passou a **308 testes**.
- **Nada foi aplicado no Supabase.** A execução depende de staging com role
  admin (criar `lavo_migrator`/`lavo_auth`), plano com backup e janela aprovada.

### Backup e restauração

- `docs/BACKUP-RESTORE.md`: dump diário cifrado (AES-256-GCM), tarefa
  `Lavo Backup Diario` às 02:30, retenção e cópia no OneDrive.
- Restauração ensaiada em banco local: **RTO 6,1 s**, SHA-256 do estado igual.
- Dumps de produção foram gerados em modo somente leitura; as cópias locais com
  PII usadas no ensaio (`lavo_staging`/`lavo_drill`) foram removidas após o teste.
- A chave AES fica fora do projeto e do OneDrive; é o ponto único de falha.

---

## Performance (15/12/2026)

- Causa: cada consulta lia o documento jsonb inteiro (~215 KB) no Supabase sem
  memoização — **4 a 8 leituras por página** e 4 na busca do topo.
- Correção: `cache` do React por requisição em `readDb`/`readDbForTenant` e
  cache via `AsyncLocalStorage` para route handlers (`/api/search`,
  `/api/relatorios/csv`, `/api/fotos/[id]`).
- Resultado: **1 leitura por página**; `/clientes/[id]` de 5,7 s para 0,58 s;
  demais páginas ~0,27–0,35 s; busca de 1,1–2,6 s para ~0,39 s (quente).
- Detalhes e reprodução: [`PERFORMANCE.md`](./PERFORMANCE.md) e
  `npm run perf:smoke`.

---

## Fase 7 — LGPD, observabilidade e operação (parcial)

**Feito e verificado (17/12/2026):**

- Páginas públicas `/termos` e `/privacidade` (versão 1.0), linkadas no rodapé
  da landing, login/cadastro e Central de ajuda.
- Exportação LGPD do titular: `GET /api/clientes/[id]/exportar` (JSON com
  cadastro, locais, orçamentos, ordens, pagamentos, agenda, metadados de fotos
  e auditoria; sem token público nem chave de storage), botão de download na
  ficha do cliente; `customers:write`, 401/403/404 e isolamento por tenant.
- Consentimento corrigido (M-13): checkbox só vale `"on"`; desmarcar revoga com
  `source: "revogacao"` e a ficha mostra "Sem consentimento registrado".
- Auditoria de cliente sem PII (M-03): guarda `customerId`, `consent` e
  `changedFields`, não nome/telefone.
- Expurgo de retenção: `scripts/lgpd-expurgo.mjs` (dry-run por padrão;
  `--apply`; `--file`/`--now`), serviço puro testado — 30 dias após soft delete
  pseudonimiza cliente, remove locais/fotos/notas e expurga auditoria (2 anos;
  5 financeiro), preservando pagamentos.
- Observabilidade: `instrumentation.ts` (`onRequestError`) grava JSON sem PII
  (path sem query, rota, `digest`, código) e envia alerta opcional para
  `LAVO_ALERT_WEBHOOK_URL`.
- Runbook operacional em [`RUNBOOK.md`](../RUNBOOK.md) (deploy/rollback, banco,
  incidentes, LGPD, DDL/cutover, rotina).
- DDL/cutover agendados: aviso em **17/12/2026 22:00 BRT** e janela em
  **19/12/2026 22:00 BRT** (America/Sao_Paulo).

**Pendente (depende de contas/chaves do dono):**

- E-mail transacional (Resend) e fluxo de recuperação de senha com token.
- Cobrança (Asaas) e webhook idempotente; WhatsApp (Evolution API).
- Sentry/OTel (o gancho é `register()` em `instrumentation.ts`).
- Validação jurídica dos textos legais e indicação do encarregado pela empresa
  contratante.

---

## Débitos e próximos passos

1. Uploads em `/tmp` somem na Vercel — Supabase Storage (Fase 6).
2. `LAVO_ENABLE_DEMO` deve ser desligado no go-live (Fase 8).
3. Variáveis da Vercel (`DATABASE_URL`, `AUTH_SECRET`, `LAVO_DB_SSL`,
   `NEXT_PUBLIC_APP_URL`) precisam de confirmação do dono na Vercel.
4. Migração do jsonb para tabelas relacionais com RLS (Fase 6): projeto
   entregue; executar somente após aprovação do dono.
5. Ampliar a cobertura E2E de estados de erro (sessão expirada, 500
   controlado) e das consultas externas de CEP/CNPJ.
