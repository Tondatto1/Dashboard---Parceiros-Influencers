/**
 * Conector Apps Script do Dashboard Agrovendedor
 *
 * Instale este arquivo como um novo script ("DashboardApi.gs") dentro do
 * projeto Apps Script já vinculado à planilha RASTREAMENTO.
 * Ele não interfere em scripts/gatilhos existentes de Google Calendar.
 *
 * Configuração recomendada em:
 * Configurações do projeto -> Propriedades do script -> APPS_SCRIPT_TOKEN
 */

var DASHBOARD_SHEET_NAMES = {
  painel: 'painel',
  agendamentos: 'agendamentos',
};

var ALLOWED_STATUS_VALUES = [
  'Agendada',
  'Realizada',
  'Cancelada',
  'Não compareceu',
];

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var token = params.token ? String(params.token) : '';
    if (!isAuthorizedToken_(token)) {
      return buildJsonResponse_({
        ok: false,
        code: 'FORBIDDEN',
        error: 'Token inválido ou ausente.',
      });
    }

    if (String(params.action || '').toLowerCase() === 'ping') {
      return buildJsonResponse_({ ok: true, status: 'DashboardApi ativo' });
    }

    return buildJsonResponse_(readSpreadsheetSnapshot_());
  } catch (err) {
    return buildJsonResponse_({
      ok: false,
      code: 'SERVER_ERROR',
      error: err && err.message ? err.message : 'Erro interno no Apps Script.',
    });
  }
}

function doPost(e) {
  try {
    var rawBody =
      e && e.postData && e.postData.contents ? String(e.postData.contents) : '{}';
    var payload = JSON.parse(rawBody);
    var token = payload && payload.token ? String(payload.token) : '';

    if (!isAuthorizedToken_(token)) {
      return buildJsonResponse_({
        ok: false,
        code: 'FORBIDDEN',
        error: 'Token inválido ou ausente.',
      });
    }

    var action = payload && payload.action ? String(payload.action) : 'read';

    if (action === 'updateStatusSale') {
      var eventId = payload.eventId ? String(payload.eventId).trim() : '';
      var status = payload.status ? String(payload.status).trim() : '';
      var sale = payload.sale;
      return buildJsonResponse_(updateAppointmentStatusAndSale_(eventId, status, sale));
    }

    return buildJsonResponse_(readSpreadsheetSnapshot_());
  } catch (err) {
    return buildJsonResponse_({
      ok: false,
      code: 'SERVER_ERROR',
      error: err && err.message ? err.message : 'Erro ao processar requisição.',
    });
  }
}

function isAuthorizedToken_(providedToken) {
  var expectedToken =
    PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_TOKEN') || '';
  expectedToken = String(expectedToken).trim();
  if (!expectedToken) {
    return true;
  }
  return String(providedToken || '').trim() === expectedToken;
}

function normalizeTabTitle_(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function findSheetByNormalizedName_(ss, expectedNormalizedName) {
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i += 1) {
    if (normalizeTabTitle_(sheets[i].getName()) === expectedNormalizedName) {
      return sheets[i];
    }
  }
  return null;
}

function readSpreadsheetSnapshot_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var painelSheet = findSheetByNormalizedName_(ss, DASHBOARD_SHEET_NAMES.painel);
  var agendamentosSheet = findSheetByNormalizedName_(
    ss,
    DASHBOARD_SHEET_NAMES.agendamentos,
  );

  if (!painelSheet || !agendamentosSheet) {
    return {
      ok: false,
      code: 'SCHEMA',
      error: 'As abas "Painel" e "Agendamentos" não foram encontradas na planilha.',
    };
  }

  var painelLastRow = Math.max(1, painelSheet.getLastRow());
  var painelLastCol = Math.max(5, painelSheet.getLastColumn());
  var painelValues = painelSheet
    .getRange(1, 1, painelLastRow, painelLastCol)
    .getDisplayValues();

  var agendamentosLastRow = Math.max(1, agendamentosSheet.getLastRow());
  var agendamentosLastCol = Math.max(13, agendamentosSheet.getLastColumn());
  var agendamentosValues = agendamentosSheet
    .getRange(1, 1, agendamentosLastRow, agendamentosLastCol)
    .getDisplayValues();

  return {
    ok: true,
    spreadsheetId: ss.getId(),
    spreadsheetTitle: ss.getName(),
    painelTabName: painelSheet.getName(),
    agendamentosTabName: agendamentosSheet.getName(),
    painelValues: painelValues,
    agendamentosValues: agendamentosValues,
  };
}

function updateAppointmentStatusAndSale_(eventId, status, saleInput) {
  if (!eventId) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'ID do evento ausente.',
    };
  }

  if (ALLOWED_STATUS_VALUES.indexOf(status) === -1) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Status inválido para atualização.',
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var agendamentosSheet = findSheetByNormalizedName_(
      ss,
      DASHBOARD_SHEET_NAMES.agendamentos,
    );

    if (!agendamentosSheet) {
      return {
        ok: false,
        code: 'SCHEMA',
        error: 'A aba "Agendamentos" não foi encontrada na planilha.',
      };
    }

    var lastRow = agendamentosSheet.getLastRow();
    if (lastRow < 2) {
      return {
        ok: false,
        code: 'ROW_NOT_FOUND',
        error: 'Nenhum registro encontrado na aba "Agendamentos".',
      };
    }

    var colAValues = agendamentosSheet.getRange(1, 1, lastRow, 1).getDisplayValues();
    var targetRow = -1;
    for (var i = 1; i < colAValues.length; i += 1) {
      if (String(colAValues[i][0] || '').trim() === eventId) {
        targetRow = i + 1;
        break;
      }
    }

    if (targetRow === -1) {
      return {
        ok: false,
        code: 'ROW_NOT_FOUND',
        error: 'O evento "' + eventId + '" não foi encontrado na aba "Agendamentos".',
      };
    }

    var saleTruthy =
      saleInput === true ||
      String(saleInput || '')
        .trim()
        .toLowerCase() === 'sim' ||
      String(saleInput || '')
        .trim()
        .toLowerCase() === 'true';

    var finalSaleText = status === 'Realizada' && saleTruthy ? 'Sim' : 'Não';

    // Coluna I (9) = Status, Coluna J (10) = Venda
    agendamentosSheet.getRange(targetRow, 9, 1, 2).setValues([[status, finalSaleText]]);
    SpreadsheetApp.flush();

    return readSpreadsheetSnapshot_();
  } finally {
    lock.releaseLock();
  }
}

function buildJsonResponse_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
