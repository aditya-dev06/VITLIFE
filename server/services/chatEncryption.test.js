import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createChatEncryption,
  isEncryptedText,
  isEncryptedBuffer,
  isRealSecret,
  resolveMasterSecret
} from './chatEncryption.js';

const MASTER_SECRET = 'test-master-secret-key-for-vitlife-aes-256-gcm-v2';
const OTHER_SECRET = 'completely-different-secret-key-for-tamper-test';
const silentLogger = { log() {}, warn() {}, error() {} };

test('encryptText / decryptText roundtrip uses random IV and enc:v2 envelope', () => {
  const enc = createChatEncryption({ masterSecret: MASTER_SECRET, logger: silentLogger });
  assert.equal(enc.isEnabled(), true);

  const plain = "Hey! Don't forget tomorrow's BCSE204L quiz 🔐";
  const c1 = enc.encryptText(plain, { purpose: 'chat-msg:general', aad: 'channel=general' });
  const c2 = enc.encryptText(plain, { purpose: 'chat-msg:general', aad: 'channel=general' });

  assert.equal(isEncryptedText(c1), true);
  assert.equal(isEncryptedText(c2), true);
  assert.notEqual(c1, c2, 'Each call must use a fresh random 12-byte IV');
  assert.equal(c1.includes(plain), false);

  assert.equal(enc.decryptText(c1, { purpose: 'chat-msg:general', aad: 'channel=general' }), plain);
  assert.equal(enc.decryptText(c2, { purpose: 'chat-msg:general', aad: 'channel=general' }), plain);
});

test('encryptText rejects cross-channel AAD transplant, wrong key, and tampered auth tag', () => {
  const enc = createChatEncryption({ masterSecret: MASTER_SECRET, logger: silentLogger });
  const other = createChatEncryption({ masterSecret: OTHER_SECRET, logger: silentLogger });

  const ct = enc.encryptText('Secret DM message', {
    purpose: 'chat-msg:dm_24bce1_24bce2',
    aad: 'channel=dm_24bce1_24bce2'
  });

  // Cross-channel transplant fails
  assert.equal(
    enc.decryptText(ct, { purpose: 'chat-msg:general', aad: 'channel=general', fallback: null }),
    null
  );
  // Same purpose, wrong AAD fails
  assert.equal(
    enc.decryptText(ct, { purpose: 'chat-msg:dm_24bce1_24bce2', aad: 'channel=general', fallback: null }),
    null
  );
  // Wrong master secret fails
  assert.equal(
    other.decryptText(ct, { purpose: 'chat-msg:dm_24bce1_24bce2', aad: 'channel=dm_24bce1_24bce2', fallback: null }),
    null
  );
  // Tampered auth tag fails
  const parts = ct.split(':');
  const tagBuf = Buffer.from(parts[3], 'base64url');
  tagBuf[0] ^= 0xff;
  parts[3] = tagBuf.toString('base64url');
  assert.equal(
    enc.decryptText(parts.join(':'), { purpose: 'chat-msg:dm_24bce1_24bce2', aad: 'channel=dm_24bce1_24bce2', fallback: null }),
    null
  );
});

test('encryptBuffer / decryptBuffer wraps binary payloads with VLEC header and rejects tampering', () => {
  const enc = createChatEncryption({ masterSecret: MASTER_SECRET, logger: silentLogger });
  const raw = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 fake-image-bytes', 'binary');

  const cipher = enc.encryptBuffer(raw, { mediaId: 'img_1', channel: 'general', contentType: 'image/webp' });
  assert.equal(isEncryptedBuffer(cipher), true);
  assert.equal(isEncryptedBuffer(raw), false);
  assert.equal(cipher.includes(Buffer.from('WEBPVP8')), false);

  const decrypted = enc.decryptBuffer(cipher, { mediaId: 'img_1', channel: 'general', contentType: 'image/webp' });
  assert.deepEqual(decrypted, raw);

  // Legacy unencrypted buffer passes through cleanly
  assert.deepEqual(enc.decryptBuffer(raw, { mediaId: 'img_1', channel: 'general', contentType: 'image/webp' }), raw);

  // Wrong mediaId or flipped byte fails integrity verification
  assert.throws(() => {
    enc.decryptBuffer(cipher, { mediaId: 'img_2', channel: 'general', contentType: 'image/webp' });
  }, /integrity verification/i);

  const tampered = Buffer.from(cipher);
  tampered[tampered.length - 1] ^= 0x01;
  assert.throws(() => {
    enc.decryptBuffer(tampered, { mediaId: 'img_1', channel: 'general', contentType: 'image/webp' });
  }, /integrity verification/i);
});

test('encryptMessageForStorage & decryptMessageForClient are immutable and handle nested/legacy fields', () => {
  const enc = createChatEncryption({ masterSecret: MASTER_SECRET, logger: silentLogger });

  const original = {
    id: 'msg_1',
    channel: 'dm_24bce1001_24bce1002',
    content: "Let's meet at AB-1",
    replyTo: { author: 'Alice', content: 'Previous secret text' },
    editHistory: [{ content: 'Old typo', editedAt: '2026-12-25T10:00:00.000Z' }],
    blurThumbnail: 'data:image/jpeg;base64,/9j/4AAQ'
  };

  const stored = enc.encryptMessageForStorage(original);
  // Original untouched
  assert.equal(original.content, "Let's meet at AB-1");
  assert.equal(original.replyTo.content, 'Previous secret text');
  assert.equal(original.editHistory[0].content, 'Old typo');
  // Stored copy fully encrypted
  assert.equal(stored.encrypted, true);
  assert.equal(stored.encryptionVersion, 'aes-256-gcm-v2');
  assert.equal(isEncryptedText(stored.content), true);
  assert.equal(isEncryptedText(stored.replyTo.content), true);
  assert.equal(isEncryptedText(stored.editHistory[0].content), true);
  assert.equal(isEncryptedText(stored.blurThumbnail), true);

  const restored = enc.decryptMessageForClient(stored);
  assert.equal(restored.content, original.content);
  assert.equal(restored.replyTo.content, original.replyTo.content);
  assert.equal(restored.editHistory[0].content, original.editHistory[0].content);
  assert.equal(restored.blurThumbnail, original.blurThumbnail);

  // Legacy plaintext and legacy 🔒e2ee: messages pass through unmodified
  const legacy = { id: 'msg_old', channel: 'general', content: 'Hello legacy world' };
  assert.equal(enc.decryptMessageForClient(legacy).content, 'Hello legacy world');
  const legacyE2ee = { id: 'msg_e2ee', channel: 'general', content: '🔒e2ee:aa:bb' };
  assert.equal(enc.decryptMessageForClient(legacyE2ee).content, '🔒e2ee:aa:bb');

  // Corrupt message ciphertext returns safe placeholder instead of crashing
  const broken = { ...stored, content: 'enc:v2:bad:bad:bad' };
  assert.equal(enc.decryptMessageForClient(broken).content, '[Encrypted message unavailable]');
  assert.equal(enc.decryptMessageForClient({ ...stored, blurThumbnail: 'enc:v2:bad:bad:bad' }).blurThumbnail, null);
});

test('disabled encryption service passes data through safely without crashing', () => {
  const disabled = createChatEncryption({ masterSecret: '', logger: silentLogger });
  assert.equal(disabled.isEnabled(), false);
  assert.equal(disabled.encryptText('hi'), 'hi');
  const buf = Buffer.from('abc');
  assert.deepEqual(disabled.encryptBuffer(buf, { mediaId: 'm1' }), buf);
});

test('isRealSecret and resolveMasterSecret skip placeholders and fall through to real secrets', () => {
  assert.equal(isRealSecret(''), false);
  assert.equal(isRealSecret('[SENSITIVE]'), false);
  assert.equal(isRealSecret('your_secret_key_here_123456'), false);
  assert.equal(isRealSecret('short_key'), false);
  assert.equal(isRealSecret('change_me_to_something_random'), false);
  assert.equal(isRealSecret('mongodb+srv://real-cluster-uri-1234567890'), true);

  assert.equal(
    resolveMasterSecret(['', '[SENSITIVE]', 'your_jwt_secret_here', 'mongodb+srv://real-cluster-uri-1234567890']),
    'mongodb+srv://real-cluster-uri-1234567890'
  );
  assert.equal(resolveMasterSecret(['', '[SENSITIVE]', 'placeholder_value_12345']), '');
});
