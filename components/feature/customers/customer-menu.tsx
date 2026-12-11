"use client";

import { FileText, MessageCircle, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
} from "@/components/ui/dropdown";
import { DropdownLink } from "@/components/ui/dropdown-link";

/** Menu "..." do perfil do cliente. Ações destrutivas ficam fora do menu. */
export function CustomerMenu({
  customerId,
  customerName,
  whatsappHref,
  canWrite,
  canOrder,
  canQuote,
}: {
  customerId: string;
  customerName: string;
  whatsappHref: string;
  canWrite: boolean;
  canOrder: boolean;
  canQuote: boolean;
}) {
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <IconButton
          label={`Mais ações de ${customerName}`}
          variant="secondary"
          className="size-11"
        >
          <MoreHorizontal className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </IconButton>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>Ações do cliente</DropdownLabel>
        {canWrite ? (
          <DropdownLink href={`/clientes/${customerId}/editar`} icon={<Pencil />}>
            Editar perfil
          </DropdownLink>
        ) : null}
        {canOrder ? (
          <DropdownLink href={`/ordens/nova?cliente=${customerId}`} icon={<Plus />}>
            Nova OS
          </DropdownLink>
        ) : null}
        {canQuote ? (
          <DropdownLink href={`/orcamentos/novo?cliente=${customerId}`} icon={<FileText />}>
            Novo orçamento
          </DropdownLink>
        ) : null}
        <DropdownSeparator />
        <DropdownItem
          icon={<MessageCircle />}
          onSelect={() => {
            window.open(whatsappHref, "_blank", "noopener,noreferrer");
          }}
        >
          Abrir WhatsApp
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}
