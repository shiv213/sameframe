import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export class RoomPersistence {
  constructor(filePath, { debounceMs = 250 } = {}) {
    this.filePath = filePath || "";
    this.debounceMs = debounceMs;
    this.pending = null;
    this.timer = null;
    this.writing = Promise.resolve();
  }

  async load() {
    if (!this.filePath) return null;
    try {
      return JSON.parse(await readFile(this.filePath, "utf8"));
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
  }

  schedule(snapshot) {
    if (!this.filePath) return;
    this.pending = snapshot;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.debounceMs);
    this.timer.unref?.();
  }

  async flush() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.filePath || !this.pending) return this.writing;
    const snapshot = this.pending;
    this.pending = null;
    this.writing = this.writing.then(async () => {
      const directory = path.dirname(this.filePath);
      const temporary = `${this.filePath}.${process.pid}.tmp`;
      await mkdir(directory, { recursive: true });
      await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, { mode: 0o600 });
      await rename(temporary, this.filePath);
    });
    await this.writing;
    if (this.pending) return this.flush();
    return this.writing;
  }

  async close() {
    await this.flush();
  }
}
