"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Loader2, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";

const sizes = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
} as const;

export interface ModalProps {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof sizes;
  className?: string;
}

export function Modal({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
  className,
}: ModalProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-modal animate-fade-in bg-overlay backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed top-1/2 left-1/2 z-modal max-h-[88vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-modal border border-border bg-surface p-6 shadow-e3 animate-rise focus:outline-none",
            sizes[size],
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4">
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
                aria-label="Fechar"
                className="flex size-11 shrink-0 items-center justify-center rounded-pill text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg sm:size-9"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>
          {children ? <div className="mt-5">{children}</div> : null}
          {footer ? <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ConfirmDialog({
  trigger,
  title,
  description,
  children,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  destructive = false,
  requireReason = false,
  reasonLabel = "Motivo",
  loading = false,
  onConfirm,
}: {
  trigger?: ReactNode;
  title: string;
  description?: string;
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
  loading?: boolean;
  onConfirm?: (reason: string) => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const reasonMissing = requireReason && reason.trim().length < 4;

  async function handleConfirm() {
    if (reasonMissing) return;
    setPending(true);
    try {
      await onConfirm?.(reason.trim());
      setOpen(false);
      setReason("");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="text" onClick={() => setOpen(false)} disabled={pending || loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            onClick={handleConfirm}
            loading={pending || loading}
            disabled={reasonMissing}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {requireReason ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirm-reason" className="text-subtitle font-semibold text-fg">
            {reasonLabel}
          </label>
          <Textarea
            id="confirm-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Descreva o motivo do cancelamento."
            aria-describedby="confirm-reason-hint"
          />
          <p id="confirm-reason-hint" className="text-caption text-fg-muted">
            O motivo fica registrado no histórico da OS.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

export function LoadingOverlay({ label = "Salvando…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-6 text-body text-fg-soft" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}
