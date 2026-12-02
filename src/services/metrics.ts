import type {
  AppointmentRecord,
  ChartGranularity,
  CommercialKPIs,
  FilterState,
  MeetingStatus,
  PartnerName,
  PartnerProductBarDatum,
  PartnerRankingItem,
  PeriodFilter,
  StatusDistributionItem,
  TimeSeriesPoint,
} from '../types/commercial';

export const PARTNERS: readonly PartnerName[] = ['Néria', 'Tauani'];
export const PRODUCTS = ['In Company', 'Plataforma Cerutti'] as const;
export const MEETING_STATUSES: readonly MeetingStatus[] = [
  'Agendada',
  'Realizada',
  'Cancelada',
  'Não compareceu',
];

export const STATUS_COLORS: Record<MeetingStatus, string> = {
  Realizada: '#74B42A',
  Agendada: '#242857',
  'Não compareceu': '#D97706',
  Cancelada: '#94A3B8',
};

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidIsoDate(dateStr: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

function parseIsoDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function isWithinPeriod(
  meetingDate: string,
  period: PeriodFilter,
  referenceDateIso: string,
): boolean {
  if (period === 'all') {
    return true;
  }

  if (!isValidIsoDate(meetingDate)) {
    return false;
  }

  const target = parseIsoDate(meetingDate).getTime();
  const refDate = parseIsoDate(referenceDateIso);

  if (period === 'current_month') {
    const targetDate = parseIsoDate(meetingDate);
    return (
      targetDate.getFullYear() === refDate.getFullYear() &&
      targetDate.getMonth() === refDate.getMonth()
    );
  }

  const daysMap: Record<Exclude<PeriodFilter, 'all' | 'current_month'>, number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
  };

  const days = daysMap[period];
  const minDate = new Date(refDate);
  minDate.setDate(minDate.getDate() - days);

  const maxDate = new Date(refDate);
  maxDate.setDate(maxDate.getDate() + 14);

  return target >= minDate.getTime() && target <= maxDate.getTime();
}

export function filterAppointments(
  records: readonly AppointmentRecord[],
  filters: FilterState,
  referenceDateIso = getTodayIsoDate(),
): AppointmentRecord[] {
  const normalizedQuery = filters.search.trim().toLowerCase();

  return records.filter((item) => {
    if (filters.partner !== 'Todas' && item.partner !== filters.partner) {
      return false;
    }
    if (filters.product !== 'Todos' && item.product !== filters.product) {
      return false;
    }
    if (filters.status !== 'Todos' && item.status !== filters.status) {
      return false;
    }
    if (!isWithinPeriod(item.meetingDate, filters.period, referenceDateIso)) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const haystack = [
        item.id,
        item.clientName,
        item.email,
        item.whatsapp,
        item.company,
        item.role,
        item.partner,
        item.product,
        item.eventTitle ?? '',
        item.bookingDate ?? '',
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Computes commercial KPIs with strict business rules:
 * - Canceled meetings are NEVER counted as completed.
 * - Closed sales only count when status === 'Realizada' && sale === true.
 * - Attendance rate = Realizadas / (Realizadas + Não compareceu).
 * - Conversion rate = Vendas fechadas / Reuniões realizadas.
 */
export function computeCommercialKPIs(records: readonly AppointmentRecord[]): CommercialKPIs {
  let completed = 0;
  let canceled = 0;
  let noShow = 0;
  let pending = 0;
  let closedSales = 0;

  for (const record of records) {
    switch (record.status) {
      case 'Realizada':
        completed += 1;
        if (record.sale) {
          closedSales += 1;
        }
        break;
      case 'Cancelada':
        canceled += 1;
        break;
      case 'Não compareceu':
        noShow += 1;
        break;
      case 'Agendada':
        pending += 1;
        break;
    }
  }

  const totalScheduled = records.length;
  const attendanceEligibleCount = completed + noShow;
  const attendanceRate =
    attendanceEligibleCount > 0 ? (completed / attendanceEligibleCount) * 100 : 0;
  const conversionRate = completed > 0 ? (closedSales / completed) * 100 : 0;

  return {
    totalScheduled,
    completed,
    canceled,
    noShow,
    pending,
    closedSales,
    attendanceRate,
    attendanceEligibleCount,
    conversionRate,
  };
}

export function normalizeAppointmentUpdate(
  existing: AppointmentRecord,
  patch: Partial<Pick<AppointmentRecord, 'status' | 'sale' | 'notes'>>,
): AppointmentRecord {
  const nextStatus = patch.status ?? existing.status;
  let nextSale = patch.sale !== undefined ? patch.sale : existing.sale;

  // Regra comercial: reuniões canceladas, agendadas ou no-show não contabilizam venda fechada
  if (nextStatus !== 'Realizada') {
    nextSale = false;
  }

  return {
    ...existing,
    ...patch,
    status: nextStatus,
    sale: nextSale,
  };
}

export function computePartnerProductBreakdown(
  records: readonly AppointmentRecord[],
): PartnerProductBarDatum[] {
  return PARTNERS.map((partner) => {
    const partnerRecords = records.filter((r) => r.partner === partner);
    const inCompany = partnerRecords.filter((r) => r.product === 'In Company').length;
    const plataformaCerutti = partnerRecords.filter(
      (r) => r.product === 'Plataforma Cerutti',
    ).length;

    return {
      partner,
      inCompany,
      plataformaCerutti,
      total: inCompany + plataformaCerutti,
    };
  });
}

const MONTH_LABELS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function getWeekBucket(dateStr: string): { key: string; label: string } {
  const date = parseIsoDate(dateStr);
  // Start of week (Monday)
  const dayOfWeek = date.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diffToMonday);

  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, '0');
  const d = String(monday.getDate()).padStart(2, '0');

  return {
    key: `${y}-${m}-${d}`,
    label: `${d}/${m}`,
  };
}

function getMonthBucket(dateStr: string): { key: string; label: string } {
  const [yStr, mStr] = dateStr.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return {
    key: `${yStr}-${mStr}`,
    label: `${MONTH_LABELS_PT[monthIdx]}/${yStr.slice(2)}`,
  };
}

export function computeTimeSeries(
  records: readonly AppointmentRecord[],
  granularity: ChartGranularity,
): TimeSeriesPoint[] {
  const buckets = new Map<string, TimeSeriesPoint>();

  const sorted = [...records]
    .filter((r) => isValidIsoDate(r.meetingDate))
    .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));

  for (const record of sorted) {
    const { key, label } =
      granularity === 'weekly'
        ? getWeekBucket(record.meetingDate)
        : getMonthBucket(record.meetingDate);

    const existing = buckets.get(key) ?? {
      key,
      label,
      scheduled: 0,
      completed: 0,
      sales: 0,
    };

    existing.scheduled += 1;
    if (record.status === 'Realizada') {
      existing.completed += 1;
      if (record.sale) {
        existing.sales += 1;
      }
    }

    buckets.set(key, existing);
  }

  return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function computeStatusDistribution(
  records: readonly AppointmentRecord[],
): StatusDistributionItem[] {
  const total = records.length;
  return MEETING_STATUSES.map((status) => {
    const count = records.filter((r) => r.status === status).length;
    return {
      status,
      count,
      percentage: total > 0 ? (count / total) * 100 : 0,
      color: STATUS_COLORS[status],
    };
  });
}

export function computePartnerRanking(
  records: readonly AppointmentRecord[],
): PartnerRankingItem[] {
  const items = PARTNERS.map((partner) => {
    const partnerRecords = records.filter((r) => r.partner === partner);
    const kpis = computeCommercialKPIs(partnerRecords);

    const inCompanyRecords = partnerRecords.filter((r) => r.product === 'In Company');
    const ceruttiRecords = partnerRecords.filter((r) => r.product === 'Plataforma Cerutti');

    const inCompanyKpis = computeCommercialKPIs(inCompanyRecords);
    const ceruttiKpis = computeCommercialKPIs(ceruttiRecords);

    return {
      rank: 1,
      partner,
      scheduled: kpis.totalScheduled,
      completed: kpis.completed,
      canceled: kpis.canceled,
      noShow: kpis.noShow,
      sales: kpis.closedSales,
      attendanceRate: kpis.attendanceRate,
      conversionRate: kpis.conversionRate,
      byProduct: {
        inCompany: {
          scheduled: inCompanyKpis.totalScheduled,
          completed: inCompanyKpis.completed,
          sales: inCompanyKpis.closedSales,
        },
        plataformaCerutti: {
          scheduled: ceruttiKpis.totalScheduled,
          completed: ceruttiKpis.completed,
          sales: ceruttiKpis.closedSales,
        },
      },
    };
  });

  // Sort by closed sales desc, then conversion rate desc, then completed desc
  items.sort((a, b) => {
    if (b.sales !== a.sales) return b.sales - a.sales;
    if (b.conversionRate !== a.conversionRate) return b.conversionRate - a.conversionRate;
    return b.completed - a.completed;
  });

  return items.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export function formatPercentPtBr(value: number): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

export function formatDatePtBr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}
