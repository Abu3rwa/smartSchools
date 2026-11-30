import assert from 'node:assert/strict';
import test from 'node:test';
import { computeCrop } from './cropImage.js';

test('a full-image crop keeps the whole photo at its own size', () => {
  const crop = computeCrop({
    imageWidth: 2000,
    imageHeight: 2000,
    rect: { x: 100, y: 200, width: 800, height: 600 }
  });
  assert.deepEqual(crop, { sx: 100, sy: 200, sw: 800, sh: 600, dw: 800, dh: 600, scale: 1 });
});

test('a large photo is scaled down to maxEdge on its longest side', () => {
  const crop = computeCrop({
    imageWidth: 4000,
    imageHeight: 3000,
    rect: { x: 0, y: 0, width: 4000, height: 3000 },
    maxEdge: 1600
  });
  assert.equal(crop.dw, 1600);
  assert.equal(crop.dh, 1200);
  assert.equal(crop.scale, 0.4);
});

test('a rectangle past the image edge is clamped to the image', () => {
  const crop = computeCrop({
    imageWidth: 2000,
    imageHeight: 2000,
    rect: { x: 1950, y: -20, width: 500, height: 100 }
  });
  assert.equal(crop.sx, 1950);
  assert.equal(crop.sy, 0);
  assert.equal(crop.sw, 50);
  assert.equal(crop.sh, 100);
});

test('a zero-sized rectangle means the whole image', () => {
  const crop = computeCrop({
    imageWidth: 500,
    imageHeight: 500,
    rect: { x: 10, y: 10, width: 0, height: 0 }
  });
  assert.equal(crop.sx, 10);
  assert.equal(crop.sy, 10);
  assert.equal(crop.sw, 490);
  assert.equal(crop.sh, 490);
});

test('maxEdge below one still yields a one-pixel image', () => {
  const crop = computeCrop({
    imageWidth: 500,
    imageHeight: 500,
    rect: { x: 0, y: 0, width: 500, height: 500 },
    maxEdge: 0
  });
  assert.equal(crop.dw, 1);
  assert.equal(crop.dh, 1);
});

test('a crop without an image is rejected', () => {
  assert.throws(() => computeCrop({ imageWidth: 0, imageHeight: 0 }), /crop_needs_image/);
  assert.throws(() => computeCrop({}), /crop_needs_image/);
});

test('a missing rectangle means the whole image', () => {
  const crop = computeCrop({ imageWidth: 300, imageHeight: 200 });
  assert.deepEqual(
    { sx: crop.sx, sy: crop.sy, sw: crop.sw, sh: crop.sh },
    { sx: 0, sy: 0, sw: 300, sh: 200 }
  );
});