const HEADER_SCAN_BYTES = 4 * 1024 * 1024;

const UNSUPPORTED_MATROSKA_AUDIO = [
  {
    marker: "A_EAC3",
    codec: "Dolby Digital Plus (E-AC-3)",
  },
  {
    marker: "A_TRUEHD",
    codec: "Dolby TrueHD",
  },
  {
    marker: "A_DTS",
    codec: "DTS",
  },
  {
    marker: "A_AC3",
    codec: "Dolby Digital (AC-3)",
  },
];

function containsAscii(bytes, value) {
  const needle = new TextEncoder().encode(value);
  outer: for (let offset = 0; offset <= bytes.length - needle.length; offset += 1) {
    for (let index = 0; index < needle.length; index += 1) {
      if (bytes[offset + index] !== needle[index]) continue outer;
    }
    return true;
  }
  return false;
}

export function detectMatroskaAudioCompatibility(bytes) {
  const match = UNSUPPORTED_MATROSKA_AUDIO.find(({ marker }) => containsAscii(bytes, marker));
  if (!match) return null;
  return {
    kind: "unsupported-audio",
    codec: match.codec,
    message: `This file uses ${match.codec} audio, which most browsers cannot decode inside an MKV. Use an MP4 with AAC audio; the video can be copied without re-encoding.`,
  };
}

export async function inspectMediaCompatibility(file) {
  const isMatroska = /\.mkv$/i.test(file.name) || /matroska/i.test(file.type || "");
  if (!isMatroska) return null;
  const header = new Uint8Array(await file.slice(0, HEADER_SCAN_BYTES).arrayBuffer());
  return detectMatroskaAudioCompatibility(header);
}
