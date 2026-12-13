import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMessageTone, resolveAiResponseMode, createUserBehaviorTracker } from './userBehaviorEngine.js';
import { getAuthenticHumanResponse, sanitizeHumanTone } from './humorEngine.js';

test('Polite simple questions always resolve to polite_helpful mode with zero roasting', async () => {
  const tracker = createUserBehaviorTracker({});

  const politeQuestions = [
    '/ai please tell me when CAT-2 starts?',
    '/ai could you explain how attendance is calculated on VTOP?',
    '/ai bhai please batao DSA kaise start karu?',
    '/ai excuse me, where is AB02-126?',
    'thanks! what is the best way to prepare for TEE exams?',
  ];

  for (const q of politeQuestions) {
    const tone = analyzeMessageTone(q);
    assert.equal(tone.isPoliteSimpleQuestion, true, `Expected polite simple question for: "${q}"`);

    const profile = await tracker.getUserBehaviorProfile('u_polite', 'Riya');
    const resolved = resolveAiResponseMode({ currentTone: tone, userProfile: profile });
    assert.equal(resolved.effectiveMode, 'polite_helpful', `Expected polite_helpful for: "${q}"`);

    // Verify offline fallback ALSO stays polite and respectful (no skull/clown emojis)
    const fallback = getAuthenticHumanResponse(q, 'Riya', {
      effectiveMode: resolved.effectiveMode,
      language: tone.language,
    });
    assert.ok(fallback && fallback.length > 10);
    assert.equal(/[💀🤡🗿]/.test(fallback), false, `Polite fallback must not use roast emojis: ${fallback}`);
  }
});

test('User behavior history shapes how AI mirrors the user on casual messages and roast requests', async () => {
  const tracker = createUserBehaviorTracker({});

  // Build a consistently polite user profile
  const politeUid = 'student_polite_1';
  await tracker.recordUserMessageBehavior({ userId: politeUid, author: 'Ananya', content: 'Please share the OS notes if anyone has them, thank you!' });
  await tracker.recordUserMessageBehavior({ userId: politeUid, author: 'Ananya', content: 'All the best everyone for tomorrow exam!' });
  await tracker.recordUserMessageBehavior({ userId: politeUid, author: 'Ananya', content: 'Could you please help me with this DBMS doubt?' });

  const politeProfile = await tracker.getUserBehaviorProfile(politeUid, 'Ananya');
  assert.equal(politeProfile.dominantStyle, 'polite');

  // Polite user says casual greeting -> stays polite_helpful!
  const casualMode = resolveAiResponseMode({
    currentTone: analyzeMessageTone('/ai good morning'),
    userProfile: politeProfile,
  });
  assert.equal(casualMode.effectiveMode, 'polite_helpful');

  // Polite user explicitly asks for a roast -> calibrated to playful_roast (funny, not nasty)
  const politeRoastMode = resolveAiResponseMode({
    currentTone: analyzeMessageTone('/ai roast rahul'),
    userProfile: politeProfile,
  });
  assert.equal(politeRoastMode.effectiveMode, 'playful_roast');

  // Build a frequent roaster profile
  const roasterUid = 'student_roaster_1';
  await tracker.recordUserMessageBehavior({ userId: roasterUid, author: 'Kabir', content: 'roast this clown skill issue ratio' });
  await tracker.recordUserMessageBehavior({ userId: roasterUid, author: 'Kabir', content: 'cook him sigma overconfidence' });
  await tracker.recordUserMessageBehavior({ userId: roasterUid, author: 'Kabir', content: 'roast aditya bro destroy him' });

  const roasterProfile = await tracker.getUserBehaviorProfile(roasterUid, 'Kabir');
  assert.equal(roasterProfile.dominantStyle, 'sarcastic_roaster');

  // Frequent roaster asks for a roast -> savage_roast!
  const savageMode = resolveAiResponseMode({
    currentTone: analyzeMessageTone('/ai roast aditya'),
    userProfile: roasterProfile,
  });
  assert.equal(savageMode.effectiveMode, 'savage_roast');

  // CRITICAL: Even a frequent roaster asking a polite simple question gets a polite_helpful answer!
  const roasterAskingPolitely = resolveAiResponseMode({
    currentTone: analyzeMessageTone('/ai please explain how to prepare for placements?'),
    userProfile: roasterProfile,
  });
  assert.equal(roasterAskingPolitely.effectiveMode, 'polite_helpful');
});

test('Uncensored mirror triggers ONLY on explicit gaali request or aggressive slang', async () => {
  const tracker = createUserBehaviorTracker({});
  const profile = await tracker.getUserBehaviorProfile('u_raw', 'Rohan');

  const gaaliReq = resolveAiResponseMode({
    currentTone: analyzeMessageTone('/ai gaali de bhai'),
    userProfile: profile,
  });
  assert.equal(gaaliReq.effectiveMode, 'uncensored_mirror');

  const rudeMsg = resolveAiResponseMode({
    currentTone: analyzeMessageTone('/ai bc ye react error kyu aa raha hai'),
    userProfile: profile,
  });
  assert.equal(rudeMsg.effectiveMode, 'uncensored_mirror');
});

test('sanitizeHumanTone preserves polite clarity in polite_helpful mode', () => {
  const politeReply = 'Hey there! You need at least 75% attendance on VTOP. Check Academics -> Attendance for your exact percentage.';
  const out = sanitizeHumanTone(politeReply, { effectiveMode: 'polite_helpful' });
  assert.equal(out.includes('Hey there!'), true);
  assert.equal(out.includes('75% attendance'), true);
});
