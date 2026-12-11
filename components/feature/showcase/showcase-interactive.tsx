"use client";

import { Calendar, Check, Download, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/ui/badge";
import { Stepper } from "@/components/ui/stepper";

export function ShowcaseInteractive() {
  const { toast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start gap-3">
        <Button onClick={() => toast({ title: "OS criada", description: "Você a encontra em Ordens de serviço." })}>
          Exibir toast de sucesso
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: "Não foi possível enviar",
              description: "Verifique a conexão e tente novamente.",
              tone: "error",
            })
          }
        >
          Toast de erro
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: "Estoque abaixo do mínimo",
              description: "Impermeabilizante têxtil: 4,2 L de 6 L.",
              tone: "warning",
            })
          }
        >
          Toast de alerta
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Modal
          trigger={<Button variant="secondary">Abrir modal</Button>}
          open={successOpen}
          onOpenChange={setSuccessOpen}
          title="Enviar orçamento?"
          description="O cliente receberá um link seguro para revisar e aprovar."
          footer={
            <>
              <Button variant="text" onClick={() => setSuccessOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  setSuccessOpen(false);
                  toast({ title: "Orçamento enviado", description: "Link copiado para a área de transferência." });
                }}
              >
                Enviar por WhatsApp
              </Button>
            </>
          }
        >
          <div className="rounded-card border border-border bg-surface-sunken p-4">
            <p className="text-caption text-fg-soft">ORC-1010 · Studio Aurora</p>
            <p className="mt-1 text-display tabular">R$ 950</p>
            <p className="mt-1 text-caption text-fg-muted">Válido até 18/12/2026</p>
          </div>
        </Modal>

        <ConfirmDialog
          trigger={<Button variant="destructive">Cancelar OS</Button>}
          title="Cancelar OS-2107?"
          description="A OS sai da produção e o motivo fica registrado no histórico."
          confirmLabel="Cancelar OS"
          destructive
          requireReason
          reasonLabel="Motivo do cancelamento"
          onConfirm={(reason) => {
            toast({
              title: "OS cancelada",
              description: reason ? `Motivo registrado: ${reason}` : "A OS foi cancelada.",
            });
          }}
        />

        <Dropdown>
          <DropdownTrigger asChild>
            <Button variant="secondary" icon={<MoreHorizontal className="size-4" aria-hidden="true" />}>
              Ações da linha
            </Button>
          </DropdownTrigger>
          <DropdownContent>
            <DropdownLabel>OS-2107</DropdownLabel>
            <DropdownItem icon={<Pencil />}>Editar OS</DropdownItem>
            <DropdownItem icon={<Calendar />}>Reagendar</DropdownItem>
            <DropdownItem icon={<Download />}>Baixar PDF</DropdownItem>
            <DropdownSeparator />
            <DropdownItem icon={<Trash2 />} destructive>
              Cancelar OS
            </DropdownItem>
          </DropdownContent>
        </Dropdown>

        <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
          Abrir drawer
        </Button>

        <IconButton label="Buscar clientes" variant="secondary">
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </IconButton>

        <Drawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          title="OS-2107 · Juliana Castro"
          description="Sofá 3 lugares · lavagem e reforma"
          footer={
            <Button fullWidth icon={<Check className="size-4" aria-hidden="true" />} onClick={() => setDrawerOpen(false)}>
              Avançar etapa
            </Button>
          }
        >
          <div className="flex flex-col gap-6">
            <StatusBadge status="em_lavagem" />
            <Stepper items={[{ stage: "higienizacao", services: ["lavagem", "reforma"] }]} />
            <div className="rounded-card border border-border bg-surface-sunken p-4">
              <p className="text-caption text-fg-soft">Endereço de coleta</p>
              <p className="mt-1 text-body text-fg">Rua Tabapuã, 88 · Itaim Bibi</p>
              <p className="text-caption text-fg-muted">São Paulo · SP · 04547-130</p>
            </div>
          </div>
        </Drawer>
      </div>
    </div>
  );
}
