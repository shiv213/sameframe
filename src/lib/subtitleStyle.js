export const DEFAULT_SUBTITLE_STYLE = {
  size: "medium",
  color: "white",
  background: "shadow",
  offset: 0,
};

const SIZES = new Set(["small", "medium", "large"]);
const COLORS = new Set(["white", "yellow"]);
const BACKGROUNDS = new Set(["shadow", "box", "none"]);

export function normalizeSubtitleStyle(value) {
  const offset = Number(value?.offset);
  return {
    size: SIZES.has(value?.size) ? value.size : DEFAULT_SUBTITLE_STYLE.size,
    color: COLORS.has(value?.color) ? value.color : DEFAULT_SUBTITLE_STYLE.color,
    background: BACKGROUNDS.has(value?.background) ? value.background : DEFAULT_SUBTITLE_STYLE.background,
    offset: Number.isFinite(offset) ? Math.max(-10, Math.min(10, offset)) : DEFAULT_SUBTITLE_STYLE.offset,
  };
}

export function loadSubtitleStyle(storage = window.localStorage) {
  try {
    return normalizeSubtitleStyle(JSON.parse(storage.getItem("sameframe-subtitle-style")));
  } catch {
    return { ...DEFAULT_SUBTITLE_STYLE };
  }
}
