/**
 * Supabase Storage + Postgres Media Adapter for VIT Life Chat
 *
 * Uses native `fetch` with zero extra npm dependencies so it stays ultra-light
 * on Vercel serverless functions and supports dependency injection for testing.
 *
 * Private bucket architecture:
 *   - Raw media bytes live in private Supabase Storage (`chat-media`, public=false)
 *   - Structured metadata lives in Postgres `public.chat_media` (RLS enabled)
 *   - Reads are served via short-lived signed URLs minted only after backend ACL checks
 */

const MIME_TO_EXT = Object.freeze({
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

const PLACEHOLDER_PATTERN = /\[sensitive\]|^your_|placeholder|example/i;
const DEFAULT_BUCKET = 'chat-media';
const DEFAULT_SIGNED_URL_TTL = 3600;
const UPLOAD_TIMEOUT_MS = 15000;
const METADATA_TIMEOUT_MS = 8000;
const SIGN_TIMEOUT_MS = 10000;
const DOWNLOAD_TIMEOUT_MS = 15000;

function clamp(num, min, max) {
  if (!Number.isFinite(num)) return min;
  return Math.min(Math.max(Math.floor(num), min), max);
}

/**
 * Checks whether a Supabase credential looks real (rejecting empty/placeholder values).
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function isRealSupabaseCredential(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (trimmed.length < 20) return false;
  if (PLACEHOLDER_PATTERN.test(trimmed)) return false;
  return true;
}

/**
 * Sanitizes a Supabase URL and ensures it is an https origin (not a placeholder).
 *
 * @param {unknown} rawUrl
 * @returns {string}
 */
function normalizeSupabaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed || PLACEHOLDER_PATTERN.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Encodes each segment of a storage object path safely without encoding `/`.
 *
 * @param {string} objectPath
 * @returns {string}
 */
function encodeStoragePath(objectPath) {
  return String(objectPath || '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Builds a deterministic, traversal-safe storage object path: `<channel>/<mediaId><ext>`.
 *
 * @param {string | null | undefined} channel
 * @param {string} mediaId
 * @param {string} contentType
 * @returns {string}
 */
export function buildObjectPath(channel, mediaId, contentType) {
  const safeChannel = String(channel || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'general';
  const safeId = String(mediaId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  const normalizedMime = String(contentType || '').split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_EXT[normalizedMime] || '';
  return `${safeChannel}/${safeId}${ext}`;
}

/**
 * Normalizes Supabase Storage signed URL responses across API formats:
 *   - Full URL: `https://<proj>.supabase.co/storage/v1/object/sign/...`
 *   - Prefix-less path: `/object/sign/...` -> `${baseUrl}/storage/v1/object/sign/...`
 *   - Full path: `/storage/v1/object/sign/...` -> `${baseUrl}/storage/v1/object/sign/...`
 *
 * @param {string} baseUrl
 * @param {unknown} rawSignedUrl
 * @returns {string}
 */
export function normalizeSignedUrl(baseUrl, rawSignedUrl) {
  if (typeof rawSignedUrl !== 'string') return '';
  const trimmed = rawSignedUrl.trim();
  if (!trimmed) return '';
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const origin = String(baseUrl || '').replace(/\/+$/, '');
  if (trimmed.startsWith('/storage/v1/')) {
    return `${origin}${trimmed}`;
  }
  if (trimmed.startsWith('/object/')) {
    return `${origin}/storage/v1${trimmed}`;
  }
  if (trimmed.startsWith('/')) {
    return `${origin}/storage/v1${trimmed}`;
  }
  return `${origin}/storage/v1/${trimmed}`;
}

function createAbortSignal(timeoutMs) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

/**
 * Creates a dependency-injectable Supabase Storage + Postgres media adapter.
 *
 * @param {object} [options]
 * @param {string} [options.supabaseUrl]
 * @param {string} [options.serviceRoleKey]
 * @param {string} [options.bucket]
 * @param {number} [options.signedUrlTtlSeconds]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {Console} [options.logger]
 */
export function createSupabaseMediaAdapter({
  supabaseUrl = process.env.SUPABASE_URL,
  serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY,
  bucket = process.env.SUPABASE_STORAGE_BUCKET || DEFAULT_BUCKET,
  signedUrlTtlSeconds = Number(process.env.SUPABASE_SIGNED_URL_TTL_SECONDS) || DEFAULT_SIGNED_URL_TTL,
  fetchImpl = globalThis.fetch,
  logger = console
} = {}) {
  const baseUrl = normalizeSupabaseUrl(supabaseUrl);
  const key = typeof serviceRoleKey === 'string' ? serviceRoleKey.trim() : '';
  const safeBucket = String(bucket || DEFAULT_BUCKET).trim() || DEFAULT_BUCKET;
  const defaultTtl = clamp(Number(signedUrlTtlSeconds) || DEFAULT_SIGNED_URL_TTL, 60, 86400);

  const scrubSecrets = (value) => {
    const str = String(value ?? '');
    if (!key) return str;
    return str.split(key).join('[REDACTED]');
  };

  const authHeaders = (extra = {}) => ({
    Authorization: `Bearer ${key}`,
    apikey: key,
    ...extra
  });

  const isConfigured = () => Boolean(
    baseUrl &&
    isRealSupabaseCredential(key) &&
    typeof fetchImpl === 'function'
  );

  const assertConfigured = () => {
    if (!isConfigured()) {
      throw new Error('Supabase media adapter is not configured.');
    }
  };

  const toSafeError = (context, err) => {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const wrapped = new Error(`${context}: ${scrubSecrets(rawMsg)}`);
    if (Number.isInteger(err?.statusCode)) {
      wrapped.statusCode = err.statusCode;
    }
    return wrapped;
  };

  /**
   * Uploads binary object to private Supabase Storage and best-effort upserts metadata in Postgres.
   * When `encrypted === true`, stores opaque AES-256-GCM ciphertext under `.enc` with
   * HTTP `Content-Type: application/octet-stream`, keeping the real MIME type in Postgres metadata.
   */
  async function uploadObject({
    mediaId,
    buffer,
    contentType,
    storageContentType,
    objectPathOverride,
    encrypted = false,
    channel,
    ownerEmail,
    fileName,
    blurThumbnail,
    createdAt
  }) {
    assertConfigured();
    if (!mediaId || !buffer) {
      throw new Error('mediaId and buffer are required for Supabase upload.');
    }

    const payloadBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const mime = String(contentType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const isEncrypted = Boolean(encrypted);
    const uploadMime = storageContentType
      ? String(storageContentType).split(';')[0].trim().toLowerCase()
      : (isEncrypted ? 'application/octet-stream' : mime);
    const defaultPath = isEncrypted
      ? buildObjectPath(channel, mediaId, '').replace(/\/([^/]+)$/, '/$1.enc')
      : buildObjectPath(channel, mediaId, mime);
    const objectPath = objectPathOverride && typeof objectPathOverride === 'string'
      ? objectPathOverride
      : defaultPath;
    const encodedBucket = encodeURIComponent(safeBucket);
    const encodedPath = encodeStoragePath(objectPath);
    const uploadUrl = `${baseUrl}/storage/v1/object/${encodedBucket}/${encodedPath}`;

    try {
      const res = await fetchImpl(uploadUrl, {
        method: 'POST',
        headers: authHeaders({
          'Content-Type': uploadMime,
          'x-upsert': 'true',
          'cache-control': '31536000'
        }),
        body: payloadBuffer,
        signal: createAbortSignal(UPLOAD_TIMEOUT_MS)
      });

      if (!res.ok) {
        let detail = '';
        try {
          detail = await res.text();
        } catch {
          detail = '';
        }
        const err = new Error(`HTTP ${res.status} ${scrubSecrets(detail).slice(0, 240)}`.trim());
        err.statusCode = res.status;
        throw err;
      }
    } catch (err) {
      throw toSafeError('Supabase Storage upload failed', err);
    }

    // Best-effort metadata upsert into Postgres `public.chat_media`
    try {
      const metaUrl = `${baseUrl}/rest/v1/chat_media?on_conflict=media_id`;
      const metaRes = await fetchImpl(metaUrl, {
        method: 'POST',
        headers: authHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        }),
        body: JSON.stringify({
          media_id: String(mediaId),
          channel: channel ? String(channel) : null,
          owner_email: String(ownerEmail || '').trim().toLowerCase(),
          content_type: mime,
          file_name: fileName ? String(fileName) : null,
          size_bytes: payloadBuffer.length,
          bucket: safeBucket,
          object_path: objectPath,
          blur_thumbnail: blurThumbnail || null,
          encrypted: isEncrypted,
          created_at: createdAt || new Date().toISOString()
        }),
        signal: createAbortSignal(METADATA_TIMEOUT_MS)
      });

      if (!metaRes.ok) {
        let detail = '';
        try {
          detail = await metaRes.text();
        } catch {
          detail = '';
        }
        logger?.warn?.(
          `Supabase metadata upsert warning (HTTP ${metaRes.status}): ${scrubSecrets(detail).slice(0, 200)}`
        );
      }
    } catch (metaErr) {
      logger?.warn?.(`Supabase metadata upsert warning: ${scrubSecrets(metaErr?.message || metaErr)}`);
    }

    return {
      storage: 'supabase',
      bucket: safeBucket,
      objectPath,
      encrypted: isEncrypted
    };
  }

  /**
   * Mints a short-lived signed read URL for a private storage object.
   */
  async function createSignedUrl(objectPath, expiresIn = defaultTtl) {
    assertConfigured();
    if (!objectPath || typeof objectPath !== 'string') {
      throw new Error('objectPath is required to create a signed URL.');
    }

    const ttl = clamp(Number(expiresIn) || defaultTtl, 60, 86400);
    const encodedBucket = encodeURIComponent(safeBucket);
    const encodedPath = encodeStoragePath(objectPath);
    const signUrl = `${baseUrl}/storage/v1/object/sign/${encodedBucket}/${encodedPath}`;

    try {
      const res = await fetchImpl(signUrl, {
        method: 'POST',
        headers: authHeaders({
          'Content-Type': 'application/json'
        }),
        body: JSON.stringify({ expiresIn: ttl }),
        signal: createAbortSignal(SIGN_TIMEOUT_MS)
      });

      if (!res.ok) {
        let detail = '';
        try {
          detail = await res.text();
        } catch {
          detail = '';
        }
        const err = new Error(`HTTP ${res.status} ${scrubSecrets(detail).slice(0, 240)}`.trim());
        err.statusCode = res.status;
        throw err;
      }

      const payload = await res.json();
      const rawSigned = payload?.signedURL || payload?.signedUrl || payload?.signed_url || '';
      const normalized = normalizeSignedUrl(baseUrl, rawSigned);
      if (!normalized || !/^https:\/\//i.test(normalized)) {
        throw new Error('Supabase returned an invalid signed URL.');
      }

      return {
        signedUrl: normalized,
        expiresIn: ttl
      };
    } catch (err) {
      throw toSafeError('Supabase signed URL creation failed', err);
    }
  }

  /**
   * Queries Postgres `public.chat_media` for metadata by `media_id`.
   * Returns null if not found, unconfigured, or temporarily unavailable.
   */
  async function getMetadata(mediaId) {
    if (!isConfigured() || !mediaId || typeof mediaId !== 'string') {
      return null;
    }

    const url = `${baseUrl}/rest/v1/chat_media?media_id=eq.${encodeURIComponent(mediaId)}&select=*&limit=1`;
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: authHeaders({
          Accept: 'application/json'
        }),
        signal: createAbortSignal(METADATA_TIMEOUT_MS)
      });

      if (!res.ok) {
        return null;
      }

      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        return null;
      }

      const row = rows[0];
      return {
        mediaId: row.media_id,
        channel: row.channel || null,
        ownerEmail: row.owner_email || '',
        contentType: row.content_type || 'application/octet-stream',
        fileName: row.file_name || null,
        sizeBytes: Number.isFinite(Number(row.size_bytes)) ? Math.max(0, Math.floor(Number(row.size_bytes))) : 0,
        storage: 'supabase',
        bucket: row.bucket || safeBucket,
        objectPath: row.object_path || null,
        url: null,
        blurThumbnail: row.blur_thumbnail || null,
        encrypted: Boolean(row.encrypted),
        createdAt: row.created_at || new Date().toISOString()
      };
    } catch (err) {
      logger?.warn?.(`Supabase metadata lookup warning: ${scrubSecrets(err?.message || err)}`);
      return null;
    }
  }

  /**
   * Downloads raw object bytes from private Supabase Storage.
   */
  async function downloadObject(objectPath) {
    assertConfigured();
    if (!objectPath || typeof objectPath !== 'string') {
      throw new Error('objectPath is required to download an object.');
    }

    const encodedBucket = encodeURIComponent(safeBucket);
    const encodedPath = encodeStoragePath(objectPath);
    const url = `${baseUrl}/storage/v1/object/${encodedBucket}/${encodedPath}`;

    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: authHeaders(),
        signal: createAbortSignal(DOWNLOAD_TIMEOUT_MS)
      });

      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.statusCode = res.status;
        throw err;
      }

      const arrayBuf = await res.arrayBuffer();
      return {
        buffer: Buffer.from(arrayBuf),
        contentType: res.headers?.get?.('content-type') || 'application/octet-stream'
      };
    } catch (err) {
      throw toSafeError('Supabase object download failed', err);
    }
  }

  return Object.freeze({
    isConfigured,
    buildObjectPath,
    uploadObject,
    createSignedUrl,
    getMetadata,
    downloadObject,
    bucket: safeBucket,
    signedUrlTtlSeconds: defaultTtl
  });
}
