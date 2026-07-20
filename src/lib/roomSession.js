const IDENTITY_KEY = "sameframe:identity:v1";
const SESSION_PREFIX = "sameframe:room-session:v1";
const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{20,128}$/;

function storageOrNull(storage) {
  try {
    return storage || window.localStorage;
  } catch {
    return null;
  }
}

function normalizedName(name) {
  return String(name || "").trim().normalize("NFKC").toLocaleLowerCase("en-US");
}

function sessionKey(room, name) {
  return `${SESSION_PREFIX}:${encodeURIComponent(room)}:${encodeURIComponent(normalizedName(name))}`;
}

export function getRoomSessionId(room, name, storage, createId = () => crypto.randomUUID()) {
  const target = storageOrNull(storage);
  const key = sessionKey(room, name);
  if (target) {
    try {
      const existing = target.getItem(key);
      if (SESSION_ID_PATTERN.test(existing || "")) return existing;
    } catch {
      // Fall through to an in-memory session ID.
    }
  }

  const sessionId = String(createId()).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!SESSION_ID_PATTERN.test(sessionId)) throw new Error("Unable to create a room session.");
  if (target) {
    try {
      target.setItem(key, sessionId);
    } catch {
      // Reconnection still works for this page lifetime.
    }
  }
  return sessionId;
}

export function loadSavedIdentity(room, storage, roomKey = "") {
  if (!room) return null;
  const target = storageOrNull(storage);
  if (!target) return null;
  try {
    const saved = JSON.parse(target.getItem(IDENTITY_KEY));
    if (![1, 2].includes(saved?.version) || saved.room !== room || typeof saved.name !== "string") return null;
    const name = saved.name.trim().slice(0, 32);
    const savedRoomKey = saved.version === 2 && typeof saved.roomKey === "string" ? saved.roomKey : "";
    return name ? { room, name, roomKey: roomKey || savedRoomKey } : null;
  } catch {
    return null;
  }
}

export function saveIdentity(identity, storage) {
  const target = storageOrNull(storage);
  if (!target) return;
  try {
    target.setItem(IDENTITY_KEY, JSON.stringify({
      version: 2,
      room: identity.room,
      name: identity.name,
      roomKey: identity.roomKey || "",
    }));
  } catch {
    // A blocked localStorage should not prevent joining.
  }
}

export function clearSavedIdentity(storage) {
  const target = storageOrNull(storage);
  if (!target) return;
  try {
    target.removeItem(IDENTITY_KEY);
  } catch {
    // Nothing else to clear.
  }
}

export function clearSavedRoomSessions(storage) {
  const target = storageOrNull(storage);
  if (!target) return;
  try {
    const keys = [];
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index);
      if (key === IDENTITY_KEY || key?.startsWith(`${SESSION_PREFIX}:`) || key === "sameframe-subtitle-style") {
        keys.push(key);
      }
    }
    for (const key of keys) target.removeItem(key);
  } catch {
    // The active page still works when storage cannot be cleared.
  }
}
