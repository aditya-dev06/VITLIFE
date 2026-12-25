/**
 * Chat Media & GIF Express Routes
 *
 * Registers:
 *   - POST /api/relay
 *   - GET  /api/relay/:id
 *   - GET  /api/chat/media/:id
 *   - POST /api/chat/upload
 *   - GET  /api/chat/gifs
 *
 * Keeps HTTP transport concerns cleanly separated from the storage service.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateMagicBytes,
  getVerifiedChatUploadMeta
} from '../securityUtils.js';
import {
  ALLOWED_MEDIA_TYPES,
  MAX_MEDIA_DATA_URL_LENGTH,
  authorizeMediaAccess,
  parseDataUrl
} from '../services/chatMediaStore.js';

const VALID_MEDIA_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;
const HEADER_UNSAFE_REGEX = /[\u0000-\u001f\u007f"\\/;]/g;

const MIME_EXTENSIONS = Object.freeze({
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

const defaultSanitize = (value, maxLen = 100) => {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, maxLen);
};

const isSafeHttpUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const toSafeDispositionName = (rawName, mediaId, contentType) => {
  const base = typeof rawName === 'string'
    ? rawName.replace(/\\/g, '/').split('/').pop() || ''
    : '';
  const cleaned = base.replace(HEADER_UNSAFE_REGEX, '_').trim().slice(0, 120);
  if (cleaned) return cleaned;
  const ext = MIME_EXTENSIONS[contentType] || '';
  return `${mediaId}${ext}`;
};

const sendError = (res, statusCode, message) => {
  return res.status(statusCode).json({ success: false, error: message });
};

/**
 * Persists legacy office documents (.doc/.docx) that sit outside ALLOWED_MEDIA_TYPES.
 */
async function storeOfficeDocument({
  buffer,
  chatMeta,
  safeFileName,
  isCloudinaryConfigured,
  uploadToCloudinary,
  getDb,
  ensureDbReady,
  uploadsDir,
  safePath,
  isVercel
}) {
  const docId = `chat_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const filename = `${docId}${chatMeta.ext}`;

  const cloudEnabled = (
    typeof isCloudinaryConfigured === 'function'
      ? Boolean(isCloudinaryConfigured())
      : Boolean(isCloudinaryConfigured)
  ) && typeof uploadToCloudinary === 'function';

  if (cloudEnabled) {
    try {
      const uploadRes = await uploadToCloudinary(buffer, 'vitlife_chat_media', 'raw', {
        public_id: filename,
        resource_type: 'raw'
      });
      const secureUrl = typeof uploadRes === 'string'
        ? uploadRes.trim()
        : (typeof uploadRes?.secure_url === 'string' ? uploadRes.secure_url.trim() : '');
      if (secureUrl) {
        return {
          url: secureUrl,
          id: docId,
          mediaUrl: secureUrl,
          storage: 'cloudinary',
          contentType: chatMeta.mime,
          fileName: safeFileName || filename
        };
      }
    } catch (cloudErr) {
      console.warn('Chat document Cloudinary upload failed, falling back:', cloudErr?.message || cloudErr);
    }
  }

  if (typeof ensureDbReady === 'function') {
    try {
      await ensureDbReady();
    } catch {
      /* continue to fallback check */
    }
  }

  const database = typeof getDb === 'function' ? getDb() : null;
  if (database && typeof database.collection === 'function') {
    try {
      await database.collection('uploads').insertOne({
        filename,
        contentType: chatMeta.mime,
        data: buffer.toString('base64'),
        uploadDate: new Date()
      });
      const url = `/uploads/${filename}`;
      return {
        url,
        id: docId,
        mediaUrl: url,
        storage: 'mongodb',
        contentType: chatMeta.mime,
        fileName: safeFileName || filename
      };
    } catch (dbErr) {
      console.warn('Chat document MongoDB upload failed, falling back:', dbErr?.message || dbErr);
    }
  }

  if (!isVercel && uploadsDir && typeof safePath === 'function') {
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    const destPath = safePath(uploadsDir, filename);
    fs.writeFileSync(destPath, buffer);
    const url = `/uploads/${filename}`;
    return {
      url,
      id: docId,
      mediaUrl: url,
      storage: 'disk',
      contentType: chatMeta.mime,
      fileName: safeFileName || filename
    };
  }

  const err = new Error('Document storage is temporarily unavailable.');
  err.statusCode = 503;
  throw err;
}

/**
 * Registers all chat media and GIF endpoints on the provided Express app.
 *
 * @param {import('express').Express} app
 * @param {object} deps
 */
export function registerChatMediaRoutes(app, {
  authenticate,
  uploadsLimiter,
  upload,
  chatMediaStore,
  canAccessChannel,
  isFacultyAccount = () => false,
  sanitizeString = defaultSanitize,
  searchGifs,
  gifCategories = [],
  gifLimiter,
  isCloudinaryConfigured = false,
  uploadToCloudinary = null,
  getDb = () => null,
  ensureDbReady = async () => {},
  uploadsDir = null,
  safePath = null,
  isVercel = process.env.VERCEL === '1'
} = {}) {
  const sanitize = typeof sanitizeString === 'function' ? sanitizeString : defaultSanitize;

  // POST /api/relay — persist base64 data URI media into tiered chat_media storage
  const relayPostMiddleware = [authenticate, uploadsLimiter].filter(Boolean);
  app.post('/api/relay', ...relayPostMiddleware, async (req, res) => {
    try {
      const { id, data, contentType, blurThumbnail, channel, fileName } = req.body || {};
      if (!id || !data) {
        return sendError(res, 400, 'Missing id or data');
      }

      const cleanId = typeof id === 'string' ? id.trim() : '';
      if (!VALID_MEDIA_ID_REGEX.test(cleanId)) {
        return sendError(res, 400, 'Invalid relay id');
      }

      if (typeof data !== 'string' || data.length > MAX_MEDIA_DATA_URL_LENGTH) {
        return sendError(res, 413, 'Relay media payload too large');
      }

      const safeChannel = channel ? sanitize(String(channel), 100) : null;
      if (safeChannel && !canAccessChannel(req.user, safeChannel)) {
        return sendError(res, 403, 'Access denied to target channel');
      }

      const stored = await chatMediaStore.storeMedia({
        id: cleanId,
        data,
        contentType,
        blurThumbnail,
        channel: safeChannel,
        ownerEmail: req.user?.email,
        fileName
      });

      return res.json({
        success: true,
        id: stored.id,
        mediaId: stored.mediaId,
        url: stored.url,
        mediaUrl: stored.mediaUrl,
        storage: stored.storage,
        contentType: stored.contentType,
        sizeBytes: stored.sizeBytes,
        fileName: stored.fileName
      });
    } catch (err) {
      if (Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600) {
        return sendError(res, err.statusCode, err.message);
      }
      console.error('Relay upload error:', err);
      return sendError(res, 500, 'Relay upload failed');
    }
  });

  // GET /api/relay/:id — JSON envelope for progressive client fetch / IndexedDB caching
  app.get('/api/relay/:id', authenticate, async (req, res) => {
    try {
      const cleanId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
      if (!VALID_MEDIA_ID_REGEX.test(cleanId)) {
        return sendError(res, 400, 'Invalid relay id');
      }

      const item = await chatMediaStore.getMedia(cleanId);
      if (!item) {
        return sendError(res, 404, 'Relay media not found');
      }

      if (!authorizeMediaAccess(item, req.user, canAccessChannel)) {
        return sendError(res, 403, 'Access denied to this relay media');
      }

      if (item.storage === 'supabase' && item.objectPath && item.encrypted && typeof chatMediaStore.resolveDecryptedPayload === 'function') {
        const payload = await chatMediaStore.resolveDecryptedPayload(item);
        if (!payload?.dataUrl) {
          return sendError(res, 502, 'Could not decrypt stored chat media');
        }
        res.set('Cache-Control', 'private, no-store');
        return res.json({
          success: true,
          data: payload.dataUrl,
          url: null,
          contentType: payload.contentType,
          blurThumbnail: payload.blurThumbnail || null,
          fileName: item.fileName || null,
          storage: 'supabase',
          encryptedAtRest: true
        });
      }

      if (item.storage === 'supabase' && item.objectPath && typeof chatMediaStore.resolveReadUrl === 'function') {
        const resolved = await chatMediaStore.resolveReadUrl(item);
        if (!resolved?.url || !isSafeHttpUrl(resolved.url)) {
          return sendError(res, 502, 'Could not mint signed media URL');
        }
        res.set('Cache-Control', 'private, no-store');
        return res.json({
          success: true,
          data: resolved.url,
          url: resolved.url,
          signed: true,
          expiresIn: resolved.expiresIn,
          contentType: item.contentType,
          blurThumbnail: item.blurThumbnail || null,
          fileName: item.fileName || null,
          storage: 'supabase'
        });
      }

      const isCloudinary = item.storage === 'cloudinary' && Boolean(item.url);
      if (!isCloudinary && typeof chatMediaStore.resolveDecryptedPayload === 'function') {
        const payload = await chatMediaStore.resolveDecryptedPayload(item);
        if (!payload?.dataUrl) {
          return sendError(res, 500, 'Stored media payload is unreadable');
        }
        res.set('Cache-Control', 'private, no-store');
        return res.json({
          success: true,
          data: payload.dataUrl,
          url: null,
          contentType: payload.contentType,
          blurThumbnail: payload.blurThumbnail || null,
          fileName: item.fileName || null,
          storage: payload.storage || 'legacy',
          encryptedAtRest: Boolean(payload.encryptedAtRest)
        });
      }

      return res.json({
        success: true,
        data: isCloudinary ? item.url : item.data,
        url: item.url || null,
        contentType: item.contentType,
        blurThumbnail: item.blurThumbnail || null,
        fileName: item.fileName || null,
        storage: item.storage || 'legacy'
      });
    } catch (err) {
      console.error('Relay fetch error:', err);
      return sendError(res, 500, 'Failed to retrieve relay media');
    }
  });

  // GET /api/chat/media/:id — direct binary stream or 302 redirect to Cloudinary
  app.get('/api/chat/media/:id', authenticate, async (req, res) => {
    try {
      const cleanId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
      if (!VALID_MEDIA_ID_REGEX.test(cleanId)) {
        return sendError(res, 400, 'Invalid media id');
      }

      const item = await chatMediaStore.getMedia(cleanId);
      if (!item) {
        return sendError(res, 404, 'Chat media not found');
      }

      if (!authorizeMediaAccess(item, req.user, canAccessChannel)) {
        return sendError(res, 403, 'Access denied to this chat media');
      }

      if (item.storage === 'supabase' && item.objectPath && item.encrypted && typeof chatMediaStore.resolveDecryptedPayload === 'function') {
        const payload = await chatMediaStore.resolveDecryptedPayload(item);
        if (!payload?.buffer) {
          return sendError(res, 502, 'Could not decrypt stored chat media');
        }
        const contentType = payload.contentType || 'application/octet-stream';
        const disposition = contentType === 'application/pdf' ? 'attachment' : 'inline';
        const safeName = toSafeDispositionName(item.fileName, cleanId, contentType);
        res.set('Content-Type', contentType);
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Content-Disposition', `${disposition}; filename="${safeName}"`);
        res.set('Cache-Control', 'private, max-age=86400');
        res.set('Content-Length', String(payload.buffer.length));
        return res.status(200).send(payload.buffer);
      }

      if (item.storage === 'supabase' && item.objectPath && typeof chatMediaStore.resolveReadUrl === 'function') {
        const resolved = await chatMediaStore.resolveReadUrl(item);
        if (!resolved?.url || !isSafeHttpUrl(resolved.url)) {
          return sendError(res, 502, 'Could not mint signed media URL');
        }
        res.set('Cache-Control', 'private, max-age=300');
        return res.redirect(302, resolved.url);
      }

      if (item.storage === 'cloudinary' && item.url) {
        if (!isSafeHttpUrl(item.url)) {
          return sendError(res, 500, 'Invalid stored media URL');
        }
        res.set('Cache-Control', 'private, max-age=86400');
        return res.redirect(302, item.url);
      }

      let mediaBuffer = null;
      let contentType = item.contentType || 'application/octet-stream';
      if (typeof chatMediaStore.resolveDecryptedPayload === 'function') {
        const payload = await chatMediaStore.resolveDecryptedPayload(item);
        if (!payload?.buffer) {
          return sendError(res, 500, 'Stored media payload is unreadable');
        }
        mediaBuffer = payload.buffer;
        contentType = payload.contentType || contentType;
      } else {
        const parsed = parseDataUrl(item.data);
        if (!parsed) {
          return sendError(res, 500, 'Stored media payload is unreadable');
        }
        mediaBuffer = parsed.buffer;
        contentType = item.contentType || parsed.mime || contentType;
      }

      const disposition = contentType === 'application/pdf' ? 'attachment' : 'inline';
      const safeName = toSafeDispositionName(item.fileName, cleanId, contentType);

      res.set('Content-Type', contentType);
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Content-Disposition', `${disposition}; filename="${safeName}"`);
      res.set('Cache-Control', 'private, max-age=86400');
      res.set('Content-Length', String(mediaBuffer.length));
      return res.status(200).send(mediaBuffer);
    } catch (err) {
      console.error('Chat media stream error:', err);
      return sendError(res, 500, 'Failed to stream chat media');
    }
  });

  // POST /api/chat/upload — multipart upload persisted through chatMediaStore
  const uploadSingleMiddleware = upload && typeof upload.single === 'function' ? upload.single('file') : null;
  const uploadMiddlewares = [uploadsLimiter, authenticate, uploadSingleMiddleware].filter(Boolean);
  app.post('/api/chat/upload', ...uploadMiddlewares, async (req, res) => {
    try {
      if (isFacultyAccount(req.user)) {
        return sendError(res, 403, 'Faculty accounts are restricted from uploading attachments in student chat.');
      }
      if (!req.file || !req.file.buffer) {
        return sendError(res, 400, 'No file uploaded');
      }

      const targetChannel = sanitize(req.body?.channel || 'general', 100) || 'general';
      if (!canAccessChannel(req.user, targetChannel)) {
        return sendError(res, 403, 'Access denied to this channel.');
      }

      const rawOriginal = typeof req.file.originalname === 'string' ? req.file.originalname : '';
      const rawExt = path.extname(rawOriginal).toLowerCase();
      const magic = validateMagicBytes(req.file.buffer, ['jpeg', 'png', 'webp', 'gif', 'pdf', 'ole', 'zip']);
      if (!magic.valid) {
        return sendError(res, 400, 'Invalid or spoofed file content.');
      }

      const chatMeta = getVerifiedChatUploadMeta(magic.detectedType, rawExt);
      if (!chatMeta) {
        return sendError(res, 400, 'Unsupported file type.');
      }

      const safeFileName = toSafeDispositionName(rawOriginal, 'attachment', chatMeta.mime);

      if (ALLOWED_MEDIA_TYPES.has(chatMeta.mime)) {
        const mediaId = `chat_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
        const stored = await chatMediaStore.storeMedia({
          id: mediaId,
          buffer: req.file.buffer,
          contentType: chatMeta.mime,
          channel: targetChannel,
          ownerEmail: req.user?.email,
          fileName: safeFileName
        });

        const publicUrl = stored.storage === 'cloudinary' && stored.remoteUrl
          ? stored.remoteUrl
          : stored.url; // Supabase uses relay://<id> so fresh ACL-checked signed URLs are minted per read

        return res.json({
          success: true,
          url: publicUrl,
          id: stored.id,
          mediaUrl: stored.mediaUrl,
          storage: stored.storage,
          contentType: stored.contentType,
          fileName: stored.fileName
        });
      }

      // Clean handling for legacy Office documents (.doc/.docx) outside ALLOWED_MEDIA_TYPES
      const docResult = await storeOfficeDocument({
        buffer: req.file.buffer,
        chatMeta,
        safeFileName,
        isCloudinaryConfigured,
        uploadToCloudinary,
        getDb,
        ensureDbReady,
        uploadsDir,
        safePath,
        isVercel
      });

      return res.json({
        success: true,
        ...docResult
      });
    } catch (err) {
      if (Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600) {
        return sendError(res, err.statusCode, err.message);
      }
      console.error('Error uploading chat attachment:', err);
      return sendError(res, 500, 'Failed to upload file');
    }
  });

  // GET /api/chat/gifs — curated/live GIF search endpoint
  const gifHandler = async (req, res) => {
    try {
      if (typeof searchGifs !== 'function') {
        return res.json({
          success: true,
          source: 'unavailable',
          categories: gifCategories,
          gifs: []
        });
      }
      const result = await searchGifs({
        q: req.query?.q,
        category: req.query?.category,
        limit: req.query?.limit
      });
      const gifs = Array.isArray(result) ? result : (Array.isArray(result?.gifs) ? result.gifs : []);
      const source = typeof result?.source === 'string' ? result.source : 'curated';
      const categories = Array.isArray(result?.categories) ? result.categories : gifCategories;

      return res.json({
        success: true,
        source,
        categories,
        gifs
      });
    } catch (err) {
      console.error('GIF search error:', err);
      return sendError(res, 500, 'Failed to search GIFs');
    }
  };

  if (typeof gifLimiter === 'function') {
    app.get('/api/chat/gifs', gifLimiter, gifHandler);
  } else {
    app.get('/api/chat/gifs', gifHandler);
  }
}
