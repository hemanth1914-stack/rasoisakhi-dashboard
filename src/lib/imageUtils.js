/**
 * Loads an image Blob/File or dataURL into an HTMLImageElement.
 */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the selected image.'));
    img.src = src;
  });
}

/**
 * Resizes a File/Blob or Canvas so its longest side is at most maxSide (1024px),
 * returning { dataUrl, base64, width, height }.
 */
export async function preparePhotoForIdentify(source, maxSide = 1024) {
  let canvas;
  if (source instanceof HTMLCanvasElement) {
    canvas = source;
  } else {
    const objectUrl = URL.createObjectURL(source);
    try {
      const img = await loadImage(objectUrl);
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = dataUrl.split(',')[1] || '';
  return {
    dataUrl,
    base64,
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Crops a ~96px square JPEG thumbnail from dataUrl using Gemini box_2d
 * ([ymin, xmin, ymax, xmax] normalized 0..1000). Falls back to full image
 * if box_2d is invalid.
 */
export async function cropThumbnailFromBox(dataUrl, box2d, size = 96) {
  const img = await loadImage(dataUrl);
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

  // Center-crop to square inside the target 96x96 thumbnail
  const minDim = Math.min(sw, sh);
  const cropX = sx + Math.round((sw - minDim) / 2);
  const cropY = sy + Math.round((sh - minDim) / 2);

  ctx.drawImage(img, cropX, cropY, minDim, minDim, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.78);
}
