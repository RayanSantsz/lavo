import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { createRateLimiter } from "@/server/auth/rate-limit";
import { onlyDigits } from "@/lib/masks";

const cache = new Map<string, { data: unknown; expiresAt: number }>();
const MAX_CACHE_ENTRIES = 5_000;
const cepLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

function cacheSet(cep: string, data: unknown, expiresAt: number) {
  if (!cache.has(cep) && cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(cep, { data, expiresAt });
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!cepLimiter.check(`cep:${user.id}`).allowed) {
    return NextResponse.json(
      { error: "Muitas consultas de CEP. Aguarde um minuto." },
      { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  const cep = onlyDigits(url.searchParams.get("cep") ?? "");
  if (cep.length !== 8) {
    return NextResponse.json({ error: "Informe um CEP com 8 dígitos." }, { status: 400 });
  }

  const cached = cache.get(cep);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data, { headers: { "Cache-Control": "private, max-age=3600" } });
  }

  try {
    const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
      signal: AbortSignal.timeout(4000),
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const data = (await response.json()) as Record<string, string> & { erro?: boolean | string };
      if (!data.erro && data.logradouro) {
        const payload = {
          cep,
          street: data.logradouro ?? "",
          district: data.bairro ?? "",
          city: data.localidade ?? "",
          state: data.uf ?? "",
          source: "viacep",
        };
        cacheSet(cep, payload, Date.now() + 86_400_000);
        return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=3600" } });
      }
    }
  } catch {
    /* tenta o fallback */
  }

  try {
    const response = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`, {
      signal: AbortSignal.timeout(4000),
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const data = (await response.json()) as {
        street?: string;
        neighborhood?: string;
        city?: string;
        state?: string;
      };
      const payload = {
        cep,
        street: data.street ?? "",
        district: data.neighborhood ?? "",
        city: data.city ?? "",
        state: data.state ?? "",
        source: "brasilapi",
      };
      cacheSet(cep, payload, Date.now() + 86_400_000);
      return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=3600" } });
    }
  } catch {
    /* sem conexão */
  }

  return NextResponse.json(
    { error: "Não encontramos este CEP. Preencha o endereço manualmente." },
    { status: 404 },
  );
}
