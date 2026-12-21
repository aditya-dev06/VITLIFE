/**
 * Character roster, multi-frame sprite sheet cache, and per-character
 * personality state machine for FrozenPromptBar.
 *
 * Explicit cast (per docs/anime-sprite-spec.md):
 *  - pirate      : Monkey D. Luffy (One Piece)
 *  - tracksuit   : Natsuki Subaru (Re:Zero)
 *  - skater_girl : Marin Kitagawa (My Dress-Up Darling)
 *  - ronin       : Roronoa Zoro (One Piece)
 *
 * Each *_sheet.png contains 3 equal horizontal frames [idle, stride_A, stride_B]
 * with locally animated arms, legs, scarf/hair, and coat sway.
 */

export const OVERHANG_PX = 72;

export const ANIME_CAST = [
  {
    id: 'pirate',
    name: 'Monkey D. Luffy',
    sheetUrl: '/assets/chibis/pirate_sheet.png',
    spriteUrl: '/assets/chibis/pirate.png',
    frameCount: 3,
    naturalFacing: 1,
    speed: 44,
    spriteHeight: 36,
    bobAmp: 2.0,
    bobFreq: 2.3,
    laneAmp: 3.4,
    strideFps: 7.5,
    actionType: 'hop',
    actionCooldown: [3.2, 5.4],
    actionDuration: 0.72,
    phrases: ['Meat!', "Let's go!", 'Adventure!'],
    palette: { primary: '#b9383c', hair: '#181a1f', accent: '#d1bd97' }
  },
  {
    id: 'tracksuit',
    name: 'Natsuki Subaru',
    sheetUrl: '/assets/chibis/tracksuit_sheet.png',
    spriteUrl: '/assets/chibis/tracksuit.png',
    frameCount: 3,
    naturalFacing: 1,
    speed: 48,
    spriteHeight: 35,
    bobAmp: 1.7,
    bobFreq: 2.55,
    laneAmp: 2.8,
    strideFps: 8.2,
    actionType: 'pose',
    actionCooldown: [3.8, 6.2],
    actionDuration: 1.75,
    phrases: ['I got this!', 'Next exam!', 'No reset!'],
    palette: { primary: '#22262e', hair: '#1a1c22', accent: '#e88034' }
  },
  {
    id: 'skater_girl',
    name: 'Marin Kitagawa',
    sheetUrl: '/assets/chibis/skater_girl_sheet.png',
    spriteUrl: '/assets/chibis/skater_girl.png',
    frameCount: 3,
    naturalFacing: 1,
    speed: 35,
    spriteHeight: 36,
    bobAmp: 1.2,
    bobFreq: 1.45,
    laneAmp: 7.2,
    strideFps: 5.0,
    actionType: 'twirl',
    actionCooldown: [3.4, 5.8],
    actionDuration: 1.15,
    phrases: ['So pretty!', 'Nice glide', 'Love this'],
    palette: { primary: '#e4d6c4', hair: '#f4e0ae', accent: '#e87698' }
  },
  {
    id: 'ronin',
    name: 'Roronoa Zoro',
    sheetUrl: '/assets/chibis/ronin_sheet.png',
    spriteUrl: '/assets/chibis/ronin.png',
    frameCount: 3,
    naturalFacing: 1,
    speed: 30,
    spriteHeight: 35,
    bobAmp: 1.0,
    bobFreq: 1.6,
    laneAmp: 2.2,
    strideFps: 4.8,
    actionType: 'lost',
    actionCooldown: [3.0, 5.2],
    actionDuration: 2.15,
    phrases: ['Which block?', 'East... right?', 'AB1?'],
    palette: { primary: '#244a3a', hair: '#549868', accent: '#a62a30' }
  }
];

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Load & cache 3-frame transparent PNG sprite sheets once per browser session.
 */
const sharedSpriteCache = new Map();

export function loadCastSprites() {
  for (const spec of ANIME_CAST) {
    if (sharedSpriteCache.has(spec.id)) continue;
    const entry = {
      img: new Image(),
      loaded: false,
      failed: false,
      isSheet: true,
      frameCount: spec.frameCount || 3
    };
    entry.img.decoding = 'async';
    entry.img.onload = () => {
      entry.loaded = entry.img.naturalWidth > 0;
    };
    entry.img.onerror = () => {
      // Fallback to single idle frame PNG if sheet fails
      if (entry.isSheet && spec.spriteUrl) {
        entry.isSheet = false;
        entry.frameCount = 1;
        entry.img.src = spec.spriteUrl;
      } else {
        entry.failed = true;
      }
    };
    entry.img.src = spec.sheetUrl;
    sharedSpriteCache.set(spec.id, entry);
  }
  return sharedSpriteCache;
}

export function createInitialActors() {
  return [
    {
      castIdx: 0,
      x: 118,
      dir: 1,
      t: 0,
      animClock: 0,
      laneOffset: 0,
      actionTimer: 0,
      actionCooldown: randRange(1.8, 3.2),
      actionElapsed: 0,
      inAction: false,
      phrase: '',
      phraseTimer: 0,
      flippedLook: false
    },
    {
      castIdx: 1,
      x: 310,
      dir: -1,
      t: 1.3,
      animClock: 0.4,
      laneOffset: 5,
      actionTimer: 0,
      actionCooldown: randRange(2.4, 4.2),
      actionElapsed: 0,
      inAction: false,
      phrase: '',
      phraseTimer: 0,
      flippedLook: false
    },
    {
      castIdx: 2,
      x: 495,
      dir: 1,
      t: 2.7,
      animClock: 0.9,
      laneOffset: -4,
      actionTimer: 0,
      actionCooldown: randRange(2.0, 3.8),
      actionElapsed: 0,
      inAction: false,
      phrase: '',
      phraseTimer: 0,
      flippedLook: false
    }
  ];
}

/**
 * Advance movement + distinct personality + limb frame cycle for one actor.
 */
export function updateActorPersonality(actor, dt, skatingLaneY, minX, maxX, pickNextCast) {
  const spec = ANIME_CAST[actor.castIdx];
  const emitParticles = [];

  if (actor.phraseTimer > 0) {
    actor.phraseTimer = Math.max(0, actor.phraseTimer - dt);
  }

  actor.t += dt * 3.1;
  actor.animClock = (actor.animClock || 0) + dt * spec.strideFps;

  if (!actor.inAction) {
    actor.actionCooldown -= dt;
    if (actor.actionCooldown <= 0) {
      actor.inAction = true;
      actor.actionElapsed = 0;
      actor.actionTimer = spec.actionDuration;
      actor.phrase = spec.phrases[Math.floor(Math.random() * spec.phrases.length)];
      actor.phraseTimer = Math.min(spec.actionDuration + 0.7, 2.3);
      actor.flippedLook = false;
    }
  }

  let speedMult = 1;
  let extraY = 0;
  let scaleX = 1;
  let scaleY = 1;
  let tilt = 0;
  let showQuestion = false;
  let showSpark = false;
  // Walk cycle uses [0, 1, 2, 1] for smooth HD cel-shaded stride animation
  const cycle = [0, 1, 2, 1];
  let frameIdx = cycle[Math.floor(actor.animClock) % cycle.length];

  if (actor.inAction) {
    actor.actionElapsed += dt;
    const p = Math.min(1, actor.actionElapsed / Math.max(0.1, actor.actionTimer));

    if (spec.actionType === 'hop') {
      const arc = Math.sin(p * Math.PI);
      extraY = -arc * 11;
      scaleY = 1 + (p < 0.25 || p > 0.75 ? -0.1 : 0.08);
      scaleX = 2 - scaleY;
      tilt = actor.dir * Math.sin(p * Math.PI * 2) * 0.08;
      speedMult = 1.25;
      frameIdx = arc > 0.35 ? 1 : 2;
      if (p < 0.1 || p > 0.9) {
        emitParticles.push({ x: actor.x, y: skatingLaneY + actor.laneOffset, kind: 'burst' });
      }
    } else if (spec.actionType === 'pose') {
      speedMult = 0.05;
      scaleY = p < 0.3 ? 0.92 + (p / 0.3) * 0.08 : 1.03;
      scaleX = 2 - scaleY;
      frameIdx = p > 0.3 ? 1 : 0; // dynamic fist-up ready stance
      showSpark = p > 0.3 && p < 0.92;
    } else if (spec.actionType === 'twirl') {
      speedMult = 0.65;
      const spinCos = Math.cos(p * Math.PI * 2);
      scaleX = Math.abs(spinCos) < 0.2 ? 0.2 : Math.abs(spinCos);
      actor.flippedLook = spinCos < 0;
      extraY = -Math.sin(p * Math.PI) * 5;
      frameIdx = 1; // extended figure-skating leg & arms out!
      if (Math.random() < dt * 16) {
        emitParticles.push({ x: actor.x, y: skatingLaneY + actor.laneOffset - 12, kind: 'swirl' });
      }
    } else if (spec.actionType === 'lost') {
      speedMult = 0;
      showQuestion = true;
      frameIdx = 0; // paused looking around
      actor.flippedLook = Math.floor(p * 3) % 2 === 1;
    }

    if (actor.actionElapsed >= actor.actionTimer) {
      actor.inAction = false;
      actor.flippedLook = false;
      actor.actionCooldown = randRange(spec.actionCooldown[0], spec.actionCooldown[1]);
      if (spec.actionType === 'lost') {
        actor.dir *= -1;
      }
    }
  }

  actor.x += actor.dir * dt * spec.speed * speedMult;
  const bob = Math.abs(Math.sin(actor.t * spec.bobFreq)) * spec.bobAmp * (speedMult > 0.2 ? 1 : 0.25);
  const laneWave = Math.sin(actor.t * 0.55) * spec.laneAmp;
  actor.y = skatingLaneY + actor.laneOffset + laneWave;
  actor.renderMeta = { bob, extraY, scaleX, scaleY, tilt, showQuestion, showSpark, frameIdx };

  if (actor.dir > 0 && actor.x > maxX) {
    actor.dir = -1;
    actor.castIdx = pickNextCast();
    actor.x = maxX;
    actor.inAction = false;
    actor.actionCooldown = randRange(2.2, 4.4);
    actor.phraseTimer = 0;
  } else if (actor.dir < 0 && actor.x < minX) {
    actor.dir = 1;
    actor.castIdx = pickNextCast();
    actor.x = minX;
    actor.inAction = false;
    actor.actionCooldown = randRange(2.2, 4.4);
    actor.phraseTimer = 0;
  }

  return emitParticles;
}

function drawFallbackChibi(ctx, spec, phase) {
  const leg = Math.sin(phase) * 3.2;
  ctx.fillStyle = '#1b1f26';
  ctx.beginPath();
  ctx.roundRect(-4.5 - leg * 0.4, -8, 3.8, 7, 1.5);
  ctx.roundRect(0.6 + leg * 0.4, -8, 3.8, 7, 1.5);
  ctx.fill();
  ctx.fillStyle = spec.palette.primary;
  ctx.beginPath();
  ctx.roundRect(-6, -16.5, 12, 9.2, 3);
  ctx.fill();
  ctx.fillStyle = spec.palette.accent;
  ctx.fillRect(-6, -10.5, 12, 2);
  ctx.fillStyle = '#f6dfd0';
  ctx.beginPath();
  ctx.arc(0, -22, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#181a1f';
  ctx.beginPath();
  ctx.arc(-1.8, -21.5, 1.15, 0, Math.PI * 2);
  ctx.arc(2.8, -21.5, 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = spec.palette.hair;
  ctx.beginPath();
  ctx.arc(0, -24, 7.8, Math.PI * 0.9, Math.PI * 2.1);
  ctx.fill();
}

function drawSpeechPill(ctx, text, x, topY, lightMode, alpha, canvasWidth = 600) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = '600 8.5px Inter, system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(text).width;
  const padX = 6;
  const bw = tw + padX * 2;
  const bh = 15;
  const bx = Math.max(8, Math.min(canvasWidth - bw - 8, Math.round(x - bw / 2)));
  const by = Math.max(4, Math.round(topY - bh - 4));
  const tipX = Math.max(bx + 7, Math.min(bx + bw - 7, Math.round(x)));

  ctx.fillStyle = lightMode ? 'rgba(255, 255, 255, 0.96)' : 'rgba(20, 20, 22, 0.94)';
  ctx.strokeStyle = lightMode ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 8);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(tipX - 3, by + bh);
  ctx.lineTo(tipX, by + bh + 3.5);
  ctx.lineTo(tipX + 3, by + bh);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = lightMode ? '#1f1f1f' : '#ececec';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.3);
  ctx.restore();
}

export function drawActorSprite(ctx, actor, sprites, lightMode) {
  const spec = ANIME_CAST[actor.castIdx];
  const meta = actor.renderMeta || {
    bob: 0,
    extraY: 0,
    scaleX: 1,
    scaleY: 1,
    tilt: 0,
    showQuestion: false,
    showSpark: false,
    frameIdx: 0
  };
  const entry = sprites.get(spec.id);
  const effectiveDir = actor.flippedLook ? -actor.dir : actor.dir;
  const flipX = effectiveDir * spec.naturalFacing < 0 ? -1 : 1;

  const shadowScale = Math.max(0.55, 1 + meta.extraY / 28);
  ctx.save();
  ctx.translate(Math.round(actor.x), Math.round(actor.y));

  // Soft grounded contact shadow
  ctx.fillStyle = lightMode ? 'rgba(42, 66, 92, 0.22)' : 'rgba(0, 0, 0, 0.44)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5, 7.5 * shadowScale, 2.0 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -meta.bob + meta.extraY);
  ctx.rotate(meta.tilt);
  ctx.scale(meta.scaleX * flipX, meta.scaleY);

  let drawnHeight = 32;
  if (entry && entry.loaded && !entry.failed) {
    const img = entry.img;
    const h = spec.spriteHeight;
    const count = entry.isSheet ? entry.frameCount : 1;
    const fw = img.naturalWidth / count;
    const fh = img.naturalHeight;
    const fi = Math.min(count - 1, Math.max(0, meta.frameIdx || 0));
    const ratio = fw / Math.max(1, fh);
    const w = h * ratio;
    drawnHeight = h;
    const prevSmooth = ctx.imageSmoothingEnabled;
    const prevQuality = ctx.imageSmoothingQuality;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, fi * fw, 0, fw, fh, -w / 2, -h + 3, w, h);
    ctx.imageSmoothingEnabled = prevSmooth;
    ctx.imageSmoothingQuality = prevQuality;
  } else {
    drawFallbackChibi(ctx, spec, actor.t);
  }
  ctx.restore();

  if (actor.renderMeta) {
    actor.renderMeta.drawnHeight = drawnHeight;
  }
}

export function drawActorOverlay(ctx, actor, lightMode, ts, canvasWidth) {
  const spec = ANIME_CAST[actor.castIdx];
  const meta = actor.renderMeta || {
    bob: 0,
    extraY: 0,
    showQuestion: false,
    showSpark: false,
    drawnHeight: spec.spriteHeight
  };
  const drawnHeight = meta.drawnHeight || spec.spriteHeight;

  if (meta.showSpark) {
    const pulse = 0.75 + Math.sin(ts * 0.012) * 0.25;
    const sy = actor.y - drawnHeight - 4 + meta.extraY;
    ctx.save();
    ctx.translate(actor.x + 14, sy);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = lightMode ? '#1f1f1f' : '#f1f3f5';
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(2, -1.2);
    ctx.lineTo(4.8, 0);
    ctx.lineTo(2, 1.2);
    ctx.lineTo(0, 4.5);
    ctx.lineTo(-2, 1.2);
    ctx.lineTo(-4.8, 0);
    ctx.lineTo(-2, -1.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (meta.showQuestion && !actor.phraseTimer) {
    drawSpeechPill(ctx, '?', actor.x, actor.y - drawnHeight - meta.bob + meta.extraY, lightMode, 0.96, canvasWidth);
  } else if (actor.phraseTimer > 0 && actor.phrase) {
    const alpha = actor.phraseTimer < 0.35 ? actor.phraseTimer / 0.35 : 0.96;
    drawSpeechPill(ctx, actor.phrase, actor.x, actor.y - drawnHeight - meta.bob + meta.extraY, lightMode, alpha, canvasWidth);
  }
}

export function drawIcePine(ctx, x, y, lightMode) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.fillStyle = lightMode ? 'rgba(54, 82, 110, 0.16)' : 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5, 11, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = lightMode ? '#4a647a' : '#1e2c38';
  ctx.beginPath();
  ctx.moveTo(0, -18); ctx.lineTo(-8, -8); ctx.lineTo(8, -8); ctx.closePath();
  ctx.moveTo(0, -12); ctx.lineTo(-10, -1); ctx.lineTo(10, -1); ctx.closePath();
  ctx.fill();

  ctx.fillStyle = lightMode ? 'rgba(255, 255, 255, 0.9)' : 'rgba(220, 236, 250, 0.58)';
  ctx.beginPath();
  ctx.moveTo(0, -18); ctx.lineTo(-4.5, -12.5); ctx.lineTo(0, -13.6); ctx.lineTo(4.5, -12.5); ctx.closePath();
  ctx.fill();

  if (!lightMode) {
    const g = ctx.createRadialGradient(9.5, -3.5, 1, 9.5, -3.5, 13);
    g.addColorStop(0, 'rgba(244, 224, 198, 0.28)');
    g.addColorStop(1, 'rgba(244, 224, 198, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-4, -17, 27, 27);
    ctx.fillStyle = '#f0dec6';
    ctx.fillRect(8.5, -4.5, 2, 2.4);
  }
  ctx.restore();
}
