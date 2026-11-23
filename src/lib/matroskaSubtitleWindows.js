const ID = {
  segment: 0x18538067, seekHead: 0x114d9b74, seek: 0x4dbb, seekId: 0x53ab, seekPosition: 0x53ac,
  cues: 0x1c53bb6b, cuePoint: 0xbb, cueTime: 0xb3, cuePositions: 0xb7,
  cueTrack: 0xf7, cueCluster: 0xf1, cluster: 0x1f43b675, timestamp: 0xe7,
  simpleBlock: 0xa3, blockGroup: 0xa0, block: 0xa1, blockDuration: 0x9b,
  tracks: 0x1654ae6b, trackEntry: 0xae, trackNumber: 0xd7, contentEncodings: 0x6d80,
};
const MAX_ELEMENT_BYTES = 16 * 1024 * 1024;

function vint(bytes, offset, keepMarker = false) {
  const first = bytes[offset];
  if (!first) throw new Error("Invalid Matroska element.");
  let flag = 0x80;
  let length = 1;
  while (!(first & flag)) {
    flag >>= 1;
    length += 1;
  }
  if (offset + length > bytes.length) throw new Error("Incomplete Matroska element.");
  let value = keepMarker ? first : first & (flag - 1);
  let unknown = !keepMarker && value === flag - 1;
  for (let i = 1; i < length; i += 1) {
    const byte = bytes[offset + i];
    unknown &&= byte === 0xff;
    value = value * 256 + byte;
  }
  if (!unknown && !Number.isSafeInteger(value)) throw new Error("Matroska element is too large.");
  return { value: unknown ? null : value, length };
}

function element(bytes, at) {
  const { value: id, length } = vint(bytes, at, true);
  const size = vint(bytes, at + length);
  return { id, start: at + length + size.length, size: size.value };
}

function* children(bytes) {
  for (let at = 0; at < bytes.length;) {
    const { id, start, size } = element(bytes, at);
    if (size === null || start + size > bytes.length) throw new Error("Incomplete Matroska element.");
    yield { id, data: bytes.subarray(start, start + size) };
    at = start + size;
  }
}

function uint(bytes) {
  let value = 0;
  for (const byte of bytes) value = value * 256 + byte;
  return value;
}

function fields(bytes) {
  return new Map(Array.from(children(bytes), ({ id, data }) => [id, data]));
}

async function readHeader(source, at, end, signal) {
  signal.throwIfAborted();
  const bytes = await source.read(at, Math.min(12, end - at), undefined, signal);
  const item = element(bytes, 0);
  return { ...item, start: at + item.start };
}

async function readBody(source, header, end, signal) {
  if (header.size === null || header.size > MAX_ELEMENT_BYTES || header.start + header.size > end) {
    throw new Error("Unsupported Matroska element size.");
  }
  return source.read(header.start, header.size, undefined, signal);
}

export async function openMatroskaSubtitleWindows(source, videoNumber, scale, signal) {
  const fileEnd = await source.size();
  let segment;
  for (let at = 0; at < fileEnd;) {
    const header = await readHeader(source, at, fileEnd, signal);
    if (header.id === ID.segment) {
      segment = header;
      break;
    }
    if (header.size === null) break;
    at = header.start + header.size;
  }
  if (!segment) throw new Error("Matroska segment missing.");
  const end = segment.size === null ? fileEnd : Math.min(fileEnd, segment.start + segment.size);
  let cueHeader;
  let tracksHeader;
  for (let at = segment.start; at < end;) {
    const header = await readHeader(source, at, end, signal);
    if (header.id === ID.cues) cueHeader = header;
    if (header.id === ID.tracks) tracksHeader = header;
    if (header.id === ID.seekHead) {
      for (const seek of children(await readBody(source, header, end, signal))) {
        if (seek.id !== ID.seek) continue;
        const index = fields(seek.data);
        const target = index.get(ID.seekId);
        const position = index.get(ID.seekPosition);
        if (!target || !position) continue;
        const targetId = uint(target);
        if (targetId === ID.cues || targetId === ID.tracks) {
          const pointed = await readHeader(source, segment.start + uint(position), end, signal);
          if (pointed.id === ID.cues) cueHeader = pointed;
          if (pointed.id === ID.tracks) tracksHeader = pointed;
        }
      }
    }
    if ((cueHeader && tracksHeader) || header.id === ID.cluster || header.size === null) break;
    at = header.start + header.size;
  }
  if (cueHeader?.id !== ID.cues) throw new Error("Matroska seek index missing.");
  const cues = [];
  for (const point of children(await readBody(source, cueHeader, end, signal))) {
    if (point.id !== ID.cuePoint) continue;
    const parts = Array.from(children(point.data));
    const time = parts.find(({ id }) => id === ID.cueTime)?.data;
    if (!time) continue;
    for (const { id, data } of parts) {
      if (id !== ID.cuePositions) continue;
      const position = fields(data);
      const track = position.get(ID.cueTrack);
      const cluster = position.get(ID.cueCluster);
      if (track && cluster && uint(track) === videoNumber) {
        const at = segment.start + uint(cluster);
        if (at >= segment.start && at < end) cues.push({ at, time: uint(time) * scale });
      }
    }
  }
  cues.sort((a, b) => a.time - b.time);
  if (!cues.length) throw new Error("Matroska seek index has no picture entries.");
  const encodedTracks = new Set();
  if (tracksHeader) {
    for (const entry of children(await readBody(source, tracksHeader, end, signal))) {
      if (entry.id !== ID.trackEntry) continue;
      const track = fields(entry.data);
      const number = track.get(ID.trackNumber);
      if (number && track.has(ID.contentEncodings)) encodedTracks.add(uint(number));
    }
  }
  return { fileEnd: end, cues, encodedTracks };
}

export async function* readMatroskaSubtitleWindow(source, index, track, from, to, scale, seen, signal) {
  const first = index.cues.findLast(({ time }) => time <= from) || index.cues[0];
  const through = index.cues.find(({ time }) => time > to)?.at || index.fileEnd;
  for (let at = first.at; at < through;) {
    const header = await readHeader(source, at, index.fileEnd, signal);
    if (header.size === null) throw new Error("Open Matroska clusters require sequential reading.");
    const next = header.start + header.size;
    if (header.id === ID.cluster && !seen.has(at)) {
      const items = Array.from(children(await readBody(source, header, index.fileEnd, signal)));
      const clock = items.find(({ id }) => id === ID.timestamp)?.data;
      if (clock) {
        const base = uint(clock);
        if (base * scale > to) break;
        for (const item of items) {
          const group = item.id === ID.blockGroup ? fields(item.data) : null;
          const bytes = group ? group.get(ID.block) : item.id === ID.simpleBlock ? item.data : null;
          if (!bytes) continue;
          const { value, length } = vint(bytes, 0);
          if (value !== track.number || bytes.length < length + 3) continue;
          if (bytes[length + 2] & 0x06) throw new Error("Laced Matroska subtitles require sequential reading.");
          const relative = (bytes[length] << 24 >> 16) | bytes[length + 1];
          const duration = group?.get(ID.blockDuration);
          yield {
            data: bytes.subarray(length + 3),
            startMs: (base + relative) * scale,
            durationMs: duration ? uint(duration) * scale : 2000,
          };
        }
      }
      seen.add(at);
    }
    at = next;
  }
}
