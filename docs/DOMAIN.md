# Lavô — Modelo de domínio

**Versão:** 1.0 · **Data:** 10/12/2026 · **Dono:** Atlas
**Fontes:** `domain/entities.ts`, `domain/work-order/status.ts`, `domain/quote.ts`,
`domain/permissions.ts`, `lib/validators.ts`, `lib/schemas.ts`, `server/db/seed.ts`.
Onde a regra não existe no código, está marcado como **lacuna** — não inventei comportamento.

> **Nota de implementação (10/12/2026).** Máquina de status da OS, cálculo de macro, etapas,
> validações e permissões já existem em `domain/**`. As regras de orçamento, conversão em OS,
> cancelamento, estorno, numeração em produção e agenda estão **especificadas em
> `docs/CONTRACTS.md`**; o código dessas actions ainda não existe. Trate essas seções como o
> contrato de domínio a implementar, não como comportamento verificado em execução.

---

## 1. Linguagem

| Termo | Definição | Entidade |
|-------|-----------|----------|
| Tenant | Estúdio cliente do SaaS. Fronteira de dados. | `Tenant` |
| Usuário | Pessoa com papel dentro do tenant | `User` |
| Cliente | Pessoa física ou jurídica atendida | `Customer` |
| Peça | Item físico lavado/reformado (sofá, colchão, poltrona) | `WorkOrderItem.piece` |
| Orçamento | Proposta comercial com validade e link público | `Quote` |
| OS | Ordem de serviço: execução, prazo e entrega | `WorkOrder` |
| Etapa | Fase física da peça | `WorkOrderStage` |
| Status macro | Fase da OS inteira | `WorkOrderStatus` |
| Compromisso | Coleta, serviço ou entrega na agenda | `Appointment` |
| Pagamento | Parcela vinculada à OS | `Payment` |

Fluxo macro do produto: Cliente → Orçamento → OS → Agenda → Entrega → Financeiro.

---

## 2. Enumeradores

```text
ServiceCategory   lavagem | reforma | impermeabilizacao | outro
WorkOrderStatus   orcada | aprovada | em_lavagem | em_reforma | pronta | entregue | cancelada
WorkOrderStage    recebido | higienizacao | reforma | secagem | entrega
QuoteStatus       rascunho | enviado | aprovado | recusado | expirado
PaymentStatus     pendente | pago | estornado
PaymentMethod     pix | cartao | dinheiro | boleto
AppointmentType   coleta | servico | entrega
Role              owner | manager | attendant | technician
```

`atrasada` **não** é status persistido — é status de exibição derivado (§5).

---

## 3. Máquina de estados da OS

Fonte: `TRANSITIONS` em `domain/work-order/status.ts`.

| De | Para | Gatilho | Pré-condição | Efeitos | Quem pode |
|----|------|---------|--------------|---------|-----------|
| `orcada` | `aprovada` | aprovação do cliente (`approveQuoteByTokenAction`) ou confirmação manual (`setOrderStatusAction`) | orçamento em `enviado`/`aprovado`, validade ok (público) | `approvedAt` no orçamento; `AuditLog` | público via token / `orders:transition` |
| `orcada` | `cancelada` | `cancelOrderAction` | motivo ≥ 4 caracteres | `canceledAt`, `cancelReason`, pagamentos pagos → estornados, `AuditLog` | `orders:cancel` (owner, manager) |
| `aprovada` | `em_lavagem` | avanço de item para `higienizacao` | item com `lavagem` ou `impermeabilizacao` | `stageHistory`, recálculo macro | `orders:transition` (+ própria OS) |
| `aprovada` | `em_reforma` | avanço de item para `reforma` (item sem ramo de lavagem) | item com `reforma` | idem | idem |
| `em_lavagem` | `em_reforma` | macro recalculado após avanço | item de reforma avança | idem | idem |
| `em_reforma` | `em_lavagem` | macro recalculado | item de lavagem entra/volta em higienização | idem | idem (sem gatilho automático hoje) |
| `em_lavagem` | `pronta` | todos os itens em `entrega`, ou `setOrderStatusAction("pronta")` | itens em `entrega` (a action força) | macro; `AuditLog` | `orders:transition` |
| `em_reforma` | `pronta` | idem | idem | idem | idem |
| `pronta` | `entregue` | `setOrderStatusAction("entregue")` | status `pronta` | `deliveredAt`, `AuditLog` | `orders:transition` |
| `entregue` | — | terminal | — | — | — |
| `cancelada` | — | terminal | — | — | — |

Transições **proibidas** que geram dúvida frequente:

- `pronta → cancelada`: a peça já está produzida; o caminho é entregar e tratar pós-venda.
- `entregue → qualquer`: encerrado.
- Voltar de `aprovada` para `orcada`: não existe; orçamento aprovado é compromisso.
- `orcada → em_lavagem`: produção não começa sem aprovação.

**Lacunas registradas.**

1. `TRANSITIONS` permite `aprovada → em_lavagem/em_reforma`, mas `setOrderStatusAction` (contrato)
   só aceita `aprovada`, `pronta`, `entregue`. A transição de produção é, na prática, derivada da
   etapa — confirmar com Forge.
2. `em_reforma → em_lavagem` existe na matriz, mas `nextStageForItem` só avança; a volta não tem
   gatilho na UI.
3. Ao cancelar, `Appointment` e movimentos de estoque não são revertidos. Regra atual: manter para
   auditoria e tratar manualmente.

---

## 4. Orçamento

| De | Para | Gatilho | Observação |
|----|------|---------|------------|
| `rascunho` | `enviado` | `sendQuoteAction` | grava `sentAt`, garante `publicToken` |
| `enviado` | `aprovado` | aprovação pública ou manual | grava `approvedAt`; cria OS |
| `enviado` | `recusado` | recusa pública | motivo opcional |
| `enviado` | `expirado` | derivado: `validUntil < agora` | `effectiveQuoteStatus`, nunca gravado |
| `aprovado` | — | terminal no orçamento | vira OS |
| `recusado` | — | terminal | — |

Detalhes:

- `rascunho` **não** expira: `effectiveQuoteStatus` só converte `enviado` em `expirado`. Rascunho
  vencido continua rascunho.
- Não há guarda explícita de edição: **inferência** de que a action de salvar permita editar
  `enviado`. Se permitir, o link público pode mudar de valor depois de enviado — risco a fechar na
  implementação da Forge.
- `publicToken` é 24 bytes aleatórios (`base64url` no seed); não há rotação nem revogação.
- Total = Σ(`quantity × unitPriceCents`) − desconto, com desconto limitado a `[0, subtotal]`
  (`computeQuoteTotals`). O total é sempre recalculado no servidor.

---

## 5. Derivados: Atrasada e progresso

### 5.1 Atrasada

```text
isOverdue(deadline, status, now) =
  deadline existe
  AND status ∉ { pronta, entregue, cancelada }
  AND deadline < now
```

- `displayStatus = isOverdue ? "atrasada" : status`.
- `deadline` é gravado como fim do dia (18h no seed) e representa prazo de **produção**.
- OS `pronta` nunca atrasa, mesmo com entrega pendente. Não existe SLA de entrega modelado — se o
  negócio exigir, é indicador novo, não reuso de `atrasada`.

### 5.2 Progresso

```text
progress = round((menor índice de etapa entre os itens + 1) / 5 × 100)
```

| Etapa mínima | Progresso |
|--------------|-----------|
| `recebido` | 20% |
| `higienizacao` | 40% |
| `reforma` | 60% |
| `secagem` | 80% |
| `entrega` | 100% |

Limitação (fato): o índice é global de 5 etapas, mesmo quando o item pula ramo. Item só de reforma
em `reforma` aparece com 60%, embora seja a 2ª de 4 etapas aplicáveis. Serve para leitura rápida,
não para meta contratual.

---

## 6. Status macro calculado

`computeMacroStatus(items, fallback)` aplica a **primeira** regra verdadeira, nesta ordem:

| # | Condição | Resultado |
|---|----------|-----------|
| 0 | `fallback` é `cancelada`, `entregue` ou `pronta` | mantém `fallback` |
| 0b | não há itens | mantém `fallback` |
| 1 | todos os itens em `entrega` | `pronta` |
| 2 | algum item em `higienizacao` | `em_lavagem` |
| 3 | algum item em `reforma` | `em_reforma` |
| 4 | algum item em `secagem` | `em_reforma` se todos os itens em `secagem` forem só de reforma; senão `em_lavagem` |
| 5 | algum item em `recebido` | `orcada` se `fallback` for `orcada`; senão `aprovada` |
| 6 | nenhum caso acima | mantém `fallback` |

Consequências importantes:

- **Não é exatamente "menor progresso".** Uma OS com um item em `recebido` e outro em
  `higienizacao` resulta em `em_lavagem`, embora o progresso mínimo seja 20%.
- A ordem de verificação importa: `higienizacao` vence `reforma`, e `reforma` vence `secagem`.
- OS mista em `secagem` com qualquer item de lavagem permanece `em_lavagem` até `pronta`.
- `fallback` protege estados terminais de regressão por cálculo.

**Drift:** o status gravado não se atualiza sozinho se a etapa mudar por fora da action (seed,
correção manual). `getReports` já expõe `computed` ao lado de `status` para diagnóstico. A UI deve
usar `displayStatus` + etapa, nunca gravar o derivado.

---

## 7. Etapas aplicáveis por serviço

`stageSequenceFor(services)`:

| Serviços do item | Sequência aplicável |
|------------------|---------------------|
| `lavagem` | recebido → higienização → secagem → entrega |
| `impermeabilizacao` | recebido → higienização → secagem → entrega (tratada como lavagem) |
| `reforma` | recebido → reforma → secagem → entrega |
| `lavagem` + `reforma` | recebido → higienização → reforma → secagem → entrega |
| `outro` (ou combinação sem lavagem/reforma) | recebido → secagem → entrega |

Regras:

1. `recebido`, `secagem` e `entrega` são sempre aplicáveis.
2. O ramo de higienização cobre lavagem **e** impermeabilização (ambas molham a peça).
3. `nextStageForItem` avança um passo na sequência; não pula etapa e não volta.
4. Cada avanço grava `{ stage, at, by }` em `stageHistory`; o relatório de tempo por etapa
   (`getReports`) depende desse histórico.
5. Item sem `lavagem`/`reforma` nunca passa por higienização nem reforma: em `recebido` mantém
   `aprovada`; ao entrar em `secagem`, o macro vira `em_lavagem` (regra 4 da tabela §6).

---

## 8. Cancelamento e estorno

Pré-condições (`domain/work-order/status.ts` + contrato):

- Status em `{ orcada, aprovada, em_lavagem, em_reforma }` (`CANCELLABLE_STATUSES`).
- Motivo obrigatório com ≥ 4 caracteres.
- `entregue` bloqueado; `pronta` não é cancelável.
- Permissão `orders:cancel` (owner, manager).

Efeitos:

| Efeito | Regra |
|--------|-------|
| OS | `status = cancelada`, `canceledAt`, `cancelReason`, `updatedAt` |
| Pagamentos | `pago → estornado`; `pendente` permanece pendente (não é cobrado) |
| Estoque | **não** é devolvido automaticamente |
| Agenda | compromissos **não** são removidos |
| Orçamento | permanece `aprovado`; pode gerar nova OS depois (ver §9) |
| Auditoria | `AuditLog` com ação, ator, motivo |

Semântica de estorno no MVP: é mudança de estado, não devolução de dinheiro. Não há gateway
(ADR-009); `paidAt` permanece para histórico. Financeiro soma receita apenas de `pago`
(`getFinance`, `getReports`), então estornado sai do recebido e não entra em contas a receber
(que considera só `pendente`).

Recomendação registrada: ao cancelar, oferecer cancelamento dos compromissos futuros e ajuste de
estoque como ações explícitas — hoje não existe.

---

## 9. Orçamento → OS

Precondições (`convertQuoteToOrderAction` / `approveQuoteByTokenAction`):

1. Orçamento `aprovado` (armazenado; não o `effectiveQuoteStatus`).
2. Nenhuma OS **ativa** (`status != cancelada`) vinculada ao mesmo `quoteId`.
3. Cliente existente no tenant; endereço copiado do cliente.

Mapeamento:

| Origem (`QuoteItem`) | Destino (`WorkOrderItem`) |
|----------------------|---------------------------|
| `description` | `piece` |
| `category` | `services: [category]` |
| `quantity` × `unitPriceCents` | `priceCents` (suposição S1) |
| — | `stage: "recebido"`, `stageHistory` inicial |
| `quote.notes` | `notes` |

Cabeçalho da OS: status `aprovada`, `quoteId`, `customerId`, `address` do cliente, `deadline` =
criação + 7 dias, número sequencial do tenant, `createdBy` do ator, `totalCents` = soma dos itens.

**Lacuna de modelagem (S1):** `WorkOrder` não tem campo de desconto. Se o orçamento tem
`discountCents > 0`, a soma dos itens da OS fica maior que o total aprovado. Opções: ratear o
desconto nos itens (perde a linha original), adicionar `discountCents` à OS (migração de entidade)
ou criar item negativo (polui relatório). Recomendação: adicionar `discountCents` ao agregado OS e
recalcular no servidor. Confirmar com Forge e dono antes de implementar.

**Recriação após cancelamento:** o bloqueio considera apenas OS ativa. Cancelou, pode converter de
novo — comportamento desejado para retrabalho, mas exige auditoria para não parecer duplicidade.

Também é possível criar OS direto (`createOrderAction`), sem orçamento, com status `orcada`. Nesse
caso o funil começa na OS e não há link público.

---

## 10. Numeração

- Rótulos: `ORC-0001` / `OS-0001` (`quoteNumberLabel`, `workOrderNumberLabel`, `padStart(4)`).
- Escopo: por tenant. Nunca global.
- Alocação: `max(números do tenant) + 1` dentro da mutação (`mutateDb` no JSON; transação no
  Postgres).
- Número não é reutilizado; cancelar não devolve número.
- Lacunas por rollback são aceitáveis (não é documento fiscal).
- Seed usa 1001 e 2101 apenas para volume visual; produção começa em 1.
- Acima de 9999 o rótulo cresce (`OS-10000`), sem truncar.
- Em produção: `tenant_counters` + `UNIQUE (tenant_id, number)` (ADR-014). `MAX+1` sem lock é
  proibido.

---

## 11. Dinheiro

- Unidade: **centavos inteiros** (`int`), em todas as camadas.
- Entrada: `z.coerce.number().int()`, mínimo 1 para preço, 0 para desconto.
- Subtotal: `round(quantity × unitPriceCents)`.
- Desconto: `clamp(0, subtotal)` — desconto maior que o subtotal é truncado, não gera total negativo.
- Total: subtotal − desconto, recalculado no servidor; total enviado pelo cliente é ignorado.
- Formatação: `formatBRL` (`Intl.NumberFormat("pt-BR", { currency: "BRL" })`), só na borda.
- Rateio em relatório: `round(priceCents / services.length)` por serviço — resíduo de 1 centavo
  declarado, não corrigido.
- Receita: soma de `Payment.status = pago` por `paidAt`; a receber: `pendente` por `dueDate`;
  vencido: `pendente` com `dueDate < agora`.
- `estornado` não entra em receita nem em a receber.

---

## 12. Validações

| Campo | Regra | Código | Limitação conhecida |
|-------|-------|--------|---------------------|
| Telefone | 11 dígitos, DDD 11–99, 3º dígito `9`; normaliza `+55...` | `isValidPhoneBR`, `normalizePhoneE164` | **Fixo (10 dígitos) é rejeitado**; telefone é obrigatório no cliente |
| Unicidade de telefone | Por tenant, entre clientes não excluídos | `saveCustomerAction` | Compara E.164; dois formatos iguais colidem como esperado |
| CEP | 8 dígitos, opcional; autopreenche via ViaCEP/BrasilAPI | `isValidCep`, `/api/cep` | Sem checksum, sem validação de cidade/UF; timeout de 4 s |
| CPF | 11 dígitos, módulo 11, rejeita repetidos | `isValidCpf` | Opcional no cliente |
| CNPJ | 14 dígitos, módulo 11, rejeita repetidos | `isValidCnpj` | Opcional no cliente |
| Documento | CPF ou CNPJ conforme tamanho | `isValidDocument` | Não valida tipo PF/PJ contra o documento |
| E-mail | Regex simples | `isValidEmail` | Opcional no cliente; **único globalmente** para usuário (mesmo e-mail não existe em dois tenants) |
| Nome | ≥ 3 caracteres | `customerSchema` | Sem limite máximo |
| Observações | Cliente ≤ 500; orçamento/OS ≤ 1000 | `lib/schemas.ts` | — |
| Quantidade | Inteiro 1–999 | `quoteItemSchema` | — |
| Preço unitário | Inteiro ≥ 1 centavo | `quoteItemSchema` | Sem teto; valor absurdo é aceito |
| Desconto | Inteiro ≥ 0, truncado ao subtotal | `computeQuoteTotals` | — |
| Senha | ≥ 6 no login, ≥ 8 no cadastro | `signInSchema`, `signUpSchema` | Sem regra de complexidade |
| Datas | `validUntil` e `deadline` obrigatórios | schemas | **Não validam futuro**; orçamento pode nascer vencido e OS com prazo passado, virando `atrasada` na hora |
| Consentimento | Obrigatório no cadastro (`literal("on")`) | `signUpSchema` | Cliente pode ser criado sem consentimento (opcional) |

---

## 13. LGPD e retenção

Dados pessoais tratados: nome, telefone, e-mail, documento, endereço, observações, fotos de
interiores, histórico de compra e logs de auditoria.

| Controle | Estado atual |
|----------|--------------|
| Consentimento | `Customer.consent { granted, at, source }`; cadastro exige aceite |
| Minimização | Documento, e-mail, CEP e endereço são opcionais; telefone é obrigatório |
| Finalidade | Execução do serviço e cobrança |
| Acesso | Sessão por tenant + RBAC; foto só por rota autenticada |
| Exclusão | Soft delete de cliente (`deletedAt`), bloqueado com OS ativa |
| Auditoria | `AuditLog` guarda `before/after` com nome e telefone |
| Transparência | Link público expõe nome, itens, total e validade ao titular do token |

Pendências e riscos:

1. **Sem prazo de retenção declarado.** Recomendação a confirmar com contador: guardar registros
   financeiros por 5 anos e anonimizar o resto depois disso. Não afirmo base legal específica sem
   validação jurídica.
2. **Direito de eliminação não é automático.** Soft delete não apaga fotos nem remove PII de
   `AuditLog`. Exige runbook manual com backup.
3. **EXIF em foto** pode carregar localização da residência do cliente — remover no upload.
4. **Token público** é credencial de acesso ao orçamento; sem rate limit nem revogação.
5. **Sem criptografia em repouso** no runtime JSON; produção depende do provedor de banco/storage.
6. **Log de aplicação** não pode conter telefone, documento ou endereço; hoje não há logger, o que
   também significa ausência de vazamento por log — e ausência de diagnóstico.

---

## 14. Fuso e formato

- Armazenamento: ISO 8601 UTC (`toISOString`).
- Exibição: `America/Sao_Paulo`, `pt-BR`, `dd/MM/yyyy` (`lib/format.ts`).
- `deadline`: fim do dia (18h) no fuso local.
- **Conversão obrigatória na entrada.** `deadline` e `validUntil` chegam como `YYYY-MM-DD`. Gravar a
  string crua faz `new Date("2026-12-10")` virar 00:00 UTC, que no Brasil é 21:00 de **09/12** —
  um dia a menos na tela e expiração/atraso 3 h mais cedo. Regra: converter para 18:00
  `America/Sao_Paulo` (deadline) e 23:59 (validade) antes de persistir.
- **Risco P1:** `"YYYY-MM-DDTHH:mm"` de `datetime-local` é interpretado no fuso do processo. Em
  servidor UTC, o compromisso desloca 3 h e o prazo pode virar o dia errado. Corrigir com parse
  explícito `-03:00` (ou `date-fns-tz`) antes de produção.
- Comparações de atraso usam `Date.now()` do servidor; relógio do servidor é a verdade.

---

## 15. Invariantes para teste

1. Toda OS pertence a um tenant e a um cliente do mesmo tenant.
2. Todo item pertence a uma OS; `stage` pertence à sequência do item ou é estado inicial válido.
3. `pronta` implica todos os itens em `entrega`.
4. `entregue` implica `deliveredAt` preenchido.
5. `cancelada` implica `canceledAt` e `cancelReason` não vazios.
6. Número de orçamento e de OS é único por tenant e estritamente crescente.
7. Total do orçamento = subtotal − desconto, nunca negativo.
8. Orçamento `aprovado` tem no máximo uma OS ativa.
9. Pagamento pertence a uma OS do mesmo tenant; `estornado` não conta como receita.
10. Nenhuma consulta de tela retorna registro de outro tenant (teste com dois tenants do seed).


---

## 10. Climatização (ar-condicionado)

A linha `climatizacao` usa o mesmo núcleo de clientes, orçamento, OS, agenda, estoque e financeiro, com regras próprias:

- **Etapas:** `recebido → diagnostico? → execucao → teste → entrega`.
  - Higienização e preventiva: sem diagnóstico obrigatório.
  - Reparo, instalação e recarga: passam por diagnóstico.
  - Somente diagnóstico: `recebido → diagnostico → entrega`.
- **Status macro:** qualquer item em diagnóstico, execução ou teste vira `em_manutencao`; todos em entrega viram `pronta`.
- **Checklist:** cada serviço tem template próprio (higienização, preventiva, reparo, instalação) e medições de pressão, corrente, tensão e delta T.
- **Conclusão:** um item de climatização só avança para `entrega` com o checklist completo.
- **OS por linha:** uma OS não mistura estofados e climatização.

### Contratos preventivos

- Frequência mensal, bimestral, trimestral, semestral ou anual.
- O contrato gera visitas previstas; a próxima visita gera uma OS `aprovada` e um agendamento `manutencao` de forma idempotente.
- Ao entregar a OS, a visita é marcada como concluída e a próxima visita prevista é garantida.
- Campos de PMOC (responsável técnico, registro e ART) são operacionais; a conformidade legal deve ser validada por responsável habilitado.
