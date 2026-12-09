/**
 * MoraRepublic - Monitoring CTJ data-change tracker
 * Deploy as Web App; execute as owner; access: anyone with link.
 *
 * Run setupCTJTracker() once from the Apps Script editor.
 * It creates a 5-minute time-driven trigger and records the first baseline.
 */
const CTJ_TRACKER_CONFIG = {
  SPREADSHEET_ID: '1p7IheHnt4xPdBMRMgF1DPiu4_NluZLKS4MY3Ktb0OGE',
  SHEET_NAME: 'data update',
  PROPERTY_HASH: 'CTJ_LAST_DATA_HASH_V1',
  PROPERTY_CHANGED_AT: 'CTJ_LAST_CHANGED_AT_V1',
  PROPERTY_ROWS: 'CTJ_LAST_ROW_COUNT_V1',
  TIME_ZONE: 'Asia/Jakarta'
};

function setupCTJTracker() {
  const ss = SpreadsheetApp.openById(CTJ_TRACKER_CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CTJ_TRACKER_CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + CTJ_TRACKER_CONFIG.SHEET_NAME + '" tidak ditemukan.');

  // Establish baseline without claiming this is the actual source-edit time.
  refreshCTJSnapshot_();

  // Avoid duplicate triggers when setup is run again.
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'refreshCTJSnapshot_')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('refreshCTJSnapshot_')
    .timeBased()
    .everyMinutes(5)
    .create();

  return 'CTJ tracker siap. Pemeriksaan otomatis setiap 5 menit.';
}

function refreshCTJSnapshot_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.openById(CTJ_TRACKER_CONFIG.SPREADSHEET_ID);
    const sheet = ss.getSheetByName(CTJ_TRACKER_CONFIG.SHEET_NAME);
    if (!sheet) throw new Error('Sheet "' + CTJ_TRACKER_CONFIG.SHEET_NAME + '" tidak ditemukan.');

    // Display values capture the evaluated values of formulas as seen in the sheet.
    const values = sheet.getDataRange().getDisplayValues();
    const normalized = values.map(row => row.map(v => String(v == null ? '' : v).trim()));
    const payload = JSON.stringify(normalized);
    const digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      payload,
      Utilities.Charset.UTF_8
    );
    const hash = digest.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');

    const props = PropertiesService.getScriptProperties();
    const oldHash = props.getProperty(CTJ_TRACKER_CONFIG.PROPERTY_HASH);
    const now = new Date();

    // First run only establishes a baseline. It is not represented as a verified edit time.
    if (!oldHash) {
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_HASH, hash);
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_CHANGED_AT, '');
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_ROWS, String(Math.max(0, values.length - 1)));
      props.setProperty('CTJ_TRACKER_FIRST_CHECK_AT_V1', now.toISOString());
      return getCTJTrackerStatus_('baseline');
    }

    if (oldHash !== hash) {
      props.setProperty(CTJ_TRACKER_PROPERTY_HASH_SAFE_(), hash);
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_CHANGED_AT, now.toISOString());
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_ROWS, String(Math.max(0, values.length - 1)));
      props.setProperty('CTJ_TRACKER_CHANGE_TYPE_V1', 'Data Google Sheets berubah');
    }

    return getCTJTrackerStatus_(oldHash === hash ? 'unchanged' : 'changed');
  } finally {
    lock.releaseLock();
  }
}

function CTJ_TRACKER_PROPERTY_HASH_SAFE_() {
  return CTJ_TRACKER_CONFIG.PROPERTY_HASH;
}

function getCTJTrackerStatus_(state) {
  const props = PropertiesService.getScriptProperties();
  const changedAt = props.getProperty(CTJ_TRACKER_CONFIG.PROPERTY_CHANGED_AT);
  return {
    ok: true,
    state: state,
    lastChangedAt: changedAt || null,
    firstCheckedAt: props.getProperty('CTJ_TRACKER_FIRST_CHECK_AT_V1') || null,
    rowCount: Number(props.getProperty(CTJ_TRACKER_CONFIG.PROPERTY_ROWS) || 0),
    timeZone: CTJ_TRACKER_CONFIG.TIME_ZONE,
    message: changedAt
      ? 'Waktu perubahan terakhir terdeteksi oleh pemeriksaan otomatis.'
      : 'Baseline awal sudah dibuat; menunggu perubahan data berikutnya.'
  };
}

/**
 * JSONP endpoint for browser dashboards (Apps Script ContentService cross-origin).
 * Example: /exec?callback=ctjTrackerCallback
 */
function doGet(e) {
  const result = refreshCTJSnapshot_();
  const callback = e && e.parameter && e.parameter.callback;
  const body = callback
    ? callback + '(' + JSON.stringify(result) + ');'
    : JSON.stringify(result);
  return ContentService
    .createTextOutput(body)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}
