import Link from "next/link";
import { CalendarDays, Home, SearchX } from "lucide-react";
import { LinkButton } from "@/components/ui/link-button";

/**
 * 404 dentro da área autenticada. O layout do grupo já entrega o `<main>` e a
 * navegação; aqui não repetimos o landmark para não duplicar `id="conteudo"`.
 */
export default function AppNotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex size-14 items-center justify-center rounded-card bg-accent-soft text-accent">
        <SearchX className="size-7" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <p className="label-eyebrow mt-5">Erro 404</p>
      <h1 className="mt-1 text-title font-extrabold tracking-[-0.03em] text-fg">Registro não encontrado</h1>
      <p className="mt-2 max-w-md text-body text-fg-soft">
        Este cliente, orçamento ou ordem pode ter sido excluído, ou o link está incompleto. Volte ao painel para
        continuar de onde parou.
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
    </div>
  );
}
