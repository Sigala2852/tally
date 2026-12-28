import { normalizeBarcode } from './foods.js';
let reader;
const loadReader = () => (reader ??= import('../vendor/zxing/reader/index.js').then(async m => {
  await m.prepareZXingModule({ overrides: { locateFile: p => new URL(`../vendor/zxing/reader/${p}`, import.meta.url).href }, fireImmediately: true });
  return m.readBarcodes;
}).catch(e => { reader = null; throw e; }));

async function decode(image, thorough) {
  const read = await loadReader();
  const found = await read(image, { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: thorough, tryRotate: true, maxNumberOfSymbols: 4 });
  for (const f of found) { const code = f.text && normalizeBarcode(f.text, f.format); if (code) return code; }
  return null;
}
function grab(source, w, h, max, canvas) {
  const k = Math.min(1, max / Math.max(w, h));
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// Starts the camera; calls onCode once with a checked barcode. Returns a stop function.
export async function startCamera(video, onCode, onError) {
  let stopped = false, stream, last;
  const stop = () => { stopped = true; stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError');
      loadReader().catch(() => {});
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (stopped) return stop();
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      for (let n = 0; !stopped; n++) {
        if (video.videoWidth) {
          const code = await decode(grab(video, video.videoWidth, video.videoHeight, 1280, canvas), n % 3 === 2);
          // Two matching reads in a row guard against a misread.
          if (code && code === last && !stopped) { stop(); return onCode(code); }
          if (code) last = code;
        }
        await new Promise(r => setTimeout(r, 90));
      }
    } catch (e) { if (!stopped) { stop(); onError(e); } }
  })();
  return stop;
}
export async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    for (const max of [1600, 900, 2600]) {
      const code = await decode(grab(img, img.naturalWidth, img.naturalHeight, max, document.createElement('canvas')), true);
      if (code) return code;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}
