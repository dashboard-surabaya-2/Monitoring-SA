/**
 * MoraRepublic Monitoring SO - Shared CSV Backend
 * Deploy as Web App: Execute as Me; Who has access: Anyone.
 *
 * Setup:
 * 1. Create a project at https://script.google.com and paste this into Code.gs.
 * 2. Run setupBackend() once; approve the Google Drive permission request.
 * 3. Open Execution log and copy ADMIN_TOKEN. Keep it private.
 * 4. Deploy > New deployment > Web app; Execute as Me; access Anyone.
 * 5. Paste the /exec URL into CLOUD_API_URL in monitoring-sales-order.html.
 *
 * CSV is stored in a private Drive folder. Public visitors can read the latest
 * CSV because the dashboard itself is publicly accessible. Upload needs ADMIN_TOKEN.
 */
const PROP = PropertiesService.getScriptProperties();
const DATA_FILE_PROP = "MORA_SO_DATA_FILE_ID";
const FOLDER_PROP = "MORA_SO_FOLDER_ID";
const TOKEN_PROP = "MORA_SO_ADMIN_TOKEN";
const MAX_CSV_BYTES = 40 * 1024 * 1024;

function setupBackend() {
  let token = PROP.getProperty(TOKEN_PROP);
  if (!token) {
    token = Utilities.getUuid() + "-" + Utilities.getUuid();
    PROP.setProperty(TOKEN_PROP, token);
  }
  let folderId = PROP.getProperty(FOLDER_PROP);
  if (!folderId) {
    const folder = DriveApp.createFolder("MoraRepublic Monitoring SO Cloud Data");
    folderId = folder.getId();
    PROP.setProperty(FOLDER_PROP, folderId);
  }
  Logger.log("Backend siap. Simpan token ini secara pribadi:");
  Logger.log("ADMIN_TOKEN=" + token);
  Logger.log("Folder Drive ID=" + folderId);
  return "Setup selesai. Salin ADMIN_TOKEN dari Execution log.";
}

function doGet(e) {
  const callback = String((e && e.parameter && e.parameter.callback) || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$\.]*$/.test(callback)) {
    return ContentService.createTextOutput("Callback JSONP tidak valid.")
      .setMimeType(ContentService.MimeType.TEXT);
  }
  const fileId = PROP.getProperty(DATA_FILE_PROP);
  if (!fileId) return jsonp_(callback, { ok: false, message: "Belum ada dataset." });
  try {
    const file = DriveApp.getFileById(fileId);
    const csv = file.getBlob().getDataAsString("UTF-8");
    return jsonp_(callback, {
      ok: true,
      csv: csv,
      fileName: file.getName(),
      updatedAt: Utilities.formatDate(file.getLastUpdated(), Session.getScriptTimeZone(), "dd MMM yyyy HH:mm:ss")
    });
  } catch (err) {
    return jsonp_(callback, { ok: false, message: "Gagal membaca dataset: " + err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.action !== "upload") throw new Error("Aksi tidak dikenal.");
    const expected = PROP.getProperty(TOKEN_PROP);
    if (!expected || !body.token || body.token !== expected) throw new Error("Kunci Admin tidak valid.");

    const csv = String(body.csv || "");
    if (!csv.trim()) throw new Error("File CSV kosong.");
    const bytes = Utilities.newBlob(csv, "text/csv").getBytes().length;
    if (bytes > MAX_CSV_BYTES) throw new Error("Ukuran CSV melebihi batas 40 MB.");

    const folderId = PROP.getProperty(FOLDER_PROP);
    if (!folderId) throw new Error("Folder belum dibuat. Jalankan setupBackend().");
    const folder = DriveApp.getFolderById(folderId);
    const safeName = String(body.fileName || "monitoring-so.csv")
      .replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
    const newFile = folder.createFile(Utilities.newBlob(csv, "text/csv", safeName));

    const oldId = PROP.getProperty(DATA_FILE_PROP);
    PROP.setProperty(DATA_FILE_PROP, newFile.getId());
    if (oldId && oldId !== newFile.getId()) {
      try { DriveApp.getFileById(oldId).setTrashed(true); } catch (ignored) {}
    }
    return ContentService.createTextOutput(JSON.stringify({
      ok: true, fileName: newFile.getName(), updatedAt: newFile.getLastUpdated().toISOString()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function jsonp_(callback, payload) {
  const json = JSON.stringify(payload).replace(/</g, "\\u003c");
  return ContentService.createTextOutput(callback + "(" + json + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}