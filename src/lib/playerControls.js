export const PLAYBACK_RATES = Object.freeze([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);

const SHORTCUTS = new Map([
  [" ", { action: "toggle-playback" }],
  ["k", { action: "toggle-playback" }],
  ["j", { action: "seek", value: -10, repeatable: true }],
  ["l", { action: "seek", value: 10, repeatable: true }],
  ["arrowleft", { action: "seek", value: -5, repeatable: true }],
  ["arrowright", { action: "seek", value: 5, repeatable: true }],
  ["arrowup", { action: "volume", value: 0.05, repeatable: true }],
  ["arrowdown", { action: "volume", value: -0.05, repeatable: true }],
  ["home", { action: "seek-percent", value: 0 }],
  ["end", { action: "seek-percent", value: 1 }],
  ["m", { action: "mute" }],
  ["c", { action: "captions" }],
  ["f", { action: "fullscreen" }],
  ["p", { action: "picture-in-picture" }],
  [",", { action: "frame", value: -1, repeatable: true }],
  [".", { action: "frame", value: 1, repeatable: true }],
  ["<", { action: "rate", value: -1, repeatable: true }],
  [">", { action: "rate", value: 1, repeatable: true }],
]);

export function playerShortcut(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const key = String(event.key || "").toLowerCase();
  if (/^[0-9]$/.test(key)) {
    return { action: "seek-percent", value: Number(key) / 10 };
  }
  return SHORTCUTS.get(key) || null;
}

export function isInteractiveShortcutTarget(target) {
  return Boolean(target?.closest?.("button, input, select, textarea, a, [contenteditable='true']"));
}

export function nextPlaybackRate(currentRate, direction) {
  const closestIndex = PLAYBACK_RATES.reduce((bestIndex, rate, index) => (
    Math.abs(rate - currentRate) < Math.abs(PLAYBACK_RATES[bestIndex] - currentRate) ? index : bestIndex
  ), 0);
  return PLAYBACK_RATES[Math.max(0, Math.min(PLAYBACK_RATES.length - 1, closestIndex + direction))];
}

export const MEDIA_SESSION_ACTIONS = Object.freeze([
  "play",
  "pause",
  "stop",
  "seekbackward",
  "seekforward",
  "seekto",
  "enterpictureinpicture",
]);

export function registerMediaSession(mediaSession, metadata, handlers) {
  if (!mediaSession) return () => {};
  if (metadata) {
    try {
      mediaSession.metadata = metadata;
    } catch {
      // Metadata is optional in older browser implementations.
    }
  }

  for (const action of MEDIA_SESSION_ACTIONS) {
    if (!handlers[action]) continue;
    try {
      mediaSession.setActionHandler(action, handlers[action]);
    } catch {
      // Browsers expose different Media Session action sets.
    }
  }

  return () => {
    for (const action of MEDIA_SESSION_ACTIONS) {
      try {
        mediaSession.setActionHandler(action, null);
      } catch {
        // The action was never supported by this browser.
      }
    }
    try {
      mediaSession.metadata = null;
      mediaSession.playbackState = "none";
    } catch {
      // The browser may have already released the media session.
    }
  };
}

export function updateMediaSession(mediaSession, { duration, paused, playbackRate, position }) {
  if (!mediaSession) return;
  try {
    mediaSession.playbackState = paused ? "paused" : "playing";
  } catch {
    // Playback state is advisory.
  }

  if (typeof mediaSession.setPositionState !== "function") return;
  try {
    if (Number.isFinite(duration) && duration > 0) {
      mediaSession.setPositionState({
        duration,
        playbackRate: Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1,
        position: Math.max(0, Math.min(Number.isFinite(position) ? position : 0, duration)),
      });
    } else {
      mediaSession.setPositionState();
    }
  } catch {
    // Position state support is incomplete in some browsers.
  }
}
