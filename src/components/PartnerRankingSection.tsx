import { motion } from 'motion/react';
import type { PainelSummaryRow, PartnerRankingItem } from '../types/commercial';
import { formatPercentPtBr } from '../services/metrics';

interface PartnerRankingSectionProps {
  ranking: PartnerRankingItem[];
  painelRows?: PainelSummaryRow[];
  hasActiveFilters?: boolean;
}

export function PartnerRankingSection({
  ranking,
  painelRows = [],
  hasActiveFilters = false,
}: PartnerRankingSectionProps) {
  const mirrorPainelRows = !hasActiveFilters && painelRows.length > 0;

  const productSummaryRows = mirrorPainelRows
    ? painelRows
    : ranking.flatMap((item) => [
        {
          partner: item.partner,
          product: 'In Company' as const,
          ...item.byProduct.inCompany,
        },
        {
          partner: item.partner,
          product: 'Plataforma Cerutti' as const,
          ...item.byProduct.plataformaCerutti,
        },
      ]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5"
    >
      {/* Ranking Comparativo */}
      <section
        aria-label="Ranking comparativo das parceiras"
        className="rounded-xl border border-slate-200/80 bg-white overflow-hidden"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-[#242857]">
              Ranking comparativo das parceiras
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ordenado por vendas fechadas e conversão sobre reuniões realizadas
            </p>
          </div>
          <span className="text-[11px] text-slate-400 whitespace-nowrap">
            {painelRows.length > 0
              ? 'Sincronizado com a aba Painel'
              : 'Néria vs. Tauani'}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {ranking.map((item) => {
            const isLeader = item.rank === 1 && item.sales > 0;
            return (
              <div
                key={item.partner}
                data-testid={`partner-rank-${item.partner}`}
                className="px-5 py-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center hover:bg-[#FCFCFE] transition-colors duration-150"
              >
                <div className="lg:col-span-4 flex items-center gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-medium ${
                      isLeader
                        ? 'bg-[#74B42A]/15 text-[#497516]'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {item.rank}º
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-[#242857]">
                      {item.partner}
                    </h3>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {item.canceled} {item.canceled === 1 ? 'cancelada' : 'canceladas'} ·{' '}
                      {item.noShow} {item.noShow === 1 ? 'falta' : 'faltas'}
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <span className="block text-[11px] text-slate-400">Agendadas</span>
                    <span className="text-sm font-medium text-[#242857] tabular-nums">
                      {item.scheduled}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400">Realizadas</span>
                    <span className="text-sm font-medium text-[#242857] tabular-nums">
                      {item.completed}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400">Presença</span>
                    <span className="text-sm font-medium text-[#242857] tabular-nums">
                      {formatPercentPtBr(item.attendanceRate)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400">Vendas</span>
                    <span className="text-sm font-medium text-[#52821B] tabular-nums">
                      {item.sales}
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-400 text-[11px]">Conversão</span>
                    <span className="font-medium text-[#242857] tabular-nums">
                      {formatPercentPtBr(item.conversionRate)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#74B42A] transition-all duration-200"
                      style={{
                        width: `${Math.min(100, Math.max(0, item.conversionRate))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Detalhamento por Produto / Espelho da aba Painel */}
      <section
        aria-label="Desempenho por produto"
        className="rounded-xl border border-slate-200/80 bg-white overflow-hidden"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-[#242857]">
              Desempenho por linha de produto
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {mirrorPainelRows
                ? 'Espelho direto da aba Painel (Parceira, Produto, Agendadas, Realizadas e Venda)'
                : 'Comparação entre In Company e Plataforma Cerutti conforme os filtros ativos'}
            </p>
          </div>
          {mirrorPainelRows && (
            <span className="text-[11px] text-slate-400 whitespace-nowrap">
              Aba Painel
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                <th scope="col" className="py-3 pl-5 pr-3">
                  Parceira
                </th>
                <th scope="col" className="py-3 px-3">
                  Produto
                </th>
                <th scope="col" className="py-3 px-3 text-right">
                  Agendadas
                </th>
                <th scope="col" className="py-3 px-3 text-right">
                  Realizadas
                </th>
                <th scope="col" className="py-3 px-3 text-right">
                  Venda
                </th>
                <th scope="col" className="py-3 pl-3 pr-5 text-right">
                  Conversão
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productSummaryRows.map((row, idx) => {
                const conv = row.completed > 0 ? (row.sales / row.completed) * 100 : 0;
                return (
                  <tr
                    key={`${row.partner}-${row.product}-${idx}`}
                    className="hover:bg-[#FCFCFE] transition-colors duration-150"
                  >
                    <td className="py-3 pl-5 pr-3 font-medium text-[#242857]">
                      {row.partner}
                    </td>
                    <td className="py-3 px-3 text-slate-600">{row.product}</td>
                    <td className="py-3 px-3 text-right text-slate-700 tabular-nums">
                      {row.scheduled}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-700 tabular-nums">
                      {row.completed}
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-[#52821B] tabular-nums">
                      {row.sales}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right font-medium text-[#242857] tabular-nums">
                      {formatPercentPtBr(conv)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </motion.div>
  );
}
