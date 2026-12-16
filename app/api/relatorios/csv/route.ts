import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { withDb } from "@/server/data/queries";
import { STATUS_CONFIG } from "@/domain/work-order/status";
import { workOrderNumberLabel } from "@/domain/quote";
import { dateKey, formatDate } from "@/lib/format";
import { withRequestCache } from "@/server/db/request-cache";

export const dynamic = "force-dynamic";

const HEADER = ["OS", "Cliente", "Status", "Total (R$)", "Prazo", "Pago (R$)"];

function money(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Célula segura para planilha: escapa separador/aspas e neutraliza fórmulas
 * (CSV injection) prefixando com apóstrofo quando o valor começa com = + - @.
 */
function cell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export async function GET() {
  return withRequestCache(() => handleCsv());
}

async function handleCsv() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }
  if (!can(user.role, "reports:read")) {
    return NextResponse.json({ error: "Você não tem permissão para exportar relatórios." }, { status: 403 });
  }

  const tenantId = user.tenantId;
  const lines = await withDb(tenantId, (db) => {
    const orders = db.workOrders
      .filter((order) => order.tenantId === tenantId)
      .sort((a, b) => a.number - b.number);

    const rows = orders.map((order) => {
      const customer = db.customers.find(
        (entry) => entry.tenantId === tenantId && entry.id === order.customerId,
      );
      const paidCents = db.payments
        .filter(
          (payment) =>
            payment.tenantId === tenantId && payment.workOrderId === order.id && payment.status === "pago",
        )
        .reduce((sum, payment) => sum + payment.amountCents, 0);

      return [
        workOrderNumberLabel(order.number),
        customer?.name ?? "Cliente removido",
        STATUS_CONFIG[order.status].label,
        money(order.totalCents),
        formatDate(order.deadline),
        money(paidCents),
      ].map(cell);
    });

    return [HEADER.map(cell).join(";"), ...rows.map((row) => row.join(";"))].join("\r\n");
  });

  const body = `\uFEFF${lines}\r\n`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="relatorio-os-${dateKey()}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
