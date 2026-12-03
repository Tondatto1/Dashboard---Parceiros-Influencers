import { RotateCcw } from 'lucide-react';
import type {
  FilterState,
  MeetingStatus,
  PartnerName,
  PeriodFilter,
  ProductName,
} from '../types/commercial';
import { MEETING_STATUSES, PARTNERS, PRODUCTS } from '../services/metrics';

interface FilterBarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  onReset: () => void;
  filteredCount: number;
  totalCount: number;
}

function getCurrentMonthLabel(): string {
  const raw = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function FilterBar({
  filters,
  onChange,
  onReset,
  filteredCount,
  totalCount,
}: FilterBarProps) {
  const periodOptions: Array<{ value: PeriodFilter; label: string }> = [
    { value: 'all', label: 'Todo o período' },
    { value: 'current_month', label: getCurrentMonthLabel() },
    { value: '7d', label: 'Últimos 7 dias' },
    { value: '30d', label: 'Últimos 30 dias' },
    { value: '90d', label: 'Últimos 90 dias' },
  ];
  const hasActiveFilters =
    filters.partner !== 'Todas' ||
    filters.product !== 'Todos' ||
    filters.status !== 'Todos' ||
    filters.period !== 'all' ||
    filters.search.trim().length > 0;

  return (
    <section
      aria-label="Filtros do painel"
      className="flex flex-col gap-3 pb-4 border-b border-slate-200/70 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        {/* Parceira */}
        <div
          role="group"
          aria-label="Filtrar por parceira"
          className="inline-flex items-center rounded-lg bg-slate-100/80 p-0.5 border border-slate-200/60"
        >
          {(['Todas', ...PARTNERS] as Array<PartnerName | 'Todas'>).map((partner) => {
            const active = filters.partner === partner;
            return (
              <button
                key={partner}
                type="button"
                onClick={() => onChange({ ...filters, partner })}
                aria-pressed={active}
                className={`rounded-md px-2.5 py-1 text-xs transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-white font-medium text-[#242857] shadow-2xs'
                    : 'font-normal text-slate-500 hover:text-[#242857]'
                }`}
              >
                {partner === 'Todas' ? 'Todas parceiras' : partner}
              </button>
            );
          })}
        </div>

        {/* Produto */}
        <div
          role="group"
          aria-label="Filtrar por produto"
          className="inline-flex flex-wrap items-center rounded-lg bg-slate-100/80 p-0.5 border border-slate-200/60"
        >
          {(['Todos', ...PRODUCTS] as Array<ProductName | 'Todos'>).map((product) => {
            const active = filters.product === product;
            return (
              <button
                key={product}
                type="button"
                onClick={() => onChange({ ...filters, product })}
                aria-pressed={active}
                className={`rounded-md px-2.5 py-1 text-xs transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-white font-medium text-[#242857] shadow-2xs'
                    : 'font-normal text-slate-500 hover:text-[#242857]'
                }`}
              >
                {product === 'Todos' ? 'Todos produtos' : product}
              </button>
            );
          })}
        </div>

        {/* Período */}
        <select
          id="filter-period"
          aria-label="Período"
          value={filters.period}
          onChange={(e) =>
            onChange({ ...filters, period: e.target.value as PeriodFilter })
          }
          className="h-8 rounded-lg border border-slate-200/80 bg-white px-2.5 text-xs font-normal text-[#242857] hover:border-slate-300 focus:border-[#242857] focus:outline-none transition-colors duration-150"
        >
          {periodOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Status */}
        <select
          id="filter-status"
          aria-label="Status da reunião"
          value={filters.status}
          onChange={(e) =>
            onChange({
              ...filters,
              status: e.target.value as MeetingStatus | 'Todos',
            })
          }
          className="h-8 rounded-lg border border-slate-200/80 bg-white px-2.5 text-xs font-normal text-[#242857] hover:border-slate-300 focus:border-[#242857] focus:outline-none transition-colors duration-150"
        >
          <option value="Todos">Todos os status</option>
          {MEETING_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center justify-between gap-3 lg:justify-end">
        <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
          {filteredCount} de {totalCount} registros
        </span>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#242857] hover:bg-slate-100 transition-colors duration-150 whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Limpar</span>
          </button>
        )}
      </div>
    </section>
  );
}
