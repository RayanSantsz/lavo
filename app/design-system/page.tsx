import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  Camera,
  ClipboardCheck,
  CreditCard,
  FileText,
  Home,
  Package,
  Search,
  Settings,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, QuoteStatusBadge, StatusBadge } from "@/components/ui/badge";
import { ReadOnlyField, TextField } from "@/components/ui/field";
import { Card, CardHeader, KpiCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Stepper } from "@/components/ui/stepper";
import { PageHeader } from "@/components/ui/page-header";
import { ShowcaseInteractive } from "@/components/feature/showcase/showcase-interactive";
import { ShowcaseFields } from "@/components/feature/showcase/showcase-fields";

export const metadata: Metadata = {
  title: "Design System",
  description: "Tokens, componentes e estados do Lavô Design System.",
};

const colorTokens = [
  { name: "Fundo", token: "--bg", className: "bg-canvas", usage: "Fundo geral das telas" },
  { name: "Superfície", token: "--surface", className: "bg-surface", usage: "Cards, tabelas e painéis" },
  { name: "Borda", token: "--border", className: "bg-border", usage: "Divisores e contornos" },
  { name: "Texto", token: "--text", className: "bg-fg", usage: "Títulos e conteúdo" },
  { name: "Texto suave", token: "--text-soft", className: "bg-fg-soft", usage: "Apoio e metadados" },
  { name: "Primária", token: "--primary", className: "bg-primary", usage: "Ação principal" },
  { name: "Destaque", token: "--accent", className: "bg-accent", usage: "Foco, links e marca" },
  { name: "Painel escuro", token: "--panel-dark", className: "bg-panel-dark", usage: "Marca e blocos escuros" },
  { name: "Borda de controle", token: "--control-border", className: "bg-control-border", usage: "Campos (3:1)" },
  { name: "Sucesso", token: "--success", className: "bg-success", usage: "Status e validação" },
  { name: "Alerta", token: "--warning", className: "bg-warning", usage: "Atrasos e atenção" },
  { name: "Erro", token: "--danger", className: "bg-danger", usage: "Falhas e destrutivo" },
  { name: "Info", token: "--info", className: "bg-info", usage: "Status informativo" },
];

const typeScale = [
  { label: "Display · 25", token: "text-display", sample: "Bom dia, Marcos", note: "Saudação e números do dashboard" },
  { label: "Título · 20", token: "text-title", sample: "Ordens da semana", note: "Título de tela" },
  { label: "Subtítulo · 14", token: "text-subtitle", sample: "Serviços que começam hoje", note: "Título de card e rótulo de campo" },
  {
    label: "Corpo · 12",
    token: "text-body",
    sample: "Higienização de sofá 3 lugares com aplicação de impermeabilizante.",
    note: "Formulários e tabelas",
  },
  { label: "Legenda · 11", token: "text-caption", sample: "Atualizado há 5 minutos", note: "Datas e metadados" },
];

const iconSet = [
  { name: "home", Icon: Home },
  { name: "users", Icon: Users },
  { name: "file-text", Icon: FileText },
  { name: "clipboard-check", Icon: ClipboardCheck },
  { name: "calendar", Icon: Calendar },
  { name: "package", Icon: Package },
  { name: "wallet", Icon: Wallet },
  { name: "bar-chart-3", Icon: BarChart3 },
  { name: "truck", Icon: Truck },
  { name: "camera", Icon: Camera },
  { name: "settings", Icon: Settings },
  { name: "credit-card", Icon: CreditCard },
];

function Section({
  id,
  index,
  title,
  description,
  children,
}: {
  id: string;
  index: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border pt-10">
      <div className="mb-6 flex flex-col gap-1">
        <span className="label-eyebrow">{index}</span>
        <h2 className="text-title font-bold text-fg">{title}</h2>
        <p className="max-w-2xl text-body text-fg-soft">{description}</p>
      </div>
      {children}
    </section>
  );
}

function DemoLabel({ children }: { children: React.ReactNode }) {
  return <p className="label-eyebrow mb-3">{children}</p>;
}

export default function DesignSystemPage() {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-sticky border-b border-border bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Logo compact />
            <span className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
            <span className="hidden text-caption font-semibold tracking-[0.08em] text-fg-soft uppercase sm:block">
              Design System
            </span>
          </div>
          <nav aria-label="Seções do design system" className="hidden items-center gap-1 lg:flex">
            {[
              ["Cores", "#cores"],
              ["Tipografia", "#tipografia"],
              ["Componentes", "#botoes"],
              ["Estados", "#estados"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="rounded-pill px-3 py-2 text-caption font-semibold text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Badge tone="accent">v0.1 · fundação</Badge>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="conteudo" className="mx-auto w-full max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
        <section className="grid items-start gap-8 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="label-eyebrow">Lavô Design System</p>
            <h1 className="mt-2 text-display leading-tight">
              Um sistema enxuto para uma operação que não para.
            </h1>
            <p className="mt-3 max-w-xl text-subtitle font-normal text-fg-soft">
              Tokens, componentes e estados que sustentam o SaaS de lavagem e reforma de estofados — do orçamento no
              WhatsApp à entrega na casa do cliente. Tudo em português do Brasil, com contraste verificado e foco
              visível.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Badge tone="info" dot={false}>2 temas</Badge>
              <Badge tone="success" dot={false}>WCAG 2.2 AA</Badge>
              <Badge tone="neutral" dot={false}>Manrope</Badge>
              <Badge tone="accent" dot={false}>Lucide 24 px · 1,8</Badge>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                href="#componentes"
                className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-primary px-6 text-body font-semibold text-on-primary transition-fast hover:bg-primary-hover"
                id="componentes"
              >
                Explorar componentes
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <a
                href="#cores"
                className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-control-border bg-surface px-6 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
              >
                Ver tokens
              </a>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-card border border-border bg-panel-dark p-6 text-on-primary shadow-e2">
            <div
              className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-pill opacity-40 blur-3xl"
              style={{ background: "radial-gradient(circle, var(--accent) 0%, transparent 70%)" }}
              aria-hidden="true"
            />
            <div className="relative">
              <div className="flex items-center justify-between">
                <LogoMark size={40} tile />
                <span className="text-caption text-white/60">marca · tema escuro</span>
              </div>
              <p className="mt-6 text-caption font-semibold tracking-[0.12em] text-white/50 uppercase">Hoje</p>
              <p className="mt-1 text-title font-bold">4 serviços · 2 coletas · 2 entregas</p>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-field border border-white/10 bg-white/5 p-3">
                  <p className="text-caption text-white/60">A receber</p>
                  <p className="mt-1 text-title tabular">R$ 1.720</p>
                </div>
                <div className="rounded-field border border-white/10 bg-white/5 p-3">
                  <p className="text-caption text-white/60">OS atrasadas</p>
                  <p className="mt-1 text-title tabular">1</p>
                </div>
              </div>
              <p className="mt-4 text-caption text-white/50">
                A gota sobre a linha do assento: limpeza + estofado.
              </p>
            </div>
          </div>
        </section>

        <div className="mt-12 flex flex-col gap-10">
          <Section
            id="cores"
            index="01 · Fundamentos"
            title="Cores"
            description="Treze tokens semânticos por tema. Verde, âmbar, vermelho e azul existem apenas para status, alertas e validação."
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {colorTokens.map((color) => (
                <div key={color.token} className="overflow-hidden rounded-card border border-border bg-surface shadow-e1">
                  <div className={`h-16 ${color.className}`} aria-hidden="true" />
                  <div className="p-3">
                    <p className="text-body font-semibold text-fg">{color.name}</p>
                    <p className="text-caption text-fg-soft">{color.usage}</p>
                    <p className="mt-1 font-mono text-caption text-fg-muted">{color.token}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <Card className="p-5">
                <DemoLabel>Badges tonais · tema claro/escuro</DemoLabel>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge status="orcada" />
                  <StatusBadge status="aprovada" />
                  <StatusBadge status="em_lavagem" />
                  <StatusBadge status="em_reforma" />
                  <StatusBadge status="pronta" />
                  <StatusBadge status="entregue" />
                  <StatusBadge status="atrasada" />
                  <StatusBadge status="cancelada" />
                </div>
              </Card>
              <Card className="p-5">
                <DemoLabel>Uso disciplinado</DemoLabel>
                <p className="text-body text-fg-soft">
                  Nenhum estado vira decoração. A cor do status acompanha o ponto e o texto — nunca é o único sinal.
                  Contraste mínimo de <strong className="text-fg">4,5:1</strong> em texto e{" "}
                  <strong className="text-fg">3:1</strong> em bordas de controle, nos dois temas.
                </p>
              </Card>
            </div>
          </Section>

          <Section
            id="tipografia"
            index="02 · Fundamentos"
            title="Tipografia · Manrope"
            description="Cinco níveis, com entrelinha generosa e tamanhos em rem para respeitar o zoom do navegador."
          >
            <Card className="divide-y divide-border">
              {typeScale.map((type) => (
                <div key={type.label} className="grid gap-2 p-5 sm:grid-cols-[180px_1fr] sm:items-baseline">
                  <div>
                    <p className="text-caption font-semibold text-fg-soft">{type.label}</p>
                    <p className="mt-0.5 text-caption text-fg-muted">{type.note}</p>
                  </div>
                  <p className={type.token}>{type.sample}</p>
                </div>
              ))}
            </Card>
          </Section>

          <Section
            id="botoes"
            index="03 · Componentes"
            title="Botões"
            description="Pílula, alvo mínimo de 44 px e estados completos. O primário carrega a ação que faz o negócio andar."
          >
            <Card className="flex flex-col gap-6 p-6">
              <div>
                <DemoLabel>Variantes</DemoLabel>
                <div className="flex flex-wrap items-center gap-3">
                  <Button>Salvar orçamento</Button>
                  <Button variant="secondary">Nova OS</Button>
                  <Button variant="text">Cancelar</Button>
                  <Button variant="destructive">Cancelar OS</Button>
                  <IconButton label="Buscar clientes" variant="secondary">
                    <Search className="size-4" aria-hidden="true" />
                  </IconButton>
                </div>
              </div>
              <div>
                <DemoLabel>Estados</DemoLabel>
                <div className="flex flex-wrap items-center gap-3">
                  <Button loading>Salvando</Button>
                  <Button disabled>Desabilitado</Button>
                  <Button variant="secondary" loading>
                    Enviando
                  </Button>
                  <Button variant="secondary" disabled>
                    Sem permissão
                  </Button>
                </div>
              </div>
            </Card>
          </Section>

          <Section
            id="badges"
            index="04 · Componentes"
            title="Status da OS e do orçamento"
            description="Um mapa único de rótulo, tom e significado. Atrasada é derivada do prazo; Cancelada é uma extensão neutra."
          >
            <Card className="flex flex-col gap-6 p-6">
              <div>
                <DemoLabel>Ordem de serviço</DemoLabel>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge status="orcada" />
                  <StatusBadge status="aprovada" />
                  <StatusBadge status="em_lavagem" />
                  <StatusBadge status="em_reforma" />
                  <StatusBadge status="pronta" />
                  <StatusBadge status="entregue" />
                  <StatusBadge status="atrasada" />
                  <StatusBadge status="cancelada" />
                </div>
              </div>
              <div>
                <DemoLabel>Orçamento</DemoLabel>
                <div className="flex flex-wrap gap-2">
                  <QuoteStatusBadge status="rascunho" />
                  <QuoteStatusBadge status="enviado" />
                  <QuoteStatusBadge status="aprovado" />
                  <QuoteStatusBadge status="recusado" />
                  <QuoteStatusBadge status="expirado" />
                </div>
              </div>
            </Card>
          </Section>

          <Section
            id="campos"
            index="05 · Componentes"
            title="Campos"
            description="Rótulo acima, borda de controle, mensagem abaixo. Erro e sucesso usam cor e texto; foco tem anel de destaque."
          >
            <Card className="flex flex-col gap-6 p-6">
              <div className="grid gap-6 sm:grid-cols-2">
                <TextField label="Cliente" defaultValue="Ana Martins" />
                <TextField label="CNPJ" placeholder="Preenchido pela consulta" disabled />
                <TextField label="E-mail" defaultValue="ana.martins@email.com" optional />
                <ReadOnlyField
                  label="CNPJ preenchido pela assinatura"
                  value="12.345.678/0001-81"
                  hint="Use “Editar manualmente” para liberar o campo."
                />
              </div>
              <ShowcaseFields />
              <div className="max-w-sm">
                <DemoLabel>Estado de foco</DemoLabel>
                <div className="flex min-h-11 items-center rounded-field border border-accent bg-surface px-3 text-body text-fg outline-2 outline-accent outline-offset-0">
                  Telefone com foco visível
                </div>
              </div>
            </Card>
          </Section>

          <Section
            id="cards"
            index="06 · Componentes"
            title="Indicadores e navegação"
            description="O card KPI usa seta além da cor. A navegação ativa tem fundo de superfície e aria-current."
          >
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Faturamento do mês"
                value="R$ 30.240"
                icon={Wallet}
                trend={{ text: "+7,5% vs mês passado", direction: "up", sentiment: "good" }}
              />
              <KpiCard
                label="OS abertas"
                value="18"
                icon={ClipboardCheck}
                trend={{ text: "4 começam hoje", direction: "flat", sentiment: "neutral" }}
              />
              <KpiCard
                label="OS atrasadas"
                value="3"
                icon={AlertTriangle}
                trend={{ text: "2 acima de 24 h", direction: "down", sentiment: "bad" }}
              />
              <KpiCard
                label="Entregas de hoje"
                value="6"
                icon={Truck}
                footnote="2 sem horário definido"
              />
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[320px_1fr]">
              <Card className="p-3">
                <DemoLabel>Menu lateral</DemoLabel>
                <nav aria-label="Exemplo de navegação">
                  <ul className="flex flex-col gap-1">
                    {[
                      { label: "Início", Icon: Home, active: true },
                      { label: "Clientes", Icon: Users, active: false },
                      { label: "Ordens", Icon: ClipboardCheck, active: false },
                      { label: "Agenda", Icon: Calendar, active: false },
                    ].map(({ label, Icon, active }) => (
                      <li key={label}>
                        <span
                          className={
                            active
                              ? "flex min-h-11 items-center gap-3 rounded-field border border-border bg-surface px-3 text-body font-semibold text-fg shadow-e1"
                              : "flex min-h-11 items-center gap-3 rounded-field px-3 text-body text-fg-soft"
                          }
                          aria-current={active ? "page" : undefined}
                        >
                          <Icon className={active ? "size-4 text-accent" : "size-4"} strokeWidth={1.8} aria-hidden="true" />
                          {label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </nav>
              </Card>

              <Card className="p-5">
                <CardHeader
                  title="Serviços que começam hoje"
                  description="Quinta-feira, 10 de dezembro"
                  action={<Badge tone="accent">4 serviços</Badge>}
                />
                <ol className="mt-4 flex flex-col divide-y divide-border">
                  {[
                    { time: "08:00", name: "Juliana Castro", piece: "Sofá 3 lugares · lavagem + reforma", status: "em_lavagem" as const },
                    { time: "12:00", name: "Beatriz Lima", piece: "Colchão casal", status: "pronta" as const },
                    { time: "15:00", name: "Ana Martins", piece: "Sofá 3 lugares + impermeabilização", status: "em_lavagem" as const },
                  ].map((entry) => (
                    <li key={entry.time} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="w-10 shrink-0 text-caption font-semibold text-fg-soft tabular">{entry.time}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-body font-semibold text-fg">{entry.name}</p>
                        <p className="text-caption text-fg-soft">{entry.piece}</p>
                      </div>
                      <StatusBadge status={entry.status} />
                    </li>
                  ))}
                </ol>
              </Card>
            </div>
          </Section>

          <Section
            id="tabela"
            index="07 · Componentes"
            title="Tabela e progresso"
            description="Cabeçalho em caixa alta, linhas com hover e status legível. A barra de etapas traduz o macro em operação."
          >
            <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
              <TableWrap>
                <Table caption="Exemplo de lista de ordens de serviço">
                  <THead>
                    <TR>
                      <TH>OS / cliente</TH>
                      <TH>Status</TH>
                      <TH align="right">Hora</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {[
                      { piece: "Sofá 3 lugares", name: "Ana M.", status: "em_lavagem" as const, time: "15:00" },
                      { piece: "Poltrona", name: "Carlos R.", status: "em_reforma" as const, time: "17:30" },
                      { piece: "Colchão casal", name: "Bia L.", status: "pronta" as const, time: "12:00" },
                    ].map((row) => (
                      <TR key={row.name} interactive>
                        <TD>
                          <span className="font-semibold text-fg">{row.piece}</span>
                          <span className="text-fg-soft"> · {row.name}</span>
                        </TD>
                        <TD>
                          <StatusBadge status={row.status} />
                        </TD>
                        <TD align="right" className="tabular">
                          {row.time}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>

              <Card className="p-5">
                <CardHeader title="Etapas da OS" description="Higienização e reforma podem coexistir" />
                <Stepper
                  className="mt-5"
                  items={[
                    { stage: "higienizacao", services: ["lavagem", "reforma"] },
                    { stage: "secagem", services: ["reforma"] },
                  ]}
                />
                <div className="mt-5 rounded-card border border-border bg-surface-sunken p-3">
                  <p className="text-caption text-fg-soft">
                    Status macro: <strong className="text-fg">Em lavagem</strong> (ramo de menor progresso).
                  </p>
                </div>
              </Card>
            </div>
          </Section>

          <Section
            id="overlays"
            index="08 · Componentes"
            title="Sobreposições"
            description="Toast, modal, drawer e dropdown com camadas, foco preso, Esc e retorno de foco ao gatilho."
          >
            <Card className="p-6">
              <ShowcaseInteractive />
            </Card>
          </Section>

          <Section
            id="estados"
            index="09 · Componentes"
            title="Estados de interface"
            description="Toda tela de dados tem vazio, carregando e erro — sem perda de layout e com um próximo passo claro."
          >
            <div className="grid gap-4 lg:grid-cols-3">
              <EmptyState
                compact
                title="Nenhum orçamento ainda"
                description="Crie o primeiro para enviar ao cliente por WhatsApp."
                action={<Button size="sm">Novo orçamento</Button>}
              />
              <div>
                <DemoLabel>Carregando</DemoLabel>
                <TableSkeleton rows={3} columns={3} />
              </div>
              <ErrorState
                kind="plan"
                title="Limite do plano atingido"
                description="Você chegou ao limite de OS deste mês. Faça upgrade para continuar sem perder dados."
                action={<Button size="sm">Ver planos</Button>}
              />
            </div>
          </Section>

          <Section
            id="icones"
            index="10 · Fundamentos"
            title="Ícones · Lucide"
            description="24 px, traço 1,8, pontas redondas. Ícone isolado sempre com rótulo visível ou aria-label."
          >
            <Card className="grid grid-cols-3 gap-4 p-6 sm:grid-cols-4 lg:grid-cols-6">
              {iconSet.map(({ name, Icon }) => (
                <div key={name} className="flex flex-col items-center gap-2 rounded-field border border-border p-3">
                  <Icon className="size-6 text-fg" strokeWidth={1.8} aria-hidden="true" />
                  <span className="text-caption text-fg-soft">{name}</span>
                </div>
              ))}
            </Card>
          </Section>

          <Section
            id="fundamentos"
            index="11 · Fundamentos"
            title="Raios, elevação, espaço e movimento"
            description="8 para campos, 14 para cards, 22 para modais, pílula para ações. Escala de 4 a 72 px."
          >
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-5">
                <DemoLabel>Raios</DemoLabel>
                <div className="flex flex-wrap items-end gap-3">
                  {[
                    { label: "8", className: "rounded-field size-16" },
                    { label: "14", className: "rounded-card size-16" },
                    { label: "22", className: "rounded-modal size-16" },
                    { label: "pílula", className: "rounded-pill h-10 w-20" },
                  ].map((radius) => (
                    <div key={radius.label} className="text-center">
                      <div className={`border border-border bg-surface-sunken ${radius.className}`} aria-hidden="true" />
                      <p className="mt-1 text-caption text-fg-muted">{radius.label}</p>
                    </div>
                  ))}
                </div>
              </Card>
              <Card className="p-5">
                <DemoLabel>Elevação</DemoLabel>
                <div className="flex items-end gap-3">
                  {[
                    { label: "e1", className: "shadow-e1" },
                    { label: "e2", className: "shadow-e2" },
                    { label: "e3", className: "shadow-e3" },
                  ].map((level) => (
                    <div key={level.label} className="text-center">
                      <div className={`size-16 rounded-card border border-border bg-surface ${level.className}`} aria-hidden="true" />
                      <p className="mt-1 text-caption text-fg-muted">{level.label}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-caption text-fg-soft">No escuro, a borda carrega a profundidade.</p>
              </Card>
              <Card className="p-5">
                <DemoLabel>Espaço</DemoLabel>
                <div className="flex flex-col gap-1.5">
                  {[4, 8, 12, 16, 24, 32, 48, 72].map((space) => (
                    <div key={space} className="flex items-center gap-3">
                      <span className="w-8 text-right text-caption text-fg-muted tabular">{space}</span>
                      <span className="h-2 rounded-pill bg-accent" style={{ width: space }} aria-hidden="true" />
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <Card className="mt-4 p-5">
              <DemoLabel>Movimento</DemoLabel>
              <p className="text-body text-fg-soft">
                Hover e foco em <strong className="text-fg">120 ms</strong>, menus e toasts em{" "}
                <strong className="text-fg">200 ms</strong>, modal e gaveta em{" "}
                <strong className="text-fg">320 ms</strong>, ondulação de clique em{" "}
                <strong className="text-fg">600 ms</strong> e ondas de 2,4 s a 6 s. Curvas{" "}
                <code className="rounded-xs bg-surface-sunken px-1.5 py-0.5 text-caption text-fg">
                  cubic-bezier(.22,1,.36,1)
                </code>{" "}
                nas entradas e{" "}
                <code className="rounded-xs bg-surface-sunken px-1.5 py-0.5 text-caption text-fg">
                  cubic-bezier(.65,0,.35,1)
                </code>{" "}
                nos loops. Botões respondem com ripple no ponteiro e carregam com espuma de três bolhas; com{" "}
                <strong className="text-fg">prefers-reduced-motion</strong>, animações e transições são desligadas e o
                conteúdo permanece no estado final.
              </p>
            </Card>
          </Section>

          <Section
            id="telas"
            index="12 · Produto"
            title="Aplicação"
            description="A fundação está pronta. As telas do produto entram nas próximas fases, usando exatamente estes tokens."
          >
            <div className="overflow-hidden rounded-card border border-border bg-surface shadow-e1">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <PageHeader
                  title="Bom dia, Marcos"
                  description="Quinta-feira, 10 de dezembro · 4 serviços começam hoje"
                  eyebrow="Início"
                />
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm">
                    Ver agenda
                  </Button>
                  <Button size="sm">Nova OS</Button>
                </div>
              </div>
              <div className="grid gap-4 bg-canvas p-5 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Faturamento do mês"
                  value="R$ 30.240"
                  icon={Wallet}
                  trend={{ text: "+7,5% vs mês passado", direction: "up", sentiment: "good" }}
                />
                <KpiCard label="OS abertas" value="18" icon={ClipboardCheck} footnote="4 começam hoje" />
                <KpiCard label="OS atrasadas" value="3" icon={AlertTriangle} footnote="Requer atenção hoje" />
                <KpiCard label="Entregas de hoje" value="6" icon={Truck} footnote="2 sem horário definido" />
              </div>
            </div>
          </Section>
        </div>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
          <div className="flex items-center gap-3">
            <LogoMark size={24} />
            <p className="text-caption text-fg-soft">
              Lavô Design System · tokens extraídos do PDF oficial · Manrope · Lucide 24 px
            </p>
          </div>
          <Link href="/" className="rounded-pill px-3 py-2 text-caption font-semibold text-accent transition-fast hover:bg-accent-soft/60">
            Ir para o produto
          </Link>
        </footer>
      </main>
    </div>
  );
}
