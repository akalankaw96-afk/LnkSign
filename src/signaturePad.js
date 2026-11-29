// A small smooth-stroke drawing pad (no dependencies).
// Strokes are stored as points so the pad can be resized, recoloured and
// exported at high resolution.
import { trimCanvas } from './imageUtils.js';

export function createSignaturePad(canvas, { onChange } = {}) {
  const ctx = canvas.getContext('2d');
  let strokes = [];
  let current = null;
  let color = '#1A2350';
  let width = 3;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function drawStroke(c, pts, w, col, scale = 1) {
    c.strokeStyle = col;
    c.fillStyle = col;
    c.lineWidth = w * scale;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (pts.length === 1) {
      c.beginPath();
      c.arc(pts[0].x * scale, pts[0].y * scale, (w * scale) / 2, 0, Math.PI * 2);
      c.fill();
      return;
    }
    c.beginPath();
    c.moveTo(pts[0].x * scale, pts[0].y * scale);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      c.quadraticCurveTo(pts[i].x * scale, pts[i].y * scale, mx * scale, my * scale);
    }
    const last = pts[pts.length - 1];
    c.lineTo(last.x * scale, last.y * scale);
    c.stroke();
  }

  function redraw() {
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    for (const s of strokes) drawStroke(ctx, s, width, color);
  }

  function point(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    current = [point(e)];
    strokes.push(current);
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!current) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) current.push(point(ev));
    redraw();
  });
  const end = () => {
    if (!current) return;
    current = null;
    onChange?.();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  window.addEventListener('resize', resize);

  return {
    resize,
    isEmpty: () => strokes.length === 0,
    clear() { strokes = []; redraw(); onChange?.(); },
    undo() { strokes.pop(); redraw(); onChange?.(); },
    setColor(c) { color = c; redraw(); },
    setWidth(w) { width = w; redraw(); },
    /** Export the drawing as a trimmed, transparent PNG at 3x resolution. */
    toDataURL() {
      if (!strokes.length) return null;
      const rect = canvas.getBoundingClientRect();
      const scale = 3;
      const out = document.createElement('canvas');
      out.width = Math.round(rect.width * scale);
      out.height = Math.round(rect.height * scale);
      const octx = out.getContext('2d');
      for (const s of strokes) drawStroke(octx, s, width, color, scale);
      const trimmed = trimCanvas(out, 12);
      return trimmed ? trimmed.toDataURL('image/png') : null;
    },
  };
}
