"use client";

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

type ToastTone = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  duration: number;
}

interface ToastContextValue {
  toast: (input: { title: string; description?: string; tone?: ToastTone; duration?: number }) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast precisa estar dentro de ToastProvider.");
  return context;
}

const toneIcon = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
} as const;

const toneStyles: Record<ToastTone, string> = {
  success: "text-success bg-tone-success",
  error: "text-danger bg-tone-danger",
  info: "text-info bg-tone-info",
  warning: "text-warning bg-tone-warning",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    const handle = timers.current.get(id);
    if (handle) window.clearTimeout(handle);
    timers.current.delete(id);
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback<ToastContextValue["toast"]>(
    ({ title, description, tone = "success", duration = 5000 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((current) => [...current.slice(-2), { id, title, description, tone, duration }]);
      const handle = window.setTimeout(() => dismiss(id), duration);
      timers.current.set(id, handle);
    },
    [dismiss],
  );

  useEffect(() => {
    const handles = timers.current;
    return () => {
      handles.forEach((handle) => window.clearTimeout(handle));
      handles.clear();
    };
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <section
        aria-label="Notificações"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-toast flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
      >
        {toasts.map((item) => {
          const Icon = toneIcon[item.tone];
          return (
            <div
              key={item.id}
              role="status"
              aria-live="polite"
              className="pointer-events-auto w-full max-w-sm animate-toast-in rounded-modal border border-border bg-surface p-4 shadow-e2"
              onMouseEnter={() => {
                const handle = timers.current.get(item.id);
                if (handle) window.clearTimeout(handle);
              }}
              onMouseLeave={() => {
                const handle = window.setTimeout(() => dismiss(item.id), 2000);
                timers.current.set(item.id, handle);
              }}
              onFocus={() => {
                const handle = timers.current.get(item.id);
                if (handle) window.clearTimeout(handle);
              }}
              onBlur={() => {
                const handle = window.setTimeout(() => dismiss(item.id), 2000);
                timers.current.set(item.id, handle);
              }}
            >
              <div className="flex items-start gap-3">
                <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-pill", toneStyles[item.tone])}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-body font-bold text-fg">{item.title}</p>
                  {item.description ? <p className="mt-0.5 text-caption text-fg-soft">{item.description}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Fechar notificação"
                  className="-mt-1 flex size-8 shrink-0 items-center justify-center rounded-pill text-fg-muted transition-fast hover:bg-surface-hover hover:text-fg"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </ToastContext.Provider>
  );
}
