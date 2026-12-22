import { z } from "zod";

/** Validação pura das credenciais de acesso (domain não conhece React nem Supabase). */
export const credenciaisSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Informe um e-mail válido.")),
  senha: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
});

export type Credenciais = z.infer<typeof credenciaisSchema>;

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Só aceita caminho interno como destino após o login (evita open redirect). */
export function destinoSeguro(alvo: string | null | undefined): string {
  if (!alvo || !alvo.startsWith("/") || alvo.startsWith("//") || alvo.includes("\\")) return "/";
  return alvo;
}
