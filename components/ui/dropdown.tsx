"use client";

import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const Dropdown = DropdownMenuPrimitive.Root;
export const DropdownTrigger = DropdownMenuPrimitive.Trigger;
export const DropdownGroup = DropdownMenuPrimitive.Group;

export function DropdownContent({
  children,
  align = "end",
  className,
  sideOffset = 6,
}: {
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
  sideOffset?: number;
}) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-dropdown min-w-48 animate-rise rounded-card border border-border bg-surface p-1 shadow-e2",
          className,
        )}
      >
        {children}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownItem({
  children,
  icon,
  destructive = false,
  disabled,
  onSelect,
  className,
}: {
  children: ReactNode;
  icon?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onSelect?: (event: Event) => void;
  className?: string;
}) {
  return (
    <DropdownMenuPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-field px-3 text-body outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 sm:min-h-9",
        destructive ? "text-danger data-[highlighted]:bg-tone-danger" : "text-fg data-[highlighted]:bg-surface-hover",
        className,
      )}
    >
      {icon ? <span className="shrink-0 text-current [&_svg]:size-4" aria-hidden="true">{icon}</span> : null}
      <span className="flex-1">{children}</span>
    </DropdownMenuPrimitive.Item>
  );
}

export function DropdownLabel({ children }: { children: ReactNode }) {
  return (
    <DropdownMenuPrimitive.Label className="px-3 py-2 text-caption font-semibold tracking-[0.08em] text-fg-muted uppercase">
      {children}
    </DropdownMenuPrimitive.Label>
  );
}

export function DropdownSeparator() {
  return <DropdownMenuPrimitive.Separator className="my-1 h-px bg-border" />;
}

export function DropdownCheckItem({
  children,
  checked,
  onCheckedChange,
}: {
  children: ReactNode;
  checked: boolean;
  onCheckedChange: () => void;
}) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      checked={checked}
      onCheckedChange={onCheckedChange}
      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-field px-3 text-body text-fg outline-none data-[highlighted]:bg-surface-hover sm:min-h-9"
    >
      <span className="flex size-4 items-center justify-center">
        {checked ? <Check className="size-4 text-accent" aria-hidden="true" /> : null}
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  );
}
