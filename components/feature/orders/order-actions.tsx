"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ArrowRight,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  MoreHorizontal,
  NotebookPen,
  Printer,
  Share2,
  Truck,
  UserRound,
} from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { useToast } from "@/components/ui/toast";
import { setOrderStatusAction, updateOrderNotesAction } from "@/server/actions/orders";
import { canCancel, type WorkOrderStatus } from "@/domain/work-order/status";
import { publicAppUrl } from "@/lib/app-url";

type NextStatus = "aprovada" | "pronta" | "entregue";

function nextTransition(status: WorkOrderStatus): { next: NextStatus; label: string } | null {
  if (status === "orcada") return { next: "aprovada", label: "Aprovar OS" };
  if (status === "em_lavagem" || status === "em_reforma" || status === "em_manutencao") {
    return { next: "pronta", label: "Marcar pronta" };
  }
  if (status === "pronta") return { next: "entregue", label: "Registrar entrega" };
  return null;
}

function transitionIcon(next: NextStatus) {
  if (next === "aprovada") return <Check />;
  if (next === "pronta") return <CheckCheck />;
  return <Truck />;
}

function successTitle(next: NextStatus) {
  if (next === "aprovada") return "OS aprovada";
  if (next === "pronta") return "OS marcada como pronta";
  return "Entrega registrada";
}

/** Imprimir, compartilhar e menu de transições do cabeçalho da OS. */
export function OrderHeaderActions({
  orderId,
  orderNumber,
  status,
  customerId,
  quoteId,
  canTransition,
}: {
  orderId: string;
  orderNumber: number;
  status: WorkOrderStatus;
  customerId: string;
  quoteId?: string;
  canTransition: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const transition = nextTransition(status);

  function run(next: NextStatus) {
    startTransition(async () => {
      const result = await setOrderStatusAction(orderId, next);
      if (result?.error) {
        toast({ title: "Não foi possível atualizar", description: result.error, tone: "error" });
        return;
      }
      toast({ title: successTitle(next), description: "A mudança foi registrada no histórico da OS." });
      router.refresh();
    });
  }

  async function share() {
    const url = `${publicAppUrl()}/ordens/${orderId}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: `Ordem de serviço #${orderNumber} · Lavô`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copiado", description: "Cole no WhatsApp ou e-mail do cliente." });
    } catch {
      toast({ title: "Não foi possível compartilhar", description: "Copie o endereço da barra do navegador.", tone: "error" });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => window.print()}
        icon={<Printer className="size-4" aria-hidden="true" />}
        className="max-sm:flex-1"
      >
        <span className="hidden sm:inline">Imprimir OS</span>
        <span className="sm:hidden">Imprimir</span>
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={share}
        icon={<Share2 className="size-4" aria-hidden="true" />}
        className="max-sm:flex-1"
      >
        Compartilhar
      </Button>

      <Dropdown>
        <DropdownTrigger asChild>
          <Button
            size="sm"
            loading={pending}
            icon={<MoreHorizontal className="size-4" aria-hidden="true" />}
            className="max-sm:flex-1"
          >
            Mais ações
          </Button>
        </DropdownTrigger>
        <DropdownContent>
          <DropdownLabel>Ordem de serviço</DropdownLabel>
          {transition && canTransition ? (
            <DropdownItem icon={transitionIcon(transition.next)} onSelect={() => run(transition.next)}>
              {transition.label}
            </DropdownItem>
          ) : null}
          <DropdownSeparator />
          <DropdownItem
            icon={<UserRound />}
            onSelect={() => {
              router.push(`/clientes/${customerId}`);
            }}
          >
            Abrir perfil do cliente
          </DropdownItem>
          {quoteId ? (
            <DropdownItem
              icon={<FileText />}
              onSelect={() => {
                router.push(`/orcamentos/${quoteId}`);
              }}
            >
              Ver orçamento de origem
            </DropdownItem>
          ) : null}
          <DropdownItem
            icon={<ArrowRight />}
            onSelect={() => {
              router.push(`/ordens/${orderId}`);
            }}
          >
            Ir para o topo desta OS
          </DropdownItem>
          <DropdownItem
            icon={<NotebookPen />}
            onSelect={() => {
              router.push(`/ordens/${orderId}#notas`);
            }}
          >
            Notas internas
          </DropdownItem>
        </DropdownContent>
      </Dropdown>
    </div>
  );
}

/** CTA principal no rodapé da OS (aprovar, finalizar ou entregar). */
export function OrderPrimaryAction({
  orderId,
  status,
  canTransition,
}: {
  orderId: string;
  status: WorkOrderStatus;
  canTransition: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const transition = nextTransition(status);

  if (!transition || !canTransition) return null;

  const label =
    transition.next === "aprovada"
      ? "Aprovar OS"
      : transition.next === "pronta"
        ? "Finalizar atendimento"
        : "Registrar entrega";

  return (
    <Button
      fullWidth
      loading={pending}
      icon={<CheckCircle2 className="size-4" aria-hidden="true" />}
      onClick={() => run(transition.next)}
      className="min-h-12"
    >
      {label}
    </Button>
  );

  function run(next: NextStatus) {
    startTransition(async () => {
      const result = await setOrderStatusAction(orderId, next);
      if (result?.error) {
        toast({ title: "Não foi possível atualizar", description: result.error, tone: "error" });
        return;
      }
      toast({ title: successTitle(next), description: "A mudança foi registrada no histórico da OS." });
      router.refresh();
    });
  }
}

/** Ações rápidas acessíveis por teclado para cards da lista e do kanban. */
export function OrderQuickActions({
  orderId,
  status,
  canTransition,
  label,
}: {
  orderId: string;
  status: WorkOrderStatus;
  canTransition: boolean;
  label: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const transition = nextTransition(status);

  function run(next: NextStatus) {
    startTransition(async () => {
      const result = await setOrderStatusAction(orderId, next);
      if (result?.error) {
        toast({ title: "Não foi possível atualizar", description: result.error, tone: "error" });
        return;
      }
      toast({ title: successTitle(next) });
      router.refresh();
    });
  }

  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <IconButton label={label} size="sm" disabled={pending}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </IconButton>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>Ações da OS</DropdownLabel>
        <DropdownItem
          icon={<ArrowRight />}
          onSelect={() => {
            router.push(`/ordens/${orderId}`);
          }}
        >
          Abrir OS
        </DropdownItem>
        {transition && canTransition ? (
          <DropdownItem
            icon={transitionIcon(transition.next)}
            disabled={pending}
            onSelect={() => run(transition.next)}
          >
            {transition.label}
          </DropdownItem>
        ) : null}
        <DropdownItem
          icon={<NotebookPen />}
          onSelect={() => {
            router.push(`/ordens/${orderId}#notas`);
          }}
        >
          Notas internas
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

/** Edição das notas internas direto na ficha da OS. */
export function OrderNotesEditor({ orderId, initialNotes }: { orderId: string; initialNotes: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [notes, setNotes] = useState(initialNotes);
  const [pending, startTransition] = useTransition();
  const dirty = notes.trim() !== initialNotes.trim();

  function save() {
    startTransition(async () => {
      const result = await updateOrderNotesAction(orderId, notes);
      if (result?.error) {
        toast({ title: "Não foi possível salvar as notas", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Notas internas salvas", description: "Visível apenas para a equipe." });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2" id="notas">
      <label htmlFor="internal-notes" className="text-heading font-bold text-fg">
        Notas internas
      </label>
      <Textarea
        id="internal-notes"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Orientação para a equipe, detalhes de acesso, combinados com o cliente…"
        aria-describedby="internal-notes-hint"
      />
      <p id="internal-notes-hint" className="text-caption text-fg-muted">
        Não aparece no orçamento nem para o cliente.
      </p>
      <div className="flex justify-end">
        <Button variant="secondary" size="sm" onClick={save} loading={pending} disabled={!dirty}>
          Salvar notas
        </Button>
      </div>
    </div>
  );
}
