import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_CHAT_IMAGE_BYTES,
  MAX_CHAT_PDF_BYTES,
  MAX_CHAT_AUDIO_BYTES,
  isSafeMediaUrl,
  extractMediaUrl,
  isChatGifAttachment,
  isChatDocumentAttachment,
  storeLocalChatMedia,
  getLocalChatMedia,
  prepareChatAttachment,
  uploadChatMedia,
  resolveChatMediaSrc,
  evictLocalChatMedia,
  dataUrlToObjectUrl,
} from './chatMediaClient.js';

function createMockResponse({ ok = true, status = 200, body = {} }) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

test('size limit constants match specification', () => {
  assert.equal(MAX_CHAT_IMAGE_BYTES, 3.5 * 1024 * 1024);
  assert.equal(MAX_CHAT_PDF_BYTES, 3.0 * 1024 * 1024);
  assert.equal(MAX_CHAT_AUDIO_BYTES, 3.0 * 1024 * 1024);
});

test('extractMediaUrl handles strings, objects, and invalid values safely', () => {
  assert.equal(extractMediaUrl('  https://res.cloudinary.com/demo/image.webp  '), 'https://res.cloudinary.com/demo/image.webp');
  assert.equal(extractMediaUrl({ url: 'relay://relay_123' }), 'relay://relay_123');
  assert.equal(extractMediaUrl({ attachmentUrl: 'relay://relay_456' }), 'relay://relay_456');
  assert.equal(extractMediaUrl({ mediaUrl: '/api/chat/media/abc' }), '/api/chat/media/abc');
  assert.equal(extractMediaUrl({ src: '/uploads/pic.png' }), '/uploads/pic.png');
  assert.equal(extractMediaUrl(null), '');
  assert.equal(extractMediaUrl(undefined), '');
  assert.equal(extractMediaUrl({}), '');
  assert.equal(extractMediaUrl(42), '');
});

test('isSafeMediaUrl blocks dangerous URLs and allows valid chat media URLs', () => {
  assert.equal(isSafeMediaUrl('relay://relay_abc123-XYZ'), true);
  assert.equal(isSafeMediaUrl('https://media.giphy.com/media/abc/giphy.gif'), true);
  assert.equal(isSafeMediaUrl('http://localhost:5000/uploads/file.pdf'), true);
  assert.equal(isSafeMediaUrl('/api/chat/media/relay_1'), true);
  assert.equal(isSafeMediaUrl('/uploads/img.png'), true);
  assert.equal(isSafeMediaUrl('data:image/webp;base64,UklGRg=='), true);
  assert.equal(isSafeMediaUrl('data:image/gif;base64,R0lGODlh'), true);
  assert.equal(isSafeMediaUrl('data:application/pdf;base64,JVBERi0='), true);
  assert.equal(isSafeMediaUrl('blob:https://app.example.com/uuid-1'), true);

  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeMediaUrl('relay://../../etc/passwd'), false);
  assert.equal(isSafeMediaUrl('/uploads/../secret'), false);
  assert.equal(isSafeMediaUrl(''), false);
  assert.equal(isSafeMediaUrl(null), false);
});

test('isChatGifAttachment detects GIFs from flags, MIME types, extensions, and hosts', () => {
  assert.equal(isChatGifAttachment('https://i.giphy.com/artj92V8o75VPL7AeQ.gif'), true);
  assert.equal(isChatGifAttachment('https://media.tenor.com/xyz/reaction'), true);
  assert.equal(isChatGifAttachment('https://static.klipy.com/ii/clip.webp'), true);
  assert.equal(isChatGifAttachment('https://example.com/funny.gif?size=sm'), true);
  assert.equal(isChatGifAttachment('data:image/gif;base64,R0lGODlh'), true);
  assert.equal(isChatGifAttachment({ isGif: true, attachment: 'relay://relay_gif1' }), true);
  assert.equal(isChatGifAttachment({ contentType: 'image/gif', attachment: 'relay://relay_gif2' }), true);
  assert.equal(isChatGifAttachment({ attachment: { type: 'image/gif', url: 'relay://relay_gif3' } }), true);
  assert.equal(isChatGifAttachment({ fileName: 'meme.GIF', attachment: 'relay://relay_gif4' }), true);

  assert.equal(isChatGifAttachment('https://evilgiphy.com/photo.jpg'), false);
  assert.equal(isChatGifAttachment('https://example.com/giphy.com/photo.png'), false);
  assert.equal(isChatGifAttachment({ attachment: 'https://res.cloudinary.com/demo/photo.webp' }), false);
  assert.equal(isChatGifAttachment(null), false);
});

test('isChatDocumentAttachment detects PDFs and office docs cleanly', () => {
  assert.equal(isChatDocumentAttachment('https://example.com/notes.pdf'), true);
  assert.equal(isChatDocumentAttachment('/uploads/syllabus.docx?dl=1'), true);
  assert.equal(isChatDocumentAttachment('https://example.com/slides.pptx'), true);
  assert.equal(isChatDocumentAttachment('https://example.com/readme.txt'), true);
  assert.equal(isChatDocumentAttachment('data:application/pdf;base64,JVBERi0='), true);
  assert.equal(isChatDocumentAttachment({ attachment: { type: 'document', url: 'relay://doc_1' } }), true);
  assert.equal(isChatDocumentAttachment({ contentType: 'application/pdf', attachment: 'relay://doc_2' }), true);
  assert.equal(isChatDocumentAttachment({ fileName: 'assignment.pdf', attachment: 'relay://doc_3' }), true);

  assert.equal(isChatDocumentAttachment('https://example.com/photo.webp'), false);
  assert.equal(isChatDocumentAttachment({ isGif: true, attachment: 'https://i.giphy.com/abc.gif' }), false);
  assert.equal(isChatDocumentAttachment(null), false);
});

test('storeLocalChatMedia and getLocalChatMedia work in Node via bounded in-memory cache', async () => {
  await storeLocalChatMedia('test_mem_1', 'data:image/webp;base64,AAAA');
  assert.equal(await getLocalChatMedia('test_mem_1'), 'data:image/webp;base64,AAAA');

  // Unsafe payloads are silently ignored
  await storeLocalChatMedia('test_unsafe', 'javascript:alert(1)');
  assert.equal(await getLocalChatMedia('test_unsafe'), null);

  // Eviction keeps cache bounded (80 max entries)
  for (let i = 0; i < 95; i += 1) {
    await storeLocalChatMedia(`evict_${i}`, `https://res.cloudinary.com/demo/img_${i}.webp`);
  }
  assert.equal(await getLocalChatMedia('evict_0'), null);
  assert.equal(await getLocalChatMedia('evict_94'), 'https://res.cloudinary.com/demo/img_94.webp');
});

test('prepareChatAttachment preserves animated GIFs verbatim and rejects oversized files', async () => {
  const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);
  const gifFile = new File([gifBytes], 'dance.gif', { type: 'image/gif' });
  const prepared = await prepareChatAttachment(gifFile);

  assert.equal(prepared.isGif, true);
  assert.equal(prepared.isDocument, false);
  assert.equal(prepared.contentType, 'image/gif');
  assert.equal(prepared.fileName, 'dance.gif');
  assert.equal(prepared.savedPercent, 0);
  assert.ok(prepared.data.startsWith('data:image/gif;base64,'));
  assert.equal(prepared.blurThumbnail, null);

  const oversizedGif = new File(
    [new Uint8Array(MAX_CHAT_IMAGE_BYTES + 1)],
    'huge.gif',
    { type: 'image/gif' }
  );
  await assert.rejects(() => prepareChatAttachment(oversizedGif), /GIF is too large/i);
});

test('prepareChatAttachment handles PDF, audio, and rejects SVG/unsupported types', async () => {
  const pdfFile = new File([new TextEncoder().encode('%PDF-1.4')], 'notes.pdf', { type: 'application/pdf' });
  const preparedPdf = await prepareChatAttachment(pdfFile);
  assert.equal(preparedPdf.isDocument, true);
  assert.equal(preparedPdf.isGif, false);
  assert.equal(preparedPdf.contentType, 'application/pdf');
  assert.ok(preparedPdf.data.startsWith('data:application/pdf;base64,'));

  const oversizedPdf = new File([new Uint8Array(MAX_CHAT_PDF_BYTES + 1)], 'big.pdf', { type: 'application/pdf' });
  await assert.rejects(() => prepareChatAttachment(oversizedPdf), /PDF is too large/i);

  const audioFile = new File([new Uint8Array([1, 2, 3, 4])], 'voice.webm', { type: 'audio/webm' });
  const preparedAudio = await prepareChatAttachment(audioFile);
  assert.equal(preparedAudio.isAudio, true);
  assert.equal(preparedAudio.contentType, 'audio/webm');
  assert.ok(preparedAudio.data.startsWith('data:audio/webm;base64,'));

  const oversizedAudio = new File([new Uint8Array(MAX_CHAT_AUDIO_BYTES + 1)], 'long.webm', { type: 'audio/webm' });
  await assert.rejects(() => prepareChatAttachment(oversizedAudio), /Audio clip is too large/i);

  const svgFile = new File(['<svg></svg>'], 'xss.svg', { type: 'image/svg+xml' });
  await assert.rejects(() => prepareChatAttachment(svgFile), /SVG files are not supported/i);

  const exeFile = new File([new Uint8Array([0x4d, 0x5a])], 'app.exe', { type: 'application/x-msdownload' });
  await assert.rejects(() => prepareChatAttachment(exeFile), /Unsupported file type/i);
});

test('uploadChatMedia sends expected payload, caches local data, and throws cleanly on failure', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        success: true,
        id: 'relay_up_1',
        storage: 'mongodb',
        contentType: 'image/webp',
      },
    });
  };

  const prepared = {
    data: 'data:image/webp;base64,UklGRg==',
    blurThumbnail: 'data:image/jpeg;base64,/9j/4A==',
    contentType: 'image/webp',
    fileName: 'photo.webp',
    isGif: false,
    isDocument: false,
    originalSize: 2000,
    compressedSize: 800,
    savedPercent: 60,
  };

  const result = await uploadChatMedia({
    prepared,
    channel: 'general',
    token: 'jwt_test',
    id: 'relay_up_1',
    fetchImpl: mockFetch,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/relay');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt_test');
  const parsedBody = JSON.parse(calls[0].init.body);
  assert.equal(parsedBody.id, 'relay_up_1');
  assert.equal(parsedBody.channel, 'general');
  assert.equal(parsedBody.fileName, 'photo.webp');
  assert.equal(parsedBody.blurThumbnail, 'data:image/jpeg;base64,/9j/4A==');

  assert.equal(result.attachmentUrl, 'relay://relay_up_1');
  assert.equal(result.mediaUrl, '/api/chat/media/relay_up_1');
  assert.equal(result.remoteUrl, null);
  assert.equal(result.storage, 'mongodb');
  assert.equal(result.savedPercent, 60);
  assert.equal(await getLocalChatMedia('relay_up_1'), 'data:image/webp;base64,UklGRg==');

  // Cloudinary remoteUrl skips storing large base64 in local cache
  const cloudFetch = async () =>
    createMockResponse({
      ok: true,
      status: 200,
      body: {
        success: true,
        id: 'relay_cloud_1',
        url: 'https://res.cloudinary.com/demo/image/upload/v1/vitlife.webp',
        storage: 'cloudinary',
      },
    });
  const cloudResult = await uploadChatMedia({
    prepared,
    token: 'jwt_test',
    id: 'relay_cloud_1',
    fetchImpl: cloudFetch,
  });
  assert.equal(cloudResult.remoteUrl, 'https://res.cloudinary.com/demo/image/upload/v1/vitlife.webp');
  assert.equal(cloudResult.storage, 'cloudinary');
  assert.equal(await getLocalChatMedia('relay_cloud_1'), null);

  // Error response throws descriptive Error (never returns raw base64)
  const failFetch = async () =>
    createMockResponse({
      ok: false,
      status: 413,
      body: { success: false, error: 'Payload exceeds server limit' },
    });
  await assert.rejects(
    () => uploadChatMedia({ prepared, token: 'jwt_test', id: 'relay_fail_1', fetchImpl: failFetch }),
    /Payload exceeds server limit/
  );

  // Non-JSON 502 error handled cleanly
  const badJsonFetch = async () => ({
    ok: false,
    status: 502,
    json: async () => {
      throw new SyntaxError('Unexpected token <');
    },
  });
  await assert.rejects(
    () => uploadChatMedia({ prepared, token: 'jwt_test', id: 'relay_fail_2', fetchImpl: badJsonFetch }),
    /temporarily unavailable/i
  );
});

test('resolveChatMediaSrc resolves relay, cache hits, 404 expired, remote URLs, and blocks unsafe URLs', async () => {
  // Remote and relative safe URLs pass through without calling fetch
  const neverFetch = async () => {
    throw new Error('fetch should not be called');
  };
  assert.equal((await resolveChatMediaSrc('https://res.cloudinary.com/demo/a.webp', { fetchImpl: neverFetch })).status, 'ok');
  assert.equal((await resolveChatMediaSrc('/api/chat/media/abc', { fetchImpl: neverFetch })).status, 'ok');
  assert.equal((await resolveChatMediaSrc('/uploads/doc.pdf', { fetchImpl: neverFetch })).status, 'ok');
  assert.equal((await resolveChatMediaSrc('data:image/png;base64,iVBORw0KGgo=', { fetchImpl: neverFetch })).status, 'ok');
  assert.equal((await resolveChatMediaSrc('blob:https://example.com/123', { fetchImpl: neverFetch })).status, 'ok');
  assert.equal((await resolveChatMediaSrc('javascript:alert(1)', { fetchImpl: neverFetch })).status, 'error');
  assert.equal((await resolveChatMediaSrc('data:text/html,<h1>hi</h1>', { fetchImpl: neverFetch })).status, 'error');

  // Relay fetch & cache
  let fetchCount = 0;
  const mockFetch = async (url, init) => {
    fetchCount += 1;
    assert.equal(url, '/api/relay/relay_fetch_99');
    assert.equal(init.headers.Authorization, 'Bearer tok_xyz');
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        success: true,
        url: 'https://res.cloudinary.com/demo/pic.webp',
        contentType: 'image/webp',
        fileName: 'pic.webp',
        storage: 'cloudinary',
      },
    });
  };

  const first = await resolveChatMediaSrc('relay://relay_fetch_99', { token: 'tok_xyz', fetchImpl: mockFetch });
  assert.equal(first.status, 'ok');
  assert.equal(first.src, 'https://res.cloudinary.com/demo/pic.webp');
  assert.equal(first.storage, 'cloudinary');
  assert.equal(first.fileName, 'pic.webp');
  assert.equal(fetchCount, 1);

  // Second call hits local cache
  const second = await resolveChatMediaSrc('relay://relay_fetch_99', { token: 'tok_xyz', fetchImpl: neverFetch });
  assert.equal(second.status, 'ok');
  assert.equal(second.storage, 'local-cache');
  assert.equal(second.src, 'https://res.cloudinary.com/demo/pic.webp');

  // 404 returns expired
  const expiredFetch = async () => createMockResponse({ ok: false, status: 404, body: { success: false } });
  const expired = await resolveChatMediaSrc('relay://relay_missing_404', { token: 'tok_xyz', fetchImpl: expiredFetch });
  assert.equal(expired.status, 'expired');

  // 500 returns error
  const errFetch = async () => createMockResponse({ ok: false, status: 500, body: { success: false, error: 'DB down' } });
  const failed = await resolveChatMediaSrc('relay://relay_err_500', { token: 'tok_xyz', fetchImpl: errFetch });
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, 'DB down');
});

test('dataUrlToObjectUrl converts valid PDF data URLs safely and rejects unsafe MIME types', () => {
  const origCreate = URL.createObjectURL;
  let capturedBlob = null;
  URL.createObjectURL = (blob) => {
    capturedBlob = blob;
    return 'blob:mock/pdf-1';
  };

  try {
    const out = dataUrlToObjectUrl('data:application/pdf;base64,JVBERi0xLjQ=');
    assert.equal(out, 'blob:mock/pdf-1');
    assert.ok(capturedBlob instanceof Blob);
    assert.equal(capturedBlob.type, 'application/pdf');
    assert.ok(capturedBlob.size > 0);

    // Reject XSS MIME types
    assert.equal(dataUrlToObjectUrl('data:text/html;base64,PHNjcmlwdD4='), null);
    assert.equal(dataUrlToObjectUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
    assert.equal(dataUrlToObjectUrl('not-a-data-url'), null);
  } finally {
    URL.createObjectURL = origCreate;
  }
});

test('resolveChatMediaSrc supports evictLocalChatMedia and forceRefresh for signed Supabase URLs', async () => {
  let hits = 0;
  const mockFetch = async () => {
    hits += 1;
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        success: true,
        signed: true,
        expiresIn: 3600,
        storage: 'supabase',
        contentType: 'image/webp',
        url: `https://aqedqrxzbfxqmlplemes.supabase.co/storage/v1/object/sign/chat-media/general/a.webp?token=tok_${hits}`,
      },
    });
  };

  const first = await resolveChatMediaSrc('relay://sb_signed_1', { token: 'jwt', fetchImpl: mockFetch });
  assert.equal(first.status, 'ok');
  assert.equal(first.signed, true);
  assert.match(first.src, /token=tok_1$/);
  assert.equal(hits, 1);

  // Cached hit while unexpired
  const cached = await resolveChatMediaSrc('relay://sb_signed_1', { token: 'jwt', fetchImpl: mockFetch });
  assert.equal(cached.storage, 'local-cache');
  assert.equal(hits, 1);

  // forceRefresh bypasses cache
  const refreshed = await resolveChatMediaSrc('relay://sb_signed_1', { token: 'jwt', forceRefresh: true, fetchImpl: mockFetch });
  assert.equal(refreshed.storage, 'supabase');
  assert.match(refreshed.src, /token=tok_2$/);
  assert.equal(hits, 2);

  // evictLocalChatMedia forces next lookup to fetch
  await evictLocalChatMedia('sb_signed_1');
  const afterEvict = await resolveChatMediaSrc('relay://sb_signed_1', { token: 'jwt', fetchImpl: mockFetch });
  assert.match(afterEvict.src, /token=tok_3$/);
  assert.equal(hits, 3);
});
