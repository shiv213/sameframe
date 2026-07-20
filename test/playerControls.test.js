import assert from "node:assert/strict";
import test from "node:test";
import {
  isInteractiveShortcutTarget,
  MEDIA_SESSION_ACTIONS,
  nextPlaybackRate,
  playerShortcut,
  registerMediaSession,
  updateMediaSession,
} from "../src/lib/playerControls.js";

test("maps the complete player keyboard shortcut set", () => {
  const expected = [
    [" ", { action: "toggle-playback" }],
    ["K", { action: "toggle-playback" }],
    ["J", { action: "seek", value: -10, repeatable: true }],
    ["L", { action: "seek", value: 10, repeatable: true }],
    ["ArrowLeft", { action: "seek", value: -5, repeatable: true }],
    ["ArrowRight", { action: "seek", value: 5, repeatable: true }],
    ["ArrowUp", { action: "volume", value: 0.05, repeatable: true }],
    ["ArrowDown", { action: "volume", value: -0.05, repeatable: true }],
    ["Home", { action: "seek-percent", value: 0 }],
    ["End", { action: "seek-percent", value: 1 }],
    ["M", { action: "mute" }],
    ["C", { action: "captions" }],
    ["F", { action: "fullscreen" }],
    ["P", { action: "picture-in-picture" }],
    [",", { action: "frame", value: -1, repeatable: true }],
    [".", { action: "frame", value: 1, repeatable: true }],
    ["<", { action: "rate", value: -1, repeatable: true }],
    [">", { action: "rate", value: 1, repeatable: true }],
  ];
  for (const [key, shortcut] of expected) {
    assert.deepEqual(playerShortcut({ key }), shortcut, key);
  }
  for (let digit = 0; digit <= 9; digit += 1) {
    assert.deepEqual(playerShortcut({ key: String(digit) }), { action: "seek-percent", value: digit / 10 });
  }
  assert.equal(playerShortcut({ key: "k", metaKey: true }), null);
  assert.equal(playerShortcut({ key: "k", ctrlKey: true }), null);
  assert.equal(playerShortcut({ key: "k", altKey: true }), null);
});

test("ignores shortcuts while a form or interactive control has focus", () => {
  assert.equal(isInteractiveShortcutTarget({ closest: () => ({ tagName: "BUTTON" }) }), true);
  assert.equal(isInteractiveShortcutTarget({ closest: () => null }), false);
  assert.equal(isInteractiveShortcutTarget(null), false);
});

test("steps through the supported synchronized playback rates", () => {
  assert.equal(nextPlaybackRate(1, 1), 1.25);
  assert.equal(nextPlaybackRate(1, -1), 0.75);
  assert.equal(nextPlaybackRate(2, 1), 2);
  assert.equal(nextPlaybackRate(0.5, -1), 0.5);
});

test("registers every supported media session action and cleans up", () => {
  const registrations = [];
  const mediaSession = {
    metadata: null,
    playbackState: "none",
    setActionHandler(action, handler) {
      registrations.push([action, handler]);
    },
  };
  const handlers = Object.fromEntries(MEDIA_SESSION_ACTIONS.map((action) => [action, () => action]));
  const metadata = { title: "movie.mp4" };
  const cleanup = registerMediaSession(mediaSession, metadata, handlers);

  assert.equal(mediaSession.metadata, metadata);
  assert.deepEqual(registrations.slice(0, MEDIA_SESSION_ACTIONS.length).map(([action]) => action), MEDIA_SESSION_ACTIONS);

  cleanup();
  assert.equal(mediaSession.metadata, null);
  assert.equal(mediaSession.playbackState, "none");
  assert.deepEqual(registrations.slice(-MEDIA_SESSION_ACTIONS.length).map(([action, handler]) => [action, handler]), MEDIA_SESSION_ACTIONS.map((action) => [action, null]));
});

test("publishes bounded playback position to the browser media session", () => {
  const positions = [];
  const mediaSession = {
    playbackState: "none",
    setPositionState(state) {
      positions.push(state);
    },
  };

  updateMediaSession(mediaSession, {
    duration: 120,
    paused: false,
    playbackRate: 1.25,
    position: 121,
  });

  assert.equal(mediaSession.playbackState, "playing");
  assert.deepEqual(positions, [{ duration: 120, playbackRate: 1.25, position: 120 }]);
});
