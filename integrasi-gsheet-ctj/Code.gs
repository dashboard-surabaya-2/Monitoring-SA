const SPREADSHEET_ID = '1j6Qk9xxWeEBZeNWh_E665z-1JMCv8WB4PYVGEHE1Qj4';
const SHEET_NAME = 'UPLOAD CTJ';
const MAX_ROWS = 50000;
const MAX_CELLS = 500000;

/**
 * Jalankan sekali dari editor Apps Script yang dibuka melalui
 * Extensions > Apps Script pada spreadsheet tujuan.
 * Kode akses disimpan di Script Properties, bukan di HTML dashboard.
 */
function setUploadKey() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt(
    'Atur Kode Akses Upload CTJ',
    'Masukkan kode rahasia minimal 20 karakter. Simpan kode ini untuk dimasukkan saat upload dari dashboard.',
    ui.ButtonSet.OK_CANCEL
  );
  if (response.getSelectedButton() !== ui.Button.OK) return;
  const key = String(response.getResponseText() || '').trim();
  if (key.length < 20) {
    ui.alert('Kode terlalu pendek. Gunakan minimal 20 karakter.');
    return;
  }
  PropertiesService.getScriptProperties().setProperty('CTJ_UPLOAD_KEY', key);
  ui.alert('Kode akses berhasil disimpan.');
}

function doPost(e) {
  let result;
  try {
    const raw = e && e.parameter && e.parameter.payload;
    if (!raw) throw new Error('Payload upload tidak ditemukan.');
    const payload = JSON.parse(raw);
    if (payload.type !== 'CTJ_EXTERNAL_CSV_UPLOAD') throw new Error('Jenis permintaan tidak dikenali.');

    const expectedKey = PropertiesService.getScriptProperties().getProperty('CTJ_UPLOAD_KEY');
    if (!expectedKey) throw new Error('Kode akses belum dikonfigurasi. Jalankan setUploadKey() dari editor Apps Script.');
    if (String(payload.accessKey || '') !== expectedKey) throw new Error('Kode akses upload salah.');

    const rows = payload.rows;
    if (!Array.isArray(rows) || !rows.length) throw new Error('Data CSV kosong.');
    if (rows.length > MAX_ROWS) throw new Error('Jumlah baris melebihi batas ' + MAX_ROWS + '.');

    const columnCount = rows.reduce((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0);
    const cellCount = rows.reduce((sum, row) => sum + (Array.isArray(row) ? row.length : 0), 0);
    if (!columnCount || cellCount > MAX_CELLS) throw new Error('Jumlah sel melebihi batas yang diizinkan.');

    const values = rows.map(row => {
      if (!Array.isArray(row)) throw new Error('Format baris CSV tidak valid.');
      return Array.from({ length: columnCount }, (_, index) => {
        let value = row[index] == null ? '' : String(row[index]);
        // Cegah isi CSV diperlakukan sebagai formula spreadsheet.
        if (/^[=+@]/.test(value)) value = "'" + value;
        return value;
      });
    });

    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
      let sheet = ss.getSheetByName(SHEET_NAME);
      if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
      sheet.clearContents();
      sheet.getRange(1, 1, values.length, columnCount).setNumberFormat('@');
      sheet.getRange(1, 1, values.length, columnCount).setValues(values);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, columnCount)
        .setFontWeight('bold')
        .setBackground('#d1fae5')
        .setFontColor('#065f46');
      result = {
        ok: true,
        message: 'Upload berhasil. ' + values.length.toLocaleString('id-ID') +
          ' baris telah menggantikan isi tab ' + SHEET_NAME + '.',
        rows: values.length,
        filename: String(payload.filename || '')
      };
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    result = { ok: false, message: error && error.message ? error.message : String(error) };
  }
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
    '<script>window.parent.postMessage(' + JSON.stringify({
      type: 'CTJ_GSHEET_UPLOAD_RESULT',
      ok: !!(result && result.ok),
      message: result && result.message ? result.message : 'Tidak ada respons dari server.'
    }) + ', "*");</script>' +
    '<p>' + escapeHtml_(result && result.message ? result.message : 'Selesai.') + '</p>' +
    '</body></html>'
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function escapeHtml_(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}
