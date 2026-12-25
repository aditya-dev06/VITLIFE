import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALLOWED_MEDIA_TYPES,
  MAX_MEDIA_BINARY_BYTES,
  MAX_MEDIA_DATA_URL_LENGTH,
  REDIS_CACHE_MAX_BYTES,
  createChatMediaStore,
  authorizeMediaAccess,
  parseDataUrl,
  ensureChatMediaIndexes
} from './chatMediaStore.js';
import { registerChatMediaRoutes } from '../routes/chatMediaRoutes.js';
import { createChatEncryption, isEncryptedBuffer, isEncryptedText } from './chatEncryption.js';

// Minimal valid magic-byte fixtures
const JPEG_BUF = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const PNG_BUF = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const GIF_BUF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const WEBP_BUF = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20
]);
const PDF_BUF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const AUDIO_WEBM_BUF = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
const DOC_OLE_BUF = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
const DOCX_ZIP_BUF = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

const toDataUrl = (buf, mime) => `data:${mime};base64,${buf.toString('base64')}`;

const silentLogger = {
  log() {},
  warn() {},
  error() {}
};

function createMockDb() {
  const collections = new Map();
  const indexes = new Map();

  const getCol = (name) => {
    if (!collections.has(name)) collections.set(name, new Map());
    if (!indexes.has(name)) indexes.set(name, []);
    const docs = collections.get(name);
    const colIndexes = indexes.get(name);

    return {
      async createIndex(keys, options = {}) {
        colIndexes.push({ keys, options });
        return options.name || JSON.stringify(keys);
      },
      async findOne(query) {
        if (query.mediaId !== undefined) {
          const doc = docs.get(query.mediaId);
          return doc ? { ...doc } : null;
        }
        return null;
      },
      async updateOne(filter, update, options = {}) {
        const key = filter.mediaId;
        const existing = docs.get(key);
        if (!existing && !options.upsert) {
          return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
        }
        const nextDoc = { ...(existing || {}), ...(update.$set || {}) };
        docs.set(key, nextDoc);
        return { matchedCount: existing ? 1 : 0, modifiedCount: existing ? 1 : 0, upsertedCount: existing ? 0 : 1 };
      },
      async insertOne(doc) {
        const key = doc.filename || doc.mediaId || String(docs.size + 1);
        docs.set(key, { ...doc });
        return { insertedId: key };
      }
    };
  };

  return {
    collection: getCol,
    _collections: collections,
    _indexes: indexes
  };
}

function createMockRedis() {
  const kv = new Map();
  const setexCalls = [];
  const getCalls = [];

  return {
    kv,
    setexCalls,
    getCalls,
    async get(key) {
      getCalls.push(key);
      return kv.has(key) ? kv.get(key) : null;
    },
    async setex(key, ttl, value) {
      setexCalls.push({ key, ttl, value });
      kv.set(key, value);
      return 'OK';
    }
  };
}

const safePath = (baseDir, userInput) => {
  const sanitized = path.basename(String(userInput).replace(/\\/g, '/'));
  const resolved = path.resolve(baseDir, sanitized);
  const resolvedBase = path.resolve(baseDir);
  if (!resolved.startsWith(resolvedBase + path.sep) && resolved !== resolvedBase) {
    throw new Error('Path traversal attempt blocked');
  }
  return resolved;
};

const canAccessChannel = (user, channel) => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (channel.startsWith('dm_')) {
    const idPart = user.regNo ? user.regNo.toLowerCase() : '';
    return channel.toLowerCase().split('_').includes(idPart);
  }
  return true;
};

function createMockExpressApp() {
  const routes = new Map();
  const register = (method) => (routePath, ...handlers) => {
    routes.set(`${method} ${routePath}`, handlers);
  };
  return {
    routes,
    post: register('POST'),
    get: register('GET'),
    async dispatch(method, routePath, reqOverrides = {}) {
      const handlers = routes.get(`${method} ${routePath}`);
      if (!handlers) {
        throw new Error(`Route not found: ${method} ${routePath}`);
      }

      const headers = new Map();
      const res = {
        statusCode: 200,
        body: undefined,
        redirectUrl: null,
        headers,
        set(k, v) {
          headers.set(k.toLowerCase(), v);
          return res;
        },
        status(code) {
          res.statusCode = code;
          return res;
        },
        json(payload) {
          res.body = payload;
          return res;
        },
        send(payload) {
          res.body = payload;
          return res;
        },
        redirect(code, url) {
          res.statusCode = code;
          res.redirectUrl = url;
          return res;
        }
      };

      const req = {
        params: {},
        query: {},
        body: {},
        headers: {},
        user: null,
        file: null,
        ...reqOverrides
      };

      let idx = 0;
      const next = async (err) => {
        if (err) throw err;
        const fn = handlers[idx++];
        if (fn) {
          return await fn(req, res, next);
        }
      };

      await next();
      return res;
    }
  };
}

// ---------------------------------------------------------------------------
// Constants & Helpers
// ---------------------------------------------------------------------------

test('exports required constants and immutable ALLOWED_MEDIA_TYPES', () => {
  assert.equal(MAX_MEDIA_BINARY_BYTES, 3.5 * 1024 * 1024);
  assert.equal(MAX_MEDIA_DATA_URL_LENGTH, 5 * 1024 * 1024);
  assert.equal(REDIS_CACHE_MAX_BYTES, 512 * 1024);

  const expected = [
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg',
    'application/pdf'
  ];
  for (const mime of expected) {
    assert.equal(ALLOWED_MEDIA_TYPES.has(mime), true, `Missing ${mime}`);
  }
  assert.equal(ALLOWED_MEDIA_TYPES.has('image/svg+xml'), false);
  assert.throws(() => ALLOWED_MEDIA_TYPES.add('text/html'), TypeError);
});

test('parseDataUrl decodes valid data URIs (including audio codecs) and rejects malformed inputs', () => {
  const imgParsed = parseDataUrl(toDataUrl(PNG_BUF, 'image/png'));
  assert.ok(imgParsed);
  assert.equal(imgParsed.mime, 'image/png');
  assert.deepEqual(imgParsed.buffer, PNG_BUF);

  const audioParsed = parseDataUrl(`data:audio/webm;codecs=opus;base64,${AUDIO_WEBM_BUF.toString('base64')}`);
  assert.ok(audioParsed);
  assert.equal(audioParsed.mime, 'audio/webm');
  assert.deepEqual(audioParsed.buffer, AUDIO_WEBM_BUF);

  assert.equal(parseDataUrl('not-a-data-url'), null);
  assert.equal(parseDataUrl('data:image/png;base64,!!!invalid!!!'), null);
  assert.equal(parseDataUrl('data:text/plain,hello'), null);
  assert.equal(parseDataUrl('data:image/png;base64,'), null);
});

test('ensureChatMediaIndexes creates unique mediaId, channel/createdAt, and ownerEmail indexes', async () => {
  const db = createMockDb();
  const ok = await ensureChatMediaIndexes(db);
  assert.equal(ok, true);

  const created = db._indexes.get('chat_media');
  assert.equal(created.length, 3);
  assert.deepEqual(created[0].keys, { mediaId: 1 });
  assert.equal(created[0].options.unique, true);
  assert.deepEqual(created[1].keys, { channel: 1, createdAt: -1 });
  assert.deepEqual(created[2].keys, { ownerEmail: 1 });

  assert.equal(await ensureChatMediaIndexes(null), false);
});

test('authorizeMediaAccess enforces admin, channel ACL, and owner-only rules', () => {
  const admin = { email: 'admin@vitbhopal.ac.in', role: 'admin' };
  const alice = { email: 'alice@vitbhopal.ac.in', role: 'student', regNo: '23bce1001' };
  const bob = { email: 'bob@vitbhopal.ac.in', role: 'student', regNo: '23bce1002' };

  const dmItem = { channel: 'dm_23bce1001_23bce1003', ownerEmail: 'alice@vitbhopal.ac.in' };
  assert.equal(authorizeMediaAccess(dmItem, alice, canAccessChannel), true);
  assert.equal(authorizeMediaAccess(dmItem, bob, canAccessChannel), false);
  assert.equal(authorizeMediaAccess(dmItem, admin, canAccessChannel), true);

  const privateItem = { channel: null, ownerEmail: 'Alice@vitbhopal.ac.in' };
  assert.equal(authorizeMediaAccess(privateItem, alice, canAccessChannel), true);
  assert.equal(authorizeMediaAccess(privateItem, bob, canAccessChannel), false);
  assert.equal(authorizeMediaAccess(privateItem, admin, canAccessChannel), true);

  assert.equal(authorizeMediaAccess(null, alice, canAccessChannel), false);
  assert.equal(authorizeMediaAccess(privateItem, null, canAccessChannel), false);
  assert.equal(authorizeMediaAccess(dmItem, alice, undefined), false);
});

// ---------------------------------------------------------------------------
// Storage Service Tests
// ---------------------------------------------------------------------------

test('stores media persistently in MongoDB when Cloudinary is not configured', async () => {
  const db = createMockDb();
  const redis = createMockRedis();
  const store = createChatMediaStore({
    getDb: () => db,
    getRedis: () => redis,
    isCloudinaryConfigured: false,
    isVercel: true,
    logger: silentLogger
  });

  const saved = await store.storeMedia({
    id: 'relay_webp_1',
    data: toDataUrl(WEBP_BUF, 'image/webp'),
    contentType: 'image/webp',
    channel: 'general',
    ownerEmail: 'Alice@vitbhopal.ac.in',
    fileName: 'campus.webp',
    blurThumbnail: toDataUrl(JPEG_BUF, 'image/jpeg')
  });

  assert.equal(saved.id, 'relay_webp_1');
  assert.equal(saved.mediaId, 'relay_webp_1');
  assert.equal(saved.url, 'relay://relay_webp_1');
  assert.equal(saved.mediaUrl, '/api/chat/media/relay_webp_1');
  assert.equal(saved.storage, 'mongodb');
  assert.equal(saved.remoteUrl, null);
  assert.equal(saved.contentType, 'image/webp');
  assert.equal(saved.sizeBytes, WEBP_BUF.length);
  assert.equal(saved.fileName, 'campus.webp');

  const doc = db._collections.get('chat_media').get('relay_webp_1');
  assert.ok(doc);
  assert.equal(doc.storage, 'mongodb');
  assert.equal(doc.ownerEmail, 'alice@vitbhopal.ac.in');
  assert.equal(doc.data, toDataUrl(WEBP_BUF, 'image/webp'));

  assert.equal(redis.setexCalls.length, 1);
  assert.equal(redis.setexCalls[0].key, 'relay:relay_webp_1');
  assert.equal(redis.setexCalls[0].ttl, 604800);
});

test('supports PDF, GIF, WebP, JPEG, PNG, and audio payloads with Cloudinary resource types', async () => {
  const db = createMockDb();
  const uploads = [];
  const store = createChatMediaStore({
    getDb: () => db,
    isCloudinaryConfigured: true,
    uploadToCloudinary: async (buffer, folder, resourceType, extraOptions) => {
      uploads.push({ len: buffer.length, folder, resourceType, extraOptions });
      return `https://res.cloudinary.com/demo/${resourceType}/upload/vitlife_chat_media/${uploads.length}`;
    },
    isVercel: true,
    logger: silentLogger
  });

  const pdf = await store.storeMedia({
    id: 'doc_1',
    buffer: PDF_BUF,
    contentType: 'application/pdf',
    channel: 'general',
    ownerEmail: 'a@vitbhopal.ac.in',
    fileName: 'syllabus.pdf'
  });
  const gif = await store.storeMedia({
    id: 'gif_1',
    buffer: GIF_BUF,
    contentType: 'image/gif',
    channel: 'general',
    ownerEmail: 'a@vitbhopal.ac.in',
    fileName: 'party.gif'
  });
  const audio = await store.storeMedia({
    id: 'aud_1',
    buffer: AUDIO_WEBM_BUF,
    contentType: 'audio/webm;codecs=opus',
    channel: 'general',
    ownerEmail: 'a@vitbhopal.ac.in',
    fileName: 'voice.webm'
  });

  assert.equal(pdf.storage, 'cloudinary');
  assert.equal(gif.storage, 'cloudinary');
  assert.equal(audio.storage, 'cloudinary');
  assert.equal(audio.contentType, 'audio/webm');

  assert.equal(uploads[0].folder, 'vitlife_chat_media');
  assert.equal(uploads[0].resourceType, 'raw');
  assert.deepEqual(uploads[0].extraOptions, { public_id: 'doc_1.pdf', resource_type: 'raw' });

  assert.equal(uploads[1].folder, 'vitlife_chat_media');
  assert.equal(uploads[1].resourceType, 'image');

  assert.equal(uploads[2].folder, 'vitlife_chat_media');
  assert.equal(uploads[2].resourceType, 'video');

  const pdfDoc = db._collections.get('chat_media').get('doc_1');
  assert.equal(pdfDoc.storage, 'cloudinary');
  assert.equal(pdfDoc.data, undefined);
  assert.ok(pdfDoc.url.startsWith('https://res.cloudinary.com/'));
});

test('falls back to MongoDB when Cloudinary throws', async () => {
  const db = createMockDb();
  const warnings = [];
  const store = createChatMediaStore({
    getDb: () => db,
    isCloudinaryConfigured: true,
    uploadToCloudinary: async () => {
      throw new Error('Cloudinary 503 outage');
    },
    isVercel: true,
    logger: { log() {}, error() {}, warn: (...args) => warnings.push(args.join(' ')) }
  });

  const saved = await store.storeMedia({
    id: 'fallback_1',
    buffer: PNG_BUF,
    contentType: 'image/png',
    channel: 'general',
    ownerEmail: 'student@vitbhopal.ac.in',
    fileName: 'diagram.png'
  });

  assert.equal(saved.storage, 'mongodb');
  assert.equal(saved.remoteUrl, null);
  assert.equal(warnings.length > 0, true);
  assert.equal(db._collections.get('chat_media').get('fallback_1').storage, 'mongodb');
});

test('preserves Cloudinary upload if MongoDB metadata persist fails and rejects >3.5 MB binary (413)', async () => {
  const failingDb = {
    collection: () => ({
      findOne: async () => null,
      updateOne: async () => { throw new Error('MongoDB transient failure'); }
    })
  };
  const store = createChatMediaStore({
    getDb: () => failingDb,
    isCloudinaryConfigured: true,
    uploadToCloudinary: async () => 'https://res.cloudinary.com/demo/image/upload/vitlife_chat_media/ok.png',
    isVercel: true,
    logger: silentLogger
  });

  const saved = await store.storeMedia({
    id: 'cloud_survives_db_err',
    buffer: PNG_BUF,
    contentType: 'image/png',
    ownerEmail: 'student@vitbhopal.ac.in'
  });
  assert.equal(saved.storage, 'cloudinary');
  assert.equal(saved.remoteUrl, 'https://res.cloudinary.com/demo/image/upload/vitlife_chat_media/ok.png');

  await assert.rejects(
    () => store.storeMedia({
      id: 'too_big_bin',
      buffer: Buffer.concat([PNG_BUF, Buffer.alloc(MAX_MEDIA_BINARY_BYTES)]),
      contentType: 'image/png',
      ownerEmail: 'student@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 413
  );
});

test('rejects spoofed payloads and disallowed MIME types with statusCode 400', async () => {
  const db = createMockDb();
  const store = createChatMediaStore({ getDb: () => db, logger: silentLogger });

  await assert.rejects(
    () => store.storeMedia({
      id: 'spoof_html',
      buffer: Buffer.from('<script>alert(1)</script>'),
      contentType: 'image/png',
      ownerEmail: 'a@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () => store.storeMedia({
      id: 'spoof_svg',
      data: toDataUrl(Buffer.from('<svg onload=alert(1)>'), 'image/svg+xml'),
      ownerEmail: 'a@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () => store.storeMedia({
      id: 'spoof_pdf_as_png',
      buffer: PDF_BUF,
      contentType: 'image/png',
      ownerEmail: 'a@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () => store.storeMedia({
      id: 'spoof_audio_markup',
      buffer: Buffer.from('<svg onload=alert(1)>'),
      contentType: 'audio/webm',
      ownerEmail: 'a@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () => store.storeMedia({
      id: '../traversal',
      buffer: PNG_BUF,
      contentType: 'image/png',
      ownerEmail: 'a@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 400
  );
});

test('enforces cross-user mediaId conflict (409) across LRU, Redis, and MongoDB', async () => {
  const db = createMockDb();
  const redis = createMockRedis();
  const store1 = createChatMediaStore({ getDb: () => db, getRedis: () => redis, logger: silentLogger });

  await store1.storeMedia({
    id: 'shared_id_1',
    buffer: PNG_BUF,
    contentType: 'image/png',
    ownerEmail: 'Alice@vitbhopal.ac.in'
  });

  // 1. LRU conflict
  await assert.rejects(
    () => store1.storeMedia({
      id: 'shared_id_1',
      buffer: PNG_BUF,
      contentType: 'image/png',
      ownerEmail: 'bob@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 409
  );

  // Same owner (case-insensitive trimmed) succeeds
  const overwrite = await store1.storeMedia({
    id: 'shared_id_1',
    buffer: JPEG_BUF,
    contentType: 'image/jpeg',
    ownerEmail: '  alice@vitbhopal.ac.in  '
  });
  assert.equal(overwrite.contentType, 'image/jpeg');

  // 2. Redis conflict on fresh store without DB
  const redisOnly = createMockRedis();
  redisOnly.kv.set('relay:redis_owned', JSON.stringify({ ownerEmail: 'owner@vitbhopal.ac.in' }));
  const storeRedis = createChatMediaStore({ getDb: () => null, getRedis: () => redisOnly, isVercel: true, logger: silentLogger });
  await assert.rejects(
    () => storeRedis.storeMedia({
      id: 'redis_owned',
      buffer: PNG_BUF,
      contentType: 'image/png',
      ownerEmail: 'intruder@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 409
  );

  // 3. MongoDB conflict on fresh store without Redis
  const storeDb = createChatMediaStore({ getDb: () => db, getRedis: () => null, isVercel: true, logger: silentLogger });
  await assert.rejects(
    () => storeDb.storeMedia({
      id: 'shared_id_1',
      buffer: PNG_BUF,
      contentType: 'image/png',
      ownerEmail: 'mallory@vitbhopal.ac.in'
    }),
    (err) => err.statusCode === 409
  );
});

test('skips Redis mirroring when serialized payload exceeds REDIS_CACHE_MAX_BYTES', async () => {
  const db = createMockDb();
  const redis = createMockRedis();
  const store = createChatMediaStore({ getDb: () => db, getRedis: () => redis, isVercel: true, logger: silentLogger });

  const largeJpeg = Buffer.concat([JPEG_BUF, Buffer.alloc(450 * 1024, 0x11)]);
  await store.storeMedia({
    id: 'big_img_1',
    buffer: largeJpeg,
    contentType: 'image/jpeg',
    ownerEmail: 'alice@vitbhopal.ac.in'
  });

  assert.equal(redis.setexCalls.length, 0);
  assert.ok(db._collections.get('chat_media').get('big_img_1'));
});

test('reads through LRU -> Redis -> MongoDB -> legacy disk and keeps cached records immutable', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitlife-media-test-'));
  try {
    const db = createMockDb();
    const redis = createMockRedis();

    // Seed MongoDB directly
    await db.collection('chat_media').updateOne(
      { mediaId: 'mongo_only' },
      {
        $set: {
          mediaId: 'mongo_only',
          channel: 'general',
          ownerEmail: 'alice@vitbhopal.ac.in',
          contentType: 'image/png',
          fileName: 'db.png',
          sizeBytes: PNG_BUF.length,
          storage: 'mongodb',
          data: toDataUrl(PNG_BUF, 'image/png'),
          createdAt: new Date().toISOString()
        }
      },
      { upsert: true }
    );

    // Seed Redis directly
    redis.kv.set('relay:redis_only', JSON.stringify({
      mediaId: 'redis_only',
      channel: 'general',
      ownerEmail: 'alice@vitbhopal.ac.in',
      contentType: 'image/gif',
      data: toDataUrl(GIF_BUF, 'image/gif'),
      storage: 'mongodb',
      timestamp: Date.now()
    }));

    // Seed legacy disk JSON
    fs.writeFileSync(
      path.join(tmpDir, 'disk_only.json'),
      JSON.stringify({
        data: toDataUrl(WEBP_BUF, 'image/webp'),
        contentType: 'image/webp',
        ownerEmail: 'alice@vitbhopal.ac.in',
        channel: 'general',
        timestamp: Date.now()
      })
    );

    const store = createChatMediaStore({
      getDb: () => db,
      getRedis: () => redis,
      relayStorageDir: tmpDir,
      safePath,
      isVercel: false,
      logger: silentLogger
    });

    const fromRedis = await store.getMedia('redis_only');
    assert.equal(fromRedis.contentType, 'image/gif');
    assert.equal(redis.getCalls.length, 1);

    // Second read hits LRU (no extra Redis call)
    const fromLru = await store.getMedia('redis_only');
    assert.equal(redis.getCalls.length, 1);

    // Mutating returned object must NOT mutate cached entry
    fromLru.ownerEmail = 'evil@vitbhopal.ac.in';
    const freshCheck = await store.getMedia('redis_only');
    assert.equal(freshCheck.ownerEmail, 'alice@vitbhopal.ac.in');

    // MongoDB read populates LRU
    const fromDb = await store.getMedia('mongo_only');
    assert.equal(fromDb.storage, 'mongodb');
    assert.equal(fromDb.fileName, 'db.png');

    // Disk fallback read populates LRU
    const fromDisk = await store.getMedia('disk_only');
    assert.equal(fromDisk.storage, 'legacy');
    assert.equal(fromDisk.contentType, 'image/webp');

    // Missing returns null
    assert.equal(await store.getMedia('does_not_exist'), null);
    assert.equal(await store.getMedia('../bad'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('falls back to local disk only when MongoDB is unavailable and !isVercel', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitlife-disk-fb-'));
  try {
    const localStore = createChatMediaStore({
      getDb: () => null,
      getRedis: () => null,
      relayStorageDir: tmpDir,
      safePath,
      isVercel: false,
      logger: silentLogger
    });
    const saved = await localStore.storeMedia({
      id: 'local_1',
      buffer: PNG_BUF,
      contentType: 'image/png',
      ownerEmail: 'a@vitbhopal.ac.in'
    });
    assert.equal(saved.storage, 'disk');
    assert.equal(fs.existsSync(path.join(tmpDir, 'local_1.json')), true);

    const vercelStore = createChatMediaStore({
      getDb: () => null,
      getRedis: () => null,
      relayStorageDir: tmpDir,
      safePath,
      isVercel: true,
      logger: silentLogger
    });
    await assert.rejects(
      () => vercelStore.storeMedia({
        id: 'vercel_fail',
        buffer: PNG_BUF,
        contentType: 'image/png',
        ownerEmail: 'a@vitbhopal.ac.in'
      }),
      (err) => err.statusCode === 503
    );
    assert.equal(fs.existsSync(path.join(tmpDir, 'vercel_fail.json')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Express Route Tests
// ---------------------------------------------------------------------------

test('registerChatMediaRoutes handles relay, binary stream, Cloudinary redirect, upload, and GIFs', async () => {
  const db = createMockDb();
  const app = createMockExpressApp();
  const alice = { email: 'alice@vitbhopal.ac.in', role: 'student', regNo: '23bce1001' };
  const bob = { email: 'bob@vitbhopal.ac.in', role: 'student', regNo: '23bce1002' };
  const faculty = { email: 'prof@vitbhopal.ac.in', role: 'faculty' };

  const store = createChatMediaStore({
    getDb: () => db,
    isCloudinaryConfigured: false,
    isVercel: true,
    logger: silentLogger
  });

  const noopMiddleware = (_req, _res, next) => next();
  const mockUpload = { single: () => noopMiddleware };

  registerChatMediaRoutes(app, {
    authenticate: noopMiddleware,
    uploadsLimiter: noopMiddleware,
    upload: mockUpload,
    chatMediaStore: store,
    canAccessChannel,
    isFacultyAccount: (u) => u?.role === 'faculty',
    sanitizeString: (s, max = 100) => String(s || '').trim().slice(0, max),
    searchGifs: async ({ q, category }) => ({
      source: 'curated',
      categories: ['Trending', 'Funny'],
      gifs: [{ id: 'g1', title: `${q || category || 'hi'}`, url: 'https://i.giphy.com/test.gif' }]
    }),
    gifCategories: ['Trending', 'Funny'],
    getDb: () => db,
    isVercel: true
  });

  // POST /api/relay (DM access denied for Bob)
  const denyPost = await app.dispatch('POST', '/api/relay', {
    user: bob,
    body: {
      id: 'dm_img_1',
      data: toDataUrl(WEBP_BUF, 'image/webp'),
      contentType: 'image/webp',
      channel: 'dm_23bce1001_23bce1003'
    }
  });
  assert.equal(denyPost.statusCode, 403);

  // POST /api/relay (Alice allowed)
  const okPost = await app.dispatch('POST', '/api/relay', {
    user: alice,
    body: {
      id: 'dm_img_1',
      data: toDataUrl(WEBP_BUF, 'image/webp'),
      contentType: 'image/webp',
      channel: 'dm_23bce1001_23bce1003',
      fileName: 'secret.webp'
    }
  });
  assert.equal(okPost.statusCode, 200);
  assert.equal(okPost.body.success, true);
  assert.equal(okPost.body.url, 'relay://dm_img_1');
  assert.equal(okPost.body.mediaUrl, '/api/chat/media/dm_img_1');
  assert.equal(okPost.body.storage, 'mongodb');

  // GET /api/relay/:id ACL enforced
  const denyGet = await app.dispatch('GET', '/api/relay/:id', {
    user: bob,
    params: { id: 'dm_img_1' }
  });
  assert.equal(denyGet.statusCode, 403);

  const okGet = await app.dispatch('GET', '/api/relay/:id', {
    user: alice,
    params: { id: 'dm_img_1' }
  });
  assert.equal(okGet.statusCode, 200);
  assert.equal(okGet.body.data, toDataUrl(WEBP_BUF, 'image/webp'));
  assert.equal(okGet.body.storage, 'mongodb');
  assert.equal(okGet.body.fileName, 'secret.webp');

  // GET /api/chat/media/:id streams inline image with security headers
  const streamRes = await app.dispatch('GET', '/api/chat/media/:id', {
    user: alice,
    params: { id: 'dm_img_1' }
  });
  assert.equal(streamRes.statusCode, 200);
  assert.deepEqual(streamRes.body, WEBP_BUF);
  assert.equal(streamRes.headers.get('content-type'), 'image/webp');
  assert.equal(streamRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(streamRes.headers.get('cache-control'), 'private, max-age=86400');
  assert.match(streamRes.headers.get('content-disposition'), /^inline;/);

  // POST /api/chat/upload rejects faculty
  const facultyRes = await app.dispatch('POST', '/api/chat/upload', {
    user: faculty,
    body: { channel: 'general' },
    file: { originalname: 'notes.pdf', buffer: PDF_BUF }
  });
  assert.equal(facultyRes.statusCode, 403);

  // POST /api/chat/upload persists PDF and GET /api/chat/media/:id forces attachment
  const pdfUpload = await app.dispatch('POST', '/api/chat/upload', {
    user: alice,
    body: { channel: 'general' },
    file: { originalname: 'exam "notes".pdf', buffer: PDF_BUF }
  });
  assert.equal(pdfUpload.statusCode, 200);
  assert.equal(pdfUpload.body.storage, 'mongodb');
  assert.equal(pdfUpload.body.contentType, 'application/pdf');

  const pdfStream = await app.dispatch('GET', '/api/chat/media/:id', {
    user: bob,
    params: { id: pdfUpload.body.id }
  });
  assert.equal(pdfStream.statusCode, 200);
  assert.deepEqual(pdfStream.body, PDF_BUF);
  assert.match(pdfStream.headers.get('content-disposition'), /^attachment;/);
  assert.equal(pdfStream.headers.get('x-content-type-options'), 'nosniff');

  // POST /api/chat/upload handles .doc and .docx cleanly via DB uploads fallback
  const docUpload = await app.dispatch('POST', '/api/chat/upload', {
    user: alice,
    body: { channel: 'general' },
    file: { originalname: 'report.doc', buffer: DOC_OLE_BUF }
  });
  assert.equal(docUpload.statusCode, 200);
  assert.equal(docUpload.body.storage, 'mongodb');
  assert.equal(docUpload.body.contentType, 'application/msword');

  const docxUpload = await app.dispatch('POST', '/api/chat/upload', {
    user: alice,
    body: { channel: 'general' },
    file: { originalname: 'slides.docx', buffer: DOCX_ZIP_BUF }
  });
  assert.equal(docxUpload.statusCode, 200);
  assert.equal(docxUpload.body.storage, 'mongodb');
  assert.match(docxUpload.body.contentType, /wordprocessingml\.document/);

  // GET /api/chat/gifs returns expected envelope
  const gifRes = await app.dispatch('GET', '/api/chat/gifs', {
    query: { q: 'celebrate', category: 'Trending', limit: '5' }
  });
  assert.equal(gifRes.statusCode, 200);
  assert.equal(gifRes.body.success, true);
  assert.equal(gifRes.body.source, 'curated');
  assert.deepEqual(gifRes.body.categories, ['Trending', 'Funny']);
  assert.equal(gifRes.body.gifs.length, 1);

  // Cloudinary-backed record redirects 302 on /api/chat/media/:id and returns URL on /api/relay/:id
  db._collections.get('chat_media').set('cloud_1', {
    mediaId: 'cloud_1',
    channel: 'general',
    ownerEmail: 'alice@vitbhopal.ac.in',
    contentType: 'image/gif',
    fileName: 'wave.gif',
    sizeBytes: GIF_BUF.length,
    storage: 'cloudinary',
    url: 'https://res.cloudinary.com/demo/image/upload/vitlife_chat_media/cloud_1.gif',
    createdAt: new Date().toISOString()
  });

  const cloudRelay = await app.dispatch('GET', '/api/relay/:id', {
    user: bob,
    params: { id: 'cloud_1' }
  });
  assert.equal(cloudRelay.statusCode, 200);
  assert.equal(cloudRelay.body.data, 'https://res.cloudinary.com/demo/image/upload/vitlife_chat_media/cloud_1.gif');
  assert.equal(cloudRelay.body.url, cloudRelay.body.data);
  assert.equal(cloudRelay.body.storage, 'cloudinary');

  const cloudRedirect = await app.dispatch('GET', '/api/chat/media/:id', {
    user: bob,
    params: { id: 'cloud_1' }
  });
  assert.equal(cloudRedirect.statusCode, 302);
  assert.equal(cloudRedirect.redirectUrl, 'https://res.cloudinary.com/demo/image/upload/vitlife_chat_media/cloud_1.gif');

  // Invalid ID -> 400, missing -> 404, DM ACL on binary stream -> 403, oversized -> 413, spoofed upload -> 400
  const badIdRes = await app.dispatch('GET', '/api/relay/:id', {
    user: alice,
    params: { id: 'bad/id' }
  });
  assert.equal(badIdRes.statusCode, 400);

  const missingRes = await app.dispatch('GET', '/api/chat/media/:id', {
    user: alice,
    params: { id: 'nonexistent_media_1' }
  });
  assert.equal(missingRes.statusCode, 404);

  const dmStreamDeny = await app.dispatch('GET', '/api/chat/media/:id', {
    user: bob,
    params: { id: 'dm_img_1' }
  });
  assert.equal(dmStreamDeny.statusCode, 403);

  const tooLargeRelay = await app.dispatch('POST', '/api/relay', {
    user: alice,
    body: {
      id: 'oversized_1',
      data: 'data:image/png;base64,' + 'A'.repeat(MAX_MEDIA_DATA_URL_LENGTH),
      contentType: 'image/png'
    }
  });
  assert.equal(tooLargeRelay.statusCode, 413);

  const spoofUpload = await app.dispatch('POST', '/api/chat/upload', {
    user: alice,
    body: { channel: 'general' },
    file: { originalname: 'fake.png', buffer: Buffer.from('<script>alert(1)</script>') }
  });
  assert.equal(spoofUpload.statusCode, 400);
});

test('Supabase Tier 1 stores lightweight Mongo metadata, caches signed URLs, and falls back on error', async () => {
  const db = createMockDb();
  let signCalls = 0;
  let uploadShouldFail = false;

  const mockSupabase = {
    bucket: 'chat-media',
    isConfigured: () => true,
    async uploadObject({ mediaId, channel, contentType }) {
      if (uploadShouldFail) throw new Error('Supabase down');
      return {
        storage: 'supabase',
        bucket: 'chat-media',
        objectPath: `${channel || 'general'}/${mediaId}.${contentType.split('/')[1]}`
      };
    },
    async createSignedUrl(objectPath) {
      signCalls += 1;
      return {
        signedUrl: `https://aqedqrxzbfxqmlplemes.supabase.co/storage/v1/object/sign/chat-media/${objectPath}?token=sig_${signCalls}`,
        expiresIn: 3600
      };
    },
    async getMetadata(mediaId) {
      if (mediaId === 'sb_only_meta') {
        return {
          mediaId: 'sb_only_meta',
          channel: 'general',
          ownerEmail: 'alice@vitbhopal.ac.in',
          contentType: 'image/webp',
          fileName: 'remote.webp',
          sizeBytes: WEBP_BUF.length,
          storage: 'supabase',
          bucket: 'chat-media',
          objectPath: 'general/sb_only_meta.webp',
          blurThumbnail: null,
          createdAt: new Date().toISOString()
        };
      }
      return null;
    }
  };

  const store = createChatMediaStore({
    getDb: () => db,
    supabaseAdapter: mockSupabase,
    isVercel: true,
    logger: silentLogger
  });

  // Upload goes to Supabase and MongoDB stores lightweight metadata (NO base64 data)
  const stored = await store.storeMedia({
    id: 'sb_img_1',
    data: toDataUrl(WEBP_BUF, 'image/webp'),
    contentType: 'image/webp',
    channel: 'general',
    ownerEmail: 'alice@vitbhopal.ac.in',
    fileName: 'pic.webp'
  });

  assert.equal(stored.storage, 'supabase');
  assert.equal(stored.bucket, 'chat-media');
  assert.equal(stored.objectPath, 'general/sb_img_1.webp');
  assert.equal(stored.url, 'relay://sb_img_1');

  const mongoDoc = db._collections.get('chat_media').get('sb_img_1');
  assert.equal(mongoDoc.storage, 'supabase');
  assert.equal(mongoDoc.data, undefined);
  assert.equal(mongoDoc.objectPath, 'general/sb_img_1.webp');

  // resolveReadUrl caches signed URLs
  const item = await store.getMedia('sb_img_1');
  const read1 = await store.resolveReadUrl(item);
  const read2 = await store.resolveReadUrl(item);
  assert.equal(read1.signed, true);
  assert.equal(read1.url, read2.url);
  assert.equal(signCalls, 1);

  // Fallback to Supabase Postgres metadata when MongoDB has no record
  const fromPg = await store.getMedia('sb_only_meta');
  assert.equal(fromPg.storage, 'supabase');
  assert.equal(fromPg.objectPath, 'general/sb_only_meta.webp');

  // Fallback to MongoDB when Supabase upload fails
  uploadShouldFail = true;
  const fallback = await store.storeMedia({
    id: 'sb_fallback_1',
    data: toDataUrl(PNG_BUF, 'image/png'),
    contentType: 'image/png',
    channel: 'general',
    ownerEmail: 'alice@vitbhopal.ac.in',
    fileName: 'fallback.png'
  });
  assert.equal(fallback.storage, 'mongodb');

  // Routes serve signed URL on /api/relay/:id and 302 redirect on /api/chat/media/:id
  const app = createMockExpressApp();
  registerChatMediaRoutes(app, {
    authenticate: (req, res, next) => next(),
    chatMediaStore: store,
    canAccessChannel,
    isFacultyAccount: () => false
  });
  const relayRes = await app.dispatch('GET', '/api/relay/:id', {
    user: { email: 'bob@vitbhopal.ac.in', role: 'student' },
    params: { id: 'sb_img_1' }
  });
  assert.equal(relayRes.statusCode, 200);
  assert.equal(relayRes.body.storage, 'supabase');
  assert.equal(relayRes.body.signed, true);
  assert.equal(relayRes.headers.get('cache-control'), 'private, no-store');

  const redirectRes = await app.dispatch('GET', '/api/chat/media/:id', {
    user: { email: 'bob@vitbhopal.ac.in', role: 'student' },
    params: { id: 'sb_img_1' }
  });
  assert.equal(redirectRes.statusCode, 302);
  assert.equal(redirectRes.redirectUrl, read1.url);
});

test('AES-256-GCM encryption encrypts Supabase .enc objects and MongoDB fallback payloads end-to-end', async () => {
  const enc = createChatEncryption({
    masterSecret: 'vitlife-unit-test-chat-encryption-master-key-123456',
    logger: silentLogger
  });
  const db = createMockDb();
  const bucketObjects = new Map();
  let supabaseUp = true;

  const mockSupabase = {
    bucket: 'chat-media',
    isConfigured: () => true,
    async uploadObject({ mediaId, buffer, storageContentType, encrypted, channel }) {
      if (!supabaseUp) throw new Error('Supabase temporarily down');
      assert.equal(encrypted, true);
      assert.equal(storageContentType, 'application/octet-stream');
      assert.equal(isEncryptedBuffer(buffer), true);
      assert.equal(buffer.includes(WEBP_BUF), false);
      const objectPath = `${channel || 'general'}/${mediaId}.enc`;
      bucketObjects.set(objectPath, buffer);
      return { storage: 'supabase', bucket: 'chat-media', objectPath, encrypted: true };
    },
    async downloadObject(objectPath) {
      return { buffer: bucketObjects.get(objectPath), contentType: 'application/octet-stream' };
    },
    async getMetadata() { return null; }
  };

  const store = createChatMediaStore({
    getDb: () => db,
    supabaseAdapter: mockSupabase,
    chatEncryption: enc,
    isVercel: true,
    logger: silentLogger
  });

  const thumb = toDataUrl(JPEG_BUF, 'image/jpeg');
  const dmStored = await store.storeMedia({
    id: 'enc_dm_1',
    data: toDataUrl(WEBP_BUF, 'image/webp'),
    contentType: 'image/webp',
    blurThumbnail: thumb,
    channel: 'dm_24bce1001_24bce1002',
    ownerEmail: 'alice@vitbhopal.ac.in',
    fileName: 'private.webp'
  });

  assert.equal(dmStored.storage, 'supabase');
  assert.equal(dmStored.encrypted, true);
  assert.match(dmStored.objectPath, /\.enc$/);

  const metaDoc = db._collections.get('chat_media').get('enc_dm_1');
  assert.equal(metaDoc.encrypted, true);
  assert.equal(metaDoc.data, undefined);
  assert.equal(isEncryptedText(metaDoc.blurThumbnail), true);

  const app = createMockExpressApp();
  registerChatMediaRoutes(app, {
    authenticate: (req, res, next) => next(),
    chatMediaStore: store,
    canAccessChannel,
    isFacultyAccount: () => false
  });

  // Authorized DM participant gets decrypted dataUrl & blurThumbnail on /api/relay/:id
  const relayOk = await app.dispatch('GET', '/api/relay/:id', {
    user: { email: 'alice@vitbhopal.ac.in', regNo: '24BCE1001', role: 'student' },
    params: { id: 'enc_dm_1' }
  });
  assert.equal(relayOk.statusCode, 200);
  assert.equal(relayOk.body.encryptedAtRest, true);
  assert.equal(relayOk.body.data, toDataUrl(WEBP_BUF, 'image/webp'));
  assert.equal(relayOk.body.blurThumbnail, thumb);
  assert.equal(relayOk.headers.get('cache-control'), 'private, no-store');

  // Authorized DM participant gets decrypted binary stream on /api/chat/media/:id
  const streamOk = await app.dispatch('GET', '/api/chat/media/:id', {
    user: { email: 'bob@vitbhopal.ac.in', regNo: '24BCE1002', role: 'student' },
    params: { id: 'enc_dm_1' }
  });
  assert.equal(streamOk.statusCode, 200);
  assert.deepEqual(streamOk.body, WEBP_BUF);
  assert.equal(streamOk.headers.get('content-type'), 'image/webp');

  // Unauthorized student gets 403
  const relayDeny = await app.dispatch('GET', '/api/relay/:id', {
    user: { email: 'eve@vitbhopal.ac.in', regNo: '24BCE9999', role: 'student' },
    params: { id: 'enc_dm_1' }
  });
  assert.equal(relayDeny.statusCode, 403);

  // Encrypted MongoDB fallback when Supabase is down
  supabaseUp = false;
  await store.storeMedia({
    id: 'enc_mongo_1',
    data: toDataUrl(PNG_BUF, 'image/png'),
    contentType: 'image/png',
    blurThumbnail: thumb,
    channel: 'general',
    ownerEmail: 'alice@vitbhopal.ac.in',
    fileName: 'fallback.png'
  });

  const mongoDoc = db._collections.get('chat_media').get('enc_mongo_1');
  assert.equal(mongoDoc.encrypted, true);
  assert.equal(isEncryptedText(mongoDoc.data), true);
  assert.equal(isEncryptedText(mongoDoc.blurThumbnail), true);

  const mongoRelayOk = await app.dispatch('GET', '/api/relay/:id', {
    user: { email: 'eve@vitbhopal.ac.in', role: 'student' },
    params: { id: 'enc_mongo_1' }
  });
  assert.equal(mongoRelayOk.statusCode, 200);
  assert.equal(mongoRelayOk.body.data, toDataUrl(PNG_BUF, 'image/png'));
  assert.equal(mongoRelayOk.body.blurThumbnail, thumb);
  assert.equal(mongoRelayOk.body.encryptedAtRest, true);

  const mongoStreamOk = await app.dispatch('GET', '/api/chat/media/:id', {
    user: { email: 'eve@vitbhopal.ac.in', role: 'student' },
    params: { id: 'enc_mongo_1' }
  });
  assert.equal(mongoStreamOk.statusCode, 200);
  assert.deepEqual(mongoStreamOk.body, PNG_BUF);
});
