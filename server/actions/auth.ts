"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { mutateDbForTenant, readDbForTenant } from "@/server/db/store";
import { TenantSnapshotError } from "@/server/db/relational/writer";
import {
  EmailAlreadyExistsError,
  lookupLoginUser,
  signUpTenant,
  type LoginLookup,
} from "@/server/db/bootstrap";
import { createSession, destroySession, getSessionUser } from "@/server/auth/session";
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

/**
 * A função definer de login devolve só o necessário para autenticar. Nome e
 * e-mail vêm do snapshot do tenant (mesma transação de sessão), nunca de uma
 * leitura global.
 */
async function loadProfile(user: LoginLookup) {
  const db = await readDbForTenant(user.tenantId);
  return db.users.find((entry) => entry.id === user.id && entry.active) ?? null;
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

  const lookup = await lookupLoginUser(email);
  const user = lookup && lookup.active ? lookup : null;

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

  let profile;
  try {
    profile = await loadProfile(user);
  } catch (error) {
    if (error instanceof TenantSnapshotError) return { error: GENERIC_LOGIN_ERROR };
    throw error;
  }
  if (!profile) return { error: GENERIC_LOGIN_ERROR };

  await createSession({
    id: profile.id,
    tenantId: profile.tenantId,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    sessionVersion: profile.sessionVersion ?? 0,
  });
  redirect("/");
}

export async function demoSignInAction(): Promise<void> {
  // Em produção, demonstrar com senha conhecida é acesso, não conveniência.
  if (!demoLoginEnabled()) redirect("/entrar?erro=demo");

  const ip = await requestIp();
  if (!demoIpLimiter.check(`ip:${ip}`).allowed) redirect("/entrar?erro=demo");

  const lookup = await lookupLoginUser(DEMO_EMAIL);
  const user = lookup && lookup.active ? lookup : null;
  if (!user || !verifyPassword(DEMO_PASSWORD, user.passwordHash)) {
    redirect("/entrar?erro=demo");
  }
  let profile;
  try {
    profile = await loadProfile(user);
  } catch (error) {
    if (error instanceof TenantSnapshotError) redirect("/entrar?erro=demo");
    throw error;
  }
  if (!profile) redirect("/entrar?erro=demo");
  await createSession({
    id: profile.id,
    tenantId: profile.tenantId,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    sessionVersion: profile.sessionVersion ?? 0,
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
  const passwordHash = hashPassword(parsed.data.password);

  let signup;
  try {
    signup = await signUpTenant({
      company: parsed.data.company,
      phone: normalizePhoneE164(parsed.data.phone),
      name: parsed.data.name,
      email,
      passwordHash,
    });
  } catch (error) {
    if (error instanceof EmailAlreadyExistsError) {
      return { error: "Já existe uma conta com este e-mail. Tente entrar." };
    }
    console.error("[auth:signup]", error instanceof Error ? error.message : "erro desconhecido");
    return { error: "Não foi possível criar a conta agora. Tente novamente em instantes." };
  }

  await createSession({
    id: signup.userId,
    tenantId: signup.tenantId,
    name: parsed.data.name,
    email,
    role: "owner",
    sessionVersion: 0,
  });
  redirect("/onboarding");
}

export async function signOutAction(): Promise<void> {
  const user = await getSessionUser();
  if (user) {
    await mutateDbForTenant(user.tenantId, (db) => {
      const entry = db.users.find((candidate) => candidate.id === user.id);
      if (entry) entry.sessionVersion = (entry.sessionVersion ?? 0) + 1;
    });
  }
  await destroySession();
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
