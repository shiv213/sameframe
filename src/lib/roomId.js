export const ROOM_ID_MAX_LENGTH = 48;

const ROOM_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_ROOM_IDS = new Set(["api", "assets", "health", "ws"]);

export function normalizeRoomId(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "-");
}

export function roomIdError(value) {
  const roomId = normalizeRoomId(value);
  if (!roomId) return "Enter a room name.";
  if (roomId.length > ROOM_ID_MAX_LENGTH) return `Room names must be ${ROOM_ID_MAX_LENGTH} characters or fewer.`;
  if (!ROOM_ID_PATTERN.test(roomId)) return "Use only lowercase letters, numbers, and single hyphens.";
  if (RESERVED_ROOM_IDS.has(roomId)) return "That room name is reserved. Choose another.";
  return "";
}

export function isValidRoomId(value) {
  const roomId = String(value || "");
  return roomId === normalizeRoomId(roomId) && !roomIdError(roomId);
}

export function roomIdFromPathname(pathname) {
  const match = String(pathname || "").match(/^\/([^/]+)\/?$/);
  if (!match) return "";
  try {
    const roomId = decodeURIComponent(match[1]);
    return isValidRoomId(roomId) ? roomId : "";
  } catch {
    return "";
  }
}

export function roomPath(roomId) {
  if (!isValidRoomId(roomId)) return "/";
  return `/${roomId}`;
}
