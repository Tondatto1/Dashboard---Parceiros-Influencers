import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_SYNC_INTERVAL_MS,
  computeNextSyncDelayMs,
  computeSyncFingerprint,
  MAX_BACKOFF_INTERVAL_MS,
} from './syncPolicy';
import type { AppointmentRecord, PainelSummaryRow } from '../types/commercial';

test('computeNextSyncDelayMs uses 5s when healthy and exponential backoff on errors', () => {
  assert.equal(BASE_SYNC_INTERVAL_MS, 5_000);
  assert.equal(computeNextSyncDelayMs(0), 5_000);
  assert.equal(computeNextSyncDelayMs(1), 10_000);
  assert.equal(computeNextSyncDelayMs(2), 20_000);
  assert.equal(computeNextSyncDelayMs(3), 40_000);
  assert.equal(computeNextSyncDelayMs(4), MAX_BACKOFF_INTERVAL_MS);
  assert.equal(computeNextSyncDelayMs(8), MAX_BACKOFF_INTERVAL_MS);
});

test('computeNextSyncDelayMs honors Retry-After within max cap', () => {
  assert.equal(computeNextSyncDelayMs(1, 25), 25_000);
  assert.equal(computeNextSyncDelayMs(1, 120), MAX_BACKOFF_INTERVAL_MS);
});

test('computeSyncFingerprint detects changes and stays stable when data is identical', () => {
  const painel: PainelSummaryRow[] = [
    {
      partner: 'Néria',
      product: 'In Company',
      scheduled: 1,
      completed: 1,
      sales: 0,
    },
  ];

  const baseRecord: AppointmentRecord = {
    id: 'evt-1',
    clientName: 'Cliente Teste',
    email: 'cliente@agro.com.br',
    whatsapp: '(62) 99999-0000',
    company: 'Fazenda Teste',
    role: 'Diretor',
    partner: 'Néria',
    product: 'In Company',
    meetingDate: '2026-12-01',
    meetingTime: '10:00',
    status: 'Realizada',
    sale: false,
    calendarSourceKey: 'neria_in_company',
    sheetRowNumber: 2,
  };

  const fp1 = computeSyncFingerprint(painel, [baseRecord]);
  const fp2 = computeSyncFingerprint(painel, [{ ...baseRecord }]);
  const fpChanged = computeSyncFingerprint(painel, [
    { ...baseRecord, sale: true },
  ]);
  const fpMetaChanged = computeSyncFingerprint(painel, [
    { ...baseRecord, eventTitle: 'Reunião atualizada' },
  ]);

  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fpChanged);
  assert.notEqual(fp1, fpMetaChanged);
});
