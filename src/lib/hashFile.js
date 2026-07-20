import { createSHA256 } from "hash-wasm";

const CHUNK_SIZE = 4 * 1024 * 1024;

export async function hashFileOnMainThread(file, onProgress) {
  const sha256 = await createSHA256();
  sha256.init();

  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
    const chunk = await file.slice(offset, Math.min(offset + CHUNK_SIZE, file.size)).arrayBuffer();
    sha256.update(new Uint8Array(chunk));
    onProgress?.(Math.min(1, (offset + chunk.byteLength) / Math.max(1, file.size)));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  if (file.size === 0) onProgress?.(1);
  return sha256.digest("hex");
}

function createBrowserHashWorker() {
  return new Worker(new URL("./hashWorker.js", import.meta.url), { type: "module" });
}

export async function hashFile(
  file,
  onProgress,
  { createWorker = typeof globalThis.Worker === "function" ? createBrowserHashWorker : null } = {},
) {
  if (!createWorker) return hashFileOnMainThread(file, onProgress);

  let worker;
  try {
    worker = createWorker();
  } catch {
    return hashFileOnMainThread(file, onProgress);
  }

  return new Promise((resolve, reject) => {
    function finish(callback, value) {
      worker.terminate();
      callback(value);
    }
    worker.addEventListener("message", (event) => {
      if (event.data?.type === "progress") onProgress?.(event.data.progress);
      else if (event.data?.type === "complete") finish(resolve, event.data.hash);
      else if (event.data?.type === "error") finish(reject, new Error(event.data.message || "The video could not be verified."));
    });
    worker.addEventListener("error", () => finish(reject, new Error("The video could not be verified.")), { once: true });
    worker.postMessage({ file, chunkSize: CHUNK_SIZE });
  });
}

export function getVideoDuration(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const duration = video.duration;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This file could not be read as a video."));
    };
    video.src = url;
  });
}
