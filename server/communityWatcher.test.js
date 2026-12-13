import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFormattedBadWords, createCommunityWatcher } from './communityWatcher.js';

test('detectFormattedBadWords catches formatted, obfuscated, leetspeak, spaced, masked, homoglyph, and zero-width profanity', () => {
  const maliciousSamples = [
    'f.u.c.k you',
    'm-a-d-a-r-c-h-o-d',
    'b_h_o_s_d_i_k_e',
    'm@d@rch0d',
    'chut1y@ hai kya',
    'bh0sd1ke',
    'g@ndu',
    'f*ck off',
    'b*tch please',
    'm*d*rch*d',
    'f u c k',
    'c h u t i y a',
    'b h o s d i k e',
    'b c',
    'ma dar chod',
    'fu ck',
    'b\u200bhosdike',
    'f\u200bu\u200bc\u200bk',
    'f\u0301u\u0308c\u0303k',
    '\u0441hutiya',       // Cyrillic 'с'
    'fuuuuuuuck',
    'chutiiiiiiya',
    'b.s.d.k',
    'b.k.l',
  ];

  for (const sample of maliciousSamples) {
    const res = detectFormattedBadWords(sample);
    assert.equal(res.detected, true, `Expected detection for: "${sample}"`);
    assert.equal(res.isFormatted, true, `Expected isFormatted=true for: "${sample}"`);
    assert.ok(res.severity >= 85, `Expected high severity for "${sample}", got ${res.severity}`);
  }
});

test('detectFormattedBadWords does NOT false-positive on clean academic & campus sentences', () => {
  const cleanSamples = [
    'Hello everyone, which class is in AB02-126?',
    'Please share the assignment and assessment PDF for campus placement.',
    'Can someone explain password hashing and MCQ analysis in the faculty document?',
    'I passed BTech CSE with ABC grade in Constitution & Institutions.',
    'Thanks bhai, good luck for tomorrow exam! Could you share the classroom link?',
    'Let us compute the cumulative score and verify the cocktail sort algorithm.',
    'Where is the mess dinner hall near Academic Block 2?',
    'Check the difficulty level of this binary search function and struct.',
  ];

  for (const sample of cleanSamples) {
    const res = detectFormattedBadWords(sample);
    assert.equal(res.detected, false, `Unexpected false positive on: "${sample}" (matches: ${res.matches.join(',')})`);
  }
});

test('CommunityWatcher immediately shadow-bans formatted bad words and isolates messages stealthily', async () => {
  const watcher = createCommunityWatcher({});
  const offender = { _id: 'u_troll', name: 'TrollStudent', email: 'troll@vitbhopal.ac.in', role: 'student' };
  const bystander = { _id: 'u_clean', name: 'CleanStudent', email: 'clean@vitbhopal.ac.in', role: 'student' };
  const admin = { _id: 'u_admin', name: 'Admin', email: 'admin@vitbhopal.ac.in', role: 'admin' };

  const verdict = await watcher.inspectMessage({
    user: offender,
    userId: offender._id,
    username: offender.name,
    channel: 'general',
    content: 'hey m@d@rch0d look here',
  });

  assert.equal(verdict.isShadowBanned, true);
  assert.equal(verdict.newlyBanned, true);
  assert.equal(verdict.violationType, 'formatted_bad_word');

  // Subsequent normal message from the same user is STILL silently shadow-banned
  const followUp = await watcher.inspectMessage({
    user: offender,
    userId: offender._id,
    username: offender.name,
    channel: 'general',
    content: 'hello why is nobody replying?',
  });
  assert.equal(followUp.isShadowBanned, true);
  assert.equal(followUp.newlyBanned, false);

  // Stealth filtering check
  const messages = [
    { id: 'm1', authorId: bystander._id, content: 'Hi guys!' },
    { id: 'm2', authorId: offender._id, content: 'hey m@d@rch0d look here', isShadowBanned: true, shadowBanReason: 'formatted_bad_word' },
  ];

  // Bystander NEVER sees shadow-banned message
  const forBystander = watcher.filterMessagesForViewer(messages, bystander);
  assert.equal(forBystander.length, 1);
  assert.equal(forBystander[0].id, 'm1');

  // Offender sees their own message WITHOUT isShadowBanned metadata (stealth!)
  const forOffender = watcher.filterMessagesForViewer(messages, offender);
  assert.equal(forOffender.length, 2);
  assert.equal('isShadowBanned' in forOffender[1], false);
  assert.equal('shadowBanReason' in forOffender[1], false);

  // Admin normal feed stays clean, audit feed includes shadow-banned
  assert.equal(watcher.filterMessagesForViewer(messages, admin).length, 1);
  assert.equal(watcher.filterMessagesForViewer(messages, admin, { includeShadowBanned: true }).length, 2);

  // Lifting shadow ban works immediately
  await watcher.liftShadowBan(offender._id, 'admin@vitbhopal.ac.in');
  const afterUnban = await watcher.inspectMessage({
    user: offender,
    userId: offender._id,
    username: offender.name,
    channel: 'general',
    content: 'Sorry, I will behave politely now.',
  });
  assert.equal(afterUnban.isShadowBanned, false);
});

test('CommunityWatcher shadow-bans burst flooding, duplicate copy-paste spam, and promo spam', async () => {
  const watcher = createCommunityWatcher({});

  // 1. Duplicate spam (3 identical messages)
  const dupUser = { _id: 'u_dup', name: 'DupSpammer', role: 'student' };
  const r1 = await watcher.inspectMessage({ user: dupUser, userId: dupUser._id, channel: 'general', content: 'buy my notes cheap now' });
  const r2 = await watcher.inspectMessage({ user: dupUser, userId: dupUser._id, channel: 'general', content: 'buy my notes cheap now' });
  const r3 = await watcher.inspectMessage({ user: dupUser, userId: dupUser._id, channel: 'general', content: 'buy my notes cheap now' });
  assert.equal(r1.isShadowBanned, false);
  assert.equal(r2.isShadowBanned, false);
  assert.equal(r3.isShadowBanned, true);
  assert.equal(r3.violationType, 'spam');

  // 2. Burst flood (5 distinct messages rapidly)
  const burstUser = { _id: 'u_burst', name: 'BurstSpammer', role: 'student' };
  let burstResult = null;
  for (let i = 1; i <= 5; i++) {
    burstResult = await watcher.inspectMessage({
      user: burstUser,
      userId: burstUser._id,
      channel: 'general',
      content: `fast message number ${i}`,
    });
  }
  assert.equal(burstResult.isShadowBanned, true);
  assert.equal(burstResult.violationType, 'spam');

  // 3. Character flood
  const charUser = { _id: 'u_char', name: 'CharSpammer', role: 'student' };
  const charRes = await watcher.inspectMessage({
    user: charUser,
    userId: charUser._id,
    channel: 'general',
    content: 'aaaaaaaaaaaaaaaaaaaaaaa',
  });
  assert.equal(charRes.isShadowBanned, true);
  assert.equal(charRes.violationType, 'spam');

  // 4. Promo scam spam
  const promoUser = { _id: 'u_promo', name: 'PromoSpammer', role: 'student' };
  const promoRes = await watcher.inspectMessage({
    user: promoUser,
    userId: promoUser._id,
    channel: 'general',
    content: 'Join my telegram channel for free crypto earn $500 daily!',
  });
  assert.equal(promoRes.isShadowBanned, true);
  assert.equal(promoRes.violationType, 'spam');
});

test('CommunityWatcher never auto-shadow-bans admin accounts', async () => {
  const watcher = createCommunityWatcher({});
  const admin = { _id: 'u_adm', name: 'SuperAdmin', role: 'admin' };
  const res = await watcher.inspectMessage({
    user: admin,
    userId: admin._id,
    channel: 'general',
    content: 'testing filter f.u.c.k',
  });
  assert.equal(res.isShadowBanned, false);
});
