import { useEffect, useState } from "react";

export function usePlaybackWakeLock(active) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    let disposed = false;
    let lock = null;

    async function update() {
      if (!active || document.visibilityState !== "visible" || !navigator.wakeLock?.request) {
        if (lock) await lock.release().catch(() => {});
        lock = null;
        if (!disposed) setHeld(false);
        return;
      }
      try {
        lock = await navigator.wakeLock.request("screen");
        if (disposed) {
          await lock.release().catch(() => {});
          return;
        }
        setHeld(true);
        lock.addEventListener?.("release", () => {
          if (!disposed) setHeld(false);
        });
      } catch {
        if (!disposed) setHeld(false);
      }
    }

    void update();
    document.addEventListener("visibilitychange", update);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", update);
      if (lock) void lock.release().catch(() => {});
    };
  }, [active]);

  return held;
}
