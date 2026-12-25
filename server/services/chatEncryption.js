/**
 * Chat Authenticated Encryption Service (AES-256-GCM + HKDF-SHA256)
 *
 * Encrypts every chat text message, reply preview, edit history entry,
 * blur thumbnail, and uploaded media file (images, GIFs, audio, PDFs) at rest
 * across Supabase Storage, MongoDB Atlas, Redis, and local disk fallbacks.
 *
 * Wire formats:
 *   - Strings: `enc:v2:<iv_b64url>:<authTag_b64url>:<ciphertext_b64url>`
 *   - Buffers: `VLEC` (4B) + version `0x01` (1B) + iv (12B) + authTag (16B) + ciphertext
 *
 * Uses zero external dependencies (Node `node:crypto` only) and enforces
 * HKDF-SHA256 per-channel / per-media subkey isolation + AAD binding so
 * ciphertext cannot be transplanted across channels or media IDs.
 */

import crypto from 'node:crypto';

const TEXT_PREFIX = 'enc:v2:';
const BUFFER_MAGIC = Buffer.from('VLEC', 'ascii');
const BUFFER_VERSION = 0x01;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const BUFFER_HEADER_BYTES = BUFFER_MAGIC.length + 1 + IV_BYTES + TAG_BYTES; // 33 bytes
const HKDF_SALT = Buffer.from('vitlife-chat-enc-v2', 'utf8');
const MAX_CACHED_KEYS = 500;
const UNAVAILABLE_PLACEHOLDER = '[Encrypted message unavailable]';
const PLACEHOLDER_SECRET_REGEX = /\[sensitive\]|^your_|placeholder|example|change_me/i;

/**
 * Checks whether a secret candidate looks real (rejecting empty, short, or placeholder values).
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function isRealSecret(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (trimmed.length < 16) return false;
  if (PLACEHOLDER_SECRET_REGEX.test(trimmed)) return false;
  return true;
}

/**
 * Returns the first candidate secret passing `isRealSecret`, or `''`.
 *
 * @param {Array<unknown>} candidates
 * @returns {string}
 */
export function resolveMasterSecret(candidates = []) {
  if (!Array.isArray(candidates)) return '';
  for (const candidate of candidates) {
    if (isRealSecret(candidate)) {
      return candidate.trim();
    }
  }
  return '';
}

/**
 * Checks whether a string value is an AES-256-GCM v2 encrypted envelope.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isEncryptedText(value) {
  return typeof value === 'string' && value.startsWith(TEXT_PREFIX);
}

/**
 * Checks whether a Buffer is a `VLEC` v1 encrypted binary envelope.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isEncryptedBuffer(value) {
  if (!Buffer.isBuffer(value) || value.length < BUFFER_HEADER_BYTES) {
    return false;
  }
  return (
    value[0] === BUFFER_MAGIC[0] &&
    value[1] === BUFFER_MAGIC[1] &&
    value[2] === BUFFER_MAGIC[2] &&
    value[3] === BUFFER_MAGIC[3] &&
    value[4] === BUFFER_VERSION
  );
}

function createTypedError(message, statusCode = 500) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Creates a dependency-injectable AES-256-GCM + HKDF-SHA256 encryption service.
 *
 * @param {object} [options]
 * @param {string} [options.masterSecret]
 * @param {Console} [options.logger]
 */
export function createChatEncryption({
  masterSecret,
  logger = console
} = {}) {
  const rawSecret = masterSecret !== undefined
    ? (isRealSecret(masterSecret) ? masterSecret.trim() : '')
    : resolveMasterSecret([
        process.env.CHAT_ENCRYPTION_KEY,
        process.env.JWT_SECRET,
        process.env.MONGODB_URI,
        process.env.MONGO_URI
      ]);
  const enabled = Boolean(rawSecret);
  const ikm = enabled ? Buffer.from(rawSecret, 'utf8') : null;
  const keyCache = new Map();

  if (!enabled) {
    logger?.warn?.('ChatEncryption disabled: no valid secret configured (CHAT_ENCRYPTION_KEY / JWT_SECRET / MONGODB_URI / MONGO_URI).');
  }

  const isEnabled = () => enabled;

  const deriveSubkey = (purpose) => {
    const infoStr = String(purpose || 'default');
    if (keyCache.has(infoStr)) {
      const existing = keyCache.get(infoStr);
      keyCache.delete(infoStr);
      keyCache.set(infoStr, existing);
      return existing;
    }

    const derived = Buffer.from(
      crypto.hkdfSync('sha256', ikm, HKDF_SALT, Buffer.from(infoStr, 'utf8'), 32)
    );

    if (keyCache.size >= MAX_CACHED_KEYS) {
      const oldestKey = keyCache.keys().next().value;
      if (oldestKey !== undefined) {
        keyCache.delete(oldestKey);
      }
    }
    keyCache.set(infoStr, derived);
    return derived;
  };

  /**
   * Encrypts a UTF-8 string into `enc:v2:<iv>:<tag>:<ciphertext>`.
   * Returns already-encrypted strings or empty/non-string values unchanged.
   */
  function encryptText(plaintext, { purpose = 'chat-msg:general', aad = '' } = {}) {
    if (!enabled || typeof plaintext !== 'string' || plaintext.length === 0) {
      return plaintext;
    }
    if (isEncryptedText(plaintext)) {
      return plaintext;
    }

    const key = deriveSubkey(purpose);
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    if (aad) {
      cipher.setAAD(Buffer.from(String(aad), 'utf8'));
    }

    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final()
    ]);
    const tag = cipher.getAuthTag();

    return `${TEXT_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
  }

  /**
   * Decrypts an `enc:v2:` string envelope.
   * Non-encrypted strings (legacy plaintext or legacy `🔒e2ee:`) pass through untouched.
   * Returns `fallback` (default `null`) if decryption or GCM auth-tag verification fails.
   */
  function decryptText(value, { purpose = 'chat-msg:general', aad = '', fallback = null } = {}) {
    if (typeof value !== 'string' || !isEncryptedText(value)) {
      return value;
    }
    if (!enabled) {
      return fallback;
    }

    try {
      const body = value.slice(TEXT_PREFIX.length);
      const parts = body.split(':');
      if (parts.length !== 3) {
        return fallback;
      }

      const iv = Buffer.from(parts[0], 'base64url');
      const tag = Buffer.from(parts[1], 'base64url');
      const ciphertext = Buffer.from(parts[2], 'base64url');
      if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
        return fallback;
      }

      const key = deriveSubkey(purpose);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      if (aad) {
        decipher.setAAD(Buffer.from(String(aad), 'utf8'));
      }
      decipher.setAuthTag(tag);

      const plaintext = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final()
      ]);
      return plaintext.toString('utf8');
    } catch (err) {
      logger?.warn?.('ChatEncryption text decrypt failed:', err?.message || err);
      return fallback;
    }
  }

  /**
   * Encrypts raw binary bytes into a `VLEC` v1 AES-256-GCM envelope.
   */
  function encryptBuffer(buffer, { mediaId, channel = '', contentType = '' } = {}) {
    const payload = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (!enabled || isEncryptedBuffer(payload)) {
      return payload;
    }
    if (!mediaId) {
      throw createTypedError('mediaId is required to encrypt chat media buffer.', 500);
    }

    const key = deriveSubkey(`chat-media:${mediaId}`);
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const aad = `${mediaId}|${channel || ''}|${contentType || ''}`;
    cipher.setAAD(Buffer.from(aad, 'utf8'));

    const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
    const tag = cipher.getAuthTag();
    const versionByte = Buffer.from([BUFFER_VERSION]);

    return Buffer.concat([BUFFER_MAGIC, versionByte, iv, tag, ciphertext]);
  }

  /**
   * Decrypts a `VLEC` v1 AES-256-GCM binary envelope.
   * Returns unencrypted legacy buffers untouched; throws on tampered ciphertext or wrong key.
   */
  function decryptBuffer(buffer, { mediaId, channel = '', contentType = '' } = {}) {
    const payload = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (!isEncryptedBuffer(payload)) {
      return payload;
    }
    if (!enabled) {
      throw createTypedError('Cannot decrypt chat media: encryption key is unavailable.', 500);
    }
    if (!mediaId) {
      throw createTypedError('mediaId is required to decrypt chat media buffer.', 500);
    }

    try {
      const ivStart = BUFFER_MAGIC.length + 1;
      const tagStart = ivStart + IV_BYTES;
      const ctStart = tagStart + TAG_BYTES;
      const iv = payload.subarray(ivStart, tagStart);
      const tag = payload.subarray(tagStart, ctStart);
      const ciphertext = payload.subarray(ctStart);

      const key = deriveSubkey(`chat-media:${mediaId}`);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      const aad = `${mediaId}|${channel || ''}|${contentType || ''}`;
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(tag);

      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch (err) {
      logger?.warn?.('ChatEncryption buffer decrypt failed:', err?.message || err);
      throw createTypedError('Encrypted chat media failed integrity verification.', 500);
    }
  }

  /**
   * Returns a new message object with sensitive text fields and blurThumbnail encrypted for storage.
   * Never mutates the caller's object.
   */
  function encryptMessageForStorage(msg) {
    if (!msg || typeof msg !== 'object' || !enabled) {
      return msg && typeof msg === 'object' ? { ...msg } : msg;
    }

    const channel = msg.channel || 'general';
    const purpose = `chat-msg:${channel}`;
    const aad = `channel=${channel}`;
    const next = { ...msg };

    if (typeof msg.content === 'string' && msg.content.length > 0) {
      next.content = encryptText(msg.content, { purpose, aad });
    }

    if (msg.replyTo && typeof msg.replyTo === 'object') {
      next.replyTo = {
        ...msg.replyTo,
        ...(typeof msg.replyTo.content === 'string' && msg.replyTo.content.length > 0
          ? { content: encryptText(msg.replyTo.content, { purpose, aad }) }
          : {})
      };
    }

    if (Array.isArray(msg.editHistory)) {
      next.editHistory = msg.editHistory.map((entry) => {
        if (!entry || typeof entry !== 'object') return entry;
        return {
          ...entry,
          ...(typeof entry.content === 'string' && entry.content.length > 0
            ? { content: encryptText(entry.content, { purpose, aad }) }
            : {})
        };
      });
    }

    if (typeof msg.blurThumbnail === 'string' && msg.blurThumbnail.length > 0) {
      next.blurThumbnail = encryptText(msg.blurThumbnail, { purpose, aad: `${aad}|thumb` });
    }

    next.encrypted = true;
    next.encryptionVersion = 'aes-256-gcm-v2';
    return next;
  }

  /**
   * Returns a new message object with encrypted fields decrypted for authorized viewers.
   * Legacy unencrypted messages pass through cleanly. Never mutates input.
   */
  function decryptMessageForClient(msg) {
    if (!msg || typeof msg !== 'object') {
      return msg;
    }

    const channel = msg.channel || 'general';
    const purpose = `chat-msg:${channel}`;
    const aad = `channel=${channel}`;
    const next = { ...msg };

    if (typeof msg.content === 'string' && isEncryptedText(msg.content)) {
      next.content = decryptText(msg.content, {
        purpose,
        aad,
        fallback: UNAVAILABLE_PLACEHOLDER
      });
    }

    if (msg.replyTo && typeof msg.replyTo === 'object' && isEncryptedText(msg.replyTo.content)) {
      next.replyTo = {
        ...msg.replyTo,
        content: decryptText(msg.replyTo.content, {
          purpose,
          aad,
          fallback: UNAVAILABLE_PLACEHOLDER
        })
      };
    }

    if (Array.isArray(msg.editHistory)) {
      next.editHistory = msg.editHistory.map((entry) => {
        if (!entry || typeof entry !== 'object' || !isEncryptedText(entry.content)) {
          return entry;
        }
        return {
          ...entry,
          content: decryptText(entry.content, {
            purpose,
            aad,
            fallback: UNAVAILABLE_PLACEHOLDER
          })
        };
      });
    }

    if (typeof msg.blurThumbnail === 'string' && isEncryptedText(msg.blurThumbnail)) {
      next.blurThumbnail = decryptText(msg.blurThumbnail, {
        purpose,
        aad: `${aad}|thumb`,
        fallback: null
      });
    }

    return next;
  }

  return Object.freeze({
    isEnabled,
    encryptText,
    decryptText,
    encryptBuffer,
    decryptBuffer,
    encryptMessageForStorage,
    decryptMessageForClient,
    isEncryptedText,
    isEncryptedBuffer
  });
}
