import { describe, expect, it, vi } from "vitest";
import { playCompatibleAudio } from "../src/lib/compatibleVideoAudio.js";
import { subtitleCueText } from "../src/lib/embeddedVideoSubtitles.js";
import { openMatroskaSubtitleWindows, readMatroskaSubtitleWindow } from "../src/lib/matroskaSubtitleWindows.js";
import { videoByteRanges } from "../src/lib/videoByteRanges.js";

vi.mock("mediabunny", () => ({ AudioBufferSink: class {} }));

it("changes decoded volume and restores it after mute even while the video is paused", async () => {
  const gain = { gain: { value: 1 }, connect: vi.fn() };
  const context = {
    state: "suspended",
    createGain: () => gain,
    resume: vi.fn(async () => { context.state = "running"; }),
    close: vi.fn(async () => {}),
  };
  vi.stubGlobal("AudioContext", class {
    constructor() { return context; }
  });
  const video = Object.assign(new EventTarget(), { paused: true, muted: false, volume: 1 });
  const onVolume = vi.fn();
  const audio = playCompatibleAudio(video, {}, 0, { onStatus: vi.fn(), onVolume });
  try {
    await audio.resume();
    expect(context.resume).toHaveBeenCalledOnce();
    audio.setVolume(0.35);
    expect(gain.gain.value).toBe(0.35);
    audio.toggleMute();
    expect(gain.gain.value).toBe(0);
    expect(onVolume).toHaveBeenLastCalledWith({ level: 0.35, muted: true });
    audio.toggleMute();
    expect(gain.gain.value).toBe(0.35);
    expect(onVolume).toHaveBeenLastCalledWith({ level: 0.35, muted: false });
  } finally {
    audio.dispose();
    vi.unstubAllGlobals();
  }
});

describe("video byte ranges", () => {
  it("coalesces overlapping metadata reads into one bounded range", async () => {
    const firstWindow = new Uint8Array(512 * 1024);
    firstWindow.set([4, 5, 6], 3);
    const fetchBytes = vi.fn()
      .mockResolvedValueOnce(new Response(Uint8Array.of(1), {
        status: 206,
        headers: { "Content-Range": "bytes 0-0/1000000" },
      }))
      .mockResolvedValueOnce(new Response(firstWindow, {
        status: 206,
        headers: { "Content-Range": "bytes 0-524287/1000000" },
      }));
    const source = videoByteRanges("/drive/video", new AbortController().signal, fetchBytes);
    await expect(source.size()).resolves.toBe(1000000);
    await expect(Promise.all([source.read(3, 2), source.read(4, 2)]))
      .resolves.toEqual([Uint8Array.of(4, 5), Uint8Array.of(5, 6)]);
    expect(fetchBytes.mock.calls.map(([, options]) => options.headers.Range))
      .toEqual(["bytes=0-0", "bytes=0-524287"]);
  });

  it("cancels a full-file response when the host ignores Range", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }));
    const fetchBytes = vi.fn().mockResolvedValue(response);
    const source = videoByteRanges("/drive/video", new AbortController().signal, fetchBytes);

    await expect(source.size()).rejects.toThrow("usable byte range");
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe("embedded subtitle text", () => {
  const encoder = new TextEncoder();
  it("extracts ASS text while preserving commas and line breaks", () => {
    const frame = "0,0,Default,,0,0,0,,{\\i1}Hello, there!\\NSecond line.";
    expect(subtitleCueText("S_TEXT/ASS", encoder.encode(frame)))
      .toBe("Hello, there!\nSecond line.");
  });

  it("reads WebM WebVTT cue text and removes control markup", () => {
    const frame = "cue-id\nline:90%\n<v Speaker>First line";
    expect(subtitleCueText("D_WEBVTT/SUBTITLES", encoder.encode(frame))).toBe("First line");
  });
});

it("uses the Matroska seek index to read captions around the selected time", async () => {
  function element(id, payload) {
    return Buffer.concat([Buffer.from(id, "hex"), Buffer.from([0x80 | payload.length]), payload]);
  }
  function number(id, value) {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(value);
    return element(id, bytes);
  }
  function cluster(time, text) {
    const block = element("a1", Buffer.concat([Buffer.from([0x82, 0xff, 0xf6, 0]), Buffer.from(text)]));
    return element("1f43b675", Buffer.concat([
      number("e7", time),
      element("a0", Buffer.concat([block, number("9b", 2500)])),
    ]));
  }
  function seekHeader(position) {
    return element("114d9b74", element("4dbb", Buffer.concat([
      number("53ab", 0x1c53bb6b),
      number("53ac", position),
    ])));
  }
  function cue(time, position) {
    return element("bb", Buffer.concat([
      number("b3", time),
      element("b7", Buffer.concat([number("f7", 1), number("f1", position)])),
    ]));
  }
  const early = cluster(1_000, "Early");
  const later = cluster(40_000, "Later");
  const first = seekHeader(0).length;
  const second = first + early.length;
  const cuePosition = second + later.length;
  const body = Buffer.concat([
    seekHeader(cuePosition),
    early,
    later,
    element("1c53bb6b", Buffer.concat([cue(1000, first), cue(40_000, second)])),
  ]);
  const bytes = Buffer.concat([Buffer.from("18538067ff", "hex"), body]);
  const source = {
    size: async () => bytes.length,
    read: vi.fn(async (at, length) => bytes.subarray(at, at + length)),
  };
  const signal = new AbortController().signal;
  const index = await openMatroskaSubtitleWindows(source, 1, 1, signal);
  const result = await Array.fromAsync(readMatroskaSubtitleWindow(
    source, index, { number: 2 }, 40_000, 48_000, 1, new Set(), signal,
  ));
  expect(result).toEqual([{ data: Buffer.from("Later"), startMs: 39_990, durationMs: 2500 }]);
  expect(source.read.mock.calls.some(([at]) => at === first + 5)).toBe(false);
});
