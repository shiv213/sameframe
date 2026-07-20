import { createSHA256 } from "hash-wasm";

const WORKER_PROTOCOL_VERSION = 1;

self.addEventListener("message", async (event) => {
  const { file, chunkSize } = event.data || {};
  try {
    if (!file || !Number.isSafeInteger(chunkSize) || chunkSize <= 0) throw new Error("Invalid file.");
    const sha256 = await createSHA256();
    sha256.init();
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      const chunk = await file.slice(offset, Math.min(offset + chunkSize, file.size)).arrayBuffer();
      sha256.update(new Uint8Array(chunk));
      self.postMessage({
        type: "progress",
        progress: Math.min(1, (offset + chunk.byteLength) / Math.max(1, file.size)),
      });
    }
    if (file.size === 0) self.postMessage({ type: "progress", progress: 1 });
    self.postMessage({ type: "complete", protocolVersion: WORKER_PROTOCOL_VERSION, hash: sha256.digest("hex") });
  } catch (error) {
    self.postMessage({ type: "error", message: error.message || "The video could not be verified." });
  }
});
