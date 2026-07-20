import test from "node:test";
import assert from "node:assert/strict";
import { isValidRoomId, normalizeRoomId, roomIdFromPathname, roomPath } from "../src/lib/roomId.js";

test("room names normalize into URL-safe IDs", () => {
  assert.equal(normalizeRoomId("  Movie Night  "), "movie-night");
  assert.equal(isValidRoomId("movie-night-2"), true);
  assert.equal(roomPath("movie-night-2"), "/movie-night-2");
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
