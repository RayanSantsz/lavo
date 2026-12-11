import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { SignUpForm } from "@/components/feature/auth/auth-forms";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage() {
  const user = await getSessionUser();
  if (user) redirect("/");
  return <SignUpForm />;
}
