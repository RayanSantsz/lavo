"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Drawer({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  side = "right",
  className,
}: {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  side?: "right" | "left";
  className?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-drawer animate-fade-in bg-overlay backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "lv-drawer fixed inset-y-0 z-drawer flex w-full flex-col border-border bg-surface shadow-e3 focus:outline-none sm:w-[380px] sm:max-w-[92vw]",
            side === "right" ? "lv-drawer--right right-0 border-l sm:rounded-l-modal" : "lv-drawer--left left-0 border-r sm:rounded-r-modal",
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border p-4 sm:p-6">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-title font-bold text-fg">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-body text-fg-soft">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Fechar painel"
                className="flex size-11 shrink-0 items-center justify-center rounded-pill text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
          {footer ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4 [&>*]:flex-1 [&>*]:basis-36 sm:[&>*]:flex-none">
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
