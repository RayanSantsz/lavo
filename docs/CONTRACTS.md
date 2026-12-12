# Lavô — Contratos de server actions e consultas

Este arquivo é a fronteira entre backend (agente Forge) e UI (agentes Iris/Vetor). As assinaturas
abaixo são **obrigatórias**; se precisar mudar, avise no relatório final.

## Convenções

- Toda action começa com `"use server"` e valida com Zod (`lib/schemas.ts` quando aplicável).
- Toda action: `const user = await requireActionUser(); assertCan(user.role, "<ação>");`
- Escritas passam por `mutateDb((db) => { ... })`; leituras por `readDb()` ou `queries.ts`.
- Numeração sequencial por tenant dentro da transação:
  `Math.max(0, ...db.quotes.filter(q => q.tenantId === tenantId).map(q => q.number)) + 1`.
- Após mutação: `revalidatePath(...)` e, quando fizer sentido, `redirect(...)`.
- Erros de formulário retornam `{ error?, fieldErrors? }`; **não** lance erro para o usuário final.
- AuditLog: `{ id: randomUUID(), tenantId, actorId: user.id, action, entity, entityId, before?, after?, createdAt }`.

## `server/actions/quotes.ts` (Forge)

```ts
export interface QuoteActionState { error?: string; fieldErrors?: Record<string, string[]> }

export interface QuoteItemPayload {
  description: string;
  serviceId?: string;
  category: "lavagem" | "reforma" | "impermeabilizacao" | "outro";
  quantity: number;          // inteiro >= 1
  unitPriceCents: number;    // inteiro >= 1
}

// FormData: id? | customerId | validUntil (YYYY-MM-DD) | discountCents (int) | notes? |
//           items (JSON.stringify(QuoteItemPayload[]))
// Cria com status "rascunho" e publicToken; total recalculado no servidor.
// Sucesso: redirect(`/orcamentos/${id}?salvo=1`).
export async function saveQuoteAction(prev: QuoteActionState, formData: FormData): Promise<QuoteActionState>

// status -> "enviado", sentAt=now; retorna { url: publicQuoteUrl }.
export async function sendQuoteAction(quoteId: string): Promise<{ error?: string; url?: string }>

// Exige quote.status === "aprovado" e ausência de OS ativa para a quote.
// Cria WorkOrder (status "aprovada") com 1 item por linha, prazo 7 dias, endereço do cliente,
// número sequencial. Retorna { orderId }.
export async function convertQuoteToOrderAction(quoteId: string): Promise<{ error?: string; orderId?: string }>

export interface PublicQuoteState { error?: string; success?: boolean; workOrderNumber?: number }

// Público (sem sessão). Valida token, expiração e status "enviado"/"aprovado".
// Marca aprovado, approvedAt e cria a OS (mesma regra do convert).
// FormData: name (confirmação de quem aprovou) — opcional.
export async function approveQuoteByTokenAction(
  token: string, prev: PublicQuoteState, formData: FormData,
): Promise<PublicQuoteState>

// Recusa pública; status "recusado". FormData: reason?.
export async function rejectQuoteByTokenAction(
  token: string, prev: PublicQuoteState, formData: FormData,
): Promise<PublicQuoteState>
```

## `server/actions/orders.ts` (Forge)

```ts
export interface OrderActionState { error?: string; fieldErrors?: Record<string, string[]> }

// FormData: customerId | deadline (YYYY-MM-DD) | scheduledAt? ("YYYY-MM-DDTHH:mm") | notes? |
//           items (JSON.stringify([{ piece, services: ServiceCategory[], priceCents }]))
// Cria OS status "orcada"; número sequencial; endereço copiado do cliente.
// Sucesso: redirect(`/ordens/${id}?criada=1`).
export async function createOrderAction(prev: OrderActionState, formData: FormData): Promise<OrderActionState>

// Transições permitidas (domain/work-order/status.ts). Para "pronta", exige/força todos os itens
// na etapa "entrega". Para "entregue", exige status "pronta" e grava deliveredAt.
export async function setOrderStatusAction(
  orderId: string, status: "aprovada" | "pronta" | "entregue",
): Promise<{ error?: string }>

// Avança a etapa do item (stageSequenceFor/nextStageForItem) e recalcula o status macro
// (computeMacroStatus). Técnico só pode na própria OS (assigneeId === user.id).
export async function advanceItemStageAction(orderId: string, itemId: string): Promise<{ error?: string }>

// Motivo obrigatório (>= 4 caracteres). Status "cancelada", canceledAt/cancelReason.
// Pagamentos "pago" viram "estornado"; AuditLog. Bloqueia se já entregue.
export async function cancelOrderAction(orderId: string, reason: string): Promise<{ error?: string }>

export interface PhotoActionState { error?: string; success?: string }

// FormData: workOrderId | kind ("antes"|"depois"|"detalhe") | file (<= 8 MB, image/*)
// Salva em storage/uploads, cria Photo (key = `${tenantId}/${uuid}.${ext}`), revalidate.
export async function uploadPhotoAction(prev: PhotoActionState, formData: FormData): Promise<PhotoActionState>

export async function updateOrderNotesAction(orderId: string, notes: string): Promise<{ error?: string }>
```

## `server/actions/schedule.ts` (Forge)

```ts
// Reagenda um compromisso mantendo a duração; valida choque de horário do mesmo responsável.
// newStartISO no formato ISO ("YYYY-MM-DDTHH:mm"). Retorna erro amigável em conflito.
export async function rescheduleAppointmentAction(
  appointmentId: string,
  newStartISO: string,
): Promise<{ error?: string }>
```

## `server/actions/finance.ts` (Forge)

```ts
export async function markPaymentPaidAction(paymentId: string): Promise<{ error?: string }>
export interface PaymentActionState { error?: string; fieldErrors?: Record<string, string[]> }
// FormData: workOrderId | amountCents | method | dueDate (YYYY-MM-DD) | status? ("pago"|"pendente")
export async function createPaymentAction(prev: PaymentActionState, formData: FormData): Promise<PaymentActionState>
```

## `server/actions/stock.ts` (Forge)

```ts
export interface StockActionState { error?: string; fieldErrors?: Record<string, string[]> }
// FormData: stockItemId | type ("entrada"|"saida"|"ajuste") | quantity | reason
// Atualiza balance (ajuste define o saldo), grava StockMovement e AuditLog.
export async function createStockMovementAction(prev: StockActionState, formData: FormData): Promise<StockActionState>
```

## `server/actions/settings.ts` (Forge)

```ts
export interface SettingsActionState { error?: string; fieldErrors?: Record<string, string[]>; ok?: boolean }
// FormData: name | document | phone | email
export async function updateTenantAction(prev: SettingsActionState, formData: FormData): Promise<SettingsActionState>

// FormData: name | category | basePriceCents | unit | estimatedMinutes
export async function createCatalogItemAction(prev: SettingsActionState, formData: FormData): Promise<SettingsActionState>

// FormData: name | email | role | phone. Cria usuário ativo com senha temporária aleatória.
// Retorna { ok: true } e grava AuditLog (não envie e-mail no MVP).
export async function inviteUserAction(prev: SettingsActionState, formData: FormData): Promise<SettingsActionState>

// Troca o plano da assinatura; uso no limite é recalculado na UI. Sem cobrança real (provider manual).
export async function changePlanAction(planCode: "essencial" | "profissional" | "escala"): Promise<{ error?: string }>
```

## Rotas de arquivo (Forge)

- `GET /api/fotos/[id]` — sessão obrigatória; valida `photo.tenantId === user.tenantId`; lê
  `storage/uploads/<key>` e devolve o arquivo com `Content-Type` e cache privado curto.
- `GET /api/relatorios/csv` — sessão; CSV (UTF-8 BOM, `;`) com OS, cliente, status, total, prazo,
  pago. Cabeçalho `Content-Disposition`.

## Consultas disponíveis (`server/data/queries.ts`)

```ts
listCustomers(tenantId, { q?, page?, type? })            // Paginated<CustomerListItem>
getCustomerDetail(tenantId, id)                           // { customer, orders, quotes, photos } | null
getCustomerOptions(tenantId, q?)                          // { id,name,phone,document,address }[]
listQuotes(tenantId, { q?, page?, status? })              // Paginated<QuoteListItem>
getQuoteDetail(tenantId, id)                              // { quote, customer, workOrderId?, photos } | null
getQuoteByToken(token)                                    // { quote, customer, tenant } | null
listWorkOrders(tenantId, { q?, page?, status?, assigneeId? })
listWorkOrdersForBoard(tenantId, { q? })                  // colunas aprovada/em_lavagem/em_reforma/pronta
getWorkOrderDetail(tenantId, id)                          // order, customer, quote?, photos, payments, appointments, assignee?, audit, display
listSchedule(tenantId, { from: Date, to: Date, assigneeId? })
listDeliveries(tenantId, day?)                            // { scheduled, readyWithoutSchedule, dateKey }
getDashboard(tenantId), getFinance(tenantId), getReports(tenantId), getStock(tenantId),
getBilling(tenantId), getSettings(tenantId), getCatalog(tenantId), getPlans()
```

Formatadores: `lib/format.ts` — `formatBRL(cents,{compact})`, `formatDate`, `formatTime`,
`formatDateTime`, `formatDayMonth`, `formatWeekday`, `formatVariation`, `dateKey`, `monthKey`,
`greeting`, `firstName`, `formatRelative`. Máscaras em `lib/masks.ts`.

## Componentes de UI existentes

`Button`, `IconButton`, `LinkButton`, `Badge`, `StatusBadge`, `QuoteStatusBadge`,
`TextField`, `Textarea`, `Select`, `CurrencyField`, `Checkbox`, `ReadOnlyField`,
`Card`, `CardHeader`, `KpiCard`, `PageHeader`, `SectionTitle`, `Divider`,
`Table*`, `Stepper`, `Modal`, `ConfirmDialog`, `Drawer`, `Dropdown*`, `Toast`, `Tooltip` (pendente),
`EmptyState`, `ErrorState`, `Skeleton`, `TableSkeleton`, `Avatar`, `Logo`, `ThemeToggle`,
`SearchForm`, `Pagination`, `NavIcon`.


---

## Climatização e contratos

Novas server actions:

- `createEquipmentAction`, `updateEquipmentAction`, `archiveEquipmentAction`
- `createMaintenanceContractAction`, `updateMaintenanceContractAction`, `endMaintenanceContractAction`
- `generateMaintenanceVisitAction`
- `saveChecklistAction`

Novas consultas:

- `listEquipment`, `getEquipmentDetail`, `getEquipmentOptions`, `getAllSites`
- `listMaintenanceContracts`, `getMaintenanceContractDetail`, `getUpcomingMaintenance`
- `getStaffOptions`, `getContractOptions`

Regras de contrato: geração de OS idempotente por visita, conclusão ao entregar a OS e criação da próxima visita. Checklist de climatização bloqueia a etapa de entrega enquanto houver item pendente.
