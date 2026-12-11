"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { readDb, mutateDb } from "@/server/db/store";
import { createSession, destroySession } from "@/server/auth/session";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { demoLoginEnabled } from "@/server/auth/demo";
import { createRateLimiter, getClientIp } from "@/server/auth/rate-limit";
import { DEMO_EMAIL, DEMO_PASSWORD } from "@/server/db/seed";
import { recoverSchema, signInSchema, signUpSchema } from "@/lib/schemas";
import { normalizePhoneE164, isValidPhoneBR } from "@/lib/validators";

export interface AuthState {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

/**
 * Limites de autenticação. Por e-mail protege a conta; por IP protege o
 * processo contra varredura de muitos e-mails. São por instância — ver
 * `server/auth/rate-limit.ts` para a limitação conhecida em serverless.
 */
const loginEmailLimiter = createRateLimiter({ limit: 8, windowMs: 60_000 });
const loginIpLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const demoIpLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
const signUpIpLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
const recoverIpLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const recoverEmailLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });

/**
 * Hash descartável para igualar o custo quando o e-mail não existe.
 * Sem isso, a resposta "usuário inexistente" volta sem scrypt e o tempo
 * denuncia quais e-mails têm conta.
 */
const DUMMY_PASSWORD_HASH = hashPassword("lavo-timing-equalizer");

const RATE_LIMIT_MESSAGE = "Muitas tentativas. Aguarde um minuto e tente novamente.";
const GENERIC_LOGIN_ERROR = "E-mail ou senha incorretos. Verifique os dados e tente novamente.";
const GENERIC_RECOVERY_MESSAGE =
  "Se existir uma conta com este e-mail, enviaremos um link de recuperação em alguns minutos.";

async function requestIp(): Promise<string> {
  const store = await headers();
  return getClientIp(store);
}

export async function signInAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signInSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  // scrypt recebe a senha inteira; sem teto, um POST gigante vira CPU.
  if (parsed.data.password.length > 200) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  const email = parsed.data.email.toLowerCase();
  const ip = await requestIp();

  if (!loginIpLimiter.check(`ip:${ip}`).allowed || !loginEmailLimiter.check(`email:${email}`).allowed) {
    return { error: RATE_LIMIT_MESSAGE };
  }

  const db = await readDb();
  const user = db.users.find((entry) => entry.email.toLowerCase() === email && entry.active);

  let passwordOk = false;
  if (user) {
    passwordOk = verifyPassword(parsed.data.password, user.passwordHash);
  } else {
    // Custo equivalente ao de uma verificação real.
    verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH);
  }

  if (!user || !passwordOk) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  // Em produção, conta com a senha pública do seed não entra sem liberação
  // explícita. Fecha o acesso conhecido mesmo que o seed tenha sido importado.
  if (process.env.NODE_ENV === "production" && !demoLoginEnabled() && verifyPassword(DEMO_PASSWORD, user.passwordHash)) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  await createSession({
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
  });
  redirect("/");
}

export async function demoSignInAction(): Promise<void> {
  // Em produção, demonstrar com senha conhecida é acesso, não conveniência.
  if (!demoLoginEnabled()) redirect("/entrar?erro=demo");

  const ip = await requestIp();
  if (!demoIpLimiter.check(`ip:${ip}`).allowed) redirect("/entrar?erro=demo");

  const db = await readDb();
  const user = db.users.find((entry) => entry.email === DEMO_EMAIL && entry.active);
  if (!user || !verifyPassword(DEMO_PASSWORD, user.passwordHash)) {
    redirect("/entrar?erro=demo");
  }
  await createSession({
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
  });
  redirect("/");
}

export async function signUpAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const ip = await requestIp();
  if (!signUpIpLimiter.check(`ip:${ip}`).allowed) {
    return { error: "Muitas tentativas de cadastro. Aguarde alguns minutos e tente novamente." };
  }

  const parsed = signUpSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    company: String(formData.get("company") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    password: String(formData.get("password") ?? ""),
    // Só o valor real do checkbox conta. Qualquer string não vazia não é aceite.
    consent: formData.get("consent") === "on" ? "on" : undefined,
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  if (parsed.data.password.length > 200) {
    return { fieldErrors: { password: ["A senha deve ter no máximo 200 caracteres."] } };
  }

  if (!isValidPhoneBR(parsed.data.phone)) {
    return { fieldErrors: { phone: ["Informe o DDD e 9 dígitos."] } };
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await readDb();
  if (existing.users.some((entry) => entry.email.toLowerCase() === email)) {
    return { error: "Já existe uma conta com este e-mail. Tente entrar." };
  }

  const tenantId = `tnt_${randomUUID()}`;
  const userId = `usr_${randomUUID()}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(parsed.data.password);

  await mutateDb((db) => {
    db.tenants.push({
      id: tenantId,
      name: parsed.data.company,
      document: "",
      phone: normalizePhoneE164(parsed.data.phone),
      email,
      plan: "essencial",
      createdAt: now,
    });
    db.users.push({
      id: userId,
      tenantId,
      name: parsed.data.name,
      email,
      phone: normalizePhoneE164(parsed.data.phone),
      role: "owner",
      passwordHash,
      active: true,
      createdAt: now,
    });
    db.subscriptions.push({
      id: `sub_${randomUUID()}`,
      tenantId,
      plan: "essencial",
      status: "trial",
      cycleStart: now,
      cycleEnd: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      provider: "manual",
      invoices: [],
    });
    const catalog = [
      ["Higienização de sofá 2 lugares", "lavagem", 18000, "peça", 90],
      ["Higienização de sofá 3 lugares", "lavagem", 24000, "peça", 120],
      ["Higienização de poltrona", "lavagem", 12000, "peça", 60],
      ["Higienização de colchão casal", "lavagem", 22000, "peça", 90],
      ["Impermeabilização de sofá", "impermeabilizacao", 9000, "peça", 40],
      ["Reforma de espuma", "reforma", 45000, "peça", 240],
    ] as const;
    for (const [name, category, price, unit, minutes] of catalog) {
      db.catalog.push({
        id: `svc_${randomUUID()}`,
        tenantId,
        name,
        category,
        basePriceCents: price,
        unit,
        estimatedMinutes: minutes,
        active: true,
        createdAt: now,
      });
    }
    db.auditLogs.push({
      id: randomUUID(),
      tenantId,
      actorId: userId,
      action: "tenant.created",
      entity: "Tenant",
      entityId: tenantId,
      after: { company: parsed.data.company, consent: true },
      createdAt: now,
    });
  });

  await createSession({
    id: userId,
    tenantId,
    name: parsed.data.name,
    email,
    role: "owner",
  });
  redirect("/");
}

export async function signOutAction(): Promise<void> {
  await destroySession();
  redirect("/entrar");
}

export async function recoverAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = recoverSchema.safeParse({ email: String(formData.get("email") ?? "") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const ip = await requestIp();
  const email = parsed.data.email.toLowerCase();
  const ipAllowed = recoverIpLimiter.check(`ip:${ip}`).allowed;
  const emailAllowed = recoverEmailLimiter.check(`email:${email}`).allowed;

  if (!ipAllowed || !emailAllowed) {
    return { error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." };
  }

  // Mensagem idêntica exista ou não a conta: nada de enumeração de e-mails.
  return { message: GENERIC_RECOVERY_MESSAGE };
}
