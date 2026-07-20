import assert from "node:assert/strict";
import test from "node:test";
import {
  isNewerPlayback,
  playbackTarget,
  syncAdjustment,
} from "../src/lib/playbackSync.js";

test("playback targets use the measured server clock offset", () => {
  const playback = { paused: false, time: 10, rate: 1.5, updatedAt: 1_000 };
  assert.equal(playbackTarget(playback, 2_000, 200), 11.8);
  assert.equal(playbackTarget({ ...playback, paused: true }, 2_000, 200), 10);
});

test("small drift is corrected smoothly and large drift seeks", () => {
  assert.deepEqual(
    syncAdjustment({ localTime: 10, targetTime: 10.05, playbackRate: 1 }),
    { mode: "steady", drift: 0.05000000000000071, playbackRate: 1 },
  );
  const behind = syncAdjustment({ localTime: 10, targetTime: 10.4, playbackRate: 1 });
  assert.equal(behind.mode, "correct");
  assert.ok(behind.playbackRate > 1);
  const ahead = syncAdjustment({ localTime: 10.4, targetTime: 10, playbackRate: 1 });
  assert.equal(ahead.mode, "correct");
  assert.ok(ahead.playbackRate < 1);
  assert.equal(syncAdjustment({ localTime: 10, targetTime: 11, playbackRate: 1 }).mode, "seek");
  assert.equal(syncAdjustment({ localTime: 10, targetTime: 10.1, playbackRate: 1, paused: true }).mode, "seek");
});

test("stale playback revisions are ignored", () => {
  assert.equal(isNewerPlayback({ revision: 5 }, { revision: 4 }), false);
  assert.equal(isNewerPlayback({ revision: 5 }, { revision: 5 }), true);
  assert.equal(isNewerPlayback({ revision: 5 }, { revision: 6 }), true);
});
