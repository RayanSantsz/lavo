import Link from "next/link";
import { CalendarDays, Home, SearchX } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { LinkButton } from "@/components/ui/link-button";

export default function NotFound() {
  return (
    <main id="conteudo" className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 py-16 text-center">
      <Logo />
      <span className="mt-10 flex size-14 items-center justify-center rounded-card bg-accent-soft text-accent">
        <SearchX className="size-7" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <p className="label-eyebrow mt-5">Erro 404</p>
      <h1 className="mt-1 text-display font-extrabold tracking-[-0.03em] text-fg">Página não encontrada</h1>
      <p className="mt-2 max-w-md text-body text-fg-soft">
        O endereço pode ter mudado ou o link está incompleto. Volte ao painel para continuar de onde parou.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <LinkButton href="/" icon={<Home className="size-4" aria-hidden="true" />}>
          Ir para o início
        </LinkButton>
        <LinkButton href="/agenda" variant="secondary" icon={<CalendarDays className="size-4" aria-hidden="true" />}>
          Abrir agenda
        </LinkButton>
      </div>
      <Link href="/ajuda" className="mt-6 rounded-xs text-caption font-semibold text-accent hover:underline">
        Precisa de ajuda?
      </Link>
    </main>
  );
}
