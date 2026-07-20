import assert from "node:assert/strict";
import test from "node:test";
import { hashFile, hashFileOnMainThread } from "../src/lib/hashFile.js";

function textFile(text) {
  const bytes = new TextEncoder().encode(text);
  return {
    size: bytes.length,
    slice(start, end) {
      const part = bytes.slice(start, end);
      return { arrayBuffer: async () => part.buffer };
    },
  };
}

test("main-thread fallback hashes files incrementally", async () => {
  const progress = [];
  const hash = await hashFileOnMainThread(textFile("sameframe"), (value) => progress.push(value));
  assert.equal(hash, "f91c6c63a24e4e47cfd1b43c9c141b7e812f7d7d4a1b0365cb2ec7df8cbbb4a9");
  assert.equal(progress.at(-1), 1);
});

test("worker hashing reports progress and terminates the worker", async () => {
  let terminated = false;
  const listeners = {};
  const worker = {
    addEventListener(type, handler) { listeners[type] = handler; },
    postMessage() {
      listeners.message({ data: { type: "progress", progress: 0.5 } });
      listeners.message({ data: { type: "complete", hash: "a".repeat(64) } });
    },
    terminate() { terminated = true; },
  };
  const progress = [];
  const hash = await hashFile(textFile("sameframe"), (value) => progress.push(value), { createWorker: () => worker });
  assert.equal(hash, "a".repeat(64));
  assert.deepEqual(progress, [0.5]);
  assert.equal(terminated, true);
});
