import assert from "node:assert/strict";
import test from "node:test";

import { checkHomeworkImage, readImageHeader } from "../services/imageHeader.js";

const pngChunk = (type, data) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, data, Buffer.alloc(4)]);
};

const png = ({ width = 800, height = 600, withExif = false } = {}) => {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [signature, pngChunk("IHDR", ihdr)];
  if (withExif) parts.push(pngChunk("eXIf", Buffer.alloc(8)));
  parts.push(pngChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
};

const jpeg = ({ width = 1024, height = 768, withExif = false } = {}) => {
  const parts = [Buffer.from([0xff, 0xd8])];
  if (withExif) {
    const payload = Buffer.concat([Buffer.from("Exif\u0000\u0000", "latin1"), Buffer.alloc(8)]);
    const head = Buffer.alloc(4);
    head[0] = 0xff;
    head[1] = 0xe1;
    head.writeUInt16BE(payload.length + 2, 2);
    parts.push(head, payload);
  }
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 3;
  parts.push(sof, Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
};

const webpChunk = (fourcc, data) => {
  const head = Buffer.alloc(8);
  head.write(fourcc, 0, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
};

const riff = (chunks) => {
  const body = Buffer.concat([Buffer.from("WEBP", "latin1"), ...chunks]);
  const head = Buffer.alloc(8);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
};

const webpVp8 = ({ width = 640, height = 480 } = {}) => {
  const data = Buffer.alloc(10);
  data[3] = 0x9d;
  data[4] = 0x01;
  data[5] = 0x2a;
  data.writeUInt16LE(width, 6);
  data.writeUInt16LE(height, 8);
  return riff([webpChunk("VP8 ", data), webpChunk("VP8 ", Buffer.alloc(4))]);
};

const webpVp8l = ({ width = 320, height = 200 } = {}) => {
  const data = Buffer.alloc(5);
  data[0] = 0x2f;
  data.writeUInt32LE(((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14), 1);
  return riff([webpChunk("VP8L", data), webpChunk("VP8L", Buffer.alloc(4))]);
};

const webpVp8x = ({ width = 900, height = 700, withExif = false } = {}) => {
  const data = Buffer.alloc(10);
  data[0] = withExif ? 0x08 : 0x00;
  data.writeUIntLE(width - 1, 4, 3);
  data.writeUIntLE(height - 1, 7, 3);
  return riff([webpChunk("VP8X", data), webpChunk("VP8X", Buffer.alloc(4))]);
};

test("JPEG dimensions come from SOF, not from the file name", () => {
  assert.deepEqual(readImageHeader(jpeg()), {
    type: "jpeg",
    width: 1024,
    height: 768,
    hasExif: false,
  });
});

test("a JPEG APP1 Exif segment is detected", () => {
  assert.equal(readImageHeader(jpeg({ withExif: true })).hasExif, true);
});

test("PNG dimensions come from IHDR and an eXIf chunk is detected", () => {
  assert.deepEqual(readImageHeader(png()), {
    type: "png",
    width: 800,
    height: 600,
    hasExif: false,
  });
  assert.equal(readImageHeader(png({ withExif: true })).hasExif, true);
});

test("WebP lossy, lossless and extended headers all give dimensions", () => {
  assert.deepEqual(readImageHeader(webpVp8()), {
    type: "webp",
    width: 640,
    height: 480,
    hasExif: false,
  });
  assert.deepEqual(readImageHeader(webpVp8l()), {
    type: "webp",
    width: 320,
    height: 200,
    hasExif: false,
  });
  assert.deepEqual(readImageHeader(webpVp8x()), {
    type: "webp",
    width: 900,
    height: 700,
    hasExif: false,
  });
});

test("a WebP VP8X EXIF flag is detected", () => {
  assert.equal(readImageHeader(webpVp8x({ withExif: true })).hasExif, true);
});

test("truncated or foreign files return null and never throw", () => {
  assert.equal(readImageHeader(Buffer.alloc(0)), null);
  assert.equal(readImageHeader(Buffer.from("not an image")), null);
  assert.equal(readImageHeader(jpeg().subarray(0, 8)), null);
  assert.equal(readImageHeader(png().subarray(0, 20)), null);
  assert.equal(readImageHeader(webpVp8().subarray(0, 20)), null);
  assert.equal(readImageHeader(null), null);
});

test("the gate rejects EXIF, oversize and a lying MIME type", () => {
  assert.equal(checkHomeworkImage(jpeg(), "image/jpeg").ok, true);
  assert.equal(checkHomeworkImage(jpeg({ withExif: true }), "image/jpeg").reason, "exif");
  assert.equal(
    checkHomeworkImage(jpeg({ width: 4000 }), "image/jpeg").reason,
    "too_large",
  );
  assert.equal(checkHomeworkImage(png(), "image/jpeg").reason, "mime_mismatch");
  assert.equal(checkHomeworkImage(Buffer.from("nope"), "image/jpeg").reason, "unreadable");
});