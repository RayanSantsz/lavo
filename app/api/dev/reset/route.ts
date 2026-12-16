import { NextResponse } from "next/server";
import { getDbProvider, readDb, resetDb } from "@/server/db/store";

/**
 * Apenas desenvolvimento: recria o seed de demonstração.
 * Exige NODE_ENV=development (não basta "não produção"): preview/staging com
 * NODE_ENV=test ou variável trocada não pode apagar dados por POST anônimo.
 */
export async function POST() {
  if (process.env.NODE_ENV !== "development" || process.env.LAVO_ALLOW_DEV_RESET === "0") {
    return NextResponse.json({ error: "Indisponível neste ambiente." }, { status: 404 });
  }
  // Reset apaga o documento global; no relacional a fonte é por tenant e não
  // existe caminho de reset pela aplicação.
  if (getDbProvider() === "relational") {
    return NextResponse.json({ error: "Indisponível neste ambiente." }, { status: 404 });
  }
  await resetDb();
  const db = await readDb();
  return NextResponse.json(
    {
      ok: true,
      tenants: db.tenants.length,
      workOrders: db.workOrders.length,
      expenses: db.expenses.length,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
