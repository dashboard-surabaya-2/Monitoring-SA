/**
 * MoraRepublic - Monitoring CTJ data-change tracker
 * Shared timestamp for every dashboard visitor.
 *
 * Setup:
 * 1. Create an Apps Script project and paste this file.
 * 2. Run setupCTJTracker() once and authorize.
 * 3. Deploy as Web App: Execute as Me; access Anyone.
 * 4. Put the deployed /exec URL in CTJ_TRACKER_WEB_APP_URL in monitoring-ctj.html.
 *
 * The tracker compares the complete displayed data range in the source sheet.
 * A change in any cluster row/cell updates the shared last-change timestamp.
 */
const CTJ_TRACKER_CONFIG = {
  SPREADSHEET_ID: '1p7IheHnt4xPdBMRMgF1DPiu4_NluZLKS4MY3Ktb0OGE',
  SHEET_NAME: 'data update',
  PROPERTY_HASH: 'CTJ_LAST_DATA_HASH_V2',
  PROPERTY_CHANGED_AT: 'CTJ_LAST_CHANGED_AT_V2',
  PROPERTY_ROWS: 'CTJ_LAST_ROW_COUNT_V2',
  PROPERTY_FIRST_CHECK: 'CTJ_TRACKER_FIRST_CHECK_AT_V2',
  TIME_ZONE: 'Asia/Jakarta'
};

function setupCTJTracker() {
  const ss = SpreadsheetApp.openById(CTJ_TRACKER_CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CTJ_TRACKER_CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + CTJ_TRACKER_CONFIG.SHEET_NAME + '" tidak ditemukan.');

  // Baseline pertama hanya menjadi pembanding; bukan klaim waktu edit terakhir.
  refreshCTJSnapshot();

  // Hindari trigger ganda saat setup dijalankan ulang.
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'refreshCTJSnapshot')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('refreshCTJSnapshot')
    .timeBased()
    .everyMinutes(5)
    .create();

  return 'CTJ tracker siap. Pemeriksaan otomatis setiap 5 menit.';
}

/** Dipanggil trigger terjadwal dan endpoint dashboard. */
function refreshCTJSnapshot() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.openById(CTJ_TRACKER_CONFIG.SPREADSHEET_ID);
    const sheet = ss.getSheetByName(CTJ_TRACKER_CONFIG.SHEET_NAME);
    if (!sheet) throw new Error('Sheet "' + CTJ_TRACKER_CONFIG.SHEET_NAME + '" tidak ditemukan.');

    // Memeriksa seluruh isi data termasuk perubahan Visit MTD dan data cluster lain.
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

    if (!oldHash) {
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_HASH, hash);
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_ROWS, String(Math.max(0, values.length - 1)));
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_FIRST_CHECK, now.toISOString());
      return getCTJTrackerStatus_('baseline');
    }

    if (oldHash !== hash) {
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_HASH, hash);
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_CHANGED_AT, now.toISOString());
      props.setProperty(CTJ_TRACKER_CONFIG.PROPERTY_ROWS, String(Math.max(0, values.length - 1)));
      return getCTJTrackerStatus_('changed');
    }

    return getCTJTrackerStatus_('unchanged');
  } finally {
    lock.releaseLock();
  }
}

function getCTJTrackerStatus_(state) {
  const props = PropertiesService.getScriptProperties();
  return {
    ok: true,
    state: state,
    lastChangedAt: props.getProperty(CTJ_TRACKER_CONFIG.PROPERTY_CHANGED_AT) || null,
    firstCheckedAt: props.getProperty(CTJ_TRACKER_CONFIG.PROPERTY_FIRST_CHECK) || null,
    rowCount: Number(props.getProperty(CTJ_TRACKER_CONFIG.PROPERTY_ROWS) || 0),
    timeZone: CTJ_TRACKER_CONFIG.TIME_ZONE
  };
}

/** JSONP endpoint agar dapat dibaca dari dashboard lintas-origin. */
function doGet(e) {
  const result = refreshCTJSnapshot();
  const requestedCallback = e && e.parameter && e.parameter.callback;
  const callback = requestedCallback && /^[A-Za-z_$][0-9A-Za-z_$]*$/.test(requestedCallback)
    ? requestedCallback
    : null;
  const body = callback
    ? callback + '(' + JSON.stringify(result) + ');'
    : JSON.stringify(result);
  return ContentService
    .createTextOutput(body)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}
