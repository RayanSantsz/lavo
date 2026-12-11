import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { RecoverForm } from "@/components/feature/auth/auth-forms";

export const metadata: Metadata = { title: "Recuperar senha" };

export default async function RecoverPage() {
  const user = await getSessionUser();
  if (user) redirect("/");
  return <RecoverForm />;
}
