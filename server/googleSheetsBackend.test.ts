import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearBackendSheetsCache,
  isValidMeetingStatus,
  readSpreadsheetFromBackend,
  resolveBackendSheetsConfig,
  updateAppointmentOnBackend,
  validateAppsScriptUrl,
} from './googleSheetsBackend.ts';

test('resolveBackendSheetsConfig exige APPS_SCRIPT_WEBAPP_URL', () => {
  const res = resolveBackendSheetsConfig({});
  assert.equal(res.configured, false);
  if (!res.configured) {
    assert.deepEqual(res.missing, ['APPS_SCRIPT_WEBAPP_URL']);
  }
});

test('validateAppsScriptUrl enforces HTTPS script.google.com allowlist (SSRF protection)', () => {
  assert.equal(
    validateAppsScriptUrl('https://script.google.com/macros/s/AKfycb123/exec'),
    'https://script.google.com/macros/s/AKfycb123/exec',
  );
  assert.equal(validateAppsScriptUrl('http://127.0.0.1:8080/exec'), null);
  assert.equal(validateAppsScriptUrl('https://169.254.169.254/latest'), null);
  assert.equal(validateAppsScriptUrl('https://evil.example.com/exec'), null);

  const res = resolveBackendSheetsConfig({
    APPS_SCRIPT_WEBAPP_URL: 'https://script.google.com/macros/s/AKfycb123/exec',
    APPS_SCRIPT_TOKEN: 'segredo-123',
  });
  assert.equal(res.configured, true);
  if (res.configured) {
    assert.equal(res.config.mode, 'apps_script');
    assert.equal(res.config.token, 'segredo-123');
  }
});

test('readSpreadsheetFromBackend envia token via POST body, faz cache de 4s e invalida após update', async () => {
  clearBackendSheetsCache();
  const originalFetch = globalThis.fetch;
  const recordedCalls: Array<{ url: string; method?: string; body?: string }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    recordedCalls.push({
      url,
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : undefined,
    });

    const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
    const statusValue = parsedBody.action === 'updateStatusSale' ? parsedBody.status : 'Agendada';
    const saleValue = parsedBody.action === 'updateStatusSale' ? parsedBody.sale : 'Não';

    return new Response(
      JSON.stringify({
        ok: true,
        spreadsheetId: 'sheet-123',
        spreadsheetTitle: 'RASTREAMENTO',
        painelValues: [
          ['Parceira', 'Produto', 'Agendadas', 'Realizadas', 'Venda'],
          ['Neria', 'In Company', '1', statusValue === 'Realizada' ? '1' : '0', saleValue === 'Sim' ? '1' : '0'],
        ],
        agendamentosValues: [
          [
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
          ],
          [
            'evt-1',
            'Neria',
            'In Company',
            'João Silva',
            'joao@agro.com.br',
            '01/12/2026',
            '02/12/2026 14:00',
            'Demo Agrovendedor',
            statusValue,
            saleValue,
            '(62) 99999-0000',
            'Agro Sul',
            'Diretor',
          ],
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const env = {
      APPS_SCRIPT_WEBAPP_URL: 'https://script.google.com/macros/s/AKfycbTest/exec',
      APPS_SCRIPT_TOKEN: 'token-privado',
    };

    const first = await readSpreadsheetFromBackend(env);
    const second = await readSpreadsheetFromBackend(env);
    assert.equal(recordedCalls.length, 1);
    assert.equal(recordedCalls[0].method, 'POST');
    assert.ok(!recordedCalls[0].url.includes('token-privado'));
    assert.equal(first.appointments[0].status, 'Agendada');
    assert.equal(second.appointments[0].id, 'evt-1');

    const updated = await updateAppointmentOnBackend(env, 'evt-1', 'Realizada', true);
    assert.equal(recordedCalls.length, 2);
    assert.equal(updated.appointments[0].status, 'Realizada');
    assert.equal(updated.appointments[0].sale, true);
    assert.equal(updated.painelRows[0].sales, 1);

    const third = await readSpreadsheetFromBackend(env);
    assert.equal(recordedCalls.length, 2);
    assert.equal(third.appointments[0].sale, true);
  } finally {
    globalThis.fetch = originalFetch;
    clearBackendSheetsCache();
  }
});

test('isValidMeetingStatus validates allowed status strings strictly', () => {
  assert.equal(isValidMeetingStatus('Realizada'), true);
  assert.equal(isValidMeetingStatus('Agendada'), true);
  assert.equal(isValidMeetingStatus('Cancelada'), true);
  assert.equal(isValidMeetingStatus('Não compareceu'), true);
  assert.equal(isValidMeetingStatus('Outro'), false);
  assert.equal(isValidMeetingStatus(123), false);
});
