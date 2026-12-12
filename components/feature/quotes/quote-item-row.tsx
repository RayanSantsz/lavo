"use client";

import { Copy, Minus, MoreVertical, Plus, Trash2 } from "lucide-react";
import type { z } from "zod";
import type { ServiceCategory } from "@/domain/entities";
import { SERVICE_CATEGORY_LABEL } from "@/domain/services";
import { quoteSchema } from "@/lib/schemas";
import { formatCurrencyInput } from "@/lib/masks";
import { formatBRL } from "@/lib/format";
import { cn } from "@/lib/cn";
import { IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import {
  Dropdown,
  DropdownCheckItem,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
} from "@/components/ui/dropdown";

export type QuoteFormInput = z.input<typeof quoteSchema>;
export type QuoteFormValues = z.output<typeof quoteSchema>;
export type QuoteItemFormInput = QuoteFormInput["items"][number];

export const QUOTE_CATEGORY_LABEL = SERVICE_CATEGORY_LABEL;

const CATEGORY_OPTIONS = (Object.keys(QUOTE_CATEGORY_LABEL) as ServiceCategory[]).map((value) => ({
  value,
  label: QUOTE_CATEGORY_LABEL[value],
}));

/** Campo de dinheiro compacto: mostra o valor em reais e edita em centavos. */
export function MoneyInput({
  valueCents,
  onValueChange,
  label,
  className,
  boxed = false,
  align = "right",
  id,
  autoFocus = false,
  onBlur,
}: {
  valueCents: number;
  onValueChange: (cents: number) => void;
  label: string;
  className?: string;
  boxed?: boolean;
  align?: "left" | "right";
  id?: string;
  autoFocus?: boolean;
  onBlur?: () => void;
}) {
  return (
    <span className="relative block">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-caption text-fg-muted"
      >
        R$
      </span>
      <input
        id={id}
        autoFocus={autoFocus}
        onBlur={onBlur}
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        value={formatCurrencyInput(valueCents)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, "");
          onValueChange(digits ? Number.parseInt(digits, 10) : 0);
        }}
        className={cn(
          "h-10 w-full rounded-field border bg-transparent pr-2 pl-7 text-body text-fg tabular transition-fast hover:border-border focus:border-accent focus:bg-surface focus:outline-2 focus:outline-accent",
          align === "left" ? "text-left" : "text-right",
          boxed ? "border-control-border" : "border-transparent",
          className,
        )}
      />
    </span>
  );
}

/**
 * Linha editável do orçamento.
 * Layout em wrap: a descrição mantém uma largura mínima confortável e o grupo
 * de controles desce inteiro quando não cabe ao lado — nada de texto espremido.
 */
export function QuoteItemRow({
  index,
  description,
  category,
  categories,
  quantity,
  unitPriceCents,
  subtotalCents,
  error,
  onPatch,
  onRemove,
  onDuplicate,
}: {
  index: number;
  description: string;
  category: ServiceCategory;
  categories?: ServiceCategory[];
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
  error?: string;
  onPatch: (patch: Partial<QuoteItemFormInput>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}) {
  const position = index + 1;
  const canDecrease = quantity > 1;
  const categoryOptions = categories
    ? CATEGORY_OPTIONS.filter((option) => categories.includes(option.value))
    : CATEGORY_OPTIONS;

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-48 basis-48 grow">
          <Input
            aria-label={`Serviço do item ${position}`}
            value={description}
            onChange={(event) => onPatch({ description: event.target.value })}
            placeholder="Descreva o serviço"
            className="h-10 border-transparent bg-transparent px-2 font-medium hover:border-border focus:bg-surface"
          />
          <p className="mt-0.5 px-2 text-caption text-fg-muted">{QUOTE_CATEGORY_LABEL[category]}</p>
          {error ? (
            <p role="alert" className="mt-1 px-2 text-caption font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <div className="ml-auto shrink-0 @min-[35rem]:order-last @min-[35rem]:ml-0">
          <Dropdown>
            <DropdownTrigger asChild>
              <IconButton label={`Ações do item ${position}`} size="sm" variant="ghost">
                <MoreVertical className="size-4" aria-hidden="true" />
              </IconButton>
            </DropdownTrigger>
            <DropdownContent align="end" className="w-60">
              <DropdownLabel>Categoria</DropdownLabel>
              {categoryOptions.map((option) => (
                <DropdownCheckItem
                  key={option.value}
                  checked={category === option.value}
                  onCheckedChange={() => onPatch({ category: option.value })}
                >
                  {option.label}
                </DropdownCheckItem>
              ))}
              <DropdownSeparator />
              <DropdownItem icon={<Copy />} onSelect={onDuplicate}>
                Duplicar item
              </DropdownItem>
              <DropdownItem icon={<Trash2 />} destructive onSelect={onRemove}>
                Remover item
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="inline-flex h-10 w-28 shrink-0 items-center overflow-hidden rounded-field border border-border bg-surface">
            <button
              type="button"
              onClick={() => onPatch({ quantity: Math.max(1, quantity - 1) })}
              disabled={!canDecrease}
              aria-label={`Diminuir quantidade do item ${position}`}
              className="flex size-10 shrink-0 items-center justify-center text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
            <input
              inputMode="numeric"
              aria-label={`Quantidade do item ${position}`}
              value={quantity}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
                onPatch({ quantity: digits ? Number.parseInt(digits, 10) : 1 });
              }}
              className="w-8 border-0 bg-transparent text-center text-body font-semibold text-fg tabular focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onPatch({ quantity: Math.min(999, quantity + 1) })}
              aria-label={`Aumentar quantidade do item ${position}`}
              className="flex size-10 shrink-0 items-center justify-center text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
            >
              <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div className="w-20 shrink-0 sm:w-24">
            <MoneyInput
              align="left"
              label={`Valor unitário do item ${position}`}
              valueCents={unitPriceCents}
              onValueChange={(cents) => onPatch({ unitPriceCents: cents })}
            />
          </div>

          <p className="flex w-20 shrink-0 items-baseline justify-end gap-2 @max-[35rem]:w-full @max-[35rem]:justify-between">
            <span className="text-caption text-fg-muted @min-[35rem]:hidden">Total</span>
            <span className="shrink-0 text-body font-semibold text-fg tabular">{formatBRL(subtotalCents)}</span>
          </p>
        </div>
      </div>
    </li>
  );
}
