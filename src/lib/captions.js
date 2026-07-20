const MAX_CAPTION_BYTES = 2 * 1024 * 1024;
const WINDOWS_1252_SPECIAL = new Map([
  [0x80, "€"], [0x82, "‚"], [0x83, "ƒ"], [0x84, "„"], [0x85, "…"],
  [0x86, "†"], [0x87, "‡"], [0x88, "ˆ"], [0x89, "‰"], [0x8a, "Š"],
  [0x8b, "‹"], [0x8c, "Œ"], [0x8e, "Ž"], [0x91, "‘"], [0x92, "’"],
  [0x93, "“"], [0x94, "”"], [0x95, "•"], [0x96, "–"], [0x97, "—"],
  [0x98, "˜"], [0x99, "™"], [0x9a, "š"], [0x9b, "›"], [0x9c, "œ"],
  [0x9e, "ž"], [0x9f, "Ÿ"],
]);

function decodeWindows1252(data) {
  return Array.from(data, (byte) => WINDOWS_1252_SPECIAL.get(byte) || String.fromCharCode(byte)).join("");
}

export function decodeCaptionBytes(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.byteLength > MAX_CAPTION_BYTES) throw new Error("Subtitle files must be smaller than 2 MB.");
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data.subarray(2));
  if (data[0] === 0xfe && data[1] === 0xff) {
    const swapped = new Uint8Array(data.byteLength - 2);
    for (let index = 2; index + 1 < data.byteLength; index += 2) {
      swapped[index - 2] = data[index + 1];
      swapped[index - 1] = data[index];
    }
    return new TextDecoder("utf-16le").decode(swapped);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data).replace(/^\uFEFF/, "");
  } catch {
    return decodeWindows1252(data);
  }
}

export async function readCaptionFile(file) {
  if (!file || file.size > MAX_CAPTION_BYTES) throw new Error("Subtitle files must be smaller than 2 MB.");
  return decodeCaptionBytes(await file.arrayBuffer());
}

export function captionTextToVtt(text) {
  const normalized = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) throw new Error("This subtitle file is empty.");
  if (new TextEncoder().encode(normalized).byteLength > MAX_CAPTION_BYTES) {
    throw new Error("Subtitle files must be smaller than 2 MB.");
  }

  if (/^WEBVTT(?:\s|$)/i.test(normalized)) return `${normalized}\n`;

  const converted = normalized
    .replace(
      /(^|\n)(\d{1,2}:\d{2}:\d{2}),(\d{3})\s+-->\s+(\d{1,2}:\d{2}:\d{2}),(\d{3})(?=\s|$)/g,
      "$1$2.$3 --> $4.$5",
    )
    .replace(
      /(^|\n)(\d{1,2}:\d{2}),(\d{3})\s+-->\s+(\d{1,2}:\d{2}),(\d{3})(?=\s|$)/g,
      "$1$2.$3 --> $4.$5",
    );

  if (!/-->\s*/.test(converted)) throw new Error("This does not look like an SRT or WebVTT subtitle file.");
  return `WEBVTT\n\n${converted}\n`;
}

export function captionLabelFromName(name = "Subtitles") {
  const label = name.split(/[\\/]/).pop().replace(/\.(srt|vtt)$/i, "").replace(/[._]+/g, " ").trim();
  return label || "Subtitles";
}

export function captionCueText(text) {
  return String(text || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, "\u00a0")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'");
}

export function captionTextAtTime(cues, time) {
  return Array.from(cues || [])
    .filter((cue) => cue.startTime <= time && cue.endTime >= time)
    .map((cue) => captionCueText(cue.text))
    .join("\n");
}

export function subtitleSearchUrl(fileName = "") {
  const title = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `https://www.google.com/search?q=${encodeURIComponent(`${title || fileName} subtitles srt`)}`;
}

export function validateCaptionUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid subtitle URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Subtitle links must use HTTP or HTTPS.");
  return url;
}

export async function fetchCaptionText(value, fetchImpl = fetch) {
  const url = validateCaptionUrl(value);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`The subtitle server returned ${response.status}.`);
    const size = Number(response.headers.get("content-length") || 0);
    if (size > MAX_CAPTION_BYTES) throw new Error("Subtitle files must be smaller than 2 MB.");
    return decodeCaptionBytes(await response.arrayBuffer());
  } catch (error) {
    if (error.name === "AbortError") throw new Error("The subtitle link took too long to load.");
    if (error instanceof TypeError) {
      throw new Error("The subtitle link blocked browser access. Download the SRT file and add it locally.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
