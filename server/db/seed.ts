import { randomBytes } from "node:crypto";
import { computeQuoteTotals } from "@/domain/quote";
import type {
  Address,
  Appointment,
  ChecklistEntry,
  ContractInvoice,
  DatabaseShape,
  Equipment,
  MaintenanceContract,
  MaintenanceContractEquipment,
  MaintenanceVisit,
  Payment,
  Photo,
  Quote,
  QuoteStatus,
  ServiceCatalogItem,
  Site,
  StockItem,
  StockMovement,
  Expense,
  Subscription,
  User,
  WorkOrder,
  WorkOrderItem,
  Customer,
  AuditLog,
} from "@/domain/entities";
import { checklistForServices } from "@/domain/checklists";
import type { WorkOrderStage } from "@/domain/work-order/status";
import { stageSequenceFor } from "@/domain/work-order/status";
import { hashPassword } from "@/server/auth/password";

/** Credenciais do fixture local de desenvolvimento/QA (nunca use em produção). */
export const SEED_EMAIL = "marcos@lavo.com.br";
export const SEED_PASSWORD = "lavo1234";

const now = new Date();

function at(offsetDays: number, hour = 10, minute = 0) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, hour, minute, 0, 0);
  return date.toISOString();
}

function endOfDay(offsetDays: number, hour = 18) {
  return at(offsetDays, hour, 0);
}

function uid() {
  return randomBytes(16).toString("hex");
}

function token() {
  return randomBytes(24).toString("base64url");
}

function makeCnpj(base: string) {
  const digits = base.replace(/\D/g, "").padEnd(12, "0").slice(0, 12);
  const calc = (length: number) => {
    const weights = length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, weight, index) => acc + Number(digits[index]) * weight, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const first = calc(12);
  const withFirst = `${digits}${first}`;
  const weights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, weight, index) => acc + Number(withFirst[index]) * weight, 0);
  const rest = sum % 11;
  const second = rest < 2 ? 0 : 11 - rest;
  const full = `${withFirst}${second}`;
  return `${full.slice(0, 2)}.${full.slice(2, 5)}.${full.slice(5, 8)}/${full.slice(8, 12)}-${full.slice(12)}`;
}

function item(
  piece: string,
  services: WorkOrderItem["services"],
  priceCents: number,
  stage: WorkOrderStage,
  by: string,
  stageOffset: number,
  extras: Partial<Pick<WorkOrderItem, "equipmentId" | "checklist" | "line" | "measurements">> = {},
): WorkOrderItem {
  const stages = stageSequenceFor(services);
  const currentIndex = stages.indexOf(stage);
  const history = stages.slice(0, currentIndex + 1).map((entry, index) => ({
    stage: entry,
    at: at(stageOffset - (currentIndex - index), 9 + index, 30),
    by,
  }));
  return {
    id: uid(),
    piece,
    services,
    stage,
    priceCents,
    stageHistory: history.length ? history : [{ stage: "recebido", at: at(stageOffset, 9), by }],
    ...extras,
  };
}

function seedChecklist(services: string[], doneKeys: string[] = []): ChecklistEntry[] {
  return checklistForServices(services).map((entry) =>
    doneKeys.includes(entry.key) ? { ...entry, done: true } : entry,
  );
}

export function createSeedDatabase(): DatabaseShape {
  const tenantId = "tnt_nimbus";
  const tenantB = "tnt_higieniza";
  const owner = "usr_marcos";
  const attendant = "usr_ana";
  const technician = "usr_rafael";
  const technicianBruno = "usr_bruno";
  const technicianDiego = "usr_diego";
  const ownerB = "usr_carla";

  const passwordHash = hashPassword(SEED_PASSWORD);

  const users: User[] = [
    {
      id: owner,
      tenantId,
      name: "Marcos Almeida",
      email: SEED_EMAIL,
      role: "owner",
      phone: "(11) 99812-0044",
      passwordHash,
      active: true,
      createdAt: at(-420),
    },
    {
      id: attendant,
      tenantId,
      name: "Ana Beatriz",
      email: "ana@lavo.com.br",
      role: "attendant",
      phone: "(11) 98877-1200",
      passwordHash,
      active: true,
      createdAt: at(-210),
    },
    {
      id: technician,
      tenantId,
      name: "Rafael Costa",
      email: "rafael@lavo.com.br",
      role: "technician",
      phone: "(71) 97766-8811",
      passwordHash,
      active: true,
      createdAt: at(-180),
    },
    {
      id: technicianBruno,
      tenantId,
      name: "Bruno Lima",
      email: "bruno@lavo.com.br",
      role: "technician",
      phone: "(71) 98811-2233",
      passwordHash,
      active: true,
      createdAt: at(-150),
    },
    {
      id: technicianDiego,
      tenantId,
      name: "Diego Santos",
      email: "diego@lavo.com.br",
      role: "technician",
      phone: "(71) 99644-7788",
      passwordHash,
      active: true,
      createdAt: at(-120),
    },
    {
      id: ownerB,
      tenantId: tenantB,
      name: "Carla Dias",
      email: "carla@higienizamais.com.br",
      role: "owner",
      passwordHash,
      active: true,
      createdAt: at(-300),
    },
  ];

  const address = (partial: Partial<Address> & Pick<Address, "cep" | "street" | "number" | "district">): Address => ({
    city: "Salvador",
    state: "BA",
    ...partial,
  });

  const customerSeeds: Array<Omit<Customer, "id" | "tenantId" | "createdAt" | "updatedAt" | "createdBy">> = [
    {
      type: "PF",
      name: "Ana Beatriz Oliveira",
      phone: "+5571988124477",
      email: "ana.oliveira@email.com",
      document: "529.982.247-25",
      address: address({ cep: "41830-000", street: "Av. Manoel Dias da Silva", number: "1234", complement: "ap 801", district: "Pituba" }),
      consent: { granted: true, at: at(-90), source: "formulário do site" },
      origin: "Indicação",
      notes: "Prefere contato por WhatsApp no período da tarde.",
    },
    {
      type: "PF",
      name: "Carlos Mendes",
      phone: "+5571991452208",
      email: "carlos.mendes@email.com",
      document: "390.533.447-05",
      address: address({ cep: "41950-640", street: "Rua Arthur de Azevêdo Machado", number: "456", district: "Costa Azul" }),
      consent: { granted: true, at: at(-75), source: "WhatsApp" },
      origin: "Google",
    },
    {
      type: "PF",
      name: "Mariana Costa",
      phone: "+5571982207731",
      email: "mariana.costa@email.com",
      address: address({ cep: "41720-050", street: "Av. Tamburugy", number: "316", complement: "casa 2", district: "Imbuí" }),
      consent: { granted: true, at: at(-60), source: "formulário do site" },
      origin: "Instagram",
    },
    {
      type: "PJ",
      name: "Buffet Jardim",
      phone: "+5511975513390",
      email: "contato@buffetjardim.com.br",
      document: makeCnpj("112223330001"),
      address: address({ cep: "01423-001", street: "Rua Haddock Lobo", number: "980", district: "Jardins" }),
      consent: { granted: true, at: at(-45), source: "contrato" },
      origin: "Parceria",
      notes: "Contrato mensal: higienização de cadeiras e sofás do salão.",
    },
    {
      type: "PF",
      name: "Fernanda Souza",
      phone: "+5571987654321",
      email: "fernanda.souza@email.com",
      address: address({ cep: "40150-150", street: "Rua do Salete", number: "321", district: "Graça" }),
      consent: { granted: true, at: at(-32), source: "WhatsApp" },
      origin: "Indicação",
    },
    {
      type: "PF",
      name: "Roberto Almeida",
      phone: "+5571951187622",
      email: "roberto.almeida@email.com",
      address: address({ cep: "41950-000", street: "Rua da Paciência", number: "456", district: "Rio Vermelho" }),
      consent: { granted: true, at: at(-27), source: "formulário do site" },
      origin: "Google",
    },
    {
      type: "PF",
      name: "Juliana Araújo",
      phone: "+5571998877112",
      email: "juliana.araujo@email.com",
      address: address({ cep: "41600-000", street: "Alameda das Acácias", number: "88", complement: "casa B", district: "Stella Maris" }),
      consent: { granted: true, at: at(-21), source: "formulário do site" },
      origin: "Instagram",
    },
    {
      type: "PF",
      name: "Pedro Henrique",
      phone: "+5511945129908",
      email: "pedro.henrique@email.com",
      address: address({ cep: "02011-000", street: "Rua Voluntários da Pátria", number: "2310", district: "Santana" }),
      consent: { granted: false },
      origin: "Google",
    },
    {
      type: "PF",
      name: "Camila Ferreira",
      phone: "+5511984451123",
      email: "camila.ferreira@email.com",
      address: address({ cep: "05033-000", street: "Rua Guaicurus", number: "610", district: "Lapa" }),
      consent: { granted: true, at: at(-14), source: "WhatsApp" },
      origin: "Indicação",
    },
    {
      type: "PF",
      name: "Marcos Vinícius",
      phone: "+5511932247811",
      email: "marcos.v@email.com",
      address: address({ cep: "05541-000", street: "Rua Alvarenga", number: "930", district: "Butantã" }),
      consent: { granted: true, at: at(-9), source: "formulário do site" },
      origin: "Google",
    },
    {
      type: "PF",
      name: "Luciana Prado",
      phone: "+5511978123345",
      email: "lu.prado@email.com",
      address: address({ cep: "04618-030", street: "Rua Palacete das Águias", number: "77", district: "Campo Belo" }),
      consent: { granted: true, at: at(-6), source: "WhatsApp" },
      origin: "Instagram",
    },
    {
      type: "PJ",
      name: "Studio Aurora",
      phone: "+5511955300188",
      email: "oi@studioaurora.com",
      document: makeCnpj("456789010001"),
      address: address({ cep: "05407-002", street: "Rua Teodoro Sampaio", number: "1560", district: "Pinheiros" }),
      consent: { granted: true, at: at(-3), source: "contrato" },
      origin: "Parceria",
    },
  ];

  const customers: Customer[] = customerSeeds.map((seed, index) => ({
    ...seed,
    id: `cus_${String(index + 1).padStart(2, "0")}`,
    tenantId,
    createdAt: at(-120 + index * 7),
    updatedAt: at(-2),
    createdBy: owner,
  }));

  const catalogSeed: Array<Omit<ServiceCatalogItem, "id" | "tenantId" | "createdAt">> = [
    { name: "Higienização de sofá 2 lugares", line: "estofados", category: "lavagem", basePriceCents: 18000, unit: "peça", estimatedMinutes: 90, active: true },
    { name: "Higienização de sofá 3 lugares", line: "estofados", category: "lavagem", basePriceCents: 32000, unit: "peça", estimatedMinutes: 120, active: true },
    { name: "Higienização de sofá 4 lugares", line: "estofados", category: "lavagem", basePriceCents: 30000, unit: "peça", estimatedMinutes: 150, active: true },
    { name: "Higienização de poltrona", line: "estofados", category: "lavagem", basePriceCents: 12000, unit: "peça", estimatedMinutes: 60, active: true },
    { name: "Higienização de colchão solteiro", line: "estofados", category: "lavagem", basePriceCents: 15000, unit: "peça", estimatedMinutes: 70, active: true },
    { name: "Higienização de colchão casal", line: "estofados", category: "lavagem", basePriceCents: 16000, unit: "peça", estimatedMinutes: 90, active: true },
    { name: "Higienização de colchão king", line: "estofados", category: "lavagem", basePriceCents: 28000, unit: "peça", estimatedMinutes: 110, active: true },
    { name: "Impermeabilização de sofá 3 lugares", line: "estofados", category: "impermeabilizacao", basePriceCents: 18000, unit: "peça", estimatedMinutes: 40, active: true },
    { name: "Reforma de espuma de sofá", line: "estofados", category: "reforma", basePriceCents: 45000, unit: "peça", estimatedMinutes: 240, active: true },
    { name: "Troca de tecido de poltrona", line: "estofados", category: "reforma", basePriceCents: 38000, unit: "peça", estimatedMinutes: 180, active: true },
    { name: "Higienização de cadeiras (jogo de 6)", line: "estofados", category: "lavagem", basePriceCents: 24000, unit: "jogo", estimatedMinutes: 120, active: true },
    { name: "Higienização de tapete", line: "estofados", category: "lavagem", basePriceCents: 16000, unit: "m²", estimatedMinutes: 60, active: true },
    { name: "Diagnóstico técnico de ar-condicionado", line: "climatizacao", category: "diagnostico_ar", basePriceCents: 12000, unit: "equipamento", estimatedMinutes: 45, active: true },
    { name: "Higienização de split hi-wall", line: "climatizacao", category: "higienizacao_ar", basePriceCents: 22000, unit: "equipamento", estimatedMinutes: 90, active: true },
    { name: "Higienização de split piso-teto", line: "climatizacao", category: "higienizacao_ar", basePriceCents: 26000, unit: "equipamento", estimatedMinutes: 120, active: true },
    { name: "Higienização de cassete", line: "climatizacao", category: "higienizacao_ar", basePriceCents: 35000, unit: "equipamento", estimatedMinutes: 150, active: true },
    { name: "Manutenção preventiva de split", line: "climatizacao", category: "manutencao_ar", basePriceCents: 18000, unit: "equipamento", estimatedMinutes: 60, active: true },
    { name: "Recarga de gás R32", line: "climatizacao", category: "recarga_gas", basePriceCents: 28000, unit: "equipamento", estimatedMinutes: 90, active: true },
    { name: "Reparo de placa eletrônica", line: "climatizacao", category: "reparo_ar", basePriceCents: 45000, unit: "equipamento", estimatedMinutes: 120, active: true },
    { name: "Instalação de split hi-wall", line: "climatizacao", category: "instalacao_ar", basePriceCents: 40000, unit: "equipamento", estimatedMinutes: 180, active: true },
  ];

  const catalog: ServiceCatalogItem[] = catalogSeed.map((entry, index) => ({
    ...entry,
    id: `svc_${String(index + 1).padStart(2, "0")}`,
    tenantId,
    createdAt: at(-400),
  }));

  const service = (id: string) => catalog.find((entry) => entry.id === id)!;
  const customer = (index: number) => customers[index]!;

  let quoteNumber = 1000;
  const makeQuote = (input: {
    customerIndex: number;
    status: QuoteStatus;
    lines: Array<{ serviceId: string; quantity: number; description?: string }>;
    discountCents?: number;
    createdOffset: number;
    validOffset: number;
    sentOffset?: number;
    approvedOffset?: number;
  }): Quote => {
    const target = customer(input.customerIndex);
    const lines = input.lines.map((line) => {
      const serviceItem = service(line.serviceId);
      return {
        id: uid(),
        description: line.description ?? serviceItem.name,
        serviceId: serviceItem.id,
        category: serviceItem.category,
        quantity: line.quantity,
        unitPriceCents: serviceItem.basePriceCents,
      };
    });
    const totals = computeQuoteTotals(lines, input.discountCents ?? 0);
    quoteNumber += 1;
    return {
      id: `qte_${quoteNumber}`,
      tenantId,
      number: quoteNumber,
      customerId: target.id,
      status: input.status,
      items: lines,
      discountCents: totals.discountCents,
      totalCents: totals.totalCents,
      validUntil: endOfDay(input.validOffset),
      notes: "Valores incluem produtos e deslocamento na região.",
      publicToken: token(),
      createdAt: at(input.createdOffset, 10),
      updatedAt: at(input.sentOffset ?? input.createdOffset, 11),
      sentAt: input.sentOffset !== undefined ? at(input.sentOffset, 11) : undefined,
      approvedAt: input.approvedOffset !== undefined ? at(input.approvedOffset, 14) : undefined,
      createdBy: owner,
    };
  };

  const quotes: Quote[] = [
    makeQuote({
      customerIndex: 0,
      status: "aprovado",
      lines: [{ serviceId: "svc_02", quantity: 1 }, { serviceId: "svc_08", quantity: 1 }],
      createdOffset: -6,
      validOffset: 4,
      sentOffset: -6,
      approvedOffset: -5,
    }),
    makeQuote({
      customerIndex: 1,
      status: "aprovado",
      lines: [{ serviceId: "svc_09", quantity: 1, description: "Reforma de espuma — poltrona" }],
      createdOffset: -8,
      validOffset: 3,
      sentOffset: -8,
      approvedOffset: -7,
    }),
    makeQuote({
      customerIndex: 2,
      status: "aprovado",
      lines: [{ serviceId: "svc_06", quantity: 1 }],
      createdOffset: -4,
      validOffset: 6,
      sentOffset: -4,
      approvedOffset: -3,
    }),
    makeQuote({
      customerIndex: 3,
      status: "aprovado",
      lines: [{ serviceId: "svc_11", quantity: 2 }, { serviceId: "svc_02", quantity: 1 }],
      discountCents: 4000,
      createdOffset: -10,
      validOffset: 5,
      sentOffset: -10,
      approvedOffset: -9,
    }),
    makeQuote({
      customerIndex: 4,
      status: "enviado",
      lines: [{ serviceId: "svc_03", quantity: 1 }, { serviceId: "svc_12", quantity: 2 }],
      createdOffset: -1,
      validOffset: 7,
      sentOffset: -1,
    }),
    makeQuote({
      customerIndex: 5,
      status: "rascunho",
      lines: [{ serviceId: "svc_04", quantity: 2 }],
      createdOffset: 0,
      validOffset: 10,
    }),
    makeQuote({
      customerIndex: 6,
      status: "enviado",
      lines: [{ serviceId: "svc_07", quantity: 1 }, { serviceId: "svc_08", quantity: 1 }],
      createdOffset: -12,
      validOffset: -2,
      sentOffset: -12,
    }),
    makeQuote({
      customerIndex: 7,
      status: "recusado",
      lines: [{ serviceId: "svc_10", quantity: 1 }],
      createdOffset: -18,
      validOffset: -4,
      sentOffset: -18,
    }),
    makeQuote({
      customerIndex: 8,
      status: "aprovado",
      lines: [{ serviceId: "svc_05", quantity: 1 }, { serviceId: "svc_04", quantity: 1 }],
      createdOffset: -9,
      validOffset: 4,
      sentOffset: -9,
      approvedOffset: -8,
    }),
    makeQuote({
      customerIndex: 11,
      status: "aprovado",
      lines: [{ serviceId: "svc_01", quantity: 2 }, { serviceId: "svc_03", quantity: 1 }],
      discountCents: 2500,
      createdOffset: -2,
      validOffset: 8,
      sentOffset: -2,
      approvedOffset: -1,
    }),
    makeQuote({
      customerIndex: 11,
      status: "enviado",
      lines: [
        { serviceId: "svc_14", quantity: 2, description: "Higienização dos splits do estúdio" },
        { serviceId: "svc_17", quantity: 2, description: "Preventiva dos splits do estúdio" },
      ],
      createdOffset: -1,
      validOffset: 7,
      sentOffset: -1,
    }),
  ];

  let orderNumber = 2100;
  const makeOrder = (input: {
    customerIndex: number;
    quoteId?: string;
    line?: WorkOrder["line"];
    siteId?: string;
    contractId?: string;
    status: WorkOrder["status"];
    items: Array<{
      piece: string;
      services: WorkOrderItem["services"];
      price: number;
      stage: WorkOrderStage;
      line?: WorkOrderItem["line"];
      equipmentId?: string;
      checklist?: WorkOrderItem["checklist"];
      measurements?: WorkOrderItem["measurements"];
    }>;
    deadlineOffset: number;
    createdOffset: number;
    scheduledOffset?: number;
    scheduledHour?: number;
    notes?: string;
    assigneeId?: string;
    paid?: { method: Payment["method"]; status: Payment["status"]; amount?: number; offset: number };
    canceled?: { reason: string; offset: number };
    deliveredOffset?: number;
  }): WorkOrder => {
    orderNumber += 1;
    const target = customer(input.customerIndex);
    const items = input.items.map((entry) =>
      item(entry.piece, entry.services, entry.price, entry.stage, input.assigneeId ?? technician, input.createdOffset, {
        equipmentId: entry.equipmentId,
        checklist: entry.checklist,
        line: entry.line ?? input.line,
        measurements: entry.measurements,
      }),
    );
    const totalCents = items.reduce((sum, entry) => sum + entry.priceCents, 0);
    const order: WorkOrder = {
      id: `os_${orderNumber}`,
      tenantId,
      number: orderNumber,
      customerId: target.id,
      quoteId: input.quoteId,
      line: input.line,
      siteId: input.siteId,
      contractId: input.contractId,
      status: input.status,
      items,
      deadline: endOfDay(input.deadlineOffset),
      scheduledAt: input.scheduledOffset !== undefined ? at(input.scheduledOffset, input.scheduledHour ?? 9) : undefined,
      address: target.address,
      totalCents,
      notes: input.notes,
      internalNotes: input.assigneeId ? "Equipe orientada a fotografar antes e depois." : undefined,
      assigneeId: input.assigneeId ?? technician,
      createdAt: at(input.createdOffset, 8),
      updatedAt: at(-1, 17),
      deliveredAt: input.deliveredOffset !== undefined ? at(input.deliveredOffset, 16) : undefined,
      canceledAt: input.canceled ? at(input.canceled.offset, 15) : undefined,
      cancelReason: input.canceled?.reason,
      createdBy: owner,
    };
    if (input.paid) {
      payments.push({
        id: uid(),
        tenantId,
        workOrderId: order.id,
        amountCents: input.paid.amount ?? totalCents,
        method: input.paid.method,
        status: input.paid.status,
        dueDate: endOfDay(input.deadlineOffset),
        paidAt: input.paid.status === "pago" ? at(input.paid.offset, 12) : undefined,
        createdAt: at(input.createdOffset, 8),
      });
    }
    return order;
  };

  const payments: Payment[] = [];

  const workOrders: WorkOrder[] = [
    makeOrder({
      customerIndex: 0,
      quoteId: quotes[0]!.id,
      status: "em_lavagem",
      items: [{ piece: "Sofá 3 lugares", services: ["lavagem", "impermeabilizacao"], price: 33000, stage: "higienizacao" }],
      deadlineOffset: 0,
      createdOffset: -4,
      scheduledOffset: 0,
      scheduledHour: 15,
      assigneeId: technician,
      notes: "Cliente pediu atenção ao encosto esquerdo.",
    }),
    makeOrder({
      customerIndex: 1,
      quoteId: quotes[1]!.id,
      status: "em_reforma",
      items: [{ piece: "Poltrona", services: ["reforma"], price: 45000, stage: "reforma" }],
      deadlineOffset: 2,
      createdOffset: -6,
      scheduledOffset: 0,
      scheduledHour: 10,
      assigneeId: technician,
    }),
    makeOrder({
      customerIndex: 2,
      quoteId: quotes[2]!.id,
      status: "pronta",
      items: [{ piece: "Colchão casal", services: ["lavagem"], price: 22000, stage: "entrega" }],
      deadlineOffset: 0,
      createdOffset: -3,
      scheduledOffset: 0,
      scheduledHour: 12,
      paid: { method: "pix", status: "pago", offset: 0 },
    }),
    makeOrder({
      customerIndex: 3,
      quoteId: quotes[3]!.id,
      status: "aprovada",
      items: [
        { piece: "Jogo de 6 cadeiras", services: ["lavagem"], price: 24000, stage: "recebido" },
        { piece: "Sofá 3 lugares", services: ["lavagem"], price: 24000, stage: "recebido" },
      ],
      deadlineOffset: 5,
      createdOffset: -1,
      scheduledOffset: 1,
      scheduledHour: 9,
      assigneeId: attendant,
      paid: { method: "boleto", status: "pendente", offset: 5 },
    }),
    makeOrder({
      customerIndex: 4,
      status: "em_lavagem",
      items: [{ piece: "Sofá 2 lugares", services: ["lavagem"], price: 18000, stage: "higienizacao" }],
      deadlineOffset: -1,
      createdOffset: -7,
      scheduledOffset: -1,
      scheduledHour: 14,
      paid: { method: "pix", status: "pago", offset: -1 },
    }),
    makeOrder({
      customerIndex: 5,
      status: "entregue",
      items: [{ piece: "Poltrona", services: ["lavagem"], price: 12000, stage: "entrega" }],
      deadlineOffset: -2,
      createdOffset: -12,
      scheduledOffset: -3,
      scheduledHour: 11,
      deliveredOffset: -1,
    }),
    makeOrder({
      customerIndex: 6,
      status: "em_lavagem",
      items: [
        { piece: "Sofá 3 lugares", services: ["lavagem", "reforma"], price: 69000, stage: "higienizacao" },
      ],
      deadlineOffset: 1,
      createdOffset: -5,
      scheduledOffset: 0,
      scheduledHour: 8,
      notes: "Lavagem e reforma na mesma peça: troca de espuma do assento após secagem.",
      paid: { method: "pix", status: "pendente", amount: 30000, offset: 1 },
    }),
    makeOrder({
      customerIndex: 7,
      status: "orcada",
      items: [{ piece: "Sofá 2 lugares", services: ["lavagem"], price: 18000, stage: "recebido" }],
      deadlineOffset: 7,
      createdOffset: 0,
    }),
    makeOrder({
      customerIndex: 8,
      status: "aprovada",
      items: [
        { piece: "Colchão solteiro", services: ["lavagem"], price: 15000, stage: "recebido" },
        { piece: "Poltrona", services: ["lavagem"], price: 12000, stage: "recebido" },
      ],
      deadlineOffset: 3,
      createdOffset: -2,
      scheduledOffset: 2,
      scheduledHour: 13,
      assigneeId: technician,
    }),
    makeOrder({
      customerIndex: 9,
      status: "entregue",
      items: [{ piece: "Sofá 4 lugares", services: ["lavagem", "impermeabilizacao"], price: 39000, stage: "entrega" }],
      deadlineOffset: -6,
      createdOffset: -18,
      scheduledOffset: -8,
      scheduledHour: 10,
      deliveredOffset: -5,
      paid: { method: "pix", status: "pago", offset: -5 },
    }),
    makeOrder({
      customerIndex: 10,
      status: "cancelada",
      items: [{ piece: "Tapete", services: ["lavagem"], price: 16000, stage: "recebido" }],
      deadlineOffset: 2,
      createdOffset: -9,
      canceled: { reason: "Cliente viajou e pediu para remarcar sem data definida.", offset: -2 },
    }),
    makeOrder({
      customerIndex: 11,
      quoteId: quotes[9]!.id,
      status: "em_reforma",
      items: [
        { piece: "Sofá 2 lugares", services: ["reforma"], price: 38000, stage: "reforma" },
        { piece: "Sofá 3 lugares", services: ["lavagem"], price: 24000, stage: "secagem" },
      ],
      deadlineOffset: 0,
      createdOffset: -4,
      scheduledOffset: 0,
      scheduledHour: 17,
      assigneeId: technician,
      notes: "Studio Aurora: retirar pela portaria de serviço.",
    }),
    // Receita do mês anterior (para variação do KPI)
    makeOrder({
      customerIndex: 0,
      status: "entregue",
      items: [{ piece: "Poltrona", services: ["lavagem"], price: 12000, stage: "entrega" }],
      deadlineOffset: -35,
      createdOffset: -44,
      scheduledOffset: -38,
      scheduledHour: 14,
      deliveredOffset: -36,
      paid: { method: "pix", status: "pago", offset: -36 },
    }),
    makeOrder({
      customerIndex: 2,
      status: "entregue",
      items: [{ piece: "Sofá 3 lugares", services: ["lavagem", "impermeabilizacao"], price: 33000, stage: "entrega" }],
      deadlineOffset: -32,
      createdOffset: -40,
      scheduledOffset: -34,
      scheduledHour: 9,
      deliveredOffset: -33,
      paid: { method: "cartao", status: "pago", offset: -33 },
    }),
  ];

  const acBuffetOrder = makeOrder({
    customerIndex: 3,
    line: "climatizacao",
    siteId: "site_04",
    contractId: "ctr_01",
    status: "em_manutencao",
    items: [
      {
        piece: "Cassete 36.000 — Salão principal",
        services: ["higienizacao_ar", "manutencao_ar"],
        price: 53000,
        stage: "execucao",
        equipmentId: "eqp_02",
        checklist: seedChecklist(
          ["higienizacao_ar", "manutencao_ar"],
          ["ambiente-protegido", "energia-desligada", "filtros", "evaporador", "pressoes", "limpeza"],
        ),
      },
      {
        piece: "Cassete 36.000 — Salão lateral",
        services: ["higienizacao_ar", "manutencao_ar"],
        price: 53000,
        stage: "execucao",
        equipmentId: "eqp_03",
        checklist: seedChecklist(["higienizacao_ar", "manutencao_ar"], ["ambiente-protegido", "energia-desligada", "filtros"]),
      },
      {
        piece: "Split 24.000 — Cozinha",
        services: ["higienizacao_ar", "manutencao_ar"],
        price: 40000,
        stage: "teste",
        equipmentId: "eqp_04",
        checklist: seedChecklist(["higienizacao_ar", "manutencao_ar"], [
          "ambiente-protegido",
          "energia-desligada",
          "filtros",
          "evaporador",
          "condensador",
          "bandeja-dreno",
          "turbina",
          "remontagem",
          "teste-vazao",
          "pressoes",
          "corrente",
          "limpeza",
        ]),
      },
    ],
    deadlineOffset: 0,
    createdOffset: -2,
    scheduledOffset: 0,
    scheduledHour: 9,
    assigneeId: technician,
    notes: "Preventiva do contrato CT-0001. Cliente pediu acesso pela portaria lateral.",
    paid: { method: "pix", status: "pendente", offset: 0 },
  });

  const acCamilaOrder = makeOrder({
    customerIndex: 8,
    line: "climatizacao",
    siteId: "site_09",
    status: "em_manutencao",
    items: [
      {
        piece: "Split 12.000 — Quarto",
        services: ["diagnostico_ar", "reparo_ar", "recarga_gas"],
        price: 85000,
        stage: "diagnostico",
        equipmentId: "eqp_07",
        checklist: seedChecklist(["diagnostico_ar", "reparo_ar", "recarga_gas"], ["avaliacao", "falha"]),
      },
    ],
    deadlineOffset: 2,
    createdOffset: -1,
    scheduledOffset: 1,
    scheduledHour: 14,
    assigneeId: technician,
    notes: "Cliente relatou pouca refrigeração e ruído no ventilador.",
    paid: { method: "pix", status: "pendente", offset: 2 },
  });

  workOrders.push(acBuffetOrder, acCamilaOrder);

  // Histórico de faturamento do mês corrente (alimenta painel e financeiro).
  const monthRevenue = [3200, 2800, 2400, 1830, 1240, 820, 780, 780, 650, 420, 1650, 2070];
  monthRevenue.forEach((price, index) => {
    const dayOffset = -(1 + (index % 6));
    workOrders.push(
      makeOrder({
        customerIndex: index % customers.length,
        status: "entregue",
        items: [
          {
            piece: index % 3 === 0 ? "Sofá 3 lugares" : index % 3 === 1 ? "Poltrona" : "Colchão casal",
            services: ["lavagem"],
            price: price * 100,
            stage: "entrega",
          },
        ],
        deadlineOffset: dayOffset,
        createdOffset: dayOffset - 7,
        scheduledOffset: dayOffset - 2,
        scheduledHour: 9 + (index % 8),
        deliveredOffset: dayOffset,
        paid: {
          method: index % 2 === 0 ? "pix" : "cartao",
          status: "pago",
          offset: dayOffset,
        },
      }),
    );
  });

  const expenseSeeds: Array<Omit<Expense, "id" | "tenantId">> = [
    { description: "Aluguel do galpão", category: "Estrutura", amountCents: 250000, dueDate: at(-2), paidAt: at(-2), status: "pago" },
    { description: "Produtos de higienização", category: "Insumos", amountCents: 120000, dueDate: at(-4), paidAt: at(-4), status: "pago" },
    { description: "Combustível da equipe", category: "Deslocamento", amountCents: 64000, dueDate: at(-5), paidAt: at(-5), status: "pago" },
    { description: "Manutenção da extratora", category: "Equipamentos", amountCents: 80000, dueDate: at(-6), paidAt: at(-6), status: "pago" },
    { description: "Anúncios locais", category: "Marketing", amountCents: 48000, dueDate: at(-7), paidAt: at(-7), status: "pago" },
    { description: "Energia elétrica", category: "Estrutura", amountCents: 70000, dueDate: at(-8), paidAt: at(-8), status: "pago" },
  ];
  const expenses: Expense[] = expenseSeeds.map((expense) => ({ ...expense, id: uid(), tenantId }));

  // Pagamento pendente de uma OS entregue (conta a receber)
  const delivered = workOrders.find((entry) => entry.number === 2106)!;
  payments.push({
    id: uid(),
    tenantId,
    workOrderId: delivered.id,
    amountCents: 12000,
    method: "boleto",
    status: "pendente",
    dueDate: endOfDay(-1),
    createdAt: at(-12, 9),
  });

  const ph = (workOrderId: string, kind: Photo["kind"], offsetDays: number, createdBy = technician): Photo => ({
    id: uid(),
    tenantId,
    workOrderId,
    kind,
    key: `seed/${kind}-${workOrderId}.jpg`,
    contentType: "image/jpeg",
    size: 0,
    createdAt: at(offsetDays, 16),
    createdBy,
  });

  const photos: Photo[] = [
    ph("os_2101", "antes", -4),
    ph("os_2101", "depois", 0),
    ph("os_2103", "antes", -3),
    ph("os_2103", "depois", 0),
    ph("os_2106", "antes", -12),
    ph("os_2106", "depois", -1),
    ph("os_2107", "antes", -5),
    ph("os_2110", "antes", -18),
    ph("os_2110", "depois", -5),
    ph("os_2112", "antes", -4),
  ];

  const appointment = (
    workOrderId: string,
    type: Appointment["type"],
    offset: number,
    hour: number,
    endHour: number,
    assigneeId: string,
    notes?: string,
  ): Appointment => ({
    id: uid(),
    tenantId,
    workOrderId,
    type,
    startsAt: at(offset, hour),
    endsAt: at(offset, endHour),
    assigneeId,
    notes,
    createdAt: at(-2, 9),
  });

  const appointments: Appointment[] = [
    appointment("os_2101", "servico", 0, 15, 17, technician, "Sofá 3 lugares + impermeabilização"),
    appointment("os_2103", "entrega", 0, 12, 13, technicianBruno),    appointment("os_2107", "servico", 0, 8, 11, technicianDiego, "Lavagem + reforma"),
    appointment("os_2112", "servico", 0, 17, 19, technician),
    appointment("os_2104", "coleta", 1, 9, 10, attendant),
    appointment("os_2109", "coleta", 2, 13, 14, technicianBruno),
    appointment("os_2102", "entrega", 2, 16, 17, technician),
    appointment("os_2101", "entrega", 3, 10, 11, technician),
    appointment("os_2105", "entrega", 1, 11, 12, technicianDiego),
    appointment("os_2107", "entrega", 2, 9, 10, technician),
    appointment("os_2109", "servico", 3, 14, 17, technicianBruno),
    appointment(acBuffetOrder.id, "manutencao", 0, 9, 12, technician, "Preventiva do contrato CT-0001"),
    appointment(acCamilaOrder.id, "servico", 1, 14, 16, technician, "Diagnóstico e reparo do split"),
  ];

  const stockSeed: Array<Pick<StockItem, "name" | "category" | "unit" | "balance" | "minimum" | "costCents">> = [
    { name: "Detergente neutro concentrado", category: "insumo", unit: "L", balance: 18.5, minimum: 10, costCents: 1890 },
    { name: "Impermeabilizante têxtil", category: "insumo", unit: "L", balance: 4.2, minimum: 6, costCents: 8900 },
    { name: "Espuma D33", category: "insumo", unit: "m²", balance: 22, minimum: 12, costCents: 4200 },
    { name: "Tecido suede linho", category: "insumo", unit: "m", balance: 9, minimum: 5, costCents: 6400 },
    { name: "Álcool isopropílico", category: "insumo", unit: "L", balance: 12, minimum: 8, costCents: 2200 },
    { name: "Sacos plásticos para transporte", category: "insumo", unit: "un", balance: 140, minimum: 80, costCents: 90 },
    { name: "Gás R32", category: "gas", unit: "kg", balance: 6.5, minimum: 3, costCents: 8900 },
    { name: "Gás R410A", category: "gas", unit: "kg", balance: 2.8, minimum: 3, costCents: 11200 },
    { name: "Filtro de tela para split", category: "peca", unit: "un", balance: 18, minimum: 10, costCents: 3500 },
    { name: "Capacitor de partida", category: "peca", unit: "un", balance: 7, minimum: 4, costCents: 4200 },
    { name: "Fita PVC para tubulação", category: "insumo", unit: "un", balance: 24, minimum: 12, costCents: 1200 },
  ];

  const stockItems: StockItem[] = stockSeed.map((entry, index) => ({
    ...entry,
    id: `stk_${index + 1}`,
    tenantId,
    createdAt: at(-200),
    updatedAt: at(-1),
  }));

  const stockMovements: StockMovement[] = [
    { id: uid(), tenantId, stockItemId: "stk_1", type: "entrada", quantity: 20, reason: "Compra mensal", createdAt: at(-12, 9), createdBy: owner },
    { id: uid(), tenantId, stockItemId: "stk_1", type: "saida", quantity: 1.5, reason: "Uso na OS-2101", workOrderId: "os_2101", createdAt: at(-1, 10), createdBy: technician },
    { id: uid(), tenantId, stockItemId: "stk_2", type: "saida", quantity: 1.8, reason: "Aplicação em sofá", workOrderId: "os_2110", createdAt: at(-5, 15), createdBy: technician },
    { id: uid(), tenantId, stockItemId: "stk_3", type: "saida", quantity: 3, reason: "Reforma da poltrona", workOrderId: "os_2102", createdAt: at(-2, 11), createdBy: technician },
    { id: uid(), tenantId, stockItemId: "stk_6", type: "entrada", quantity: 200, reason: "Reposição de estoque", createdAt: at(-8, 14), createdBy: attendant },
  ];

  const subscriptions: Subscription[] = [
    {
      id: "sub_nimbus",
      tenantId,
      plan: "profissional",
      status: "trial",
      cycleStart: at(-8),
      cycleEnd: at(6),
      provider: "manual",
      invoices: [
        { id: "inv_2026_03", amountCents: 0, status: "paga", dueDate: at(-8) },
        { id: "inv_2026_02", amountCents: 11900, status: "paga", dueDate: at(-38) },
        { id: "inv_2026_01", amountCents: 11900, status: "paga", dueDate: at(-68) },
      ],
    },
    {
      id: "sub_b",
      tenantId: tenantB,
      plan: "essencial",
      status: "trial",
      cycleStart: at(-5),
      cycleEnd: at(9),
      provider: "manual",
      invoices: [],
    },
  ];

  const customerB: Customer[] = [
    {
      id: "cus_b01",
      tenantId: tenantB,
      type: "PF",
      name: "Sônia Ribeiro",
      phone: "+5511987654321",
      email: "sonia@email.com",
      address: address({ cep: "13010-111", street: "Rua Barão de Jaguara", number: "101", district: "Centro", city: "Campinas", state: "SP" }),
      consent: { granted: true, at: at(-5), source: "formulário" },
      createdAt: at(-5),
      updatedAt: at(-5),
      createdBy: ownerB,
    },
    {
      id: "cus_b02",
      tenantId: tenantB,
      type: "PF",
      name: "João Batista",
      phone: "+5511976543210",
      email: "joao@email.com",
      address: address({ cep: "13024-000", street: "Av. Andrade Neves", number: "450", district: "Botafogo", city: "Campinas", state: "SP" }),
      consent: { granted: true, at: at(-4), source: "WhatsApp" },
      createdAt: at(-4),
      updatedAt: at(-4),
      createdBy: ownerB,
    },
  ];

  const workOrdersB: WorkOrder[] = [
    {
      id: "os_b01",
      tenantId: tenantB,
      number: 1,
      customerId: "cus_b01",
      status: "em_lavagem",
      items: [item("Sofá 2 lugares", ["lavagem"], 18000, "higienizacao", ownerB, -2)],
      deadline: endOfDay(1),
      address: customerB[0]!.address,
      totalCents: 18000,
      assigneeId: ownerB,
      createdAt: at(-2),
      updatedAt: at(-1),
      createdBy: ownerB,
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: uid(),
      tenantId,
      actorId: owner,
      action: "work_order.transition",
      entity: "WorkOrder",
      entityId: "os_2101",
      before: { status: "aprovada" },
      after: { status: "em_lavagem" },
      createdAt: at(0, 9, 12),
    },
    {
      id: uid(),
      tenantId,
      actorId: attendant,
      action: "quote.sent",
      entity: "Quote",
      entityId: "qte_1005",
      after: { status: "enviado" },
      createdAt: at(-1, 11, 4),
    },
    {
      id: uid(),
      tenantId,
      actorId: technician,
      action: "photo.uploaded",
      entity: "WorkOrder",
      entityId: "os_2107",
      after: { kind: "antes" },
      createdAt: at(-1, 10, 32),
    },
  ];

  const sites: Site[] = [
    ...customers.flatMap((entry, index) =>
      entry.address
        ? [
            {
              id: `site_${String(index + 1).padStart(2, "0")}`,
              tenantId,
              customerId: entry.id,
              label: index === 3 ? "Salão principal" : index === 11 ? "Estúdio" : "Endereço principal",
              address: { ...entry.address },
              accessNotes:
                index === 3
                  ? "Entrada de serviço pela portaria lateral. Avisar na recepção."
                  : index === 11
                    ? "Retirar e devolver pela portaria de serviço."
                    : undefined,
              isPrimary: true,
              createdAt: entry.createdAt,
              updatedAt: entry.updatedAt,
            } satisfies Site,
          ]
        : [],
    ),
    ...customerB.flatMap((entry, index) =>
      entry.address
        ? [
            {
              id: `site_b${String(index + 1).padStart(2, "0")}`,
              tenantId: tenantB,
              customerId: entry.id,
              label: "Endereço principal",
              address: { ...entry.address },
              isPrimary: true,
              createdAt: entry.createdAt,
              updatedAt: entry.updatedAt,
            } satisfies Site,
          ]
        : [],
    ),
  ];

  const equipment: Equipment[] = [
    {
      id: "eqp_01",
      tenantId,
      customerId: customers[0]!.id,
      siteId: "site_01",
      type: "split_hi_wall",
      brand: "LG",
      model: "Dual Inverter 12.000",
      serial: "LG12-A1-2022",
      btu: 12000,
      voltage: "220V",
      environment: "Sala de estar",
      installedAt: at(-520),
      warrantyUntil: at(210),
      status: "ativo",
      tag: "EQ-0001",
      notes: "Limpeza a cada seis meses.",
      createdAt: at(-520),
      updatedAt: at(-10),
      createdBy: owner,
    },
    {
      id: "eqp_02",
      tenantId,
      customerId: customers[3]!.id,
      siteId: "site_04",
      type: "cassete",
      brand: "Samsung",
      model: "Cassete 36.000",
      serial: "SM36-SALAO-01",
      btu: 36000,
      voltage: "220V",
      environment: "Salão principal",
      installedAt: at(-800),
      status: "ativo",
      tag: "EQ-0002",
      notes: "Unidade 1 do salão. Contrato mensal com PMOC.",
      createdAt: at(-800),
      updatedAt: at(-5),
      createdBy: owner,
    },
    {
      id: "eqp_03",
      tenantId,
      customerId: customers[3]!.id,
      siteId: "site_04",
      type: "cassete",
      brand: "Samsung",
      model: "Cassete 36.000",
      serial: "SM36-SALAO-02",
      btu: 36000,
      voltage: "220V",
      environment: "Salão lateral",
      installedAt: at(-800),
      status: "ativo",
      tag: "EQ-0003",
      notes: "Unidade 2 do salão. Contrato mensal com PMOC.",
      createdAt: at(-800),
      updatedAt: at(-5),
      createdBy: owner,
    },
    {
      id: "eqp_04",
      tenantId,
      customerId: customers[3]!.id,
      siteId: "site_04",
      type: "split_hi_wall",
      brand: "Daikin",
      model: "EcoSwing 24.000",
      serial: "DK24-COZ-01",
      btu: 24000,
      voltage: "220V",
      environment: "Cozinha industrial",
      installedAt: at(-600),
      status: "ativo",
      tag: "EQ-0004",
      notes: "Ambiente com gordura: limpeza a cada três meses.",
      createdAt: at(-600),
      updatedAt: at(-5),
      createdBy: owner,
    },
    {
      id: "eqp_05",
      tenantId,
      customerId: customers[11]!.id,
      siteId: "site_12",
      type: "split_hi_wall",
      brand: "Midea",
      model: "Xtreme Save 24.000",
      serial: "MD24-EST-01",
      btu: 24000,
      voltage: "220V",
      environment: "Estúdio — sala 1",
      installedAt: at(-300),
      warrantyUntil: at(65),
      status: "ativo",
      tag: "EQ-0005",
      createdAt: at(-300),
      updatedAt: at(-5),
      createdBy: owner,
    },
    {
      id: "eqp_06",
      tenantId,
      customerId: customers[11]!.id,
      siteId: "site_12",
      type: "split_hi_wall",
      brand: "Midea",
      model: "Xtreme Save 24.000",
      serial: "MD24-EST-02",
      btu: 24000,
      voltage: "220V",
      environment: "Estúdio — sala 2",
      installedAt: at(-300),
      warrantyUntil: at(65),
      status: "ativo",
      tag: "EQ-0006",
      createdAt: at(-300),
      updatedAt: at(-5),
      createdBy: owner,
    },
    {
      id: "eqp_07",
      tenantId,
      customerId: customers[8]!.id,
      siteId: "site_09",
      type: "split_hi_wall",
      brand: "Elgin",
      model: "Eco Life 12.000",
      serial: "EL12-QUARTO-01",
      btu: 12000,
      voltage: "220V",
      environment: "Quarto",
      installedAt: at(-400),
      status: "manutencao",
      tag: "EQ-0007",
      notes: "Apresenta ruído no ventilador e baixa refrigeração.",
      createdAt: at(-400),
      updatedAt: at(-1),
      createdBy: owner,
    },
    {
      id: "eqp_08",
      tenantId,
      customerId: customers[2]!.id,
      siteId: "site_03",
      type: "split_hi_wall",
      brand: "Gree",
      model: "G-Top 9.000",
      serial: "GR09-IMBUI-01",
      btu: 9000,
      voltage: "220V",
      environment: "Quarto de hóspedes",
      installedAt: at(-260),
      status: "ativo",
      tag: "EQ-0008",
      createdAt: at(-260),
      updatedAt: at(-20),
      createdBy: owner,
    },
    {
      id: "eqp_b01",
      tenantId: tenantB,
      customerId: customerB[0]!.id,
      siteId: "site_b01",
      type: "janela",
      brand: "Consul",
      model: "Janela 10.000",
      serial: "CS10-CAMPINAS-01",
      btu: 10000,
      voltage: "220V",
      environment: "Sala",
      installedAt: at(-700),
      status: "ativo",
      tag: "EQ-B01",
      createdAt: at(-700),
      updatedAt: at(-30),
      createdBy: ownerB,
    },
  ];

  const maintenanceContracts: MaintenanceContract[] = [
    {
      id: "ctr_01",
      tenantId,
      customerId: customers[3]!.id,
      siteId: "site_04",
      code: "CT-0001",
      status: "ativa",
      frequency: "mensal",
      billingMode: "mensal",
      startDate: at(-120),
      endDate: at(240),
      monthlyValueCents: 89000,
      nextVisitAt: at(0, 9),
      assigneeId: technician,
      pmocEnabled: true,
      technicalResponsibleName: "Rafael Nunes",
      technicalResponsibleDocument: "CREA-BA 123456",
      artNumber: "ART-2026-0001",
      notes: "Preventiva mensal das três unidades do buffet. Relatório PMOC até o 5º dia útil.",
      createdAt: at(-120),
      updatedAt: at(-2),
      createdBy: owner,
    },
    {
      id: "ctr_02",
      tenantId,
      customerId: customers[11]!.id,
      siteId: "site_12",
      code: "CT-0002",
      status: "ativa",
      frequency: "semestral",
      billingMode: "por_visita",
      startDate: at(-90),
      endDate: at(275),
      perVisitValueCents: 45000,
      nextVisitAt: at(20, 9),
      assigneeId: technician,
      pmocEnabled: false,
      notes: "Preventiva semestral dos dois splits do estúdio.",
      createdAt: at(-90),
      updatedAt: at(-4),
      createdBy: owner,
    },
    {
      id: "ctr_03",
      tenantId,
      customerId: customers[8]!.id,
      siteId: "site_09",
      code: "CT-0003",
      status: "ativa",
      frequency: "anual",
      billingMode: "anual",
      startDate: at(-30),
      endDate: at(335),
      monthlyValueCents: 15900,
      nextVisitAt: at(45, 9),
      assigneeId: technician,
      pmocEnabled: false,
      notes: "Plano anual de higienização do split do quarto.",
      createdAt: at(-30),
      updatedAt: at(-3),
      createdBy: owner,
    },
  ];

  const maintenanceContractEquipment: MaintenanceContractEquipment[] = [
    ["ctr_01", "eqp_02"],
    ["ctr_01", "eqp_03"],
    ["ctr_01", "eqp_04"],
    ["ctr_02", "eqp_05"],
    ["ctr_02", "eqp_06"],
    ["ctr_03", "eqp_07"],
  ].map(([contractId, equipmentId]) => ({
    tenantId,
    contractId: contractId!,
    equipmentId: equipmentId!,
    createdAt: at(-30),
  }));

  const maintenanceVisits: MaintenanceVisit[] = [
    {
      id: "mvi_01",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(-60).slice(0, 7),
      dueDate: at(-60),
      status: "concluida",
      completedAt: at(-58),
      createdAt: at(-90),
    },
    {
      id: "mvi_02",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(-30).slice(0, 7),
      dueDate: at(-30),
      status: "concluida",
      completedAt: at(-29),
      createdAt: at(-60),
    },
    {
      id: "mvi_03",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(0).slice(0, 7),
      dueDate: at(0),
      status: "agendada",
      workOrderId: acBuffetOrder.id,
      createdAt: at(-10),
    },
    {
      id: "mvi_04",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(30).slice(0, 7),
      dueDate: at(30),
      status: "prevista",
      createdAt: at(-10),
    },
    {
      id: "mvi_05",
      tenantId,
      contractId: "ctr_02",
      periodKey: at(20).slice(0, 7),
      dueDate: at(20),
      status: "prevista",
      createdAt: at(-10),
    },
    {
      id: "mvi_06",
      tenantId,
      contractId: "ctr_03",
      periodKey: at(45).slice(0, 7),
      dueDate: at(45),
      status: "prevista",
      createdAt: at(-10),
    },
  ];

  const contractInvoices: ContractInvoice[] = [
    {
      id: "cinv_01",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(-60).slice(0, 7),
      amountCents: 89000,
      dueDate: at(-55),
      status: "paga",
      paidAt: at(-54),
      createdAt: at(-60),
    },
    {
      id: "cinv_02",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(-30).slice(0, 7),
      amountCents: 89000,
      dueDate: at(-25),
      status: "paga",
      paidAt: at(-24),
      createdAt: at(-30),
    },
    {
      id: "cinv_03",
      tenantId,
      contractId: "ctr_01",
      periodKey: at(0).slice(0, 7),
      amountCents: 89000,
      dueDate: at(5),
      status: "aberta",
      createdAt: at(0),
    },
    {
      id: "cinv_04",
      tenantId,
      contractId: "ctr_02",
      periodKey: at(20).slice(0, 7),
      amountCents: 45000,
      dueDate: at(25),
      status: "aberta",
      createdAt: at(-2),
    },
    {
      id: "cinv_05",
      tenantId,
      contractId: "ctr_03",
      periodKey: at(45).slice(0, 7),
      amountCents: 15900,
      dueDate: at(50),
      status: "aberta",
      createdAt: at(-2),
    },
  ];

  return {
    version: 2,
    seededAt: new Date().toISOString(),
    tenants: [
      {
        id: tenantId,
        name: "Lavô Serviços",
        document: makeCnpj("314159260001"),
        phone: "+5571998120044",
        email: "contato@lavoservicos.com.br",
        plan: "profissional",
        segments: ["estofados", "climatizacao"],
        onboardingCompleted: true,
        technicalResponsibleName: "Rafael Nunes",
        technicalResponsibleDocument: "CREA-BA 123456",
        artNumber: "ART-2026-0001",
        createdAt: at(-420),
      },
      {
        id: tenantB,
        name: "Higieniza Mais",
        document: makeCnpj("271828180001"),
        phone: "+5511976543210",
        email: "contato@higienizamais.com.br",
        plan: "essencial",
        segments: ["estofados"],
        onboardingCompleted: true,
        createdAt: at(-300),
      },
    ],
    users,
    customers: [...customers, ...customerB],
    sites,
    equipment,
    catalog,
    quotes,
    workOrders: [...workOrders, ...workOrdersB],
    maintenanceContracts,
    maintenanceContractEquipment,
    maintenanceVisits,
    contractInvoices,
    photos,
    payments,
    appointments,
    stockItems,
    stockMovements,
    expenses,
    subscriptions,
    auditLogs,
  };
}
