import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { SignInForm } from "@/components/feature/auth/auth-forms";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage() {
  const user = await getSessionUser();
  if (user) redirect("/");
  return <SignInForm />;
}
