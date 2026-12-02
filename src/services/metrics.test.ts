import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCommercialKPIs,
  computePartnerProductBreakdown,
  computePartnerRanking,
  computeStatusDistribution,
  computeTimeSeries,
  filterAppointments,
  normalizeAppointmentUpdate,
} from './metrics';
import type { AppointmentRecord, FilterState } from '../types/commercial';

const REFERENCE_DATE = '2026-12-01';

const FIXTURE_APPOINTMENTS: AppointmentRecord[] = [
  {
    id: 'evt-01',
    clientName: 'Marcos Almeida',
    email: 'marcos@sementesplanalto.com.br',
    whatsapp: '(62) 99214-8820',
    company: 'Sementes Planalto Ltda',
    role: 'Diretor Comercial',
    partner: 'Néria',
    product: 'In Company',
    meetingDate: '2026-10-08',
    meetingTime: '09:30',
    status: 'Realizada',
    sale: true,
    calendarSourceKey: 'neria_in_company',
  },
  {
    id: 'evt-02',
    clientName: 'Fernanda Ribeiro',
    email: 'fernanda@coopervaleverde.com.br',
    whatsapp: '(66) 99641-3309',
    company: 'Cooperativa Vale Verde',
    role: 'Gerente de Vendas',
    partner: 'Tauani',
    product: 'Plataforma Cerutti',
    meetingDate: '2026-11-12',
    meetingTime: '14:00',
    status: 'Realizada',
    sale: true,
    calendarSourceKey: 'tauani_plataforma_cerutti',
  },
  {
    id: 'evt-03',
    clientName: 'Ricardo Souza',
    email: 'ricardo@nutricampo.com.br',
    whatsapp: '(34) 99812-4510',
    company: 'NutriCampo Insumos',
    role: 'Sócio-Proprietário',
    partner: 'Néria',
    product: 'Plataforma Cerutti',
    meetingDate: '2026-11-16',
    meetingTime: '10:30',
    status: 'Cancelada',
    sale: false,
    calendarSourceKey: 'neria_plataforma_cerutti',
  },
  {
    id: 'evt-04',
    clientName: 'Juliana Martins',
    email: 'juliana@cerradoforte.agr.br',
    whatsapp: '(65) 99903-1142',
    company: 'Grupo Cerrado Forte',
    role: 'Coordenadora Comercial',
    partner: 'Tauani',
    product: 'In Company',
    meetingDate: '2026-12-01',
    meetingTime: '16:00',
    status: 'Não compareceu',
    sale: false,
    calendarSourceKey: 'tauani_in_company',
  },
];

const DEFAULT_FILTERS: FilterState = {
  partner: 'Todas',
  product: 'Todos',
  status: 'Todos',
  period: 'all',
  search: '',
};

test('canceled meetings are NEVER counted as completed or closed sales', () => {
  const sample: AppointmentRecord[] = [
    { ...FIXTURE_APPOINTMENTS[0], id: 'T-1', status: 'Realizada', sale: true },
    { ...FIXTURE_APPOINTMENTS[1], id: 'T-2', status: 'Cancelada', sale: true },
    { ...FIXTURE_APPOINTMENTS[2], id: 'T-3', status: 'Não compareceu', sale: false },
    { ...FIXTURE_APPOINTMENTS[3], id: 'T-4', status: 'Agendada', sale: false },
  ];

  const kpis = computeCommercialKPIs(sample);
  assert.equal(kpis.totalScheduled, 4);
  assert.equal(kpis.completed, 1);
  assert.equal(kpis.canceled, 1);
  assert.equal(kpis.noShow, 1);
  assert.equal(kpis.pending, 1);
  assert.equal(kpis.closedSales, 1);
  assert.equal(kpis.attendanceRate, 50);
  assert.equal(kpis.conversionRate, 100);
});

test('empty spreadsheet returns zeroed KPIs cleanly without errors', () => {
  const kpis = computeCommercialKPIs([]);
  assert.equal(kpis.totalScheduled, 0);
  assert.equal(kpis.completed, 0);
  assert.equal(kpis.canceled, 0);
  assert.equal(kpis.closedSales, 0);
  assert.equal(kpis.attendanceRate, 0);
  assert.equal(kpis.conversionRate, 0);
});

test('normalizeAppointmentUpdate clears sale flag when status changes away from Realizada', () => {
  const completedWithSale: AppointmentRecord = {
    ...FIXTURE_APPOINTMENTS[0],
    status: 'Realizada',
    sale: true,
  };

  const canceled = normalizeAppointmentUpdate(completedWithSale, { status: 'Cancelada' });
  assert.equal(canceled.status, 'Cancelada');
  assert.equal(canceled.sale, false);

  const restored = normalizeAppointmentUpdate(completedWithSale, {
    status: 'Realizada',
    sale: true,
  });
  assert.equal(restored.sale, true);
});

test('filterAppointments filters by partner, product, status, period and search text', () => {
  const neriaOnly = filterAppointments(
    FIXTURE_APPOINTMENTS,
    { ...DEFAULT_FILTERS, partner: 'Néria' },
    REFERENCE_DATE,
  );
  assert.equal(neriaOnly.length, 2);
  assert.ok(neriaOnly.every((r) => r.partner === 'Néria'));

  const ceruttiOnly = filterAppointments(
    FIXTURE_APPOINTMENTS,
    { ...DEFAULT_FILTERS, product: 'Plataforma Cerutti' },
    REFERENCE_DATE,
  );
  assert.equal(ceruttiOnly.length, 2);
  assert.ok(ceruttiOnly.every((r) => r.product === 'Plataforma Cerutti'));

  const searchByCompany = filterAppointments(
    FIXTURE_APPOINTMENTS,
    { ...DEFAULT_FILTERS, search: 'Coop' },
    REFERENCE_DATE,
  );
  assert.equal(searchByCompany.length, 1);
  assert.equal(searchByCompany[0].id, 'evt-02');
});

test('partner product breakdown, time series, status distribution, and ranking are consistent', () => {
  const breakdown = computePartnerProductBreakdown(FIXTURE_APPOINTMENTS);
  assert.equal(breakdown.length, 2);
  const totalFromBars = breakdown.reduce((acc, row) => acc + row.total, 0);
  assert.equal(totalFromBars, FIXTURE_APPOINTMENTS.length);

  const monthlySeries = computeTimeSeries(FIXTURE_APPOINTMENTS, 'monthly');
  assert.equal(monthlySeries.length, 3);
  const totalMonthlyScheduled = monthlySeries.reduce((acc, p) => acc + p.scheduled, 0);
  assert.equal(totalMonthlyScheduled, FIXTURE_APPOINTMENTS.length);

  const weeklySeries = computeTimeSeries(FIXTURE_APPOINTMENTS, 'weekly');
  assert.equal(weeklySeries.length, 4);

  const statusDist = computeStatusDistribution(FIXTURE_APPOINTMENTS);
  const sumPct = statusDist.reduce((acc, item) => acc + item.percentage, 0);
  assert.ok(Math.abs(sumPct - 100) < 0.01);

  const ranking = computePartnerRanking(FIXTURE_APPOINTMENTS);
  assert.equal(ranking.length, 2);
  assert.equal(ranking[0].rank, 1);
  assert.equal(ranking[1].rank, 2);
});
