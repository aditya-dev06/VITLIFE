import {
  compressImageToDataUrl,
  estimateDataUrlBytes,
  formatFileSize,
  computeCompressionPercent,
  isCompressibleImage,
} from './imageCompression.js';

export const MAX_CHAT_IMAGE_BYTES = 3.5 * 1024 * 1024;
export const MAX_CHAT_PDF_BYTES = 3.0 * 1024 * 1024;
export const MAX_CHAT_AUDIO_BYTES = 3.0 * 1024 * 1024;

const IDB_NAME = 'VITLife_WhatsApp_Files';
const IDB_VERSION = 1;
const IDB_STORE = 'chatMedia';
const MAX_MEMORY_CACHE_ENTRIES = 80;
const MAX_MEMORY_CACHE_ITEM_CHARS = 6 * 1024 * 1024;
const AUTH_TOKEN_KEY = 'ds_ai_token';

const GIF_HOST_PATTERN = /(?:^|\.)(?:giphy\.com|tenor\.com|klipy\.com)$/i;
const GIF_EXT_PATTERN = /\.gif(?:[?#]|$)/i;
const DOC_EXT_PATTERN = /\.(?:pdf|doc|docx|ppt|pptx|txt)(?:[?#]|$)/i;
const SAFE_DATA_URL_PATTERN = /^data:(?:image\/(?:jpeg|jpg|png|webp|gif|bmp)|audio\/(?:webm|ogg|mp4|mpeg|mp3|wav|m4a|aac)|application\/pdf)(?:;[a-z0-9=._+-]+)*,/i;
const SAFE_RELAY_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const mediaMemoryCache = new Map();
const inFlightResolutions = new Map();
let fileDbPromise = null;

function setMemoryCache(id, data, ttlMs = null) {
  if (!id || typeof data !== 'string' || data.length === 0) return;
  if (data.length > MAX_MEMORY_CACHE_ITEM_CHARS) return;

  if (mediaMemoryCache.has(id)) {
    mediaMemoryCache.delete(id);
  }
  const expiresAt = Number.isFinite(ttlMs) && ttlMs > 0 ? Date.now() + ttlMs : null;
  mediaMemoryCache.set(id, { value: data, expiresAt });

  while (mediaMemoryCache.size > MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = mediaMemoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    mediaMemoryCache.delete(oldestKey);
  }
}

function getMemoryCache(id) {
  if (!id || !mediaMemoryCache.has(id)) return null;
  const entry = mediaMemoryCache.get(id);
  if (!entry || typeof entry !== 'object') {
    mediaMemoryCache.delete(id);
    return null;
  }
  if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
    mediaMemoryCache.delete(id);
    return null;
  }
  // Promote to most-recently-used position
  mediaMemoryCache.delete(id);
  mediaMemoryCache.set(id, entry);
  return entry.value;
}

function isExpiringSignedUrl(url, json) {
  if (json?.signed === true) return true;
  if (typeof url === 'string' && /\/object\/sign\//i.test(url)) return true;
  return false;
}

/**
 * Evicts a cached media entry from both memory LRU and IndexedDB.
 * Safe no-op in Node.js, SSR, or private browsing modes.
 *
 * @param {string} id
 * @returns {Promise<void>}
 */
export async function evictLocalChatMedia(id) {
  if (!id || typeof id !== 'string') return;
  mediaMemoryCache.delete(id);

  try {
    const db = await initFileDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Gracefully ignore storage errors
  }
}

function readStoredToken() {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage.getItem(AUTH_TOKEN_KEY) || '';
    }
  } catch {
    return '';
  }
  return '';
}

function initFileDb() {
  if (typeof indexedDB === 'undefined' || !indexedDB?.open) {
    return Promise.resolve(null);
  }
  if (fileDbPromise) return fileDbPromise;

  fileDbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = (event) => {
        try {
          const db = event.target?.result;
          if (db && !db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        } catch {
          // Ignore upgrade errors in restricted contexts
        }
      };
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => {
        fileDbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        fileDbPromise = null;
        resolve(null);
      };
    } catch {
      fileDbPromise = null;
      resolve(null);
    }
  });

  return fileDbPromise;
}

function generateRelayId() {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `relay_${cryptoObj.randomUUID().replace(/-/g, '')}`;
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    cryptoObj.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `relay_${Date.now().toString(36)}_${hex}`;
  }
  return `relay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function inferMimeFromDataUrl(src) {
  if (typeof src !== 'string' || !src.startsWith('data:')) return null;
  const match = src.match(/^data:([^;,]+)/i);
  return match ? match[1].toLowerCase() : null;
}

function inferAudioMime(file) {
  const type = String(file?.type || '').toLowerCase();
  if (type.startsWith('audio/')) return type === 'audio/mp3' ? 'audio/mpeg' : type;
  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.wav')) return 'audio/wav';
  return 'audio/webm';
}

function isGifHostUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return GIF_HOST_PATTERN.test(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeDataUrlMime(dataUrl, expectedMime) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return dataUrl;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl;
  const header = dataUrl.slice(0, commaIdx);
  if (header === 'data:' || header === 'data:;base64' || header.startsWith('data:application/octet-stream')) {
    const base64Flag = header.includes(';base64') ? ';base64' : '';
    return `data:${expectedMime}${base64Flag}${dataUrl.slice(commaIdx)}`;
  }
  return dataUrl;
}

async function readFileAsDataUrl(file, fallbackMime = 'application/octet-stream') {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      try {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read the selected file.'));
        reader.readAsDataURL(file);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to read the selected file.'));
      }
    });
  }

  // Node.js fallback for tests and non-DOM runtimes
  if (file && typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let base64;
    if (typeof globalThis.Buffer !== 'undefined') {
      base64 = globalThis.Buffer.from(bytes).toString('base64');
    } else {
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      base64 = btoa(binary);
    }
    const mime = String(file.type || fallbackMime).toLowerCase();
    return `data:${mime};base64,${base64}`;
  }

  throw new Error('File reading is not supported in this environment.');
}

async function createBlurThumbnailFromDataUrl(dataUrl) {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof dataUrl !== 'string' ||
    !dataUrl.startsWith('data:image/')
  ) {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const srcW = Math.max(1, img.naturalWidth || img.width || 1);
          const srcH = Math.max(1, img.naturalHeight || img.height || 1);
          const thumbW = 16;
          const thumbH = Math.max(1, Math.round((srcH * thumbW) / srcW));
          const canvas = document.createElement('canvas');
          canvas.width = thumbW;
          canvas.height = thumbH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#1f1f1f';
          ctx.fillRect(0, 0, thumbW, thumbH);
          ctx.drawImage(img, 0, 0, thumbW, thumbH);
          resolve(canvas.toDataURL('image/jpeg', 0.45));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    } catch {
      resolve(null);
    }
  });
}

async function parseJsonSafe(res) {
  if (!res || typeof res.json !== 'function') return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function buildHttpErrorMessage(status, payload) {
  const serverMsg =
    payload && typeof payload === 'object'
      ? String(payload.error || payload.message || '').trim()
      : '';
  if (serverMsg) return serverMsg;
  if (status === 401 || status === 403) return 'Please sign in again to share or view chat media.';
  if (status === 404) return 'This media file is no longer available.';
  if (status === 413) return 'This file is too large to upload. Try a smaller file or image.';
  if (status === 429) return 'Too many media requests. Please wait a moment and try again.';
  if (status >= 500) return 'Media server is temporarily unavailable. Please retry.';
  return `Media request failed (HTTP ${status}).`;
}

/**
 * Validates that a URL is safe to render in <img>, <a>, or window.open contexts.
 * Blocks javascript:, vbscript:, data:text/html, data:image/svg+xml, and other unsafe schemes.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isSafeMediaUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('relay://')) {
    const id = trimmed.slice('relay://'.length).trim();
    return SAFE_RELAY_ID_PATTERN.test(id);
  }
  if (trimmed.startsWith('/api/chat/media/') || trimmed.startsWith('/uploads/')) {
    return !trimmed.includes('..') && !trimmed.includes('\\');
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('blob:')) {
    return true;
  }
  if (trimmed.startsWith('data:')) {
    return SAFE_DATA_URL_PATTERN.test(trimmed);
  }
  return false;
}

/**
 * Safely extracts a media URL string from either a raw string or an attachment object.
 *
 * @param {string | object | null | undefined} attachment
 * @returns {string}
 */
export function extractMediaUrl(attachment) {
  if (typeof attachment === 'string') return attachment.trim();
  if (!attachment || typeof attachment !== 'object') return '';
  const candidate =
    attachment.url ??
    attachment.attachmentUrl ??
    attachment.mediaUrl ??
    attachment.src ??
    attachment.dataUrl ??
    '';
  return typeof candidate === 'string' ? candidate.trim() : '';
}

/**
 * Pure helper returning true when a chat message or raw URL represents a GIF attachment.
 *
 * @param {string | object | null | undefined} msg
 * @returns {boolean}
 */
export function isChatGifAttachment(msg) {
  if (!msg) return false;
  if (typeof msg === 'string') {
    const trimmed = msg.trim();
    if (!trimmed) return false;
    if (/^data:image\/gif[;,]/i.test(trimmed)) return true;
    return GIF_EXT_PATTERN.test(trimmed) || isGifHostUrl(trimmed);
  }
  if (typeof msg !== 'object') return false;

  if (msg.isGif === true || msg.attachment?.isGif === true) return true;

  const mimeCandidates = [
    msg.contentType,
    msg.mimeType,
    msg.type,
    msg.attachment?.contentType,
    msg.attachment?.mimeType,
    msg.attachment?.type,
  ];
  if (mimeCandidates.some((m) => String(m || '').toLowerCase() === 'image/gif')) {
    return true;
  }

  const nameCandidates = [msg.fileName, msg.name, msg.attachment?.fileName, msg.attachment?.name];
  if (nameCandidates.some((n) => GIF_EXT_PATTERN.test(String(n || '').trim()))) {
    return true;
  }

  const urlCandidates = [
    extractMediaUrl(msg.attachment),
    typeof msg.imageUrl === 'string' ? msg.imageUrl.trim() : '',
    typeof msg.url === 'string' ? msg.url.trim() : '',
    typeof msg.mediaUrl === 'string' ? msg.mediaUrl.trim() : '',
    typeof msg.src === 'string' ? msg.src.trim() : '',
  ].filter(Boolean);

  return urlCandidates.some(
    (u) => /^data:image\/gif[;,]/i.test(u) || GIF_EXT_PATTERN.test(u) || isGifHostUrl(u)
  );
}

/**
 * Pure helper returning true when a chat message or raw URL represents a document attachment.
 *
 * @param {string | object | null | undefined} msg
 * @returns {boolean}
 */
export function isChatDocumentAttachment(msg) {
  if (!msg) return false;
  if (typeof msg === 'string') {
    const trimmed = msg.trim();
    if (!trimmed) return false;
    if (/^data:application\/pdf[;,]/i.test(trimmed)) return true;
    return DOC_EXT_PATTERN.test(trimmed);
  }
  if (typeof msg !== 'object') return false;

  if (msg.isDocument === true || msg.attachment?.type === 'document') return true;

  const mimeCandidates = [
    msg.contentType,
    msg.mimeType,
    msg.attachment?.contentType,
    msg.attachment?.mimeType,
  ];
  if (
    mimeCandidates.some((m) => {
      const lower = String(m || '').toLowerCase();
      return (
        lower === 'application/pdf' ||
        lower === 'application/msword' ||
        lower === 'text/plain' ||
        lower.startsWith('application/vnd.openxmlformats-officedocument') ||
        lower.startsWith('application/vnd.ms-powerpoint')
      );
    })
  ) {
    return true;
  }

  const nameCandidates = [msg.fileName, msg.name, msg.attachment?.fileName, msg.attachment?.name];
  if (nameCandidates.some((n) => DOC_EXT_PATTERN.test(String(n || '').trim()))) {
    return true;
  }

  const urlCandidates = [
    extractMediaUrl(msg.attachment),
    typeof msg.url === 'string' ? msg.url.trim() : '',
    typeof msg.mediaUrl === 'string' ? msg.mediaUrl.trim() : '',
    typeof msg.src === 'string' ? msg.src.trim() : '',
  ].filter(Boolean);

  return urlCandidates.some(
    (u) => /^data:application\/pdf[;,]/i.test(u) || DOC_EXT_PATTERN.test(u)
  );
}

/**
 * Persists media data in the bounded in-memory LRU cache and IndexedDB (`VITLife_WhatsApp_Files` / `chatMedia`).
 * Gracefully no-ops in Node.js, SSR, or private browsing modes.
 *
 * @param {string} id
 * @param {string} data
 * @returns {Promise<void>}
 */
export async function storeLocalChatMedia(id, data) {
  if (!id || typeof id !== 'string' || !data || typeof data !== 'string') return;
  if (!isSafeMediaUrl(data)) return;

  setMemoryCache(id, data);

  try {
    const db = await initFileDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(data, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Gracefully ignore storage quota / private mode failures
  }
}

/**
 * Retrieves cached media data from memory cache or IndexedDB (`VITLife_WhatsApp_Files` / `chatMedia`).
 * Returns null in Node.js if not in the memory cache or on storage errors.
 *
 * @param {string} id
 * @returns {Promise<string | null>}
 */
export async function getLocalChatMedia(id) {
  if (!id || typeof id !== 'string') return null;

  const memHit = getMemoryCache(id);
  if (memHit) return memHit;

  try {
    const db = await initFileDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = () => {
          const result = typeof req.result === 'string' ? req.result : null;
          if (result && isSafeMediaUrl(result)) {
            setMemoryCache(id, result);
            resolve(result);
            return;
          }
          resolve(null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

/**
 * Prepares a File or Blob for upload via `/api/relay`.
 * - Animated GIFs: preserved verbatim (never flattened by canvas) + best-effort static JPEG blur thumbnail.
 * - Raster images: compressed to WebP (max 1280px, target ~420 KB) + 16px blur thumbnail.
 * - PDFs & audio: read verbatim as Data URL with strict size validation.
 *
 * @param {File | Blob} file
 * @returns {Promise<{
 *   data: string,
 *   dataUrl: string,
 *   blurThumbnail: string | null,
 *   contentType: string,
 *   fileName: string,
 *   isGif: boolean,
 *   isDocument: boolean,
 *   isAudio: boolean,
 *   originalSize: number,
 *   compressedSize: number,
 *   savedPercent: number,
 *   width?: number,
 *   height?: number
 * }>}
 */
export async function prepareChatAttachment(file) {
  if (!file) {
    throw new Error('No file selected.');
  }

  const rawType = String(file.type || '').toLowerCase();
  const fileName = String(file.name || '').trim() || 'attachment';
  const originalSize = Number(file.size) || 0;

  // 1. Animated GIF — preserve frames verbatim
  if (rawType === 'image/gif' || /\.gif$/i.test(fileName)) {
    if (originalSize > MAX_CHAT_IMAGE_BYTES) {
      throw new Error(
        `GIF is too large (${formatFileSize(originalSize)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_IMAGE_BYTES)}.`
      );
    }
    const rawDataUrl = normalizeDataUrlMime(await readFileAsDataUrl(file, 'image/gif'), 'image/gif');
    const encodedBytes = estimateDataUrlBytes(rawDataUrl);
    if (encodedBytes > MAX_CHAT_IMAGE_BYTES) {
      throw new Error(
        `GIF is too large (${formatFileSize(encodedBytes)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_IMAGE_BYTES)}.`
      );
    }
    const blurThumbnail = await createBlurThumbnailFromDataUrl(rawDataUrl);
    const finalSize = originalSize || encodedBytes;
    return {
      data: rawDataUrl,
      dataUrl: rawDataUrl,
      blurThumbnail,
      contentType: 'image/gif',
      fileName: fileName === 'attachment' ? 'animation.gif' : fileName,
      isGif: true,
      isDocument: false,
      isAudio: false,
      originalSize: finalSize,
      compressedSize: finalSize,
      savedPercent: 0,
    };
  }

  // 2. PDF Document
  if (rawType === 'application/pdf' || /\.pdf$/i.test(fileName)) {
    if (originalSize > MAX_CHAT_PDF_BYTES) {
      throw new Error(
        `PDF is too large (${formatFileSize(originalSize)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_PDF_BYTES)}.`
      );
    }
    const rawDataUrl = normalizeDataUrlMime(
      await readFileAsDataUrl(file, 'application/pdf'),
      'application/pdf'
    );
    const encodedBytes = estimateDataUrlBytes(rawDataUrl);
    if (encodedBytes > MAX_CHAT_PDF_BYTES) {
      throw new Error(
        `PDF is too large (${formatFileSize(encodedBytes)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_PDF_BYTES)}.`
      );
    }
    const finalSize = originalSize || encodedBytes;
    return {
      data: rawDataUrl,
      dataUrl: rawDataUrl,
      blurThumbnail: null,
      contentType: 'application/pdf',
      fileName: fileName === 'attachment' ? 'document.pdf' : fileName,
      isGif: false,
      isDocument: true,
      isAudio: false,
      originalSize: finalSize,
      compressedSize: finalSize,
      savedPercent: 0,
    };
  }

  // 3. Audio clips
  if (rawType.startsWith('audio/') || /\.(?:webm|ogg|mp3|m4a|wav)$/i.test(fileName)) {
    if (originalSize > MAX_CHAT_AUDIO_BYTES) {
      throw new Error(
        `Audio clip is too large (${formatFileSize(originalSize)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_AUDIO_BYTES)}.`
      );
    }
    const contentType = inferAudioMime(file);
    const rawDataUrl = normalizeDataUrlMime(await readFileAsDataUrl(file, contentType), contentType);
    const encodedBytes = estimateDataUrlBytes(rawDataUrl);
    if (encodedBytes > MAX_CHAT_AUDIO_BYTES) {
      throw new Error(
        `Audio clip is too large (${formatFileSize(encodedBytes)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_AUDIO_BYTES)}.`
      );
    }
    const finalSize = originalSize || encodedBytes;
    return {
      data: rawDataUrl,
      dataUrl: rawDataUrl,
      blurThumbnail: null,
      contentType,
      fileName: fileName === 'attachment' ? 'voice-note.webm' : fileName,
      isGif: false,
      isDocument: false,
      isAudio: true,
      originalSize: finalSize,
      compressedSize: finalSize,
      savedPercent: 0,
    };
  }

  // 4. Reject SVGs explicitly (XSS risk)
  if (rawType === 'image/svg+xml' || /\.svg$/i.test(fileName)) {
    throw new Error('SVG files are not supported in chat for security reasons. Please upload PNG, JPG, WebP, or GIF.');
  }

  // 5. Raster images — compress via shared imageCompression helper
  if (isCompressibleImage(file)) {
    const compressed = await compressImageToDataUrl(file, {
      maxDim: 1280,
      quality: 0.8,
      minQuality: 0.45,
      targetBytes: 420_000,
      mimeType: 'image/webp',
    });

    if (compressed.compressedSize > MAX_CHAT_IMAGE_BYTES) {
      throw new Error(
        `Compressed image is still too large (${formatFileSize(compressed.compressedSize)}). Maximum allowed size is ${formatFileSize(MAX_CHAT_IMAGE_BYTES)}.`
      );
    }

    const blurThumbnail = await createBlurThumbnailFromDataUrl(compressed.dataUrl);
    const baseName = fileName === 'attachment' ? 'image' : fileName.replace(/\.[^/.]+$/, '');
    const ext = compressed.mimeType === 'image/webp' ? '.webp' : compressed.mimeType === 'image/png' ? '.png' : '.jpg';
    const nextFileName = fileName === 'attachment' ? `${baseName}${ext}` : fileName;

    return {
      data: compressed.dataUrl,
      dataUrl: compressed.dataUrl,
      blurThumbnail,
      contentType: compressed.mimeType,
      fileName: nextFileName,
      isGif: false,
      isDocument: false,
      isAudio: false,
      originalSize: compressed.originalSize,
      compressedSize: compressed.compressedSize,
      savedPercent: computeCompressionPercent(compressed.originalSize, compressed.compressedSize),
      width: compressed.width,
      height: compressed.height,
    };
  }

  throw new Error('Unsupported file type. Share an image (JPG, PNG, WebP, GIF), PDF document, or audio clip.');
}

/**
 * Uploads a prepared attachment (or prepares a File first) to POST /api/relay.
 * Throws a clean Error on failure — never returns raw multi-MB base64 for WS/Pusher fallback.
 *
 * @param {{
 *   file?: File | Blob,
 *   prepared?: object,
 *   channel?: string,
 *   token?: string,
 *   id?: string,
 *   fetchImpl?: typeof fetch
 * }} params
 */
export async function uploadChatMedia({
  file,
  prepared,
  channel = 'general',
  token,
  id,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch implementation is unavailable in this environment.');
  }

  const asset = prepared || (await prepareChatAttachment(file));
  const payloadData = asset?.data || asset?.dataUrl;
  if (!payloadData || typeof payloadData !== 'string') {
    throw new Error('Prepared media payload is missing.');
  }

  const rawId = typeof id === 'string' && id.trim() ? id.trim().replace(/^relay:\/\//i, '') : generateRelayId();
  if (!SAFE_RELAY_ID_PATTERN.test(rawId)) {
    throw new Error('Invalid media identifier.');
  }

  const authToken = token !== undefined ? token : readStoredToken();
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const body = {
    id: rawId,
    data: payloadData,
    contentType: asset.contentType || inferMimeFromDataUrl(payloadData) || 'application/octet-stream',
    blurThumbnail: asset.blurThumbnail || null,
    channel,
    fileName: asset.fileName || 'attachment',
  };

  let res;
  try {
    res = await fetchImpl('/api/relay', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(
      err instanceof Error && err.message
        ? `Network error while uploading media: ${err.message}`
        : 'Network error while uploading media. Please retry.',
      { cause: err }
    );
  }

  const json = await parseJsonSafe(res);
  if (!res.ok || !json || json.success === false) {
    throw new Error(buildHttpErrorMessage(res.status, json));
  }

  const finalId = String(json.id || json.mediaId || rawId).replace(/^relay:\/\//i, '');
  const candidateRemote =
    (typeof json.remoteUrl === 'string' && /^https?:\/\//i.test(json.remoteUrl) && json.remoteUrl) ||
    (typeof json.url === 'string' && /^https?:\/\//i.test(json.url) && json.url) ||
    null;

  if (!candidateRemote) {
    await storeLocalChatMedia(finalId, payloadData);
  }

  const origSize = Number(asset.originalSize) || estimateDataUrlBytes(payloadData);
  const compSize = Number(asset.compressedSize) || estimateDataUrlBytes(payloadData);

  return {
    id: finalId,
    attachmentUrl: `relay://${finalId}`,
    mediaUrl: json.mediaUrl || `/api/chat/media/${finalId}`,
    remoteUrl: candidateRemote,
    blurThumbnail: json.blurThumbnail || asset.blurThumbnail || null,
    contentType: json.contentType || body.contentType,
    fileName: json.fileName || body.fileName,
    isGif: Boolean(asset.isGif || body.contentType === 'image/gif'),
    isDocument: Boolean(asset.isDocument || body.contentType === 'application/pdf'),
    originalSize: origSize,
    compressedSize: compSize,
    savedPercent: Number.isFinite(asset.savedPercent)
      ? asset.savedPercent
      : computeCompressionPercent(origSize, compSize),
    storage: json.storage || 'mongodb',
  };
}

/**
 * Resolves a chat media source (`relay://`, `/api/chat/media/`, `/uploads/`, `https://`, `http://`, `data:`, `blob:`)
 * into a safe renderable URL with local cache lookup and in-flight request deduplication.
 *
 * @param {string} src
 * @param {{ token?: string, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<{
 *   status: 'ok' | 'expired' | 'error',
 *   src?: string,
 *   contentType?: string | null,
 *   fileName?: string | null,
 *   storage?: string,
 *   blurThumbnail?: string | null,
 *   error?: string
 * }>}
 */
export async function resolveChatMediaSrc(src, { token, forceRefresh = false, fetchImpl = globalThis.fetch } = {}) {
  if (typeof src !== 'string' || !src.trim()) {
    return { status: 'error', error: 'Missing media source.' };
  }

  const trimmed = src.trim();
  if (!isSafeMediaUrl(trimmed)) {
    return { status: 'error', error: 'Blocked unsafe or unsupported media URL.' };
  }

  if (!trimmed.startsWith('relay://')) {
    return {
      status: 'ok',
      src: trimmed,
      contentType: inferMimeFromDataUrl(trimmed),
      fileName: null,
      storage: trimmed.startsWith('data:') ? 'inline' : trimmed.startsWith('blob:') ? 'blob' : 'remote',
    };
  }

  const id = trimmed.slice('relay://'.length).trim();
  if (!SAFE_RELAY_ID_PATTERN.test(id)) {
    return { status: 'error', error: 'Invalid media reference.' };
  }

  if (!forceRefresh) {
    const cached = await getLocalChatMedia(id);
    if (cached && isSafeMediaUrl(cached)) {
      return {
        status: 'ok',
        src: cached,
        contentType: inferMimeFromDataUrl(cached),
        fileName: null,
        storage: 'local-cache',
      };
    }
  } else {
    mediaMemoryCache.delete(id);
  }

  if (typeof fetchImpl !== 'function') {
    return { status: 'error', error: 'Fetch implementation is unavailable.' };
  }

  // Deduplicate simultaneous requests only when using default global fetch and not forcing refresh
  const useDedup = fetchImpl === globalThis.fetch && !forceRefresh;
  if (useDedup && inFlightResolutions.has(id)) {
    return inFlightResolutions.get(id);
  }

  const runFetch = async () => {
    const authToken = token !== undefined ? token : readStoredToken();
    const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};

    let res;
    try {
      res = await fetchImpl(`/api/relay/${encodeURIComponent(id)}`, { headers });
    } catch (err) {
      return {
        status: 'error',
        error:
          err instanceof Error && err.message
            ? `Unable to load media: ${err.message}`
            : 'Network error while loading media.',
      };
    }

    if (res.status === 404) {
      return { status: 'expired' };
    }

    const json = await parseJsonSafe(res);
    if (!res.ok) {
      return { status: 'error', error: buildHttpErrorMessage(res.status, json) };
    }

    if (!json || json.success === false) {
      return { status: 'error', error: buildHttpErrorMessage(res.status, json) };
    }

    const resolvedSrc =
      (typeof json.data === 'string' && json.data.trim()) ||
      (typeof json.url === 'string' && json.url.trim()) ||
      '';

    if (!resolvedSrc || !isSafeMediaUrl(resolvedSrc)) {
      return { status: 'error', error: 'Media payload is empty or unsafe.' };
    }

    const signed = isExpiringSignedUrl(resolvedSrc, json);
    if (signed) {
      const ttlMs = Math.min(Math.max(60, Number(json.expiresIn) || 3600) * 750, 45 * 60 * 1000);
      setMemoryCache(id, resolvedSrc, ttlMs);
    } else {
      await storeLocalChatMedia(id, resolvedSrc);
    }

    return {
      status: 'ok',
      src: resolvedSrc,
      signed,
      expiresIn: signed ? (Number(json.expiresIn) || null) : null,
      contentType: json.contentType || inferMimeFromDataUrl(resolvedSrc),
      fileName: json.fileName || null,
      storage: json.storage || 'mongodb',
      blurThumbnail: json.blurThumbnail || null,
    };
  };

  const promise = runFetch();
  if (useDedup) {
    inFlightResolutions.set(id, promise);
    promise.finally(() => {
      inFlightResolutions.delete(id);
    });
  }

  return promise;
}

/**
 * Converts a safe data URL (e.g. PDF or image) into a Blob Object URL for opening in a new tab.
 * Returns null if the input is unsafe, malformed, or the runtime lacks URL.createObjectURL.
 *
 * @param {string} dataUrl
 * @returns {string | null}
 */
export function dataUrlToObjectUrl(dataUrl) {
  if (
    typeof dataUrl !== 'string' ||
    !SAFE_DATA_URL_PATTERN.test(dataUrl.trim()) ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  try {
    const trimmed = dataUrl.trim();
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return null;

    const meta = trimmed.slice(5, commaIdx);
    const body = trimmed.slice(commaIdx + 1);
    const mimeMatch = meta.match(/^([^;]+)/i);
    const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'application/octet-stream';
    const isBase64 = /;base64/i.test(meta);

    let bytes;
    if (isBase64) {
      let binary;
      if (typeof atob === 'function') {
        binary = atob(body.replace(/\s+/g, ''));
      } else if (typeof globalThis.Buffer !== 'undefined') {
        const buf = globalThis.Buffer.from(body, 'base64');
        bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } else {
        return null;
      }

      if (!bytes) {
        bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
      }
    } else {
      const decoded = decodeURIComponent(body);
      if (typeof TextEncoder !== 'undefined') {
        bytes = new TextEncoder().encode(decoded);
      } else {
        bytes = new Uint8Array(decoded.length);
        for (let i = 0; i < decoded.length; i += 1) {
          bytes[i] = decoded.charCodeAt(i);
        }
      }
    }

    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
