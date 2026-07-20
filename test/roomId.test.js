import test from "node:test";
import assert from "node:assert/strict";
import {
  createPrivateRoom,
  isValidRoomId,
  normalizeRoomId,
  roomIdFromPathname,
  roomKeyFromHash,
  roomPath,
  roomUrlPath,
} from "../src/lib/roomId.js";

test("room names normalize into URL-safe IDs", () => {
  assert.equal(normalizeRoomId("  Movie Night  "), "movie-night");
  assert.equal(isValidRoomId("movie-night-2"), true);
  assert.equal(roomPath("movie-night-2"), "/movie-night-2");
});

test("private room links contain a valid random room ID and fragment key", () => {
  const cryptoObject = { getRandomValues(values) { values.fill(7); return values; } };
  const privateRoom = createPrivateRoom(cryptoObject);
  assert.equal(isValidRoomId(privateRoom.room), true);
  assert.match(privateRoom.roomKey, /^[a-zA-Z0-9_-]{24,128}$/);
  const url = roomUrlPath(privateRoom.room, privateRoom.roomKey);
  assert.equal(roomKeyFromHash(url.slice(url.indexOf("#"))), privateRoom.roomKey);
  assert.equal(roomKeyFromHash("#key=<script>"), "");
});

test("room IDs reject unsafe, malformed, and reserved values", () => {
  for (const roomId of ["Movie-Night", "movie_night", "movie--night", "-movie", "movie-", "<script>", "health", "ws", "api", "assets"]) {
    assert.equal(isValidRoomId(roomId), false, roomId);
  }
});

test("only a single valid room segment is accepted from the URL", () => {
  assert.equal(roomIdFromPathname("/movie-night"), "movie-night");
  assert.equal(roomIdFromPathname("/movie-night/"), "movie-night");
  assert.equal(roomIdFromPathname("/%3Cscript%3E"), "");
  assert.equal(roomIdFromPathname("/movie/night"), "");
  assert.equal(roomIdFromPathname("/health"), "");
});
