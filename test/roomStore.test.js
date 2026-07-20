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
  room.playback = { paused: false, time: 11.5, updatedAt: Date.now() - 1_000 };
  store.tick();
  assert.deepEqual({ paused: room.playback.paused, time: room.playback.time }, { paused: true, time: 12 });
});
