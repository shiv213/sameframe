import assert from "node:assert/strict";
import test from "node:test";
import { RoomStore } from "../server/roomStore.js";

function participant(id, name = id) {
  const messages = [];
  return { id, name, messages, socket: { readyState: 1, send(payload) { messages.push(JSON.parse(payload)); } } };
}

const file = { hash: "a".repeat(64), size: 100, duration: 12, name: "movie-night.mp4" };

test("first participant is host and host role transfers on leave", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("one"));
  store.join("film", participant("two"));
  assert.equal(room.hostId, "one");
  store.leave("film", "one");
  assert.equal(room.hostId, "two");
});

test("names are unique within a room regardless of case or surrounding whitespace", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host", "Alex"));
  assert.throws(() => store.join("film", participant("guest", "  aLeX  ")), /already in this room/);
  assert.equal(room.participants.size, 1);
  store.join("film", participant("guest", "Sam"));
  assert.equal(room.participants.size, 2);
});

test("a saved room session resumes without losing host identity or readiness", () => {
  const store = new RoomStore();
  const original = participant("original", "Alex");
  original.sessionId = "s".repeat(32);
  original.roomName = "film";
  const room = store.join("film", original);
  store.setFile(room, "original", file);
  store.markReady(room, "original", file.hash);
  original.socket.readyState = 3;

  const reconnected = participant("temporary", "alex");
  reconnected.sessionId = original.sessionId;
  const resumed = store.resume("film", reconnected);

  assert.equal(resumed.room, room);
  assert.equal(resumed.previousSocket, original.socket);
  assert.equal(reconnected.id, "original");
  assert.equal(reconnected.name, "Alex");
  assert.equal(reconnected.ready, true);
  assert.equal(room.hostId, "original");
  assert.equal(room.participants.size, 1);
  assert.equal(room.participants.get("original"), reconnected);
  assert.equal(original.roomName, null);
});

test("a saved session immediately replaces a stale active socket", () => {
  const store = new RoomStore();
  const original = participant("original", "Alex");
  original.sessionId = "s".repeat(32);
  const room = store.join("film", original);

  const duplicateTab = participant("duplicate", "Alex");
  duplicateTab.sessionId = original.sessionId;
  const resumed = store.resume("film", duplicateTab);
  assert.equal(resumed.previousSocket, original.socket);
  assert.equal(room.participants.get("original"), duplicateTab);
  assert.equal(room.participants.size, 1);
});

test("a disconnected host gets a grace period before automatic transfer", () => {
  let now = 1_000;
  const store = new RoomStore({ now: () => now, hostGraceMs: 5_000 });
  const room = store.join("film", participant("host", "Alex"));
  store.join("film", participant("guest", "Sam"));
  store.disconnect("film", "host");
  assert.equal(room.hostId, "host");
  assert.equal(store.snapshot(room, "guest").hostTransferAt, 6_000);
  now = 5_999;
  store.tick();
  assert.equal(room.hostId, "host");
  now = 6_000;
  store.tick();
  assert.equal(room.hostId, "guest");
});

test("a host who reconnects during the grace period keeps hosting", () => {
  let now = 1_000;
  const store = new RoomStore({ now: () => now, hostGraceMs: 5_000 });
  const host = participant("host", "Alex");
  host.sessionId = "h".repeat(32);
  const room = store.join("film", host);
  store.join("film", participant("guest", "Sam"));
  store.disconnect("film", "host");
  now = 4_000;
  const resumed = participant("new", "Alex");
  resumed.sessionId = host.sessionId;
  store.resume("film", resumed);
  now = 7_000;
  store.tick();
  assert.equal(room.hostId, "host");
  assert.equal(room.participants.get("host").connected, true);
});

test("room snapshots restore only lightweight metadata and disconnected sessions", () => {
  let now = 10_000;
  const first = new RoomStore({ now: () => now });
  const host = participant("host", "Alex");
  host.sessionId = "h".repeat(32);
  const room = first.join("film", host, { accessKeyHash: "a".repeat(64) });
  first.setFile(room, "host", file);
  first.markReady(room, "host", file.hash);
  const saved = first.serialize();

  now = 20_000;
  const restored = new RoomStore({ now: () => now });
  restored.restore(saved);
  const nextRoom = restored.rooms.get("film");
  assert.equal(nextRoom.file.hash, file.hash);
  assert.equal(nextRoom.accessKeyHash, "a".repeat(64));
  assert.equal(nextRoom.participants.get("host").connected, false);
  assert.equal(nextRoom.participants.get("host").socket, null);
  assert.equal(JSON.stringify(saved).includes("messages"), false);
});

test("private rooms reject missing or incorrect access keys", () => {
  const store = new RoomStore();
  store.join("private", participant("host"), { accessKeyHash: "a".repeat(64) });
  assert.throws(() => store.join("private", participant("guest"), { accessKeyHash: null }), /private room/);
  assert.throws(() => store.join("private", participant("guest"), { accessKeyHash: "b".repeat(64) }), /private room/);
});

test("playback revisions increase for every accepted control", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.setFile(room, "host", file);
  store.markReady(room, "host", file.hash);
  const firstRevision = room.playback.revision;
  store.control(room, "host", { paused: false, time: 1 });
  store.control(room, "host", { paused: true, time: 2 });
  assert.equal(room.playback.revision, firstRevision + 2);
});

test("a participant is ready only when their local hash matches", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.setFile(room, "host", file);
  store.markReady(room, "host", "b".repeat(64));
  assert.equal(room.participants.get("host").ready, false);
  store.markReady(room, "host", file.hash);
  assert.equal(room.participants.get("host").ready, true);
});

test("server enforces host-only controls and everyone mode", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.join("film", participant("guest"));
  store.setFile(room, "host", file);
  store.markReady(room, "host", file.hash);
  store.markReady(room, "guest", file.hash);
  assert.throws(() => store.control(room, "guest", { paused: false, time: 2 }), /cannot control/);
  store.setPermissions(room, "host", "everyone");
  store.control(room, "guest", { paused: false, time: 2 });
  assert.equal(room.playback.paused, false);
  assert.equal(room.playback.time, 2);
  assert.equal(room.participants.get("guest").messages.at(-1).kind, "played");
});

test("playback speed is validated and synchronized with room controls", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.setFile(room, "host", file);
  store.markReady(room, "host", file.hash);

  store.control(room, "host", { paused: false, time: 2, rate: 1.5 });
  assert.equal(room.playback.rate, 1.5);
  assert.equal(room.participants.get("host").messages.at(-2).playback.rate, 1.5);
  assert.throws(
    () => store.control(room, "host", { paused: false, time: 2, rate: 3 }),
    /Invalid playback speed/,
  );
});

test("host can transfer hosting and only the new host can moderate", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host", "Alex"));
  store.join("film", participant("guest", "Sam"));

  assert.throws(() => store.transferHost(room, "guest", "host"), /Only the host/);
  store.transferHost(room, "host", "guest");

  assert.equal(room.hostId, "guest");
  assert.equal(room.participants.get("host").messages.at(-1).kind, "host-transferred");
  assert.throws(() => store.kick(room, "host", "guest"), /Only the host/);
});

test("host can remove another participant but cannot remove themselves", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host", "Alex"));
  store.join("film", participant("guest", "Sam"));

  assert.throws(() => store.kick(room, "host", "host"), /Leave the room/);
  const removed = store.kick(room, "host", "guest");

  assert.equal(removed.name, "Sam");
  assert.equal(room.participants.has("guest"), false);
  assert.equal(room.participants.get("host").messages.at(-1).kind, "removed");
});

test("non-host cannot replace the expected file", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.join("film", participant("guest"));
  assert.throws(() => store.setFile(room, "guest", file), /Only the host/);
});

test("host file changes expose the filename and invalidate every participant", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.join("film", participant("guest"));
  store.setFile(room, "host", file);
  store.markReady(room, "host", file.hash);
  store.markReady(room, "guest", file.hash);

  const replacement = { hash: "b".repeat(64), size: 200, duration: 24, name: "director-cut.mp4" };
  store.setFile(room, "host", replacement);

  assert.equal(room.file.name, "director-cut.mp4");
  assert.equal(room.file.version, 2);
  assert.equal(room.playback.time, 0);
  assert.equal(room.playback.paused, true);
  assert.deepEqual([...room.participants.values()].map((entry) => entry.ready), [false, false]);
});

test("sync tick settles playback at the end of the video", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.setFile(room, "host", file);
  room.playback = { paused: false, time: 11.5, rate: 1, updatedAt: Date.now() - 1_000 };
  store.tick();
  assert.deepEqual({ paused: room.playback.paused, time: room.playback.time }, { paused: true, time: 12 });
});

test("sync tick accounts for playback speed", () => {
  const store = new RoomStore();
  const room = store.join("film", participant("host"));
  store.setFile(room, "host", file);
  room.playback = { paused: false, time: 8.5, rate: 2, updatedAt: Date.now() - 2_000 };
  store.tick();
  assert.deepEqual(
    { paused: room.playback.paused, time: room.playback.time, rate: room.playback.rate },
    { paused: true, time: 12, rate: 2 },
  );
});
