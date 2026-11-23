import { ALL_FORMATS, CustomSource, Input, MATROSKA, WEBM } from "mediabunny";
import { videoByteRanges } from "./videoByteRanges";

export async function attachEmbeddedVideoTracks(video, url, signal, onUpdate) {
  const source = videoByteRanges(url, signal);
  const input = new Input({
    formats: ALL_FORMATS,
    source: new CustomSource({
      getSize: source.size,
      read: (start, end) => source.read(start, end - start),
    }),
  });
  signal.addEventListener("abort", () => input.dispose(), { once: true });
  const format = await input.getFormat();
  if (signal.aborted) return;

  if (format === MATROSKA || format === WEBM) {
    onUpdate({ subtitleScanning: true });
    void (async () => {
      try {
        const { readEmbeddedSubtitles } = await import("./embeddedVideoSubtitles");
        if (signal.aborted) return;
        const subtitles = await readEmbeddedSubtitles(source, video, signal, ({ loading, error }) => {
          onUpdate({ subtitlesLoading: loading, subtitleError: error });
        });
        if (!subtitles || signal.aborted) return;
        onUpdate({ subtitles, subtitleIndex: subtitles.defaultIndex, subtitleScanning: false });
        subtitles.select(subtitles.defaultIndex);
      } catch {
        if (!signal.aborted) onUpdate({
          subtitleScanning: false,
          subtitleError: "Embedded subtitles could not be read.",
        });
      }
    })();
  }

  const track = await input.getPrimaryAudioTrack();
  if (signal.aborted) return;
  const codec = await track?.getCodec();
  onUpdate({ audioScanned: true });
  if (!["ac3", "eac3", "dts"].includes(codec) || signal.aborted) return;

  const { playCompatibleAudio, prepareCompatibleAudio } = await import("./compatibleVideoAudio");
  if (signal.aborted) return;
  if (!("AudioContext" in window) || !(await prepareCompatibleAudio(track))) {
    onUpdate({ audioError: "This browser could not decode the embedded audio." });
    return;
  }
  const origin = await input.getFirstTimestamp();
  if (signal.aborted) return;
  const audio = playCompatibleAudio(video, track, origin, {
    onStatus: (status) => onUpdate({
      audioStatus: status,
      audioError: status === "error" ? "The embedded audio could not be played." : "",
    }),
    onVolume: (audioVolume) => onUpdate({ audioVolume }),
  });
  signal.addEventListener("abort", () => audio.dispose(), { once: true });
  onUpdate({ resumeAudio: audio.resume, audioControls: audio });
}
