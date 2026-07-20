import assert from "node:assert/strict";
import test from "node:test";
import { detectMatroskaAudioCompatibility } from "../src/lib/mediaCompatibility.js";

test("detects Dolby Digital Plus audio in a Matroska header", () => {
  const header = new TextEncoder().encode("V_MPEGH/ISO/HEVC\0A_EAC3\0");
  assert.deepEqual(detectMatroskaAudioCompatibility(header), {
    kind: "unsupported-audio",
    codec: "Dolby Digital Plus (E-AC-3)",
    message: "This file uses Dolby Digital Plus (E-AC-3) audio, which most browsers cannot decode inside an MKV. Use an MP4 with AAC audio; the video can be copied without re-encoding.",
  });
});

test("allows Matroska headers without a known unsupported audio codec", () => {
  const header = new TextEncoder().encode("V_MPEGH/ISO/HEVC\0A_AAC\0");
  assert.equal(detectMatroskaAudioCompatibility(header), null);
});
