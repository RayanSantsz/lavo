import { NextResponse } from "next/server";
import { getDbProvider, readDb, resetDb } from "@/server/db/store";

/**
 * Apenas desenvolvimento local com provider file: recria o fixture sintético.
 * Nunca atua em Postgres/Supabase/relacional. Exige NODE_ENV=development e
 * respeita LAVO_ALLOW_DEV_RESET=0.
 */
export async function POST() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.LAVO_ALLOW_DEV_RESET === "0" ||
    getDbProvider() !== "file"
  ) {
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
