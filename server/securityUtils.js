/**
 * Modular Security & Input Validation Utilities for VIT Life Backend
 *
 * Provides pure, dependency-free primitives for regex injection/ReDoS defense,
 * magic-byte binary inspection, bounded LRU+TTL caching, prototype-pollution-safe
 * validation, strong password enforcement, and exact DM channel authorization.
 */

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+\-=])[A-Za-z\d@$!%*?&#^()_+\-=]{8,128}$/;
const VALID_GRADES = new Set(['S', 'A', 'B', 'C', 'D', 'E', 'F']);
const VALID_DM_POLICIES = new Set(['everyone', 'same_batch', 'none']);

const VERIFIED_MEDIA_META = Object.freeze({
  jpeg: Object.freeze({ ext: '.jpg', mime: 'image/jpeg' }),
  png: Object.freeze({ ext: '.png', mime: 'image/png' }),
  webp: Object.freeze({ ext: '.webp', mime: 'image/webp' }),
  gif: Object.freeze({ ext: '.gif', mime: 'image/gif' }),
  pdf: Object.freeze({ ext: '.pdf', mime: 'application/pdf' })
});

const BATCH_CHANNEL_REGEX = /(?:batch-(?:20)?(\d{2})|(\d{2})-batch-lounge)/i;
const SAFE_DATA_MEDIA_REGEX = /^data:(?:image\/(?:jpeg|jpg|png|webp|gif)|audio\/(?:webm|ogg|mp4|mpeg|wav));base64,[A-Za-z0-9+/=]+$/i;
const SAFE_RELAY_URL_REGEX = /^relay:\/\/[a-zA-Z0-9_-]{1,100}$/;
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;

/**
 * Returns canonical file extension and MIME type derived strictly from magic-byte detection.
 *
 * @param {string | null | undefined} detectedType
 * @returns {{ ext: string, mime: string } | null}
 */
export function getVerifiedMediaMeta(detectedType) {
  if (typeof detectedType !== 'string') return null;
  const meta = VERIFIED_MEDIA_META[detectedType.toLowerCase()];
  return meta ? { ext: meta.ext, mime: meta.mime } : null;
}

/**
 * Returns true if a chat channel requires authenticated authorization
 * (direct messages, personal notification channels, or batch lounges).
 *
 * @param {unknown} channel
 * @returns {boolean}
 */
export function isRestrictedChatChannel(channel) {
  if (typeof channel !== 'string') return false;
  const normalized = channel.trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.startsWith('dm_') ||
    normalized.startsWith('user-') ||
    BATCH_CHANNEL_REGEX.test(normalized)
  );
}

/**
 * Maps a logical chat channel name to its Pusher channel name.
 * Restricted channels (dm_, user-, batch-) are prefixed with `private-chat-`
 * so Pusher enforces `/api/pusher/auth` authorization.
 *
 * @param {unknown} channel
 * @returns {string}
 */
export function getPusherChannelName(channel) {
  const raw = String(channel || 'general').trim() || 'general';
  const prefix = isRestrictedChatChannel(raw) ? 'private-chat-' : 'chat-';
  return `${prefix}${raw}`.replace(/[^a-zA-Z0-9\-_]/g, '-').substring(0, 200);
}

/**
 * Strictly authorizes Pusher private channel subscriptions for an authenticated user.
 *
 * @param {Record<string, any> | null | undefined} user
 * @param {string} channelName
 * @param {(user: any, channel: string) => boolean} canAccessChannelFn
 * @param {(email: string) => string} getPrivateUserChannelFn
 * @returns {boolean}
 */
export function canAuthorizePusherChannel(user, channelName, canAccessChannelFn, getPrivateUserChannelFn) {
  if (!user || typeof channelName !== 'string' || !channelName.trim()) return false;
  const cleanName = channelName.trim();

  if (typeof getPrivateUserChannelFn === 'function' && cleanName === getPrivateUserChannelFn(user.email)) {
    return true;
  }

  if (cleanName.startsWith('private-chat-user-')) {
    const targetId = cleanName.slice('private-chat-user-'.length).trim().toLowerCase();
    if (!targetId) return false;
    const userIds = new Set(
      [user.regNo, user.registrationNumber, user.email ? String(user.email).split('@')[0] : '']
        .filter(Boolean)
        .map((val) => String(val).trim().replace(/[^a-zA-Z0-9\-_]/g, '-').toLowerCase())
    );
    return userIds.has(targetId);
  }

  if (cleanName.startsWith('private-chat-')) {
    const logicalChannel = cleanName.slice('private-chat-'.length);
    if (!logicalChannel || typeof canAccessChannelFn !== 'function') return false;
    return Boolean(canAccessChannelFn(user, logicalChannel));
  }

  return false;
}

/**
 * Strips sensitive author email PII from chat messages for non-admin viewers and broadcasts.
 *
 * @param {Record<string, any>} msg
 * @param {{ includeEmail?: boolean }} [options]
 * @returns {Record<string, any>}
 */
export function sanitizeChatMessageForViewer(msg, { includeEmail = false } = {}) {
  if (!msg || typeof msg !== 'object') return msg;
  if (includeEmail) return { ...msg };
  const { authorEmail, ...safeMsg } = msg;
  return safeMsg;
}

/**
 * Validates that a media URL uses a safe protocol and contains no control characters
 * or traversal segments.
 *
 * @param {unknown} rawUrl
 * @param {{ allowRelay?: boolean, allowDataMedia?: boolean }} [options]
 * @returns {boolean}
 */
export function isSafeMediaUrl(rawUrl, { allowRelay = true, allowDataMedia = true } = {}) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/') || lower.startsWith('data:image/svg')) {
    return false;
  }

  if (lower.startsWith('data:')) {
    if (!allowDataMedia || trimmed.length > 2_500_000) return false;
    return SAFE_DATA_MEDIA_REGEX.test(trimmed);
  }

  if (trimmed.length > 2048) return false;

  if (lower.startsWith('relay://')) {
    return allowRelay && SAFE_RELAY_URL_REGEX.test(trimmed);
  }

  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/api/chat/media/')) {
    return !trimmed.includes('..') && !trimmed.includes('\\');
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const cleanBoundedText = (val, maxLen) => {
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  return String(val).replace(/</g, '&lt;').replace(/>/g, '&gt;').trim().slice(0, maxLen);
};

/**
 * Sanitizes a chat attachment (string URL/data URI/relay URI or whitelisted metadata object).
 *
 * @param {unknown} attachment
 * @returns {string | Record<string, any> | null}
 */
export function sanitizeChatAttachment(attachment) {
  if (!attachment) return null;
  if (typeof attachment === 'string') {
    const trimmed = attachment.trim();
    return isSafeMediaUrl(trimmed) ? trimmed : null;
  }
  if (typeof attachment !== 'object' || Array.isArray(attachment)) return null;
  if (!isSafeMediaUrl(attachment.url)) return null;

  const safe = { url: String(attachment.url).trim() };
  if (typeof attachment.type === 'string' && attachment.type.trim()) safe.type = cleanBoundedText(attachment.type, 40);
  if (typeof attachment.name === 'string' && attachment.name.trim()) safe.name = cleanBoundedText(attachment.name, 120);
  if (typeof attachment.mimeType === 'string' && attachment.mimeType.trim()) safe.mimeType = cleanBoundedText(attachment.mimeType, 60);
  if (Number.isFinite(Number(attachment.size)) && Number(attachment.size) >= 0) safe.size = Math.min(50_000_000, Math.floor(Number(attachment.size)));
  if (Number.isFinite(Number(attachment.duration)) && Number(attachment.duration) >= 0) safe.duration = Math.min(3600, Number(attachment.duration));
  if (Number.isFinite(Number(attachment.width)) && Number(attachment.width) > 0) safe.width = Math.min(10000, Math.floor(Number(attachment.width)));
  if (Number.isFinite(Number(attachment.height)) && Number(attachment.height) > 0) safe.height = Math.min(10000, Math.floor(Number(attachment.height)));
  if (typeof attachment.blurThumbnail === 'string' && attachment.blurThumbnail.length <= 50000 && isSafeMediaUrl(attachment.blurThumbnail, { allowRelay: false })) {
    safe.blurThumbnail = attachment.blurThumbnail.trim();
  }
  return safe;
}

/**
 * Sanitizes a chat poll payload while matching frontend string[] option format.
 *
 * @param {unknown} poll
 * @returns {Record<string, any> | null}
 */
export function sanitizeChatPoll(poll) {
  if (!poll || typeof poll !== 'object' || Array.isArray(poll)) return null;
  const question = cleanBoundedText(poll.question, 240);
  if (!question || !Array.isArray(poll.options)) return null;

  const options = poll.options
    .slice(0, 10)
    .map((opt) => {
      if (typeof opt === 'string' || typeof opt === 'number') {
        return cleanBoundedText(opt, 120);
      }
      if (opt && typeof opt === 'object' && !Array.isArray(opt)) {
        return cleanBoundedText(opt.text, 120);
      }
      return '';
    })
    .filter(Boolean);

  if (options.length < 2) return null;

  return {
    id: cleanBoundedText(poll.id, 100) || `poll_${Date.now()}`,
    question,
    options,
    votes: [],
    allowMultipleAnswers: Boolean(poll.allowMultipleAnswers)
  };
}

/**
 * Sanitizes a chat replyTo reference.
 *
 * @param {unknown} replyTo
 * @returns {Record<string, any> | null}
 */
export function sanitizeChatReplyTo(replyTo) {
  if (!replyTo || typeof replyTo !== 'object' || Array.isArray(replyTo)) return null;
  const author = cleanBoundedText(replyTo.author, 100);
  const content = cleanBoundedText(replyTo.content, 300);
  if (!author && !content) return null;

  const safe = {};
  if (replyTo.id) safe.id = cleanBoundedText(replyTo.id, 100);
  if (author) safe.author = author;
  if (replyTo.authorId) safe.authorId = cleanBoundedText(replyTo.authorId, 100);
  if (content) safe.content = content;
  return safe;
}

/**
 * Sanitizes a marketplace item card embedded in chat.
 *
 * @param {unknown} item
 * @returns {Record<string, any> | null}
 */
export function sanitizeChatMarketplaceItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const title = cleanBoundedText(item.title, 120);
  if (!title) return null;

  const rawPrice = Number(item.price);
  const rawImg = item.imageUrl || item.image || null;
  const safeImg = rawImg && isSafeMediaUrl(rawImg) ? String(rawImg).trim() : null;

  return {
    id: cleanBoundedText(item.id, 100),
    title,
    price: Number.isFinite(rawPrice) ? Math.max(0, Math.min(10_000_000, rawPrice)) : 0,
    category: cleanBoundedText(item.category, 60),
    condition: cleanBoundedText(item.condition, 60),
    sellerName: cleanBoundedText(item.sellerName, 100),
    sellerRegNo: cleanBoundedText(item.sellerRegNo, 40),
    ...(safeImg ? { imageUrl: safeImg } : {})
  };
}

/**
 * Strictly checks message ownership against immutable identity fields (authorId / authorEmail)
 * or admin role — never falling back to mutable display name (`msg.author`).
 *
 * @param {Record<string, any> | null | undefined} msg
 * @param {Record<string, any> | null | undefined} user
 * @returns {boolean}
 */
export function isStrictMessageOwner(msg, user) {
  if (!msg || !user) return false;
  if (user.role === 'admin') return true;

  const userIds = new Set(
    [user._id, user.id, user.email]
      .filter(Boolean)
      .map((val) => String(val).trim().toLowerCase())
  );

  const msgAuthorId = msg.authorId ? String(msg.authorId).trim().toLowerCase() : '';
  if (msgAuthorId && userIds.has(msgAuthorId)) return true;

  const msgAuthorEmail = msg.authorEmail ? String(msg.authorEmail).trim().toLowerCase() : '';
  const userEmail = user.email ? String(user.email).trim().toLowerCase() : '';
  if (msgAuthorEmail && userEmail && msgAuthorEmail === userEmail) return true;

  return false;
}

/**
 * Validates, bounds-checks, deduplicates, and enforces single-choice constraints on poll votes.
 *
 * @param {any} voteData
 * @param {number} optionCount
 * @param {boolean} [allowMultipleAnswers=false]
 * @returns {number[]}
 */
export function sanitizePollVoteIndexes(voteData, optionCount, allowMultipleAnswers = false) {
  const maxOptions = Number.isInteger(optionCount) && optionCount > 0 ? optionCount : 0;
  if (maxOptions === 0) return [];

  const raw = Array.isArray(voteData?.selectedOptionIndexes)
    ? voteData.selectedOptionIndexes
    : (Number.isInteger(voteData) ? [voteData] : []);

  const deduped = Array.from(
    new Set(raw.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < maxOptions))
  );

  return allowMultipleAnswers ? deduped : deduped.slice(0, 1);
}

/**
 * Resolves canonical extension, MIME type, and document disposition flag for chat uploads
 * derived strictly from magic-byte detection.
 *
 * @param {string | null | undefined} detectedType
 * @param {string | null | undefined} rawExt
 * @returns {{ ext: string, mime: string, isDocument: boolean } | null}
 */
export function getVerifiedChatUploadMeta(detectedType, rawExt = '') {
  const type = typeof detectedType === 'string' ? detectedType.toLowerCase() : '';
  const extLower = typeof rawExt === 'string' ? rawExt.toLowerCase() : '';

  const base = getVerifiedMediaMeta(type);
  if (base) {
    return { ...base, isDocument: type === 'pdf' };
  }
  if (type === 'ole' && extLower === '.doc') {
    return { ext: '.doc', mime: 'application/msword', isDocument: true };
  }
  if (type === 'zip' && extLower === '.docx') {
    return {
      ext: '.docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      isDocument: true
    };
  }
  return null;
}

const isStrictHttpOrHttpsUrl = (raw) => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300 || CONTROL_CHAR_REGEX.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

/**
 * Validates club social links to allow only HTTP/HTTPS URLs (blocks javascript:/data:/vbscript:).
 *
 * @param {unknown} socialLinks
 * @returns {{ ok: true, socialLinks: { instagram: string, linkedin: string } } | { ok: false, error: string }}
 */
export function sanitizeClubSocialLinks(socialLinks) {
  if (socialLinks === undefined || socialLinks === null) {
    return { ok: true, socialLinks: { instagram: '', linkedin: '' } };
  }
  if (typeof socialLinks !== 'object' || Array.isArray(socialLinks)) {
    return { ok: false, error: 'Invalid social links format.' };
  }

  const instagram = typeof socialLinks.instagram === 'string' ? socialLinks.instagram.trim() : '';
  const linkedin = typeof socialLinks.linkedin === 'string' ? socialLinks.linkedin.trim() : '';

  if (instagram && !isStrictHttpOrHttpsUrl(instagram)) {
    return { ok: false, error: 'Invalid Instagram URL. Only HTTP/HTTPS links are allowed.' };
  }
  if (linkedin && !isStrictHttpOrHttpsUrl(linkedin)) {
    return { ok: false, error: 'Invalid LinkedIn URL. Only HTTP/HTTPS links are allowed.' };
  }

  return { ok: true, socialLinks: { instagram, linkedin } };
}

/**
 * Enforces recipient privacy.dmPolicy when sending a direct message chat request.
 *
 * @param {Record<string, any>} senderUser
 * @param {Record<string, any>} targetUser
 * @param {(user: any) => string | null} extractBatchYearFn
 * @returns {{ allowed: true } | { allowed: false, reason: string }}
 */
export function canSendDmRequest(senderUser, targetUser, extractBatchYearFn) {
  if (senderUser?.role === 'admin') return { allowed: true };
  const policy = targetUser?.privacy?.dmPolicy || 'everyone';

  if (policy === 'none') {
    return { allowed: false, reason: 'This student has disabled direct message requests.' };
  }
  if (policy === 'same_batch') {
    const senderBatch = typeof extractBatchYearFn === 'function' ? extractBatchYearFn(senderUser) : null;
    const targetBatch = typeof extractBatchYearFn === 'function' ? extractBatchYearFn(targetUser) : null;
    if (!senderBatch || (targetBatch && senderBatch !== targetBatch)) {
      return { allowed: false, reason: 'This student only accepts direct messages from their own batch.' };
    }
  }
  return { allowed: true };
}

/**
 * Strips raw college email addresses from chat request objects before returning or broadcasting.
 *
 * @param {Record<string, any>} reqObj
 * @returns {Record<string, any>}
 */
export function sanitizeChatRequestForClient(reqObj) {
  if (!reqObj || typeof reqObj !== 'object') return reqObj;
  const { fromEmail, toEmail, ...safeReq } = reqObj;
  return safeReq;
}

/**
 * Clamps page and limit query parameters to safe positive bounds.
 *
 * @param {unknown} page
 * @param {unknown} limit
 * @param {{ defaultLimit?: number, maxLimit?: number }} [options]
 * @returns {{ pageNum: number, limitNum: number, skip: number }}
 */
export function clampPagination(page, limit, { defaultLimit = 20, maxLimit = 200 } = {}) {
  const safeDefault = Math.max(1, Math.min(maxLimit, defaultLimit));
  const rawPage = typeof page === 'string' || typeof page === 'number' ? parseInt(page, 10) : NaN;
  const rawLimit = typeof limit === 'string' || typeof limit === 'number' ? parseInt(limit, 10) : NaN;

  const pageNum = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limitNum = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(maxLimit, rawLimit) : safeDefault;

  return { pageNum, limitNum, skip: (pageNum - 1) * limitNum };
}

/**
 * Returns a trimmed bounded string for query filters, or empty string for non-string inputs
 * (blocks Express array/object query injection).
 *
 * @param {unknown} val
 * @param {number} [maxLen=100]
 * @returns {string}
 */
export function sanitizeQueryStringFilter(val, maxLen = 100) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Sanitizes a marketplace listing for a viewer, stripping reportedBy, non-owner sellerEmail,
 * and respecting guest masking and seller hideContactPhone privacy.
 *
 * @param {Record<string, any>} item
 * @param {Record<string, any> | null | undefined} viewerUser
 * @returns {Record<string, any>}
 */
export function sanitizeMarketplaceItemForViewer(item, viewerUser) {
  if (!item || typeof item !== 'object') return item;
  const safe = { ...item };
  delete safe.reportedBy;

  const viewerEmail = typeof viewerUser?.email === 'string' ? viewerUser.email.toLowerCase().trim() : '';
  const sellerEmail = typeof item.sellerEmail === 'string' ? item.sellerEmail.toLowerCase().trim() : '';
  const isOwner = Boolean(viewerEmail && sellerEmail && sellerEmail === viewerEmail);
  const isAdmin = viewerUser?.role === 'admin';

  if (!isOwner && !isAdmin) {
    delete safe.sellerEmail;
  }
  if (!viewerUser || (item.hideContactPhone && !isOwner && !isAdmin)) {
    safe.contactPhone = '';
  }

  return safe;
}

/**
 * Evaluates whether a user account is currently locked out from password logins.
 *
 * @param {Record<string, any> | null | undefined} user
 * @param {number} [nowMs=Date.now()]
 * @returns {{ locked: boolean, retryAfterSec: number }}
 */
export function evaluateAccountLoginLockout(user, nowMs = Date.now()) {
  const until = user?.loginLockUntil;
  if (Number.isFinite(until) && nowMs < until) {
    return { locked: true, retryAfterSec: Math.ceil((until - nowMs) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

/**
 * Computes the next failed-login state for an account without mutating the user object.
 * Locks the account for `lockoutMs` after `maxAttempts` consecutive failures.
 *
 * @param {Record<string, any> | null | undefined} user
 * @param {number} [nowMs=Date.now()]
 * @param {{ maxAttempts?: number, lockoutMs?: number }} [options]
 * @returns {{ failedLoginAttempts: number, loginLockUntil: number | null, lockedNow: boolean }}
 */
export function computeNextLoginFailureState(
  user,
  nowMs = Date.now(),
  { maxAttempts = 8, lockoutMs = 15 * 60 * 1000 } = {}
) {
  const prev = Number.isInteger(user?.failedLoginAttempts) && user.failedLoginAttempts >= 0
    ? user.failedLoginAttempts
    : 0;
  const nextCount = prev + 1;
  if (nextCount >= maxAttempts) {
    return {
      failedLoginAttempts: 0,
      loginLockUntil: nowMs + lockoutMs,
      lockedNow: true
    };
  }
  return {
    failedLoginAttempts: nextCount,
    loginLockUntil: null,
    lockedNow: false
  };
}

/**
 * Strictly authorizes club event editing/deletion to admins or active club_managers
 * of the event's club — demoted managers lose access even if they originally created it.
 *
 * @param {Record<string, any> | null | undefined} user
 * @param {Record<string, any> | null | undefined} event
 * @returns {boolean}
 */
export function canManageClubEvent(user, event) {
  if (!user || !event) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'club_manager' && user.clubId && event.clubId && user.clubId === event.clubId) {
    return true;
  }
  return false;
}

/**
 * Escapes all RegExp metacharacters in untrusted input and caps length
 * to prevent NoSQL regex injection and catastrophic backtracking (ReDoS).
 *
 * @param {unknown} input - Raw string or value to escape
 * @param {number} [maxLen=128] - Maximum allowed character length before escaping
 * @returns {string} Escaped regex-safe string
 */
export function escapeRegExp(input, maxLen = 128) {
  if (input === null || input === undefined) return '';
  const str = String(input).trim().slice(0, maxLen);
  return str.replace(REGEX_SPECIAL_CHARS, '\\$&');
}

/**
 * Checks whether an object key is safe against prototype pollution.
 *
 * @param {unknown} key - Key to inspect
 * @returns {boolean} True when key is a safe plain property name
 */
export function isSafePlainKey(key) {
  return typeof key === 'string' && key.length > 0 && !DANGEROUS_KEYS.has(key);
}

/**
 * Inspects binary magic bytes of an uploaded Buffer to prevent MIME/extension spoofing
 * (e.g., an HTML/SVG script disguised with a .png extension).
 *
 * @param {Buffer|Uint8Array} buffer - Raw uploaded file bytes
 * @param {string[]} [allowedTypes=['jpeg', 'png', 'webp', 'gif']] - Accepted file types
 * @returns {{ valid: boolean, detectedType: string | null }}
 */
export function validateMagicBytes(buffer, allowedTypes = ['jpeg', 'png', 'webp', 'gif']) {
  if (!buffer || typeof buffer.length !== 'number' || buffer.length < 4) {
    return { valid: false, detectedType: null };
  }

  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  let detectedType = null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedType = 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedType = 'png';
  }
  // GIF: GIF87a or GIF89a
  else if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    detectedType = 'gif';
  }
  // WebP: RIFF....WEBP
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detectedType = 'webp';
  }
  // PDF: %PDF
  else if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    detectedType = 'pdf';
  }
  // OLE2 Compound Document (.doc): D0 CF 11 E0 A1 B1 1A E1
  else if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    detectedType = 'ole';
  }
  // ZIP / OOXML (.docx): PK\x03\x04
  else if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    detectedType = 'zip';
  }

  return {
    valid: Boolean(detectedType && allowedTypes.includes(detectedType)),
    detectedType
  };
}

/**
 * Creates an O(1) bounded LRU cache with per-entry TTL expiration to prevent
 * unbounded memory growth across long-lived processes.
 *
 * @param {number} [maxSize=1000] - Maximum number of entries retained
 * @param {number} [ttlMs=30000] - Time-to-live per entry in milliseconds (<= 0 disables expiry)
 */
export function createBoundedLruMap(maxSize = 1000, ttlMs = 30000) {
  const limit = Math.max(1, Number(maxSize) || 1000);
  const store = new Map();

  const isExpired = (entry) => ttlMs > 0 && Date.now() - entry.createdAt >= ttlMs;

  return {
    get(key) {
      if (!store.has(key)) return undefined;
      const entry = store.get(key);
      if (isExpired(entry)) {
        store.delete(key);
        return undefined;
      }
      // Refresh recency
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    },

    set(key, value) {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= limit) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) {
          store.delete(oldestKey);
        }
      }
      store.set(key, { value, createdAt: Date.now() });
    },

    delete(key) {
      return store.delete(key);
    },

    deleteWhere(predicate) {
      if (typeof predicate !== 'function') return 0;
      let removed = 0;
      for (const [key, entry] of store.entries()) {
        if (predicate(entry.value, key)) {
          store.delete(key);
          removed++;
        }
      }
      return removed;
    },

    clear() {
      store.clear();
    },

    get size() {
      return store.size;
    }
  };
}

/**
 * Validates password complexity: 8-128 characters containing uppercase, lowercase, digit, and special character.
 *
 * @param {unknown} password - Candidate password string
 * @returns {boolean}
 */
export function isStrongPassword(password) {
  if (typeof password !== 'string') return false;
  return STRONG_PASSWORD_REGEX.test(password);
}

/**
 * Strictly authorizes DM participation by matching exact token segments of `dm_<regA>_<regB>`
 * rather than loose substring matching.
 *
 * @param {string} channelId - Target channel ID
 * @param {string[]} identifiers - Valid identifiers for the requesting user
 * @returns {boolean}
 */
export function isExactDmParticipant(channelId, identifiers = []) {
  if (typeof channelId !== 'string') return false;
  const normalized = channelId.trim().toLowerCase();
  if (!normalized.startsWith('dm_')) return false;

  const segments = normalized.slice(3).split('_').filter(Boolean);
  if (segments.length === 0) return false;

  const validSet = new Set(
    (Array.isArray(identifiers) ? identifiers : [])
      .map((id) => (typeof id === 'string' || typeof id === 'number' ? String(id).trim().toLowerCase() : ''))
      .filter(Boolean)
  );

  if (validSet.size === 0) return false;
  return segments.some((seg) => validSet.has(seg));
}

/**
 * Validates and sanitizes updates for `POST /api/user/profile`.
 * Returns a fresh `updates` object without mutating the request body.
 *
 * @param {Record<string, any>} body - Raw HTTP request JSON body
 * @param {string[]} [validMessIds=[]] - Allowed mess identifiers
 * @returns {{ ok: true, updates: Record<string, any> } | { ok: false, error: string }}
 */
export function validateProfilePayload(body, validMessIds = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid profile payload.' };
  }

  const updates = {};

  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return { ok: false, error: 'Name cannot be empty.' };
    }
    updates.name = body.name.trim().slice(0, 80);
  }

  if (body.semester !== undefined) {
    const parsedSem = parseInt(body.semester, 10);
    if (Number.isNaN(parsedSem)) {
      return { ok: false, error: 'Invalid semester value.' };
    }
    updates.semester = Math.min(10, Math.max(1, parsedSem));
  }

  if (body.hostelBlock !== undefined) {
    if (typeof body.hostelBlock !== 'string') {
      return { ok: false, error: 'Invalid hostel block format.' };
    }
    updates.hostelBlock = body.hostelBlock.trim().slice(0, 40);
  }

  if (body.defaultMess !== undefined) {
    if (typeof body.defaultMess !== 'string') {
      return { ok: false, error: 'Invalid default mess format.' };
    }
    const cleanMess = body.defaultMess.trim();
    if (cleanMess && validMessIds.length > 0 && !validMessIds.includes(cleanMess)) {
      return { ok: false, error: 'Unknown mess selection.' };
    }
    updates.defaultMess = cleanMess;
  }

  if (body.courses !== undefined) {
    if (!Array.isArray(body.courses)) {
      return { ok: false, error: 'Courses must be an array.' };
    }
    updates.courses = body.courses
      .filter((c) => typeof c === 'string' && c.trim())
      .slice(0, 20)
      .map((c) => c.trim().slice(0, 60));
  }

  if (body.skillsProgress !== undefined) {
    if (typeof body.skillsProgress !== 'object' || Array.isArray(body.skillsProgress) || body.skillsProgress === null) {
      return { ok: false, error: 'Invalid skillsProgress format.' };
    }
    const safeProgress = {};
    let count = 0;
    for (const [k, v] of Object.entries(body.skillsProgress)) {
      if (count >= 100) break;
      if (isSafePlainKey(k) && k.length < 100 && typeof v === 'string') {
        safeProgress[k] = v.slice(0, 50);
        count++;
      }
    }
    updates.skillsProgress = safeProgress;
  }

  if (body.timetable !== undefined) {
    if (!Array.isArray(body.timetable)) {
      return { ok: false, error: 'Timetable must be an array.' };
    }
    updates.timetable = body.timetable
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .slice(0, 60)
      .map((item) => ({
        slot: String(item.slot || '').trim().toUpperCase().slice(0, 16),
        course: String(item.course || '').trim().slice(0, 80),
        room: String(item.room || '').trim().slice(0, 40),
        ...(item.title ? { title: String(item.title).trim().slice(0, 80) } : {}),
        ...(item.faculty ? { faculty: String(item.faculty).trim().slice(0, 80) } : {})
      }));
  }

  if (body.attendance !== undefined) {
    if (typeof body.attendance !== 'object' || Array.isArray(body.attendance) || body.attendance === null) {
      return { ok: false, error: 'Invalid attendance format.' };
    }
    const safeAttendance = {};
    let count = 0;
    for (const [courseCode, stats] of Object.entries(body.attendance)) {
      if (count >= 25) break;
      if (!isSafePlainKey(courseCode) || !stats || typeof stats !== 'object' || Array.isArray(stats)) continue;
      const total = Math.min(500, Math.max(0, parseInt(stats.total, 10) || 0));
      const rawAttended = Math.min(500, Math.max(0, parseInt(stats.attended, 10) || 0));
      const attended = Math.min(total, rawAttended);
      const target = Math.min(100, Math.max(50, parseInt(stats.target, 10) || 75));
      safeAttendance[courseCode.trim().slice(0, 40)] = {
        attended,
        total,
        target,
        ...(stats.name ? { name: String(stats.name).trim().slice(0, 80) } : {})
      };
      count++;
    }
    updates.attendance = safeAttendance;
  }

  if (body.gpaHistory !== undefined) {
    if (typeof body.gpaHistory !== 'object' || Array.isArray(body.gpaHistory) || body.gpaHistory === null) {
      return { ok: false, error: 'Invalid GPA history format.' };
    }
    const rawCgpa = Number(body.gpaHistory.currentCgpa);
    const rawCredits = Number(body.gpaHistory.completedCredits);
    const rawTarget = Number(body.gpaHistory.targetCgpa);
    const rawCourses = Array.isArray(body.gpaHistory.courses) ? body.gpaHistory.courses : [];

    updates.gpaHistory = {
      currentCgpa: Number.isFinite(rawCgpa) ? Math.min(10, Math.max(0, Number(rawCgpa.toFixed(2)))) : 0,
      completedCredits: Number.isFinite(rawCredits) ? Math.min(300, Math.max(0, Number(rawCredits.toFixed(1)))) : 0,
      targetCgpa: Number.isFinite(rawTarget) ? Math.min(10, Math.max(0, Number(rawTarget.toFixed(2)))) : 9.0,
      courses: rawCourses
        .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
        .slice(0, 20)
        .map((c) => {
          const credits = Number(c.credits);
          const grade = String(c.grade || 'A').trim().toUpperCase();
          return {
            id: String(c.id || '').trim().slice(0, 40) || undefined,
            code: String(c.code || '').trim().slice(0, 40),
            name: String(c.name || '').trim().slice(0, 80),
            credits: Number.isFinite(credits) ? Math.min(10, Math.max(0.5, credits)) : 3,
            grade: VALID_GRADES.has(grade) ? grade : 'A'
          };
        })
    };
  }

  if (body.privacy !== undefined) {
    if (typeof body.privacy !== 'object' || Array.isArray(body.privacy) || body.privacy === null) {
      return { ok: false, error: 'Invalid privacy format.' };
    }
    const dmPolicy = VALID_DM_POLICIES.has(body.privacy.dmPolicy) ? body.privacy.dmPolicy : 'everyone';
    updates.privacy = {
      dmPolicy,
      showOnlineStatus: body.privacy.showOnlineStatus !== false,
      hideMarketplacePhone: Boolean(body.privacy.hideMarketplacePhone)
    };
  }

  if (body.preferences !== undefined) {
    if (typeof body.preferences !== 'object' || Array.isArray(body.preferences) || body.preferences === null) {
      return { ok: false, error: 'Invalid preferences format.' };
    }
    updates.preferences = {
      reducedMotion: Boolean(body.preferences.reducedMotion)
    };
  }

  return { ok: true, updates };
}
