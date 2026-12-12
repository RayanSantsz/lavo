import { z } from "zod";
import { SERVICE_CATEGORIES } from "@/domain/entities";
import { isValidCep, isValidDocument, isValidPhoneBR } from "@/lib/validators";

export const signInSchema = z.object({
  email: z.email("Informe um e-mail válido."),
  password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
});

export const signUpSchema = z.object({
  name: z.string().trim().min(3, "Informe seu nome completo."),
  company: z.string().trim().min(3, "Informe o nome da empresa."),
  segment: z.enum(["estofados", "climatizacao", "ambos"]).optional().default("estofados"),
  email: z.email("Informe um e-mail válido."),
  phone: z.string().trim().min(10, "Informe o DDD e 9 dígitos."),
  password: z.string().min(8, "Use pelo menos 8 caracteres."),
  consent: z.literal("on", { message: "É necessário aceitar a política de privacidade." }),
});

export const recoverSchema = z.object({
  email: z.email("Informe um e-mail válido."),
});

export const customerSchema = z.object({
  type: z.enum(["PF", "PJ"]),
  name: z.string().trim().min(3, "Informe o nome do cliente."),
  phone: z
    .string()
    .trim()
    .refine((value) => isValidPhoneBR(value), "Informe o DDD e 9 dígitos."),
  email: z.string().trim().email("Informe um e-mail válido.").optional().or(z.literal("")),
  document: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || isValidDocument(value), "Informe um CPF ou CNPJ válido."),
  cep: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || isValidCep(value), "Informe um CEP com 8 dígitos."),
  street: z.string().trim().optional(),
  number: z.string().trim().optional(),
  complement: z.string().trim().optional(),
  district: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().max(2).optional(),
  origin: z.string().trim().optional(),
  notes: z.string().trim().max(500, "Máximo de 500 caracteres.").optional(),
  consent: z.enum(["on", "off"]).optional(),
});

export const quoteItemSchema = z.object({
  description: z.string().trim().min(2, "Descreva o item."),
  serviceId: z.string().optional(),
  line: z.enum(["estofados", "climatizacao"]).optional(),
  category: z.enum(SERVICE_CATEGORIES),
  equipmentId: z.string().optional(),
  quantity: z.coerce.number().int().min(1, "Mínimo de 1.").max(999),
  unitPriceCents: z.coerce.number().int().min(1, "Informe um valor."),
});

export const quoteSchema = z.object({
  customerId: z.string().min(1, "Selecione o cliente."),
  line: z.enum(["estofados", "climatizacao"]).optional(),
  siteId: z.string().optional(),
  validUntil: z.string().min(1, "Informe a validade."),
  discountCents: z.coerce.number().int().min(0).default(0),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(quoteItemSchema).min(1, "Adicione pelo menos um item."),
});

export const workOrderSchema = z.object({
  customerId: z.string().min(1, "Selecione o cliente."),
  line: z.enum(["estofados", "climatizacao"]).optional(),
  siteId: z.string().optional(),
  deadline: z.string().min(1, "Informe o prazo."),
  scheduledAt: z.string().optional(),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        piece: z.string().trim().min(2, "Descreva a peça."),
        line: z.enum(["estofados", "climatizacao"]).optional(),
        services: z.enum(SERVICE_CATEGORIES).array().min(1, "Escolha um serviço."),
        equipmentId: z.string().optional(),
        priceCents: z.coerce.number().int().min(1, "Informe o valor."),
      }),
    )
    .min(1, "Adicione pelo menos uma peça."),
});

export const stockMovementSchema = z.object({
  stockItemId: z.string().min(1),
  type: z.enum(["entrada", "saida", "ajuste"]),
  quantity: z.coerce.number().positive("Informe uma quantidade maior que zero."),
  reason: z.string().trim().min(3, "Descreva o motivo."),
});

export const paymentSchema = z.object({
  workOrderId: z.string().min(1),
  amountCents: z.coerce.number().int().min(1),
  method: z.enum(["pix", "cartao", "dinheiro", "boleto"]),
  dueDate: z.string().min(1),
});

/** Valores aceitos no deslocamento do orçamento (FormData/JSON). */
const booleanish = z.preprocess(
  (value) => (typeof value === "string" ? value === "true" || value === "on" || value === "1" : value),
  z.boolean(),
);

/** Aceita número, string vazia ("campo limpo") ou "12,5" e devolve número. */
function travelNumber(fallback: number) {
  return z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined
        ? fallback
        : typeof value === "string"
          ? Number(value.replace(",", "."))
          : value,
    z.number({ error: "Informe um número válido." }),
  );
}

export const quoteTravelSchema = z.object({
  originLabel: z
    .string()
    .trim()
    .max(120, "Máximo de 120 caracteres.")
    .nullish()
    .transform((value) => value ?? ""),
  destinationLabel: z
    .string()
    .trim()
    .max(120, "Máximo de 120 caracteres.")
    .nullish()
    .transform((value) => value ?? ""),
  distanceKm: travelNumber(0).refine(
    (value) => value >= 0 && value <= 10_000,
    "A distância deve ficar entre 0 e 10.000 km.",
  ),
  rateCentsPerKm: travelNumber(0).refine(
    (value) => Number.isInteger(value) && value >= 0 && value <= 100_000,
    "Informe o valor por km em centavos inteiros (máximo R$ 1.000,00).",
  ),
  roundTrip: booleanish.default(false),
});

export type QuoteTravelInput = z.infer<typeof quoteTravelSchema>;

export type CustomerInput = z.infer<typeof customerSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;

/** Formulário de pagamento: mesmo schema da entidade, com status opcional. */
export const paymentFormSchema = z.object({
  workOrderId: z.string().min(1, "Selecione a ordem de serviço."),
  amountCents: z.coerce.number().int().min(1, "Informe um valor maior que zero."),
  method: z.enum(["pix", "cartao", "dinheiro", "boleto"], { message: "Selecione a forma de pagamento." }),
  dueDate: z.string().min(1, "Informe a data de vencimento."),
  status: z.enum(["pendente", "pago"]).optional(),
});

/** Movimento de estoque via formulário. `ajuste` define o saldo (aceita 0). */
export const stockMovementFormSchema = z
  .object({
    stockItemId: z.string().min(1, "Selecione o item de estoque."),
    type: z.enum(["entrada", "saida", "ajuste"], { message: "Selecione o tipo do movimento." }),
    quantity: z.coerce.number().min(0, "Informe uma quantidade válida.").max(1_000_000),
    reason: z.string().trim().min(3, "Descreva o motivo do movimento.").max(200, "Máximo de 200 caracteres."),
  })
  .superRefine((value, ctx) => {
    if (value.type !== "ajuste" && value.quantity <= 0) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "Informe uma quantidade maior que zero." });
    }
    if (value.type === "ajuste" && value.quantity < 0) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "O saldo ajustado não pode ser negativo." });
    }
  });

export const equipmentSchema = z.object({
  customerId: z.string().min(1, "Selecione o cliente."),
  siteId: z.string().min(1, "Selecione o local de atendimento."),
  type: z.enum(["split_hi_wall", "split_piso_teto", "cassete", "janela", "multi_split", "portatil", "outro"]),
  brand: z.string().trim().min(1, "Informe a marca.").max(80),
  model: z.string().trim().min(1, "Informe o modelo.").max(120),
  serial: z.string().trim().max(120).optional(),
  btu: z.coerce.number().int().min(1000, "Informe a capacidade em BTUs.").max(200000),
  voltage: z.string().trim().max(20).optional(),
  environment: z.string().trim().max(120).optional(),
  indoorUnit: z.string().trim().max(120).optional(),
  outdoorUnit: z.string().trim().max(120).optional(),
  installedAt: z.string().trim().optional(),
  warrantyUntil: z.string().trim().optional(),
  status: z.enum(["ativo", "manutencao", "inativo"]).default("ativo"),
  tag: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const maintenanceContractSchema = z.object({
  customerId: z.string().min(1, "Selecione o cliente."),
  siteId: z.string().min(1, "Selecione o local."),
  frequency: z.enum(["mensal", "bimestral", "trimestral", "semestral", "anual"]),
  billingMode: z.enum(["mensal", "por_visita", "anual"]),
  startDate: z.string().min(1, "Informe o início."),
  endDate: z.string().trim().optional(),
  monthlyValueCents: z.coerce.number().int().min(0).default(0),
  perVisitValueCents: z.coerce.number().int().min(0).default(0),
  assigneeId: z.string().optional(),
  pmocEnabled: z.preprocess(
    (value) => (typeof value === "string" ? value === "on" || value === "true" || value === "1" : value),
    z.boolean(),
  ).default(false),
  technicalResponsibleName: z.string().trim().max(120).optional(),
  technicalResponsibleDocument: z.string().trim().max(60).optional(),
  artNumber: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(1000).optional(),
  equipmentIds: z.array(z.string()).min(1, "Selecione pelo menos um equipamento."),
});

export const checklistSchema = z.object({
  checklist: z.array(
    z.object({
      key: z.string().min(1),
      label: z.string().min(1),
      done: z.boolean(),
      note: z.string().trim().max(300).optional(),
      value: z.string().trim().max(60).optional(),
    }),
  ),
  measurements: z.record(z.string(), z.string().trim().max(60)).optional(),
});

export const tenantSettingsSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome da empresa."),
  document: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || isValidDocument(value), "Informe um CPF ou CNPJ válido."),
  phone: z
    .string()
    .trim()
    .refine((value) => isValidPhoneBR(value), "Informe o DDD e 9 dígitos."),
  email: z.email("Informe um e-mail válido."),
});

export const catalogItemSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome do serviço.").max(120, "Máximo de 120 caracteres."),
  category: z.enum(SERVICE_CATEGORIES),
  line: z.enum(["estofados", "climatizacao"]).optional(),
  basePriceCents: z.coerce.number().int().min(1, "Informe um valor maior que zero."),
  unit: z.string().trim().min(1, "Informe a unidade (peça, m², jogo...).").max(20),
  estimatedMinutes: z.coerce.number().int().min(1, "Informe a duração em minutos.").max(1440, "Máximo de 1440 minutos."),
});

export const inviteUserSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome do usuário."),
  email: z.email("Informe um e-mail válido."),
  role: z.enum(["owner", "manager", "attendant", "technician"]),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || isValidPhoneBR(value), "Informe o DDD e 9 dígitos."),
});
