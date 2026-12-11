"use client";

import { Moon, Sun } from "lucide-react";
import { useTransition } from "react";
import { cn } from "@/lib/cn";
import { setThemeAction } from "@/server/actions/theme";

export function ThemeToggle({ className }: { className?: string }) {
  const [, startTransition] = useTransition();

  function toggle() {
    const root = document.documentElement;
    const current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("lavo-theme", next);
    } catch {
      /* armazenamento indisponível */
    }
    startTransition(async () => {
      await setThemeAction(next);
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Alternar tema claro e escuro"
      title="Alternar tema claro e escuro"
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-pill text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg",
        className,
      )}
    >
      <Moon className="size-5 dark:hidden" strokeWidth={1.8} aria-hidden="true" />
      <Sun className="hidden size-5 dark:block" strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
