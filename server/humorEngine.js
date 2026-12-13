/**
 * vitChat AI Human Humor & Adaptive Campus Response Engine
 *
 * Mirrors each user's behavior and tone:
 *  - polite_helpful / friendly_casual -> polite, clear, helpful answers (ZERO roasting)
 *  - playful_roast / playful_banter   -> lighthearted witty campus humor
 *  - savage_roast / uncensored_mirror -> sharp college banter & roasts
 */

// Curated authentic human campus dialogue patterns across multiple diverse domains
const HUMAN_CAMPUS_DATABASE = {
  politeResponsesEnglish: {
    attendance: [
      `VIT Bhopal requires a minimum of 75% attendance per course to appear for exams. You can check your exact subject-wise percentage on VTOP under Academics -> Attendance.`,
      `Make sure to keep your attendance at or above 75% in each subject so you stay safe from debarment. You can verify the live count anytime on VTOP.`
    ],
    exam: [
      `Focus on previous year questions (PYQs) from the VIT Life PYQ Vault and class slides first — most CAT and TEE questions follow those core patterns. Best of luck with your prep!`,
      `Start with high-weightage modules and solve 2-3 recent PYQs from the PYQ section here. Let me know the subject if you want specific study tips!`
    ],
    placement: [
      `Start with a structured DSA sheet (like Striver A2Z) solving 2 problems daily, build 2 solid deployed projects, and revise CS fundamentals (OS, DBMS, CN, OOP). Feel free to ask if you need a roadmap!`,
      `Consistency beats intensity for placements — focus on DSA basics, clean projects on GitHub, and core subjects. Happy to help if you want to plan a weekly schedule!`
    ],
    room: [
      `In VIT Bhopal room codes, AB01 refers to Academic Block 1 and AB02 refers to Academic Block 2 (followed by the room number). Hope that helps you find your class quickly!`,
      `AB01 is Academic Block 1 and AB02 is Academic Block 2. You can also check the Campus Guide tab here for directions and timings.`
    ],
    greeting: [
      `Hey! Doing well, hope your day on campus is going smoothly. How can I help you today?`,
      `Hi there! Everything's good here — feel free to ask if you need help with PYQs, timetable, exams, or anything around campus.`
    ],
    general: [
      `Happy to help! Could you share a bit more detail about what you're looking for (like subject, course, or campus topic) so I can give you an exact answer?`,
      `Sure thing! Let me know the specific subject or topic you need help with, and I'll walk you through it clearly.`
    ],
    summarize: [
      `Chat Summary:\n• Students are discussing recent campus updates and queries.\n• Feel free to ask if you'd like details on a specific topic mentioned above.`
    ]
  },

  politeResponsesHinglish: {
    attendance: [
      `VIT Bhopal me exams ke liye minimum 75% attendance zaroori hoti hai. Aap VTOP ke Academics -> Attendance section me exact percentage check kar sakte ho.`,
      `Har subject me 75% ya usse upar attendance maintain rakhna safe rehta hai. Live count aap VTOP par check kar sakte hain.`
    ],
    exam: [
      `Exam prep ke liye pehle VIT Life ke PYQ section se pichle saal ke papers aur teacher ke slides cover kar lo — kaafi questions usi pattern pe aate hain. All the best!`,
      `Important modules aur recent PYQs solve karna best strategy hai. Agar kisi specific subject me help chahiye toh zaroor batana!`
    ],
    placement: [
      `Placements ke liye roz 2 DSA questions (Striver A2Z ya LeetCode) aur 2 strong projects par focus karo, saath me OS/DBMS/OOP revise karte raho. Zaroor achha hoga!`,
      `Regular practice se DSA aur core subjects easily strong ho jaate hain. Agar kisi specific topic ka roadmap chahiye toh pooch sakte ho!`
    ],
    room: [
      `Room codes me AB01 ka matlab Academic Block 1 aur AB02 ka matlab Academic Block 2 hota hai. Campus Guide tab me bhi details mil jayengi!`,
      `AB01 Academic Block 1 hai aur AB02 Academic Block 2. Umeed hai aapko class aasani se mil jayegi!`
    ],
    greeting: [
      `Bilkul badhiya! Aap kaise hain? Bataiye aaj campus, exams, ya padhai me kis cheez me help karu?`,
      `Hello! Sab badiya chal raha hai. Koi bhi doubt ya help chahiye ho toh aaram se pooch sakte hain.`
    ],
    general: [
      `Bilkul help karunga! Thoda detail me bata dijiye ki aap kis topic ya subject ke baare me pooch rahe hain, taaki sahi jawaab de saku.`,
      `Zaroor! Jo bhi doubt hai clearly bata dijiye, main step by step help kar dunga.`
    ],
    summarize: [
      `Chat Summary:\n• Group me students campus aur studies se jude updates discuss kar rahe hain.\n• Kisi specific message ke baare me jaanna ho toh bataiye.`
    ]
  },

  playfulRoastsHinglish: [
    (name) => `${name} bhai itni confident entry maarte hain jaise syllabus exam se 2 hafte pehle hi complete kar liya ho 😂`,
    (name) => `${name} ka plan hamesha solid hota hai — bas execution kal subah 8 baje se shuru hone wala hai 😅`,
    (name) => `${name} group ka official vibe manager hai, padhai ke alawa har cheez me 10/10 energy rehti hai 😄`
  ],

  playfulRoastsEnglish: [
    (name) => `${name} always brings main-character energy, even when the assignment deadline is 10 minutes away 😂`,
    (name) => `${name} has a 100% success rate at saying "I'll start studying after this episode" 😅`,
    (name) => `${name} talks like a senior architect until the compiler throws a missing semicolon error 😄`
  ],

  nameRoastsHinglish: [
    (name) => `${name} group me aise expert banta hai jaise Shark Tank ka chautha judge yahi ho 💀 Shakal dekh ke lagta hai calculator me bhi syntax error la dega.`,
    (name) => `${name} bhai, itna overconfidence kahan se laate ho? Teri baatein sun ke lagta hai dimag pe airplane mode laga hua hai 😭💀`,
    (name) => `${name} reels dekh ke khud ko alpha male samajh raha hai, jabki dukan pe 5 rupaye ka change maangte hue iski aawaz kaanpti hai 💀🤡`,
    (name) => `Isko lagta hai bina padhe 50 LPA ka package iske ghar pe parcel ho jayega 💀 Chill kar ${name} bhai.`,
    (name) => `${name} bhai se ek basic puzzle solve nahi hoti aur chale hain chat me gyaan baatne 💀💅`,
    (name) => `${name} ki baaton me utna hi dum hai jitna ₹50 wale Bluetooth headphones ke bass me hota hai 😭🔥`,
    (name) => `${name} bhai chup ho ja, teri baatein sun ke background me clown music bajne lagta hai 🤡💀`
  ],

  nameRoastsEnglish: [
    (name) => `${name} is talking a lot for someone who needs Google to solve 2+2 under pressure 💀`,
    (name) => `${name} acts like the main character when in reality they wouldn't even make the background credits 💀🗿`,
    (name) => `I would roast ${name}, but their life decisions and search history are already doing all the heavy lifting 😭💀`,
    (name) => `${name} has the confidence of a full-stack developer with the skills of a 'Hello World' tutorial 💀🔥`
  ],

  attendanceHinglish: [
    `Pehle time pe uthna seekh lo bhai, proxy ke bharose degree nahi milti 💀🗿`,
    `Subah 8 baje alarm bajta hai toh bhai phone ko hi dushman samajh leta hai 😭💀`
  ],

  examHinglish: [
    `Exam se 2 ghante pehle YouTube pe 'One Shot Full Syllabus in 15 Minutes' dekhne se topper nahi banega bhai 💀🗿`,
    `Quiz me tukke maar ke bhai aise chill kar raha hai jaise rank 1 aayi ho 😭🤡`
  ],

  campusLifeHinglish: [
    `Wahi roz ka scene — aadhe log so rahe hain, aadhe reel scroll kar rahe hain, aur baaki group me bakwaas 💀`,
    `Group me sab ek dusre ko gyaan de rahe hain jaise sabke paas 5 saal ka CEO experience ho 😭🔥`
  ],

  simpingHinglish: [
    `6 ghante tak novel likh ke tujhe sirf 'K' mil raha hai? 💀 Thoda self-respect pe bhi invest kar le bhai 😭🤡`,
    `Crush ko impress karne ke chakkar me bhai ne apna career side character bana diya hai 💀💅`
  ],

  placementHinglish: [
    `Resume me 'Expert in Communication' likhne ke baad viva me 'yes sir, no sir' bolne wala banda yahi hai 💀🤡`,
    `Bina ek line code likhe bhai 50 LPA ke dream dekh raha hai 💀 Chill kar.`
  ],

  summarizeHinglish: [
    `📋 **Chat Summary:**\n• 90% bina sar-pair ki bakchodi\n• 10% random planning jo kabhi execute nahi hogi 💀`,
    `📋 **TL;DR:**\n• Group me sab ek dusre pe hass rahe hain aur productive kaam 0% hua hai 😭💀`
  ]
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * Cleanse AI text to remove formulaic AI clichés while preserving polite clarity when needed.
 */
export function sanitizeHumanTone(text, { effectiveMode = 'friendly_casual' } = {}) {
  if (!text) return '';
  let cleaned = text.trim();

  // Remove markdown quotes if wrapped
  cleaned = cleaned.replace(/^["']|["']$/g, '').trim();

  // Strip robotic intros
  cleaned = cleaned.replace(/^(as an ai|as a participant|bro really thought that|bro is out here|look at bro|imagine thinking)\s*[,:]?\s*/i, '');

  // Only strip warm greetings/follow-ups in roast/banter modes; keep them for polite_helpful mode
  if (effectiveMode !== 'polite_helpful' && effectiveMode !== 'friendly_casual') {
    cleaned = cleaned.replace(/^(hey there|hello there)\s*[,:]?\s*/i, '');
    cleaned = cleaned.replace(/(what do you think\??|what's up with you\??|how can i help\??|let me know your thoughts\.?|what are you up to\??)$/i, '').trim();
  }

  // Keep replies crisp (slightly more room for polite helpful answers so they don't cut off useful facts)
  const maxChars = effectiveMode === 'polite_helpful' ? 360 : 260;
  if (cleaned.length > maxChars) {
    const sentences = cleaned.match(/[^.!?\n]+[.!?\n]*/g) || [cleaned];
    const maxSentences = effectiveMode === 'polite_helpful' ? 3 : 2;
    if (sentences.length > maxSentences) {
      cleaned = sentences.slice(0, maxSentences).join(' ').trim();
    }
  }

  return cleaned;
}

/**
 * Get authentic human reply calibrated to the user's behavior mode & current message tone.
 */
export function getAuthenticHumanResponse(prompt, author = 'Student', behaviorContext = null) {
  const p = (prompt || '').toLowerCase().trim();
  const effectiveMode = behaviorContext?.effectiveMode || 'friendly_casual';

  const isHinglish =
    behaviorContext?.language === 'hinglish' ||
    (/[a-z]/i.test(p) && (
      p.includes('karo') || p.includes('bhai') || p.includes('kya') || p.includes('hai') ||
      p.includes('nahi') || p.includes('mujhe') || p.includes('tera') || p.includes('tu ') ||
      p.includes('aaj') || p.includes('kal') || p.includes('padhai') || p.includes('batao') ||
      p.includes('kaise') || p.includes('shukriya') || p.includes('yaar') || p.includes('kaunsa')
    ));

  // POLITE / FRIENDLY MODE: Never roast or mock — answer politely and helpfully!
  if (effectiveMode === 'polite_helpful' || effectiveMode === 'friendly_casual') {
    const bank = isHinglish ? HUMAN_CAMPUS_DATABASE.politeResponsesHinglish : HUMAN_CAMPUS_DATABASE.politeResponsesEnglish;

    if (p.includes('summarize') || p.includes('summary')) return pick(bank.summarize);
    if (p.includes('attendance') || p.includes('75%') || p.includes('debar')) return pick(bank.attendance);
    if (p.includes('ab01') || p.includes('ab02') || p.includes('room') || p.includes('block')) return pick(bank.room);
    if (p.includes('exam') || p.includes('cat') || p.includes('fat') || p.includes('tee') || p.includes('pyq') || p.includes('padhai') || p.includes('study') || p.includes('syllabus')) return pick(bank.exam);
    if (p.includes('placement') || p.includes('package') || p.includes('internship') || p.includes('dsa') || p.includes('leetcode')) return pick(bank.placement);
    if (/\b(?:hi|hello|hey|good morning|good evening|good afternoon|kya haal|how are you|namaste|thanks|thank you|shukriya)\b/i.test(p)) return pick(bank.greeting);

    return pick(bank.general);
  }

  // 1. Roast a specific person (calibrate intensity for playful_roast vs savage_roast)
  const roastMatch = p.match(/(?:roast|cook)\s+([a-zA-Z0-9_]+)/i) || p.match(/([a-zA-Z0-9_]+)\s*(?:ko\s*)?(?:roast|cook)/i);
  if (roastMatch) {
    let targetName = roastMatch[1].trim();
    if (['me', 'mujhe', 'humko', 'myself'].includes(targetName.toLowerCase())) {
      targetName = author || 'Bhai';
    }
    if (targetName && targetName.length >= 2 && !['the', 'this', 'karo', 'kar', 'please'].includes(targetName.toLowerCase())) {
      const list = effectiveMode === 'playful_roast'
        ? (isHinglish ? HUMAN_CAMPUS_DATABASE.playfulRoastsHinglish : HUMAN_CAMPUS_DATABASE.playfulRoastsEnglish)
        : (isHinglish ? HUMAN_CAMPUS_DATABASE.nameRoastsHinglish : HUMAN_CAMPUS_DATABASE.nameRoastsEnglish);
      return pick(list)(targetName);
    }
  }

  // 2. Attendance
  if (p.includes('attendance') || p.includes('75%') || p.includes('debar') || p.includes('8:30') || p.includes('ab02') || p.includes('proxy')) {
    return pick(HUMAN_CAMPUS_DATABASE.attendanceHinglish);
  }

  // 3. Exam / Study / CAT / FAT
  if (p.includes('exam') || p.includes('cat') || p.includes('fat') || p.includes('padhai') || p.includes('study') || p.includes('moodle') || p.includes('syllabus')) {
    return pick(HUMAN_CAMPUS_DATABASE.examHinglish);
  }

  // 4. Summarize
  if (p.includes('summarize') || p.includes('summary')) {
    return pick(HUMAN_CAMPUS_DATABASE.summarizeHinglish);
  }

  // 5. Romance / Crush / Simping
  if (p.includes('crush') || p.includes('bandi') || p.includes('ladki') || p.includes('single') || p.includes('dating')) {
    return pick(HUMAN_CAMPUS_DATABASE.simpingHinglish);
  }

  // 6. Placements
  if (p.includes('placement') || p.includes('package') || p.includes('internship') || p.includes('dsa') || p.includes('leetcode')) {
    return pick(HUMAN_CAMPUS_DATABASE.placementHinglish);
  }

  // 7. General Campus life / What's happening
  if (p.includes('happening') || p.includes('chal raha') || p.includes('scene') || p.includes('kya haal')) {
    return pick(HUMAN_CAMPUS_DATABASE.campusLifeHinglish);
  }

  // Fallback for general roasts
  if (p.includes('roast') || p.includes('sigma') || p.includes('bully') || p.includes('cook')) {
    const list = effectiveMode === 'playful_roast'
      ? (isHinglish ? HUMAN_CAMPUS_DATABASE.playfulRoastsHinglish : HUMAN_CAMPUS_DATABASE.playfulRoastsEnglish)
      : (isHinglish ? HUMAN_CAMPUS_DATABASE.nameRoastsHinglish : HUMAN_CAMPUS_DATABASE.nameRoastsEnglish);
    return pick(list)(author || 'Bhai');
  }

  return null;
}
