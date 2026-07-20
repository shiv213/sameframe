const DATABASE_NAME = "sameframe-local-media";
const STORE_NAME = "saved-media";
const DATABASE_VERSION = 1;

function normalizedName(name) {
  return String(name || "").trim().normalize("NFKC").toLocaleLowerCase("en-US");
}

export function localVideoKey(identity) {
  return `video:${encodeURIComponent(identity.room)}:${encodeURIComponent(normalizedName(identity.name))}`;
}

export function localCaptionKey(identity, fileHash) {
  return `caption:${encodeURIComponent(identity.room)}:${encodeURIComponent(normalizedName(identity.name))}:${fileHash}`;
}

export function fileIdentity(file) {
  return {
    name: file.name,
    size: file.size,
    lastModified: Number(file.lastModified) || 0,
  };
}

export function isSameFileIdentity(file, savedIdentity) {
  if (!file || !savedIdentity) return false;
  const current = fileIdentity(file);
  return current.name === savedIdentity.name
    && current.size === savedIdentity.size
    && current.lastModified === savedIdentity.lastModified;
}

function openDatabase() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readRecord(id) {
  const database = await openDatabase();
  if (!database) return null;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function writeRecord(record) {
  const database = await openDatabase();
  if (!database) return;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
  });
}

export async function pickLocalVideo() {
  if (typeof globalThis.showOpenFilePicker !== "function") return { supported: false };
  try {
    const [handle] = await globalThis.showOpenFilePicker({
      multiple: false,
      types: [{
        description: "Video files",
        accept: {
          "video/*": [".mp4", ".m4v", ".webm", ".mov", ".mkv", ".avi", ".ogv"],
        },
      }],
    });
    return { supported: true, file: await handle.getFile(), handle };
  } catch (error) {
    if (error?.name === "AbortError") return { supported: true, cancelled: true };
    return { supported: false };
  }
}

export async function saveLocalVideo(identity, file, handle, details) {
  const id = localVideoKey(identity);
  let previous = null;
  try {
    previous = await readRecord(id);
  } catch {
    // A fresh record is enough if the previous one cannot be read.
  }
  const savedIdentity = fileIdentity(file);
  const reusableHandle = handle || (isSameFileIdentity(file, previous?.file) ? previous.handle : null);
  const record = {
    id,
    version: 1,
    file: savedIdentity,
    handle: reusableHandle || null,
    details,
    savedAt: Date.now(),
  };
  try {
    await writeRecord(record);
  } catch {
    if (!record.handle) return;
    try {
      await writeRecord({ ...record, handle: null });
    } catch {
      // Playback still works when browser storage is blocked or full.
    }
  }
}

async function permissionForHandle(handle, requestPermission) {
  if (typeof handle.queryPermission !== "function") return "granted";
  let permission = await handle.queryPermission({ mode: "read" });
  if (permission !== "granted" && requestPermission && typeof handle.requestPermission === "function") {
    permission = await handle.requestPermission({ mode: "read" });
  }
  return permission;
}

export async function restoreVideoRecord(record, { requestPermission = false } = {}) {
  if (!record?.details) return { status: "none" };
  if (!record.handle || typeof record.handle.getFile !== "function") {
    return { status: "reselect", cachedDetails: record.details, fileIdentity: record.file };
  }

  try {
    const permission = await permissionForHandle(record.handle, requestPermission);
    if (permission !== "granted") {
      return { status: "permission", cachedDetails: record.details, fileIdentity: record.file };
    }
    const file = await record.handle.getFile();
    return {
      status: "ready",
      file,
      handle: record.handle,
      cachedDetails: isSameFileIdentity(file, record.file) ? record.details : null,
    };
  } catch {
    return { status: "reselect", cachedDetails: record.details, fileIdentity: record.file };
  }
}

export async function loadLocalVideo(identity, { requestPermission = false } = {}) {
  let record;
  try {
    record = await readRecord(localVideoKey(identity));
  } catch {
    return { status: "none" };
  }
  return restoreVideoRecord(record, { requestPermission });
}

export async function cachedDetailsForFile(identity, file) {
  try {
    const record = await readRecord(localVideoKey(identity));
    return isSameFileIdentity(file, record?.file) ? record.details : null;
  } catch {
    return null;
  }
}

export async function saveCaptionState(key, state) {
  if (!key) return;
  try {
    await writeRecord({ id: key, version: 1, state, savedAt: Date.now() });
  } catch {
    // Caption persistence should never block playback.
  }
}

export async function loadCaptionState(key) {
  if (!key) return null;
  try {
    const record = await readRecord(key);
    return record?.version === 1 ? record.state : null;
  } catch {
    return null;
  }
}

export async function clearSavedLocalMedia() {
  if (!globalThis.indexedDB) return;
  await new Promise((resolve) => {
    const request = globalThis.indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}
