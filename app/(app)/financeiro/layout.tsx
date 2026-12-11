import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";

/** Autorização server-side da rota, não só esconder o link no menu. */
export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!can(user.role, "finance:read")) notFound();
  return children;
}
