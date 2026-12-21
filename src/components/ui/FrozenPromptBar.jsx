import { useEffect, useRef, useState, useCallback, memo } from 'react';
import {
  Paperclip,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Square,
  X
} from 'lucide-react';
import {
  ANIME_CAST,
  OVERHANG_PX,
  createInitialActors,
  drawActorOverlay,
  drawActorSprite,
  drawIcePine,
  loadCastSprites,
  updateActorPersonality
} from './frozenCast';
import './FrozenPromptBar.css';

const FROST_STORAGE_KEY = 'vitlife_composer_frost';

function createSeededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readStoredFrost() {
  try {
    const v = localStorage.getItem(FROST_STORAGE_KEY);
    return v === null ? true : v === 'true';
  } catch {
    return true;
  }
}

function detectLightMode() {
  if (typeof document === 'undefined') return false;
  const html = document.documentElement.classList;
  const body = document.body.classList;
  return (
    html.contains('light-theme') ||
    html.contains('light') ||
    body.contains('light-theme') ||
    body.contains('light')
  );
}

function FrozenPromptBar({
  value = '',
  onChange,
  onSubmit,
  placeholder = 'Start typing a PYQ code, question, or campus search...',
  chipLabel = 'Grounding: VIT PYQ Archive',
  onChipClick,
  onClearChip,
  onPlusClick,
  onUploadClick,
  suggestions = [],
  onSelectSuggestion,
  isStreaming = false,
  onStop,
  disabled = false,
  submitLabel = 'Run',
  showReplay = false,
  compact = false,
  inputRef: externalInputRef,
  shimmerKey = 0,
  ariaLabel = 'Prompt and search bar'
}) {
  const internalInputRef = useRef(null);
  const inputElRef = externalInputRef || internalInputRef;
  const surfaceRef = useRef(null);
  const lakeCanvasRef = useRef(null);
  const actorCanvasRef = useRef(null);

  const [focused, setFocused] = useState(false);
  const [frostEnabled, setFrostEnabled] = useState(readStoredFrost);
  const [shimmering, setShimmering] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState('rim freeze');
  const [replayNonce, setReplayNonce] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [dismissedSuggestions, setDismissedSuggestions] = useState(false);

  const showSuggestions =
    focused && value.trim().length > 0 && suggestions.length > 0 && !dismissedSuggestions;

  useEffect(() => {
    setActiveIdx(0);
  }, [value, suggestions.length]);

  const engaged = focused || value.trim().length > 0;
  const engagedRef = useRef(engaged);
  const frostRef = useRef(frostEnabled);
  useEffect(() => {
    engagedRef.current = engaged;
  }, [engaged]);
  useEffect(() => {
    frostRef.current = frostEnabled;
  }, [frostEnabled]);

  useEffect(() => {
    if (!shimmerKey) return undefined;
    setShimmering(false);
    const id1 = requestAnimationFrame(() => setShimmering(true));
    const t = setTimeout(() => setShimmering(false), 600);
    return () => {
      cancelAnimationFrame(id1);
      clearTimeout(t);
    };
  }, [shimmerKey]);

  const toggleFrost = useCallback((nextVal) => {
    setFrostEnabled((prev) => {
      const resolved = typeof nextVal === 'boolean' ? nextVal : !prev;
      try {
        localStorage.setItem(FROST_STORAGE_KEY, String(resolved));
      } catch {
        /* ignore storage failure */
      }
      if (!resolved) {
        setPhaseLabel('frost hidden');
      } else {
        setReplayNonce((n) => n + 1);
      }
      return resolved;
    });
  }, []);

  const handleReplay = useCallback(() => {
    setFrostEnabled(true);
    try {
      localStorage.setItem(FROST_STORAGE_KEY, 'true');
    } catch {
      /* ignore */
    }
    setFocused(false);
    inputElRef.current?.blur?.();
    setReplayNonce((n) => n + 1);
  }, [inputElRef]);

  // Theme-aware 4-stage Frozen-Lake + Anime Character Personality Engine
  useEffect(() => {
    const surface = surfaceRef.current;
    const lakeCanvas = lakeCanvasRef.current;
    const actorCanvas = actorCanvasRef.current;
    if (!surface || !lakeCanvas || !actorCanvas) return undefined;

    const lctx = lakeCanvas.getContext('2d');
    const actx = actorCanvas.getContext('2d');
    if (!lctx || !actx) return undefined;

    const sprites = loadCastSprites();
    const reducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    let lightMode = detectLightMode();
    let W = 0;
    let H = 0;
    let leftEdgeNoise = [];
    let rightEdgeNoise = [];
    let cracks = [];
    let glints = [];
    let trails = [];
    let sprays = [];
    const snow = Array.from({ length: compact ? 16 : 24 }, (_, i) => ({
      x: (i * 47) % 900,
      y: (i * 23) % 140,
      r: i % 3 === 0 ? 1.5 : 1,
      vx: 5 + (i % 4) * 1.8,
      vy: 9 + (i % 3) * 2.8,
      a: 0.22 + (i % 3) * 0.14
    }));

    let castCursor = 3;
    const actors = createInitialActors();
    const mouse = { x: -999, y: -999, inside: false };

    let freezeStart = null;
    let lastTs = null;
    let rafId = null;
    let lastReportedPhase = '';

    const setPhaseSafe = (next) => {
      if (lastReportedPhase !== next) {
        lastReportedPhase = next;
        setPhaseLabel(next);
      }
    };

    const buildGeometry = (w, h) => {
      const rand = createSeededRng(42199);
      const steps = 20;
      leftEdgeNoise = Array.from({ length: steps + 1 }, () => (rand() - 0.5) * 20);
      rightEdgeNoise = Array.from({ length: steps + 1 }, () => (rand() - 0.5) * 20);
      cracks = [];

      const addCrack = (x, y, ang, len, depth, lw) => {
        if (depth <= 0 || len < 10) return;
        const nx = x + Math.cos(ang) * len;
        const ny = y + Math.sin(ang) * len;
        cracks.push({
          x1: x,
          y1: y,
          x2: nx,
          y2: ny,
          lw,
          t0: rand() * 0.45 + (1 - depth / 4) * 0.32
        });
        const spread = 0.38 + rand() * 0.32;
        addCrack(nx, ny, ang + spread, len * 0.65, depth - 1, lw * 0.72);
        if (rand() > 0.38) {
          addCrack(nx, ny, ang - spread * 0.78, len * 0.58, depth - 1, lw * 0.68);
        }
      };

      addCrack(w * 0.12, 0, Math.PI * 0.32, h * 0.42, 3, 0.9);
      addCrack(w * 0.86, 0, Math.PI * 0.68, h * 0.44, 3, 0.9);
      addCrack(w * 0.78, h, -Math.PI * 0.28, h * 0.36, 3, 0.75);
      addCrack(w * 0.22, h, -Math.PI * 0.72, h * 0.34, 2, 0.75);

      glints = Array.from({ length: 34 }, () => ({
        x: rand() * w,
        y: rand() * h,
        s: 1 + rand() * 1.4,
        phase: rand() * Math.PI * 2
      }));
    };

    const drawLake = (elapsed, ts) => {
      if (!W || !H) return;
      const rimP = reducedMotion ? 1 : Math.min(1, elapsed / 0.9);
      const shelfRaw = reducedMotion ? 1 : Math.max(0, Math.min(1, (elapsed - 0.55) / 2.7));
      const shelfP = 1 - Math.pow(1 - shelfRaw, 2.5);
      const lipFade = Math.max(0, 1 - Math.max(0, (shelfP - 0.72) / 0.28));
      const crackP = reducedMotion ? 1 : Math.max(0, Math.min(1, (elapsed - 1.3) / 1.9));
      const isFrozen = elapsed >= 3.3 || reducedMotion;

      if (engagedRef.current) {
        setPhaseSafe('melted (typing)');
      } else if (isFrozen) {
        setPhaseSafe('frozen · cast live');
      } else if (elapsed < 0.65) {
        setPhaseSafe('1/3 rim freeze');
      } else {
        setPhaseSafe('2/3 shelves advancing');
      }

      const radius = W < 768 ? 20 : 24;
      lctx.clearRect(0, 0, W, H);
      lctx.save();
      lctx.beginPath();
      lctx.roundRect(0, 0, W, H, radius);
      lctx.clip();

      // Theme-specific translucent glacial wash
      const edgeWash = lctx.createLinearGradient(0, 0, W, 0);
      if (lightMode) {
        edgeWash.addColorStop(0, `rgba(148, 184, 214, ${0.26 * rimP})`);
        edgeWash.addColorStop(0.16, `rgba(218, 232, 244, ${0.32 * rimP})`);
        edgeWash.addColorStop(0.5, `rgba(240, 246, 252, ${0.14 * rimP})`);
        edgeWash.addColorStop(0.84, `rgba(218, 232, 244, ${0.32 * rimP})`);
        edgeWash.addColorStop(1, `rgba(148, 184, 214, ${0.26 * rimP})`);
      } else {
        edgeWash.addColorStop(0, `rgba(116, 158, 198, ${0.18 * rimP})`);
        edgeWash.addColorStop(0.16, `rgba(26, 40, 56, ${0.22 * rimP})`);
        edgeWash.addColorStop(0.5, `rgba(18, 28, 40, ${0.14 * rimP})`);
        edgeWash.addColorStop(0.84, `rgba(26, 40, 56, ${0.22 * rimP})`);
        edgeWash.addColorStop(1, `rgba(116, 158, 198, ${0.18 * rimP})`);
      }
      lctx.fillStyle = edgeWash;
      lctx.fillRect(0, 0, W, H);

      // Seamless advancing shelves (strictly 0.50 * W each — zero center seam)
      if (shelfP > 0.01 && shelfP < 0.96) {
        const reach = W * 0.5 * shelfP;
        const steps = leftEdgeNoise.length - 1;
        for (const isLeft of [true, false]) {
          const grad = isLeft
            ? lctx.createLinearGradient(0, 0, Math.max(reach, 32), 0)
            : lctx.createLinearGradient(W, 0, Math.min(W - reach, W - 32), 0);
          if (lightMode) {
            grad.addColorStop(0, 'rgba(136, 174, 206, 0.28)');
            grad.addColorStop(0.4, 'rgba(202, 222, 240, 0.24)');
            grad.addColorStop(1, `rgba(255, 255, 255, ${0.55 * lipFade})`);
          } else {
            grad.addColorStop(0, 'rgba(92, 134, 174, 0.24)');
            grad.addColorStop(0.35, 'rgba(32, 50, 70, 0.28)');
            grad.addColorStop(1, `rgba(148, 194, 232, ${0.18 * lipFade})`);
          }

          lctx.beginPath();
          lctx.moveTo(isLeft ? 0 : W, 0);
          for (let i = 0; i <= steps; i++) {
            const y = (H * i) / steps;
            const jag = (isLeft ? leftEdgeNoise[i] : rightEdgeNoise[i]) * lipFade;
            const x = isLeft
              ? Math.min(W * 0.5, Math.max(0, reach + jag))
              : Math.max(W * 0.5, Math.min(W, W - reach + jag));
            lctx.lineTo(x, y);
          }
          lctx.lineTo(isLeft ? 0 : W, H);
          lctx.closePath();
          lctx.fillStyle = grad;
          lctx.fill();

          if (lipFade > 0.04) {
            lctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const y = (H * i) / steps;
              const jag = (isLeft ? leftEdgeNoise[i] : rightEdgeNoise[i]) * lipFade;
              const x = isLeft
                ? Math.min(W * 0.5, reach + jag)
                : Math.max(W * 0.5, W - reach + jag);
              if (i === 0) lctx.moveTo(x, y);
              else lctx.lineTo(x, y);
            }
            lctx.strokeStyle = lightMode
              ? `rgba(88, 128, 166, ${0.42 * lipFade})`
              : `rgba(210, 234, 252, ${0.34 * lipFade})`;
            lctx.lineWidth = 1.25;
            lctx.stroke();
          }
        }
      } else if (shelfP >= 0.96) {
        const fullIce = lctx.createLinearGradient(0, 0, W, H);
        if (lightMode) {
          fullIce.addColorStop(0, 'rgba(156, 192, 224, 0.22)');
          fullIce.addColorStop(0.32, 'rgba(224, 236, 248, 0.16)');
          fullIce.addColorStop(0.5, 'rgba(244, 248, 252, 0.08)');
          fullIce.addColorStop(0.74, 'rgba(224, 236, 248, 0.16)');
          fullIce.addColorStop(1, 'rgba(156, 192, 224, 0.22)');
        } else {
          fullIce.addColorStop(0, 'rgba(110, 152, 192, 0.16)');
          fullIce.addColorStop(0.28, 'rgba(34, 52, 72, 0.18)');
          fullIce.addColorStop(0.5, 'rgba(26, 40, 56, 0.14)');
          fullIce.addColorStop(0.76, 'rgba(34, 52, 72, 0.18)');
          fullIce.addColorStop(1, 'rgba(118, 160, 200, 0.17)');
        }
        lctx.fillStyle = fullIce;
        lctx.fillRect(0, 0, W, H);
      }

      // Outer-flank hairline frost cracks
      if (crackP > 0) {
        lctx.lineCap = 'round';
        for (const c of cracks) {
          const localP = Math.max(0, Math.min(1, (crackP - c.t0 * 0.45) / 0.55));
          if (localP <= 0) continue;
          lctx.strokeStyle = lightMode
            ? `rgba(74, 114, 152, ${0.28 * localP})`
            : `rgba(210, 234, 252, ${0.34 * localP})`;
          lctx.lineWidth = c.lw;
          lctx.beginPath();
          lctx.moveTo(c.x1, c.y1);
          lctx.lineTo(c.x1 + (c.x2 - c.x1) * localP, c.y1 + (c.y2 - c.y1) * localP);
          lctx.stroke();
        }
      }

      // Restrained twinkling ice crystals
      if (shelfP > 0.4) {
        for (const g of glints) {
          const twinkle = 0.25 + 0.5 * Math.pow(Math.max(0, Math.sin(ts * 0.002 + g.phase)), 4);
          lctx.fillStyle = lightMode
            ? `rgba(78, 120, 160, ${twinkle * shelfP * 0.36})`
            : `rgba(226, 240, 252, ${twinkle * shelfP * 0.42})`;
          lctx.fillRect(g.x, g.y, g.s, g.s);
        }
      }

      // Interactive pointer thaw halo
      if (mouse.inside && !engagedRef.current) {
        lctx.globalCompositeOperation = 'destination-out';
        const thaw = lctx.createRadialGradient(mouse.x, mouse.y, 6, mouse.x, mouse.y, 72);
        thaw.addColorStop(0, 'rgba(0,0,0,0.72)');
        thaw.addColorStop(0.55, 'rgba(0,0,0,0.22)');
        thaw.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = thaw;
        lctx.fillRect(mouse.x - 76, mouse.y - 76, 152, 152);
        lctx.globalCompositeOperation = 'source-over';
      }

      // Crisp frosted silhouette ring
      lctx.strokeStyle = lightMode
        ? `rgba(98, 138, 176, ${0.34 * rimP})`
        : `rgba(182, 214, 244, ${0.26 * rimP})`;
      lctx.lineWidth = 1.25;
      lctx.beginPath();
      lctx.roundRect(0.7, 0.7, W - 1.4, H - 1.4, Math.max(12, radius - 1));
      lctx.stroke();
      lctx.restore();
    };

    const drawActors = (dt, elapsed, ts) => {
      actx.clearRect(0, 0, W, H + OVERHANG_PX);
      const shelfReady = reducedMotion ? 1 : Math.max(0, Math.min(1, (elapsed - 1.15) / 0.9));
      if (shelfReady <= 0.02 || W < 180) return;

      // Micro-snowflakes tuned per theme
      for (const f of snow) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.y > H + OVERHANG_PX - 6) {
          f.y = -2;
          f.x = Math.random() * W;
        }
        if (f.x > W + 4) f.x = -2;
        actx.fillStyle = lightMode
          ? `rgba(82, 120, 156, ${f.a * shelfReady * 0.72})`
          : `rgba(226, 240, 252, ${f.a * shelfReady})`;
        actx.fillRect(Math.round(f.x), Math.round(f.y), f.r > 1.2 ? 2 : 1, f.r > 1.2 ? 2 : 1);
      }

      // Characters skate along the top rim overhanging cleanly so text & toolbar stay legible
      const skatingLaneY = OVERHANG_PX + 10;
      const minX = 48;
      const maxX = W >= 680 ? Math.max(minX + 120, W - 265) : Math.max(minX + 80, W - 44);

      const used = () => new Set(actors.map((a) => a.castIdx));
      const pickNextCast = () => {
        for (let tries = 0; tries < ANIME_CAST.length; tries++) {
          const cand = castCursor % ANIME_CAST.length;
          castCursor++;
          if (!used().has(cand)) return cand;
        }
        return castCursor++ % ANIME_CAST.length;
      };

      for (const a of actors) {
        const events = updateActorPersonality(a, dt, skatingLaneY, minX, maxX, pickNextCast);
        if (!a.inAction || ANIME_CAST[a.castIdx].actionType !== 'lost') {
          trails.push({ x: a.x, y: a.y + 1.5, life: 1.3, max: 1.3 });
        }
        for (const ev of events) {
          if (ev.kind === 'burst') {
            for (let i = 0; i < 4; i++) {
              sprays.push({
                x: ev.x + (Math.random() - 0.5) * 10,
                y: ev.y,
                vx: (Math.random() - 0.5) * 32,
                vy: -14 - Math.random() * 14,
                life: 0.42,
                max: 0.42
              });
            }
          } else if (ev.kind === 'swirl') {
            sprays.push({
              x: ev.x + (Math.random() - 0.5) * 16,
              y: ev.y + (Math.random() - 0.5) * 10,
              vx: (Math.random() - 0.5) * 18,
              vy: -6 - Math.random() * 10,
              life: 0.55,
              max: 0.55
            });
          }
        }
        if (Math.random() < dt * 3.8 && (!a.inAction || ANIME_CAST[a.castIdx].actionType === 'twirl')) {
          sprays.push({
            x: a.x - a.dir * 6,
            y: a.y,
            vx: -a.dir * (8 + Math.random() * 10),
            vy: -5 - Math.random() * 8,
            life: 0.38,
            max: 0.38
          });
        }
      }
      if (trails.length > 84) trails.splice(0, trails.length - 84);

      for (let i = trails.length - 1; i >= 0; i--) {
        const tr = trails[i];
        tr.life -= dt;
        if (tr.life <= 0) {
          trails.splice(i, 1);
          continue;
        }
        actx.fillStyle = lightMode
          ? `rgba(72, 110, 148, ${(tr.life / tr.max) * 0.28 * shelfReady})`
          : `rgba(214, 234, 252, ${(tr.life / tr.max) * 0.28 * shelfReady})`;
        actx.fillRect(Math.round(tr.x), Math.round(tr.y), 2, 1);
      }

      for (let i = sprays.length - 1; i >= 0; i--) {
        const sp = sprays[i];
        sp.life -= dt;
        if (sp.life <= 0) {
          sprays.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 24 * dt;
        actx.fillStyle = lightMode
          ? `rgba(76, 118, 158, ${(sp.life / sp.max) * 0.58})`
          : `rgba(226, 240, 252, ${(sp.life / sp.max) * 0.65})`;
        actx.fillRect(Math.round(sp.x), Math.round(sp.y), 1.8, 1.8);
      }

      actx.save();
      actx.globalAlpha = shelfReady;
      if (W > 460 && !compact) {
        drawIcePine(actx, W - 92, skatingLaneY + 3, lightMode);
      }
      const sorted = [...actors].sort((a, b) => a.y - b.y);
      const visibleActors = sorted.filter((a) => !(W < 360 && a !== actors[0] && a !== actors[1]));
      for (const a of visibleActors) {
        drawActorSprite(actx, a, sprites, lightMode);
      }
      for (const a of visibleActors) {
        drawActorOverlay(actx, a, lightMode, ts, W);
      }
      actx.restore();
    };

    const resize = () => {
      const rect = surface.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = rect.width;
      H = rect.height;
      lakeCanvas.width = Math.round(W * dpr);
      lakeCanvas.height = Math.round(H * dpr);
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      actorCanvas.width = Math.round(W * dpr);
      actorCanvas.height = Math.round((H + OVERHANG_PX) * dpr);
      actx.setTransform(dpr, 0, 0, dpr, 0, 0);
      actx.imageSmoothingEnabled = true;
      buildGeometry(W, H);
      if (reducedMotion && frostRef.current) {
        drawLake(99, 0);
        drawActors(0, 99, 0);
      }
    };

    const tick = (ts) => {
      rafId = null;
      if (!frostRef.current || document.hidden || engagedRef.current) return;
      lightMode = detectLightMode();
      if (freezeStart === null) freezeStart = ts;
      if (lastTs === null) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;
      const elapsed = (ts - freezeStart) / 1000;
      drawLake(elapsed, ts);
      drawActors(dt, elapsed, ts);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!frostRef.current || engagedRef.current || document.hidden) return;
      if (reducedMotion) {
        lightMode = detectLightMode();
        drawLake(99, 0);
        drawActors(0, 99, 0);
        return;
      }
      if (!rafId) {
        lastTs = null;
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e) => {
      const rect = surface.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.inside = true;
    };
    const onPointerLeave = () => {
      mouse.inside = false;
    };
    const onVisibility = () => {
      if (!document.hidden) startLoop();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(surface);
    const mo = new MutationObserver(() => {
      lightMode = detectLightMode();
      if (reducedMotion && frostRef.current) {
        drawLake(99, 0);
        drawActors(0, 99, 0);
      }
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    surface.addEventListener('pointermove', onPointerMove);
    surface.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);

    resize();
    if (!engagedRef.current && frostRef.current) {
      startLoop();
    } else if (engagedRef.current) {
      setPhaseSafe('melted (typing)');
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
      surface.removeEventListener('pointermove', onPointerMove);
      surface.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [frostEnabled, engaged, replayNonce, compact]);

  const handleTextareaChange = (e) => {
    const next = e.target.value;
    setDismissedSuggestions(false);
    onChange?.(next);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
  };

  const handleKeyDown = (e) => {
    if (showSuggestions) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissedSuggestions(true);
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      if (!isStreaming && !disabled && value.trim()) {
        if (!e.ctrlKey && !e.metaKey && showSuggestions && suggestions[activeIdx] && onSelectSuggestion) {
          setDismissedSuggestions(true);
          onSelectSuggestion(suggestions[activeIdx]);
          return;
        }
        setDismissedSuggestions(true);
        onSubmit?.(value.trim());
      }
    }
  };

  return (
    <div className={`fpb-wrap ${compact ? 'is-compact' : ''}`}>
      {showReplay && (
        <div className="fpb-top-controls">
          <span className="fpb-phase-chip">{phaseLabel}</span>
          <button type="button" className="fpb-replay-btn" onClick={handleReplay}>
            <RotateCcw size={12} strokeWidth={1.6} aria-hidden="true" />
            <span>Replay Freeze</span>
          </button>
        </div>
      )}

      <div
        className="fpb-root"
        data-engaged={engaged ? 'true' : 'false'}
        data-frost={frostEnabled ? 'true' : 'false'}
        data-shimmer={shimmering ? 'true' : 'false'}
      >
        <button
          type="button"
          className="fpb-dismiss-pill"
          onClick={() => toggleFrost()}
        >
          <Snowflake size={11} strokeWidth={1.7} aria-hidden="true" />
          <span>{frostEnabled ? 'Hide frost' : 'Show frost'}</span>
        </button>

        <div className="fpb-rim-glow" aria-hidden="true" />
        <canvas ref={actorCanvasRef} className="fpb-actor-canvas" aria-hidden="true" />

        <div ref={surfaceRef} className="fpb-surface">
          <canvas ref={lakeCanvasRef} className="fpb-lake-canvas" aria-hidden="true" />

          <div className="fpb-input-wrap">
            <textarea
              ref={inputElRef}
              className="fpb-textarea"
              rows={1}
              value={value}
              onChange={handleTextareaChange}
              onFocus={() => {
                setFocused(true);
                setDismissedSuggestions(false);
              }}
              onBlur={() => setFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              aria-label={ariaLabel}
            />
            <div className="fpb-shimmer" aria-hidden="true" />
          </div>

          <div className="fpb-toolbar">
            <div className="fpb-left">
              {onPlusClick && (
                <button
                  type="button"
                  className="fpb-icon-btn"
                  onClick={onPlusClick}
                  title="Insert starter prompt"
                  aria-label="Insert starter prompt"
                >
                  <Plus size={15} strokeWidth={1.7} aria-hidden="true" />
                </button>
              )}
              {onUploadClick && (
                <button
                  type="button"
                  className="fpb-icon-btn"
                  onClick={onUploadClick}
                  title="Upload PYQ paper"
                  aria-label="Upload PYQ paper"
                >
                  <Paperclip size={14} strokeWidth={1.6} aria-hidden="true" />
                </button>
              )}
              {onChipClick && (
                <button type="button" className="fpb-pill-btn" onClick={onChipClick}>
                  <SlidersHorizontal size={13} strokeWidth={1.6} aria-hidden="true" />
                  <span>Tools</span>
                </button>
              )}
              {chipLabel && (
                <button
                  type="button"
                  className="fpb-chip"
                  onClick={onChipClick}
                  title={onChipClick ? 'Switch mode' : undefined}
                >
                  <span>{chipLabel}</span>
                  {(onClearChip || onChipClick) && (
                    <span
                      role="button"
                      tabIndex={-1}
                      className="fpb-chip-x"
                      aria-label="Reset search mode"
                      onClick={(e) => {
                        if (onClearChip) {
                          e.stopPropagation();
                          onClearChip();
                        }
                      }}
                    >
                      <X size={12} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                  )}
                </button>
              )}
            </div>

            <div className="fpb-right">
              {!frostEnabled && (
                <button
                  type="button"
                  className="fpb-icon-btn"
                  onClick={() => toggleFrost(true)}
                  title="Show frost animation"
                  aria-label="Show frost animation"
                >
                  <Snowflake size={14} strokeWidth={1.6} aria-hidden="true" />
                </button>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  className="fpb-run-btn is-stop"
                  onClick={onStop}
                  aria-label="Stop generation"
                >
                  <Square size={12} strokeWidth={2} fill="currentColor" aria-hidden="true" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="fpb-run-btn"
                  disabled={disabled || !value.trim()}
                  onClick={() => value.trim() && onSubmit?.(value.trim())}
                >
                  <span>{submitLabel}</span>
                  <span className="fpb-run-kbd" aria-hidden="true">Ctrl &#8629;</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {showSuggestions && (
          <div className="fpb-suggestions" role="listbox" aria-label="Search suggestions">
            {suggestions.map((item, idx) => {
              const IconComp = item.icon;
              const isActive = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  className={`fpb-suggestion-item ${isActive ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setDismissedSuggestions(true);
                    onSelectSuggestion?.(item);
                  }}
                >
                  <span className="fpb-suggestion-icon">
                    {IconComp ? <IconComp size={14} strokeWidth={1.75} aria-hidden="true" /> : null}
                  </span>
                  <span className="fpb-suggestion-text">
                    <span className="fpb-suggestion-title">{item.title}</span>
                    {item.sub && <span className="fpb-suggestion-sub">{item.sub}</span>}
                  </span>
                  {item.badge && <span className="fpb-suggestion-badge">{item.badge}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(FrozenPromptBar);
