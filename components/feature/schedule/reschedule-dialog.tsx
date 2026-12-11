"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { rescheduleAppointmentAction } from "@/server/actions/schedule";
import { TIME_ZONE, formatDate, formatTime } from "@/lib/format";

/** ISO → valor aceito por input datetime-local no fuso de São Paulo. */
export function toLocalInputValue(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TIME_ZONE,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}:${pick("minute")}`;
}

export function RescheduleDialog({
  appointmentId,
  startsAt,
  endsAt,
  customerName,
  orderNumber,
}: {
  appointmentId: string;
  startsAt: string;
  endsAt: string;
  customerName: string;
  orderNumber: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(toLocalInputValue(startsAt));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const durationMinutes = Math.max(
    0,
    Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60_000),
  );

  function handleOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setValue(toLocalInputValue(startsAt));
      setError(null);
    }
  }

  function save() {
    if (!value) {
      setError("Informe a nova data e hora.");
      return;
    }
    startTransition(async () => {
      const result = await rescheduleAppointmentAction(appointmentId, value);
      if (result?.error) {
        setError(result.error);
        toast({ title: "Não foi possível reagendar", description: result.error, tone: "error" });
        return;
      }
      toast({
        title: "Compromisso reagendado",
        description: `${customerName} · OS-${String(orderNumber).padStart(4, "0")}`,
      });
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => handleOpen(true)}
        icon={<CalendarClock className="size-4" aria-hidden="true" />}
      >
        Reagendar
      </Button>

      <Modal
        open={open}
        onOpenChange={handleOpen}
        title="Reagendar compromisso"
        description={`${customerName} · OS-${String(orderNumber).padStart(4, "0")}`}
        size="sm"
        footer={
          <>
            <Button variant="text" onClick={() => handleOpen(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button onClick={save} loading={pending}>
              Salvar novo horário
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fieldId} className="text-subtitle font-semibold text-fg">
            Novo início
          </label>
          <input
            id={fieldId}
            type="datetime-local"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={`${fieldId}-hint`}
            className="min-h-11 w-full rounded-field border border-control-border bg-surface px-3 py-2 text-body text-fg transition-fast focus:border-accent focus:outline-2 focus:outline-accent"
          />
          <p id={`${fieldId}-hint`} className="text-caption text-fg-muted">
            Duração preservada: {durationMinutes} min. O sistema avisa se o responsável já tiver outro compromisso no
            horário.
          </p>
          <p className="text-caption text-fg-muted tabular">
            Hoje: {formatDate(startsAt)} · {formatTime(startsAt)}–{formatTime(endsAt)}
          </p>
          {error ? (
            <p role="alert" className="text-caption font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
