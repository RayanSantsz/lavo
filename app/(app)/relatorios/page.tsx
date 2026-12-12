import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Clock, Download, FileSpreadsheet, Target, Ticket, TrendingUp } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getReports } from "@/server/data/queries";
import { Card, CardHeader } from "@/components/ui/card";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { LinkButton } from "@/components/ui/link-button";
import { RevenueBars } from "@/components/feature/dashboard/revenue-bars";
import { formatBRL, formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Relatórios" };

export default async function ReportsPage() {
  const user = await requireUser();
  const report = await getReports(user.tenantId);

  return (
    <div className="flex flex-col gap-5 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Gestão</p>
          <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Relatórios</h1>
          <p className="mt-1 text-body text-fg-soft">Faturamento, ticket médio, etapas e serviços mais vendidos.</p>
        </div>
        <LinkButton
          href="/api/relatorios/csv"
          variant="secondary"
          icon={<Download className="size-4" aria-hidden="true" />}
          target="_blank"
        >
          Exportar CSV
        </LinkButton>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Faturamento total", value: formatBRL(report.totalRevenueCents, { compact: true }), icon: TrendingUp },
          { label: "Ticket médio", value: formatBRL(report.ticketAverageCents, { compact: true }), icon: Ticket },
          { label: "Tempo médio de produção", value: `${formatNumber(report.averageProductionHours, 1)} h`, icon: Clock },
          { label: "Conversão de orçamentos", value: `${report.quoteConversion}%`, icon: Target },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
                <kpi.icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div>
                <p className="text-body text-fg-soft">{kpi.label}</p>
                <p className="mt-0.5 text-display leading-tight tabular">{kpi.value}</p>
              </div>
            </div>
          </Card>
        ))}
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card className="p-5 sm:p-6">
          <CardHeader icon={BarChart3} title="Faturamento dos últimos 6 meses" description="Recebimentos confirmados" />
          <RevenueBars className="mt-5" data={report.monthly} />
        </Card>

        <Card className="p-5 sm:p-6">
          <CardHeader icon={Clock} title="Tempo médio por etapa" description="Higienização, reforma e climatização" />
          <ul className="mt-4 flex flex-col divide-y divide-border">
            {report.averageStageHours.map((stage) => (
              <li key={stage.stage} className="flex items-center justify-between gap-3 py-3">
                <span className="text-body text-fg">{stage.label}</span>
                <span className="text-body font-semibold text-fg tabular">{formatNumber(stage.hours, 1)} h</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-caption text-fg-muted">
            Calculado a partir do histórico de etapas das OS concluídas.
          </p>
        </Card>
      </div>

      <Card>
        <div className="p-5 pb-3 sm:p-6 sm:pb-3">
          <CardHeader
            icon={FileSpreadsheet}
            title="Serviços mais vendidos"
            description="Receita rateada por tipo de serviço"
            action={
              <Link href="/api/relatorios/csv" className="inline-flex items-center gap-1 text-caption font-semibold text-accent hover:underline">
                Baixar CSV
              </Link>
            }
          />
        </div>
        <TableWrap className="rounded-none border-x-0 border-b-0">
          <Table caption="Serviços mais vendidos">
            <THead>
              <TR>
                <TH>Serviço</TH>
                <TH align="right">Ocorrências</TH>
                <TH align="right">Receita</TH>
                <TH align="right">Participação</TH>
              </TR>
            </THead>
            <TBody>
              {report.topServices.map((service) => {
                const share = report.totalRevenueCents
                  ? Math.round((service.revenueCents / report.totalRevenueCents) * 100)
                  : 0;
                return (
                  <TR key={service.name} interactive>
                    <TD className="font-medium text-fg">{service.name}</TD>
                    <TD align="right" className="tabular">
                      {service.count}
                    </TD>
                    <TD align="right" className="font-semibold text-fg tabular">
                      {formatBRL(service.revenueCents, { compact: true })}
                    </TD>
                    <TD align="right">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-1.5 w-20 overflow-hidden rounded-pill bg-surface-sunken" aria-hidden="true">
                          <span className="block h-full rounded-pill bg-accent" style={{ width: `${Math.min(100, share)}%` }} />
                        </span>
                        <span className="text-caption text-fg-soft tabular">{share}%</span>
                      </span>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableWrap>
      </Card>
    </div>
  );
}
