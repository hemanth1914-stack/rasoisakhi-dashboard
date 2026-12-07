function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the selected image.'));
    img.src = src;
  });
}

/**
 * Decodes a File/Blob honoring EXIF orientation so sideways phone photos
 * are oriented upright before resizing and cropping.
 */
async function decodeOrientedImage(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      // Fallback to standard Image element below
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await loadImageElement(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Resizes a File/Blob or Canvas so its longest side is at most maxSide (1024px),
 * returning { dataUrl, base64, width, height, byteSize }.
 */
export async function preparePhotoForIdentify(source, maxSide = 1024) {
  let canvas;
  if (source instanceof HTMLCanvasElement) {
    canvas = source;
  } else {
    const decoded = await decodeOrientedImage(source);
    const srcW = decoded.width;
    const srcH = decoded.height;
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(decoded, 0, 0, w, h);
    if (typeof decoded.close === 'function') decoded.close();
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  const base64 = dataUrl.split(',')[1] || '';
  const byteSize = Math.round((base64.length * 3) / 4);

  return {
    dataUrl,
    base64,
    width: canvas.width,
    height: canvas.height,
    byteSize,
  };
}

/**
 * Crops a ~112px square JPEG thumbnail (quality 0.7, well under 50 KB)
 * from dataUrl using Gemini box_2d ([ymin, xmin, ymax, xmax] 0..1000).
 * Falls back to center crop of the whole image if box_2d is invalid.
 */
export async function cropThumbnailFromBox(dataUrl, box2d, size = 112) {
  const img = await loadImageElement(dataUrl);
  const w = img.width;
  const h = img.height;

  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;

  if (
    Array.isArray(box2d) &&
    box2d.length === 4 &&
    box2d.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    const [ymin, xmin, ymax, xmax] = box2d;
    const clampedX1 = Math.max(0, Math.min(1000, xmin));
    const clampedY1 = Math.max(0, Math.min(1000, ymin));
    const clampedX2 = Math.max(0, Math.min(1000, xmax));
    const clampedY2 = Math.max(0, Math.min(1000, ymax));

    if (clampedX2 > clampedX1 + 10 && clampedY2 > clampedY1 + 10) {
      sx = Math.round((clampedX1 / 1000) * w);
      sy = Math.round((clampedY1 / 1000) * h);
      sw = Math.max(1, Math.round(((clampedX2 - clampedX1) / 1000) * w));
      sh = Math.max(1, Math.round(((clampedY2 - clampedY1) / 1000) * h));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Center-crop to square inside the target thumbnail
  const minDim = Math.min(sw, sh);
  const cropX = sx + Math.round((sw - minDim) / 2);
  const cropY = sy + Math.round((sh - minDim) / 2);

  ctx.drawImage(img, cropX, cropY, minDim, minDim, 0, 0, size, size);

  let thumb = canvas.toDataURL('image/jpeg', 0.7);
  if (thumb.length > 48_000) {
    thumb = canvas.toDataURL('image/jpeg', 0.55);
  }
  return thumb;
}
