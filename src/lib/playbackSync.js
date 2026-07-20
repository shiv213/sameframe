export const HARD_SYNC_THRESHOLD_SECONDS = 0.75;
export const SOFT_SYNC_THRESHOLD_SECONDS = 0.12;

export function playbackTarget(playback, clientNow = Date.now(), clockOffsetMs = 0) {
  if (!playback) return 0;
  if (playback.paused) return playback.time;
  const serverNow = clientNow + clockOffsetMs;
  return playback.time + Math.max(0, (serverNow - playback.updatedAt) / 1000) * (playback.rate || 1);
}

export function syncAdjustment({
  localTime,
  targetTime,
  playbackRate = 1,
  paused = false,
}) {
  const drift = targetTime - localTime;
  const absoluteDrift = Math.abs(drift);
  if (paused) {
    return {
      mode: absoluteDrift >= 0.02 ? "seek" : "steady",
      drift,
      playbackRate,
    };
  }
  if (absoluteDrift >= HARD_SYNC_THRESHOLD_SECONDS) {
    return {
      mode: "seek",
      drift,
      playbackRate,
    };
  }
  if (absoluteDrift >= SOFT_SYNC_THRESHOLD_SECONDS) {
    const correction = Math.min(0.05, absoluteDrift * 0.04);
    return {
      mode: "correct",
      drift,
      playbackRate: playbackRate * (drift > 0 ? 1 + correction : 1 - correction),
    };
  }
  return { mode: "steady", drift, playbackRate };
}

export function isNewerPlayback(current, incoming) {
  if (!incoming) return false;
  if (!current) return true;
  return (incoming.revision || 0) >= (current.revision || 0);
}
