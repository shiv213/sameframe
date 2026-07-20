import assert from "node:assert/strict";
import test from "node:test";
import {
  fileIdentity,
  isSameFileIdentity,
  localCaptionKey,
  localVideoKey,
  restoreVideoRecord,
} from "../src/lib/localMedia.js";

test("local media keys are scoped to the normalized room identity and file", () => {
  assert.equal(
    localVideoKey({ room: "movie-night", name: "  Alex  " }),
    localVideoKey({ room: "movie-night", name: "alex" }),
  );
  assert.notEqual(
    localVideoKey({ room: "movie-night", name: "Alex" }),
    localVideoKey({ room: "other-room", name: "Alex" }),
  );
  assert.match(localCaptionKey({ room: "movie-night", name: "Alex" }, "a".repeat(64)), /^caption:/);
});

test("cached hashes are reused only for the same unchanged local file", () => {
  const original = { name: "movie.mp4", size: 100, lastModified: 123 };
  assert.deepEqual(fileIdentity(original), original);
  assert.equal(isSameFileIdentity({ ...original }, original), true);
  assert.equal(isSameFileIdentity({ ...original, size: 101 }, original), false);
  assert.equal(isSameFileIdentity({ ...original, lastModified: 124 }, original), false);
  assert.equal(isSameFileIdentity({ ...original, name: "other.mp4" }, original), false);
});

test("a granted saved file handle restores the unchanged file and cached hash", async () => {
  const file = { name: "movie.mp4", size: 100, lastModified: 123 };
  const handle = {
    async queryPermission() { return "granted"; },
    async getFile() { return file; },
  };
  const details = { name: file.name, size: file.size, duration: 10, hash: "a".repeat(64) };
  const restored = await restoreVideoRecord({ handle, file: fileIdentity(file), details });

  assert.equal(restored.status, "ready");
  assert.equal(restored.file, file);
  assert.equal(restored.cachedDetails, details);
});

test("saved file permission is requested only from an explicit restore action", async () => {
  const file = { name: "movie.mp4", size: 100, lastModified: 123 };
  let requests = 0;
  const handle = {
    async queryPermission() { return requests ? "granted" : "prompt"; },
    async requestPermission() { requests += 1; return "granted"; },
    async getFile() { return file; },
  };
  const record = { handle, file: fileIdentity(file), details: { hash: "a".repeat(64) } };

  assert.equal((await restoreVideoRecord(record)).status, "permission");
  assert.equal(requests, 0);
  assert.equal((await restoreVideoRecord(record, { requestPermission: true })).status, "ready");
  assert.equal(requests, 1);
});

test("a changed file from a saved handle is rehashed", async () => {
  const savedFile = { name: "movie.mp4", size: 100, lastModified: 123 };
  const changedFile = { ...savedFile, lastModified: 124 };
  const restored = await restoreVideoRecord({
    handle: {
      async queryPermission() { return "granted"; },
      async getFile() { return changedFile; },
    },
    file: fileIdentity(savedFile),
    details: { hash: "a".repeat(64) },
  });

  assert.equal(restored.status, "ready");
  assert.equal(restored.cachedDetails, null);
});
