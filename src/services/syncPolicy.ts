import type { AppointmentRecord, PainelSummaryRow } from '../types/commercial';

export const BASE_SYNC_INTERVAL_MS = 5_000;
export const MAX_BACKOFF_INTERVAL_MS = 60_000;

/**
 * Calcula o intervalo até a próxima sincronização automática:
 * - Sem erros: 5 segundos.
 * - Com erro ou rate limit (429): backoff exponencial (10s, 20s, 40s, 60s),
 *   respeitando eventual header Retry-After dentro do teto de 60s.
 */
export function computeNextSyncDelayMs(
  consecutiveErrors: number,
  retryAfterSeconds?: number,
): number {
  if (consecutiveErrors <= 0) {
    return BASE_SYNC_INTERVAL_MS;
  }

  const exponentialDelay = Math.min(
    MAX_BACKOFF_INTERVAL_MS,
    BASE_SYNC_INTERVAL_MS * Math.pow(2, consecutiveErrors),
  );

  if (
    typeof retryAfterSeconds === 'number' &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
  ) {
    return Math.min(
      MAX_BACKOFF_INTERVAL_MS,
      Math.max(exponentialDelay, Math.round(retryAfterSeconds * 1000)),
    );
  }

  return exponentialDelay;
}

/**
 * Gera uma assinatura determinística dos dados sincronizados para evitar
 * atualizações de estado e re-renderizações desnecessárias quando nada mudou.
 */
export function computeSyncFingerprint(
  painelRows: readonly PainelSummaryRow[],
  appointments: readonly AppointmentRecord[],
): string {
  const painelPart = painelRows
    .map(
      (r) =>
        `${r.partner}|${r.product}|${r.scheduled}|${r.completed}|${r.sales}`,
    )
    .join(';');

  const appointmentsPart = appointments
    .map(
      (a) =>
        `${a.id}|${a.partner}|${a.product}|${a.clientName}|${a.email}|${a.whatsapp}|${a.company}|${a.role}|${a.bookingDate ?? ''}|${a.rawMeetingDateTime ?? ''}|${a.eventTitle ?? ''}|${a.meetingDate}|${a.meetingTime}|${a.status}|${a.sale ? 1 : 0}|${a.sheetRowNumber ?? ''}`,
    )
    .join(';');

  return `${painelPart}::${appointmentsPart}`;
}
