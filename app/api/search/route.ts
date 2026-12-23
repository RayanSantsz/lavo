import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { can, orderReadScope } from "@/domain/permissions";
import { createRateLimiter } from "@/server/auth/rate-limit";
import { listCustomers, listQuotes, listWorkOrders } from "@/server/data/queries";
import { withRequestCache } from "@/server/db/request-cache";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const searchLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

export async function GET(request: Request) {
  return withRequestCache(() => handleSearch(request));
}

async function handleSearch(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Não autenticado" }, { status: 401, headers: NO_STORE });

  if (!searchLimiter.check(`search:${user.id}`).allowed) {
    return NextResponse.json(
      { error: "Muitas buscas. Aguarde um minuto." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } },
    );
  }

  const url = new URL(request.url);
  // Busca é autocomplete: não precisa de 10 mil caracteres. Limita custo e log.
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) {
    return NextResponse.json({ customers: [], quotes: [], orders: [] }, { headers: NO_STORE });
  }

  const scope = orderReadScope(user.role, user.id);
  const [customers, quotes, orders] = await Promise.all([
    listCustomers(user.tenantId, { q }, scope),
    listQuotes(user.tenantId, { q }, scope),
    listWorkOrders(user.tenantId, { q, assigneeId: scope.assigneeId }),
  ]);

  return NextResponse.json(
    {
      customers: customers.items.slice(0, 4).map((customer) => ({
        id: customer.id,
        label: customer.name,
        sublabel: `${customer.phone}${customer.city ? ` · ${customer.city}` : ""}`,
        href: `/clientes/${customer.id}`,
      })),
      quotes: quotes.items.slice(0, 4).map((quote) => ({
        id: quote.id,
        label: `ORC-${String(quote.number).padStart(4, "0")} · ${quote.customerName}`,
        sublabel: quote.status,
        href: `/orcamentos/${quote.id}`,
      })),
      orders: orders.items.slice(0, 4).map((order) => ({
        id: order.id,
        label: `OS-${String(order.number).padStart(4, "0")} · ${order.customerName}`,
        sublabel: order.piecesLabel,
        href: `/ordens/${order.id}`,
      })),
    },
    { headers: NO_STORE },
  );
}
