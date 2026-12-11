import { formatBRL } from "@/lib/format";

interface WeekPoint {
  label: string;
  range: string;
  revenueCents: number;
  expenseCents: number;
}

/** Gráfico de linhas do fluxo de caixa (SVG puro, sem dependência). */
export function CashflowChart({ data }: { data: WeekPoint[] }) {
  const width = 640;
  const height = 220;
  const padding = { top: 16, right: 16, bottom: 44, left: 52 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const max = Math.max(...data.map((entry) => Math.max(entry.revenueCents, entry.expenseCents)), 1);
  const x = (index: number) => padding.left + (data.length > 1 ? (index / (data.length - 1)) * innerWidth : innerWidth / 2);
  const y = (value: number) => padding.top + innerHeight - (value / max) * innerHeight;

  const revenuePoints = data.map((entry, index) => `${x(index)},${y(entry.revenueCents)}`).join(" ");
  const expensePoints = data.map((entry, index) => `${x(index)},${y(entry.expenseCents)}`).join(" ");
  const area = `M ${x(0)} ${padding.top + innerHeight} L ${data
    .map((entry, index) => `${x(index)} ${y(entry.revenueCents)}`)
    .join(" L ")} L ${x(data.length - 1)} ${padding.top + innerHeight} Z`;

  return (
    <div className="mt-4 w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto min-w-[520px] w-full"
        role="img"
        aria-label="Fluxo de caixa por semana: receitas e despesas"
      >
        <defs>
          <linearGradient id="cashflow-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <g key={ratio}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={padding.top + innerHeight * ratio}
              y2={padding.top + innerHeight * ratio}
              stroke="var(--border)"
              strokeDasharray="3 4"
            />
            <text
              x={padding.left - 8}
              y={padding.top + innerHeight * ratio + 4}
              textAnchor="end"
              fontSize="10"
              fill="var(--text-muted)"
            >
              {formatBRL(Math.round(max * (1 - ratio)), { compact: true })}
            </text>
          </g>
        ))}

        <path d={area} fill="url(#cashflow-fill)" />
        <polyline points={revenuePoints} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
        <polyline points={expensePoints} fill="none" stroke="var(--primary)" strokeWidth="1.8" strokeDasharray="5 4" />

        {data.map((entry, index) => (
          <g key={entry.label}>
            <circle cx={x(index)} cy={y(entry.revenueCents)} r="3" fill="var(--accent)" />
            <circle cx={x(index)} cy={y(entry.expenseCents)} r="2.5" fill="var(--primary)" />
            <text x={x(index)} y={height - 22} textAnchor="middle" fontSize="10" fill="var(--text-soft)">
              {entry.label}
            </text>
            <text x={x(index)} y={height - 10} textAnchor="middle" fontSize="9" fill="var(--text-muted)">
              {entry.range}
            </text>
          </g>
        ))}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-5 text-caption text-fg-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-pill bg-accent" aria-hidden="true" />
          Receitas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-pill bg-primary" aria-hidden="true" />
          Despesas
        </span>
      </div>
    </div>
  );
}
