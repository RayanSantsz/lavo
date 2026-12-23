"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { setThemeAction } from "@/server/actions/theme";

const THEME_KEY = "lavo:tema";

export function ThemeToggle({ className }: { className?: string }) {
  const [, startTransition] = useTransition();
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
  }, []);

  function toggle() {
    const root = document.documentElement;
    const current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    setTheme(next);
    setTick((value) => value + 1);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* armazenamento indisponível */
    }
    startTransition(async () => {
      await setThemeAction(next);
    });
  }

  const action = theme === "dark" ? "Usar tema claro" : "Usar tema escuro";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={action}
      title={action}
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-pill text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg",
        className,
      )}
    >
      <span key={tick} className="lv-theme-icon">
        <Moon className="size-5 dark:hidden" strokeWidth={1.8} aria-hidden="true" />
        <Sun className="hidden size-5 dark:block" strokeWidth={1.8} aria-hidden="true" />
      </span>
    </button>
  );
}
