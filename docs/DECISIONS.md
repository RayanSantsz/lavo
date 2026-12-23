# Lavô — Decisões de arquitetura (ADRs)

**Última atualização:** 10/12/2026 · **Dono:** Atlas · **Status:** vivo

Este arquivo registra decisões estruturais do Lavô. Cada ADR tem contexto, decisão, alternativas
reais, consequências e custo de reversão. Decisão sem alternativa registrada é incompleta.

Regras de leitura:

- **Fato** = verificado no código em 10/12/2026. **Inferência** = conclusão a partir do código.
  **Suposição** = precisa de confirmação; o custo de errar está declarado no fim do arquivo.
- ADR aceito não é ADR eterno: os "sinais de revisão" dizem o que reabre a discussão.
- Contratos de server actions e consultas ficam em `docs/CONTRACTS.md`; aqui fica o porquê.

---

## ADR-001 — Runtime JSON agora, PostgreSQL com RLS em produção

**Status:** aceito
**Contexto.** O MVP precisa rodar sem infraestrutura: `server/db/store.ts` lê e grava
`.data/db.json`, com cache em memória, fila de mutação e escrita atômica por `rename`. Toda leitura
passa por `server/data/queries.ts`. O briefing cita PostgreSQL + RLS "documentado em `prisma/`", mas
não existe diretório `prisma/`, schema ou migração no repositório (fato).

**Decisão.** O runtime JSON é o ambiente de desenvolvimento, demonstração e testes. Produção usa
PostgreSQL gerenciado com RLS por `tenant_id`, mantendo os mesmos contratos de `queries.ts` e das
server actions. Nenhuma página lê o store diretamente: `server/data/queries.ts` é a porta de leitura
de tela e `mutateDb` é a porta de escrita das actions.

**Alternativas.**

| Opção | Vantagem | Custo |
|-------|----------|-------|
| SQLite local | Transação real, zero infra | Continua single-node, sem RLS, migração dupla |
| Postgres desde o dia 1 | Correto de saída | Adia o MVP, exige provisionamento e segredo |
| BaaS completo (Supabase Auth/Storage) | Menos código | Acopla auth e storage, conflita com ADR-011/012 |

**Consequências.** Fica fácil: demo determinística, seed rápido, zero custo de infra. Fica difícil:
sem transação entre entidades, sem RLS aplicada (isolamento é disciplina de código), um único
processo escritor, perda de dados se o processo cair entre mutação e `writeAtomic`. A migração
exige importador do `db.json`, políticas RLS e suíte de isolamento com dois tenants.

**Custo de reversão:** médio — os contratos são estáveis, mas os dados precisam migrar e os testes
de isolamento ainda não existem.

**Sinais de revisão:** segunda instância do app, escrita concorrente, consulta que precise filtrar
por atrasada no banco, ou volume acima de alguns milhares de OS.

---

## ADR-002 — Dois conceitos de progresso: status macro da OS e etapa por item

**Status:** aceito
**Contexto.** `domain/work-order/status.ts` tem dois eixos: 7 status macro (`orcada`, `aprovada`,
`em_lavagem`, `em_reforma`, `pronta`, `entregue`, `cancelada`) e 5 etapas por item (`recebido`,
`higienizacao`, `reforma`, `secagem`, `entrega`). Uma OS tem N itens, cada um com serviço próprio.

**Decisão.** A etapa do item é a fonte de verdade da produção. O status macro guarda a fase
comercial/terminal e é **recalculado** por `computeMacroStatus(items, fallback)` nas ações que
avançam etapa. Ação manual existe só para: aprovar (`orcada → aprovada`), forçar `pronta` (exige ou
força todos os itens em `entrega`) e entregar. `em_lavagem` e `em_reforma` são derivados da etapa.

**Alternativas.** (A) Um único status manual — simples, mas exige decisão humana em OS mista e
gera inconsistência com o board. (B) Só etapas, sem status — perde colunas de board, SLA e
financeiro por fase. (C) Dois campos independentes — dobra a manutenção e permite contradição.

**Consequências.** Board, agenda e dashboard funcionam por fase sem digitação extra. O risco é
drift: seed, script ou correção manual mudam a etapa sem recalcular o status. Mitigação: recalcular
na leitura quando divergir (`getReports` já expõe `computedStatus`) e teste de invariante. A UI
mostra etapa atual e progresso derivados, nunca um terceiro campo.

**Custo de reversão:** baixo–médio (dados deriváveis; a UI depende dos dois eixos).

**Sinais de revisão:** divergência entre status gravado e calculado em produção; OS com mais de 3
itens; cliente precisando ver etapa por peça no link público.

---

## ADR-003 — "Atrasada" é derivada, nunca gravada

**Status:** aceito
**Contexto.** `isOverdue(deadline, status, now)` e `displayStatus(...)` calculam atraso a partir do
prazo. Atrasada não está em `WORK_ORDER_STATUSES`; é um `WorkOrderDisplayStatus`.

**Decisão.** Atrasada é função pura de `deadline` + status + relógio. Não existe job que grave
`atrasada`, não existe coluna. `pronta`, `entregue` e `cancelada` nunca atrasam — prazo é de
produção, não de entrega.

**Alternativas.** (A) Job diário gravando status — precisa de scheduler, cria estado que envelhece
errado e exige correção manual ao mudar o prazo. (B) Coluna calculada/view no Postgres — correta e
indexável; é o destino, não o presente. (C) Cálculo só na UI — espalha regra por componente.

**Consequências.** Zero inconsistência e nenhuma tarefa de manutenção. O filtro por atrasada hoje
roda em memória (`listWorkOrders`), o que não escala: no Postgres vira expressão
`deadline < now() AND status NOT IN ('pronta','entregue','cancelada')` com índice parcial. "Pronta
com entrega atrasada" não é representável — se o negócio precisar, vira indicador separado.

**Custo de reversão:** baixo.

**Sinais de revisão:** necessidade de SLA de entrega; relatório de atraso histórico; lista de OS
grande o bastante para o filtro em memória doer.

---

## ADR-004 — Cancelada é status terminal com badge neutro

**Status:** aceito
**Contexto.** Cancelamento é operação legítima (cliente desiste, endereço errado, peça
irrecuperável). `STATUS_CONFIG.cancelada` usa tom `neutral`, não `danger`, e `canCancel` cobre
`orcada`, `aprovada`, `em_lavagem`, `em_reforma`.

**Decisão.** Cancelada é status terminal à parte, com motivo obrigatório (≥ 4 caracteres), data e
auditoria. Pagamentos `pago` viram `estornado`; `pronta` e `entregue` não podem ser canceladas.
Não se apaga OS: cancela-se. O badge é neutro para não tratar cancelamento como erro de sistema.

**Alternativas.** (A) Excluir a OS — destrói histórico, financeiro e auditoria. (B) "Arquivada" sem
status — some do board e do filtro, mas quebra relatório de conversão. (C) `danger` — comunica
falha onde houve decisão comercial.

**Consequências.** Histórico preservado e financeiro consistente. Efeitos colaterais exigem
cuidado: estoque consumido não é devolvido, compromissos na agenda não são removidos e o orçamento
segue `aprovado` — logo, é possível gerar nova OS do mesmo orçamento após cancelar (ver DOMAIN).

**Custo de reversão:** médio (dados terminais; reabrir OS exige regra nova).

**Sinais de revisão:** pedido de reabertura de OS; cancelamento parcial por item; exigência fiscal
de nota de devolução.

---

## ADR-005 — Lavagem e reforma coexistem por item, com ramo pulado

**Status:** aceito
**Contexto.** `WorkOrderItem.services` é um array. `stageSequenceFor` decide a sequência: lavagem e
impermeabilização entram no ramo de higienização; reforma entra no ramo de reforma; ambos podem
estar no mesmo item.

**Decisão.** O serviço é atributo do item, não da OS. A sequência de etapas pula o ramo não
contratado. Em OS mista, o status macro segue o item de **menor progresso** — `higienizacao`
prevalece sobre `reforma`, porque a peça ainda não está pronta para reforma.

**Alternativas.** (A) Uma OS por serviço — dobra documentação e separa a mesma peça. (B) Um serviço
por item — impede "lavar e reformar" a mesma peça. (C) Etapas manuais livres — perde previsibilidade
e relatório de tempo por etapa.

**Consequências.** Uma OS cobre a peça inteira e o board mostra `em_lavagem` enquanto qualquer item
estiver em higienização. O progresso usa índice global de 5 etapas, então item que pula etapa
aparece "adiantado" (reforma pura em `reforma` = 60%, embora seja 2ª de 4 etapas). Documentado em
DOMAIN; corrigir só se o progresso virar métrica contratual.

**Custo de reversão:** baixo–médio (migração de itens e histórico de etapas).

**Sinais de revisão:** OS com dezenas de peças; necessidade de preço e prazo por ramo; cliente
pedindo acompanhamento por peça.

---

## ADR-006 — i18n por dicionário pt-BR tipado, com porta para next-intl

**Status:** aceito
**Contexto.** `messages/pt-BR.ts` centraliza navegação, status, etapas e textos de app;
`lib/i18n.ts` expõe `t()` com interpolação `{chave}` e `pluralize()`. O produto é pt-BR único, mas
o código já separa texto de componente.

**Decisão.** Um único locale com dicionário tipado (`satisfies Record<WorkOrderDisplayStatus,
string>`), sem roteamento por locale e sem ICU no MVP. Textos de interface vêm de `messages`;
formatação de número/data/moeda vem de `lib/format.ts` com `Intl`. A troca para `next-intl` deve
ser um adapter em `lib/i18n.ts` + catálogo JSON, sem tocar nas telas.

**Alternativas.** (A) `next-intl` agora — routing, middleware e catálogo para um locale só; custo
sem retorno imediato. (B) Strings inline — impossível auditar e traduzir. (C) i18next — peso e
conceitos a mais para um idioma.

**Consequências.** Typecheck pega chave de status faltando; troca de idioma futura é localizada.
Fica difícil: plural real (só regra simples), texto com markup e formatação por locale.
Há duplicação a resolver antes do next-intl: labels existem em `domain/work-order/status.ts`
(`STATUS_CONFIG`) e em `messages/pt-BR.ts` (`status`, `stage`) — duas fontes de verdade.

**Custo de reversão:** baixo.

**Sinais de revisão:** segundo idioma, exigência de URL por locale, ou texto de marketing fora do
app.

---

## ADR-007 — PDF por página de impressão no MVP

**Status:** aceito (pendente de design)
**Contexto.** Não há biblioteca de PDF no `package.json` e o orçamento precisa sair impresso ou em
PDF para o cliente aprovar. Orçamento e OS já são páginas server-rendered.

**Decisão.** Gerar documento por rota de impressão (`/orcamentos/[id]/imprimir`, equivalente para
OS), com CSS `@media print` em A4, chrome do app oculto e botão "Imprimir / Salvar como PDF". O
navegador produz o PDF. Nenhum gerador no servidor nesta fase.

**Alternativas.** (A) Puppeteer/Playwright no servidor — fiel ao layout, mas pesado, lento e caro
em serverless. (B) `@react-pdf/renderer` — determinístico, porém reescreve o layout em outro
modelo. (C) jsPDF no cliente — perde tipografia e tokens.

**Consequências.** Custo próximo de zero e layout único (HTML). Fica difícil: anexar PDF em e-mail,
garantir paginação idêntica entre navegadores e numerar páginas. A rota precisa ser autenticada e
respeitar tenant; o link público continua sendo só de aprovação. Quando houver envio automático,
criar porta `renderDocumentPdf(orderId)` e trocar a implementação.

**Custo de reversão:** baixo (rota isolada).

**Sinais de revisão:** pedido de PDF por e-mail/WhatsApp, contrato com assinatura, ou exigência de
layout fixo.

---

## ADR-008 — Agenda sem drag-and-drop nesta fase

**Status:** aceito (pendente de design)
**Contexto.** O contrato de `rescheduleAppointmentAction(appointmentId, newStartISO)` exige validação
de choque do mesmo responsável; `buildScheduleItems` já marca conflito por sobreposição. A agenda
precisa ser operável por teclado e leitor de tela.

**Decisão.** Agenda em grade de dia/semana com blocos somente leitura; reagendar por diálogo
("Reagendar" → data/hora), com atalho de teclado. Sem arrastar. O conflito é detectado no servidor
e devolvido como erro amigável; a UI antecipa com badge.

**Alternativas.** (A) `dnd-kit` — bom para mouse, ruim para teclado e para toque preciso em 30 min.
(B) FullCalendar — resolve tudo, adiciona peso, licença e estilo difícil de alinhar aos tokens.
(C) Edição inline na grade — mais rápida, porém sem confirmação nem tratamento de conflito.

**Consequências.** Acessibilidade e previsibilidade melhores; menos bug de fuso e de colisão.
Fica difícil reagendar em lote e "pintar" vários horários. Revisitar quando houver mais de ~30
compromissos por semana ou demanda explícita de operação.

**Custo de reversão:** baixo (a action é a mesma; muda só a camada de interação).

**Sinais de revisão:** reclamação de lentidão no reagendamento; agenda com múltiplos técnicos e
turnos; pedido de visão mensal com arraste.

---

## ADR-009 — Assinatura e cobrança com provider manual no MVP

**Status:** aceito
**Contexto.** `Subscription.provider` aceita `asaas | stripe | manual`; o seed usa `manual` e o
contrato de `changePlanAction` troca o plano sem cobrança real. `domain/plans.ts` define três planos
e limites de usuários, OS/mês e armazenamento.

**Decisão.** No MVP a cobrança é manual: o plano é um campo editável pelo proprietário, faturas são
registros locais e não há dado de cartão no sistema. `changePlanAction` grava auditoria e recalcula
uso na UI. Limites são informativos, não bloqueantes.

**Alternativas.** (A) Asaas agora — PIX/boleto e webhook, mas exige contrato, credenciais e
conciliação. (B) Stripe — cartão internacional, menos aderente ao público brasileiro. (C) Sem
assinatura — perde o modelo de negócio do SaaS.

**Consequências.** Escopo PCI zero e implantação imediata. Fica difícil: cobrança automática,
inadimplência (`status: "inadimplente"` existe, nada o define) e expiração de trial (14 dias no
cadastro, sem bloqueio). Exige rotina operacional de cobrança. Destino: interface `BillingProvider`
com `createCheckout`, `syncSubscription`, `handleWebhook`.

**Custo de reversão:** baixo–médio (dados de assinatura já modelados).

**Sinais de revisão:** primeiro cliente pagante; inadimplência relevante; exigência de nota fiscal
automatizada.

---

## ADR-010 — Tema persistido em cookie httpOnly

**Status:** aceito
**Contexto.** `server/theme.ts` lê `lavo_theme`; `app/layout.tsx` aplica `data-theme` no `<html>`;
`server/actions/theme.ts` grava o cookie por 1 ano, `httpOnly`, `sameSite=lax`.

**Decisão.** Tema é preferência de dispositivo, resolvida no servidor antes do primeiro paint.
Sem `localStorage`, sem script inline, sem flash. Sem cookie, vale `prefers-color-scheme` via CSS.
A troca chama server action e atualiza a árvore renderizada.

**Alternativas.** (A) `localStorage` + script inline — instantâneo, porém com flash e dependência
de JS. (B) Preferência no banco por usuário — sincroniza entre dispositivos, mas não vale para
`/entrar`, `/cadastro` e áreas públicas. (C) Só `prefers-color-scheme` — sem escolha do usuário.

**Consequências.** Sem FOUC e coerente com SSR. Fica difícil: o toggle exige ida ao servidor
(round-trip) e não há sincronização entre dispositivos. `metadata.viewport.themeColor` ainda usa
hex fixo (`#f5f7f6` / `#070d0d`), não token — aceitável para chrome do navegador, mas é exceção à
regra de tokens.

**Custo de reversão:** baixo.

**Sinais de revisão:** pedido de tema por usuário; mais de dois temas; identidade visual por tenant.

---

## ADR-011 — Autenticação própria: scrypt + JWT em cookie httpOnly

**Status:** aceito
**Contexto.** `server/auth/password.ts` usa `scryptSync` (salt 16 bytes, hash 64, comparação
`timingSafeEqual`). `server/auth/session.ts` assina JWT HS256 com `jose`, validade de 7 dias,
cookie `httpOnly`, `secure` em produção, `sameSite=lax`. A cada requisição a sessão é revalidada
contra o banco (usuário ativo e mesmo tenant). `signInAction` limita 8 tentativas/minuto por e-mail
em memória.

**Decisão.** Manter autenticação própria no MVP: sem provedor externo, sem sessão opaca em tabela.
Logout apaga o cookie. `AUTH_SECRET` é obrigatório em produção (o código lança erro se faltar).

**Alternativas.** (A) Argon2id — melhor resistência a GPU, exige dependência nativa. (B) Auth.js —
OAuth pronto, mas traz modelo de sessão e tabelas próprias. (C) Sessão opaca em banco — revogação
imediata, custo de I/O por requisição.

**Consequências.** Zero dependência binária e troca de papel refletida na hora (releitura do
usuário). Fica difícil: não há revogação de token (cookie roubado vale até 7 dias), rotação,
verificação de e-mail, MFA nem reset de senha real (`recoverAction` só devolve mensagem genérica).
Rate limit é por instância e por e-mail — reinicia com o processo.

**Custo de reversão:** médio (sessão e senha concentradas em dois arquivos).

**Sinais de revisão:** incidente de conta, exigência de MFA, ou mais de uma instância com rate
limit relevante.

---

## ADR-012 — Fotos em armazenamento local atrás de interface para S3/R2

**Status:** aceito
**Contexto.** O contrato de `uploadPhotoAction` valida `image/*` até 8 MB, grava em `storage/uploads`
com chave `${tenantId}/${uuid}.${ext}` e cria `Photo`. `GET /api/fotos/[id]` (contrato) exige sessão
e compara `photo.tenantId` com o da sessão. `.gitignore` ignora `storage/uploads`.

**Decisão.** Disco local no MVP, sempre atrás de uma porta de armazenamento (`put`, `get`, `delete`,
`url`) para trocar por S3/R2 sem tocar em action ou componente. A chave é gerada no servidor
(nunca vem do cliente) e o download passa por rota autenticada, sem URL pública.

**Alternativas.** (A) S3/R2 desde já — durável, CDN, URL assinada, mas exige credencial e custo.
(B) `bytea` no Postgres — transacional, péssimo para arquivo grande. (C) Base64 no JSON — quebra o
store e a memória.

**Consequências.** Simples e barato para demo. Fica difícil: filesystem efêmero em serverless,
sem backup, sem ciclo de vida, sem miniatura, sem remoção de EXIF (metadado e localização) e sem
verificação real de tipo (só o `Content-Type` declarado). O limite de armazenamento do plano não é
aplicado.

**Custo de reversão:** baixo (porta de storage).

**Sinais de revisão:** deploy em ambiente com disco efêmero; primeira foto perdida; exigência de
LGPD sobre metadados.

---

## ADR-013 — Dinheiro em centavos inteiros, total recalculado no servidor

**Status:** aceito
**Contexto.** `unitPriceCents`, `discountCents`, `totalCents`, `amountCents` são inteiros.
`computeQuoteTotals` soma subtotais, limita desconto entre 0 e subtotal e devolve total.
`formatBRL` só formata na borda.

**Decisão.** Nenhum valor monetário em float, em nenhuma camada. Entrada validada com
`z.coerce.number().int()`; total sempre recalculado no servidor, ignorando total enviado pelo
cliente. Arredondamento só em rateio (relatório por serviço) e explicitado com `Math.round`.

**Alternativas.** (A) `decimal.js` — precisão decimal, peso e conversão em toda borda. (B) Float —
inaceitável em cobrança. (C) String monetária — obriga parse em toda operação.

**Consequências.** Somas exatas e auditoria simples. Fica difícil: rateio de receita por serviço
tem resíduo de 1 centavo (`getReports` divide `priceCents` por `services.length`); qualquer
relatório que rateie precisa declarar a regra.

**Custo de reversão:** alto (dados e contratos).

**Sinais de revisão:** introdução de imposto, comissão ou multa proporcional.

---

## ADR-014 — Numeração sequencial por tenant, derivada do máximo

**Status:** aceito
**Contexto.** `docs/CONTRACTS.md` define `Math.max(...numbers do tenant) + 1` dentro da mutação.
`quoteNumberLabel`/`workOrderNumberLabel` formatam `ORC-0001` / `OS-0001`. O seed começa em 1001 e
2101 (cosmético).

**Decisão.** Número é sequencial por tenant, atribuído dentro da seção crítica (`mutateDb`), nunca
reutilizado — cancelamento não devolve número. Em produção, contador por tenant
(`tenant_counters(kind, tenant_id, last_value)`) atualizado com `UPDATE ... RETURNING` na mesma
transação, mais `UNIQUE (tenant_id, number)` como rede de segurança.

**Alternativas.** (A) Sequence global — vaza volume entre tenants. (B) `MAX+1` sem lock —
duplicata sob concorrência. (C) UUID como número visível — ilegível para o cliente.

**Consequências.** Rótulo curto e estável. Riscos: lacuna em rollback (aceitável, não é documento
fiscal), e o `MAX+1` do JSON depende de um único processo — duas instâncias geram o mesmo número e
a última escrita vence. `padStart(4)` não trunca: a partir de 10000 o rótulo cresce.

**Custo de reversão:** baixo (dados e rótulos).

**Sinais de revisão:** mais de uma instância; importação de dados legados com numeração própria.

---

## ADR-015 — Exclusão lógica de cliente e consentimento registrado

**Status:** aceito (pendente de jurídico)
**Contexto.** `Customer` tem `consent { granted, at, source }`, `deletedAt` e `createdBy`.
`deleteCustomerAction` bloqueia exclusão com OS ativa e faz soft delete com auditoria. Fotos e
orçamentos estão ligados à OS e ao cliente; `getQuoteByToken` expõe nome e itens ao titular do link.

**Decisão.** Cliente não é apagado fisicamente no MVP: é marcado com `deletedAt` e some das listas.
Consentimento é registrado com data e origem. Financeiro e auditoria são preservados. Apagar de
verdade é processo manual, com backup, após verificação de obrigação legal.

**Alternativas.** (A) Hard delete em cascata — atende "esquecimento" de imediato, destrói histórico
financeiro e auditoria. (B) Anonimização automática — correta, exige job e regra por campo.
(C) Sem exclusão — viola expectativa da LGPD.

**Consequências.** Histórico íntegro e auditoria preservada. Fica difícil: atender pedido de
eliminação é manual; fotos de OS não são apagadas junto; `AuditLog` guarda nome e telefone em
`before/after`, então o dado pessoal sobrevive ao soft delete. Falta prazo de retenção declarado.

**Custo de reversão:** médio (política de dados e runbook).

**Sinais de revisão:** primeiro pedido de titular; contrato enterprise exigindo DPA; definição do
prazo fiscal de guarda.

---

## Suposições e confirmações pendentes

| # | Suposição / lacuna | Custo de estar errado | Quem confirma |
|---|--------------------|-----------------------|---------------|
| S1 | Item da OS gerada de orçamento usa `priceCents = unitPriceCents × quantity`. `CONTRACTS.md` não explicita, e a OS não tem campo de desconto — logo, desconto do orçamento se perde no total da OS. | Total da OS maior que o orçamento aprovado; cliente cobrado errado. | Forge + dono |
| S2 | `aprovada → em_lavagem/em_reforma` só acontece por avanço de etapa; `setOrderStatusAction` aceita apenas `aprovada`, `pronta`, `entregue`, embora `TRANSITIONS` permita mais. | Ação recusada em produção ou status incoerente. | Forge |
| S3 | `deadline` é fim do dia (18h) e representa prazo de produção, não de entrega. | "Atrasada" acende cedo/tarde; SLA de entrega inexistente. | Dono + Íris |
| S4 | A página de impressão é interna e autenticada; o link público continua só para aprovar/recusar. | Vazamento de documento ou cliente sem PDF. | Íris + Sentinela |
| S5 | Nenhum e-mail sai no MVP: convite cria senha temporária sem envio e recuperação só simula. `RESEND_API_KEY` está no `.env.example`, mas não há uso no código. | Usuário convidado não recebe acesso; recuperação não funciona. | Dono |
| S6 | Datas/horas são `America/Sao_Paulo`, mas `"YYYY-MM-DDTHH:mm"` e `"YYYY-MM-DD"` são interpretados no fuso do processo/UTC — em servidor UTC, compromissos andam 3 h e prazos exibem um dia a menos. | Agenda com horário errado; atraso e validade calculados errado. | Atlas + Forge (correção obrigatória) |
| S7 | O board de OS cabe em uma página (`listWorkOrdersForBoard` chama `page: 1`, 24 itens). | Colunas incompletas com volume real. | Forge |
| S8 | Print/PDF, agenda sem arraste e toggle de tema precisam de especificação visual (cabeçalho, campos, estados vazios, atalhos, feedback de troca de tema). | Retrabalho de UI e documento sem validade jurídica. | Íris |

---

## Revisão de lacunas

Riscos e pendências priorizados (P1 = bloqueia produção). Nenhum item aqui está resolvido; são
dívidas registradas.

1. **P1 — PostgreSQL + RLS não existem no repositório.** O caminho de produção está decidido
   (ADR-001), mas não há schema, migração nem política. O isolamento depende de cada consulta
   filtrar `tenantId` (`server/data/queries.ts`, `server/db/store.ts` não impõem nada). Enquanto
   isso, um `find` sem filtro vaza dados entre tenants. Ação: schema + RLS + teste com dois
   tenants antes de qualquer cliente real.

2. **P1 — Escopo por responsável não é garantido pelo RBAC.** `domain/permissions.ts` dá
   `orders:read` **e** `orders:read:own` ao técnico; como `can()` é por inclusão, o técnico lê todas
   as OS do tenant e `orders:read:own` fica inócuo. O "só na própria OS" de
   `advanceItemStageAction` (`docs/CONTRACTS.md`) depende de checagem manual em cada action. Ação:
   remover `orders:read` do técnico ou implementar filtro por `assigneeId` na consulta e teste de
   autorização.

3. **P1 — Store JSON: concorrência, durabilidade e rollback.** `mutateDb` serializa apenas dentro
   do processo; `writeAtomic` não faz `fsync`; se o mutator lançar depois de mutar, o objeto em
   memória fica parcialmente alterado e a próxima escrita persiste o lixo. Em serverless/múltiplas
   instâncias, há perda de escrita e número duplicado. Ação: proibir mutação antes da validação,
   documentar uso single-process e não escalar horizontalmente antes do Postgres.

4. **P1 — Fuso horário na agenda, no prazo e na validade.** `new Date("2026-12-10T14:00")` usa o
   fuso do processo; em produção (UTC) o compromisso aparece 3 h deslocado, e `isOverdue` compara
   instantes distintos. Pior: `deadline`/`validUntil` em `YYYY-MM-DD` viram 00:00 UTC e exibem o dia
   anterior no Brasil. Ação: parse explícito com `-03:00`/`date-fns-tz`, converter `YYYY-MM-DD` para
   18:00/23:59 locais antes de gravar, testes de fronteira (23:59, virada de mês) e revisão de
   `lib/format.ts`, `server/actions/schedule.ts` e `server/actions/orders.ts`.

5. **P2 — Upload de fotos sem higiene nem durabilidade.** O contrato de `uploadPhotoAction` valida
   só `Content-Type` declarado e 8 MB; não prevê remoção de EXIF (foto de sala pode carregar GPS),
   miniatura, verificação de conteúdo real ou backup. O destino é disco local fora do versionamento
   (`.gitignore`), sem aplicar o limite de `storageGb` do plano. Ação: magic bytes, strip de EXIF,
   backup e porta S3/R2 (ADR-012).

6. **P2 — Link público de orçamento sem rate limit nem trilha.** `getQuoteByToken` busca por token
   sem escopo de tenant e `approveQuoteByTokenAction`/`rejectQuoteByTokenAction` são públicas, sem
   limite de tentativas, captcha ou auditoria de IP. Token tem 24 bytes aleatórios (bom), mas não há
   rotação nem revogação. Ação: rate limit por IP/token, auditoria da decisão e expiração efetiva
   (`effectiveQuoteStatus` é só de exibição).

7. **P2 — Limites de plano e cobrança não são aplicados.** `getBilling` apenas informa uso;
   `changePlanAction` troca plano sem cobrança; trial de 14 dias não bloqueia e `inadimplente` nunca
   é definido. Um tenant pode estourar usuários, OS/mês e armazenamento sem consequência. Ação:
   validar limite nas actions de criação (OS e usuário), definir política de trial e rotina de
   cobrança (ADR-009).

8. **P3 — Operação sem rede de segurança.** Não há health check, log estruturado com ID de
   requisição, métrica de erro, backup nem RPO/RTO definidos; `AuditLog` é trilha de negócio, não
   observabilidade. Além disso, `package.json` referencia `scripts/seed.mjs` e
   `scripts/check-tokens.mjs`, mas o diretório `scripts/` não existe — `npm run db:seed`,
   `npm run db:reset` e `npm run verify` falham. Ação: criar scripts, health endpoint, backup do
   `.data`/uploads e política de retenção declarada.

---

## Changelog

- `1.0.0` — 10/12/2026 — Versão inicial: 15 ADRs, suposições e revisão de lacunas.


---

## ADR-012 — Segunda linha de serviço sem duplicar o produto

**Contexto.** O Lavô nasceu para estofados. A demanda por higienização e manutenção de ar-condicionado compartilha o mesmo funil comercial e a mesma operação de campo, mas tem equipamentos, checklists e recorrência próprios.

**Decisão.** Adicionar a dimensão `ServiceLine` (`estofados` | `climatizacao`) ao catálogo, orçamento, OS e itens. As etapas e status são estendidos de forma aditiva; a OS não mistura linhas. Contratos preventivos e visitas entram como módulo separado.

**Alternativas.** (A) Produto separado — duplicaria autenticação, clientes e financeiro. (B) Reutilizar categorias de estofados para AC — esconderia o domínio e quebraria relatórios.

**Consequências.** O tenant pode habilitar uma ou duas linhas; a navegação e o dashboard se adaptam. O fluxo de estofados permanece compatível. A fase 2 precisa migrar o runtime JSON para PostgreSQL/Prisma antes de contratos em produção, pois são dados de longa duração.

**Custo de reversão.** Médio: remover a linha exige migração de dados e ajuste de relatórios, mas não altera o núcleo de clientes/OS.

---

## ADR-017 — Supabase Auth como identidade da SPA (Fase C)

**Status:** proposto (vale para a SPA; validação final do dono no cutover)
**Data:** 21/12/2026

**Contexto.** O app Next usa sessão própria (ADR-011: scrypt + JWT em cookie httpOnly,
`sessionVersion` para revogar). A SPA da Fase B já nasceu com `@supabase/supabase-js` e `/entrar`
via Supabase Auth, seguindo a decisão do dono de alinhar a stack à do Washô em fases. A migração
relacional 0002 (não aplicada em produção; em 21/12/2026 só existia `lavo_state` no Supabase) foi
desenhada para o runtime Next: GUC `app.tenant_id`, `users.password_hash`, `session_version`,
`app_login_lookup` e `app_signup`. O domínio portado já removeu `passwordHash`/`sessionVersion` de
`User` (web/src/features/configuracoes/domain/entities.ts).

**Decisão.** A SPA usa o Supabase Auth como provedor de identidade (e-mail/senha, sessão
gerenciada pelo Supabase JS com PKCE). No banco, o usuário de negócio (`users`/perfil) tem `id`
ligado a `auth.users(id)`; `app_current_tenant()` passa a derivar o tenant de `auth.uid()`; o
signup vira um onboarding autenticado por RPC (`security definer`) que cria tenant, perfil,
assinatura trial e auditoria numa transação. `app_login_lookup` e o armazenamento de senha saem
desse desenho. Enquanto a revisão não for aplicada, o Next segue com o JWT atual e a SPA não vai
para produção.

**Alternativas.**

- (A) Manter JWT próprio na SPA — exigiria backend ou Edge Function para login/refresh e
  duplicaria a stack de auth; contraria o alinhamento aprovado.
- (B) Sessão opaca em banco — revogação imediata, porém mais código e I/O por requisição; pode
  ser reavaliado se houver exigência de MFA/revogação forte.
- (C) Aplicar a 0002 como está e adaptar depois — criaria tabelas/funções já obsoletas em
  produção e deixaria `password_hash` sem uso.

**Consequências.** RLS existente na 0002 pode ser reaproveitada ao trocar a origem do tenant em
`app_current_tenant()`; o resto da revisão precisa ajustar `users`, funções de bootstrap e grants
para os papéis do Supabase (`anon`/`authenticated`). Convites, recuperação de senha e confirmação
de e-mail passam a depender do Auth + e-mail transacional (Resend pendente). O DDL em produção
continua bloqueado até o dono decidir entre expand seguro da 0002 ou janela de cutover; a revisão
de auth entra como migração nova (proposta 0003), testada no harness local antes de qualquer
aplicação.

**Custo de reversão.** Médio: voltar ao JWT próprio exigiria recriar login/sessão no backend e
migrar identidades; os dados de negócio não dependem do provedor.
