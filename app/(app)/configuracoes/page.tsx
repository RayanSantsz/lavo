import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, CreditCard, Palette, ShieldCheck, Users } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getBilling, getSettings } from "@/server/data/queries";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { AddAcCatalogButton, NewCatalogItemDialog, SegmentSettingsForm, TenantSettingsForm } from "@/components/feature/settings/settings-forms";
import { formatBRL } from "@/lib/format";
import { ROLE_LABEL } from "@/domain/permissions";
import { SERVICE_CATEGORY_LABEL, SERVICE_LINE_LABEL } from "@/domain/services";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [settings, billing] = await Promise.all([getSettings(user.tenantId), getBilling(user.tenantId)]);
  if (!settings) return null;

  return (
    <div className="flex flex-col gap-5 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Conta</p>
          <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Configurações</h1>
          <p className="mt-1 text-body text-fg-soft">Empresa, equipe, catálogo e aparência.</p>
        </div>
        {billing ? (
          <Link
            href="/assinatura"
            className="inline-flex items-center gap-2 rounded-field border border-border bg-surface px-4 py-2.5 text-body font-semibold text-fg transition-fast hover:border-border-strong"
          >
            <CreditCard className="size-4 text-accent" aria-hidden="true" />
            Plano {billing.plan.name}
            <ArrowRight className="size-3.5 text-fg-muted" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card className="p-5 sm:p-6">
          <CardHeader icon={Building2} title="Dados da empresa" description="Aparecem no orçamento e no PDF" />
          <div className="mt-4">
            <TenantSettingsForm tenant={settings.tenant} />
          </div>
          <div className="mt-5 flex items-start gap-2 rounded-field border border-border bg-surface-sunken p-3 text-caption text-fg-soft">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            Dados de contato e documento são usados apenas para a operação e para os documentos enviados ao cliente.
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="p-5 sm:p-6">
            <CardHeader icon={Palette} title="Aparência" description="Tema do painel" />
            <div className="mt-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-body font-semibold text-fg">Tema claro ou escuro</p>
                <p className="text-caption text-fg-soft">A preferência fica salva neste dispositivo.</p>
              </div>
              <ThemeToggle />
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <CardHeader icon={Building2} title="Linhas de serviço" description="O que a operação atende" />
            <div className="mt-4">
              <SegmentSettingsForm segments={settings.tenant.segments ?? ["estofados"]} />
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <CardHeader icon={Users} title="Equipe" description={`${settings.users.length} usuários ativos`} />
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {settings.users.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-body font-semibold text-fg">{member.name}</p>
                    <p className="truncate text-caption text-fg-muted">{member.email}</p>
                  </div>
                  <Badge tone={member.role === "owner" ? "accent" : "neutral"}>{ROLE_LABEL[member.role]}</Badge>
                </li>
              ))}
            </ul>
            <Link href="/assinatura" className="mt-3 inline-flex items-center gap-1 text-caption font-semibold text-accent hover:underline">
              Gerenciar equipe no plano
            </Link>
          </Card>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3 sm:p-6 sm:pb-3">
          <CardHeader
            icon={Building2}
            title="Catálogo de serviços"
            description={`${settings.catalog.length} serviços ativos`}
          />
          <div className="flex flex-wrap gap-2">
            <AddAcCatalogButton />
            <NewCatalogItemDialog />
          </div>
        </div>
        <TableWrap className="rounded-none border-x-0 border-b-0">
          <Table caption="Catálogo de serviços">
            <THead>
              <TR>
                <TH>Serviço</TH>
                <TH>Linha</TH>
                <TH>Categoria</TH>
                <TH>Unidade</TH>
                <TH align="right">Tempo</TH>
                <TH align="right">Preço base</TH>
              </TR>
            </THead>
            <TBody>
              {settings.catalog.map((item) => (
                <TR key={item.id} interactive>
                  <TD className="font-medium text-fg">{item.name}</TD>
                  <TD>{SERVICE_LINE_LABEL[item.line ?? "estofados"]}</TD>
                  <TD>{SERVICE_CATEGORY_LABEL[item.category]}</TD>
                  <TD>{item.unit}</TD>
                  <TD align="right" className="tabular">
                    {item.estimatedMinutes} min
                  </TD>
                  <TD align="right" className="font-semibold text-fg tabular">
                    {formatBRL(item.basePriceCents)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      </Card>
    </div>
  );
}
