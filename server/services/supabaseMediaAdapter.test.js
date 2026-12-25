import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRealSupabaseCredential,
  buildObjectPath,
  normalizeSignedUrl,
  createSupabaseMediaAdapter
} from './supabaseMediaAdapter.js';

const FAKE_KEY = 'sb_secret_test_key_abcdefghijklmnopqrstuvwxyz123456';
const BASE_URL = 'https://aqedqrxzbfxqmlplemes.supabase.co';
const silentLogger = { log() {}, warn() {}, error() {} };

test('isRealSupabaseCredential rejects empty, short, and placeholder values', () => {
  assert.equal(isRealSupabaseCredential(''), false);
  assert.equal(isRealSupabaseCredential('short'), false);
  assert.equal(isRealSupabaseCredential('[SENSITIVE]_12345678901234567890'), false);
  assert.equal(isRealSupabaseCredential('your_service_role_key_here_1234567'), false);
  assert.equal(isRealSupabaseCredential('placeholder_value_12345678901234'), false);
  assert.equal(isRealSupabaseCredential(FAKE_KEY), true);
});

test('buildObjectPath sanitizes channels, ids, and maps MIME extensions', () => {
  assert.equal(buildObjectPath('general', 'relay_abc1', 'image/webp'), 'general/relay_abc1.webp');
  assert.equal(buildObjectPath('dm/24bce1001..24bce1002', 'img-9', 'image/jpeg'), 'dm_24bce1001__24bce1002/img-9.jpg');
  assert.equal(buildObjectPath('', 'doc_1', 'application/pdf'), 'general/doc_1.pdf');
  assert.equal(buildObjectPath('batch 2024', 'note_1', 'audio/webm;codecs=opus'), 'batch_2024/note_1.webm');
});

test('normalizeSignedUrl handles all Supabase Storage response formats', () => {
  assert.equal(
    normalizeSignedUrl(BASE_URL, '/object/sign/chat-media/general/a.webp?token=abc'),
    `${BASE_URL}/storage/v1/object/sign/chat-media/general/a.webp?token=abc`
  );
  assert.equal(
    normalizeSignedUrl(BASE_URL, '/storage/v1/object/sign/chat-media/general/a.webp?token=xyz'),
    `${BASE_URL}/storage/v1/object/sign/chat-media/general/a.webp?token=xyz`
  );
  assert.equal(
    normalizeSignedUrl(BASE_URL, 'https://other.supabase.co/storage/v1/object/sign/chat-media/a.webp?t=1'),
    'https://other.supabase.co/storage/v1/object/sign/chat-media/a.webp?t=1'
  );
  assert.equal(normalizeSignedUrl(BASE_URL, ''), '');
});

test('createSupabaseMediaAdapter reports unconfigured for missing or placeholder credentials', () => {
  const unconf = createSupabaseMediaAdapter({ supabaseUrl: '', serviceRoleKey: '', logger: silentLogger });
  assert.equal(unconf.isConfigured(), false);

  const placeholder = createSupabaseMediaAdapter({
    supabaseUrl: BASE_URL,
    serviceRoleKey: 'your_service_role_key_placeholder_1234',
    logger: silentLogger
  });
  assert.equal(placeholder.isConfigured(), false);

  const httpOnly = createSupabaseMediaAdapter({
    supabaseUrl: 'http://insecure.supabase.co',
    serviceRoleKey: FAKE_KEY,
    logger: silentLogger
  });
  assert.equal(httpOnly.isConfigured(), false);
});

test('uploadObject uploads binary and upserts metadata row in Postgres', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      text: async () => '',
      json: async () => ({})
    };
  };

  const adapter = createSupabaseMediaAdapter({
    supabaseUrl: BASE_URL,
    serviceRoleKey: FAKE_KEY,
    bucket: 'chat-media',
    fetchImpl,
    logger: silentLogger
  });
  assert.equal(adapter.isConfigured(), true);

  const res = await adapter.uploadObject({
    mediaId: 'relay_sb_1',
    buffer: Buffer.from([1, 2, 3, 4]),
    contentType: 'image/webp',
    channel: 'general',
    ownerEmail: 'Alice@VitBhopal.ac.in',
    fileName: 'photo.webp',
    blurThumbnail: 'data:image/jpeg;base64,/9j/',
    createdAt: '2026-12-25T20:00:00.000Z'
  });

  assert.deepEqual(res, {
    storage: 'supabase',
    bucket: 'chat-media',
    objectPath: 'general/relay_sb_1.webp',
    encrypted: false
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, `${BASE_URL}/storage/v1/object/chat-media/general/relay_sb_1.webp`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${FAKE_KEY}`);
  assert.equal(calls[0].init.headers['Content-Type'], 'image/webp');
  assert.equal(calls[1].url, `${BASE_URL}/rest/v1/chat_media?on_conflict=media_id`);
  const parsedBody = JSON.parse(calls[1].init.body);
  assert.equal(parsedBody.media_id, 'relay_sb_1');
  assert.equal(parsedBody.owner_email, 'alice@vitbhopal.ac.in');
  assert.equal(parsedBody.object_path, 'general/relay_sb_1.webp');
});

test('uploadObject scrubs serviceRoleKey on errors and tolerates metadata failure', async () => {
  const errFetch = async () => ({
    ok: false,
    status: 403,
    text: async () => `invalid key ${FAKE_KEY}`
  });
  const failing = createSupabaseMediaAdapter({
    supabaseUrl: BASE_URL,
    serviceRoleKey: FAKE_KEY,
    fetchImpl: errFetch,
    logger: silentLogger
  });

  await assert.rejects(
    () => failing.uploadObject({ mediaId: 'm1', buffer: Buffer.from('x'), contentType: 'image/png', channel: 'general' }),
    (err) => {
      assert.equal(err.message.includes(FAKE_KEY), false);
      assert.match(err.message, /\[REDACTED\]/);
      assert.equal(err.statusCode, 403);
      return true;
    }
  );

  let step = 0;
  const metaFailFetch = async () => {
    step += 1;
    if (step === 1) return { ok: true, status: 200, text: async () => '' };
    return { ok: false, status: 500, text: async () => 'db busy' };
  };
  const partial = createSupabaseMediaAdapter({
    supabaseUrl: BASE_URL,
    serviceRoleKey: FAKE_KEY,
    fetchImpl: metaFailFetch,
    logger: silentLogger
  });
  const res = await partial.uploadObject({
    mediaId: 'm2',
    buffer: Buffer.from('x'),
    contentType: 'image/png',
    channel: 'general',
    ownerEmail: 'a@vitbhopal.ac.in'
  });
  assert.equal(res.storage, 'supabase');
  assert.equal(res.objectPath, 'general/m2.png');
});

test('createSignedUrl normalizes relative path and getMetadata maps row fields', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('/object/sign/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ signedURL: '/object/sign/chat-media/general/m1.webp?token=tok123' })
      };
    }
    if (url.includes('/rest/v1/chat_media')) {
      return {
        ok: true,
        status: 200,
        json: async () => ([{
          media_id: 'm1',
          channel: 'general',
          owner_email: 'alice@vitbhopal.ac.in',
          content_type: 'image/webp',
          file_name: 'pic.webp',
          size_bytes: 1234,
          bucket: 'chat-media',
          object_path: 'general/m1.webp',
          blur_thumbnail: 'data:image/jpeg;base64,/9j/',
          created_at: '2026-12-25T20:00:00.000Z'
        }])
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const adapter = createSupabaseMediaAdapter({
    supabaseUrl: BASE_URL,
    serviceRoleKey: FAKE_KEY,
    signedUrlTtlSeconds: 1800,
    fetchImpl,
    logger: silentLogger
  });

  const signed = await adapter.createSignedUrl('general/m1.webp');
  assert.equal(signed.signedUrl, `${BASE_URL}/storage/v1/object/sign/chat-media/general/m1.webp?token=tok123`);
  assert.equal(signed.expiresIn, 1800);

  const meta = await adapter.getMetadata('m1');
  assert.equal(meta.mediaId, 'm1');
  assert.equal(meta.storage, 'supabase');
  assert.equal(meta.ownerEmail, 'alice@vitbhopal.ac.in');
  assert.equal(meta.objectPath, 'general/m1.webp');
  assert.equal(meta.sizeBytes, 1234);
});
