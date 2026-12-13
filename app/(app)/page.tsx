import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  CreditCard,
  FileCheck2,
  FileText,
  ImageIcon,
  ListChecks,
  MapPin,
  Package,
  Phone,
  Wallet,
  Wind,
} from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getDashboard } from "@/server/data/queries";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { LinkButton } from "@/components/ui/link-button";
import { formatBRL, formatDate, formatTime, firstName, greeting, TIME_ZONE } from "@/lib/format";
import { demoAvatar, DEMO_PHOTOS } from "@/lib/demo-assets";
import type { ScheduleItem } from "@/server/data/queries";

export const metadata: Metadata = { title: "Início" };

const APPOINTMENT_TONES = [
  { label: "A caminho", tone: "info" as const },
  { label: "Em execução", tone: "warning" as const },
  { label: "Confirmado", tone: "accent" as const },
];

function dateLabel() {
  const value = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date());
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function WeekChart({ data }: { data: Array<{ label: string; value: number; today: boolean }> }) {
  const max = Math.max(12, ...data.map((entry) => entry.value));
  const grid = [max, Math.round(max * 0.83), Math.round(max * 0.66), Math.round(max * 0.5), Math.round(max * 0.33), Math.round(max * 0.16), 0];

  return (
    <div className="mt-5 flex gap-2">
      <div className="flex w-6 shrink-0 flex-col justify-between pb-6 text-right text-caption text-fg-muted tabular">
        {grid.map((value) => (
          <span key={value}>{value}</span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative flex h-36 items-end gap-1.5 border-b border-border">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <span
              key={index}
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/70"
              style={{ bottom: `${(index / 6) * 100}%` }}
              aria-hidden="true"
            />
          ))}
          {data.map((entry) => (
            <div key={entry.label} className="relative z-sticky flex h-full min-w-0 flex-1 items-end justify-center">
              <span className="absolute -top-5 text-caption font-semibold text-fg tabular">{entry.value}</span>
              <div
                className={
                  entry.today
                    ? "w-full max-w-9 rounded-t-field bg-primary"
                    : "w-full max-w-9 rounded-t-field bg-accent-bright/70"
                }
                style={{ height: `${Math.max(2, (entry.value / max) * 100)}%` }}
                aria-hidden="true"
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-1.5">
          {data.map((entry) => (
            <span
              key={entry.label}
              className={
                entry.today
                  ? "min-w-0 flex-1 text-center text-caption font-bold text-fg"
                  : "min-w-0 flex-1 text-center text-caption text-fg-muted"
              }
            >
              {entry.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function AppointmentStatus({ index, item }: { index: number; item: ScheduleItem }) {
  if (item.status === "entregue" || item.status === "pronta") {
    return <Badge tone="success">Finalizado</Badge>;
  }
  const config = APPOINTMENT_TONES[index % APPOINTMENT_TONES.length] ?? APPOINTMENT_TONES[0]!;
  return <Badge tone={config.tone}>{config.label}</Badge>;
}

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await getDashboard(user.tenantId);
  const canFinance = can(user.role, "finance:read");
  const appointments = data.todayServices;
  const attendanceCount = data.todayServices.length + data.deliveriesToday;
  const avatar = demoAvatar(appointments[0]?.assigneeName);

  return (
    <div className="flex flex-col gap-6 pb-2">
      <header className="pt-1">
        <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">
          {greeting()}, {firstName(user.name)}
        </h1>
        <p className="mt-1.5 flex items-center gap-2 text-body text-fg-soft">
          <CalendarDays className="size-4" strokeWidth={1.8} aria-hidden="true" />
          {dateLabel()}
        </p>
      </header>

      {data.recentOrders.length === 0 ? (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="label-eyebrow">Comece por aqui</p>
              <h2 className="text-title font-extrabold tracking-[-0.02em] text-fg">Primeiros passos</h2>
              <p className="mt-1 text-body text-fg-soft">Configure a operação em quatro passos curtos.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link href="/clientes/novo" className="flex min-h-12 items-center gap-3 rounded-field border border-border px-3 text-body font-semibold text-fg transition-fast hover:bg-surface-hover">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-caption font-bold text-accent">1</span>
              Cadastrar o primeiro cliente
              <ArrowRight className="ml-auto size-4 text-fg-muted" aria-hidden="true" />
            </Link>
            {data.segments.includes("climatizacao") ? (
              <Link href="/equipamentos/novo" className="flex min-h-12 items-center gap-3 rounded-field border border-border px-3 text-body font-semibold text-fg transition-fast hover:bg-surface-hover">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-caption font-bold text-accent">2</span>
                Cadastrar o primeiro equipamento
                <ArrowRight className="ml-auto size-4 text-fg-muted" aria-hidden="true" />
              </Link>
            ) : null}
            <Link href="/orcamentos/novo" className="flex min-h-12 items-center gap-3 rounded-field border border-border px-3 text-body font-semibold text-fg transition-fast hover:bg-surface-hover">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-caption font-bold text-accent">3</span>
              Criar o primeiro orçamento
              <ArrowRight className="ml-auto size-4 text-fg-muted" aria-hidden="true" />
            </Link>
            <Link href="/ordens/nova" className="flex min-h-12 items-center gap-3 rounded-field border border-border px-3 text-body font-semibold text-fg transition-fast hover:bg-surface-hover">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-caption font-bold text-accent">4</span>
              Abrir a primeira OS
              <ArrowRight className="ml-auto size-4 text-fg-muted" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      ) : null}

      <section aria-labelledby="visao-geral">
        <h2 id="visao-geral" className="mb-3 text-title font-extrabold tracking-[-0.02em] text-fg">
          Visão geral
        </h2>
        <div className={`grid gap-4 sm:grid-cols-2 ${canFinance ? "xl:grid-cols-4" : "xl:grid-cols-2"}`}>
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
                <CalendarDays className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div>
                <p className="text-body text-fg-soft">Atendimentos hoje</p>
                <p className="mt-0.5 text-display leading-tight tabular">{String(attendanceCount).padStart(2, "0")}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
                <FileText className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div>
                <p className="text-body text-fg-soft">Orçamentos pendentes</p>
                <p className="mt-0.5 text-display leading-tight tabular">{String(data.pendingQuotes).padStart(2, "0")}</p>
              </div>
            </div>
          </Card>
          {canFinance ? (
            <>
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
                    <Wallet className="size-5" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-body text-fg-soft">A receber</p>
                    <p className="mt-0.5 text-display leading-tight tabular">
                      {formatBRL(data.receivableCents, { compact: true })}
                    </p>
                  </div>
                </div>
              </Card>
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
                    <BarChart3 className="size-5" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-body text-fg-soft">Faturamento do mês</p>
                    <p className="mt-0.5 text-display leading-tight tabular">
                      {formatBRL(data.monthRevenueCents, { compact: true })}
                    </p>
                  </div>
                </div>
              </Card>
            </>
          ) : null}
        </div>
      </section>

      {data.segments.includes("climatizacao") ? (
        <section aria-labelledby="visao-climatizacao">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="visao-climatizacao" className="text-title font-extrabold tracking-[-0.02em] text-fg">Climatização</h2>
            <Link href="/contratos" className="inline-flex items-center gap-1 text-body font-semibold text-accent hover:underline">
              Ver contratos <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent"><Wind className="size-5" strokeWidth={1.8} aria-hidden="true" /></span>
                <div>
                  <p className="text-body text-fg-soft">Equipamentos</p>
                  <p className="mt-0.5 text-display leading-tight tabular">{String(data.equipmentCount).padStart(2, "0")}</p>
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent"><FileCheck2 className="size-5" strokeWidth={1.8} aria-hidden="true" /></span>
                <div>
                  <p className="text-body text-fg-soft">Contratos ativos</p>
                  <p className="mt-0.5 text-display leading-tight tabular">{String(data.activeContracts).padStart(2, "0")}</p>
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent"><CalendarClock className="size-5" strokeWidth={1.8} aria-hidden="true" /></span>
                <div>
                  <p className="text-body text-fg-soft">Preventivas em 30 dias</p>
                  <p className="mt-0.5 text-display leading-tight tabular">{String(data.preventivesDue).padStart(2, "0")}</p>
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-tone-danger text-danger"><CalendarClock className="size-5" strokeWidth={1.8} aria-hidden="true" /></span>
                <div>
                  <p className="text-body text-fg-soft">Preventivas atrasadas</p>
                  <p className="mt-0.5 text-display leading-tight tabular">{String(data.preventivesOverdue).padStart(2, "0")}</p>
                </div>
              </div>
            </Card>
          </div>

          {data.upcomingMaintenance.length > 0 ? (
            <Card className="mt-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-subtitle font-bold text-fg">Próximas visitas preventivas</h3>
                <Link href="/contratos" className="text-caption font-semibold text-accent hover:underline">Ver todos</Link>
              </div>
              <ul className="mt-3 divide-y divide-border">
                {data.upcomingMaintenance.slice(0, 4).map((visit) => (
                  <li key={visit.id}>
                    <Link href={visit.orderId ? `/ordens/${visit.orderId}` : `/contratos/${visit.contractId}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-body font-semibold text-fg">{visit.customerName} · {visit.contractCode}</span>
                        <span className="block text-caption text-fg-soft">{visit.siteLabel} · {visit.equipmentCount} equipamento(s)</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge tone={visit.status === "atrasada" ? "danger" : visit.status === "agendada" ? "info" : "neutral"} dot={false}>
                          {visit.status === "atrasada" ? "Atrasada" : visit.status === "agendada" ? "Agendada" : "Prevista"}
                        </Badge>
                        <span className="text-caption font-semibold text-fg tabular">{formatDate(visit.dueDate)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.62fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-5 sm:p-6">
            <CardHeader
              icon={CalendarDays}
              title="Agenda de hoje"
              action={
                <Link
                  href="/agenda"
                  className="inline-flex items-center gap-1 rounded-xs text-body font-semibold text-accent hover:underline"
                >
                  Ver agenda completa
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              }
            />

            {appointments.length === 0 ? (
              <p className="mt-6 rounded-field border border-border bg-surface-sunken p-4 text-body text-fg-soft">
                Nenhum atendimento agendado para hoje.
              </p>
            ) : (
              <ol className="mt-4">
                {appointments.map((item, index) => {
                  const techAvatar = demoAvatar(item.assigneeName);
                  const isLast = index === appointments.length - 1;
                  return (
                    <li key={item.id} className="relative flex gap-3 pb-5 last:pb-0 sm:gap-4">
                      <div className="w-[100px] shrink-0 sm:w-[116px]">
                        <span className="inline-flex min-h-9 items-center rounded-field bg-surface-sunken px-3 text-caption font-semibold text-fg-soft tabular">
                          {formatTime(item.startsAt)} – {formatTime(item.endsAt)}
                        </span>
                      </div>

                      <div className="relative flex w-4 shrink-0 justify-center">
                        <span className="absolute top-2.5 size-2.5 rounded-pill bg-accent-bright ring-4 ring-accent-soft" />
                        {!isLast ? <span className="mt-5 h-full w-px bg-border" aria-hidden="true" /> : null}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-subtitle font-bold text-fg">{item.customerName}</p>
                            <p className="mt-0.5 flex items-center gap-1 text-caption text-fg-soft">
                              <MapPin className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                              {item.district ? `${item.district}, ` : ""}
                              {item.city ?? "Salvador"} – BA
                            </p>
                            <p className="mt-0.5 text-caption text-fg-soft">{item.serviceLabel}</p>
                          </div>
                          <AppointmentStatus index={index} item={item} />
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {techAvatar ? (
                              <Image
                                src={techAvatar}
                                alt=""
                                width={32}
                                height={32}
                                className="size-8 rounded-pill object-cover"
                              />
                            ) : (
                              <Avatar name={item.assigneeName ?? "Técnico"} size="sm" />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-caption font-semibold text-fg">
                                {item.assigneeName ?? "Equipe Lavô"}
                              </p>
                              <p className="text-caption text-fg-muted">Técnico</p>
                            </div>
                          </div>
                          {item.customerPhone ? (
                            <a
                              href={`tel:${item.customerPhone}`}
                              aria-label={`Ligar para ${item.customerName}`}
                              className="flex size-9 shrink-0 items-center justify-center rounded-field border border-border text-accent transition-fast hover:bg-accent-soft"
                            >
                              <Phone className="size-4" strokeWidth={1.8} aria-hidden="true" />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          <Card>
            <div className="p-5 pb-0 sm:p-6 sm:pb-0">
              <CardHeader
                icon={ListChecks}
                title="Últimas ordens de serviço"
                action={
                  <Link
                    href="/ordens"
                    className="inline-flex items-center gap-1 rounded-xs text-body font-semibold text-accent hover:underline"
                  >
                    Ver todas
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                }
              />
            </div>

            <div className="mt-4 hidden sm:block">
              <TableWrap className="rounded-none border-x-0 border-b-0">
                <Table caption="Últimas ordens de serviço">
                  <THead>
                    <TR>
                      <TH>OS</TH>
                      <TH>Cliente</TH>
                      <TH>Serviço</TH>
                      <TH>Bairro</TH>
                      <TH align="right">Valor</TH>
                      <TH>Status</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {data.recentOrders.slice(0, 5).map((order) => (
                      <TR key={order.id} interactive>
                        <TD>
                          <Link href={`/ordens/${order.id}`} className="font-semibold text-accent hover:underline">
                            #{order.number}
                          </Link>
                        </TD>
                        <TD className="font-medium text-fg">{order.customerName}</TD>
                        <TD>{order.piecesLabel}</TD>
                        <TD>{order.district ?? "—"}</TD>
                        <TD align="right" className="font-semibold text-fg tabular">
                          {formatBRL(order.totalCents)}
                        </TD>
                        <TD>
                          <StatusBadge status={order.displayStatus} />
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </div>

            <ul className="flex flex-col divide-y divide-border px-5 pb-2 sm:hidden">
              {data.recentOrders.slice(0, 5).map((order) => (
                <li key={order.id}>
                  <Link href={`/ordens/${order.id}`} className="flex items-start justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block text-body font-semibold text-fg">{order.customerName}</span>
                      <span className="block truncate text-caption text-fg-soft">
                        #{order.number} · {order.piecesLabel}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <StatusBadge status={order.displayStatus} />
                      <span className="text-caption font-semibold text-fg tabular">{formatBRL(order.totalCents)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card className="p-5 sm:p-6">
            <CardHeader
              icon={BarChart3}
              title="Resumo da semana"
              action={
                <select
                  aria-label="Métrica do resumo"
                  className="h-9 rounded-field border border-border bg-surface px-2.5 text-caption font-semibold text-fg-soft"
                  defaultValue="atendimentos"
                >
                  <option value="atendimentos">Atendimentos</option>
                </select>
              }
            />
            <WeekChart data={data.weekCounts} />
          </Card>

          <Card className="p-5 sm:p-6">
            <CardHeader icon={ListChecks} title="Pendências" />
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {[
                {
                  href: "/orcamentos?status=enviado",
                  icon: FileText,
                  label: `${data.pendingQuotes} ${data.pendingQuotes === 1 ? "orçamento pendente" : "orçamentos pendentes"} de resposta`,
                },
                {
                  href: "/financeiro",
                  icon: CreditCard,
                  label: `${data.overduePayments} ${data.overduePayments === 1 ? "pagamento em atraso" : "pagamentos em atraso"}`,
                },
                {
                  href: "/estoque",
                  icon: Package,
                  label: `${data.lowStock.length} ${data.lowStock.length === 1 ? "item com estoque baixo" : "itens com estoque baixo"}`,
                },
              ].map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="flex items-center gap-3 py-3 transition-fast hover:text-accent">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-field bg-accent-soft text-accent">
                      <item.icon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-body text-fg">{item.label}</span>
                    <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <CardHeader
              icon={ImageIcon}
              title="Antes e depois"
              action={
                <Link href="/ordens" className="rounded-xs text-caption font-semibold text-accent hover:underline">
                  Ver galeria
                </Link>
              }
            />
            <div className="mt-4 flex gap-2">
              {(data.segments.includes("estofados")
                ? [
                    { src: DEMO_PHOTOS.before, label: "Antes", alt: "Sofá antes da higienização" },
                    { src: DEMO_PHOTOS.after, label: "Depois", alt: "Sofá depois da higienização" },
                  ]
                : [
                    { src: "/landing/header-sujo.jpg", label: "Antes", alt: "Sala com sofá e ar-condicionado antes da higienização" },
                    { src: "/landing/header-limpo.jpg", label: "Depois", alt: "Sala com sofá e ar-condicionado depois da higienização" },
                  ]
              ).map((photo) => (
                <div key={photo.label} className="relative min-w-0 flex-1 overflow-hidden rounded-field">
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    width={320}
                    height={240}
                    loading="eager"
                    className="h-[150px] w-full object-cover"
                  />
                  <span className="absolute bottom-2 left-2 rounded-pill bg-panel-dark/85 px-2.5 py-1 text-caption font-semibold text-on-dark">
                    {photo.label}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-caption text-fg-muted">
        <span>Atualizado agora · dados de demonstração</span>
        <LinkButton href="/ordens/nova" variant="secondary" size="sm">
          Nova OS
        </LinkButton>
      </div>
    </div>
  );
}
