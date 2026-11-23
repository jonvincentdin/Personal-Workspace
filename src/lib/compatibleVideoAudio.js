import { AudioBufferSink } from "mediabunny";

const AHEAD_SECONDS = 0.5;
const DOLBY_CODECS = new Set(["ac3", "eac3"]);
let dolbyDecoder;
let dtsDecoder;

export async function prepareCompatibleAudio(track) {
  const codec = await track?.getCodec();
  if (DOLBY_CODECS.has(codec)) {
    dolbyDecoder ??= import("@mediabunny/ac3").then(({ registerAc3Decoder }) => registerAc3Decoder());
    await dolbyDecoder;
  } else if (codec === "dts") {
    dtsDecoder ??= import("@mediabunny/dts").then(({ registerDtsDecoder }) => registerDtsDecoder());
    await dtsDecoder;
  } else {
    return false;
  }
  return track.canDecode();
}

export function playCompatibleAudio(video, track, origin, { onStatus, onVolume }) {
  const sink = new AudioBufferSink(track);
  const scheduled = new Set();
  let context;
  let volume;
  let nativeAudio;
  let generation = 0;
  let disposed = false;
  let status;
  let level = video.volume;
  let muted = video.muted;
  let lastAudibleLevel = level || 1;

  function report(next) {
    if (status === next) return;
    status = next;
    onStatus(next);
  }

  function syncVolume() {
    if (volume) volume.gain.value = muted ? 0 : level;
    onVolume({ level, muted: muted || level === 0 });
  }

  function readNativeVolume() {
    level = video.volume;
    muted = video.muted;
    if (level > 0) lastAudibleLevel = level;
    syncVolume();
  }

  function audioContext() {
    if (!context) {
      context = new AudioContext();
      volume = context.createGain();
      volume.connect(context.destination);
      syncVolume();
    }
    return context;
  }

  async function resume() {
    if (disposed) return;
    try {
      if (audioContext().state !== "running") await context.resume();
      if (disposed) return;
      if (status === "error") {
        report("ready");
        void play();
      } else if (status === "needs-gesture") {
        report("ready");
      }
    } catch {
      if (!disposed) report("error");
    }
  }

  function stop() {
    generation += 1;
    for (const node of scheduled) node.stop();
    scheduled.clear();
  }

  async function play() {
    if (disposed || video.paused || video.seeking || video.readyState < 3) return;
    stop();
    const run = generation;
    try {
      if (audioContext().state !== "running") {
        const resumed = context.resume();
        if (context.state !== "running") report("needs-gesture");
        await resumed;
      }
      if (run !== generation) return;
      if (status === "needs-gesture" || status === "error") report("ready");
      const rate = video.playbackRate;
      let mediaAnchor = video.currentTime;
      let contextAnchor = context.currentTime;
      for await (const { buffer, timestamp, duration } of sink.buffers(video.currentTime + origin)) {
        if (run !== generation) return;
        const mediaTime = timestamp - origin;
        while (mediaTime - video.currentTime > AHEAD_SECONDS * rate) {
          await new Promise((resolve) => setTimeout(resolve, 75));
          if (run !== generation) return;
        }
        const expectedTime = mediaAnchor + (context.currentTime - contextAnchor) * rate;
        if (Math.abs(expectedTime - video.currentTime) > 0.15) {
          for (const node of scheduled) node.stop();
          scheduled.clear();
          mediaAnchor = video.currentTime;
          contextAnchor = context.currentTime;
        }
        const delay = contextAnchor + (mediaTime - mediaAnchor) / rate - context.currentTime;
        const offset = delay < 0 ? -delay * rate : 0;
        if (offset >= duration || offset >= buffer.duration) continue;
        if (!nativeAudio) {
          // Route the element audio once so the compatible track can replace it
          // without changing the native mute and volume controls.
          nativeAudio = context.createGain();
          context.createMediaElementSource(video).connect(nativeAudio);
          nativeAudio.connect(context.destination);
        }
        nativeAudio.gain.value = 0;
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.playbackRate.value = rate;
        node.connect(volume);
        node.onended = () => {
          scheduled.delete(node);
          node.disconnect();
        };
        node.start(context.currentTime + Math.max(0, delay), offset);
        report("playing");
        scheduled.add(node);
      }
    } catch {
      if (run !== generation) return;
      stop();
      if (nativeAudio) nativeAudio.gain.value = 1;
      report("error");
    }
  }

  const startEvents = ["playing", "seeked", "ratechange"];
  const stopEvents = ["pause", "waiting", "seeking", "ended"];
  for (const event of startEvents) video.addEventListener(event, play);
  for (const event of stopEvents) video.addEventListener(event, stop);
  video.addEventListener("volumechange", readNativeVolume);
  syncVolume();
  void play();
  return {
    resume,
    setVolume(value) {
      level = value;
      if (level > 0) {
        lastAudibleLevel = level;
        muted = false;
        void resume();
      }
      syncVolume();
    },
    toggleMute() {
      if (muted || level === 0) {
        level ||= lastAudibleLevel;
        muted = false;
        void resume();
      } else {
        muted = true;
      }
      syncVolume();
    },
    dispose() {
      disposed = true;
      stop();
      for (const event of startEvents) video.removeEventListener(event, play);
      for (const event of stopEvents) video.removeEventListener(event, stop);
      video.removeEventListener("volumechange", readNativeVolume);
      void context?.close().catch(() => {});
    },
  };
}
