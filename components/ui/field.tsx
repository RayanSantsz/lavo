"use client";

import { AlertCircle, Check, Lock } from "lucide-react";
import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatCep, formatCurrencyInput, formatDocument, formatPhoneBR } from "@/lib/masks";

export type Mask = "phone" | "cep" | "document" | "currency";

const inputBase =
  "w-full rounded-field border border-control-border bg-surface px-3 text-body text-fg transition-fast placeholder:text-fg-muted hover:border-border-strong focus:border-accent focus:outline-2 focus:outline-accent focus:outline-offset-0 disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-fg-muted read-only:bg-surface-sunken read-only:text-fg-soft";

export function inputClasses({ invalid, valid, className }: { invalid?: boolean; valid?: boolean; className?: string } = {}) {
  return cn(
    inputBase,
    "min-h-11 py-2",
    invalid && "border-danger focus:border-danger focus:outline-danger",
    valid && "border-success focus:border-success focus:outline-success",
    className,
  );
}

function applyMask(value: string, mask?: Mask) {
  if (!mask) return value;
  if (mask === "phone") return formatPhoneBR(value);
  if (mask === "cep") return formatCep(value);
  if (mask === "document") return formatDocument(value);
  return value;
}

export interface InputProps extends ComponentPropsWithRef<"input"> {
  invalid?: boolean;
  valid?: boolean;
  mask?: Mask;
  startIcon?: ReactNode;
  endAdornment?: ReactNode;
}

export function Input({
  className,
  invalid,
  valid,
  mask,
  startIcon,
  endAdornment,
  onChange,
  ref,
  ...props
}: InputProps) {
  const handleChange: NonNullable<InputProps["onChange"]> = (event) => {
    if (mask) {
      const target = event.currentTarget;
      const formatted = applyMask(target.value, mask);
      if (target.value !== formatted) {
        const atEnd = target.selectionStart === target.value.length;
        target.value = formatted;
        if (atEnd) target.setSelectionRange(formatted.length, formatted.length);
      }
    }
    onChange?.(event);
  };

  return (
    <span className="relative block">
      {startIcon ? (
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-muted" aria-hidden="true">
          {startIcon}
        </span>
      ) : null}
      <input
        ref={ref}
        className={cn(inputClasses({ invalid, valid, className }), startIcon && "pl-10", endAdornment && "pr-10")}
        aria-invalid={invalid || undefined}
        onChange={handleChange}
        {...props}
      />
      {endAdornment ? (
        <span className="absolute top-1/2 right-3 -translate-y-1/2 text-fg-muted">{endAdornment}</span>
      ) : null}
    </span>
  );
}

export function Textarea({
  className,
  invalid,
  ref,
  ...props
}: ComponentPropsWithRef<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(inputBase, "min-h-24 resize-y py-2.5", invalid && "border-danger focus:border-danger focus:outline-danger", className)}
      {...props}
    />
  );
}

export function Select({ className, invalid, ref, children, ...props }: ComponentPropsWithRef<"select"> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          inputBase,
          "h-11 cursor-pointer appearance-none py-2 pr-9",
          invalid && "border-danger focus:border-danger focus:outline-danger",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-fg-soft"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

interface FieldShellProps {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  success?: string;
  required?: boolean;
  optional?: boolean;
  labelAction?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function FieldShell({
  id,
  label,
  hint,
  error,
  success,
  required,
  optional,
  labelAction,
  children,
  className,
}: FieldShellProps) {
  const hintId = `${id}-hint`;
  const messageId = `${id}-message`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-subtitle font-semibold text-fg">
          {label}
          {required ? (
            <span className="ml-1 text-danger" aria-hidden="true">
              *
            </span>
          ) : null}
          {optional ? <span className="ml-1 text-caption font-normal text-fg-muted">(opcional)</span> : null}
        </label>
        {labelAction}
      </div>
      {children}
      <p id={hintId} className={cn("text-caption text-fg-muted", !hint && "sr-only")}>
        {hint ?? `${label}${required ? ", obrigatório" : ""}`}
      </p>
      {error ? (
        <p id={messageId} className="flex items-start gap-1 text-caption font-medium text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : success ? (
        <p id={messageId} className="flex items-start gap-1 text-caption font-medium text-success">
          <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {success}
        </p>
      ) : null}
    </div>
  );
}

export interface TextFieldProps extends Omit<ComponentPropsWithRef<"input">, "id"> {
  label: string;
  id?: string;
  hint?: ReactNode;
  error?: string;
  success?: string;
  optional?: boolean;
  mask?: Mask;
  startIcon?: ReactNode;
  endAdornment?: ReactNode;
  labelAction?: ReactNode;
  containerClassName?: string;
}

export function TextField({
  label,
  id,
  hint,
  error,
  success,
  optional,
  required,
  mask,
  labelAction,
  containerClassName,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = error || success ? `${fieldId}-message` : hint ? `${fieldId}-hint` : undefined;
  return (
    <FieldShell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      success={success}
      required={required}
      optional={optional}
      labelAction={labelAction}
      className={containerClassName}
    >
      <Input
        id={fieldId}
        invalid={Boolean(error)}
        valid={Boolean(success) && !error}
        required={required}
        aria-describedby={describedBy}
        mask={mask}
        {...props}
      />
    </FieldShell>
  );
}

export interface CurrencyFieldProps {
  id?: string;
  label: string;
  valueCents: number;
  onValueChange: (cents: number) => void;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  required?: boolean;
  name?: string;
  disabled?: boolean;
}

export function CurrencyField({ id, label, valueCents, onValueChange, error, hint, optional, required, name, disabled }: CurrencyFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <FieldShell id={fieldId} label={label} error={error} hint={hint} optional={optional} required={required}>
      <span className="relative block">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-body text-fg-soft" aria-hidden="true">
          R$
        </span>
        <input
          id={fieldId}
          name={name}
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          value={formatCurrencyInput(valueCents)}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "");
            onValueChange(digits ? Number.parseInt(digits, 10) : 0);
          }}
          className={cn(inputClasses({ invalid: Boolean(error) }), "pl-9 tabular")}
        />
      </span>
    </FieldShell>
  );
}

export function ReadOnlyField({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-subtitle font-semibold text-fg">{label}</span>
      <div className="flex min-h-11 items-center gap-2 rounded-field border border-control-border bg-surface-sunken px-3 text-body text-fg-soft">
        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
        {value}
      </div>
      {hint ? <p className="text-caption text-fg-muted">{hint}</p> : null}
    </div>
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: ComponentPropsWithRef<"input"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <input
        type="checkbox"
        id={id}
        className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-xs border border-control-border accent-accent"
        {...props}
      />
      <label htmlFor={id} className="cursor-pointer text-body text-fg">
        {label}
        {description ? <span className="mt-0.5 block text-caption text-fg-muted">{description}</span> : null}
      </label>
    </div>
  );
}
