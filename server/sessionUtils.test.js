import test from 'node:test';
import assert from 'node:assert/strict';

function maskIpAddress(rawIp) {
  const first = String(rawIp || '').split(',')[0].trim();
  if (!first) return 'Unknown IP';
  if (first === '::1' || first === '127.0.0.1') return 'Localhost';
  if (first.includes(':')) {
    const parts = first.split(':').filter(Boolean);
    return parts.slice(0, 2).join(':') + ':xxxx:xxxx';
  }
  const octets = first.split('.');
  if (octets.length === 4) {
    return `${octets[0]}.${octets[1]}.x.x`;
  }
  return 'Hidden IP';
}

function buildDeviceLabel({ deviceType, os, browser }) {
  const cleanOs = os && os !== 'Unknown OS' ? os : (deviceType || 'Device');
  const cleanBrowser = browser && browser !== 'Unknown Browser' ? browser : 'Browser';
  return `${cleanOs} · ${cleanBrowser}`;
}

function sanitizePaperPublic(p) {
  if (!p) return p;
  const safe = { ...p };
  delete safe.uploaderIp;
  delete safe.fullText;
  if (typeof safe.uploadedBy === 'string') {
    const u = safe.uploadedBy.trim();
    if (!u || u.includes('@') || u.toLowerCase().includes('passvitian')) {
      safe.uploadedBy = 'Community';
    }
  } else {
    safe.uploadedBy = 'Community';
  }
  return safe;
}

test('maskIpAddress masks IPv4 and IPv6 addresses cleanly', () => {
  assert.equal(maskIpAddress('103.21.44.88'), '103.21.x.x');
  assert.equal(maskIpAddress('103.21.44.88, 10.0.0.1'), '103.21.x.x');
  assert.equal(maskIpAddress('127.0.0.1'), 'Localhost');
  assert.equal(maskIpAddress('::1'), 'Localhost');
  assert.equal(maskIpAddress('2409:40c2:1012:abcd::1'), '2409:40c2:xxxx:xxxx');
  assert.equal(maskIpAddress(''), 'Unknown IP');
});

test('buildDeviceLabel formats human-readable device identifiers', () => {
  assert.equal(buildDeviceLabel({ deviceType: 'Mobile', os: 'Android', browser: 'Chrome' }), 'Android · Chrome');
  assert.equal(buildDeviceLabel({ deviceType: 'Desktop', os: 'Unknown OS', browser: 'Edge' }), 'Desktop · Edge');
  assert.equal(buildDeviceLabel({ deviceType: 'Tablet', os: 'iOS', browser: 'Unknown Browser' }), 'iOS · Browser');
});

test('sanitizePaperPublic strips private fields and masks uploader emails', () => {
  const raw = {
    _id: 'paper_1',
    courseCode: 'CSE3001',
    uploadedBy: 'student.25mip10104@vitbhopal.ac.in',
    uploaderIp: '103.21.44.88',
    fullText: 'sensitive OCR text'
  };
  const safe = sanitizePaperPublic(raw);
  assert.equal(safe.uploadedBy, 'Community');
  assert.equal('uploaderIp' in safe, false);
  assert.equal('fullText' in safe, false);
  assert.equal(sanitizePaperPublic({ uploadedBy: 'PassVitian Sync' }).uploadedBy, 'Community');
  assert.equal(sanitizePaperPublic({ uploadedBy: 'VIT Life Admin' }).uploadedBy, 'VIT Life Admin');
});
