/**
 * MoraRepublic Monitoring SO - Shared CSV Backend with Google Admin Verification
 * Deploy as Web App: Execute as Me; Who has access: Anyone.
 * Public read remains available. Admin sessions expire at 00:00 WIB.
 */
const PROP = PropertiesService.getScriptProperties();
const DATA_FILE_PROP = "MORA_SO_DATA_FILE_ID";
const FOLDER_PROP = "MORA_SO_FOLDER_ID";
const SA_FOLDER_PROP = "MORA_SA_FOLDER_ID";
const SA_PREVIOUS_FILE_PROP = "MORA_SA_PREVIOUS_FILE_ID";
const SA_PREVIOUS_VERSION_PROP = "MORA_SA_PREVIOUS_VERSION";
const SA_CURRENT_FILE_PROP = "MORA_SA_CURRENT_FILE_ID";
const WO_FOLDER_PROP = "MORA_WO_FOLDER_ID";
const WO_LATEST_FILE_PROP = "MORA_WO_LATEST_FILE_ID";
const WO_LAST_UPLOAD_STATUS_PROP = "MORA_WO_LAST_UPLOAD_STATUS";
const WO_LAST_CLEANUP_DATE_PROP = "MORA_WO_LAST_CLEANUP_DATE";
const WO_MAPPING_FILE_PROP = "MORA_WO_MASTER_MAPPING_FILE_ID";
const SA_SYNC_VERSION_PROP = "MORA_SA_SYNC_VERSION";
const SA_SHEET_SYNC_STATUS_PROP = "MORA_SA_SHEET_SYNC_STATUS";
const SA_SHEET_SPREADSHEET_ID_PROP = "MORA_SA_SHEET_SPREADSHEET_ID";
const SA_SHEET_TAB_NAME = "Data SA";
const SA_SHEET_START_ROW = 21853;
const SA_SHEET_BSM_TARGET = "bennyhadiawan";
const SO_SYNC_VERSION_PROP = "MORA_SO_SYNC_VERSION";
const WO_SYNC_VERSION_PROP = "MORA_WO_SYNC_VERSION";
const WO_LATEST_FILE_NAME_PROP = "MORA_WO_LATEST_FILE_NAME";
const WO_SYNC_UPDATED_AT_PROP = "MORA_WO_SYNC_UPDATED_AT";
const GOOGLE_CLIENT_ID = "114192723523-47jfb459po71uef2dh8pe968td8cv42d.apps.googleusercontent.com";
const ADMIN_EMAIL = "bennyhad1205@gmail.com";
const MAX_CSV_BYTES = 40 * 1024 * 1024;
const LAST_UPLOAD_STATUS_PROP = "MORA_SO_LAST_UPLOAD_STATUS";
const DAILY_SESSION_PREFIX = "MORA_ADMIN_DAILY_SESSION_";
const ADMIN_TIME_ZONE = "Asia/Jakarta";
const UPLOAD_TEMP_FOLDER_PROP = "MORA_UPLOAD_TEMP_FOLDER_ID";
const UPLOAD_META_PREFIX = "MORA_RESUMABLE_UPLOAD_";
const UPLOAD_MAX_CHUNKS = 500;
const UPLOAD_CHUNK_MAX_CHARS = 550000;
const UPLOAD_CLEANUP_DATE_PROP = "MORA_UPLOAD_CLEANUP_DATE";

function setupBackend() {
  let folderId = PROP.getProperty(FOLDER_PROP);
  if (!folderId) {
    const folder = DriveApp.createFolder("MoraRepublic Monitoring SO Cloud Data");
    folderId = folder.getId(); PROP.setProperty(FOLDER_PROP, folderId);
  }
  let saFolderId = PROP.getProperty(SA_FOLDER_PROP);
  if (!saFolderId) {
    const folder = DriveApp.createFolder("MoraRepublic Monitoring SA Cloud Data");
    saFolderId = folder.getId(); PROP.setProperty(SA_FOLDER_PROP, saFolderId);
  }
  let woFolderId = PROP.getProperty(WO_FOLDER_PROP);
  if (!woFolderId) {
    const folder = DriveApp.createFolder("MoraRepublic Monitoring WO Cloud Data");
    woFolderId = folder.getId(); PROP.setProperty(WO_FOLDER_PROP, woFolderId);
  }
  let uploadTempFolderId = PROP.getProperty(UPLOAD_TEMP_FOLDER_PROP);
  if (!uploadTempFolderId) {
    uploadTempFolderId = DriveApp.createFolder("MoraRepublic Temporary Upload Parts").getId();
    PROP.setProperty(UPLOAD_TEMP_FOLDER_PROP, uploadTempFolderId);
  }
  Logger.log("Temporary upload folder Drive ID=" + uploadTempFolderId);
  Logger.log("Folder SO Drive ID=" + folderId);
  Logger.log("Folder SA Drive ID=" + saFolderId);
  Logger.log("Folder WO Drive ID=" + woFolderId);
  return "Setup selesai. Folder penyimpanan cloud SO, SA, dan WO siap.";
}

function doGet(e) {
  const callback = String((e && e.parameter && e.parameter.callback) || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$.]*$/.test(callback)) {
    return ContentService.createTextOutput("Callback JSONP tidak valid.").setMimeType(ContentService.MimeType.TEXT);
  }
  const action = String((e && e.parameter && e.parameter.action) || "").toLowerCase();
  if (action === "upload_status") {
    try {
      verifyDailyAdminSession_(String(e.parameter.sessionToken || ""));
      return jsonp_(callback, getResumableUploadStatus_(String(e.parameter.uploadId || "")));
    } catch (statusError) { return jsonp_(callback,{ok:false,state:"error",message:String(statusError.message||statusError)}); }
  }
  if (action === "create_admin_session") {
    try {
      const email = verifyAdminGoogleCredential_(String(e.parameter.credential || ""));
      const now = new Date();
      const today = Utilities.formatDate(now, ADMIN_TIME_ZONE, "yyyy-MM-dd");
      const p = today.split("-").map(Number);
      const expiresAt = Date.UTC(p[0], p[1]-1, p[2]+1) - 7*60*60*1000;
      const sessionToken = Utilities.getUuid() + Utilities.getUuid();
      PROP.setProperty(DAILY_SESSION_PREFIX + sessionToken, JSON.stringify({email:email,expiresAt:expiresAt,dateJakarta:today}));
      return jsonp_(callback,{ok:true,sessionToken:sessionToken,email:email,expiresAt:expiresAt,dateJakarta:today});
    } catch(err) { return jsonp_(callback,{ok:false,message:String(err.message||err)}); }
  }
  if (action === "validate_admin_session") {
    try {
      const email = verifyDailyAdminSession_(String(e.parameter.sessionToken || ""));
      return jsonp_(callback,{ok:true,email:email});
    } catch(err) { return jsonp_(callback,{ok:false,message:String(err.message||err)}); }
  }
  const dataset = String((e && e.parameter && e.parameter.dataset) || "so").toLowerCase();
  if (dataset === "sa") {
    try {
      if (String(e.parameter.meta || "") === "1") {
        const savedVersion=PROP.getProperty(SA_SYNC_VERSION_PROP);
        if (savedVersion) return jsonp_(callback,{ok:true,dataset:"sa",version:savedVersion,updatedAt:savedVersion,archiveMonths:getSAArchiveMonthList_(getSAArchiveIndex_()),lastUploadStatus:getLastUploadStatus_(),sheetSyncStatus:getSASheetSyncStatus_()});
      }
      const archiveIndex=getSAArchiveIndex_();
      const requestedMonth=String(e.parameter.month||"").trim();
      if (requestedMonth) {
        if (!/^\d{4}-\d{2}$/.test(requestedMonth)) throw new Error("Format bulan harus YYYY-MM.");
        const archive=archiveIndex.months[requestedMonth];
        if (!archive || !archive.fileId) return jsonp_(callback,{ok:false,dataset:"sa",month:requestedMonth,message:"Arsip SA bulan "+requestedMonth+" belum tersedia."});
        const archiveFile=DriveApp.getFileById(archive.fileId);
        return jsonp_(callback,{ok:true,dataset:"sa",month:requestedMonth,csv:archiveFile.getBlob().getDataAsString("UTF-8"),fileName:archive.fileName||archiveFile.getName(),updatedAt:archive.updatedAt||archiveFile.getLastUpdated().toISOString()});
      }
      const previousId=PROP.getProperty(SA_PREVIOUS_FILE_PROP), currentId=PROP.getProperty(SA_CURRENT_FILE_PROP);
      const previousFile=previousId?DriveApp.getFileById(previousId):null, currentFile=currentId?DriveApp.getFileById(currentId):null;
      let previousVersion=PROP.getProperty(SA_PREVIOUS_VERSION_PROP);
      if(!previousVersion){
        previousVersion=previousFile?String(previousFile.getLastUpdated().getTime()):"none";
        PROP.setProperty(SA_PREVIOUS_VERSION_PROP,previousVersion);
      }
      const version=getSaSyncVersion_(previousFile,currentFile);
      if (String(e.parameter.meta || "") === "1") return jsonp_(callback,{ok:true,dataset:"sa",version:version,previousVersion:previousVersion,updatedAt:version,archiveMonths:getSAArchiveMonthList_(archiveIndex),lastUploadStatus:getLastUploadStatus_(),sheetSyncStatus:getSASheetSyncStatus_()});
      const sendPreviousCsv=String(e.parameter.previousVersion||"")!==previousVersion;
      return jsonp_(callback,{ok:true,dataset:"sa",version:version,previousVersion:previousVersion,
        previousCsv:sendPreviousCsv&&previousFile?previousFile.getBlob().getDataAsString("UTF-8"):"",
        currentCsv:currentFile?currentFile.getBlob().getDataAsString("UTF-8"):"",
        previousFileName:previousFile?previousFile.getName():"",currentFileName:currentFile?currentFile.getName():"",
        previousUpdatedAt:previousFile?previousFile.getLastUpdated().toISOString():"",
        currentUpdatedAt:currentFile?currentFile.getLastUpdated().toISOString():"",
        archiveMonths:getSAArchiveMonthList_(archiveIndex),lastUploadStatus:getLastUploadStatus_(),sheetSyncStatus:getSASheetSyncStatus_()});
    } catch(err) { return jsonp_(callback,{ok:false,dataset:"sa",message:"Gagal membaca dataset SA: "+err.message}); }
  }
  if (dataset === "wo_mapping") {
    try {
      const fileId=PROP.getProperty(WO_MAPPING_FILE_PROP);
      if (fileId) {
        const file=DriveApp.getFileById(fileId);
        const mapping=JSON.parse(file.getBlob().getDataAsString("UTF-8"));
        return jsonp_(callback,{ok:true,dataset:"wo_mapping",mapping:mapping,fileName:file.getName(),updatedAt:file.getLastUpdated().toISOString()});
      }
      return jsonp_(callback,{ok:false,dataset:"wo_mapping",message:"Master Mapping WO cloud belum pernah diupload."});
    } catch(err) { return jsonp_(callback,{ok:false,dataset:"wo_mapping",message:"Gagal membaca Master Mapping WO: "+err.message}); }
  }
  if (dataset === "wo") {
    try {
      const fileId=PROP.getProperty(WO_LATEST_FILE_PROP);
      if (String(e.parameter.meta || "") === "1") {
        const savedVersion=PROP.getProperty(WO_SYNC_VERSION_PROP);
        if (savedVersion && fileId) return jsonp_(callback,{ok:true,dataset:"wo",version:savedVersion,updatedAt:PROP.getProperty(WO_SYNC_UPDATED_AT_PROP)||"",fileName:PROP.getProperty(WO_LATEST_FILE_NAME_PROP)||"Dataset WO Cloud.csv",lastUploadStatus:getWOLastUploadStatus_()});
      }
      if (!fileId) return jsonp_(callback,{ok:false,dataset:"wo",message:"Belum ada dataset WO di cloud.",lastUploadStatus:getWOLastUploadStatus_()});
      const file=DriveApp.getFileById(fileId);
      const version=getDatasetSyncVersion_(WO_SYNC_VERSION_PROP,file.getLastUpdated().getTime());
      const meta={ok:true,dataset:"wo",version:version,fileName:file.getName(),updatedAt:file.getLastUpdated().toISOString(),lastUploadStatus:getWOLastUploadStatus_()};
      if (String(e.parameter.meta || "") === "1") return jsonp_(callback,meta);
      meta.csv=file.getBlob().getDataAsString("UTF-8");
      return jsonp_(callback,meta);
    } catch(err) { return jsonp_(callback,{ok:false,dataset:"wo",message:"Gagal membaca dataset WO: "+err.message,lastUploadStatus:getWOLastUploadStatus_()}); }
  }
  const fileId=PROP.getProperty(DATA_FILE_PROP);
  if (String(e.parameter.meta || "") === "1") {
    const savedVersion=PROP.getProperty(SO_SYNC_VERSION_PROP);
    if (savedVersion) return jsonp_(callback,{ok:true,dataset:"so",version:savedVersion,updatedAt:savedVersion,lastUploadStatus:getLastUploadStatus_()});
  }
  if (!fileId) return jsonp_(callback,{ok:false,message:"Belum ada dataset.",lastUploadStatus:getLastUploadStatus_()});
  try {
    const file=DriveApp.getFileById(fileId);
    const version=getDatasetSyncVersion_(SO_SYNC_VERSION_PROP,file.getLastUpdated().getTime());
    if (String(e.parameter.meta || "") === "1") return jsonp_(callback,{ok:true,dataset:"so",version:version,updatedAt:version,lastUploadStatus:getLastUploadStatus_()});
    const csv=file.getBlob().getDataAsString("UTF-8");
    return jsonp_(callback,{ok:true,version:version,lastUploadStatus:getLastUploadStatus_(),csv:csv,fileName:file.getName(),
      updatedAt:Utilities.formatDate(file.getLastUpdated(),Session.getScriptTimeZone(),"dd MMM yyyy HH:mm:ss")});
  } catch(err) { return jsonp_(callback,{ok:false,message:"Gagal membaca dataset: "+err.message}); }
}

function verifyAdminGoogleCredential_(credential) {
  if (!credential || typeof credential!=="string") throw new Error("Login Google admin diperlukan.");
  const response=UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(credential),{muteHttpExceptions:true});
  if (response.getResponseCode()!==200) throw new Error("Sesi Google tidak valid atau sudah kedaluwarsa. Silakan login ulang.");
  const claims=JSON.parse(response.getContentText()||"{}");
  if (claims.aud!==GOOGLE_CLIENT_ID || String(claims.email||"").toLowerCase()!==ADMIN_EMAIL ||
      String(claims.email_verified).toLowerCase()!=="true" || Number(claims.exp||0)*1000<=Date.now()) {
    throw new Error("Akun Google tidak cocok dengan admin yang diizinkan. Pastikan login memakai "+ADMIN_EMAIL+".");
  }
  return claims.email;
}
function verifyDailyAdminSession_(sessionToken) {
  if (!sessionToken || typeof sessionToken!=="string") throw new Error("Sesi admin harian tidak ditemukan. Silakan login Google.");
  const key=DAILY_SESSION_PREFIX+sessionToken, raw=PROP.getProperty(key);
  if (!raw) throw new Error("Sesi admin tidak valid. Silakan login kembali.");
  let session;
  try { session=JSON.parse(raw); } catch(err) { PROP.deleteProperty(key); throw new Error("Sesi admin rusak. Silakan login kembali."); }
  if (!session || session.email!==ADMIN_EMAIL || Number(session.expiresAt||0)<=Date.now()) {
    PROP.deleteProperty(key); throw new Error("Sesi admin harian telah berakhir. Silakan login kembali.");
  }
  return session.email;
}

function doPost(e) {
  let datasetKey="so";
  try {
    const body=JSON.parse((e&&e.postData&&e.postData.contents)||"{}");
    if (body.action==="chunk_init") return handleChunkInit_(body);
    if (body.action==="chunk_part") return handleChunkPart_(body);
    if (body.action==="chunk_finalize") return handleChunkFinalize_(body);
    if (body.action==="chunk_abort") return handleChunkAbort_(body);
    if (body.action!=="upload") throw new Error("Aksi tidak dikenal.");
    verifyDailyAdminSession_(body.sessionToken);
    const csv=String(body.csv||"");
    if (!csv.trim()) throw new Error("File CSV kosong.");
    if (Utilities.newBlob(csv,"text/csv").getBytes().length>MAX_CSV_BYTES) throw new Error("Ukuran CSV melebihi batas 40 MB.");
    datasetKey=String(body.datasetKey||"so").toLowerCase();

    if (datasetKey==="sa_archive") {
      const folderId=PROP.getProperty(SA_FOLDER_PROP);
      if (!folderId) throw new Error("Folder SA belum dibuat. Jalankan setupBackend().");
      const archiveResult=saveSAMonthlyArchives_(csv,String(body.fileName||"sa-upload.csv"));
      let sheetSyncStatus=null;
      try {
        sheetSyncStatus=syncCurrentSaCsvToGoogleSheet_(csv);
      } catch(sheetError) {
        sheetSyncStatus={ok:false,timestamp:Date.now(),message:String(sheetError&&sheetError.message||sheetError).slice(0,240)};
        saveSASheetSyncStatus_(sheetSyncStatus);
        Logger.log("Sinkronisasi Google Sheets SA gagal; arsip Cloud SA tetap berhasil: "+sheetSyncStatus.message);
      }
      PROP.setProperty(SA_SYNC_VERSION_PROP,makeSyncVersion_());
      saveLastUploadStatus_({ok:true,datasetKey:"sa_archive",fileName:String(body.fileName||"sa-upload.csv"),timestamp:Date.now(),message:"Arsip SA bulanan berhasil diperbarui.",archiveMonths:archiveResult.updatedMonths,sheetSyncStatus:sheetSyncStatus});
      return ContentService.createTextOutput(JSON.stringify({ok:true,datasetKey:"sa_archive",archiveMonths:archiveResult.updatedMonths,archiveCount:archiveResult.archiveCount,sheetSyncStatus:sheetSyncStatus})).setMimeType(ContentService.MimeType.JSON);
    }

    if (datasetKey==="sa_previous" || datasetKey==="sa_current") {
      if(datasetKey==="sa_previous" && isSaPreviousUploadLocked_()) throw new Error("Upload data bulan lalu ditutup mulai tanggal 12 sampai akhir bulan. Data bulan lalu sudah final.");
      const folderId=PROP.getProperty(SA_FOLDER_PROP);
      if (!folderId) throw new Error("Folder SA belum dibuat. Jalankan setupBackend().");
      const folder=DriveApp.getFolderById(folderId);
      const name=String(body.fileName||(datasetKey+".csv")).replace(/[\\/:*?"<>|]/g,"_").slice(0,120);
      const lock=LockService.getScriptLock(); lock.waitLock(30000);
      let newFile;
      try {
        newFile=folder.createFile(Utilities.newBlob(csv,"text/csv",name));
        const prop=datasetKey==="sa_previous"?SA_PREVIOUS_FILE_PROP:SA_CURRENT_FILE_PROP;
        const oldId=PROP.getProperty(prop); PROP.setProperty(prop,newFile.getId());
        if(datasetKey==="sa_previous") PROP.setProperty(SA_PREVIOUS_VERSION_PROP,makeSyncVersion_());
        PROP.setProperty(SA_SYNC_VERSION_PROP,makeSyncVersion_());
        if (oldId && oldId!==newFile.getId()) { try { DriveApp.getFileById(oldId).setTrashed(true); } catch(cleanupError) { Logger.log(cleanupError.message); } }
      } finally { lock.releaseLock(); }
      let sheetSyncStatus=null;
      if (datasetKey==="sa_current") {
        try { sheetSyncStatus=syncCurrentSaCsvToGoogleSheet_(csv); }
        catch(sheetError) {
          sheetSyncStatus={ok:false,timestamp:Date.now(),message:String(sheetError&&sheetError.message||sheetError).slice(0,240)};
          saveSASheetSyncStatus_(sheetSyncStatus);
          Logger.log("Sinkronisasi Google Sheets SA gagal; Cloud SA tetap berhasil: "+sheetSyncStatus.message);
        }
      }
      saveLastUploadStatus_({ok:true,datasetKey:datasetKey,fileName:newFile.getName(),timestamp:Date.now(),message:"Dataset SA berhasil diperbarui.",sheetSyncStatus:sheetSyncStatus});
      return ContentService.createTextOutput(JSON.stringify({ok:true,datasetKey:datasetKey,fileName:newFile.getName(),updatedAt:newFile.getLastUpdated().toISOString(),sheetSyncStatus:sheetSyncStatus})).setMimeType(ContentService.MimeType.JSON);
    }

    if (datasetKey==="wo_mapping") {
      const mappingText=String(body.csv||"");
      let mapping;
      try { mapping=JSON.parse(mappingText); } catch(parseError) { throw new Error("Format master mapping JSON tidak valid."); }
      if (!mapping || typeof mapping!=="object" || Array.isArray(mapping)) throw new Error("Master mapping harus berupa objek cluster dan area.");
      const entries=Object.entries(mapping);
      if (!entries.length || entries.length>20000) throw new Error("Jumlah mapping harus antara 1 sampai 20.000 cluster.");
      entries.forEach(([cluster,area])=>{
        const key=String(cluster||"").trim(), value=String(area||"").trim().toUpperCase();
        if (!key) throw new Error("Ditemukan nama cluster kosong.");
        if (value!=="SURABAYA" && value!=="SIDOARJO") throw new Error("Area untuk cluster '"+key+"' harus SURABAYA atau SIDOARJO.");
      });
      const folderId=PROP.getProperty(WO_FOLDER_PROP);
      if (!folderId) throw new Error("Folder WO belum dibuat. Jalankan setupBackend().");
      const folder=DriveApp.getFolderById(folderId);
      const lock=LockService.getScriptLock(); lock.waitLock(30000);
      let newFile;
      try {
        newFile=folder.createFile(Utilities.newBlob(JSON.stringify(mapping), "application/json", "wo-master-area-map.json"));
        const oldId=PROP.getProperty(WO_MAPPING_FILE_PROP);
        PROP.setProperty(WO_MAPPING_FILE_PROP,newFile.getId());
        if (oldId && oldId!==newFile.getId()) { try { DriveApp.getFileById(oldId).setTrashed(true); } catch(cleanupError) { Logger.log(cleanupError.message); } }
      } finally { lock.releaseLock(); }
      saveWOLastUploadStatus_({ok:true,datasetKey:"wo_mapping",fileName:newFile.getName(),timestamp:Date.now(),message:"Master Mapping WO berhasil diperbarui."});
      return ContentService.createTextOutput(JSON.stringify({ok:true,datasetKey:"wo_mapping",fileName:newFile.getName(),updatedAt:newFile.getLastUpdated().toISOString(),count:entries.length})).setMimeType(ContentService.MimeType.JSON);
    }

    if (datasetKey==="wo") {
      const folderId=PROP.getProperty(WO_FOLDER_PROP);
      if (!folderId) throw new Error("Folder WO belum dibuat. Jalankan setupBackend() pada Apps Script.");
      const folder=DriveApp.getFolderById(folderId);
      const name=String(body.fileName||"monitoring-wo.csv").replace(/[\\/:*?"<>|]/g,"_").slice(0,120);
      if (!/\.csv$/i.test(name)) throw new Error("Nama file harus berakhiran .CSV.");
      const lock=LockService.getScriptLock(); lock.waitLock(30000);
      let newFile;
      try {
        // Simpan dan aktifkan file baru terlebih dahulu. File lama tetap aman jika pembuatan gagal.
        newFile=folder.createFile(Utilities.newBlob(csv,"text/csv",name));
        const previousActiveId=PROP.getProperty(WO_LATEST_FILE_PROP);
        PROP.setProperty(WO_LATEST_FILE_PROP,newFile.getId());
        PROP.setProperty(WO_SYNC_VERSION_PROP,makeSyncVersion_());
        PROP.setProperty(WO_LATEST_FILE_NAME_PROP,newFile.getName());
        PROP.setProperty(WO_SYNC_UPDATED_AT_PROP,newFile.getLastUpdated().toISOString());

        // Hapus hanya file CSV lama. Master mapping JSON dan file non-CSV tidak disentuh.
        const it=folder.getFiles();
        while(it.hasNext()) {
          const oldFile=it.next();
          if (oldFile.getId()===newFile.getId()) continue;
          if (!/\.csv$/i.test(oldFile.getName())) continue;
          try { oldFile.setTrashed(true); }
          catch(cleanupError) { Logger.log("Gagal menghapus CSV WO lama "+oldFile.getName()+": "+cleanupError.message); }
        }
      } catch(uploadError) {
        // Jika penyimpanan baru gagal sebelum aktif, pertahankan pointer lama.
        if (newFile) {
          try { PROP.setProperty(WO_LATEST_FILE_PROP,newFile.getId()); } catch(ignore) {}
        }
        throw uploadError;
      } finally { lock.releaseLock(); }
      saveWOLastUploadStatus_({ok:true,fileName:newFile.getName(),timestamp:Date.now(),message:"WO berhasil diperbarui. Hanya 1 CSV terbaru yang disimpan; Master Mapping tetap aman."});
      return ContentService.createTextOutput(JSON.stringify({ok:true,datasetKey:"wo",fileName:newFile.getName(),updatedAt:newFile.getLastUpdated().toISOString()})).setMimeType(ContentService.MimeType.JSON);
    }

    if (datasetKey!=="so") throw new Error("Jenis dataset tidak dikenal.");
    const folderId=PROP.getProperty(FOLDER_PROP);
    if (!folderId) throw new Error("Folder SO belum dibuat. Jalankan setupBackend().");
    const folder=DriveApp.getFolderById(folderId);
    const name=String(body.fileName||"monitoring-so.csv").replace(/[\\/:*?"<>|]/g,"_").slice(0,120);
    const lock=LockService.getScriptLock(); lock.waitLock(30000);
    let newFile;
    try { newFile=folder.createFile(Utilities.newBlob(csv,"text/csv",name)); PROP.setProperty(DATA_FILE_PROP,newFile.getId()); PROP.setProperty(SO_SYNC_VERSION_PROP,makeSyncVersion_()); cleanupOldCsvFiles_(folder,3); }
    finally { lock.releaseLock(); }
    saveLastUploadStatus_({ok:true,fileName:newFile.getName(),timestamp:Date.now(),message:"File tersimpan. Cloud menyimpan maksimal 3 upload terbaru."});
    return ContentService.createTextOutput(JSON.stringify({ok:true,fileName:newFile.getName(),updatedAt:newFile.getLastUpdated().toISOString()})).setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    const status={ok:false,datasetKey:datasetKey,timestamp:Date.now(),message:String(err&&err.message||err).slice(0,240)};
    if (datasetKey==="wo" || datasetKey==="wo_mapping") saveWOLastUploadStatus_(status); else saveLastUploadStatus_(status);
    return ContentService.createTextOutput(JSON.stringify({ok:false,message:err.message})).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Sinkronkan hanya CSV SA bulan berjalan ke tab Data SA.
 * Data Dashboard SA sudah disimpan terlebih dahulu; kegagalan di sini tidak membatalkan upload dashboard.
 */
function getSAArchiveIndex_() {
  const raw=PROP.getProperty("MORA_SA_MONTHLY_ARCHIVE_INDEX");
  if(!raw) return {version:1,months:{}};
  try {
    const parsed=JSON.parse(raw);
    return parsed&&parsed.months?parsed:{version:1,months:{}};
  } catch(err) {
    throw new Error("Indeks arsip bulanan SA rusak. Tidak ada arsip yang diubah; periksa Script Properties.");
  }
}
function getSAArchiveMonthList_(index) {
  return Object.keys((index&&index.months)||{}).sort().map(key=>({
    month:key,fileName:index.months[key].fileName||("SA_"+key+".csv"),
    rowCount:Number(index.months[key].rowCount||0),
    updatedAt:index.months[key].updatedAt||""
  }));
}
function parseSAMonthKey_(value) {
  if(value instanceof Date&&!isNaN(value.getTime())) return Utilities.formatDate(value,Session.getScriptTimeZone()||ADMIN_TIME_ZONE,"yyyy-MM");
  const s=String(value==null?"":value).trim().split(" ")[0];
  let m=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if(m){const mo=Number(m[2]),d=Number(m[3]);return mo>=1&&mo<=12&&d>=1&&d<=31?m[1]+"-"+String(mo).padStart(2,"0"):"";}
  m=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if(m){const p0=Number(m[1]),p1=Number(m[2]),y=Number(m[3]),mo=p0>12?p1:p0,d=p0>12?p0:p1;return mo>=1&&mo<=12&&d>=1&&d<=31?String(y)+"-"+String(mo).padStart(2,"0"):"";}
  return "";
}
function csvCell_(value) {
  const text=String(value==null?"":value);
  return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
}
function stringifySACsv_(rows) {
  return rows.map(row=>row.map(csvCell_).join(",")).join("\r\n");
}
function splitSACsvByMonth_(csv) {
  const parsed=Utilities.parseCsv(String(csv||""));
  if(!parsed||parsed.length<2) throw new Error("CSV SA tidak memiliki baris data.");
  const headers=parsed[0].map(v=>String(v||"").replace(/^\uFEFF/,"").trim());
  const normalized=headers.map(v=>v.toLowerCase().replace(/[^a-z0-9]/g,""));
  const dateIndex=normalized.indexOf("serviceactivationdate");
  if(dateIndex<0) throw new Error("Kolom service_activation_date tidak ditemukan pada CSV.");
  const groups={};
  for(let i=1;i<parsed.length;i++){
    const row=(parsed[i]||[]).slice();
    if(row.every(v=>String(v==null?"":v).trim()==="")) continue;
    if(row.length>headers.length) throw new Error("Jumlah kolom tidak konsisten pada baris CSV "+(i+1)+".");
    while(row.length<headers.length) row.push("");
    const month=parseSAMonthKey_(row[dateIndex]);
    if(!month) throw new Error("service_activation_date tidak valid pada baris CSV "+(i+1)+".");
    if(!groups[month]) groups[month]=[];
    groups[month].push(row);
  }
  if(!Object.keys(groups).length) throw new Error("CSV SA tidak berisi data aktivasi.");
  const result={};
  Object.keys(groups).sort().forEach(month=>{result[month]=stringifySACsv_([headers].concat(groups[month]));});
  return result;
}
function seedLegacySAMonthlyArchives_(index,folder) {
  const next={version:1,months:Object.assign({},index.months||{})};
  const legacyIds=[PROP.getProperty(SA_PREVIOUS_FILE_PROP),PROP.getProperty(SA_CURRENT_FILE_PROP)].filter(Boolean);
  legacyIds.forEach(id=>{
    const file=DriveApp.getFileById(id);
    const groups=splitSACsvByMonth_(file.getBlob().getDataAsString("UTF-8"));
    Object.keys(groups).sort().forEach(month=>{
      if(next.months[month]&&next.months[month].fileId)return;
      const name="SA_"+month+".csv";
      const archive=folder.createFile(Utilities.newBlob(groups[month],"text/csv",name));
      next.months[month]={fileId:archive.getId(),fileName:name,rowCount:Utilities.parseCsv(groups[month]).length-1,updatedAt:archive.getLastUpdated().toISOString(),sourceFileName:file.getName(),migratedFromLegacy:true};
    });
  });
  return next;
}
function saveSAMonthlyArchives_(csv,originalName) {
  const groups=splitSACsvByMonth_(csv);
  const months=Object.keys(groups);
  if(months.length!==1) throw new Error("Upload arsip SA harus berisi tepat satu bulan berdasarkan service_activation_date. Bulan terdeteksi: "+(months.join(", ")||"tidak ada")+".");
  const folderId=PROP.getProperty(SA_FOLDER_PROP);
  if(!folderId) throw new Error("Folder SA belum dibuat. Jalankan setupBackend().");
  const folder=DriveApp.getFolderById(folderId);
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  const created=[];
  try {
    const index=seedLegacySAMonthlyArchives_(getSAArchiveIndex_(),folder);
    const next={version:1,months:Object.assign({},index.months)};
    const months=Object.keys(groups).sort();
    months.forEach(month=>{
      const name="SA_"+month+".csv";
      const file=folder.createFile(Utilities.newBlob(groups[month],"text/csv",name));
      created.push(file);
      next.months[month]={fileId:file.getId(),fileName:name,rowCount:Utilities.parseCsv(groups[month]).length-1,updatedAt:file.getLastUpdated().toISOString(),sourceFileName:String(originalName||"").slice(0,120)};
    });
    PROP.setProperty("MORA_SA_MONTHLY_ARCHIVE_INDEX",JSON.stringify(next));
    months.forEach(month=>{
      const old=index.months[month];
      if(old&&old.fileId){try{DriveApp.getFileById(old.fileId).setTrashed(true);}catch(cleanupError){Logger.log("Arsip SA lama "+month+" tidak dapat dibersihkan: "+cleanupError.message);}}
    });
    const now=new Date();
    const currentMonth=Utilities.formatDate(now,ADMIN_TIME_ZONE,"yyyy-MM");
    const previousDate=new Date(now.getFullYear(),now.getMonth()-1,1);
    const previousMonth=Utilities.formatDate(previousDate,ADMIN_TIME_ZONE,"yyyy-MM");
    [previousMonth,currentMonth].forEach((month,i)=>{
      const prop=i===0?SA_PREVIOUS_FILE_PROP:SA_CURRENT_FILE_PROP;
      const entry=next.months[month];
      if(entry&&entry.fileId) PROP.setProperty(prop,entry.fileId);
      else PROP.deleteProperty(prop);
      if(i===0) PROP.setProperty(SA_PREVIOUS_VERSION_PROP,makeSyncVersion_());
    });
    return {updatedMonths:months,archiveCount:Object.keys(next.months).length};
  } catch(err) {
    created.forEach(file=>{try{file.setTrashed(true);}catch(ignore){}});
    throw err;
  } finally {lock.releaseLock();}
}

function syncCurrentSaCsvToGoogleSheet_(csv) {
  const parsed=Utilities.parseCsv(String(csv||""));
  if (!parsed || parsed.length<2) throw new Error("CSV SA tidak memiliki baris data.");
  const headers=parsed[0].map((v,i)=>String(v||"").replace(/^\uFEFF/,"").trim());
  const normalizedHeaders=headers.map(v=>v.toLowerCase().replace(/[^a-z0-9]/g,""));
  const bsmIndex=normalizedHeaders.indexOf("bsmname");
  const dateIndex=normalizedHeaders.indexOf("serviceactivationdate");
  if (bsmIndex<0) throw new Error("Kolom bsm_name tidak ditemukan pada CSV SA.");
  if (dateIndex<0) throw new Error("Kolom service_activation_date tidak ditemukan pada CSV SA.");
  if (!headers.length) throw new Error("Header CSV tidak valid.");

  const incomingByMonth={};
  for (let i=1;i<parsed.length;i++) {
    const row=parsed[i]||[];
    if (row.every(v=>String(v==null?"":v).trim()==="")) continue;
    if (row.length>headers.length) throw new Error("Jumlah kolom tidak konsisten pada baris CSV "+(i+1)+".");
    const bsm=String(row[bsmIndex]||"").toLowerCase().replace(/[^a-z0-9]/g,"");
    if (bsm!==SA_SHEET_BSM_TARGET) continue;
    const normalizedRow=row.slice();
    while(normalizedRow.length<headers.length) normalizedRow.push("");
    const monthKey=getSASheetMonthKey_(normalizedRow[dateIndex]);
    if (!monthKey) throw new Error("Tanggal service_activation_date tidak valid pada baris CSV "+(i+1)+".");
    if (!incomingByMonth[monthKey]) incomingByMonth[monthKey]=[];
    incomingByMonth[monthKey].push(normalizedRow);
  }
  const incomingMonths=Object.keys(incomingByMonth).sort();
  if (!incomingMonths.length) throw new Error("Tidak ditemukan baris BSM Benny Hadiawan. Data Google Sheets lama dipertahankan.");

  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const spreadsheetId=String(PROP.getProperty(SA_SHEET_SPREADSHEET_ID_PROP)||"").trim();
    if (!spreadsheetId) throw new Error("ID spreadsheet tujuan belum dikonfigurasi pada Script Properties: "+SA_SHEET_SPREADSHEET_ID_PROP);
    const ss=SpreadsheetApp.openById(spreadsheetId);
    const sheet=ss.getSheetByName(SA_SHEET_TAB_NAME);
    if (!sheet) throw new Error('Tab "'+SA_SHEET_TAB_NAME+'" tidak ditemukan.');

    const startRow=SA_SHEET_START_ROW;
    const oldLastRow=sheet.getLastRow();
    const oldCount=Math.max(0,oldLastRow-startRow+1);
    const existingByMonth={};
    if (oldCount>0) {
      const existing=sheet.getRange(startRow,1,oldCount,headers.length).getValues();
      for (let i=0;i<existing.length;i++) {
        const row=existing[i];
        if (row.every(v=>String(v==null?"":v).trim()==="")) continue;
        const monthKey=getSASheetMonthKey_(row[dateIndex]);
        if (!monthKey) throw new Error("Tanggal service_activation_date pada data Google Sheets lama tidak valid di baris "+(startRow+i)+". Data lama tidak diubah.");
        if (!existingByMonth[monthKey]) existingByMonth[monthKey]=[];
        existingByMonth[monthKey].push(row);
      }
    }

    // Bulan yang tidak ada di CSV baru dipertahankan. Bulan yang ada di CSV diganti seluruh bloknya.
    incomingMonths.forEach(monthKey=>{ existingByMonth[monthKey]=incomingByMonth[monthKey]; });
    const allMonths=Object.keys(existingByMonth).sort();
    const merged=[];
    allMonths.forEach(monthKey=>{
      existingByMonth[monthKey].forEach(row=>{
        const normalizedRow=row.slice(0,headers.length);
        while(normalizedRow.length<headers.length) normalizedRow.push("");
        merged.push(normalizedRow);
      });
    });
    if (!merged.length) throw new Error("Tidak ada baris yang dapat disinkronkan.");

    const requiredLastRow=startRow+merged.length-1;
    if (requiredLastRow>sheet.getMaxRows()) {
      sheet.insertRowsAfter(sheet.getMaxRows(),requiredLastRow-sheet.getMaxRows());
    }
    // Satu batch tulis: blok bulan disusun kronologis, data bulan lain tetap dipertahankan.
    sheet.getRange(startRow,1,merged.length,headers.length).setValues(merged);
    if (oldCount>merged.length) {
      sheet.getRange(startRow+merged.length,1,oldCount-merged.length,headers.length).clearContent();
    }
    const status={
      ok:true,
      timestamp:Date.now(),
      rowCount:merged.length,
      startRow:startRow,
      endRow:requiredLastRow,
      updatedMonths:incomingMonths,
      preservedMonths:allMonths.filter(monthKey=>incomingMonths.indexOf(monthKey)<0),
      spreadsheetId:spreadsheetId,
      tabName:SA_SHEET_TAB_NAME,
      message:"Google Sheets berhasil diperbarui. Hanya bulan yang ada di CSV baru yang diganti; bulan lainnya dipertahankan."
    };
    saveSASheetSyncStatus_(status);
    return status;
  } finally {
    lock.releaseLock();
  }
}

function getSASheetMonthKey_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value,Session.getScriptTimeZone()||"Asia/Jakarta","yyyy-MM");
  }
  const s=String(value==null?"":value).trim().split(" ")[0];
  let match=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    const month=Number(match[2]),day=Number(match[3]);
    if (month>=1&&month<=12&&day>=1&&day<=31) return match[1]+"-"+String(month).padStart(2,"0");
    return "";
  }
  match=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) {
    const p0=Number(match[1]),p1=Number(match[2]),year=Number(match[3]);
    const month=p0>12?p1:p0,day=p0>12?p0:p1;
    if (month>=1&&month<=12&&day>=1&&day<=31) return String(year)+"-"+String(month).padStart(2,"0");
  }
  return "";
}
/**
 * Jalankan manual satu kali dari editor Apps Script untuk meminta otorisasi
 * SpreadsheetApp dan memastikan spreadsheet/tab tujuan dapat diakses.
 */
function authorizeSASheetSync() {
  const spreadsheetId=String(PROP.getProperty(SA_SHEET_SPREADSHEET_ID_PROP)||"").trim();
  if (!spreadsheetId) throw new Error("Script Property "+SA_SHEET_SPREADSHEET_ID_PROP+" belum diisi.");
  const ss=SpreadsheetApp.openById(spreadsheetId);
  const sheet=ss.getSheetByName(SA_SHEET_TAB_NAME);
  if (!sheet) throw new Error('Tab "'+SA_SHEET_TAB_NAME+'" tidak ditemukan.');
  return "Akses Google Sheets berhasil: "+ss.getName()+" / "+sheet.getName();
}
function saveSASheetSyncStatus_(status) {
  PROP.setProperty(SA_SHEET_SYNC_STATUS_PROP,JSON.stringify(status));
}
function getSASheetSyncStatus_() {
  try { return JSON.parse(PROP.getProperty(SA_SHEET_SYNC_STATUS_PROP)||"null"); }
  catch(err) { return null; }
}

function cleanupOldCsvFiles_(folder,maxFiles) {
  const files=[],it=folder.getFiles(); while(it.hasNext()){const file=it.next();files.push({file:file,created:file.getDateCreated().getTime()});}
  files.sort((a,b)=>b.created-a.created);
  for(let i=maxFiles;i<files.length;i++){try{const id=files[i].file.getId();files[i].file.setTrashed(true);if(PROP.getProperty(DATA_FILE_PROP)===id)PROP.setProperty(DATA_FILE_PROP,files[0].file.getId());}catch(err){Logger.log("Gagal menghapus file SO lama: "+err.message);}}
}
/** WO CSV cleanup is performed only after a new CSV is saved and activated. */
function cleanupWORetention_() {
  const folderId=PROP.getProperty(WO_FOLDER_PROP); if(!folderId)return;
  const folder=DriveApp.getFolderById(folderId);
  const activeId=PROP.getProperty(WO_LATEST_FILE_PROP);
  const it=folder.getFiles();
  while(it.hasNext()) {
    const file=it.next();
    if(file.getId()===activeId || !/\\.csv$/i.test(file.getName())) continue;
    try { file.setTrashed(true); }
    catch(err) { Logger.log("Gagal menghapus CSV WO lama: "+err.message); }
  }
  PROP.setProperty(WO_LAST_CLEANUP_DATE_PROP,Utilities.formatDate(new Date(),ADMIN_TIME_ZONE,"yyyy-MM-dd"));
}
function isSaPreviousUploadLocked_(){return Number(Utilities.formatDate(new Date(),ADMIN_TIME_ZONE,"d"))>=12;}
function makeSyncVersion_(){return String(Date.now())+"-"+Utilities.getUuid();}
function getDatasetSyncVersion_(propertyKey,fallback){return PROP.getProperty(propertyKey)||String(fallback||"");}
function getSaSyncVersion_(previousFile,currentFile){
  const saved=PROP.getProperty(SA_SYNC_VERSION_PROP);
  if(saved)return saved;
  return [previousFile?previousFile.getLastUpdated().getTime():"none",currentFile?currentFile.getLastUpdated().getTime():"none"].join("|");
}
function saveLastUploadStatus_(status){PROP.setProperty(LAST_UPLOAD_STATUS_PROP,JSON.stringify(status));}
function getLastUploadStatus_(){try{return JSON.parse(PROP.getProperty(LAST_UPLOAD_STATUS_PROP)||"null");}catch(err){return null;}}
function saveWOLastUploadStatus_(status){PROP.setProperty(WO_LAST_UPLOAD_STATUS_PROP,JSON.stringify(status));}
function getWOLastUploadStatus_(){try{return JSON.parse(PROP.getProperty(WO_LAST_UPLOAD_STATUS_PROP)||"null");}catch(err){return null;}}
function jsonp_(callback,payload){const json=JSON.stringify(payload).replace(/</g,"\\u003c");return ContentService.createTextOutput(callback+"("+json+");").setMimeType(ContentService.MimeType.JAVASCRIPT);}
function authorizeExternalRequest(){const response=UrlFetchApp.fetch("https://www.googleapis.com/",{muteHttpExceptions:true});Logger.log("External request authorization check: HTTP "+response.getResponseCode());}


/** Resumable upload staging. Active dashboard datasets are untouched until finalize succeeds. */
function uploadMetaKey_(id) {
  if (!/^[a-f0-9]{24,64}$/i.test(String(id||""))) throw new Error("ID upload tidak valid.");
  return UPLOAD_META_PREFIX + id;
}
function getUploadTempFolder_() {
  const id=PROP.getProperty(UPLOAD_TEMP_FOLDER_PROP);
  if(!id) throw new Error("Folder sementara upload belum dibuat. Jalankan setupBackend().");
  return DriveApp.getFolderById(id);
}
function readUploadMeta_(id) {
  const raw=PROP.getProperty(uploadMetaKey_(id));
  if(!raw) throw new Error("Sesi upload tidak ditemukan atau sudah kedaluwarsa. Silakan mulai upload kembali.");
  return JSON.parse(raw);
}
function writeUploadMeta_(meta) {
  meta.updatedAt=Date.now();
  PROP.setProperty(uploadMetaKey_(meta.uploadId),JSON.stringify(meta));
}
function getResumableUploadStatus_(id) {
  const meta=readUploadMeta_(id);
  const received=Array.isArray(meta.received)?meta.received.slice():[];
  received.sort((a,b)=>a-b);
  return {ok:true,uploadId:id,state:meta.state||"uploading",totalChunks:meta.totalChunks,
    received:received,receivedCount:received.length,fileName:meta.fileName,
    message:meta.message||""};
}
function handleChunkInit_(body) {
  verifyDailyAdminSession_(String(body.sessionToken||""));
  cleanupExpiredResumableUploads_();
  const id=String(body.uploadId||""), key=uploadMetaKey_(id);
  const datasetKey=String(body.datasetKey||"").toLowerCase();
  const allowed=["sa_archive","sa_previous","sa_current","so","wo"];
  if(allowed.indexOf(datasetKey)<0) throw new Error("Jenis dataset tidak mendukung upload bertahap.");
  if(datasetKey==="sa_previous" && isSaPreviousUploadLocked_()) throw new Error("Upload data bulan lalu ditutup mulai tanggal 12 sampai akhir bulan. Data bulan lalu sudah final.");
  const totalChunks=Number(body.totalChunks), totalBytes=Number(body.totalBytes);
  if(!Number.isInteger(totalChunks)||totalChunks<1||totalChunks>UPLOAD_MAX_CHUNKS) throw new Error("Jumlah bagian upload tidak valid.");
  if(!Number.isFinite(totalBytes)||totalBytes<1||totalBytes>MAX_CSV_BYTES) throw new Error("Ukuran CSV melebihi batas 40 MB.");
  let meta;
  const existing=PROP.getProperty(key);
  if(existing) {
    meta=JSON.parse(existing);
    if(meta.datasetKey!==datasetKey || meta.totalChunks!==totalChunks || meta.totalBytes!==totalBytes || meta.fileName!==String(body.fileName||"")) throw new Error("Sesi upload lama tidak cocok dengan file yang dipilih.");
    if(meta.state==="complete") return jsonpResponse_({ok:true,uploadId:id,state:"complete"});
    if(meta.state==="finalizing") return jsonpResponse_({ok:true,uploadId:id,state:"finalizing"});
    if(meta.state==="failed") { meta.state="uploading"; meta.message="Upload dilanjutkan kembali."; writeUploadMeta_(meta); }
  } else {
    meta={uploadId:id,datasetKey:datasetKey,fileName:String(body.fileName||"upload.csv").replace(/[\\/:*?"<>|]/g,"_").slice(0,120),
      totalChunks:totalChunks,totalBytes:totalBytes,sessionToken:String(body.sessionToken),received:[],state:"uploading",createdAt:Date.now()};
    writeUploadMeta_(meta);
  }
  return jsonpResponse_({ok:true,uploadId:id,state:meta.state});
}
function handleChunkPart_(body) {
  verifyDailyAdminSession_(String(body.sessionToken||""));
  const id=String(body.uploadId||""), index=Number(body.index), chunk=String(body.chunk||"");
  const meta=readUploadMeta_(id);
  if(meta.state!=="uploading") throw new Error("Upload tidak sedang menerima bagian baru.");
  if(!Number.isInteger(index)||index<0||index>=meta.totalChunks) throw new Error("Nomor bagian upload tidak valid.");
  if(!chunk || chunk.length>UPLOAD_CHUNK_MAX_CHARS) throw new Error("Ukuran bagian upload tidak valid.");
  const folder=getUploadTempFolder_(), partName=id+"_"+index+".part";
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const current=readUploadMeta_(id);
    current.received=Array.isArray(current.received)?current.received:[];
    if(current.received.indexOf(index)>=0) return jsonpResponse_({ok:true,uploadId:id,index:index,received:true,duplicate:true});
    const existing=folder.getFilesByName(partName);
    if(!existing.hasNext()) folder.createFile(partName,chunk,MimeType.PLAIN_TEXT);
    current.received.push(index); current.received.sort((a,b)=>a-b); writeUploadMeta_(current);
  } finally { lock.releaseLock(); }
  return jsonpResponse_({ok:true,uploadId:id,index:index,received:true});
}
function handleChunkFinalize_(body) {
  verifyDailyAdminSession_(String(body.sessionToken||""));
  const id=String(body.uploadId||""), meta=readUploadMeta_(id);
  if(meta.state==="complete") return jsonpResponse_({ok:true,uploadId:id,state:"complete"});
  const status=getResumableUploadStatus_(id);
  if(status.receivedCount!==meta.totalChunks) throw new Error("Masih ada bagian CSV yang belum diterima. Upload dapat dilanjutkan.");
  meta.state="finalizing"; meta.message="Menggabungkan dan memvalidasi CSV."; writeUploadMeta_(meta);
  try {
  const folder=getUploadTempFolder_(), pieces=[], partFiles={};
  // Enumerasi folder staging satu kali, bukan melakukan pencarian Drive terpisah untuk setiap potongan.
  const fileIterator=folder.getFiles(), prefix=id+"_";
  while(fileIterator.hasNext()) {
    const partFile=fileIterator.next(), partName=partFile.getName();
    if(partName.indexOf(prefix)===0 && /\.part$/.test(partName)) {
      const partIndex=Number(partName.slice(prefix.length,-5));
      if(Number.isInteger(partIndex) && partIndex>=0 && partIndex<meta.totalChunks) partFiles[partIndex]=partFile;
    }
  }
  for(let i=0;i<meta.totalChunks;i++) {
    const partFile=partFiles[i];
    if(!partFile) throw new Error("Bagian ke-"+(i+1)+" tidak ditemukan. Upload dapat dilanjutkan.");
    pieces.push(partFile.getBlob().getDataAsString("UTF-8"));
  }
  const csv=pieces.join("");
  if(Utilities.newBlob(csv,"text/csv").getBytes().length!==meta.totalBytes) {
    meta.state="uploading"; meta.message="Ukuran hasil penggabungan tidak cocok."; writeUploadMeta_(meta);
    throw new Error("Pemeriksaan ukuran CSV gagal. Bagian upload tetap tersimpan dan dapat dicoba kembali.");
  }
  const result=doPost({postData:{contents:JSON.stringify({action:"upload",datasetKey:meta.datasetKey,
    sessionToken:meta.sessionToken,fileName:meta.fileName,csv:csv})}});
  let payload={};
  try { payload=JSON.parse(result.getContent()); } catch(ignore) {}
  if(!payload.ok) {
    meta.state="failed"; meta.message=String(payload.message||"Penyimpanan dataset gagal."); writeUploadMeta_(meta);
    throw new Error(meta.message);
  }
  meta.state="complete"; meta.message="CSV berhasil disimpan dan diverifikasi."; meta.completedAt=Date.now(); writeUploadMeta_(meta);
  // File staging dibersihkan oleh cleanupExpiredResumableUploads_ setelah berumur >24 jam,
  // agar proses upload tidak menunggu operasi trash untuk setiap potongan.
  return jsonpResponse_({ok:true,uploadId:id,state:"complete",fileName:meta.fileName});
  } catch(err) {
    try {
      const latest=readUploadMeta_(id);
      if(latest.state==="finalizing") { latest.state="uploading"; latest.message=String(err.message||err).slice(0,240); writeUploadMeta_(latest); }
    } catch(ignore) {}
    throw err;
  }
}
function handleChunkAbort_(body) {
  verifyDailyAdminSession_(String(body.sessionToken||""));
  const id=String(body.uploadId||""), meta=readUploadMeta_(id);
  if(meta.state==="complete") throw new Error("Upload yang sudah selesai tidak dapat dibatalkan.");
  cleanupUploadParts_(id); PROP.deleteProperty(uploadMetaKey_(id));
  return jsonpResponse_({ok:true,uploadId:id,state:"aborted"});
}
function cleanupUploadParts_(id) {
  const folder=getUploadTempFolder_(), it=folder.getFiles(), prefix=id+"_";
  while(it.hasNext()) { const f=it.next(); if(f.getName().indexOf(prefix)===0 && /\.part$/.test(f.getName())) f.setTrashed(true); }
}
function jsonpResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

/** Remove abandoned staging parts once per Jakarta calendar day; active datasets are never touched. */
function cleanupExpiredResumableUploads_() {
  const today=Utilities.formatDate(new Date(),ADMIN_TIME_ZONE,"yyyy-MM-dd");
  if(PROP.getProperty(UPLOAD_CLEANUP_DATE_PROP)===today) return;
  const cutoff=Date.now()-24*60*60*1000, folder=getUploadTempFolder_(), it=folder.getFiles();
  while(it.hasNext()) {
    const file=it.next();
    if(file.getDateCreated().getTime()<cutoff) {
      try { file.setTrashed(true); } catch(err) { Logger.log("Gagal membersihkan bagian upload lama: "+err.message); }
    }
  }
  const all=PROP.getProperties();
  Object.keys(all).forEach(key=>{
    if(key.indexOf(UPLOAD_META_PREFIX)!==0) return;
    try {
      const meta=JSON.parse(all[key]);
      if(Number(meta.createdAt||0)<cutoff) PROP.deleteProperty(key);
    } catch(err) { PROP.deleteProperty(key); }
  });
  PROP.setProperty(UPLOAD_CLEANUP_DATE_PROP,today);
}
