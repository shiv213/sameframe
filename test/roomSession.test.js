import assert from "node:assert/strict";
import test from "node:test";
import { reconnectDelay } from "../src/lib/reconnect.js";
import {
  clearSavedIdentity,
  clearSavedRoomSessions,
  getRoomSessionId,
  loadSavedIdentity,
  saveIdentity,
} from "../src/lib/roomSession.js";

class MemoryStorage {
  constructor() {
    this.values = new Map();
  }

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }
}

test("room session IDs persist per room and normalized name", () => {
  const storage = new MemoryStorage();
  const first = getRoomSessionId("film", " Alex ", storage, () => "a".repeat(32));
  const resumed = getRoomSessionId("film", "alex", storage, () => "b".repeat(32));
  const otherName = getRoomSessionId("film", "Sam", storage, () => "c".repeat(32));

  assert.equal(first, "a".repeat(32));
  assert.equal(resumed, first);
  assert.equal(otherName, "c".repeat(32));
});

test("saved identity restores only on its matching room URL", () => {
  const storage = new MemoryStorage();
  saveIdentity({ room: "film", name: "Alex" }, storage);

  assert.deepEqual(loadSavedIdentity("film", storage), { room: "film", name: "Alex", roomKey: "" });
  assert.equal(loadSavedIdentity("another-room", storage), null);
  clearSavedIdentity(storage);
  assert.equal(loadSavedIdentity("film", storage), null);
});

test("private room keys persist and shared-link keys take precedence", () => {
  const storage = new MemoryStorage();
  saveIdentity({ room: "film", name: "Alex", roomKey: "a".repeat(32) }, storage);
  assert.equal(loadSavedIdentity("film", storage).roomKey, "a".repeat(32));
  assert.equal(loadSavedIdentity("film", storage, "b".repeat(32)).roomKey, "b".repeat(32));
});

test("saved room data can be cleared without touching unrelated local storage", () => {
  const storage = new MemoryStorage();
  storage.length = 0;
  storage.key = (index) => [...storage.values.keys()][index] || null;
  const originalSet = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    originalSet(key, value);
    storage.length = storage.values.size;
  };
  const originalRemove = storage.removeItem.bind(storage);
  storage.removeItem = (key) => {
    originalRemove(key);
    storage.length = storage.values.size;
  };
  saveIdentity({ room: "film", name: "Alex" }, storage);
  getRoomSessionId("film", "Alex", storage, () => "a".repeat(32));
  storage.setItem("unrelated", "keep");
  clearSavedRoomSessions(storage);
  assert.equal(storage.getItem("unrelated"), "keep");
  assert.equal(loadSavedIdentity("film", storage), null);
});

test("reconnect delay is immediate, bounded, and backs off", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 8].map(reconnectDelay),
    [0, 250, 500, 1_000, 2_000, 5_000],
  );
});
