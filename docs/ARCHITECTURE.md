# Lavô — Arquitetura

**Versão:** 1.0 · **Data:** 10/12/2026 · **Dono:** Atlas
**Escopo:** visão de camadas, fronteiras, fluxos críticos, isolamento, autorização,
observabilidade e limites conhecidos do MVP. Decisões e trade-offs ficam em `docs/DECISIONS.md`;
regras de negócio em `docs/DOMAIN.md`; assinaturas em `docs/CONTRACTS.md`.

> **Estado da implementação em 10/12/2026.** Existem autenticação (entrar, cadastro, recuperar),
> dashboard, formulário de cliente, layout do app, design system, tema e rotas auxiliares
> (`api/search`, `api/cep`, `api/cnpj`). As telas de clientes/orçamentos/OS/agenda e as actions de
> orçamento, OS, agenda, financeiro, estoque e configurações, além das rotas `/api/fotos/[id]` e
> `/api/relatorios/csv`, estão **especificadas em `CONTRACTS.md`**, mas ainda não implementadas.
> Onde este documento descreve esses fluxos, leia como arquitetura-alvo acordada, não como código
> existente. Leitura de tela sempre por `server/data/queries.ts`; escrita sempre por `mutateDb`.

---

## 1. Visão em uma frase

SaaS multi-tenant de lavagem e reforma de estofados: Next.js 16 (App Router, React 19,
TypeScript estrito) renderiza no servidor, server actions concentram mutação, o domínio é puro e
testável, e a persistência é um repositório JSON atrás de consultas escopadas — com PostgreSQL +
RLS como destino de produção (ADR-001).

```mermaid
flowchart LR
  C[Cliente do estúdio] -->|link público de orçamento| APP
  U[Equipe: dono, gerente, atendente, técnico] --> APP
  APP[Next.js App Router] --> Q[server/data/queries.ts]
  APP --> A[server/actions]
  Q --> D[domain puro]
  A --> D
  Q --> S[server/db/store.ts]
  A --> S
  S --> J[(.data/db.json)]
  S -. produção .-> P[(PostgreSQL + RLS)]
  A --> F[(storage/uploads)]
  F -. porta de storage .-> O[(S3 / R2)]
```

---

## 2. Camadas e regra de dependência

| Camada | Arquivos | Responsabilidade | Proibido |
|--------|----------|------------------|----------|
| Apresentação | `app/**`, `components/**` | RSC, layout, estados de tela, formulários | Regra de negócio, acesso direto a `store.ts` |
| Aplicação | `server/actions/**`, `server/data/queries.ts` | Orquestrar caso de uso, validar, escopar por tenant, montar DTO | Cálculo de domínio duplicado, `fetch` interno para si |
| Domínio | `domain/**` | Status, etapas, preços, permissões, planos — funções puras | `react`, `next`, `node:fs`, I/O, aleatoriedade |
| Infraestrutura | `server/db/**`, `server/auth/**`, `server/theme.ts` | Persistência, sessão, senha, tema, storage | Regra de negócio, decisão de permissão |
| Suporte | `lib/**` | Formatação, máscaras, validadores, schemas Zod, i18n | Estado, tenant, sessão |
| Conteúdo | `messages/pt-BR.ts` | Texto de interface tipado | Lógica |

Regra de ouro: **dependência aponta para dentro**. `domain` não conhece nada; `queries/actions`
conhecem `domain` e infraestrutura; `app` só conhece `queries`, `actions` e `domain` (para tipos e
rótulos). Nenhum componente importa `server/db/store.ts`.

Fatos que sustentam a regra: `domain/work-order/status.ts` não importa nada; `domain/quote.ts`
importa apenas tipos de `domain/entities`; `server/data/queries.ts` importa `server-only` e
`domain`, nunca componente.

---

## 3. Fronteiras por módulo

| Módulo | Entidades próprias | Escreve com | Lê com |
|--------|--------------------|-------------|--------|
| Clientes | `Customer`, `Address` | `server/actions/customers.ts` | `listCustomers`, `getCustomerDetail`, `getCustomerOptions` |
| Orçamentos | `Quote`, `QuoteItem` | `server/actions/quotes.ts` | `listQuotes`, `getQuoteDetail`, `getQuoteByToken` |
| Ordens de serviço | `WorkOrder`, `WorkOrderItem`, `Photo` | `server/actions/orders.ts` | `listWorkOrders`, `getWorkOrderDetail`, `listWorkOrdersForBoard` |
| Agenda e entregas | `Appointment` | `server/actions/schedule.ts` | `listSchedule`, `listDeliveries` |
| Estoque | `StockItem`, `StockMovement` | `server/actions/stock.ts` | `getStock` |
| Financeiro | `Payment` | `server/actions/finance.ts` | `getFinance` |
| Relatórios | — (leitura) | `GET /api/relatorios/csv` | `getReports` |
| Assinatura | `Subscription`, `Plan` | `server/actions/settings.ts` (`changePlanAction`) | `getBilling`, `getPlans`, `getPlanUsage` |
| Configurações | `Tenant`, `User`, `ServiceCatalogItem` | `server/actions/settings.ts` | `getSettings`, `getCatalog` |

Regras de fronteira:

1. Um módulo **não importa a action de outro**. Compartilhamento é por consulta em `queries.ts` ou
   por função de domínio.
2. Um módulo **não escreve em coleção alheia**. Exceção explícita: ao aprovar orçamento, a action
   de orçamento cria `WorkOrder` (transição de funil, documentada em DOMAIN).
3. Leitura cruzada é permitida (ex.: OS lê cliente para exibir nome), mas sempre com `tenantId` da
   sessão e sem escrever.
4. `AuditLog` é escrito pela action que muta, no mesmo `mutateDb`, com `before`/`after` mínimos.

No runtime JSON, todas as coleções vivem em um arquivo (`DatabaseShape` em
`domain/entities.ts`). A fronteira é **disciplina de código + revisão**, não mecanismo de banco.
Isso é aceitável no MVP e é justamente o que a RLS corrige em produção.

---

## 4. Fluxos críticos

### 4.1 Link público → aprovação → OS

```mermaid
sequenceDiagram
  participant C as Cliente
  participant P as Página pública
  participant A as approveQuoteByTokenAction
  participant Q as queries/store
  C->>P: abre /orcamento/{token}
  P->>Q: getQuoteByToken(token)
  Q-->>P: quote + customer + tenant
  C->>A: confirma aprovação
  A->>Q: valida token, validade e status
  A->>Q: mutateDb marca aprovado e cria OS
  Q-->>A: orderNumber
  A-->>C: confirmação com número da OS
```

Precondições: token existe, orçamento em `enviado` ou `aprovado` (idempotência), validade não
vencida. Efeitos: `quote.status = aprovado`, `approvedAt`, OS com status `aprovada`, número
sequencial por tenant, endereço copiado do cliente, prazo de 7 dias, `quoteId` preenchido,
`AuditLog`. Riscos: dupla aprovação concorrente deve ser barrada **dentro** da mutação (checar
status no mesmo bloco, não só antes), senão nascem duas OS. `getQuoteByToken` não recebe tenant e
busca por token — é a única leitura legitimamente fora de escopo de sessão.

### 4.2 Avanço de etapa → status macro

1. `advanceItemStageAction(orderId, itemId)` exige `orders:transition`.
2. Técnico só avança item de OS com `assigneeId === user.id` (regra da action, não do RBAC).
3. `nextStageForItem` calcula a próxima etapa da sequência do item; `stageHistory` recebe
   `{ stage, at, by }`.
4. `computeMacroStatus(items, order.status)` recalcula o status macro.
5. `AuditLog` (`before/after`), `revalidatePath`, retorno de erro amigável.

Falhas previstas: item de outra OS, etapa final (sem próxima), item inexistente, ordem cancelada.
Toda validação ocorre antes de mutar, para não deixar mutação parcial (ver §7).

### 4.3 Cancelamento com estorno

`cancelOrderAction(orderId, reason)` exige `orders:cancel` e motivo ≥ 4 caracteres. Bloqueia OS
`entregue`; `pronta` não está em `CANCELLABLE_STATUSES` (ADR-004). Grava `cancelada`,
`canceledAt`, `cancelReason`; pagamentos `pago` viram `estornado`; `AuditLog`. Não devolve estoque,
não remove compromissos, não cancela orçamento — consequências conhecidas e documentadas em DOMAIN.

### 4.4 Entrega

`pronta → entregue` grava `deliveredAt`. Pagamento pode seguir pendente (a entrega não bloqueia
financeiro). `listDeliveries` mostra compromissos do dia e OS `pronta` sem horário marcado.

### 4.5 Foto

`uploadPhotoAction` valida tipo e tamanho, gera chave `${tenantId}/${uuid}.${ext}`, grava no
storage, cria `Photo` e revalida a OS. `GET /api/fotos/[id]` exige sessão, compara `tenantId` e
responde com cache privado curto. A chave nunca vem do cliente.

### 4.6 Troca de plano

`changePlanAction` exige `billing:write` (só `owner` tem). Atualiza `Subscription.plan`, grava
auditoria, revalida o layout — o uso exibido na sidebar (`app/(app)/layout.tsx` → `getBilling`)
recalcula. Sem cobrança real (ADR-009).

---

## 5. Concorrência e numeração

**Hoje (JSON).** `mutateDb` encadeia mutações em uma promessa (`queue`) e grava com arquivo
temporário + `rename`. Cada mutação enxerga o estado mais recente **do processo**. Consequências:
serialização correta em uma instância; nenhuma proteção entre processos; `cache` em memória é
compartilhado por todas as requisições do processo.

Numeração: `Math.max(...numbers do tenant) + 1` dentro da mutação (`ORC-`, `OS-`). Nunca reutiliza
número; cancelamento não devolve.

**Produção (Postgres).** Duas opções foram comparadas em ADR-014. Escolha: tabela
`tenant_counters(kind, tenant_id, last_value)` com `UPDATE ... RETURNING` na mesma transação da
criação, mais `UNIQUE (tenant_id, number)`. `MAX+1` puro fica proibido. Toda operação de escrita
usa transação com `SET LOCAL app.tenant_id` para a RLS.

**Leitura.** `queries.ts` mantém `dbCache` para permitir builders síncronos (`buildWorkOrderRows`,
`buildScheduleItems`, `buildQuoteRows`). Em produção esses builders viram montagem sobre resultado
de query; o padrão de DTO de tela se mantém.

---

## 6. Isolamento por tenant e autorização

### 6.1 Tenant

- Fonte única: `SessionUser.tenantId`, resolvido do JWT e **revalidado** contra o usuário no banco
  (`getSessionUser`). Nunca aceitar `tenantId` de formulário, query string ou header.
- Toda função de `queries.ts` recebe `tenantId` como primeiro argumento e filtra explicitamente.
- Server action chama `requireActionUser()` antes de qualquer leitura/escrita.
- Chave de arquivo de foto inclui o tenant; a rota de download revalida.
- Exceção documentada: página pública de orçamento é escopada pelo token, não pela sessão.
- Em produção, RLS fecha o buraco residual: política `USING (tenant_id = current_setting('app.tenant_id')::text)`
  em todas as tabelas, inclusive `audit_logs`, com papel de aplicação **sem** `BYPASSRLS`.
- Critério de aceite: teste automatizado com dois tenants (seed tem `tnt_nimbus` e `tnt_higieniza`)
  provando que nenhuma consulta cruza dados.

Risco atual: no JSON não há mecanismo; um `find` sem filtro vaza. Por isso a regra "toda consulta
recebe tenantId" é inegociável (`docs/AGENT-BRIEF.md`, regra 4).

### 6.2 Papéis

`domain/permissions.ts` define 4 papéis e uma matriz de ações.

| Capacidade | owner | manager | attendant | technician |
|------------|:-----:|:-------:|:---------:|:----------:|
| Dashboard e clientes (ler) | ✔ | ✔ | ✔ | ✔ |
| Cliente criar/editar | ✔ | ✔ | ✔ | — |
| Cliente excluir | ✔ | ✔ | — | — |
| Orçamentos (ler/editar/enviar) | ✔ | ✔ | ✔ | ler |
| OS criar/editar | ✔ | ✔ | ✔ | — |
| OS transicionar | ✔ | ✔ | ✔ | ✔ (própria) |
| OS cancelar | ✔ | ✔ | — | — |
| Agenda (ler/escrever) | ✔ | ✔ | ✔ | ler |
| Estoque (ler/escrever) | ✔ | ✔ | ler | ler |
| Financeiro (ler/escrever) | ✔ | ✔ | ler | — |
| Relatórios / configurações | ✔ | ✔ | — | — |
| Assinatura (ler / escrever) | ✔ | ler | — | — |
| Convidar usuários | ✔ | ✔ | — | — |

Regras: `assertCan` no início de cada action (nunca só na UI); a UI usa `visibleNavFor` apenas para
esconder navegação, não como autorização; toda negativa vira erro de formulário amigável, não stack
trace. O escopo "própria OS" do técnico **não** está no RBAC — é checagem de `assigneeId` na action
(lacuna registrada em DECISIONS, item 2 da revisão).

---

## 7. Integridade de escrita

`mutateDb` não tem rollback: se o mutator lançar depois de alterar o objeto, a alteração fica na
memória e pode ser persistida na próxima escrita bem-sucedida. Contrato interno:

1. Validar tudo antes de mutar (existência, permissão, unicidade, transição).
2. Lançar erro só antes da primeira mutação; depois disso, a operação deve ser infalível.
3. `AuditLog` é o último efeito, no mesmo mutator.

No Postgres, a transação resolve; no JSON, a disciplina acima é a proteção. `writeAtomic` evita
arquivo corrompido, mas não `fsync` — queda de energia pode perder a última escrita.

---

## 8. Observabilidade

| Necessidade | Hoje | Destino |
|-------------|------|---------|
| Trilha de negócio | `AuditLog` com ator, ação, entidade, antes/depois | Mantém; retenção e anonimização definidas |
| Erro de aplicação | `error.tsx`/`ErrorState` na UI | Sentry (ou equivalente) com release e tenant |
| Log de requisição | Nenhum log estruturado | Logger JSON com `requestId`, `tenantId`, `userId`, rota, duração |
| Métrica | Nenhuma | Contadores de erro, p95 por rota, fila de mutação |
| Saúde | Nenhum endpoint | `GET /api/health` com verificação de store e disco |
| Alerta | Nenhum | Dono explícito para erro 5xx e falha de escrita |

Fato: não há OpenTelemetry, Sentry ou logger no `package.json`. `AuditLog` responde "quem mudou o
quê", não "por que a requisição falhou".

---

## 9. Desempenho e cache

- Páginas são Server Components; filtros e busca vivem na URL, não em estado global.
- `readDb` mantém o banco em memória: leitura é O(n) em memória, sem I/O por consulta.
- Paginação em 20 itens (listas) e 24 (OS). Busca global exige 2 caracteres e devolve no máximo 4
  por tipo (`app/api/search/route.ts`).
- CEP consulta ViaCEP e cai para BrasilAPI, com cache em memória de 24 h e timeout de 4 s
  (`app/api/cep/route.ts`).
- `revalidatePath` após mutação. Não há cache de dados por tenant além do banco em memória.
- Orçamento de UI é responsabilidade de Íris/Vetor (LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1).

---

## 10. Limites conhecidos

1. **Um processo escritor.** Duas instâncias do app sobre o mesmo `.data/db.json` corrompem
   numeração e perdem escrita. Não escalar horizontalmente antes do Postgres.
2. **Sem transação entre entidades.** Falha no meio de uma operação composta pode deixar estado
   parcial (mitigado pela ordem de validação).
3. **Board incompleto por paginação.** `listWorkOrdersForBoard` usa `listWorkOrders(..., page: 1)`
   com 24 itens: com mais OS, colunas ficam faltando.
4. **Atrasada filtrada em memória.** `listWorkOrders` calcula `displayStatus` por linha; no
   Postgres vira predicado indexável.
5. **Fotos do cliente.** `getCustomerDetail` filtra fotos por `quoteId`; fotos de OS não aparecem
   no histórico do cliente.
6. **Sem jobs.** Nada roda em background: sem expiração de orçamento gravada, sem cobrança, sem
   limpeza de arquivo, sem envio de e-mail.
7. **Sem e-mail.** Convite cria senha temporária e não envia; recuperação de senha é apenas
   mensagem genérica.
8. **Sem PDF no servidor.** Documento sai por página de impressão (ADR-007).
9. **Fuso.** Datas `datetime-local` são interpretadas no fuso do processo; em servidor UTC a agenda
   desloca 3 h (lacuna P1 na revisão de DECISIONS).
10. **Storage local.** Disco efêmero em serverless, sem backup, sem EXIF strip, sem miniatura
    (ADR-012).
11. **Cobrança manual.** Sem gateway, sem inadimplência efetiva, sem bloqueio de limite.
12. **Sem rate limit no link público.** Aprovação/recusa pública não tem limite por IP.

---

## 11. Ambientes e implantação

| Ambiente | Persistência | Segredo | Observação |
|----------|--------------|---------|------------|
| Local | `.data/db.json`, `storage/uploads` | `AUTH_SECRET` opcional em dev | Porta 3001; não iniciar servidor sem pedido |
| Preview | Um store por deploy | `AUTH_SECRET` obrigatório | Sem dados reais; storage efêmero |
| Produção | PostgreSQL gerenciado + object storage | `AUTH_SECRET`, credenciais do banco | RLS ativa, usuário sem `BYPASSRLS`, backup com RPO/RTO definidos |

Critérios para o primeiro deploy real: schema + RLS + teste de dois tenants (P1), correção de fuso
(P1), storage durável (P1/P2), backup e health check (P3), política de retenção declarada.

---

## 12. Revisão

Arquitetura é decisão datada. Este documento muda por ADR em `docs/DECISIONS.md`, não por edição
silenciosa. Revisar quando: entrar em produção, mudar o modelo de persistência, surgir segundo
processo/instância, ou o produto ganhar um módulo que atravesse duas fronteiras.
