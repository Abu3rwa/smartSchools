/**
 * The crop step is mandatory: the homework photo must carry no EXIF and must
 * show only the questions. The server rejects anything it cannot describe, so
 * the canvas re-encode here is the one path a photo may take.
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Pure geometry: turn a rectangle the child drew on a preview into the source
 * rectangle and the output size, clamped to the image and capped by maxEdge.
 */
export const computeCrop = ({ imageWidth, imageHeight, rect, maxEdge = 1600 } = {}) => {
  const width = Math.floor(Number(imageWidth) || 0);
  const height = Math.floor(Number(imageHeight) || 0);
  if (width < 1 || height < 1) throw new Error('crop_needs_image');

  const sx = clamp(Math.round(Number(rect?.x) || 0), 0, width - 1);
  const sy = clamp(Math.round(Number(rect?.y) || 0), 0, height - 1);
  const sw = clamp(Math.round(Number(rect?.width) || width), 1, width - sx);
  const sh = clamp(Math.round(Number(rect?.height) || height), 1, height - sy);
  const scale = Math.min(1, Math.max(1, maxEdge) / Math.max(sw, sh));

  return {
    sx,
    sy,
    sw,
    sh,
    dw: Math.max(1, Math.round(sw * scale)),
    dh: Math.max(1, Math.round(sh * scale)),
    scale
  };
};

const loadBitmap = async (file) => {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('crop_image_unreadable'));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
};

/** Draws the chosen part onto a fresh canvas and returns a JPEG Blob. */
export const cropImage = async (file, rect, { maxEdge = 1600, type = 'image/jpeg', quality = 0.85 } = {}) => {
  const source = await loadBitmap(file);
  try {
    const crop = computeCrop({ imageWidth: source.width, imageHeight: source.height, rect, maxEdge });
    const canvas = document.createElement('canvas');
    canvas.width = crop.dw;
    canvas.height = crop.dh;
    const context = canvas.getContext('2d');
    context.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.dw, crop.dh);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('crop_encode_failed'))),
        type,
        quality
      );
    });
  } finally {
    source.close?.();
  }
};