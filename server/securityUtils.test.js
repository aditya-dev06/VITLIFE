import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeRegExp,
  isSafePlainKey,
  validateMagicBytes,
  createBoundedLruMap,
  isStrongPassword,
  isExactDmParticipant,
  validateProfilePayload,
  getVerifiedMediaMeta,
  isRestrictedChatChannel,
  getPusherChannelName,
  canAuthorizePusherChannel,
  sanitizeChatMessageForViewer,
  isSafeMediaUrl,
  sanitizeChatAttachment,
  sanitizeChatPoll,
  sanitizeChatReplyTo,
  sanitizeChatMarketplaceItem,
  isStrictMessageOwner,
  sanitizePollVoteIndexes,
  getVerifiedChatUploadMeta,
  sanitizeClubSocialLinks,
  canSendDmRequest,
  sanitizeChatRequestForClient,
  clampPagination,
  sanitizeQueryStringFilter,
  sanitizeMarketplaceItemForViewer,
  evaluateAccountLoginLockout,
  computeNextLoginFailureState,
  canManageClubEvent
} from './securityUtils.js';

test('escapeRegExp neutralizes ReDoS and regex injection payloads', () => {
  assert.equal(escapeRegExp('23BCE10001'), '23BCE10001');
  assert.equal(escapeRegExp('.*+?^${}()|[]\\'), '\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
  assert.equal(escapeRegExp(null), '');
  assert.equal(escapeRegExp('a'.repeat(500), 12).length, 12);
});

test('isSafePlainKey rejects prototype pollution keys', () => {
  assert.equal(isSafePlainKey('CSA2001'), true);
  assert.equal(isSafePlainKey('__proto__'), false);
  assert.equal(isSafePlainKey('constructor'), false);
  assert.equal(isSafePlainKey('prototype'), false);
  assert.equal(isSafePlainKey(''), false);
  assert.equal(isSafePlainKey(123), false);
});

test('validateMagicBytes verifies real signatures and blocks disguised HTML/SVG payloads', () => {
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
  const webpHeader = Buffer.from('524946460000000057454250', 'hex');
  const gifHeader = Buffer.from('GIF89a...', 'ascii');
  const htmlSpoof = Buffer.from('<script>alert(1)</script>', 'utf8');
  const svgSpoof = Buffer.from('<svg onload=alert(1)>', 'utf8');

  assert.deepEqual(validateMagicBytes(pngHeader), { valid: true, detectedType: 'png' });
  assert.deepEqual(validateMagicBytes(jpgHeader), { valid: true, detectedType: 'jpeg' });
  assert.deepEqual(validateMagicBytes(webpHeader), { valid: true, detectedType: 'webp' });
  assert.deepEqual(validateMagicBytes(gifHeader), { valid: true, detectedType: 'gif' });
  assert.equal(validateMagicBytes(htmlSpoof).valid, false);
  assert.equal(validateMagicBytes(svgSpoof).valid, false);
  assert.equal(validateMagicBytes(Buffer.from([0x01, 0x02])).valid, false);
});

test('createBoundedLruMap enforces capacity eviction, LRU promotion, and TTL expiration', async () => {
  const cache = createBoundedLruMap(2, 60);
  cache.set('a', 1);
  cache.set('b', 2);
  // Touch 'a' so 'b' becomes LRU
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);

  assert.equal(cache.size, 2);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);

  cache.deleteWhere((val) => val === 3);
  assert.equal(cache.get('c'), undefined);

  // Wait for TTL expiry
  await new Promise((resolve) => setTimeout(resolve, 75));
  assert.equal(cache.get('a'), undefined);
});

test('isStrongPassword enforces full character-class complexity and max length', () => {
  assert.equal(isStrongPassword('Strong@2026'), true);
  assert.equal(isStrongPassword('Valid#Pass99'), true);
  assert.equal(isStrongPassword('weakpass'), false);
  assert.equal(isStrongPassword('NoSpecial123'), false);
  assert.equal(isStrongPassword('Short@1'), false);
  assert.equal(isStrongPassword('A@1a' + 'x'.repeat(200)), false);
});

test('isExactDmParticipant prevents substring impersonation across registration numbers', () => {
  assert.equal(isExactDmParticipant('dm_23bce1001_23bce1099', ['23BCE1001']), true);
  // Prefix/substring match MUST NOT authorize!
  assert.equal(isExactDmParticipant('dm_23bce1001_23bce1099', ['23BCE100']), false);
  assert.equal(isExactDmParticipant('dm_23bce1001_23bce1099', ['23BCE10']), false);
  assert.equal(isExactDmParticipant('general-discussion', ['23BCE1001']), false);
});

test('validateProfilePayload sanitizes nested inputs and strips prototype pollution attempts', () => {
  const maliciousPayload = JSON.parse(`{
    "name": "  Aditya Prakash  ",
    "semester": 14,
    "defaultMess": "mayuri-boys",
    "skillsProgress": { "__proto__": "polluted", "react": "Completed" },
    "timetable": [{ "slot": "a11", "course": "CSE2001", "room": "AB-101" }],
    "attendance": {
      "__proto__": { "attended": 5, "total": 5 },
      "CSE2001": { "attended": 18, "total": 10, "target": 75 }
    },
    "gpaHistory": {
      "currentCgpa": 12.5,
      "completedCredits": 60,
      "courses": [{ "code": "CSE2001", "credits": 4, "grade": "INVALID" }]
    },
    "privacy": { "dmPolicy": "same_batch", "showOnlineStatus": false, "hideMarketplacePhone": true },
    "preferences": { "reducedMotion": true }
  }`);

  const result = validateProfilePayload(maliciousPayload, ['mayuri-boys', 'jmb-boys']);
  assert.equal(result.ok, true);
  assert.equal(result.updates.name, 'Aditya Prakash');
  assert.equal(result.updates.semester, 10);
  assert.equal(result.updates.defaultMess, 'mayuri-boys');
  assert.equal(Object.prototype.hasOwnProperty.call(result.updates.skillsProgress, '__proto__'), false);
  assert.equal(result.updates.skillsProgress.react, 'Completed');
  assert.equal(result.updates.timetable[0].slot, 'A11');
  // attended clamped to <= total
  assert.equal(result.updates.attendance.CSE2001.attended, 10);
  assert.equal(Object.prototype.hasOwnProperty.call(result.updates.attendance, '__proto__'), false);
  assert.equal(result.updates.gpaHistory.currentCgpa, 10);
  assert.equal(result.updates.gpaHistory.courses[0].grade, 'A');
  assert.deepEqual(result.updates.privacy, {
    dmPolicy: 'same_batch',
    showOnlineStatus: false,
    hideMarketplacePhone: true
  });
  assert.deepEqual(result.updates.preferences, { reducedMotion: true });

  const badMess = validateProfilePayload({ defaultMess: 'evil-mess' }, ['mayuri-boys']);
  assert.equal(badMess.ok, false);
});

test('getVerifiedMediaMeta derives canonical extension and MIME from magic bytes', () => {
  assert.deepEqual(getVerifiedMediaMeta('jpeg'), { ext: '.jpg', mime: 'image/jpeg' });
  assert.deepEqual(getVerifiedMediaMeta('png'), { ext: '.png', mime: 'image/png' });
  assert.deepEqual(getVerifiedMediaMeta('webp'), { ext: '.webp', mime: 'image/webp' });
  assert.deepEqual(getVerifiedMediaMeta('gif'), { ext: '.gif', mime: 'image/gif' });
  assert.deepEqual(getVerifiedMediaMeta('pdf'), { ext: '.pdf', mime: 'application/pdf' });
  assert.equal(getVerifiedMediaMeta('svg'), null);
  assert.equal(getVerifiedMediaMeta('html'), null);
  assert.equal(getVerifiedMediaMeta(null), null);
});

test('isRestrictedChatChannel and getPusherChannelName isolate private/batch/user channels', () => {
  assert.equal(isRestrictedChatChannel('general'), false);
  assert.equal(isRestrictedChatChannel('pyq-doubts'), false);
  assert.equal(isRestrictedChatChannel('dm_23bce1001_23bce1002'), true);
  assert.equal(isRestrictedChatChannel('user-23bce1001'), true);
  assert.equal(isRestrictedChatChannel('batch-2024'), true);
  assert.equal(isRestrictedChatChannel('25-batch-lounge'), true);

  assert.equal(getPusherChannelName('general'), 'chat-general');
  assert.equal(getPusherChannelName('dm_23bce1001_23bce1002'), 'private-chat-dm_23bce1001_23bce1002');
  assert.equal(getPusherChannelName('batch-2024'), 'private-chat-batch-2024');
  assert.equal(getPusherChannelName('user-23bce1001'), 'private-chat-user-23bce1001');
});

test('canAuthorizePusherChannel enforces strict self/participant/batch access', () => {
  const user = { email: 'alice@vitbhopal.ac.in', regNo: '23BCE1001', role: 'student' };
  const getPriv = (email) => `private-user-hash-${email.split('@')[0]}`;
  const canAccess = (u, ch) => {
    if (ch.startsWith('dm_')) return isExactDmParticipant(ch, [u.regNo]);
    if (ch === 'batch-2023') return true;
    if (ch === 'batch-2025') return false;
    return true;
  };

  assert.equal(canAuthorizePusherChannel(user, 'private-user-hash-alice', canAccess, getPriv), true);
  assert.equal(canAuthorizePusherChannel(user, 'private-user-hash-bob', canAccess, getPriv), false);
  assert.equal(canAuthorizePusherChannel(user, 'private-chat-user-23bce1001', canAccess, getPriv), true);
  assert.equal(canAuthorizePusherChannel(user, 'private-chat-user-23bce9999', canAccess, getPriv), false);
  assert.equal(canAuthorizePusherChannel(user, 'private-chat-dm_23bce1001_23bce2002', canAccess, getPriv), true);
  assert.equal(canAuthorizePusherChannel(user, 'private-chat-dm_23bce2002_23bce3003', canAccess, getPriv), false);
  assert.equal(canAuthorizePusherChannel(user, 'private-chat-batch-2023', canAccess, getPriv), true);
  assert.equal(canAuthorizePusherChannel(user, 'private-chat-batch-2025', canAccess, getPriv), false);
  assert.equal(canAuthorizePusherChannel(null, 'private-chat-batch-2023', canAccess, getPriv), false);
});

test('sanitizeChatMessageForViewer strips authorEmail for non-admins without mutating source', () => {
  const original = { id: 'm1', author: 'Alice', authorEmail: 'alice@vitbhopal.ac.in', content: 'hi' };
  const publicView = sanitizeChatMessageForViewer(original, { includeEmail: false });
  const adminView = sanitizeChatMessageForViewer(original, { includeEmail: true });

  assert.equal(Object.prototype.hasOwnProperty.call(publicView, 'authorEmail'), false);
  assert.equal(publicView.author, 'Alice');
  assert.equal(adminView.authorEmail, 'alice@vitbhopal.ac.in');
  assert.equal(original.authorEmail, 'alice@vitbhopal.ac.in');
});

test('isSafeMediaUrl and nested chat sanitizers block dangerous schemes and extra fields', () => {
  assert.equal(isSafeMediaUrl('https://cdn.example.com/pic.png'), true);
  assert.equal(isSafeMediaUrl('/uploads/img-123.jpg'), true);
  assert.equal(isSafeMediaUrl('relay://relay_abc-123'), true);
  assert.equal(isSafeMediaUrl('data:image/webp;base64,UklGRh4='), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeMediaUrl('/uploads/../secret.env'), false);

  assert.equal(sanitizeChatAttachment('javascript:alert(1)'), null);
  assert.equal(sanitizeChatAttachment('relay://relay_abc_1'), 'relay://relay_abc_1');
  assert.deepEqual(
    sanitizeChatAttachment({ url: 'https://cdn.example.com/a.png', name: '<b>pic</b>', evilKey: 'x' }),
    { url: 'https://cdn.example.com/a.png', name: '&lt;b&gt;pic&lt;/b&gt;' }
  );

  assert.equal(sanitizeChatPoll({ question: 'One?', options: ['Only one'] }), null);
  assert.deepEqual(
    sanitizeChatPoll({ id: 'p1', question: 'Best mess?', options: ['Mayuri', 'JMB'], votes: ['spoofed'] }),
    { id: 'p1', question: 'Best mess?', options: ['Mayuri', 'JMB'], votes: [], allowMultipleAnswers: false }
  );

  assert.deepEqual(
    sanitizeChatReplyTo({ id: 'r1', author: '<b>Bob</b>', content: 'hello', extra: 1 }),
    { id: 'r1', author: '&lt;b&gt;Bob&lt;/b&gt;', content: 'hello' }
  );

  const safeItem = sanitizeChatMarketplaceItem({
    id: 'i1',
    title: 'Calculator',
    price: -50,
    imageUrl: 'javascript:alert(1)',
    sellerName: 'Bob',
    extra: 'drop'
  });
  assert.equal(safeItem.price, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(safeItem, 'imageUrl'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(safeItem, 'extra'), false);
});

test('isStrictMessageOwner blocks display-name spoofing while allowing immutable owner or admin', () => {
  const msg = { id: 'm1', author: 'u_victim', authorId: 'u_real_owner', authorEmail: 'owner@vitbhopal.ac.in' };
  const imposter = { id: 'u_victim', email: 'attacker@vitbhopal.ac.in', role: 'student' };
  const owner = { id: 'u_real_owner', email: 'owner@vitbhopal.ac.in', role: 'student' };
  const admin = { id: 'u_admin', email: 'admin@vitbhopal.ac.in', role: 'admin' };

  assert.equal(isStrictMessageOwner(msg, imposter), false);
  assert.equal(isStrictMessageOwner(msg, owner), true);
  assert.equal(isStrictMessageOwner(msg, admin), true);
  assert.equal(isStrictMessageOwner(null, owner), false);
});

test('sanitizePollVoteIndexes bounds-checks, deduplicates, and enforces single choice', () => {
  assert.deepEqual(sanitizePollVoteIndexes({ selectedOptionIndexes: [0, 0, 2, -1, 99, '1'] }, 3, true), [0, 2]);
  assert.deepEqual(sanitizePollVoteIndexes({ selectedOptionIndexes: [2, 1] }, 3, false), [2]);
  assert.deepEqual(sanitizePollVoteIndexes(1, 3, false), [1]);
  assert.deepEqual(sanitizePollVoteIndexes(5, 3, false), []);
  assert.deepEqual(sanitizePollVoteIndexes({ selectedOptionIndexes: [0] }, 0, true), []);
});

test('validateMagicBytes and getVerifiedChatUploadMeta verify Office docs and block spoofs', () => {
  const oleHeader = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);
  const zipHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  const htmlSpoof = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

  assert.deepEqual(validateMagicBytes(oleHeader, ['ole', 'zip']), { valid: true, detectedType: 'ole' });
  assert.deepEqual(validateMagicBytes(zipHeader, ['ole', 'zip']), { valid: true, detectedType: 'zip' });
  assert.equal(validateMagicBytes(htmlSpoof, ['ole', 'zip', 'pdf']).valid, false);

  assert.equal(getVerifiedChatUploadMeta('ole', '.doc').mime, 'application/msword');
  assert.equal(getVerifiedChatUploadMeta('ole', '.exe'), null);
  assert.equal(getVerifiedChatUploadMeta('zip', '.docx').ext, '.docx');
  assert.equal(getVerifiedChatUploadMeta('zip', '.jar'), null);
  assert.equal(getVerifiedChatUploadMeta('pdf', '.pdf').isDocument, true);
});

test('sanitizeClubSocialLinks rejects dangerous schemes and accepts HTTP/HTTPS', () => {
  const good = sanitizeClubSocialLinks({
    instagram: 'https://instagram.com/vitclub',
    linkedin: 'https://linkedin.com/company/vitclub'
  });
  assert.equal(good.ok, true);
  assert.equal(good.socialLinks.instagram, 'https://instagram.com/vitclub');

  assert.equal(sanitizeClubSocialLinks({ instagram: 'javascript:alert(1)' }).ok, false);
  assert.equal(sanitizeClubSocialLinks({ linkedin: 'data:text/html,<script>1</script>' }).ok, false);
  assert.equal(sanitizeClubSocialLinks('not-an-object').ok, false);
});

test('canSendDmRequest enforces none, same_batch, everyone, and admin override', () => {
  const getBatch = (u) => (u?.regNo || '').slice(0, 2);
  const s23 = { regNo: '23BCE1001', role: 'student' };
  const s24 = { regNo: '24BCE1001', role: 'student' };
  const admin = { regNo: '21BCE0001', role: 'admin' };

  assert.equal(canSendDmRequest(s23, { regNo: '23BCE2000', privacy: { dmPolicy: 'everyone' } }, getBatch).allowed, true);
  assert.equal(canSendDmRequest(s23, { regNo: '23BCE2000', privacy: { dmPolicy: 'none' } }, getBatch).allowed, false);
  assert.equal(canSendDmRequest(admin, { regNo: '23BCE2000', privacy: { dmPolicy: 'none' } }, getBatch).allowed, true);
  assert.equal(canSendDmRequest(s23, { regNo: '23BCE2000', privacy: { dmPolicy: 'same_batch' } }, getBatch).allowed, true);
  assert.equal(canSendDmRequest(s24, { regNo: '23BCE2000', privacy: { dmPolicy: 'same_batch' } }, getBatch).allowed, false);
});

test('sanitizeChatRequestForClient strips sender and recipient emails', () => {
  const reqObj = { id: 'r1', fromRegNo: '23BCE1001', fromEmail: 'a@vitbhopal.ac.in', toEmail: 'b@vitbhopal.ac.in' };
  const safe = sanitizeChatRequestForClient(reqObj);
  assert.equal(Object.prototype.hasOwnProperty.call(safe, 'fromEmail'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(safe, 'toEmail'), false);
  assert.equal(safe.fromRegNo, '23BCE1001');
  assert.equal(reqObj.toEmail, 'b@vitbhopal.ac.in');
});

test('clampPagination and sanitizeQueryStringFilter prevent unbounded/typed query abuse', () => {
  assert.deepEqual(clampPagination('-5', '999999', { defaultLimit: 20, maxLimit: 100 }), { pageNum: 1, limitNum: 100, skip: 0 });
  assert.deepEqual(clampPagination('3', '25', { defaultLimit: 20, maxLimit: 100 }), { pageNum: 3, limitNum: 25, skip: 50 });
  assert.equal(sanitizeQueryStringFilter(['CSE', 'MAT']), '');
  assert.equal(sanitizeQueryStringFilter({ $ne: '' }), '');
  assert.equal(sanitizeQueryStringFilter('  CSE2001  ', 5), 'CSE20');
});

test('sanitizeMarketplaceItemForViewer hides emails, reports, and respects hideContactPhone', () => {
  const item = {
    id: 'm1',
    title: 'Desk Lamp',
    sellerEmail: 'seller@vitbhopal.ac.in',
    contactPhone: '9999999999',
    hideContactPhone: true,
    reportedBy: ['a@vitbhopal.ac.in']
  };
  const guestView = sanitizeMarketplaceItemForViewer(item, null);
  const peerView = sanitizeMarketplaceItemForViewer(item, { email: 'peer@vitbhopal.ac.in', role: 'student' });
  const ownerView = sanitizeMarketplaceItemForViewer(item, { email: 'seller@vitbhopal.ac.in', role: 'student' });

  assert.equal(Object.prototype.hasOwnProperty.call(guestView, 'reportedBy'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(guestView, 'sellerEmail'), false);
  assert.equal(guestView.contactPhone, '');
  assert.equal(Object.prototype.hasOwnProperty.call(peerView, 'sellerEmail'), false);
  assert.equal(peerView.contactPhone, '');
  assert.equal(ownerView.sellerEmail, 'seller@vitbhopal.ac.in');
  assert.equal(ownerView.contactPhone, '9999999999');
});

test('evaluateAccountLoginLockout and computeNextLoginFailureState enforce per-account brute-force lockout', () => {
  const now = 1_700_000_000_000;
  assert.deepEqual(evaluateAccountLoginLockout({}, now), { locked: false, retryAfterSec: 0 });

  const s1 = computeNextLoginFailureState({ failedLoginAttempts: 6 }, now, { maxAttempts: 8, lockoutMs: 60_000 });
  assert.deepEqual(s1, { failedLoginAttempts: 7, loginLockUntil: null, lockedNow: false });

  const s2 = computeNextLoginFailureState({ failedLoginAttempts: 7 }, now, { maxAttempts: 8, lockoutMs: 60_000 });
  assert.equal(s2.lockedNow, true);
  assert.equal(s2.failedLoginAttempts, 0);
  assert.equal(s2.loginLockUntil, now + 60_000);

  assert.deepEqual(evaluateAccountLoginLockout(s2, now + 10_000), { locked: true, retryAfterSec: 50 });
  assert.deepEqual(evaluateAccountLoginLockout(s2, now + 60_000), { locked: false, retryAfterSec: 0 });
});

test('canManageClubEvent denies demoted club managers even if they created the event', () => {
  const event = { id: 'evt1', clubId: 'club-acm', createdBy: 'alice@vitbhopal.ac.in' };
  assert.equal(canManageClubEvent({ role: 'admin', email: 'root@vitbhopal.ac.in' }, event), true);
  assert.equal(canManageClubEvent({ role: 'club_manager', clubId: 'club-acm', email: 'bob@vitbhopal.ac.in' }, event), true);
  assert.equal(canManageClubEvent({ role: 'club_manager', clubId: 'club-ieee', email: 'alice@vitbhopal.ac.in' }, event), false);
  assert.equal(canManageClubEvent({ role: 'student', email: 'alice@vitbhopal.ac.in' }, event), false);
  assert.equal(canManageClubEvent(null, event), false);
});

test('isSafeMediaUrl allows /api/chat/media/ paths and blocks traversal', () => {
  assert.equal(isSafeMediaUrl('/api/chat/media/relay_123'), true);
  assert.equal(isSafeMediaUrl('/api/chat/media/../secret'), false);
  assert.equal(isSafeMediaUrl('/api/chat/media/foo\\bar'), false);
});
