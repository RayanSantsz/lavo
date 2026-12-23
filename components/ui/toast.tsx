"use client";

import { AlertTriangle, Info, Sparkles, X, XCircle } from "lucide-react";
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
  success: Sparkles,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
} as const;

const toneIconStyles: Record<ToastTone, string> = {
  success: "text-success bg-tone-success",
  error: "text-danger bg-tone-danger",
  info: "text-info bg-tone-info",
  warning: "text-warning bg-tone-warning",
};

const toneBarStyles: Record<ToastTone, string> = {
  success: "text-success",
  error: "text-danger",
  info: "text-info",
  warning: "text-warning",
};

const toastToneClass: Record<ToastTone, string> = {
  success: "lv-toast--success",
  error: "",
  info: "",
  warning: "",
};

const MAX_TOASTS = 3;
const DEFAULT_DURATION = 5000;

interface TimerState {
  handle?: number;
  remaining: number;
  startedAt: number;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, TimerState>());

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer?.handle) window.clearTimeout(timer.handle);
    timers.current.delete(id);
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const schedule = useCallback(
    (id: string, duration: number) => {
      const state = timers.current.get(id) ?? { remaining: duration, startedAt: Date.now() };
      state.remaining = duration;
      state.startedAt = Date.now();
      state.handle = window.setTimeout(() => dismiss(id), duration);
      timers.current.set(id, state);
    },
    [dismiss],
  );

  const pause = useCallback((id: string) => {
    const state = timers.current.get(id);
    if (!state?.handle) return;
    window.clearTimeout(state.handle);
    state.handle = undefined;
    state.remaining = Math.max(0, state.remaining - (Date.now() - state.startedAt));
  }, []);

  const resume = useCallback(
    (id: string) => {
      const state = timers.current.get(id);
      if (!state || state.handle) return;
      state.startedAt = Date.now();
      state.handle = window.setTimeout(() => dismiss(id), state.remaining);
    },
    [dismiss],
  );

  const toast = useCallback<ToastContextValue["toast"]>(
    ({ title, description, tone = "success", duration = DEFAULT_DURATION }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((current) => [...current, { id, title, description, tone, duration }].slice(-MAX_TOASTS));
      // Erro só some no botão Fechar; os demais têm temporizador pausável.
      if (tone !== "error") schedule(id, duration);
    },
    [schedule],
  );

  useEffect(() => {
    const handles = timers.current;
    return () => {
      handles.forEach((state) => {
        if (state.handle) window.clearTimeout(state.handle);
      });
      handles.clear();
    };
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <section className="lv-toasts" aria-label="Notificações" aria-live="polite">
        {toasts.map((item) => {
          const Icon = toneIcon[item.tone];
          return (
            <div
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
              className={cn(
                "lv-toast grid grid-cols-[auto_1fr_auto] items-start gap-3 rounded-card border border-border bg-surface p-4 shadow-e2",
                toastToneClass[item.tone],
              )}
              onMouseEnter={() => pause(item.id)}
              onMouseLeave={() => resume(item.id)}
              onFocus={() => pause(item.id)}
              onBlur={() => resume(item.id)}
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-pill",
                  toneIconStyles[item.tone],
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-body font-bold text-fg">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 text-caption text-fg-soft">{item.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Fechar notificação"
                className="-mt-1 flex size-7 shrink-0 items-center justify-center rounded-xs text-fg-muted transition-fast hover:bg-surface-sunken hover:text-fg"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
              {item.tone !== "error" ? (
                <span
                  aria-hidden="true"
                  className={cn("lv-toast__bar", toneBarStyles[item.tone])}
                  style={{ animationDuration: `${item.duration}ms` }}
                />
              ) : null}
            </div>
          );
        })}
      </section>
    </ToastContext.Provider>
  );
}
