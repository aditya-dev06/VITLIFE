/**
 * Client-side image compression helpers used across PYQ, Marketplace, and CampusLife uploads.
 * Keeps uploads fast, crisp, and safely beneath Vercel's 4.5 MB serverless payload ceiling.
 */

const MIN_COMPRESS_SKIP_BYTES = 120 * 1024;

/**
 * Computes integer percentage saved between original and compressed byte sizes.
 * Clamped to [0, 99].
 *
 * @param {number} originalBytes
 * @param {number} compressedBytes
 * @returns {number}
 */
export function computeCompressionPercent(originalBytes, compressedBytes) {
  const orig = Number(originalBytes);
  const next = Number(compressedBytes);
  if (!Number.isFinite(orig) || orig <= 0 || !Number.isFinite(next) || next >= orig) {
    return 0;
  }
  return Math.min(99, Math.max(0, Math.round(((orig - next) / orig) * 100)));
}

/**
 * Estimates decoded byte length of a base64 data URL without allocating a Buffer.
 *
 * @param {string} dataUrl
 * @returns {number}
 */
export function estimateDataUrlBytes(dataUrl) {
  if (typeof dataUrl !== 'string') return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).trim();
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Formats byte counts cleanly for upload status messages and badges.
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1024 * 1024) {
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

/**
 * Calculates target dimensions while preserving aspect ratio (never upscaling).
 *
 * @param {number} width
 * @param {number} height
 * @param {number} maxDim
 * @returns {{ width: number, height: number }}
 */
export function fitDimensions(width, height, maxDim = 1400) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const limit = Math.max(64, Math.round(Number(maxDim) || 1400));
  if (w <= limit && h <= limit) {
    return { width: w, height: h };
  }
  if (w >= h) {
    return { width: limit, height: Math.max(1, Math.round((h * limit) / w)) };
  }
  return { width: Math.max(1, Math.round((w * limit) / h)), height: limit };
}

/**
 * Returns true if the file is an image eligible for lossy canvas compression
 * (excludes animated GIFs and SVGs).
 *
 * @param {File | Blob | null | undefined} file
 * @returns {boolean}
 */
export function isCompressibleImage(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  if (type === 'image/gif' || type === 'image/svg+xml' || /\.gif$/i.test(name) || /\.svg$/i.test(name)) {
    return false;
  }
  return type.startsWith('image/') || /\.(jpe?g|png|webp|bmp|jfif)$/i.test(name);
}

const getExtensionForMime = (mime) => {
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/png') return '.png';
  return '.jpg';
};

const replaceFileExtension = (name, newExt) => {
  const base = String(name || 'image').replace(/\.[^/.]+$/, '') || 'image';
  return `${base}${newExt}`;
};

const loadImageFromFile = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => resolve({ img, rawDataUrl: String(event.target.result || '') });
      img.onerror = (err) => reject(err);
      img.src = event.target.result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });

const canvasToBlobAsync = (canvas, mimeType, quality) =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });

/**
 * Compresses an image File/Blob to a JPEG data URL, stepping quality down when needed
 * to stay near `targetBytes`. Draws a white backdrop for JPEG so transparent PNGs never turn black.
 *
 * @param {File | Blob} file
 * @param {{ maxDim?: number, quality?: number, minQuality?: number, targetBytes?: number, mimeType?: string }} [options]
 * @returns {Promise<{ dataUrl: string, originalSize: number, compressedSize: number, savedPercent: number, width: number, height: number, mimeType: string }>}
 */
export async function compressImageToDataUrl(
  file,
  { maxDim = 1400, quality = 0.65, minQuality = 0.38, targetBytes = 380_000, mimeType = 'image/jpeg' } = {}
) {
  const originalSize = Number(file?.size) || 0;
  const { img, rawDataUrl } = await loadImageFromFile(file);
  const { width, height } = fitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDim);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  let q = quality;
  let dataUrl = canvas.toDataURL(mimeType, q);
  if (mimeType === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
    // Fallback for browsers without WebP canvas encoding
    mimeType = 'image/jpeg';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    dataUrl = canvas.toDataURL(mimeType, q);
  }

  let compressedSize = estimateDataUrlBytes(dataUrl);
  while (targetBytes > 0 && compressedSize > targetBytes && q > minQuality) {
    q = Math.max(minQuality, Number((q - 0.1).toFixed(2)));
    dataUrl = canvas.toDataURL(mimeType, q);
    compressedSize = estimateDataUrlBytes(dataUrl);
    if (q <= minQuality) break;
  }

  // Avoid inflating tiny already-optimized images when no resize occurred
  const origType = String(file?.type || '').toLowerCase();
  if (
    originalSize > 0 &&
    originalSize <= MIN_COMPRESS_SKIP_BYTES &&
    compressedSize >= originalSize &&
    origType === mimeType &&
    rawDataUrl
  ) {
    return {
      dataUrl: rawDataUrl,
      originalSize,
      compressedSize: originalSize,
      savedPercent: 0,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      mimeType: origType
    };
  }

  return {
    dataUrl,
    originalSize: originalSize || compressedSize,
    compressedSize,
    savedPercent: computeCompressionPercent(originalSize || compressedSize, compressedSize),
    width,
    height,
    mimeType
  };
}

/**
 * Compresses an image File/Blob into a smaller File suitable for multipart FormData uploads
 * (Marketplace items, Event posters, Schedule posters, Club icons).
 *
 * @param {File} file
 * @param {{ maxDim?: number, quality?: number, minQuality?: number, targetBytes?: number, mimeType?: string }} [options]
 * @returns {Promise<{ file: File, originalSize: number, compressedSize: number, savedPercent: number, width: number, height: number, wasCompressed: boolean }>}
 */
export async function compressImageToFile(
  file,
  { maxDim = 1280, quality = 0.78, minQuality = 0.45, targetBytes = 600_000, mimeType = 'image/webp' } = {}
) {
  const originalSize = Number(file?.size) || 0;
  if (!isCompressibleImage(file)) {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      savedPercent: 0,
      width: 0,
      height: 0,
      wasCompressed: false
    };
  }

  try {
    const { img } = await loadImageFromFile(file);
    const { width, height } = fitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDim);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    let chosenMime = mimeType;
    let q = quality;
    let blob = await canvasToBlobAsync(canvas, chosenMime, q);

    if (!blob || (chosenMime === 'image/webp' && blob.type !== 'image/webp')) {
      chosenMime = 'image/jpeg';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      blob = await canvasToBlobAsync(canvas, chosenMime, q);
    }

    while (blob && targetBytes > 0 && blob.size > targetBytes && q > minQuality) {
      q = Math.max(minQuality, Number((q - 0.1).toFixed(2)));
      const nextBlob = await canvasToBlobAsync(canvas, chosenMime, q);
      if (!nextBlob) break;
      blob = nextBlob;
      if (q <= minQuality) break;
    }

    if (!blob || (originalSize > 0 && blob.size >= originalSize && originalSize <= targetBytes)) {
      return {
        file,
        originalSize,
        compressedSize: originalSize,
        savedPercent: 0,
        width,
        height,
        wasCompressed: false
      };
    }

    const compressedFile = new File(
      [blob],
      replaceFileExtension(file.name, getExtensionForMime(chosenMime)),
      { type: chosenMime, lastModified: Date.now() }
    );

    return {
      file: compressedFile,
      originalSize,
      compressedSize: compressedFile.size,
      savedPercent: computeCompressionPercent(originalSize, compressedFile.size),
      width,
      height,
      wasCompressed: true
    };
  } catch {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      savedPercent: 0,
      width: 0,
      height: 0,
      wasCompressed: false
    };
  }
}
