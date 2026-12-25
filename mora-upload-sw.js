/* MoraRepublic background CSV uploader.
 * Queue records are stored by the page in IndexedDB; this worker only transports
 * already-validated chunks to the existing Apps Script resumable endpoint.
 */
"use strict";
const DB_NAME = "mora-background-upload";
const DB_VERSION = 1;
const STORE = "uploads";
const SYNC_TAG = "mora-csv-upload";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "uploadId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB tidak dapat dibuka."));
  });
}
async function readUpload(uploadId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(uploadId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
async function writeUpload(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const e = tx.error; db.close(); reject(e); };
    tx.onabort = () => { const e = tx.error; db.close(); reject(e || new Error("Penyimpanan antrean gagal.")); };
  });
}
async function removeUpload(uploadId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(uploadId);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const e = tx.error; db.close(); reject(e); };
  });
}
async function postJson(apiUrl, payload) {
  // Same cross-origin POST mode/content type as the existing dashboard uploader.
  await fetch(apiUrl, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
}
async function notifyClients(uploadId, state, detail) {
  const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clientsList) {
    client.postMessage({ type: "MORA_UPLOAD_STATE", uploadId, state, detail: detail || "" });
  }
}
async function abortOnServer(record) {
  try {
    await postJson(record.apiUrl, {
      action: "chunk_abort",
      uploadId: record.uploadId,
      sessionToken: record.sessionToken
    });
  } catch (_) { /* Keep cancellation locally; retry when online if possible. */ }
}
const activeUploads = new Set();
async function startUploadOnce(uploadId) {
  if (activeUploads.has(uploadId)) return;
  activeUploads.add(uploadId);
  try { await processUpload(uploadId); }
  finally { activeUploads.delete(uploadId); }
}
async function processUpload(uploadId) {
  let record = await readUpload(uploadId);
  if (!record || record.state === "complete" || record.state === "cancelled") return;
  if (!record.apiUrl || !record.sessionToken) {
    throw new Error("Data antrean upload tidak lengkap.");
  }
  // Read and split the original File inside the service worker. This means the
  // page can persist the file before expensive CSV parsing begins.
  if ((!Array.isArray(record.chunks) || !record.chunks.length) && record.fileBlob) {
    const csv = await record.fileBlob.text();
    if (!csv.trim()) throw new Error("File CSV kosong.");
    const chunks = [];
    for (let start = 0; start < csv.length;) {
      let end = Math.min(csv.length, start + 250000);
      if (end < csv.length) {
        const code = csv.charCodeAt(end - 1);
        if (code >= 0xD800 && code <= 0xDBFF) end--;
      }
      chunks.push(csv.slice(start, end));
      start = end;
    }
    if (!chunks.length || chunks.length > 500) throw new Error("Jumlah bagian CSV tidak valid.");
    // Merge any cancellation requested while File.text() was in progress.
    const latest = await readUpload(uploadId);
    if (!latest) return;
    latest.chunks = chunks;
    latest.totalChunks = chunks.length;
    latest.totalBytes = new Blob([csv]).size;
    delete latest.fileBlob;
    await writeUpload(latest);
    record = latest;
  }
  if (!Array.isArray(record.chunks) || !record.chunks.length) {
    throw new Error("File antrean upload tidak tersedia.");
  }
  if (record.cancelRequested) {
    await abortOnServer(record);
    record.state = "cancelled";
    record.chunks = [];
    await writeUpload(record);
    await notifyClients(uploadId, "cancelled");
    return;
  }
  record.state = "uploading";
  await writeUpload(record);
  await notifyClients(uploadId, "uploading", "Menyiapkan sesi upload di server.");
  await postJson(record.apiUrl, {
    action: "chunk_init",
    uploadId: record.uploadId,
    datasetKey: record.datasetKey,
    fileName: record.fileName,
    totalChunks: record.chunks.length,
    totalBytes: record.totalBytes,
    sessionToken: record.sessionToken
  });
  for (let index = 0; index < record.chunks.length; index++) {
    record = await readUpload(uploadId);
    if (!record || record.cancelRequested) {
      if (record) {
        await abortOnServer(record);
        record.state = "cancelled";
        record.chunks = [];
        await writeUpload(record);
      }
      await notifyClients(uploadId, "cancelled");
      return;
    }
    if ((record.sent || []).includes(index)) continue;
    await postJson(record.apiUrl, {
      action: "chunk_part",
      uploadId: record.uploadId,
      index,
      chunk: record.chunks[index],
      sessionToken: record.sessionToken
    });
    // Re-read after the network request so a concurrent Cancel message cannot
    // be overwritten by this worker's stale record snapshot.
    record = await readUpload(uploadId);
    if (!record) return;
    record.sent = Array.from(new Set([...(record.sent || []), index]));
    record.progress = record.sent.length;
    await writeUpload(record);
    await notifyClients(uploadId, "uploading", record.progress + "/" + record.chunks.length + " bagian terkirim.");
  }
  record = await readUpload(uploadId);
  if (!record || record.cancelRequested) {
    if (record) {
      await abortOnServer(record);
      record.state = "cancelled";
      record.chunks = [];
      await writeUpload(record);
    }
    await notifyClients(uploadId, "cancelled");
    return;
  }
  record.state = "finalizing";
  await writeUpload(record);
  await postJson(record.apiUrl, {
    action: "chunk_finalize",
    uploadId: record.uploadId,
    sessionToken: record.sessionToken
  });
  record = await readUpload(uploadId);
  if (record) {
     record.state = "awaiting_verification";
    // Keep the payload until the page confirms the server status. no-cors fetch
    // cannot expose Apps Script's response body to a service worker.
    await writeUpload(record);
  }
  await notifyClients(uploadId, "awaiting_verification", "Pengiriman selesai. Status akhir harus diverifikasi saat dashboard dibuka kembali.");
}
self.addEventListener("install", event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", event => { event.waitUntil(self.clients.claim()); });
self.addEventListener("sync", event => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil((async () => {
      const db = await openDb();
      const records = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      });
      for (const record of records) {
        if (record.state !== "complete" && record.state !== "cancelled" && record.state !== "submitted") {
          await startUploadOnce(record.uploadId);
        }
      }
    })());
  }
});
self.addEventListener("message", event => {
  const data = event.data || {};
  if (data.type === "MORA_START_UPLOAD" && data.uploadId) {
    event.waitUntil(startUploadOnce(data.uploadId));
    return;
  }
  if (data.type === "MORA_CANCEL_UPLOAD" && data.uploadId) {
    event.waitUntil((async () => {
      const record = await readUpload(data.uploadId);
      if (!record || record.state === "submitted" || record.state === "complete") return;
      record.cancelRequested = true;
      await writeUpload(record);
      await notifyClients(data.uploadId, "cancelling", "Pembatalan akan dilakukan sebelum bagian berikutnya dikirim.");
    })());
  }
});
