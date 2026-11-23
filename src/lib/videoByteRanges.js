const MAX_RANGE_BYTES = 2 * 1024 * 1024;
const WINDOW_BYTES = 512 * 1024;
const CACHED_WINDOWS = 12;

export function videoByteRanges(url, signal, fetchBytes = fetch) {
  if (typeof url === "string" && url.startsWith("blob:")) {
    let pendingBlob;
    function getBlob() {
      pendingBlob ??= fetchBytes(url, { signal }).then((res) => {
        if (!res.ok) throw new Error("Could not read offline video file.");
        return res.blob();
      });
      return pendingBlob;
    }
    return {
      async size() {
        const blob = await getBlob();
        return blob.size;
      },
      async read(start, length, into, readSignal) {
        if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(length) ||
            length < 0 || length > 32 * 1024 * 1024) {
          throw new RangeError("The media reader requested an invalid byte range.");
        }
        readSignal?.throwIfAborted();
        const blob = await getBlob();
        if (start + length > blob.size) throw new RangeError("The media reader requested bytes past the end of the file.");
        const slice = new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
        readSignal?.throwIfAborted();
        if (into?.length >= length) {
          into.set(slice, 0);
          return into.subarray(0, length);
        }
        return slice;
      },
    };
  }

  async function request(start, end) {
    const response = await fetchBytes(url, {
      headers: { Range: `bytes=${start}-${end - 1}` },
      signal,
    });
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
      response.headers.get("content-range") || "",
    );
    if (response.status !== 206 || !range || Number(range[1]) !== start ||
        Number(range[2]) !== end - 1 || !Number.isSafeInteger(Number(range[3])) ||
        Number(range[3]) < end) {
      await response.body?.cancel();
      throw new Error("This video source did not provide a usable byte range.");
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== end - start) throw new Error("The video source returned an incomplete range.");
    return { bytes, size: Number(range[3]) };
  }

  let pendingSize;
  const windows = new Map();
  function size() {
    pendingSize ??= request(0, 1).then((result) => result.size);
    return pendingSize;
  }

  function windowAt(start, fileSize) {
    const cached = windows.get(start);
    if (cached) {
      windows.delete(start);
      windows.set(start, cached);
      return cached;
    }
    const pending = request(start, Math.min(start + WINDOW_BYTES, fileSize))
      .then(({ bytes }) => bytes)
      .catch((error) => {
        if (windows.get(start) === pending) windows.delete(start);
        throw error;
      });
    windows.set(start, pending);
    if (windows.size > CACHED_WINDOWS) windows.delete(windows.keys().next().value);
    return pending;
  }

  return {
    size,
    async read(start, length, into, readSignal) {
      if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(length) ||
          length < 0 || length > 32 * 1024 * 1024) {
        throw new RangeError("The media reader requested an invalid byte range.");
      }
      const fileSize = await size();
      if (start + length > fileSize) throw new RangeError("The media reader requested bytes past the end of the file.");
      const output = into?.length >= length ? into.subarray(0, length) : new Uint8Array(length);
      for (let offset = 0; offset < length;) {
        readSignal?.throwIfAborted();
        const position = start + offset;
        const remaining = length - offset;
        if (remaining >= WINDOW_BYTES) {
          const { bytes } = await request(position, position + Math.min(remaining, MAX_RANGE_BYTES));
          output.set(bytes, offset);
          offset += bytes.length;
        } else {
          const windowStart = Math.floor(position / WINDOW_BYTES) * WINDOW_BYTES;
          const window = await windowAt(windowStart, fileSize);
          const inside = position - windowStart;
          const available = Math.min(remaining, window.length - inside);
          output.set(window.subarray(inside, inside + available), offset);
          offset += available;
        }
      }
      readSignal?.throwIfAborted();
      return output;
    },
  };
}
