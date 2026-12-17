import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <header className="border-b border-border bg-surface/80">
        <div className="mx-auto flex h-16 w-full max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/site" aria-label="Lavô — início">
            <Logo compact />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/entrar"
              className="inline-flex min-h-9 items-center rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
            >
              Entrar
            </Link>
          </div>
        </div>
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        {children}
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-caption text-fg-muted sm:px-6">
          <span>© {new Date().getFullYear()} Lavô</span>
          <nav aria-label="Documentos legais" className="flex gap-4">
            <Link className="rounded-xs hover:text-fg" href="/termos">
              Termos de uso
            </Link>
            <Link className="rounded-xs hover:text-fg" href="/privacidade">
              Privacidade
            </Link>
            <Link className="rounded-xs hover:text-fg" href="/ajuda">
              Ajuda
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
