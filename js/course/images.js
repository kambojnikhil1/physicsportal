// Image optimisation for course pages (Canvas import and composer uploads).
//
// Goal: small files that still show text, graph values and thin diagram
// lines crisply. Rules:
//  * Never upscale. Large images are scaled down to MAX_SIDE (enough for a
//    sharp picture on a high-density screen at full column width).
//  * Photos (JPEG) and PNGs become WebP at high quality. If WebP does not
//    save at least 15%, the original is kept (diagrams that are already tiny
//    PNGs stay lossless).
//  * GIFs (often animated) and SVGs are kept as they are.

export const MAX_SIDE = 1800;
const QUALITY = 0.9;

const extOf = (type) => ({ 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg' }[type] || 'bin');

async function size(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const s = { width: bmp.width, height: bmp.height };
    bmp.close?.();
    return s;
  } catch { return { width: null, height: null }; }
}

function toBlob(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((res) => canvas.toBlob(res, type, quality));
}

// Returns { blob, type, ext, width, height, saved } (saved = bytes saved).
export async function optimizeImage(input, typeHint = '') {
  const type = (input.type || typeHint || '').toLowerCase();
  if (!/^image\/(png|jpe?g|webp|bmp)$/.test(type)) {
    const s = /svg/.test(type) ? { width: null, height: null } : await size(input);
    return { blob: input, type: type || 'application/octet-stream', ext: extOf(type), ...s, saved: 0 };
  }
  let bmp;
  try { bmp = await createImageBitmap(input); } catch { return { blob: input, type, ext: extOf(type), width: null, height: null, saved: 0 }; }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)); const hgt = Math.max(1, Math.round(bmp.height * scale));
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, hgt) : Object.assign(document.createElement('canvas'), { width: w, height: hgt });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, hgt);
  bmp.close?.();
  let out = null;
  try { out = await toBlob(canvas, 'image/webp', QUALITY); } catch { out = null; }
  if (!out || out.type !== 'image/webp') out = null;
  const resized = scale < 1;
  // Keep the original if WebP is not clearly smaller and we did not need to resize.
  if (!out || (!resized && out.size > input.size * 0.85)) {
    return { blob: input, type, ext: extOf(type), width: Math.round(w / scale), height: Math.round(hgt / scale), saved: 0 };
  }
  return { blob: out, type: 'image/webp', ext: 'webp', width: w, height: hgt, saved: Math.max(0, input.size - out.size) };
}

// For composer uploads: returns a File ready to upload (optimised when it helps).
export async function optimizeFile(file) {
  if (!file.type.startsWith('image/')) return file;
  const r = await optimizeImage(file);
  if (r.blob === file) return file;
  const base = file.name.replace(/\.[^.]+$/, '') || 'image';
  return new File([r.blob], `${base}.${r.ext}`, { type: r.type });
}
