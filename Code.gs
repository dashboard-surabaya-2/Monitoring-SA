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
  const dataset = String((e && e.parameter && e.parameter.dataset) || "so").toLowerCase();
  if (dataset === "sa") {
    try {
      if (String(e.parameter.meta || "") === "1") {
        const savedVersion=PROP.getProperty(SA_SYNC_VERSION_PROP);
        if (savedVersion) return jsonp_(callback,{ok:true,dataset:"sa",version:savedVersion,updatedAt:savedVersion,lastUploadStatus:getLastUploadStatus_(),sheetSyncStatus:getSASheetSyncStatus_()});
      }
      const previousId=PROP.getProperty(SA_PREVIOUS_FILE_PROP), currentId=PROP.getProperty(SA_CURRENT_FILE_PROP);
      const previousFile=previousId?DriveApp.getFileById(previousId):null, currentFile=currentId?DriveApp.getFileById(currentId):null;
      const version=getSaSyncVersion_(previousFile,currentFile);
      if (String(e.parameter.meta || "") === "1") return jsonp_(callback,{ok:true,dataset:"sa",version:version,updatedAt:version,lastUploadStatus:getLastUploadStatus_(),sheetSyncStatus:getSASheetSyncStatus_()});
      return jsonp_(callback,{ok:true,dataset:"sa",version:version,
        previousCsv:previousFile?previousFile.getBlob().getDataAsString("UTF-8"):"",
        currentCsv:currentFile?currentFile.getBlob().getDataAsString("UTF-8"):"",
        previousFileName:previousFile?previousFile.getName():"",currentFileName:currentFile?currentFile.getName():"",
        previousUpdatedAt:previousFile?previousFile.getLastUpdated().toISOString():"",
        currentUpdatedAt:currentFile?currentFile.getLastUpdated().toISOString():"",lastUploadStatus:getLastUploadStatus_(),sheetSyncStatus:getSASheetSyncStatus_()});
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
    if (body.action!=="upload") throw new Error("Aksi tidak dikenal.");
    verifyDailyAdminSession_(body.sessionToken);
    const csv=String(body.csv||"");
    if (!csv.trim()) throw new Error("File CSV kosong.");
    if (Utilities.newBlob(csv,"text/csv").getBytes().length>MAX_CSV_BYTES) throw new Error("Ukuran CSV melebihi batas 40 MB.");
    datasetKey=String(body.datasetKey||"so").toLowerCase();

    if (datasetKey==="sa_previous" || datasetKey==="sa_current") {
      const folderId=PROP.getProperty(SA_FOLDER_PROP);
      if (!folderId) throw new Error("Folder SA belum dibuat. Jalankan setupBackend().");
      const folder=DriveApp.getFolderById(folderId);
      const name=String(body.fileName||(datasetKey+".csv")).replace(/[\\/:*?"<>|]/g,"_").slice(0,120);
      const lock=LockService.getScriptLock(); lock.waitLock(30000);
      let newFile;
      try {
        newFile=folder.createFile(Utilities.newBlob(csv,"text/csv",name));
        const prop=datasetKey==="sa_previous"?SA_PREVIOUS_FILE_PROP:SA_CURRENT_FILE_PROP;
        const oldId=PROP.getProperty(prop); PROP.setProperty(prop,newFile.getId()); PROP.setProperty(SA_SYNC_VERSION_PROP,makeSyncVersion_());
        if (oldId && oldId!==newFile.getId()) { try { DriveApp.getFileById(oldId).setTrashed(true); } catch(cleanupError) { Logger.log(cleanupError.message); } }
      } finally { lock.releaseLock(); }
      let sheetSyncStatus=null;
      if (datasetKey==="sa_current") {
        try {
          sheetSyncStatus=syncCurrentSaCsvToGoogleSheet_(csv);
        } catch(sheetError) {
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
function syncCurrentSaCsvToGoogleSheet_(csv) {
  const parsed=Utilities.parseCsv(String(csv||""));
  if (!parsed || parsed.length<2) throw new Error("CSV bulan berjalan tidak memiliki baris data.");
  const headers=parsed[0].map((v,i)=>String(v||"").replace(/^\uFEFF/,"").trim());
  const normalizedHeaders=headers.map(v=>v.toLowerCase().replace(/[^a-z0-9]/g,""));
  const bsmIndex=normalizedHeaders.indexOf("bsmname");
  if (bsmIndex<0) throw new Error("Kolom bsm_name tidak ditemukan pada CSV bulan berjalan.");
  if (!headers.length) throw new Error("Header CSV tidak valid.");

  const matched=[];
  for (let i=1;i<parsed.length;i++) {
    const row=parsed[i]||[];
    if (row.every(v=>String(v==null?"":v).trim()==="")) continue;
    if (row.length>headers.length) throw new Error("Jumlah kolom tidak konsisten pada baris CSV "+(i+1)+".");
    const bsm=String(row[bsmIndex]||"").toLowerCase().replace(/[^a-z0-9]/g,"");
    if (bsm!==SA_SHEET_BSM_TARGET) continue;
    const normalizedRow=row.slice();
    while(normalizedRow.length<headers.length) normalizedRow.push("");
    matched.push(normalizedRow);
  }
  if (!matched.length) throw new Error("Tidak ditemukan baris BSM Benny Hadiawan. Data Google Sheets lama dipertahankan.");

  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const spreadsheetId=String(PROP.getProperty(SA_SHEET_SPREADSHEET_ID_PROP)||"").trim();
    if (!spreadsheetId) throw new Error("ID spreadsheet tujuan belum dikonfigurasi pada Script Properties: "+SA_SHEET_SPREADSHEET_ID_PROP);
    const ss=SpreadsheetApp.openById(spreadsheetId);
    const sheet=ss.getSheetByName(SA_SHEET_TAB_NAME);
    if (!sheet) throw new Error('Tab "'+SA_SHEET_TAB_NAME+'" tidak ditemukan.');
    const startRow=SA_SHEET_START_ROW;
    const width=Math.max(headers.length,sheet.getLastColumn());
    const oldLastRow=sheet.getLastRow();
    const oldCount=Math.max(0,oldLastRow-startRow+1);
    const requiredLastRow=startRow+matched.length-1;
    if (requiredLastRow>sheet.getMaxRows()) {
      sheet.insertRowsAfter(sheet.getMaxRows(),requiredLastRow-sheet.getMaxRows());
    }
    // Tulis dataset baru terlebih dahulu; data lama baru dibersihkan setelah penulisan sukses.
    sheet.getRange(startRow,1,matched.length,headers.length).setValues(matched);
    // Bersihkan kolom ekstra pada baris baru bila CSV sekarang lebih sempit dari dataset sebelumnya.
    if (width>headers.length) {
      sheet.getRange(startRow,headers.length+1,matched.length,width-headers.length).clearContent();
    }
    // Hapus sisa baris dari dataset sebelumnya bila jumlah data baru lebih sedikit.
    if (oldCount>matched.length) {
      sheet.getRange(startRow+matched.length,1,oldCount-matched.length,width).clearContent();
    }
    const status={ok:true,timestamp:Date.now(),rowCount:matched.length,startRow:startRow,
      endRow:requiredLastRow,spreadsheetId:spreadsheetId,tabName:SA_SHEET_TAB_NAME,
      message:"Google Sheets berhasil diperbarui untuk BSM Benny Hadiawan."};
    saveSASheetSyncStatus_(status);
    return status;
  } finally {
    lock.releaseLock();
  }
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
