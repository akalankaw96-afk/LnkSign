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

/* ------------------------------------------------------------------
 * Photo of a signature -> clean digital signature (transparent PNG).
 *
 * Works on real phone photos: uneven light and shadows, grey or tinted
 * paper, lined paper, specks. Steps:
 *   1. estimate the paper brightness around every pixel (background map)
 *   2. ink = how much darker a pixel is than the paper around it
 *   3. pick the ink/paper cut-off automatically (Otsu), adjustable
 *   4. drop tiny specks and big blobs touching the edge (shadows, table)
 *   5. recolour, add soft edges, crop to the signature
 * ------------------------------------------------------------------ */
const INKS = { black: [17, 17, 17], navy: [26, 35, 80], blue: [29, 78, 216] };

function otsu(hist, total) {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, t = 0;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; t = i; }
  }
  return t;
}

/**
 * @param {HTMLImageElement|HTMLCanvasElement} src
 * @param {{ink?: 'original'|'black'|'navy'|'blue', strength?: number, rotate?: number}} opts
 *   strength: 0.5 (keep faint strokes) … 1.5 (remove more), default 1
 *   rotate: 0, 90, 180 or 270 degrees clockwise
 * @returns {{ dataUrl: string|null, inkShare: number }}
 */
export function photoToSignature(src, { ink = 'original', strength = 1, rotate = 0 } = {}) {
  // 0. Draw (rotated, scaled to at most 1600 px) onto a working canvas.
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  const scale = Math.min(1, 1600 / Math.max(sw, sh));
  const dw = Math.round(sw * scale), dh = Math.round(sh * scale);
  const turned = rotate % 180 !== 0;
  const W = turned ? dh : dw, H = turned ? dw : dh;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const N = W * H;

  // Luminance.
  const L = new Float32Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 4) L[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];

  // 1. Background map: bright percentile per block, spread to neighbours,
  //    then smoothly scaled up. Ink is thin, so blocks are mostly paper.
  const B = Math.max(16, Math.round(Math.max(W, H) / 40));
  const gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const grid = new Float32Array(gw * gh);
  const hist = new Uint32Array(256);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      hist.fill(0);
      let n = 0;
      for (let y = gy * B; y < Math.min(H, (gy + 1) * B); y++) {
        for (let x = gx * B; x < Math.min(W, (gx + 1) * B); x++) { hist[L[y * W + x] | 0]++; n++; }
      }
      let acc = 0, k = 255; const target = n * 0.15; // 85th percentile
      for (; k > 0; k--) { acc += hist[k]; if (acc >= target) break; }
      grid[gy * gw + gx] = k;
    }
  }
  const grid2 = new Float32Array(gw * gh); // 3x3 max: blocks full of ink borrow from neighbours
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let m = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const x = gx + i, y = gy + j;
      if (x >= 0 && y >= 0 && x < gw && y < gh) m = Math.max(m, grid[y * gw + x]);
    }
    grid2[gy * gw + gx] = m;
  }
  const bg = (x, y) => { // bilinear sample of the block grid
    const fx = Math.min(gw - 1, Math.max(0, x / B - 0.5)), fy = Math.min(gh - 1, Math.max(0, y / B - 0.5));
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
    const ax = fx - x0, ay = fy - y0;
    const top = grid2[y0 * gw + x0] * (1 - ax) + grid2[y0 * gw + x1] * ax;
    const bot = grid2[y1 * gw + x0] * (1 - ax) + grid2[y1 * gw + x1] * ax;
    return Math.max(40, top * (1 - ay) + bot * ay);
  };

  // 2. Darkness relative to the local paper (0 = paper, 1 = black).
  const D = new Float32Array(N);
  const BG = new Float32Array(N);
  hist.fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const b = bg(x, y);
    BG[i] = b;
    const v = Math.max(0, Math.min(1, 1 - L[i] / b));
    D[i] = v;
    hist[Math.round(v * 255)]++;
  }

  // 3. Cut-off: Otsu on the darkness histogram, kept in a sane range.
  let t = otsu(hist, N) / 255;
  t = Math.min(0.5, Math.max(0.1, t)) * strength;

  // 4. Mask + connected components to remove specks and edge shadows.
  const mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) mask[i] = D[i] > t ? 1 : 0;
  const label = new Int32Array(N);
  const stack = new Int32Array(N);
  const minArea = Math.max(6, Math.round(N * 0.00004));
  let next = 0, kept = 0;
  for (let s = 0; s < N; s++) {
    if (!mask[s] || label[s]) continue;
    next++;
    let sp = 0, area = 0, minX = W, minY = H, maxX = 0, maxY = 0, edge = false;
    stack[sp++] = s; label[s] = next;
    const members = [];
    while (sp) {
      const i = stack[--sp];
      members.push(i);
      area++;
      const x = i % W, y = (i / W) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      if (x > 0 && mask[i - 1] && !label[i - 1]) { label[i - 1] = next; stack[sp++] = i - 1; }
      if (x < W - 1 && mask[i + 1] && !label[i + 1]) { label[i + 1] = next; stack[sp++] = i + 1; }
      if (y > 0 && mask[i - W] && !label[i - W]) { label[i - W] = next; stack[sp++] = i - W; }
      if (y < H - 1 && mask[i + W] && !label[i + W]) { label[i + W] = next; stack[sp++] = i + W; }
    }
    const boxArea = (maxX - minX + 1) * (maxY - minY + 1);
    const blobby = area / boxArea > 0.35 && boxArea > N * 0.01; // shadows, table, fingers
    if (area < minArea || (edge && blobby)) { for (const i of members) mask[i] = 0; }
    else kept += area;
  }

  // Grow the kept mask by 1 px so soft edges around strokes survive.
  const keep = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (mask[i] || (x > 0 && mask[i - 1]) || (x < W - 1 && mask[i + 1]) || (y > 0 && mask[i - W]) || (y < H - 1 && mask[i + W])) keep[i] = 1;
  }

  // 5. Colour + soft alpha.
  const lo = t * 0.55, hi = Math.min(1, t * 1.6 + 0.05);
  const fixed = INKS[ink];
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    if (!keep[i]) { d[p + 3] = 0; continue; }
    const a = Math.max(0, Math.min(1, (D[i] - lo) / (hi - lo)));
    if (fixed) { d[p] = fixed[0]; d[p + 1] = fixed[1]; d[p + 2] = fixed[2]; }
    else {
      // Original pen colour, with the paper's colour cast and brightness removed.
      const k = 255 / BG[i];
      for (let ch = 0; ch < 3; ch++) d[p + ch] = Math.max(0, Math.min(255, d[p + ch] * k * 0.8));
    }
    d[p + 3] = Math.round(255 * a);
  }
  ctx.putImageData(img, 0, 0);
  const out = trimCanvas(c, 6);
  return { dataUrl: out ? out.toDataURL('image/png') : null, inkShare: kept / N };
}
