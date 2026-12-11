import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { createRateLimiter } from "@/server/auth/rate-limit";
import { isValidCnpj } from "@/lib/validators";
import { onlyDigits } from "@/lib/masks";

const cnpjLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!cnpjLimiter.check(`cnpj:${user.id}`).allowed) {
    return NextResponse.json(
      { error: "Muitas consultas de CNPJ. Aguarde um minuto." },
      { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  const cnpj = onlyDigits(url.searchParams.get("cnpj") ?? "");
  if (!isValidCnpj(cnpj)) {
    return NextResponse.json({ error: "Informe um CNPJ válido." }, { status: 400 });
  }

  try {
    const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return NextResponse.json({ error: "Não foi possível consultar o CNPJ agora." }, { status: 502 });
    }
    const data = (await response.json()) as {
      razao_social?: string;
      nome_fantasia?: string;
      cep?: string;
      logradouro?: string;
      numero?: string;
      complemento?: string;
      bairro?: string;
      municipio?: string;
      uf?: string;
      ddd_telefone_1?: string;
      email?: string;
    };
    return NextResponse.json({
      name: data.nome_fantasia || data.razao_social || "",
      legalName: data.razao_social ?? "",
      cep: onlyDigits(data.cep ?? ""),
      street: data.logradouro ?? "",
      number: data.numero ?? "",
      complement: data.complemento ?? "",
      district: data.bairro ?? "",
      city: data.municipio ?? "",
      state: data.uf ?? "",
      phone: data.ddd_telefone_1 ?? "",
      email: data.email ?? "",
    });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar o CNPJ agora." }, { status: 502 });
  }
}
