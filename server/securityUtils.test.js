import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeRegExp,
  isSafePlainKey,
  validateMagicBytes,
  createBoundedLruMap,
  isStrongPassword,
  isExactDmParticipant,
  validateProfilePayload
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
