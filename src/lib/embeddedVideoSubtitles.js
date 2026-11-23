import { openContainer } from "mkvpeek/browser";
import { openMatroskaSubtitleWindows, readMatroskaSubtitleWindow } from "./matroskaSubtitleWindows";

const TEXT_CODECS = new Set([
  "S_TEXT/UTF8", "S_TEXT/ASS", "S_TEXT/SSA", "S_TEXT/WEBVTT",
  "D_WEBVTT/SUBTITLES", "D_WEBVTT/CAPTIONS",
]);
const decoder = new TextDecoder("utf-8", { fatal: true });
const SUBTITLE_WINDOW_SECONDS = 15;
const SUBTITLE_LOAD_TIMEOUT_MS = 20000;

function trackLanguage(track) {
  const code = track.languageIetf || track.language;
  if (!code || code === "und") return "";
  try {
    return new Intl.Locale(code).language;
  } catch {
    return "";
  }
}

function trackLabel(track, languageNames) {
  const code = trackLanguage(track);
  const language = code ? languageNames.of(code) : "";
  if (language && track.name && language !== track.name) return `${language} · ${track.name}`;
  return language || track.name || `Track ${track.index + 1}`;
}

export function subtitleCueText(codec, data) {
  let text = decoder.decode(data);
  if (codec === "S_TEXT/ASS" || codec === "S_TEXT/SSA") {
    text = text
      .replace(/^(?:[^,]*,){8}/, "")
      .replace(/\{[^}]*\}/g, "")
      .replace(/\\[Nn]/g, "\n")
      .replace(/\\h/g, " ");
  }
  if (codec.startsWith("D_WEBVTT/")) {
    text = text.replace(/^(?:[^\r\n]*\r?\n){2}/, "");
  }
  return text.replace(/<[^>]*>/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").trim();
}

export async function readEmbeddedSubtitles(source, video, signal, onUpdate) {
  const container = await openContainer(source, { signal });
  if (signal.aborted) {
    await container.close();
    return;
  }
  const tracks = container.tracks.filter((track) => track.type === "subtitle");
  const supported = tracks.filter((track) => TEXT_CODECS.has(track.codecId) && container.readable(track));
  const preferred = trackLanguage({ languageIetf: navigator.language });
  const names = new Intl.DisplayNames([navigator.language], { type: "language" });
  const active = supported.find((track) => track.flags.forced)
    || supported.find((track) => track.flags.default)
    || supported.find((track) => preferred && trackLanguage(track) === preferred);
  const attached = new Map();
  let selection;
  let seekIndex;

  function select(index) {
    selection?.abort();
    for (const track of attached.values()) track.mode = "disabled";
    const item = supported.find((track) => track.index === index);
    if (!item) {
      onUpdate({ loading: false, error: "" });
      return;
    }
    if (!attached.has(index)) {
      attached.set(index, video.addTextTrack(
        "subtitles", trackLabel(item, names), trackLanguage(item),
      ));
    }
    const track = attached.get(index);
    track.mode = "showing";
    selection = new AbortController();
    const operation = selection;
    const runSignal = AbortSignal.any([signal, operation.signal]);
    for (const cue of Array.from(track.cues || [])) track.removeCue(cue);
    let loadTimer;
    function finishLoading(error = "") {
      clearTimeout(loadTimer);
      loadTimer = undefined;
      onUpdate({ loading: false, error });
    }
    function startLoading() {
      clearTimeout(loadTimer);
      onUpdate({ loading: true, error: "" });
      loadTimer = setTimeout(() => {
        if (runSignal.aborted) return;
        operation.abort();
        finishLoading("Subtitles took too long to load.");
      }, SUBTITLE_LOAD_TIMEOUT_MS);
    }
    runSignal.addEventListener("abort", () => clearTimeout(loadTimer), { once: true });
    startLoading();
    const added = new Set();
    function addCue(frame) {
      const text = subtitleCueText(item.codecId, frame.data);
      const start = Math.max(0, frame.startMs / 1000);
      const duration = frame.durationMs > 0 ? frame.durationMs / 1000 : 2;
      const key = JSON.stringify([start, duration, text]);
      if (text && Number.isFinite(start) && !added.has(key)) {
        added.add(key);
        track.addCue(new VTTCue(start, start + duration, text));
        if (loadTimer !== undefined) finishLoading();
      }
    }
    async function readSequential() {
      try {
        for await (const frame of container.frames([item], { signal: runSignal, via: "walk", concurrency: 3 })) {
          if (runSignal.aborted) return;
          addCue(frame);
        }
        if (!runSignal.aborted) finishLoading();
      } catch {
        if (!runSignal.aborted) finishLoading("This subtitle track could not be read.");
      }
    }

    const picture = container.tracks.find(({ type }) => type === "video");
    if (!picture) {
      void readSequential();
      return;
    }
    const scale = container.info.timestampScale / 1_000_000;
    seekIndex ??= openMatroskaSubtitleWindows(source, picture.number, scale, signal)
      .catch((error) => {
        seekIndex = undefined;
        throw error;
      });
    const completed = new Set();
    const seen = new Set();
    let pending;
    let usingFallback = false;
    function schedule(force = false) {
      if (runSignal.aborted || usingFallback) return;
      if (force) pending?.abort();
      if (pending && !pending.signal.aborted) return;
      const window = Math.floor(video.currentTime / SUBTITLE_WINDOW_SECONDS);
      if (completed.has(window)) {
        if (force) finishLoading();
        return;
      }
      if (force) startLoading();
      const start = window * SUBTITLE_WINDOW_SECONDS;
      const controller = new AbortController();
      pending = controller;
      const windowSignal = AbortSignal.any([runSignal, controller.signal]);
      void (async () => {
        try {
          const mediaIndex = await seekIndex;
          if (mediaIndex.encodedTracks.has(item.number)) throw new Error("Encoded subtitle track requires sequential reading.");
          for await (const frame of readMatroskaSubtitleWindow(
            source, mediaIndex, item, (start - 5) * 1000,
            (start + SUBTITLE_WINDOW_SECONDS + 5) * 1000, scale, seen, windowSignal,
          )) {
            if (windowSignal.aborted) return;
            addCue(frame);
          }
          if (windowSignal.aborted) return;
          completed.add(window);
          finishLoading();
        } catch {
          if (windowSignal.aborted) return;
          usingFallback = true;
          void readSequential();
        } finally {
          if (pending === controller) pending = null;
        }
      })();
    }
    const onTimeUpdate = () => schedule();
    const onSeek = () => schedule(true);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("seeking", onSeek);
    runSignal.addEventListener("abort", () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("seeking", onSeek);
    }, { once: true });
    schedule();
  }

  signal.addEventListener("abort", () => {
    for (const track of attached.values()) track.mode = "disabled";
    void container.close().catch(() => {});
  }, { once: true });
  return {
    options: tracks.map((track) => ({
      index: track.index,
      label: trackLabel(track, names),
      supported: supported.includes(track),
    })),
    defaultIndex: active?.index ?? -1,
    select,
  };
}
