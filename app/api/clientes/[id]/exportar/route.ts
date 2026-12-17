import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getCustomerExport } from "@/server/data/queries";
import { withRequestCache } from "@/server/db/request-cache";

export const dynamic = "force-dynamic";

/**
 * Exportação LGPD do titular (cliente do tenant): JSON com cadastro, locais,
 * orçamentos, ordens, pagamentos, agenda, metadados de foto e auditoria.
 * Requer `customers:write`; outra empresa recebe 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withRequestCache(() => handleExport(params));
}

async function handleExport(params: Promise<{ id: string }>) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }
  if (!can(user.role, "customers:write")) {
    return NextResponse.json(
      { error: "Você não tem permissão para exportar dados de clientes." },
      { status: 403 },
    );
  }

  const { id } = await params;
  if (!id || id.length > 128) {
    return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });
  }

  const payload = await getCustomerExport(user.tenantId, id);
  if (!payload) {
    return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });
  }

  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dados-cliente-${safeId}.json"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
