import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getTenant } from "@/server/data/queries";
import { OnboardingForm } from "@/components/feature/onboarding/onboarding-form";

export const metadata: Metadata = { title: "Configurar operação" };

export default async function OnboardingPage() {
  const user = await requireUser();
  const tenant = await getTenant(user.tenantId);
  if (!tenant) redirect("/entrar");
  if (tenant.onboardingCompleted) redirect("/");

  return <OnboardingForm companyName={tenant.name} />;
}
