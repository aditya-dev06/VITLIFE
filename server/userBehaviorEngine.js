/**
 * User Behavior Profiler & Adaptive Tone Mirroring Engine for vitChat AI / Roast Feature
 *
 * Continuously learns how each user behaves in community chat (polite, helpful,
 * friendly/casual, playful banter, sarcastic roaster, or aggressive/uncensored)
 * and analyzes the tone & intent of their current message so the AI always
 * mirrors their exact manner:
 *   - Polite / simple question -> polite, warm, helpful answer (NO roasting, NO gaali)
 *   - Friendly casual chat     -> friendly, helpful campus buddy tone
 *   - Playful banter           -> lighthearted witty humor
 *   - Roast request            -> intensity calibrated to the user's own behavior style
 *   - Rude / Gaali / Uncensored request -> uncensored mirror mode
 */

import { createBoundedLruMap } from './securityUtils.js';

const POLITE_MARKERS = [
  /\b(?:please|plz|pls|kindly|thank(?:s| you)?|ty|tysm|appreciate|sorry|excuse me|pardon)\b/i,
  /\b(?:could you|would you|can you please|may i|sir|ma'?am|ji|shukriya|dhanyawad|bhai please|yaar please)\b/i,
  /\b(?:help me|need help|can someone help|doubt|question|explain|guide me|suggest|recommend|advice)\b/i,
];

const HELPFUL_MARKERS = [
  /\b(?:good luck|all the best|best of luck|congrats|congratulations|well done|welcome|no problem|happy to help|here you go|hope this helps)\b/i,
];

const QUESTION_MARKERS = [
  /\?/,
  /^(?:what|where|when|why|how|which|who|is|are|can|could|should|will|do|does|did|kya|kaise|kab|kahan|kaun|kaunsa|kitna|batao|bata do|btado)\b/i,
];

const PLAYFUL_MARKERS = [
  /\b(?:haha|hehe|lmao|lmfao|rofl|lol|xd|bro|bruh|yaar|chill|vibe|scene|kya haal|wassup|sup|meme|funny|joke)\b/i,
  /[😂🤣😄😅😆😉🙌🔥✨]/u,
];

const ROAST_REQUEST_MARKERS = [
  /\b(?:roast|cook|bully|destroy|flame|troll|sigma|ratio|skill issue|clown|overconfidence|beizzati|bezati|le le|pel de)\b/i,
];

const GAALI_OR_AGGRESSIVE_MARKERS = [
  /\b(?:gaali|gali|gaaliyan|galiyan|bc|mc|bkl|bsdk|mkc|madarchod|bhenchod|behenchod|bhosdike|bhosdi|chutiya|chutiye|gandu|gaandu|lavde|lavda|lawde|lund|randi|harami|haramzada|kamina|kameena|fuck|fucker|fucking|bitch|shit|asshole|dick|idiot|stupid|dumb|shut up|stfu|trash|loser|pathetic|bakwas|chup)\b/i,
];

const HINGLISH_MARKERS = [
  /\b(?:bhai|yaar|kya|hai|nahi|nhi|karo|kar|mujhe|mera|tera|tum|aap|aaj|kal|kaise|kab|kahan|kaunsa|batao|bata|de|do|ho|hoga|padhai|exam|mess|hostel|shukriya|dhanyawad|ji|krna|hota|tha|thi|hain|raha|rha|chahiye|plz|bhaii)\b/i,
];

function decodeBasicEntities(str) {
  return String(str || '')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;/gi, "'")
    .replace(/&amp;/gi, '&')
    .trim();
}

/**
 * Analyzes a single message's tone, politeness, roast/aggression level, language, and intent.
 */
export function analyzeMessageTone(rawText) {
  const text = decodeBasicEntities(rawText);
  const cleaned = text.replace(/^\/ai\s*/i, '').replace(/@(?:ai|vitchat)\b/gi, '').trim();
  const lower = cleaned.toLowerCase();

  let politeness = 35;
  let helpfulness = 20;
  let playfulness = 20;
  let roast = 0;
  let aggression = 0;

  let politeHits = 0;
  for (const re of POLITE_MARKERS) {
    if (re.test(cleaned)) politeHits++;
  }
  if (politeHits > 0) politeness += Math.min(55, politeHits * 25);

  let helpfulHits = 0;
  for (const re of HELPFUL_MARKERS) {
    if (re.test(cleaned)) helpfulHits++;
  }
  if (helpfulHits > 0) {
    helpfulness += Math.min(65, helpfulHits * 35);
    politeness += 15;
  }

  const hasQuestion = QUESTION_MARKERS.some(re => re.test(cleaned));
  if (hasQuestion) politeness += 15;

  let playfulHits = 0;
  for (const re of PLAYFUL_MARKERS) {
    if (re.test(cleaned)) playfulHits++;
  }
  if (playfulHits > 0) playfulness += Math.min(60, playfulHits * 22);

  let roastHits = 0;
  for (const re of ROAST_REQUEST_MARKERS) {
    if (re.test(cleaned)) roastHits++;
  }
  if (roastHits > 0) roast += Math.min(95, 55 + roastHits * 20);

  let aggressionHits = 0;
  for (const re of GAALI_OR_AGGRESSIVE_MARKERS) {
    if (re.test(cleaned)) aggressionHits++;
  }
  if (aggressionHits > 0) {
    aggression += Math.min(100, 60 + aggressionHits * 25);
    politeness = Math.max(0, politeness - 35);
  }

  // Excessive ALL CAPS shouting reduces politeness
  const letters = cleaned.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= 10 && letters === letters.toUpperCase()) {
    aggression = Math.min(100, aggression + 20);
    politeness = Math.max(0, politeness - 15);
  }

  politeness = Math.max(0, Math.min(100, Math.round(politeness)));
  helpfulness = Math.max(0, Math.min(100, Math.round(helpfulness)));
  playfulness = Math.max(0, Math.min(100, Math.round(playfulness)));
  roast = Math.max(0, Math.min(100, Math.round(roast)));
  aggression = Math.max(0, Math.min(100, Math.round(aggression)));

  const isHinglish = HINGLISH_MARKERS.some(re => re.test(cleaned));
  const language = isHinglish ? 'hinglish' : 'english';

  const isSummarize = /\b(?:summarize|summary|tldr|tl;dr)\b/i.test(lower);
  const isGaaliRequest = /\b(?:gaali|gali|gaaliyan|galiyan)\b/i.test(lower);
  const isExplicitRoastRequest = /\b(?:roast|cook|bully|destroy|beizzati|bezati)\b/i.test(lower);

  let intent = 'casual_chat';
  if (isSummarize) {
    intent = 'summarize';
  } else if (isGaaliRequest) {
    intent = 'gaali_request';
  } else if (aggression >= 60) {
    intent = 'rude_or_gaali';
  } else if (isExplicitRoastRequest || roast >= 55) {
    intent = 'roast_request';
  } else if (hasQuestion && (politeHits > 0 || (roast === 0 && aggression === 0 && politeness >= 50))) {
    intent = politeHits > 0 ? 'polite_question' : 'neutral_question';
  } else if (politeHits > 0 && aggression === 0 && roast === 0) {
    intent = 'polite_question';
  } else if (playfulness >= 42) {
    intent = 'playful_banter';
  }

  const isPoliteSimpleQuestion =
    (intent === 'polite_question' || intent === 'neutral_question') &&
    aggression === 0 &&
    roast === 0;

  return {
    cleaned,
    language,
    intent,
    isPoliteSimpleQuestion,
    hasQuestion,
    scores: {
      politeness,
      helpfulness,
      playfulness,
      roast,
      aggression,
    },
  };
}

function classifyDominantStyle(scores) {
  if (!scores) return 'friendly_casual';
  if (scores.aggression >= 45) return 'aggressive_uncensored';
  if (scores.roast >= 40) return 'sarcastic_roaster';
  if (scores.politeness >= 58 && scores.roast < 20 && scores.aggression < 15) return 'polite';
  if (scores.playfulness >= 48) return 'playful_banter';
  return 'friendly_casual';
}

function defaultProfile(userId, author = 'Student') {
  return {
    userId,
    author,
    messageCount: 0,
    dominantStyle: 'friendly_casual',
    scores: {
      politeness: 55,
      helpfulness: 30,
      playfulness: 30,
      roast: 5,
      aggression: 0,
    },
    recentSamples: [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Resolves the exact AI response mode and constructs a prompt-ready behavior briefing
 * by combining the user's historical behavior profile with their current message's tone.
 */
export function resolveAiResponseMode({ currentTone, userProfile, isSummarize = false }) {
  const profile = userProfile || defaultProfile('anon', 'Student');
  const style = profile.dominantStyle || 'friendly_casual';
  const intent = currentTone?.intent || 'casual_chat';

  let effectiveMode = 'friendly_casual';
  let modeDirective = '';

  if (isSummarize || intent === 'summarize') {
    effectiveMode = 'summarize';
    modeDirective =
      style === 'polite' || style === 'friendly_casual'
        ? 'Give a clean, polite, accurate 2-bullet summary of the recent chat without mocking anyone.'
        : 'Give a sharp, concise, witty 2-bullet summary of the recent chat.';
  } else if (intent === 'gaali_request' || intent === 'rude_or_gaali') {
    effectiveMode = 'uncensored_mirror';
    modeDirective =
      'The user is explicitly using gaali/aggressive slang or requesting uncensored gaali mode. Match their raw energy uncensored while still addressing what they asked (keep it punchy, 1-2 sentences).';
  } else if (currentTone?.isPoliteSimpleQuestion || intent === 'polite_question') {
    effectiveMode = 'polite_helpful';
    modeDirective =
      'The user is asking a simple/polite question respectfully. You MUST reply politely, clearly, warmly, and helpfully. STRICTLY NO roasting, NO sarcasm, NO mockery, NO gaali, and NO skull/clown emojis.';
  } else if (intent === 'roast_request') {
    if (style === 'polite' || style === 'friendly_casual') {
      effectiveMode = 'playful_roast';
      modeDirective =
        'This user is normally polite/chill and asked for a roast. Deliver a clever, funny, lighthearted college-style roast that makes everyone laugh WITHOUT being cruel, abusive, or using heavy gaali.';
    } else {
      effectiveMode = 'savage_roast';
      modeDirective =
        'This user enjoys roasting/banter and asked for a roast. Deliver a sharp, hilarious, witty stand-up comedy style roast referencing actual chat context (1-2 punchy sentences).';
    }
  } else if (intent === 'neutral_question') {
    effectiveMode = style === 'sarcastic_roaster' || style === 'playful_banter' ? 'friendly_casual' : 'polite_helpful';
    modeDirective =
      effectiveMode === 'polite_helpful'
        ? 'The user is asking a straightforward question. Answer politely, directly, and helpfully with zero roasting or sarcasm.'
        : 'The user is asking a practical question. Give a clear, genuinely helpful answer in a friendly campus-buddy tone without roasting them.';
  } else {
    // Casual greeting / banter -> mirror the user's learned historical manner!
    if (style === 'polite') {
      effectiveMode = 'polite_helpful';
      modeDirective =
        'This user consistently behaves politely and respectfully in chat. Reply warmly, politely, and respectfully — NO roasting or teasing.';
    } else if (style === 'friendly_casual') {
      effectiveMode = 'friendly_casual';
      modeDirective =
        'This user is chill and friendly. Reply in a warm, friendly, conversational college-friend manner — keep it pleasant and natural, no harsh roasting.';
    } else if (style === 'playful_banter') {
      effectiveMode = 'playful_banter';
      modeDirective =
        'This user loves lighthearted jokes and banter. Match their fun, witty, playful energy without crossing into rude abuse.';
    } else if (style === 'sarcastic_roaster') {
      effectiveMode = 'savage_roast';
      modeDirective =
        'This user frequently jokes around and roasts in chat. Match their witty, teasing comedy energy with sharp humor.';
    } else {
      effectiveMode = 'uncensored_mirror';
      modeDirective =
        'This user talks in raw, unfiltered slang. Match their casual raw energy while keeping it witty and concise.';
    }
  }

  const samplesText =
    Array.isArray(profile.recentSamples) && profile.recentSamples.length > 0
      ? profile.recentSamples.slice(-4).map(s => `  - "${s.text}" (${s.intent})`).join('\n')
      : '  - (First recorded interaction with this user)';

  const promptBehaviorBlock = `[USER BEHAVIOR & TONE PROFILE FOR ${profile.author || 'Student'}]
- Learned behavior style (${profile.messageCount || 0} msgs observed): ${style}
- Behavioral metrics (0-100): Politeness=${profile.scores.politeness}, Helpfulness=${profile.scores.helpfulness}, Playfulness=${profile.scores.playfulness}, Roast/Tease=${profile.scores.roast}, Aggression/Slang=${profile.scores.aggression}
- Current message intent: ${intent} | Polite simple question: ${currentTone?.isPoliteSimpleQuestion ? 'YES' : 'NO'} | Language: ${currentTone?.language || 'english'}
- Recent behavioral samples from this user:
${samplesText}
- MANDATORY RESPONSE MODE: ${effectiveMode}
- DIRECTIVE: ${modeDirective}`;

  return {
    effectiveMode,
    modeDirective,
    promptBehaviorBlock,
    userStyle: style,
    currentIntent: intent,
  };
}

/**
 * Creates a stateful per-user behavior profiler backed by bounded LRU + optional MongoDB persistence.
 */
export function createUserBehaviorTracker({ getDb } = {}) {
  const profileCache = createBoundedLruMap(2000, 0);

  const normalizeUserId = (userOrId) => {
    if (!userOrId) return null;
    if (typeof userOrId === 'string') return userOrId.trim().toLowerCase();
    const raw = userOrId._id || userOrId.id || userOrId.authorId || userOrId.email || userOrId.regNo;
    return raw ? String(raw).trim().toLowerCase() : null;
  };

  async function getUserBehaviorProfile(userOrId, fallbackAuthor = 'Student') {
    const uid = normalizeUserId(userOrId);
    if (!uid) return defaultProfile('guest', fallbackAuthor);

    const cached = profileCache.get(uid);
    if (cached) return cached;

    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      try {
        const doc = await db.collection('user_behavior_profiles').findOne({ userId: uid });
        if (doc) {
          const { _id, ...clean } = doc;
          profileCache.set(uid, clean);
          return clean;
        }
      } catch {
        /* fallback to fresh default profile */
      }
    }

    const fresh = defaultProfile(uid, fallbackAuthor);
    profileCache.set(uid, fresh);
    return fresh;
  }

  async function recordUserMessageBehavior({ user, userId, author = 'Student', content = '' }) {
    const uid = normalizeUserId(userId || user);
    const tone = analyzeMessageTone(content);
    if (!uid || !tone.cleaned) {
      return { profile: defaultProfile(uid || 'guest', author), tone };
    }

    const prev = await getUserBehaviorProfile(uid, author);
    const alpha = prev.messageCount === 0 ? 0.65 : 0.32;
    const blend = (oldVal, newVal) => Math.round(oldVal * (1 - alpha) + newVal * alpha);

    const nextScores = {
      politeness: blend(prev.scores.politeness, tone.scores.politeness),
      helpfulness: blend(prev.scores.helpfulness, tone.scores.helpfulness),
      playfulness: blend(prev.scores.playfulness, tone.scores.playfulness),
      roast: blend(prev.scores.roast, tone.scores.roast),
      aggression: blend(prev.scores.aggression, tone.scores.aggression),
    };

    const sampleEntry = {
      text: tone.cleaned.slice(0, 80),
      intent: tone.intent,
      ts: new Date().toISOString(),
    };

    const nextProfile = {
      userId: uid,
      author: author || prev.author || 'Student',
      messageCount: (prev.messageCount || 0) + 1,
      dominantStyle: classifyDominantStyle(nextScores),
      scores: nextScores,
      recentSamples: [...(prev.recentSamples || []).slice(-7), sampleEntry],
      updatedAt: sampleEntry.ts,
    };

    profileCache.set(uid, nextProfile);

    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      db.collection('user_behavior_profiles')
        .updateOne({ userId: uid }, { $set: nextProfile }, { upsert: true })
        .catch(() => { /* non-fatal async persistence */ });
    }

    return { profile: nextProfile, tone };
  }

  return {
    getUserBehaviorProfile,
    recordUserMessageBehavior,
    analyzeMessageTone,
    resolveAiResponseMode,
    clearCache() {
      profileCache.clear();
    },
  };
}
