import { motion } from 'motion/react';
import type { CommercialKPIs } from '../types/commercial';
import { AnimatedCounter } from './AnimatedCounter';

interface KpiGridProps {
  kpis: CommercialKPIs;
}

export function KpiGrid({ kpis }: KpiGridProps) {
  const metrics = [
    {
      id: 'total-scheduled',
      label: 'Reuniões agendadas',
      value: kpis.totalScheduled,
      decimals: 0,
      suffix: '',
      detail: `${kpis.pending} pendentes · ${kpis.noShow} faltas`,
      highlight: false,
    },
    {
      id: 'completed',
      label: 'Reuniões realizadas',
      value: kpis.completed,
      decimals: 0,
      suffix: '',
      detail: 'Exclui canceladas e faltas',
      highlight: false,
    },
    {
      id: 'canceled',
      label: 'Reuniões canceladas',
      value: kpis.canceled,
      decimals: 0,
      suffix: '',
      detail: 'Fora da conversão',
      highlight: false,
    },
    {
      id: 'closed-sales',
      label: 'Vendas fechadas',
      value: kpis.closedSales,
      decimals: 0,
      suffix: '',
      detail: `Em ${kpis.completed} realizadas`,
      highlight: true,
    },
    {
      id: 'attendance-rate',
      label: 'Comparecimento',
      value: kpis.attendanceRate,
      decimals: 1,
      suffix: '%',
      detail:
        kpis.attendanceEligibleCount > 0
          ? `${kpis.completed} de ${kpis.attendanceEligibleCount} concluídas`
          : 'Sem concluídas',
      highlight: false,
    },
    {
      id: 'conversion-rate',
      label: 'Conversão em vendas',
      value: kpis.conversionRate,
      decimals: 1,
      suffix: '%',
      detail:
        kpis.completed > 0
          ? `${kpis.closedSales} de ${kpis.completed} realizadas`
          : 'Sem realizadas',
      highlight: true,
    },
  ];

  return (
    <motion.section
      aria-label="Indicadores principais"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-200/70 grid grid-cols-1 gap-px sm:grid-cols-2 lg:grid-cols-3"
    >
      {metrics.map((metric) => (
        <article
          key={metric.id}
          data-testid={`kpi-card-${metric.id}`}
          className="bg-white px-5 py-4 transition-colors duration-150 hover:bg-[#FCFCFE]"
        >
          <p className="text-xs font-normal text-slate-500">{metric.label}</p>
          <div className="mt-1.5 flex items-baseline justify-between gap-3">
            <p
              className={`text-2xl font-medium tracking-tight ${
                metric.highlight ? 'text-[#52821B]' : 'text-[#242857]'
              }`}
            >
              <AnimatedCounter
                value={metric.value}
                decimals={metric.decimals}
                suffix={metric.suffix}
              />
            </p>
            <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
              {metric.detail}
            </span>
          </div>
        </article>
      ))}
    </motion.section>
  );
}
