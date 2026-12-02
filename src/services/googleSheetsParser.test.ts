import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStatusSaleUpdateRange,
  buildStatusSaleUpdateValues,
  extractSpreadsheetId,
  findSheetRowByEventId,
  parseAgendamentosRows,
  parsePainelRows,
  parseSheetDateTime,
} from './googleSheetsParser';

test('extractSpreadsheetId extracts ID from full Google Sheets URLs and raw IDs', () => {
  assert.equal(
    extractSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0',
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
  );
  assert.equal(
    extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
  );
  assert.equal(extractSpreadsheetId('https://example.com/not-a-sheet'), null);
  assert.equal(extractSpreadsheetId('   '), null);
});

test('parsePainelRows normalizes Neria/InCompany/Ceruti variants from Painel tab', () => {
  const rows = parsePainelRows([
    ['Parceira', 'Produto', 'Agendadas', 'Realizadas', 'Venda'],
    ['Neria', 'InCompany', '4', '3', '2'],
    ['Neria', 'Ceruti', '5', '2', '1'],
    ['Tauani', 'InCompany', '3', '1', '0'],
    ['Tauani', 'Ceruti', '0', '0', '0'],
  ]);

  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], {
    partner: 'Néria',
    product: 'In Company',
    scheduled: 4,
    completed: 3,
    sales: 2,
  });
  assert.deepEqual(rows[1], {
    partner: 'Néria',
    product: 'Plataforma Cerutti',
    scheduled: 5,
    completed: 2,
    sales: 1,
  });
  assert.deepEqual(rows[3], {
    partner: 'Tauani',
    product: 'Plataforma Cerutti',
    scheduled: 0,
    completed: 0,
    sales: 0,
  });
});

test('parseSheetDateTime handles Brazilian and ISO date-time formats', () => {
  assert.deepEqual(parseSheetDateTime('01/12/2026 14:30:00'), {
    meetingDate: '2026-12-01',
    meetingTime: '14:30',
  });
  assert.deepEqual(parseSheetDateTime('2026-12-03T09:45:00-03:00'), {
    meetingDate: '2026-12-03',
    meetingTime: '09:45',
  });
  assert.deepEqual(parseSheetDateTime('', '15/11/2026'), {
    meetingDate: '2026-11-15',
    meetingTime: '00:00',
  });
});

test('parseAgendamentosRows maps all 13 columns (A..M) and enforces sale=false when not Realizada', () => {
  const header = [
    'ID do evento',
    'Parceira',
    'Produto',
    'Nome completo',
    'E-mail',
    'Data da reserva',
    'Data e hora da reunião',
    'Título do evento',
    'Status',
    'Venda',
    'Telefone',
    'Nome da empresa',
    'Cargo/função',
  ];

  const dataRow1 = [
    'cal_evt_1001',
    'Neria',
    'Ceruti',
    'Carlos Eduardo Lima',
    'carlos@agro.com.br',
    '29/11/2026',
    '02/12/2026 15:00',
    'Demo Plataforma Cerutti - Néria',
    'Realizada',
    'Sim',
    '(62) 99999-1111',
    'Fazenda Rio Verde',
    'Diretor Comercial',
  ];

  const dataRow2 = [
    'cal_evt_1002',
    'Tauani',
    'InCompany',
    'Ana Paula Costa',
    'ana@cooperativa.com.br',
    '30/11/2026',
    '2026-12-04 10:00',
    'Reunião In Company - Tauani',
    'Cancelada',
    'Sim', // must become false because status is Cancelada
    '(66) 98888-2222',
    'Cooperativa Sul',
    'Gerente de RH',
  ];

  const records = parseAgendamentosRows([header, dataRow1, dataRow2]);
  assert.equal(records.length, 2);

  assert.equal(records[0].id, 'cal_evt_1001');
  assert.equal(records[0].partner, 'Néria');
  assert.equal(records[0].product, 'Plataforma Cerutti');
  assert.equal(records[0].meetingDate, '2026-12-02');
  assert.equal(records[0].meetingTime, '15:00');
  assert.equal(records[0].bookingDate, '29/11/2026');
  assert.equal(records[0].rawMeetingDateTime, '02/12/2026 15:00');
  assert.equal(records[0].eventTitle, 'Demo Plataforma Cerutti - Néria');
  assert.equal(records[0].status, 'Realizada');
  assert.equal(records[0].sale, true);
  assert.equal(records[0].sheetRowNumber, 2);
  assert.equal(records[0].company, 'Fazenda Rio Verde');
  assert.equal(records[0].role, 'Diretor Comercial');

  assert.equal(records[1].id, 'cal_evt_1002');
  assert.equal(records[1].partner, 'Tauani');
  assert.equal(records[1].product, 'In Company');
  assert.equal(records[1].status, 'Cancelada');
  assert.equal(records[1].sale, false);
  assert.equal(records[1].sheetRowNumber, 3);
});

test('findSheetRowByEventId and column I/J write builders target exact row and columns', () => {
  const colA = [['ID do evento'], ['evt-A'], ['evt-B'], ['evt-C']];
  assert.equal(findSheetRowByEventId(colA, 'evt-B'), 3);
  assert.equal(findSheetRowByEventId(colA, 'evt-missing'), null);

  assert.equal(
    buildStatusSaleUpdateRange('Agendamentos', 3),
    "'Agendamentos'!I3:J3",
  );
  assert.deepEqual(buildStatusSaleUpdateValues('Realizada', true), [
    ['Realizada', 'Sim'],
  ]);
  assert.deepEqual(buildStatusSaleUpdateValues('Cancelada', true), [
    ['Cancelada', 'Não'],
  ]);
});
