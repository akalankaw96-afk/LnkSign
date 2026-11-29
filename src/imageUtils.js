// Small canvas helpers shared by the signature tools.

/** Crop a canvas to the bounding box of its non-transparent pixels. */
export function trimCanvas(canvas, padding = 8) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null; // empty
  minX = Math.max(0, minX - padding);
  minY = Math.max(0, minY - padding);
  maxX = Math.min(width - 1, maxX + padding);
  maxY = Math.min(height - 1, maxY + padding);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** Make near-white pixels transparent (for photos/scans of a signature on paper). */
export function removeWhiteBackground(canvas, threshold = 215) {
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum >= threshold) {
      d[i + 3] = 0;
    } else {
      // Soft edge: fade pixels that are close to the threshold.
      const a = Math.min(1, (threshold - lum) / 60);
      d[i + 3] = Math.round(d[i + 3] * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Load a File/Blob into an HTMLImageElement. */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = src;
  });
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Render text in a handwriting font to a trimmed PNG data URL. */
export async function textToSignature(text, fontFamily, color) {
  const size = 140;
  const font = `${size}px "${fontFamily}"`;
  try { await document.fonts.load(font, text); } catch { /* fall back to cursive */ }
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `${font}, cursive`;
  const w = Math.ceil(ctx.measureText(text).width) + 80;
  c.width = Math.max(w, 10);
  c.height = Math.round(size * 1.8);
  ctx.font = `${font}, cursive`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 40, c.height / 2);
  const t = trimCanvas(c, 10);
  return t ? t.toDataURL('image/png') : null;
}

/** Read width/height of a data URL image. */
export async function imageSize(dataUrl) {
  const img = await loadImage(dataUrl);
  return { w: img.naturalWidth, h: img.naturalHeight };
}
