/**
 * Persistent Chat Media Storage Service
 *
 * Implements tiered storage for VIT Life chat attachments (images, animated GIFs,
 * voice notes, and PDFs):
 *   1a. Supabase Storage private bucket (`chat-media`) + Postgres metadata (preferred)
 *   1b. Cloudinary offload (optional) with metadata persisted in MongoDB `chat_media`
 *   2. MongoDB Atlas `chat_media` collection storing canonical base64 data URIs
 *   3. Redis hot cache for payloads <= 512 KB (7-day TTL, best-effort)
 *   4. Bounded in-memory LRU+TTL cache (250 entries, 30 min TTL)
 *   5. Private local disk fallback ONLY when MongoDB is unavailable and !isVercel
 *
 * All exported helpers preserve immutability and reuse server/securityUtils.js.
 */

import fs from 'node:fs';
import {
  validateMagicBytes,
  createBoundedLruMap,
  getVerifiedMediaMeta
} from '../securityUtils.js';

export const MAX_MEDIA_BINARY_BYTES = 3.5 * 1024 * 1024;
export const MAX_MEDIA_DATA_URL_LENGTH = 5 * 1024 * 1024;
export const REDIS_CACHE_MAX_BYTES = 512 * 1024;

const REDIS_TTL_SECONDS = 604800; // 7 days
const COLLECTION_NAME = 'chat_media';
const CLOUDINARY_FOLDER = 'vitlife_chat_media';
const LRU_MAX_ENTRIES = 250;
const LRU_TTL_MS = 30 * 60 * 1000;
const MAX_BLUR_THUMBNAIL_LENGTH = 50000;
const MAX_FILENAME_LENGTH = 120;
const MAX_CHANNEL_LENGTH = 100;

const VALID_MEDIA_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;
const MIME_TOKEN_REGEX = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/;
const BASE64_BODY_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;
const HEADER_UNSAFE_REGEX = /[\u0000-\u001f\u007f"\\/;]/g;
const LEADING_MARKUP_REGEX = /^\s*(?:<!doctype|<html|<script|<svg|<iframe|<object|<embed)/i;

const createImmutableSet = (values) => {
  const set = new Set(values);
  const blockMutation = () => {
    throw new TypeError('ALLOWED_MEDIA_TYPES is immutable.');
  };
  Object.defineProperties(set, {
    add: { value: blockMutation, writable: false, configurable: false },
    delete: { value: blockMutation, writable: false, configurable: false },
    clear: { value: blockMutation, writable: false, configurable: false }
  });
  return Object.freeze(set);
};

export const ALLOWED_MEDIA_TYPES = createImmutableSet([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'application/pdf'
]);

const MIME_ALIASES = Object.freeze({
  'image/jpg': 'image/jpeg',
  'audio/mp3': 'audio/mpeg'
});

const MIME_TO_DEFAULT_EXT = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.mp4',
  'audio/mpeg': '.mp3',
  'application/pdf': '.pdf'
});

/**
 * Creates a typed Error carrying an HTTP statusCode.
 *
 * @param {string} message
 * @param {number} statusCode
 * @returns {Error & { statusCode: number }}
 */
function createMediaError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Validates that a media ID strictly matches /^[a-zA-Z0-9_-]{1,100}$/.
 *
 * @param {unknown} id
 * @returns {string | null}
 */
function normalizeMediaId(id) {
  if (typeof id !== 'string') return null;
  const trimmed = id.trim();
  return VALID_MEDIA_ID_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Normalizes email addresses for case-insensitive ownership comparisons.
 *
 * @param {unknown} email
 * @returns {string}
 */
function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

/**
 * Normalizes a MIME string by stripping parameters (e.g. `;codecs=opus`) and mapping aliases.
 *
 * @param {unknown} rawMime
 * @returns {string}
 */
function normalizeMimeType(rawMime) {
  if (typeof rawMime !== 'string') return '';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  return MIME_ALIASES[base] || base;
}

/**
 * Sanitizes an optional original filename so it cannot inject path segments or HTTP headers.
 *
 * @param {unknown} rawName
 * @returns {string | null}
 */
function sanitizeFileName(rawName) {
  if (typeof rawName !== 'string') return null;
  const stripped = rawName
    .replace(/\\/g, '/')
    .split('/')
    .pop() || '';
  const cleaned = stripped.replace(HEADER_UNSAFE_REGEX, '_').trim().slice(0, MAX_FILENAME_LENGTH);
  return cleaned || null;
}

/**
 * Sanitizes an optional blur-up thumbnail data URI.
 *
 * @param {unknown} rawThumb
 * @returns {string | null}
 */
function sanitizeBlurThumbnail(rawThumb) {
  if (typeof rawThumb !== 'string') return null;
  const trimmed = rawThumb.trim();
  if (!trimmed || trimmed.length > MAX_BLUR_THUMBNAIL_LENGTH) return null;
  const lower = trimmed.toLowerCase();
  if (!lower.startsWith('data:image/') || lower.startsWith('data:image/svg')) return null;
  const parsed = parseDataUrl(trimmed);
  if (!parsed || !parsed.mime.startsWith('image/') || parsed.mime === 'image/svg+xml') return null;
  return trimmed;
}

/**
 * Returns a safe, trimmed channel identifier or null.
 *
 * @param {unknown} rawChannel
 * @returns {string | null}
 */
function normalizeChannel(rawChannel) {
  if (typeof rawChannel !== 'string') return null;
  const cleaned = rawChannel.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_CHANNEL_LENGTH);
  return cleaned || null;
}

/**
 * Parses a base64 data URI in linear time without backtracking regexes.
 *
 * @param {unknown} dataUrl
 * @returns {{ mime: string, contentType: string, base64: string, buffer: Buffer } | null}
 */
export function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:') || trimmed.length > MAX_MEDIA_DATA_URL_LENGTH) return null;

  const commaIdx = trimmed.indexOf(',');
  if (commaIdx === -1) return null;

  const header = trimmed.slice(5, commaIdx);
  const parts = header.split(';').map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  if (parts[parts.length - 1].toLowerCase() !== 'base64') return null;

  const mime = normalizeMimeType(parts[0]);
  if (!MIME_TOKEN_REGEX.test(mime)) return null;

  const rawBase64 = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!rawBase64 || rawBase64.length % 4 === 1 || !BASE64_BODY_REGEX.test(rawBase64)) {
    return null;
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) return null;

  return {
    mime,
    contentType: mime,
    base64: buffer.toString('base64'),
    buffer
  };
}

/**
 * Enforces read access control on stored chat media.
 * Admins may inspect all media; channel-scoped media delegates to `canAccessChannel`;
 * unscoped media is strictly restricted to its owner.
 *
 * @param {Record<string, any> | null | undefined} item
 * @param {Record<string, any> | null | undefined} user
 * @param {((user: any, channel: string) => boolean) | undefined} canAccessChannel
 * @returns {boolean}
 */
export function authorizeMediaAccess(item, user, canAccessChannel) {
  if (!item || !user || typeof item !== 'object') return false;
  if (user.role === 'admin') return true;

  const channel = normalizeChannel(item.channel);
  if (channel) {
    if (typeof canAccessChannel !== 'function') return false;
    return Boolean(canAccessChannel(user, channel));
  }

  const ownerEmail = normalizeEmail(item.ownerEmail);
  const requesterEmail = normalizeEmail(user.email);
  return Boolean(ownerEmail && requesterEmail && ownerEmail === requesterEmail);
}

/**
 * Creates MongoDB indexes required by the `chat_media` collection.
 *
 * @param {any} database - Connected MongoDB Db instance
 * @returns {Promise<boolean>}
 */
export async function ensureChatMediaIndexes(database) {
  if (!database || typeof database.collection !== 'function') {
    return false;
  }
  const collection = database.collection(COLLECTION_NAME);
  await collection.createIndex({ mediaId: 1 }, { unique: true, name: 'idx_chat_media_mediaId_unique' });
  await collection.createIndex({ channel: 1, createdAt: -1 }, { name: 'idx_chat_media_channel_createdAt' });
  await collection.createIndex({ ownerEmail: 1 }, { name: 'idx_chat_media_ownerEmail' });
  return true;
}

/**
 * Returns an immutable shallow clone of a normalized media record so callers
 * can never mutate cached entries.
 *
 * @param {Record<string, any>} record
 * @param {string} [fallbackId]
 * @returns {Record<string, any>}
 */
function cloneMediaRecord(record, fallbackId = '') {
  const mediaId = record.mediaId || record.id || fallbackId;
  const storage = record.storage || (record.objectPath ? 'supabase' : (record.url ? 'cloudinary' : 'legacy'));
  const cloned = {
    mediaId,
    channel: normalizeChannel(record.channel),
    ownerEmail: normalizeEmail(record.ownerEmail),
    contentType: normalizeMimeType(record.contentType) || 'application/octet-stream',
    fileName: sanitizeFileName(record.fileName),
    sizeBytes: Number.isFinite(Number(record.sizeBytes)) ? Math.max(0, Math.floor(Number(record.sizeBytes))) : 0,
    storage,
    bucket: typeof record.bucket === 'string' && record.bucket.trim() ? record.bucket.trim() : null,
    objectPath: typeof record.objectPath === 'string' && record.objectPath.trim() ? record.objectPath.trim() : null,
    url: typeof record.url === 'string' && record.url.trim() ? record.url.trim() : null,
    blurThumbnail: typeof record.blurThumbnail === 'string' ? record.blurThumbnail : null,
    encrypted: Boolean(record.encrypted),
    createdAt: typeof record.createdAt === 'string'
      ? record.createdAt
      : (Number.isFinite(record.timestamp) ? new Date(record.timestamp).toISOString() : new Date().toISOString())
  };
  if (typeof record.data === 'string' && record.data.length > 0) {
    cloned.data = record.data;
  }
  if (Number.isFinite(record.timestamp)) {
    cloned.timestamp = record.timestamp;
  }
  return cloned;
}

/**
 * Resolves binary payload and canonical allowlisted MIME type, enforcing
 * magic-byte validation for images and PDFs.
 */
function resolveValidatedMedia({ data, buffer, contentType }) {
  let rawBuffer = null;
  let dataUrlMime = '';

  if (buffer !== undefined && buffer !== null) {
    if (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array)) {
      throw createMediaError('Media buffer must be a Buffer or Uint8Array.', 400);
    }
    rawBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (rawBuffer.length === 0) {
      throw createMediaError('Empty media payload is not allowed.', 400);
    }
  } else if (data !== undefined && data !== null) {
    if (typeof data !== 'string') {
      throw createMediaError('Media data must be a base64 data URI string.', 400);
    }
    if (data.length > MAX_MEDIA_DATA_URL_LENGTH) {
      throw createMediaError('Media payload exceeds maximum allowed size.', 413);
    }
    const parsed = parseDataUrl(data);
    if (!parsed) {
      throw createMediaError('Invalid base64 data URI format.', 400);
    }
    rawBuffer = parsed.buffer;
    dataUrlMime = parsed.mime;
  } else {
    throw createMediaError('Missing media data or buffer.', 400);
  }

  if (rawBuffer.length > MAX_MEDIA_BINARY_BYTES) {
    throw createMediaError('Media binary exceeds maximum allowed size (3.5 MB).', 413);
  }

  const declaredMime = normalizeMimeType(contentType);
  if (declaredMime && !ALLOWED_MEDIA_TYPES.has(declaredMime)) {
    throw createMediaError(`Unsupported media type: ${declaredMime}`, 400);
  }
  if (dataUrlMime && !ALLOWED_MEDIA_TYPES.has(dataUrlMime)) {
    throw createMediaError(`Unsupported data URI media type: ${dataUrlMime}`, 400);
  }

  const declaredFamily = declaredMime ? declaredMime.split('/')[0] : '';
  const dataFamily = dataUrlMime ? dataUrlMime.split('/')[0] : '';
  if (
    declaredMime &&
    dataUrlMime &&
    (declaredFamily !== dataFamily ||
      (declaredMime === 'application/pdf') !== (dataUrlMime === 'application/pdf'))
  ) {
    throw createMediaError('Declared contentType conflicts with data URI MIME type.', 400);
  }

  const effectiveDeclared = dataUrlMime || declaredMime;

  if (effectiveDeclared.startsWith('audio/')) {
    const headSample = rawBuffer.subarray(0, 64).toString('utf8');
    if (LEADING_MARKUP_REGEX.test(headSample)) {
      throw createMediaError('Invalid or spoofed audio payload.', 400);
    }
    return {
      buffer: rawBuffer,
      contentType: effectiveDeclared,
      dataUrl: `data:${effectiveDeclared};base64,${rawBuffer.toString('base64')}`
    };
  }

  const magic = validateMagicBytes(rawBuffer, ['jpeg', 'png', 'webp', 'gif', 'pdf']);
  if (!magic.valid) {
    throw createMediaError('Invalid or spoofed media payload.', 400);
  }

  const verifiedMeta = getVerifiedMediaMeta(magic.detectedType);
  if (!verifiedMeta || !ALLOWED_MEDIA_TYPES.has(verifiedMeta.mime)) {
    throw createMediaError('Unsupported or unrecognized media signature.', 400);
  }

  if (
    effectiveDeclared &&
    (effectiveDeclared === 'application/pdf') !== (verifiedMeta.mime === 'application/pdf')
  ) {
    throw createMediaError('Declared media type does not match binary signature.', 400);
  }

  return {
    buffer: rawBuffer,
    contentType: verifiedMeta.mime,
    dataUrl: `data:${verifiedMeta.mime};base64,${rawBuffer.toString('base64')}`
  };
}

/**
 * Safely parses a JSON string or passes through a plain object from Redis.
 */
function parseJsonSafely(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Maps canonical MIME type to Cloudinary upload resource type and options.
 */
function getCloudinaryUploadSpec(cleanId, canonicalMime) {
  if (canonicalMime === 'application/pdf') {
    return {
      resourceType: 'raw',
      extraOptions: { public_id: `${cleanId}.pdf`, resource_type: 'raw' }
    };
  }
  if (canonicalMime.startsWith('audio/')) {
    return { resourceType: 'video', extraOptions: {} };
  }
  return { resourceType: 'image', extraOptions: {} };
}

/**
 * Creates a tiered persistent chat media store using dependency injection.
 *
 * @param {object} deps
 * @param {() => any} [deps.getDb]
 * @param {() => Promise<any>} [deps.ensureDbReady]
 * @param {() => any} [deps.getRedis]
 * @param {object | null} [deps.supabaseAdapter]
 * @param {object | null} [deps.chatEncryption]
 * @param {boolean | (() => boolean)} [deps.isCloudinaryConfigured]
 * @param {((buffer: Buffer, folder: string, resourceType: string, extraOptions?: object) => Promise<any>) | null} [deps.uploadToCloudinary]
 * @param {string | null} [deps.relayStorageDir]
 * @param {((baseDir: string, fileName: string) => string) | null} [deps.safePath]
 * @param {boolean} [deps.isVercel]
 * @param {Console} [deps.logger]
 */
export function createChatMediaStore({
  getDb = () => null,
  ensureDbReady = async () => {},
  getRedis = () => null,
  supabaseAdapter = null,
  chatEncryption = null,
  isCloudinaryConfigured = false,
  uploadToCloudinary = null,
  relayStorageDir = null,
  safePath = null,
  isVercel = process.env.VERCEL === '1',
  logger = console
} = {}) {
  const lruCache = createBoundedLruMap(LRU_MAX_ENTRIES, LRU_TTL_MS);
  const signedUrlCache = createBoundedLruMap(LRU_MAX_ENTRIES, LRU_TTL_MS);

  const encryptionEnabled = () => Boolean(
    chatEncryption &&
    typeof chatEncryption.isEnabled === 'function' &&
    chatEncryption.isEnabled()
  );

  const resolveDb = async () => {
    if (typeof ensureDbReady === 'function') {
      try {
        await ensureDbReady();
      } catch (err) {
        logger?.warn?.('ChatMediaStore ensureDbReady warning:', err?.message || err);
      }
    }
    if (typeof getDb !== 'function') return null;
    const database = getDb();
    if (!database || typeof database.collection !== 'function') return null;
    return database;
  };

  const resolveRedis = () => {
    if (typeof getRedis !== 'function') return null;
    const client = getRedis();
    return client && typeof client === 'object' ? client : null;
  };

  const supabaseEnabled = () => Boolean(
    supabaseAdapter &&
    typeof supabaseAdapter.isConfigured === 'function' &&
    supabaseAdapter.isConfigured()
  );

  const cloudinaryEnabled = () => {
    const configured = typeof isCloudinaryConfigured === 'function'
      ? Boolean(isCloudinaryConfigured())
      : Boolean(isCloudinaryConfigured);
    return configured && typeof uploadToCloudinary === 'function';
  };

  const assertNoOwnershipConflict = async (cleanId, ownerEmail, database, redis) => {
    const existingMem = lruCache.get(cleanId);
    if (existingMem) {
      const memOwner = normalizeEmail(existingMem.ownerEmail);
      if (memOwner && memOwner !== ownerEmail) {
        throw createMediaError('Media id conflict: owned by another user.', 409);
      }
      if (memOwner && memOwner === ownerEmail) return;
    }

    if (redis && typeof redis.get === 'function') {
      try {
        const existingRedis = parseJsonSafely(await redis.get(`relay:${cleanId}`));
        const redisOwner = normalizeEmail(existingRedis?.ownerEmail);
        if (redisOwner && redisOwner !== ownerEmail) {
          throw createMediaError('Media id conflict: owned by another user.', 409);
        }
      } catch (err) {
        if (err?.statusCode === 409) throw err;
        logger?.warn?.('ChatMediaStore Redis conflict-check warning:', err?.message || err);
      }
    }

    if (database) {
      const existingDoc = await database
        .collection(COLLECTION_NAME)
        .findOne({ mediaId: cleanId }, { projection: { mediaId: 1, ownerEmail: 1 } });
      const dbOwner = normalizeEmail(existingDoc?.ownerEmail);
      if (dbOwner && dbOwner !== ownerEmail) {
        throw createMediaError('Media id conflict: owned by another user.', 409);
      }
    }
  };

  const writeDiskFallback = (cleanId, serialized) => {
    if (isVercel || !relayStorageDir || typeof safePath !== 'function') return false;
    try {
      if (!fs.existsSync(relayStorageDir)) {
        fs.mkdirSync(relayStorageDir, { recursive: true });
      }
      const diskPath = safePath(relayStorageDir, `${cleanId}.json`);
      fs.writeFileSync(diskPath, serialized, 'utf8');
      return true;
    } catch (err) {
      logger?.warn?.('ChatMediaStore disk fallback warning:', err?.message || err);
      return false;
    }
  };

  const readDiskFallback = (cleanId) => {
    if (!relayStorageDir || typeof safePath !== 'function') return null;
    try {
      const diskPath = safePath(relayStorageDir, `${cleanId}.json`);
      if (!fs.existsSync(diskPath)) return null;
      const raw = fs.readFileSync(diskPath, 'utf8');
      return parseJsonSafely(raw);
    } catch (err) {
      logger?.warn?.('ChatMediaStore disk read warning:', err?.message || err);
      return null;
    }
  };

  /**
   * Validates and persists chat media across tiered storage.
   */
  async function storeMedia({
    id,
    data,
    buffer,
    contentType,
    blurThumbnail,
    channel,
    ownerEmail,
    fileName
  } = {}) {
    const cleanId = normalizeMediaId(id);
    if (!cleanId) {
      throw createMediaError('Invalid media id. Must match /^[a-zA-Z0-9_-]{1,100}$/.', 400);
    }

    const normalizedOwner = normalizeEmail(ownerEmail);
    if (!normalizedOwner) {
      throw createMediaError('Authenticated ownerEmail is required.', 400);
    }

    const validated = resolveValidatedMedia({ data, buffer, contentType });
    const safeChannel = normalizeChannel(channel);
    const safeBlurThumbnail = sanitizeBlurThumbnail(blurThumbnail);
    const defaultExt = MIME_TO_DEFAULT_EXT[validated.contentType] || '';
    const safeFileName = sanitizeFileName(fileName) || (defaultExt ? `${cleanId}${defaultExt}` : cleanId);
    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();

    const database = await resolveDb();
    const redis = resolveRedis();

    await assertNoOwnershipConflict(cleanId, normalizedOwner, database, redis);

    let storage = '';
    let remoteUrl = null;
    let bucket = null;
    let objectPath = null;
    let encryptedAtRest = false;
    let persisted = false;

    const shouldEncrypt = encryptionEnabled();
    const storedBlurThumbnail = (shouldEncrypt && safeBlurThumbnail && typeof chatEncryption.encryptText === 'function')
      ? chatEncryption.encryptText(safeBlurThumbnail, {
          purpose: `chat-media:${cleanId}`,
          aad: `${cleanId}|thumb`
        })
      : safeBlurThumbnail;
    const storedDataUrl = (shouldEncrypt && typeof chatEncryption.encryptText === 'function')
      ? chatEncryption.encryptText(validated.dataUrl, {
          purpose: `chat-media:${cleanId}`,
          aad: `${cleanId}|${validated.contentType}`
        })
      : validated.dataUrl;

    // Tier 1a: Primary Supabase Storage private bucket + Postgres metadata (AES-256-GCM encrypted at rest)
    if (supabaseEnabled() && typeof supabaseAdapter.uploadObject === 'function') {
      try {
        const uploadBuffer = (shouldEncrypt && typeof chatEncryption.encryptBuffer === 'function')
          ? chatEncryption.encryptBuffer(validated.buffer, {
              mediaId: cleanId,
              channel: safeChannel,
              contentType: validated.contentType
            })
          : validated.buffer;
        const sbRes = await supabaseAdapter.uploadObject({
          mediaId: cleanId,
          buffer: uploadBuffer,
          contentType: validated.contentType,
          storageContentType: shouldEncrypt ? 'application/octet-stream' : validated.contentType,
          encrypted: shouldEncrypt,
          channel: safeChannel,
          ownerEmail: normalizedOwner,
          fileName: safeFileName,
          blurThumbnail: storedBlurThumbnail,
          createdAt
        });
        if (!sbRes?.objectPath) {
          throw new Error('Supabase upload returned empty objectPath.');
        }
        storage = 'supabase';
        bucket = sbRes.bucket || supabaseAdapter.bucket || 'chat-media';
        objectPath = sbRes.objectPath;
        encryptedAtRest = shouldEncrypt;
        persisted = true;
      } catch (sbErr) {
        logger?.warn?.('ChatMediaStore Supabase upload failed, falling back:', sbErr?.message || sbErr);
        storage = '';
        bucket = null;
        objectPath = null;
        encryptedAtRest = false;
        persisted = false;
      }

      if (persisted && database) {
        try {
          // Lightweight encrypted metadata only — never store raw base64 bytes in MongoDB Atlas
          const supabaseMetaDoc = {
            mediaId: cleanId,
            channel: safeChannel,
            ownerEmail: normalizedOwner,
            contentType: validated.contentType,
            fileName: safeFileName,
            sizeBytes: validated.buffer.length,
            storage: 'supabase',
            bucket,
            objectPath,
            url: null,
            blurThumbnail: storedBlurThumbnail,
            encrypted: encryptedAtRest,
            createdAt
          };
          await database
            .collection(COLLECTION_NAME)
            .updateOne({ mediaId: cleanId }, { $set: supabaseMetaDoc }, { upsert: true });
        } catch (dbErr) {
          logger?.warn?.('ChatMediaStore MongoDB metadata persist failed after Supabase upload:', dbErr?.message || dbErr);
        }
      }
    }

    // Tier 1b: Optional Cloudinary offload
    if (!persisted && cloudinaryEnabled()) {
      const { resourceType, extraOptions } = getCloudinaryUploadSpec(cleanId, validated.contentType);
      try {
        const uploadRes = await uploadToCloudinary(
          validated.buffer,
          CLOUDINARY_FOLDER,
          resourceType,
          extraOptions
        );
        const secureUrl = typeof uploadRes === 'string'
          ? uploadRes.trim()
          : (typeof uploadRes?.secure_url === 'string' ? uploadRes.secure_url.trim() : '');
        if (!secureUrl) {
          throw new Error('Cloudinary upload returned empty URL.');
        }
        remoteUrl = secureUrl;
        storage = 'cloudinary';
        persisted = true;
      } catch (cloudErr) {
        logger?.warn?.('ChatMediaStore Cloudinary upload failed, falling back to MongoDB:', cloudErr?.message || cloudErr);
        remoteUrl = null;
        storage = '';
        persisted = false;
      }

      if (persisted && database) {
        try {
          const cloudinaryDoc = {
            mediaId: cleanId,
            channel: safeChannel,
            ownerEmail: normalizedOwner,
            contentType: validated.contentType,
            fileName: safeFileName,
            sizeBytes: validated.buffer.length,
            storage: 'cloudinary',
            url: remoteUrl,
            blurThumbnail: storedBlurThumbnail,
            encrypted: false,
            createdAt
          };
          await database
            .collection(COLLECTION_NAME)
            .updateOne({ mediaId: cleanId }, { $set: cloudinaryDoc }, { upsert: true });
        } catch (dbErr) {
          logger?.warn?.('ChatMediaStore MongoDB metadata persist failed after Cloudinary upload:', dbErr?.message || dbErr);
        }
      }
    }

    // Tier 2: Primary MongoDB `chat_media` persistence (encrypted at rest when chatEncryption enabled)
    if (!persisted && database) {
      try {
        const mongoDoc = {
          mediaId: cleanId,
          channel: safeChannel,
          ownerEmail: normalizedOwner,
          contentType: validated.contentType,
          fileName: safeFileName,
          sizeBytes: validated.buffer.length,
          storage: 'mongodb',
          url: null,
          data: storedDataUrl,
          blurThumbnail: storedBlurThumbnail,
          encrypted: shouldEncrypt,
          createdAt
        };
        await database
          .collection(COLLECTION_NAME)
          .updateOne({ mediaId: cleanId }, { $set: mongoDoc }, { upsert: true });
        storage = 'mongodb';
        encryptedAtRest = shouldEncrypt;
        persisted = true;
      } catch (dbErr) {
        logger?.warn?.('ChatMediaStore MongoDB persist failed:', dbErr?.message || dbErr);
      }
    }

    // Determine disk fallback record before caching
    const effectiveStorage = storage || (isVercel ? 'redis' : 'disk');
    const omitInlineData = effectiveStorage === 'cloudinary' || effectiveStorage === 'supabase';
    const cacheEncrypted = effectiveStorage === 'cloudinary' ? false : (encryptedAtRest || shouldEncrypt);
    const cacheRecord = cloneMediaRecord({
      mediaId: cleanId,
      channel: safeChannel,
      ownerEmail: normalizedOwner,
      contentType: validated.contentType,
      fileName: safeFileName,
      sizeBytes: validated.buffer.length,
      storage: effectiveStorage,
      bucket,
      objectPath,
      url: remoteUrl,
      ...(omitInlineData ? {} : { data: storedDataUrl }),
      blurThumbnail: storedBlurThumbnail,
      encrypted: cacheEncrypted,
      createdAt,
      timestamp: nowMs
    }, cleanId);

    const serialized = JSON.stringify(cacheRecord);

    // Local disk fallback ONLY when MongoDB is unavailable and !isVercel
    let diskSaved = false;
    if (!persisted && !isVercel) {
      diskSaved = writeDiskFallback(cleanId, serialized);
      if (diskSaved) {
        storage = 'disk';
        persisted = true;
      }
    }

    // Tier 3: Redis hot cache (<= 512 KB, best-effort)
    const cacheStorage = storage || 'redis';
    const recordToCache = cacheStorage === cacheRecord.storage
      ? cacheRecord
      : cloneMediaRecord({ ...cacheRecord, storage: cacheStorage }, cleanId);
    const cachePayload = cacheStorage === cacheRecord.storage
      ? serialized
      : JSON.stringify(recordToCache);

    let redisSaved = false;
    if (redis && typeof redis.setex === 'function' && Buffer.byteLength(cachePayload, 'utf8') <= REDIS_CACHE_MAX_BYTES) {
      try {
        await redis.setex(`relay:${cleanId}`, REDIS_TTL_SECONDS, cachePayload);
        redisSaved = true;
      } catch (redisErr) {
        logger?.warn?.('ChatMediaStore Redis cache warning:', redisErr?.message || redisErr);
      }
    }

    if (!persisted) {
      if (redisSaved) {
        storage = 'redis';
        persisted = true;
      } else {
        throw createMediaError('Persistent chat media storage is temporarily unavailable.', 503);
      }
    }

    const finalRecord = cloneMediaRecord({ ...recordToCache, storage }, cleanId);
    lruCache.set(cleanId, finalRecord);

    return {
      id: cleanId,
      mediaId: cleanId,
      url: `relay://${cleanId}`,
      mediaUrl: `/api/chat/media/${cleanId}`,
      remoteUrl,
      bucket,
      objectPath,
      storage,
      contentType: validated.contentType,
      sizeBytes: validated.buffer.length,
      fileName: safeFileName,
      blurThumbnail: safeBlurThumbnail,
      encrypted: encryptedAtRest || (storage !== 'cloudinary' && shouldEncrypt)
    };
  }

  /**
   * Reads chat media through LRU -> Redis -> MongoDB `chat_media` -> legacy disk.
   * Returns a fresh immutable copy or null if missing.
   */
  async function getMedia(id) {
    const cleanId = normalizeMediaId(id);
    if (!cleanId) return null;

    // 1. Bounded LRU memory cache
    const fromLru = lruCache.get(cleanId);
    if (fromLru) {
      return cloneMediaRecord(fromLru, cleanId);
    }

    // 2. Redis hot cache
    const redis = resolveRedis();
    if (redis && typeof redis.get === 'function') {
      try {
        const fromRedis = parseJsonSafely(await redis.get(`relay:${cleanId}`));
        if (fromRedis) {
          const normalized = cloneMediaRecord(fromRedis, cleanId);
          lruCache.set(cleanId, cloneMediaRecord(normalized, cleanId));
          return normalized;
        }
      } catch (redisErr) {
        logger?.warn?.('ChatMediaStore Redis read warning:', redisErr?.message || redisErr);
      }
    }

    // 3. MongoDB `chat_media` collection
    const database = await resolveDb();
    if (database) {
      try {
        const fromDb = await database.collection(COLLECTION_NAME).findOne({ mediaId: cleanId });
        if (fromDb) {
          const normalized = cloneMediaRecord(fromDb, cleanId);
          lruCache.set(cleanId, cloneMediaRecord(normalized, cleanId));
          return normalized;
        }
      } catch (dbErr) {
        logger?.warn?.('ChatMediaStore MongoDB read warning:', dbErr?.message || dbErr);
      }
    }

    // 3b. Supabase Postgres metadata fallback (keeps media readable even if MongoDB is empty/offline)
    if (supabaseEnabled() && typeof supabaseAdapter.getMetadata === 'function') {
      try {
        const fromSupabase = await supabaseAdapter.getMetadata(cleanId);
        if (fromSupabase) {
          const normalized = cloneMediaRecord(fromSupabase, cleanId);
          lruCache.set(cleanId, cloneMediaRecord(normalized, cleanId));
          return normalized;
        }
      } catch (sbErr) {
        logger?.warn?.('ChatMediaStore Supabase metadata read warning:', sbErr?.message || sbErr);
      }
    }

    // 4. Legacy local disk fallback
    const fromDisk = readDiskFallback(cleanId);
    if (fromDisk) {
      const normalized = cloneMediaRecord({
        ...fromDisk,
        storage: fromDisk.storage || 'legacy'
      }, cleanId);
      lruCache.set(cleanId, cloneMediaRecord(normalized, cleanId));
      return normalized;
    }

    return null;
  }

  /**
   * Resolves a readable URL for externally hosted chat media (minting short-lived
   * signed URLs for private Supabase Storage objects with bounded caching).
   */
  async function resolveReadUrl(item) {
    if (!item || typeof item !== 'object') return null;

    if (
      item.storage === 'supabase' &&
      item.objectPath &&
      supabaseEnabled() &&
      typeof supabaseAdapter.createSignedUrl === 'function'
    ) {
      const cacheKey = `${item.bucket || ''}:${item.objectPath}`;
      const now = Date.now();
      const cached = signedUrlCache.get(cacheKey);
      if (cached && cached.url && now + 60_000 < cached.expiresAt) {
        return {
          url: cached.url,
          signed: true,
          expiresIn: Math.max(60, Math.floor((cached.expiresAt - now) / 1000))
        };
      }

      const signed = await supabaseAdapter.createSignedUrl(item.objectPath);
      if (signed?.signedUrl) {
        const ttl = Number.isFinite(Number(signed.expiresIn)) ? Math.max(60, Math.floor(Number(signed.expiresIn))) : 3600;
        signedUrlCache.set(cacheKey, {
          url: signed.signedUrl,
          expiresAt: now + ttl * 1000
        });
        return {
          url: signed.signedUrl,
          signed: true,
          expiresIn: ttl
        };
      }
      return null;
    }

    if (item.storage === 'cloudinary' && item.url) {
      return {
        url: item.url,
        signed: false,
        expiresIn: null
      };
    }

    return null;
  }

  /**
   * Decrypts stored media payloads and blur thumbnails on demand after ACL checks.
   * Supports encrypted Supabase `.enc` objects, encrypted MongoDB/Redis/disk data URIs,
   * and unencrypted legacy records transparently.
   */
  async function resolveDecryptedPayload(item) {
    if (!item || typeof item !== 'object') return null;

    const cleanId = item.mediaId || item.id || '';
    const isEncText = (val) => Boolean(
      typeof chatEncryption?.isEncryptedText === 'function' &&
      chatEncryption.isEncryptedText(val)
    );

    const blurThumbnail = (item.blurThumbnail && isEncText(item.blurThumbnail))
      ? chatEncryption.decryptText(item.blurThumbnail, {
          purpose: `chat-media:${cleanId}`,
          aad: `${cleanId}|thumb`,
          fallback: null
        })
      : (item.blurThumbnail || null);

    // Encrypted Supabase Storage object -> download ciphertext & decrypt in memory
    if (
      item.storage === 'supabase' &&
      item.objectPath &&
      item.encrypted &&
      supabaseEnabled() &&
      typeof supabaseAdapter.downloadObject === 'function'
    ) {
      const downloaded = await supabaseAdapter.downloadObject(item.objectPath);
      if (!downloaded?.buffer) {
        throw createMediaError('Stored encrypted media object is missing.', 502);
      }
      const plainBuffer = (chatEncryption && typeof chatEncryption.decryptBuffer === 'function')
        ? chatEncryption.decryptBuffer(downloaded.buffer, {
            mediaId: cleanId,
            channel: item.channel || '',
            contentType: item.contentType || ''
          })
        : downloaded.buffer;
      const contentType = item.contentType || 'application/octet-stream';
      return {
        buffer: plainBuffer,
        dataUrl: `data:${contentType};base64,${plainBuffer.toString('base64')}`,
        contentType,
        blurThumbnail,
        encryptedAtRest: true,
        storage: 'supabase'
      };
    }

    // Inline MongoDB / Redis / Disk payload (encrypted `enc:v2:` or legacy plaintext data URL)
    if (typeof item.data === 'string' && item.data.length > 0) {
      const rawDataUrl = isEncText(item.data)
        ? chatEncryption.decryptText(item.data, {
            purpose: `chat-media:${cleanId}`,
            aad: `${cleanId}|${item.contentType || ''}`,
            fallback: null
          })
        : item.data;
      if (!rawDataUrl) {
        throw createMediaError('Encrypted chat media failed integrity verification.', 500);
      }
      const parsed = parseDataUrl(rawDataUrl);
      if (!parsed) {
        throw createMediaError('Stored media payload is unreadable.', 500);
      }
      return {
        buffer: parsed.buffer,
        dataUrl: rawDataUrl,
        contentType: item.contentType || parsed.mime || 'application/octet-stream',
        blurThumbnail,
        encryptedAtRest: Boolean(item.encrypted || isEncText(item.data)),
        storage: item.storage || 'legacy'
      };
    }

    return {
      buffer: null,
      dataUrl: null,
      contentType: item.contentType || 'application/octet-stream',
      blurThumbnail,
      encryptedAtRest: Boolean(item.encrypted),
      storage: item.storage || 'legacy'
    };
  }

  return Object.freeze({
    storeMedia,
    getMedia,
    resolveReadUrl,
    resolveDecryptedPayload,
    ensureIndexes: async () => ensureChatMediaIndexes(await resolveDb())
  });
}
