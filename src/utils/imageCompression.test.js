import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCompressionPercent,
  estimateDataUrlBytes,
  formatFileSize,
  fitDimensions,
  isCompressibleImage
} from './imageCompression.js';

test('computeCompressionPercent computes clamped savings cleanly', () => {
  assert.equal(computeCompressionPercent(1000, 250), 75);
  assert.equal(computeCompressionPercent(1000, 1200), 0);
  assert.equal(computeCompressionPercent(0, 100), 0);
  assert.equal(computeCompressionPercent(10000, 1), 99);
});

test('estimateDataUrlBytes calculates decoded byte size accurately', () => {
  assert.equal(estimateDataUrlBytes('data:image/jpeg;base64,AAAA'), 3);
  assert.equal(estimateDataUrlBytes('data:image/jpeg;base64,AA=='), 1);
  assert.equal(estimateDataUrlBytes('invalid'), 0);
});

test('formatFileSize formats KB and MB consistently', () => {
  assert.equal(formatFileSize(500), '1 KB');
  assert.equal(formatFileSize(24576), '24 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.50 MB');
});

test('fitDimensions preserves aspect ratio and never upscales', () => {
  assert.deepEqual(fitDimensions(800, 600, 1400), { width: 800, height: 600 });
  assert.deepEqual(fitDimensions(4000, 3000, 1200), { width: 1200, height: 900 });
  assert.deepEqual(fitDimensions(2000, 4000, 1000), { width: 500, height: 1000 });
});

test('isCompressibleImage skips GIF/SVG and accepts raster images', () => {
  assert.equal(isCompressibleImage({ type: 'image/jpeg', name: 'exam.jpg' }), true);
  assert.equal(isCompressibleImage({ type: 'image/png', name: 'scan.png' }), true);
  assert.equal(isCompressibleImage({ type: '', name: 'photo.webp' }), true);
  assert.equal(isCompressibleImage({ type: 'image/gif', name: 'meme.gif' }), false);
  assert.equal(isCompressibleImage({ type: 'image/svg+xml', name: 'logo.svg' }), false);
  assert.equal(isCompressibleImage({ type: 'application/pdf', name: 'paper.pdf' }), false);
});
