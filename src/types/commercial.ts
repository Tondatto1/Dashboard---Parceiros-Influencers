export type PartnerName = 'Néria' | 'Tauani';

export type ProductName = 'In Company' | 'Plataforma Cerutti';

export type MeetingStatus = 'Agendada' | 'Realizada' | 'Cancelada' | 'Não compareceu';

export type PeriodFilter = 'all' | '7d' | '30d' | '90d' | 'current_month';

export type ChartGranularity = 'weekly' | 'monthly';

export type DashboardSection = 'overview' | 'appointments' | 'partners';

export type CalendarSourceKey =
  | 'neria_in_company'
  | 'neria_plataforma_cerutti'
  | 'tauani_in_company'
  | 'tauani_plataforma_cerutti';

export interface AppointmentRecord {
  /** ID do evento (Coluna A da aba Agendamentos — identificador único) */
  id: string;
  clientName: string;
  email: string;
  whatsapp: string;
  company: string;
  role: string;
  partner: PartnerName;
  product: ProductName;
  /** ISO date string YYYY-MM-DD */
  meetingDate: string;
  /** 24h time string HH:mm */
  meetingTime: string;
  /** Data da reserva original (Coluna F) */
  bookingDate?: string;
  /** Data e hora da reunião original (Coluna G) */
  rawMeetingDateTime?: string;
  /** Título do evento no Google Calendar (Coluna H) */
  eventTitle?: string;
  /** Linha 1-based na aba Agendamentos */
  sheetRowNumber?: number;
  status: MeetingStatus;
  sale: boolean;
  /** Origin key identifying the Google Calendar booking page combination (parceira + produto) */
  calendarSourceKey: CalendarSourceKey;
  notes?: string;
}

export interface PainelSummaryRow {
  partner: PartnerName;
  product: ProductName;
  scheduled: number;
  completed: number;
  sales: number;
}

export interface SpreadsheetSyncResult {
  spreadsheetId: string;
  spreadsheetTitle: string;
  painelTabName: string;
  agendamentosTabName: string;
  painelRows: PainelSummaryRow[];
  appointments: AppointmentRecord[];
  syncedAt: Date;
}

export interface FilterState {
  partner: PartnerName | 'Todas';
  product: ProductName | 'Todos';
  status: MeetingStatus | 'Todos';
  period: PeriodFilter;
  search: string;
}

export interface CommercialKPIs {
  totalScheduled: number;
  completed: number;
  canceled: number;
  noShow: number;
  pending: number;
  closedSales: number;
  attendanceRate: number;
  attendanceEligibleCount: number;
  conversionRate: number;
}

export interface PartnerProductBarDatum {
  partner: PartnerName;
  inCompany: number;
  plataformaCerutti: number;
  total: number;
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  scheduled: number;
  completed: number;
  sales: number;
}

export interface StatusDistributionItem {
  status: MeetingStatus;
  count: number;
  percentage: number;
  color: string;
}

export interface PartnerRankingItem {
  rank: number;
  partner: PartnerName;
  scheduled: number;
  completed: number;
  canceled: number;
  noShow: number;
  sales: number;
  attendanceRate: number;
  conversionRate: number;
  byProduct: {
    inCompany: { scheduled: number; completed: number; sales: number };
    plataformaCerutti: { scheduled: number; completed: number; sales: number };
  };
}

export interface CalendarBookingSource {
  sourceKey: CalendarSourceKey;
  partner: PartnerName;
  product: ProductName;
  calendarPageLabel: string;
  sheetTabName: string;
  eventTitlePattern: string;
}
