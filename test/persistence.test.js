import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { RoomPersistence } from "../server/persistence.js";

test("room persistence coalesces updates into one compact atomic snapshot", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "sameframe-persistence-"));
  const filePath = path.join(directory, "rooms.json");
  try {
    const persistence = new RoomPersistence(filePath, { debounceMs: 5 });
    persistence.schedule({ version: 1, rooms: [{ name: "old" }] });
    persistence.schedule({ version: 1, rooms: [{ name: "latest" }] });
    await persistence.close();
    assert.deepEqual(JSON.parse(await readFile(filePath, "utf8")), {
      version: 1,
      rooms: [{ name: "latest" }],
    });
    assert.deepEqual(await persistence.load(), { version: 1, rooms: [{ name: "latest" }] });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
