/**
 * Reads an image's own header, with no image library and no dependency.
 *
 * The homework helper never accepts an image it cannot describe: the header
 * gives the real type, the pixel size and whether the file still carries EXIF.
 * A file with EXIF proves the in-app crop step was skipped (the canvas
 * re-encode never writes EXIF), so it is rejected rather than analysed.
 */

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

const readJpegHeader = (buffer) => {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let hasExif = false;
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    let markerOffset = offset + 1;
    while (markerOffset < buffer.length && buffer[markerOffset] === 0xff) markerOffset += 1;
    if (markerOffset >= buffer.length) return null;
    const marker = buffer[markerOffset];
    const lengthOffset = markerOffset + 1;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset = lengthOffset;
      continue;
    }
    if (lengthOffset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(lengthOffset);
    if (segmentLength < 2) return null;
    const segmentStart = lengthOffset + 2;
    const segmentEnd = lengthOffset + segmentLength;
    if (segmentEnd > buffer.length) return null;
    if (marker === 0xe1 && buffer.toString("latin1", segmentStart, segmentStart + 6) === "Exif\u0000\u0000") {
      hasExif = true;
    }
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (segmentEnd - segmentStart < 5) return null;
      return {
        type: "jpeg",
        width: buffer.readUInt16BE(segmentStart + 3),
        height: buffer.readUInt16BE(segmentStart + 1),
        hasExif,
      };
    }
    offset = segmentEnd;
  }
  return null;
};

const readPngHeader = (buffer) => {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buffer.length < 24 || !signature.every((byte, index) => buffer[index] === byte)) return null;
  if (buffer.toString("latin1", 12, 16) !== "IHDR") return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  let hasExif = false;
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("latin1", offset + 4, offset + 8);
    if (type === "eXIf") hasExif = true;
    if (type === "IEND") break;
    const next = offset + 12 + length;
    if (next > buffer.length || length > buffer.length) return null;
    offset = next;
  }
  return { type: "png", width, height, hasExif };
};

const readWebpHeader = (buffer) => {
  if (
    buffer.length < 30
    || buffer.toString("latin1", 0, 4) !== "RIFF"
    || buffer.toString("latin1", 8, 12) !== "WEBP"
  ) {
    return null;
  }
  let hasExif = false;
  let dimensions = null;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString("latin1", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (dataStart + size > buffer.length) return null;
    if (fourcc === "EXIF") hasExif = true;
    if (fourcc === "VP8X" && size >= 10) {
      const flags = buffer[dataStart];
      if (flags & 0x08) hasExif = true;
      if (!dimensions) {
        dimensions = {
          type: "webp",
          width: 1 + buffer.readUIntLE(dataStart + 4, 3),
          height: 1 + buffer.readUIntLE(dataStart + 7, 3),
        };
      }
    } else if (fourcc === "VP8 " && size >= 10) {
      if (buffer[dataStart + 3] !== 0x9d || buffer[dataStart + 4] !== 0x01 || buffer[dataStart + 5] !== 0x2a) {
        return null;
      }
      if (!dimensions) {
        dimensions = {
          type: "webp",
          width: buffer.readUInt16LE(dataStart + 6) & 0x3fff,
          height: buffer.readUInt16LE(dataStart + 8) & 0x3fff,
        };
      }
    } else if (fourcc === "VP8L" && size >= 5) {
      if (buffer[dataStart] !== 0x2f) return null;
      const bits = buffer.readUInt32LE(dataStart + 1);
      if (!dimensions) {
        dimensions = {
          type: "webp",
          width: (bits & 0x3fff) + 1,
          height: ((bits >>> 14) & 0x3fff) + 1,
        };
      }
    }
    offset = dataStart + size + (size % 2);
  }
  return dimensions ? { ...dimensions, hasExif } : null;
};

/** Never throws. Returns { type, width, height, hasExif } or null for anything unreadable. */
export const readImageHeader = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  try {
    if (buffer[0] === 0xff && buffer[1] === 0xd8) return readJpegHeader(buffer);
    if (buffer[0] === 0x89 && buffer[1] === 0x50) return readPngHeader(buffer);
    if (buffer.toString("latin1", 0, 4) === "RIFF") return readWebpHeader(buffer);
    return null;
  } catch {
    return null;
  }
};

export const HOMEWORK_IMAGE_MAX_EDGE = 2000;

const DECLARED_TYPES = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * The single gate for a homework photo. Reasons are stable codes the service
 * maps to one user-facing message each.
 */
export const checkHomeworkImage = (buffer, declaredMimeType) => {
  const header = readImageHeader(buffer);
  if (!header) return { ok: false, reason: "unreadable", header: null };
  if (header.hasExif) return { ok: false, reason: "exif", header };
  if (!header.width || !header.height) return { ok: false, reason: "unreadable", header };
  if (header.width > HOMEWORK_IMAGE_MAX_EDGE || header.height > HOMEWORK_IMAGE_MAX_EDGE) {
    return { ok: false, reason: "too_large", header };
  }
  if (String(declaredMimeType || "").toLowerCase() !== DECLARED_TYPES[header.type]) {
    return { ok: false, reason: "mime_mismatch", header };
  }
  return { ok: true, reason: null, header };
};