/**
 * MoraRepublic Monitoring SO - Shared CSV Backend with Google Admin Verification
 * Deploy as Web App: Execute as Me; Who has access: Anyone.
 *
 * Public read remains available. Upload is accepted only after Google verifies
 * the ID token and the exact admin email below.
 */
const PROP = PropertiesService.getScriptProperties();
const DATA_FILE_PROP = "MORA_SO_DATA_FILE_ID";
const FOLDER_PROP = "MORA_SO_FOLDER_ID";
const SA_FOLDER_PROP = "MORA_SA_FOLDER_ID";
const SA_PREVIOUS_FILE_PROP = "MORA_SA_PREVIOUS_FILE_ID";
const SA_CURRENT_FILE_PROP = "MORA_SA_CURRENT_FILE_ID";
const GOOGLE_CLIENT_ID = "114192723523-47jfb459po71uef2dh8pe968td8cv42d.apps.googleusercontent.com";
const ADMIN_EMAIL = "bennyhad1205@gmail.com";
const MAX_CSV_BYTES = 40 * 1024 * 1024;
const LAST_UPLOAD_STATUS_PROP = "MORA_SO_LAST_UPLOAD_STATUS";

function setupBackend() {
  let folderId = PROP.getProperty(FOLDER_PROP);
  if (!folderId) {
    const folder = DriveApp.createFolder("MoraRepublic Monitoring SO Cloud Data");
    folderId = folder.getId();
    PROP.setProperty(FOLDER_PROP, folderId);
  }
  let saFolderId = PROP.getProperty(SA_FOLDER_PROP);
  if (!saFolderId) {
    const saFolder = DriveApp.createFolder("MoraRepublic Monitoring SA Cloud Data");
    saFolderId = saFolder.getId();
    PROP.setProperty(SA_FOLDER_PROP, saFolderId);
  }
  Logger.log("Backend cloud siap.");
  Logger.log("Folder SO Drive ID=" + folderId);
  Logger.log("Folder SA Drive ID=" + saFolderId);
  return "Setup selesai. Folder penyimpanan cloud SO dan SA siap.";
}

function doGet(e) {
  const callback = String((e && e.parameter && e.parameter.callback) || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$.]*$/.test(callback)) {
    return ContentService.createTextOutput("Callback JSONP tidak valid.")
      .setMimeType(ContentService.MimeType.TEXT);
  }
  const dataset = String((e && e.parameter && e.parameter.dataset) || "so").toLowerCase();
  if (dataset === "sa") {
    try {
      const previousId = PROP.getProperty(SA_PREVIOUS_FILE_PROP);
      const currentId = PROP.getProperty(SA_CURRENT_FILE_PROP);
      const previousFile = previousId ? DriveApp.getFileById(previousId) : null;
      const currentFile = currentId ? DriveApp.getFileById(currentId) : null;
      return jsonp_(callback, {
        ok: true, dataset: "sa",
        previousCsv: previousFile ? previousFile.getBlob().getDataAsString("UTF-8") : "",
        currentCsv: currentFile ? currentFile.getBlob().getDataAsString("UTF-8") : "",
        previousFileName: previousFile ? previousFile.getName() : "",
        currentFileName: currentFile ? currentFile.getName() : "",
        previousUpdatedAt: previousFile ? previousFile.getLastUpdated().toISOString() : "",
        currentUpdatedAt: currentFile ? currentFile.getLastUpdated().toISOString() : "",
        lastUploadStatus: getLastUploadStatus_()
      });
    } catch (err) {
      return jsonp_(callback, { ok: false, dataset: "sa", message: "Gagal membaca dataset SA: " + err.message });
    }
  }
  const fileId = PROP.getProperty(DATA_FILE_PROP);
  if (!fileId) return jsonp_(callback, { ok: false, message: "Belum ada dataset.", lastUploadStatus: getLastUploadStatus_() });
  try {
    const file = DriveApp.getFileById(fileId);
    const csv = file.getBlob().getDataAsString("UTF-8");
    return jsonp_(callback, {
      ok: true,
      lastUploadStatus: getLastUploadStatus_(),
      csv: csv,
      fileName: file.getName(),
      updatedAt: Utilities.formatDate(file.getLastUpdated(), Session.getScriptTimeZone(), "dd MMM yyyy HH:mm:ss")
    });
  } catch (err) {
    return jsonp_(callback, { ok: false, message: "Gagal membaca dataset: " + err.message });
  }
}

function verifyAdminGoogleCredential_(credential) {
  if (!credential || typeof credential !== "string") throw new Error("Login Google admin diperlukan.");
  const response = UrlFetchApp.fetch(
    "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential),
    { muteHttpExceptions: true }
  );
  if (response.getResponseCode() !== 200) throw new Error("Sesi Google tidak valid atau sudah kedaluwarsa. Silakan login ulang.");
  const claims = JSON.parse(response.getContentText() || "{}");
  // tokeninfo is called directly over HTTPS from Google's OAuth endpoint.
  // Validate audience, exact admin email, verified email, and expiry.
  // Do not require an "iss" field: Google's tokeninfo response may omit it.
  if (claims.aud !== GOOGLE_CLIENT_ID ||
      String(claims.email || "").toLowerCase() !== ADMIN_EMAIL ||
      String(claims.email_verified).toLowerCase() !== "true" ||
      Number(claims.exp || 0) * 1000 <= Date.now()) {
    throw new Error("Akun Google tidak cocok dengan admin yang diizinkan. Pastikan login memakai " + ADMIN_EMAIL + ".");
  }
  return claims.email;
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.action !== "upload") throw new Error("Aksi tidak dikenal.");
    verifyAdminGoogleCredential_(body.credential);

    const csv = String(body.csv || "");
    if (!csv.trim()) throw new Error("File CSV kosong.");
    const bytes = Utilities.newBlob(csv, "text/csv").getBytes().length;
    if (bytes > MAX_CSV_BYTES) throw new Error("Ukuran CSV melebihi batas 40 MB.");

    const datasetKey = String(body.datasetKey || "so").toLowerCase();
    if (datasetKey === "sa_previous" || datasetKey === "sa_current") {
      const saFolderId = PROP.getProperty(SA_FOLDER_PROP);
      if (!saFolderId) throw new Error("Folder SA belum dibuat. Jalankan setupBackend() pada Apps Script.");
      const saFolder = DriveApp.getFolderById(saFolderId);
      const safeSaName = String(body.fileName || (datasetKey + ".csv")).replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
      const saLock = LockService.getScriptLock();
      saLock.waitLock(30000);
      let saNewFile;
      try {
        saNewFile = saFolder.createFile(Utilities.newBlob(csv, "text/csv", safeSaName));
        const slotProp = datasetKey === "sa_previous" ? SA_PREVIOUS_FILE_PROP : SA_CURRENT_FILE_PROP;
        const oldSaFileId = PROP.getProperty(slotProp);
        PROP.setProperty(slotProp, saNewFile.getId());
        if (oldSaFileId && oldSaFileId !== saNewFile.getId()) {
          try { DriveApp.getFileById(oldSaFileId).setTrashed(true); }
          catch (cleanupError) { Logger.log("Gagal menghapus file SA sebelumnya: " + cleanupError.message); }
        }
      } finally { saLock.releaseLock(); }
      saveLastUploadStatus_({ ok: true, datasetKey: datasetKey, fileName: saNewFile.getName(), timestamp: Date.now(), message: "Dataset SA berhasil diperbarui." });
      return ContentService.createTextOutput(JSON.stringify({
        ok: true, datasetKey: datasetKey, fileName: saNewFile.getName(), updatedAt: saNewFile.getLastUpdated().toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }
    if (datasetKey !== "so") throw new Error("Jenis dataset tidak dikenal.");
    const folderId = PROP.getProperty(FOLDER_PROP);
    if (!folderId) throw new Error("Folder belum dibuat. Jalankan setupBackend().");
    const folder = DriveApp.getFolderById(folderId);
    const safeName = String(body.fileName || "monitoring-so.csv")
      .replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
    // Serialize uploads so simultaneous uploads cannot break retention ordering.
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    let newFile;
    try {
      newFile = folder.createFile(Utilities.newBlob(csv, "text/csv", safeName));
      PROP.setProperty(DATA_FILE_PROP, newFile.getId());

      // Keep only the 3 newest CSV files in this cloud folder.
      // Older files are moved to Drive trash automatically.
      cleanupOldCsvFiles_(folder, 3);
    } finally {
      lock.releaseLock();
    }
    saveLastUploadStatus_({ ok: true, fileName: newFile.getName(), timestamp: Date.now(), message: "File tersimpan. Cloud menyimpan maksimal 3 upload terbaru." });
    return ContentService.createTextOutput(JSON.stringify({
      ok: true, fileName: newFile.getName(), updatedAt: newFile.getLastUpdated().toISOString()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    saveLastUploadStatus_({ ok: false, timestamp: Date.now(), message: String(err && err.message || err).slice(0, 240) });
    return ContentService.createTextOutput(JSON.stringify({ ok: false, message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/** Keep only the newest maxFiles files in the shared cloud folder. */
function cleanupOldCsvFiles_(folder, maxFiles) {
  const files = [];
  const iterator = folder.getFiles();
  while (iterator.hasNext()) {
    const file = iterator.next();
    files.push({ file: file, created: file.getDateCreated().getTime() });
  }
  files.sort(function(a, b) { return b.created - a.created; });
  for (let i = maxFiles; i < files.length; i++) {
    try {
      const oldFileId = files[i].file.getId();
      files[i].file.setTrashed(true);
      if (PROP.getProperty(DATA_FILE_PROP) === oldFileId) {
        PROP.setProperty(DATA_FILE_PROP, files[0].file.getId());
      }
    } catch (cleanupError) {
      Logger.log("Gagal menghapus file lama " + files[i].file.getName() + ": " + cleanupError.message);
    }
  }
}

function saveLastUploadStatus_(status) {
  PROP.setProperty(LAST_UPLOAD_STATUS_PROP, JSON.stringify(status));
}

function getLastUploadStatus_() {
  try { return JSON.parse(PROP.getProperty(LAST_UPLOAD_STATUS_PROP) || "null"); }
  catch (err) { return null; }
}

function jsonp_(callback, payload) {
  const json = JSON.stringify(payload).replace(/</g, "\\u003c");
  return ContentService.createTextOutput(callback + "(" + json + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}


/** Run this function manually once from the Apps Script editor as the project owner.
 * It triggers Google's authorization prompt for the external_request scope.
 */
function authorizeExternalRequest() {
  const response = UrlFetchApp.fetch("https://www.googleapis.com/", { muteHttpExceptions: true });
  Logger.log("External request authorization check: HTTP " + response.getResponseCode());
}
