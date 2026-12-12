"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Check, ClipboardList, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { saveChecklistAction } from "@/server/actions/orders";
import { MEASUREMENT_FIELDS, checklistProgress } from "@/domain/checklists";
import type { ChecklistEntry } from "@/domain/entities";
import { cn } from "@/lib/cn";

export function AcChecklist({
  orderId,
  itemId,
  checklist,
  measurements,
  disabled,
}: {
  orderId: string;
  itemId: string;
  checklist?: ChecklistEntry[];
  measurements?: Record<string, string>;
  disabled?: boolean;
}) {
  const { toast } = useToast();
  const [entries, setEntries] = useState<ChecklistEntry[]>(checklist ?? []);
  const [values, setValues] = useState<Record<string, string>>(measurements ?? {});
  const [pending, startTransition] = useTransition();
  const progress = useMemo(() => checklistProgress(entries), [entries]);

  useEffect(() => {
    setEntries(checklist ?? []);
    setValues(measurements ?? {});
  }, [checklist, measurements]);

  function toggle(key: string) {
    setEntries((current) =>
      current.map((entry) => (entry.key === key ? { ...entry, done: !entry.done } : entry)),
    );
  }

  function patchNote(key: string, note: string) {
    setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, note } : entry)));
  }

  function save() {
    startTransition(async () => {
      const result = await saveChecklistAction(orderId, itemId, {
        checklist: entries,
        measurements: values,
      });
      if (result.error) {
        toast({ title: "Não foi possível salvar o checklist", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Checklist salvo", description: `${progress}% concluído.` });
    });
  }

  if (entries.length === 0) {
    return (
      <p className="mt-2 rounded-field border border-dashed border-border px-3 py-3 text-caption text-fg-muted">
        Checklist ainda não gerado para este equipamento.
      </p>
    );
  }

  return (
    <details className="mt-3 rounded-field border border-border bg-surface" open>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
        <span className="flex items-center gap-2 text-body font-semibold text-fg">
          <ClipboardList className="size-4 text-fg-soft" aria-hidden="true" />
          Checklist técnico
        </span>
        <span className="text-caption font-semibold text-fg-soft tabular">{progress}%</span>
      </summary>
      <div className="border-t border-border px-3 py-3">
        <ul className="flex flex-col gap-1">
          {entries.map((entry) => (
            <li key={entry.key} className="rounded-field px-1 py-1.5">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={entry.done}
                  disabled={disabled || pending}
                  onChange={() => toggle(entry.key)}
                  className="mt-1 size-4 accent-[var(--accent)]"
                />
                <span className={cn("min-w-0 text-body", entry.done ? "text-fg-soft line-through" : "text-fg")}>
                  {entry.label}
                </span>
                {entry.done ? <Check className="mt-1 size-3.5 shrink-0 text-success" aria-hidden="true" /> : null}
              </label>
              {!disabled ? (
                <input
                  aria-label={`Observação: ${entry.label}`}
                  value={entry.note ?? ""}
                  onChange={(event) => patchNote(entry.key, event.target.value)}
                  placeholder="Observação (opcional)"
                  className="mt-1 ml-6 w-[calc(100%-1.5rem)] rounded-field border border-transparent bg-transparent px-2 py-1 text-caption text-fg-soft hover:border-border focus:border-accent focus:bg-surface focus:outline-2 focus:outline-accent"
                />
              ) : null}
            </li>
          ))}
        </ul>

        <div className="mt-3 border-t border-border pt-3">
          <p className="text-caption font-semibold text-fg-soft">Medições</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {MEASUREMENT_FIELDS.map((field) => (
              <label key={field.key} className="flex items-center gap-2 text-caption text-fg-soft">
                <span className="min-w-0 flex-1">{field.label}</span>
                <span className="flex items-center gap-1">
                  <input
                    value={values[field.key] ?? ""}
                    disabled={disabled || pending}
                    onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                    inputMode="decimal"
                    className="h-9 w-20 rounded-field border border-control-border bg-surface px-2 text-right text-body text-fg tabular focus:border-accent focus:outline-2 focus:outline-accent"
                  />
                  <span className="w-7 text-fg-muted">{field.unit}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        {!disabled ? (
          <div className="mt-3 flex justify-end">
            <Button type="button" size="sm" loading={pending} onClick={save} icon={!pending ? <Save className="size-4" aria-hidden="true" /> : undefined}>
              Salvar checklist
            </Button>
          </div>
        ) : null}
      </div>
    </details>
  );
}
