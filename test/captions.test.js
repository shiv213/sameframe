import assert from "node:assert/strict";
import test from "node:test";
import {
  captionCueText,
  captionTextAtTime,
  captionLabelFromName,
  captionTextToVtt,
  decodeCaptionBytes,
  subtitleSearchUrl,
  validateCaptionUrl,
} from "../src/lib/captions.js";

test("converts SRT timestamps into WebVTT", () => {
  const vtt = captionTextToVtt("1\r\n00:00:01,250 --> 00:00:03,500\r\nHello.");
  assert.match(vtt, /^WEBVTT\n\n/);
  assert.match(vtt, /00:00:01\.250 --> 00:00:03\.500/);
  assert.match(vtt, /Hello\./);
});

test("decodes UTF-16 and legacy subtitle files", () => {
  const utf16 = new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0x69, 0x00]);
  assert.equal(decodeCaptionBytes(utf16), "Hi");
  assert.equal(decodeCaptionBytes(new Uint8Array([0x93, 0x48, 0x69, 0x94])), "“Hi”");
  assert.equal(decodeCaptionBytes(new Uint8Array([0x80, 0x20, 0x96, 0x20, 0x9f])), "€ – Ÿ");
});

test("applies subtitle timing offsets against cue times", () => {
  const cues = [
    { startTime: 1, endTime: 2, text: "<i>Hello</i>" },
    { startTime: 3, endTime: 4, text: "Later" },
  ];
  assert.equal(captionTextAtTime(cues, 1.5), "Hello");
  assert.equal(captionTextAtTime(cues, 2.5), "");
});

test("keeps valid WebVTT captions", () => {
  assert.equal(captionTextToVtt("WEBVTT\n\n00:01.000 --> 00:02.000\nHi"), "WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n");
});

test("rejects text without subtitle timings", () => {
  assert.throws(() => captionTextToVtt("not captions"), /does not look like/);
});

test("builds readable labels and filename searches", () => {
  assert.equal(captionLabelFromName("Movie.en_US.srt"), "Movie en US");
  assert.equal(
    subtitleSearchUrl("Movie.Name.2026.mkv"),
    "https://www.google.com/search?q=Movie%20Name%202026%20subtitles%20srt",
  );
});

test("renders common subtitle markup as readable plain text", () => {
  assert.equal(captionCueText("<i>Hello</i><br>Tom &amp; Jerry"), "Hello\nTom & Jerry");
});

test("caption links only allow HTTP and HTTPS", () => {
  assert.equal(validateCaptionUrl("https://example.com/a.srt").protocol, "https:");
  assert.throws(() => validateCaptionUrl("file:///tmp/a.srt"), /HTTP or HTTPS/);
  assert.throws(() => validateCaptionUrl("not a url"), /valid subtitle URL/);
});
