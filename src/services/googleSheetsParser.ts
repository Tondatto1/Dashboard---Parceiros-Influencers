import type {
  AppointmentRecord,
  CalendarSourceKey,
  MeetingStatus,
  PainelSummaryRow,
  PartnerName,
  ProductName,
} from '../types/commercial';

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function cellToNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const cleaned = cellToString(val).replace(/[^\d,-]/g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function removeAccents(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Extrai com segurança o Spreadsheet ID de uma URL do Google Sheets
 * ou valida um ID direto informado pelo usuário.
 */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,})/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function normalizePartner(raw: string): PartnerName {
  const norm = removeAccents(raw).toLowerCase().trim();
  if (norm.includes('tauani')) return 'Tauani';
  return 'Néria';
}

export function normalizeProduct(raw: string): ProductName {
  const norm = removeAccents(raw).toLowerCase().trim();
  if (norm.includes('cerut')) return 'Plataforma Cerutti';
  return 'In Company';
}

export function resolveCalendarSourceKey(
  partner: PartnerName,
  product: ProductName,
): CalendarSourceKey {
  if (partner === 'Néria' && product === 'In Company') {
    return 'neria_in_company';
  }
  if (partner === 'Néria' && product === 'Plataforma Cerutti') {
    return 'neria_plataforma_cerutti';
  }
  if (partner === 'Tauani' && product === 'In Company') {
    return 'tauani_in_company';
  }
  return 'tauani_plataforma_cerutti';
}

export function normalizeStatus(raw: string): MeetingStatus {
  const norm = removeAccents(raw).toLowerCase().trim();
  if (norm.includes('realiz') || norm.includes('conclu')) return 'Realizada';
  if (norm.includes('cancel')) return 'Cancelada';
  if (
    norm.includes('nao compareceu') ||
    norm.includes('no-show') ||
    norm.includes('no show') ||
    norm.includes('ausent') ||
    norm.includes('faltou')
  ) {
    return 'Não compareceu';
  }
  return 'Agendada';
}

export function normalizeSaleFlag(raw: string, status: MeetingStatus): boolean {
  if (status !== 'Realizada') return false;
  const norm = removeAccents(raw).toLowerCase().trim();
  return (
    norm === 'sim' ||
    norm === 's' ||
    norm === 'true' ||
    norm === '1' ||
    norm === 'yes' ||
    norm === 'fechada' ||
    norm === 'x'
  );
}

/**
 * Converte valores de "Data e hora da reunião" (ISO, BR DD/MM/YYYY HH:mm, etc.)
 * para { meetingDate: 'YYYY-MM-DD', meetingTime: 'HH:mm' }.
 */
export function parseSheetDateTime(
  rawDateTime: string,
  fallbackDate?: string,
): { meetingDate: string; meetingTime: string } {
  const candidate = rawDateTime.trim() || (fallbackDate ?? '').trim();
  if (!candidate) {
    return { meetingDate: '', meetingTime: '' };
  }

  // ISO: YYYY-MM-DD[T ]HH:mm[:ss]
  const isoMatch = candidate.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/,
  );
  if (isoMatch) {
    const [, y, m, d, hh, mm] = isoMatch;
    return {
      meetingDate: `${y}-${m}-${d}`,
      meetingTime: hh && mm ? `${hh}:${mm}` : '00:00',
    };
  }

  // Formato brasileiro: DD/MM/YYYY [às] HH:mm[:ss]
  const brMatch = candidate.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:.*?(\d{1,2}):(\d{2}))?/,
  );
  if (brMatch) {
    const [, d, m, y, hh, mm] = brMatch;
    return {
      meetingDate: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
      meetingTime:
        hh && mm ? `${hh.padStart(2, '0')}:${mm}` : '00:00',
    };
  }

  // Fallback JS Date parsing
  const parsed = new Date(candidate);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    const hh = String(parsed.getHours()).padStart(2, '0');
    const mm = String(parsed.getMinutes()).padStart(2, '0');
    return {
      meetingDate: `${y}-${m}-${d}`,
      meetingTime: `${hh}:${mm}`,
    };
  }

  return { meetingDate: '', meetingTime: '' };
}

function normalizeHeaderName(raw: string): string {
  return removeAccents(raw).toLowerCase().replace(/\s+/g, ' ').trim();
}

function looksLikePainelHeader(row: unknown[]): boolean {
  const first = normalizeHeaderName(cellToString(row[0]));
  const second = normalizeHeaderName(cellToString(row[1]));
  return first.includes('parceira') && second.includes('produto');
}

export function parsePainelRows(values: unknown[][]): PainelSummaryRow[] {
  if (!Array.isArray(values) || values.length === 0) return [];

  const startIndex = looksLikePainelHeader(values[0]) ? 1 : 0;
  const rows: PainelSummaryRow[] = [];

  for (let i = startIndex; i < values.length; i += 1) {
    const row = values[i] ?? [];
    const rawPartner = cellToString(row[0]);
    const rawProduct = cellToString(row[1]);
    if (!rawPartner && !rawProduct) continue;

    rows.push({
      partner: normalizePartner(rawPartner),
      product: normalizeProduct(rawProduct),
      scheduled: cellToNumber(row[2]),
      completed: cellToNumber(row[3]),
      sales: cellToNumber(row[4]),
    });
  }

  return rows;
}

/**
 * Mapeamento oficial da aba Agendamentos:
 * A (0): ID do evento
 * B (1): Parceira
 * C (2): Produto
 * D (3): Nome completo
 * E (4): E-mail
 * F (5): Data da reserva
 * G (6): Data e hora da reunião
 * H (7): Título do evento
 * I (8): Status
 * J (9): Venda
 * K (10): Telefone
 * L (11): Nome da empresa
 * M (12): Cargo/função
 */
export function parseAgendamentosRows(values: unknown[][]): AppointmentRecord[] {
  if (!Array.isArray(values) || values.length === 0) return [];

  const firstCellNorm = normalizeHeaderName(cellToString(values[0]?.[0]));
  const secondCellNorm = normalizeHeaderName(cellToString(values[0]?.[1]));
  const hasHeader =
    firstCellNorm.includes('id') ||
    firstCellNorm.includes('evento') ||
    secondCellNorm.includes('parceira');

  // Detecta índices por cabeçalho quando presente, mantendo A..M como padrão oficial
  let colMap = {
    eventId: 0,
    partner: 1,
    product: 2,
    clientName: 3,
    email: 4,
    bookingDate: 5,
    meetingDateTime: 6,
    eventTitle: 7,
    status: 8,
    sale: 9,
    phone: 10,
    company: 11,
    role: 12,
  };

  if (hasHeader && Array.isArray(values[0])) {
    const headers = values[0].map((h) => normalizeHeaderName(cellToString(h)));
    const findIdx = (matchers: string[], fallback: number): number => {
      const idx = headers.findIndex((h) => matchers.some((m) => h.includes(m)));
      return idx >= 0 ? idx : fallback;
    };

    colMap = {
      eventId: findIdx(['id do evento', 'id evento', 'id'], 0),
      partner: findIdx(['parceira'], 1),
      product: findIdx(['produto'], 2),
      clientName: findIdx(['nome completo', 'cliente'], 3),
      email: findIdx(['e-mail', 'email'], 4),
      bookingDate: findIdx(['data da reserva', 'reserva'], 5),
      meetingDateTime: findIdx(['data e hora', 'reuniao'], 6),
      eventTitle: findIdx(['titulo do evento', 'titulo'], 7),
      status: findIdx(['status'], 8),
      sale: findIdx(['venda'], 9),
      phone: findIdx(['telefone', 'whatsapp', 'celular'], 10),
      company: findIdx(['nome da empresa', 'empresa'], 11),
      role: findIdx(['cargo', 'funcao'], 12),
    };
  }

  const startIndex = hasHeader ? 1 : 0;
  const records: AppointmentRecord[] = [];

  for (let i = startIndex; i < values.length; i += 1) {
    const row = values[i] ?? [];
    const eventId = cellToString(row[colMap.eventId]);
    const clientName = cellToString(row[colMap.clientName]);

    // Ignora linhas totalmente vazias ou sem identificador único
    if (!eventId) continue;

    const partner = normalizePartner(cellToString(row[colMap.partner]));
    const product = normalizeProduct(cellToString(row[colMap.product]));
    const status = normalizeStatus(cellToString(row[colMap.status]));
    const sale = normalizeSaleFlag(cellToString(row[colMap.sale]), status);

    const rawBookingDate = cellToString(row[colMap.bookingDate]);
    const rawMeetingDateTime = cellToString(row[colMap.meetingDateTime]);
    const { meetingDate, meetingTime } = parseSheetDateTime(
      rawMeetingDateTime,
      rawBookingDate,
    );

    records.push({
      id: eventId,
      clientName: clientName || 'Sem nome informado',
      email: cellToString(row[colMap.email]) || '—',
      whatsapp: cellToString(row[colMap.phone]) || '—',
      company: cellToString(row[colMap.company]) || '—',
      role: cellToString(row[colMap.role]) || '—',
      partner,
      product,
      meetingDate,
      meetingTime,
      bookingDate: rawBookingDate || undefined,
      rawMeetingDateTime: rawMeetingDateTime || undefined,
      eventTitle: cellToString(row[colMap.eventTitle]) || undefined,
      sheetRowNumber: i + 1, // 1-based row number na planilha
      status,
      sale,
      calendarSourceKey: resolveCalendarSourceKey(partner, product),
    });
  }

  return records;
}

/**
 * Localiza o número exato da linha (1-based) na coluna A ("ID do evento").
 */
export function findSheetRowByEventId(
  columnAValues: unknown[][],
  eventId: string,
): number | null {
  const target = eventId.trim();
  if (!target) return null;

  for (let i = 0; i < columnAValues.length; i += 1) {
    const cell = cellToString(columnAValues[i]?.[0]);
    if (cell === target) {
      return i + 1;
    }
  }
  return null;
}

export function buildStatusSaleUpdateRange(
  tabName: string,
  rowNumber: number,
): string {
  const escapedTab = `'${tabName.replace(/'/g, "''")}'`;
  return `${escapedTab}!I${rowNumber}:J${rowNumber}`;
}

export function buildStatusSaleUpdateValues(
  status: MeetingStatus,
  sale: boolean,
): [[string, string]] {
  const finalSale = status === 'Realizada' ? Boolean(sale) : false;
  return [[status, finalSale ? 'Sim' : 'Não']];
}
