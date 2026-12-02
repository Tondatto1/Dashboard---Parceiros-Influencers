import { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Clock, UserX, XCircle } from 'lucide-react';
import type {
  ChartGranularity,
  MeetingStatus,
  PartnerProductBarDatum,
  StatusDistributionItem,
  TimeSeriesPoint,
} from '../types/commercial';
import { formatPercentPtBr } from '../services/metrics';

interface ChartsSectionProps {
  partnerProductData: PartnerProductBarDatum[];
  timeSeriesData: TimeSeriesPoint[];
  granularity: ChartGranularity;
  onGranularityChange: (g: ChartGranularity) => void;
  statusDistribution: StatusDistributionItem[];
  totalCount: number;
}

const STATUS_ICON_MAP: Record<MeetingStatus, typeof CheckCircle2> = {
  Realizada: CheckCircle2,
  Agendada: Clock,
  'Não compareceu': UserX,
  Cancelada: XCircle,
};

export function ChartsSection({
  partnerProductData,
  timeSeriesData,
  granularity,
  onGranularityChange,
  statusDistribution,
  totalCount,
}: ChartsSectionProps) {
  const [hoveredBar, setHoveredBar] = useState<{
    partner: string;
    product: string;
    value: number;
  } | null>(null);

  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);
  const [hoveredStatus, setHoveredStatus] = useState<MeetingStatus | null>(null);

  const maxBarValue = Math.max(
    4,
    ...partnerProductData.flatMap((d) => [d.inCompany, d.plataformaCerutti]),
  );

  // Line Chart dimensions
  const svgW = 540;
  const svgH = 190;
  const padL = 28;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxLineValue = Math.max(
    4,
    ...timeSeriesData.flatMap((d) => [d.scheduled, d.completed, d.sales]),
  );

  const getPointX = (idx: number) => {
    if (timeSeriesData.length <= 1) return padL + plotW / 2;
    return padL + (idx / (timeSeriesData.length - 1)) * plotW;
  };

  const getPointY = (val: number) => {
    return padT + plotH - (val / maxLineValue) * plotH;
  };

  const buildPath = (accessor: (d: TimeSeriesPoint) => number) => {
    if (timeSeriesData.length === 0) return '';
    return timeSeriesData
      .map(
        (d, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${getPointX(idx).toFixed(1)} ${getPointY(accessor(d)).toFixed(1)}`,
      )
      .join(' ');
  };

  const buildAreaPath = (accessor: (d: TimeSeriesPoint) => number) => {
    if (timeSeriesData.length === 0) return '';
    const line = buildPath(accessor);
    const lastX = getPointX(timeSeriesData.length - 1).toFixed(1);
    const firstX = getPointX(0).toFixed(1);
    const baseY = (padT + plotH).toFixed(1);
    return `${line} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  };

  // Donut geometry (slim & minimalist)
  const donutSize = 148;
  const donutStroke = 14;
  const donutRadius = (donutSize - donutStroke) / 2;
  const donutCircumference = 2 * Math.PI * donutRadius;

  let cumulativeOffset = 0;
  const donutSegments = statusDistribution.map((item) => {
    const segLength =
      totalCount > 0 ? (item.count / totalCount) * donutCircumference : 0;
    const offset = cumulativeOffset;
    cumulativeOffset += segLength;
    return {
      ...item,
      segLength,
      offset,
    };
  });

  const activePoint =
    hoveredPointIdx !== null && timeSeriesData[hoveredPointIdx]
      ? timeSeriesData[hoveredPointIdx]
      : null;

  return (
    <section
      aria-label="Gráficos e visualizações"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      {/* 1. Gráfico de linhas: Evolução semanal e mensal */}
      <motion.article
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
        className="lg:col-span-8 rounded-xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-[#242857]">
              Evolução dos agendamentos
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums min-h-[16px]">
              {activePoint
                ? `${activePoint.label} · ${activePoint.scheduled} agendadas · ${activePoint.completed} realizadas · ${activePoint.sales} vendas`
                : 'Agendadas e realizadas ao longo do tempo'}
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#242857]" aria-hidden="true" />
                <span>Agendadas</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#74B42A]" aria-hidden="true" />
                <span>Realizadas</span>
              </span>
            </div>

            <div
              role="group"
              aria-label="Granularidade temporal"
              className="inline-flex items-center rounded-lg bg-slate-100/80 p-0.5 border border-slate-200/60"
            >
              <button
                type="button"
                onClick={() => onGranularityChange('weekly')}
                aria-pressed={granularity === 'weekly'}
                className={`rounded-md px-2.5 py-1 text-[11px] transition-colors duration-150 whitespace-nowrap ${
                  granularity === 'weekly'
                    ? 'bg-white font-medium text-[#242857] shadow-2xs'
                    : 'text-slate-500 hover:text-[#242857]'
                }`}
              >
                Semanal
              </button>
              <button
                type="button"
                onClick={() => onGranularityChange('monthly')}
                aria-pressed={granularity === 'monthly'}
                className={`rounded-md px-2.5 py-1 text-[11px] transition-colors duration-150 whitespace-nowrap ${
                  granularity === 'monthly'
                    ? 'bg-white font-medium text-[#242857] shadow-2xs'
                    : 'text-slate-500 hover:text-[#242857]'
                }`}
              >
                Mensal
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 w-full">
          {timeSeriesData.length === 0 ? (
            <div className="flex h-[190px] items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
              Sem dados suficientes para o período selecionado.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label="Gráfico de linha de evolução semanal ou mensal dos agendamentos"
            >
              {/* Minimal horizontal gridlines (only 0, 50%, 100%) */}
              {[0, 0.5, 1].map((ratio) => {
                const y = padT + plotH * (1 - ratio);
                const tickVal = Math.round(maxLineValue * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="#F1F5F9"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      fill="#94A3B8"
                      className="font-mono"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              <path
                d={buildAreaPath((d) => d.scheduled)}
                fill="#242857"
                fillOpacity="0.04"
              />

              <motion.path
                key={`sched-${granularity}-${timeSeriesData.length}`}
                initial={{ pathLength: 0.25, opacity: 0.6 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                d={buildPath((d) => d.scheduled)}
                fill="none"
                stroke="#242857"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <motion.path
                key={`comp-${granularity}-${timeSeriesData.length}`}
                initial={{ pathLength: 0.25, opacity: 0.6 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.25, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
                d={buildPath((d) => d.completed)}
                fill="none"
                stroke="#74B42A"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {timeSeriesData.map((point, idx) => {
                const cx = getPointX(idx);
                const cySched = getPointY(point.scheduled);
                const cyComp = getPointY(point.completed);
                const isHovered = hoveredPointIdx === idx;

                return (
                  <g
                    key={point.key}
                    onMouseEnter={() => setHoveredPointIdx(idx)}
                    onMouseLeave={() => setHoveredPointIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - 18}
                      y={padT}
                      width="36"
                      height={plotH + 20}
                      fill="transparent"
                    />
                    {isHovered && (
                      <line
                        x1={cx}
                        y1={padT}
                        x2={cx}
                        y2={padT + plotH}
                        stroke="#E2E8F0"
                        strokeDasharray="2 2"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cySched}
                      r={isHovered ? 4.5 : 3}
                      fill="#242857"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={cx}
                      cy={cyComp}
                      r={isHovered ? 4.5 : 3}
                      fill="#74B42A"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <text
                      x={cx}
                      y={svgH - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fill={isHovered ? '#242857' : '#94A3B8'}
                      fontWeight={isHovered ? '500' : '400'}
                    >
                      {point.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </motion.article>

      {/* 2. Gráfico de barras: Agendamentos por parceira e produto */}
      <motion.article
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
        className="lg:col-span-4 rounded-xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between"
      >
        <div>
          <h2 className="text-sm font-medium text-[#242857]">
            Parceira por produto
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 min-h-[16px] tabular-nums">
            {hoveredBar
              ? `${hoveredBar.partner} · ${hoveredBar.product}: ${hoveredBar.value}`
              : 'Agendamentos por frente'}
          </p>

          <div className="mt-3 flex items-center gap-3.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-[#242857]" aria-hidden="true" />
              <span>In Company</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-[#74B42A]" aria-hidden="true" />
              <span>Plataforma Cerutti</span>
            </span>
          </div>
        </div>

        <div className="mt-5">
          <div className="grid grid-cols-2 gap-4 items-end border-b border-slate-100 pb-2 px-2 h-[155px]">
            {partnerProductData.map((row) => {
              const inCompanyH = (row.inCompany / maxBarValue) * 115;
              const ceruttiH = (row.plataformaCerutti / maxBarValue) * 115;

              return (
                <div key={row.partner} className="flex flex-col items-center">
                  <div className="flex items-end justify-center gap-2.5 h-[135px]">
                    <div className="flex flex-col items-center gap-1">
                      <span className="text-[11px] font-medium text-[#242857] tabular-nums">
                        {row.inCompany}
                      </span>
                      <motion.button
                        type="button"
                        aria-label={`${row.partner}, In Company: ${row.inCompany} agendamentos`}
                        initial={{ height: 0 }}
                        animate={{ height: Math.max(4, inCompanyH) }}
                        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                        onMouseEnter={() =>
                          setHoveredBar({
                            partner: row.partner,
                            product: 'In Company',
                            value: row.inCompany,
                          })
                        }
                        onMouseLeave={() => setHoveredBar(null)}
                        onFocus={() =>
                          setHoveredBar({
                            partner: row.partner,
                            product: 'In Company',
                            value: row.inCompany,
                          })
                        }
                        onBlur={() => setHoveredBar(null)}
                        className="w-8 rounded-t bg-[#242857] hover:bg-[#1A1D42] transition-colors duration-150 cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      <span className="text-[11px] font-medium text-[#52821B] tabular-nums">
                        {row.plataformaCerutti}
                      </span>
                      <motion.button
                        type="button"
                        aria-label={`${row.partner}, Plataforma Cerutti: ${row.plataformaCerutti} agendamentos`}
                        initial={{ height: 0 }}
                        animate={{ height: Math.max(4, ceruttiH) }}
                        transition={{ duration: 0.25, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
                        onMouseEnter={() =>
                          setHoveredBar({
                            partner: row.partner,
                            product: 'Plataforma Cerutti',
                            value: row.plataformaCerutti,
                          })
                        }
                        onMouseLeave={() => setHoveredBar(null)}
                        onFocus={() =>
                          setHoveredBar({
                            partner: row.partner,
                            product: 'Plataforma Cerutti',
                            value: row.plataformaCerutti,
                          })
                        }
                        onBlur={() => setHoveredBar(null)}
                        className="w-8 rounded-t bg-[#74B42A] hover:bg-[#639C22] transition-colors duration-150 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-4 px-2 pt-2.5 text-center">
            {partnerProductData.map((row) => (
              <div key={row.partner}>
                <p className="text-xs font-medium text-[#242857]">{row.partner}</p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {row.total} total
                </p>
              </div>
            ))}
          </div>
        </div>
      </motion.article>

      {/* 3. Gráfico de rosca: Distribuição dos status */}
      <motion.article
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        className="lg:col-span-12 rounded-xl border border-slate-200/80 bg-white p-5"
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div
              className="relative shrink-0"
              style={{ width: donutSize, height: donutSize }}
            >
              <svg
                width={donutSize}
                height={donutSize}
                viewBox={`0 0 ${donutSize} ${donutSize}`}
                role="img"
                aria-label="Gráfico de rosca da distribuição de status das reuniões"
              >
                <circle
                  cx={donutSize / 2}
                  cy={donutSize / 2}
                  r={donutRadius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth={donutStroke}
                />

                {donutSegments.map((seg) => {
                  if (seg.segLength <= 0) return null;
                  const isHighlighted = hoveredStatus === seg.status;
                  return (
                    <motion.circle
                      key={seg.status}
                      cx={donutSize / 2}
                      cy={donutSize / 2}
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHighlighted ? donutStroke + 3 : donutStroke}
                      strokeDasharray={`${seg.segLength} ${donutCircumference}`}
                      strokeDashoffset={-seg.offset}
                      transform={`rotate(-90 ${donutSize / 2} ${donutSize / 2})`}
                      initial={{ opacity: 0.5 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.22 }}
                      onMouseEnter={() => setHoveredStatus(seg.status)}
                      onMouseLeave={() => setHoveredStatus(null)}
                      className="cursor-pointer transition-all duration-150"
                    />
                  );
                })}
              </svg>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-medium text-[#242857] tabular-nums">
                  {totalCount}
                </span>
                <span className="text-[11px] text-slate-400">Reuniões</span>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-medium text-[#242857]">
                Distribuição dos status
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 max-w-sm">
                Proporção atual entre realizadas, agendadas, canceladas e ausências.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-3 gap-x-6 flex-1 max-w-2xl">
            {statusDistribution.map((item) => {
              const Icon = STATUS_ICON_MAP[item.status];
              const isHighlighted = hoveredStatus === item.status;
              return (
                <div
                  key={item.status}
                  onMouseEnter={() => setHoveredStatus(item.status)}
                  onMouseLeave={() => setHoveredStatus(null)}
                  className={`rounded-lg px-3 py-2 transition-colors duration-150 ${
                    isHighlighted ? 'bg-slate-50' : ''
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
                    <Icon
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.status}</span>
                  </span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-lg font-medium text-[#242857] tabular-nums">
                      {item.count}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatPercentPtBr(item.percentage)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </motion.article>
    </section>
  );
}
