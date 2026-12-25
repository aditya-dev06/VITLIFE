import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
} from 'lucide-react';
import {
  dataUrlToObjectUrl,
  isSafeMediaUrl,
  resolveChatMediaSrc,
} from '../utils/chatMediaClient';

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function sanitizeDownloadFilename(rawName, src, mimeHint, isGif) {
  let base = typeof rawName === 'string'
    ? rawName.replace(/\\/g, '/').split('/').pop() || ''
    : '';
  base = base.replace(/[\\/:*?"<>|]+/g, '_').trim();
  base = Array.from(base).filter((ch) => {
    const code = ch.charCodeAt(0);
    return code >= 32 && code !== 127;
  }).join('');
  if (!base || base === 'Chat image' || base === 'Photo') {
    base = `vitlife_${isGif ? 'gif' : 'image'}_${Date.now()}`;
  }

  const hasExt = /\.(jpe?g|png|webp|gif)$/i.test(base);
  if (hasExt) return base;

  let ext = isGif ? '.gif' : '';
  if (!ext && mimeHint) {
    const cleanMime = String(mimeHint).split(';')[0].trim().toLowerCase();
    ext = MIME_TO_EXT[cleanMime] || '';
  }
  if (!ext && typeof src === 'string') {
    const dataMatch = src.match(/^data:(image\/[a-z0-9+.-]+)/i);
    if (dataMatch) ext = MIME_TO_EXT[dataMatch[1].toLowerCase()] || '';
    if (!ext) {
      const pathMatch = src.split(/[?#]/)[0].match(/\.(jpe?g|png|webp|gif)$/i);
      if (pathMatch) ext = `.${pathMatch[1].toLowerCase()}`;
    }
  }
  return `${base}${ext || '.jpg'}`;
}

function triggerAnchorDownload(href, filename) {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function downloadChatImage({ src, fileName, isGif, token }) {
  if (!src || !isSafeMediaUrl(src)) {
    throw new Error('Image URL is unavailable or blocked.');
  }

  if (src.startsWith('data:')) {
    const blobUrl = dataUrlToObjectUrl(src);
    if (!blobUrl) throw new Error('Unable to prepare image download.');
    const safeName = sanitizeDownloadFilename(fileName, src, '', isGif);
    triggerAnchorDownload(blobUrl, safeName);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup failure
      }
    }, 10000);
    return safeName;
  }

  if (src.startsWith('blob:')) {
    const safeName = sanitizeDownloadFilename(fileName, src, '', isGif);
    triggerAnchorDownload(src, safeName);
    return safeName;
  }

  // Try authenticated same-origin or CORS fetch -> Blob download for real file save
  try {
    const isSameOriginApi = src.startsWith('/api/') || src.startsWith('/uploads/');
    const headers = isSameOriginApi && token ? { Authorization: `Bearer ${token}` } : undefined;
    const res = await fetch(src, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const safeName = sanitizeDownloadFilename(fileName, src, blob.type, isGif);
    triggerAnchorDownload(objectUrl, safeName);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup failure
      }
    }, 10000);
    return safeName;
  } catch {
    // Fallback if third-party host blocks CORS fetch
    const safeName = sanitizeDownloadFilename(fileName, src, '', isGif);
    const popup = window.open(src, '_blank', 'noopener,noreferrer');
    if (!popup) {
      triggerAnchorDownload(src, safeName);
    }
    return safeName;
  }
}

function getPrefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function computeFlipFromRect(originRect) {
  if (!originRect || typeof window === 'undefined') return null;
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const targetW = Math.min(vw * 0.96, 980);
  const targetH = Math.min(vh * 0.82, 760);
  const origCx = originRect.left + originRect.width / 2;
  const origCy = originRect.top + originRect.height / 2;
  const dx = origCx - vw / 2;
  const dy = origCy - vh / 2;
  const sx = Math.max(0.12, Math.min(1, originRect.width / Math.max(1, targetW)));
  const sy = Math.max(0.12, Math.min(1, originRect.height / Math.max(1, targetH)));
  const scale = Math.min(sx, sy);
  return { dx, dy, scale };
}

function getTouchDistance(t1, t2) {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

/**
 * Full-screen WhatsApp-style image & GIF viewer:
 *   - FLIP hero open/close animation from chat thumbnail rect
 *   - Vertical swipe-down/up to dismiss with dynamic backdrop fade
 *   - Pinch-to-zoom (touch), double-tap/double-click zoom (2.4x), wheel zoom, pan
 *   - Single tap to toggle header/caption chrome
 *   - Gallery navigation with scrollable thumbnail filmstrip
 *   - Real Blob/fetch image download with spinner -> checkmark feedback
 */
export function WhatsAppImageViewer({
  media,
  galleryItems = [],
  token = '',
  onClose,
  onNotify,
}) {
  const initialMedia = useMemo(() => {
    if (media && typeof media === 'object') return media;
    return { src: typeof media === 'string' ? media : '' };
  }, [media]);

  const items = useMemo(() => {
    const validGallery = Array.isArray(galleryItems) ? galleryItems.filter(Boolean) : [];
    if (validGallery.length > 0) return validGallery;
    return [initialMedia];
  }, [galleryItems, initialMedia]);

  const initialIndex = useMemo(() => {
    if (initialMedia.messageId) {
      const idx = items.findIndex((it) => it.messageId === initialMedia.messageId);
      if (idx !== -1) return idx;
    }
    if (initialMedia.src) {
      const idx = items.findIndex((it) => it.src === initialMedia.src || it.attachment === initialMedia.src);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [initialMedia, items]);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [resolvedMap, setResolvedMap] = useState({});
  const [chromeVisible, setChromeVisible] = useState(true);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [swipeY, setSwipeY] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [downloadState, setDownloadState] = useState('idle'); // 'idle' | 'busy' | 'done' | 'error'
  const [imageFailed, setImageFailed] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const [phase, setPhase] = useState(() => (getPrefersReducedMotion() ? 'open' : 'entering')); // 'entering' | 'open' | 'closing'

  const reducedMotion = useMemo(() => getPrefersReducedMotion(), []);
  const initialFlip = useMemo(() => computeFlipFromRect(initialMedia.originRect), [initialMedia.originRect]);

  const closeTimerRef = useRef(null);
  const tapTimerRef = useRef(null);
  const lastTapRef = useRef(0);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const swipeStartRef = useRef({ x: 0, y: 0, time: 0, active: false });
  const pinchRef = useRef({ startDist: 0, startScale: 1, active: false });
  const didPanRef = useRef(false);
  const filmstripActiveRef = useRef(null);

  const activeItem = items[currentIndex] || initialMedia;
  const activeKey = activeItem.messageId || activeItem.attachment || activeItem.src || String(currentIndex);
  const activeSrc = useMemo(() => {
    if (currentIndex === initialIndex && initialMedia.src && isSafeMediaUrl(initialMedia.src)) {
      return initialMedia.src;
    }
    const direct = activeItem.src || activeItem.attachment || '';
    if (direct && !direct.startsWith('relay://') && isSafeMediaUrl(direct)) {
      return direct;
    }
    return resolvedMap[activeKey] || '';
  }, [activeItem, activeKey, currentIndex, initialIndex, initialMedia.src, resolvedMap]);

  // Resolve relay:// gallery items on demand when stepping through filmstrip
  useEffect(() => {
    const raw = activeItem.src || activeItem.attachment || '';
    if (!raw || !raw.startsWith('relay://') || resolvedMap[activeKey]) return undefined;
    let cancelled = false;
    resolveChatMediaSrc(raw, { token }).then((res) => {
      if (!cancelled && res.status === 'ok' && res.src) {
        setResolvedMap((prev) => ({ ...prev, [activeKey]: res.src }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeItem, activeKey, resolvedMap, token]);

  // Trigger open FLIP animation on next animation frame
  useEffect(() => {
    if (reducedMotion) return undefined;
    const raf = requestAnimationFrame(() => {
      setPhase('open');
    });
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  // Lock body scroll while viewer is open
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Scroll active filmstrip thumbnail into center view
  useEffect(() => {
    if (filmstripActiveRef.current && typeof filmstripActiveRef.current.scrollIntoView === 'function') {
      filmstripActiveRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [currentIndex]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    };
  }, []);

  const resetTransforms = useCallback(() => {
    setScale(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setSwipeY(0);
    setIsSwiping(false);
    setImageFailed(false);
  }, []);

  const requestClose = useCallback(() => {
    if (phase === 'closing') return;
    if (reducedMotion) {
      onClose?.();
      return;
    }
    setPhase('closing');
    setChromeVisible(false);
    closeTimerRef.current = setTimeout(() => {
      onClose?.();
    }, 220);
  }, [onClose, phase, reducedMotion]);

  const goPrev = useCallback(() => {
    if (items.length <= 1) return;
    resetTransforms();
    setCurrentIndex((i) => (i - 1 + items.length) % items.length);
  }, [items.length, resetTransforms]);

  const goNext = useCallback(() => {
    if (items.length <= 1) return;
    resetTransforms();
    setCurrentIndex((i) => (i + 1) % items.length);
  }, [items.length, resetTransforms]);

  const handleZoomIn = useCallback(() => {
    setScale((prev) => Math.min(Number((prev + 0.4).toFixed(2)), 4));
  }, []);

  const handleZoomOut = useCallback(() => {
    setScale((prev) => {
      const next = Math.max(Number((prev - 0.4).toFixed(2)), 1);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const handleRotate = useCallback(() => {
    setRotation((prev) => (prev + 90) % 360);
  }, []);

  const handleToggleZoom = useCallback(() => {
    if (scale > 1) {
      setScale(1);
      setPan({ x: 0, y: 0 });
    } else {
      setScale(2.4);
    }
  }, [scale]);

  const handleDownload = useCallback(async () => {
    if (!activeSrc || downloadState === 'busy') return;
    setDownloadState('busy');
    try {
      await downloadChatImage({
        src: activeSrc,
        fileName: activeItem.fileName || initialMedia.fileName,
        isGif: Boolean(activeItem.isGif),
        token,
      });
      setDownloadState('done');
      onNotify?.(activeItem.isGif ? 'GIF saved to device' : 'Image saved to device', 'success');
      setTimeout(() => setDownloadState('idle'), 1800);
    } catch (err) {
      setDownloadState('error');
      onNotify?.(err instanceof Error ? err.message : 'Download failed', 'error');
      setTimeout(() => setDownloadState('idle'), 1800);
    }
  }, [activeItem.fileName, activeItem.isGif, activeSrc, downloadState, initialMedia.fileName, onNotify, token]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        requestClose();
      } else if (e.key === 'ArrowLeft') {
        if (scale > 1) setPan((p) => ({ ...p, x: p.x + 40 }));
        else goPrev();
      } else if (e.key === 'ArrowRight') {
        if (scale > 1) setPan((p) => ({ ...p, x: p.x - 40 }));
        else goNext();
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        handleZoomOut();
      } else if (e.key === '0' || e.key.toLowerCase() === 'r') {
        resetTransforms();
      } else if (e.key.toLowerCase() === 'd') {
        handleDownload();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, handleDownload, handleZoomIn, handleZoomOut, requestClose, resetTransforms, scale]);

  // Desktop wheel zoom
  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setScale((prev) => {
      const next = Math.min(Math.max(Number((prev + delta).toFixed(2)), 1), 4);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Desktop drag pan when zoomed
  const handleMouseDown = useCallback((e) => {
    if (scale <= 1 || e.button !== 0) return;
    e.preventDefault();
    didPanRef.current = false;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  }, [pan.x, pan.y, scale]);

  const handleMouseMove = useCallback((e) => {
    if (!isDragging || scale <= 1) return;
    didPanRef.current = true;
    setPan({ x: e.clientX - dragStartRef.current.x, y: e.clientY - dragStartRef.current.y });
  }, [isDragging, scale]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Single tap toggles chrome; double tap toggles 2.4x zoom
  const handleImageClick = useCallback((e) => {
    e.stopPropagation();
    if (didPanRef.current) {
      didPanRef.current = false;
      return;
    }
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      lastTapRef.current = 0;
      handleToggleZoom();
      return;
    }
    lastTapRef.current = now;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      setChromeVisible((v) => !v);
    }, 220);
  }, [handleToggleZoom]);

  // Mobile touch gestures: pinch-zoom, pan when zoomed, vertical swipe-to-dismiss when scale===1
  const handleTouchStart = useCallback((e) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        startDist: getTouchDistance(e.touches[0], e.touches[1]),
        startScale: scale,
        active: true,
      };
      setIsPinching(true);
      swipeStartRef.current.active = false;
      setIsSwiping(false);
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      didPanRef.current = false;
      if (scale > 1) {
        dragStartRef.current = { x: t.clientX - pan.x, y: t.clientY - pan.y };
        setIsDragging(true);
      } else {
        swipeStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), active: true };
      }
    }
  }, [pan.x, pan.y, scale]);

  const handleTouchMove = useCallback((e) => {
    if (e.touches.length === 2 && pinchRef.current.active) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (pinchRef.current.startDist > 0) {
        const nextScale = Math.min(Math.max((dist / pinchRef.current.startDist) * pinchRef.current.startScale, 1), 4);
        setScale(nextScale);
        if (nextScale <= 1.02) setPan({ x: 0, y: 0 });
      }
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (scale > 1 && isDragging) {
        didPanRef.current = true;
        setPan({ x: t.clientX - dragStartRef.current.x, y: t.clientY - dragStartRef.current.y });
        return;
      }
      if (swipeStartRef.current.active) {
        const dy = t.clientY - swipeStartRef.current.y;
        const dx = t.clientX - swipeStartRef.current.x;
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          didPanRef.current = true;
          setIsSwiping(true);
          setSwipeY(dy);
        }
      }
    }
  }, [isDragging, scale]);

  const handleTouchEnd = useCallback((e) => {
    if (pinchRef.current.active && e.touches.length < 2) {
      pinchRef.current.active = false;
      setIsPinching(false);
      if (scale < 1.05) {
        setScale(1);
        setPan({ x: 0, y: 0 });
      }
    }
    if (isDragging) {
      setIsDragging(false);
    }
    if (swipeStartRef.current.active) {
      const elapsed = Math.max(1, Date.now() - swipeStartRef.current.time);
      const velocity = Math.abs(swipeY) / elapsed;
      const shouldDismiss = Math.abs(swipeY) > 95 || (Math.abs(swipeY) > 45 && velocity > 0.55);
      swipeStartRef.current.active = false;
      if (shouldDismiss) {
        requestClose();
        return;
      }
      setIsSwiping(false);
      setSwipeY(0);
    }
  }, [isDragging, requestClose, scale, swipeY]);

  // Compute dynamic backdrop opacity & hero FLIP transform
  const swipeProgress = Math.min(Math.abs(swipeY) / 280, 1);
  const backdropAlpha = phase === 'open'
    ? Math.max(0.18, 0.96 - swipeProgress * 0.78)
    : 0;

  const canReverseFlip = initialFlip && currentIndex === initialIndex && Math.abs(swipeY) < 12;
  let stageTransform = `translate3d(${pan.x}px, ${pan.y + swipeY}px, 0) scale(${scale * (1 - swipeProgress * 0.14)}) rotate(${rotation}deg)`;
  let stageRadius = '0px';
  let stageOpacity = 1;

  if (phase === 'entering' && initialFlip) {
    stageTransform = `translate3d(${initialFlip.dx}px, ${initialFlip.dy}px, 0) scale(${initialFlip.scale})`;
    stageRadius = '12px';
    stageOpacity = 0.85;
  } else if (phase === 'entering') {
    stageTransform = 'translate3d(0, 16px, 0) scale(0.92)';
    stageOpacity = 0;
  } else if (phase === 'closing' && canReverseFlip) {
    stageTransform = `translate3d(${initialFlip.dx}px, ${initialFlip.dy}px, 0) scale(${initialFlip.scale})`;
    stageRadius = '12px';
    stageOpacity = 0;
  } else if (phase === 'closing') {
    const exitDir = swipeY < -20 ? -80 : swipeY > 20 ? 80 : 28;
    stageTransform = `translate3d(0, ${swipeY + exitDir}px, 0) scale(0.86)`;
    stageOpacity = 0;
  }

  const stageTransition = (isDragging || isSwiping || isPinching || reducedMotion)
    ? 'none'
    : phase === 'closing'
      ? 'transform 210ms cubic-bezier(0.32, 0, 0.67, 0), opacity 190ms ease, border-radius 210ms ease'
      : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease, border-radius 260ms ease';

  const showChrome = chromeVisible && phase === 'open' && !isSwiping;
  const senderName = activeItem.author || initialMedia.author || activeItem.fileName || 'Chat media';
  const senderInitial = (activeItem.avatar || senderName || 'U').toString().charAt(0).toUpperCase();
  const metaLine = [
    activeItem.isGif ? 'GIF' : null,
    activeItem.timestamp || initialMedia.timestamp || null,
    items.length > 1 ? `${currentIndex + 1} of ${items.length}` : null,
  ].filter(Boolean).join(' · ');
  const captionText = activeItem.caption || '';

  const node = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${activeItem.isGif ? 'GIF' : 'image'} from ${senderName}`}
      onClick={() => {
        if (scale > 1) return;
        requestClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 120000,
        backgroundColor: `rgba(0, 0, 0, ${backdropAlpha.toFixed(3)})`,
        transition: (isSwiping || reducedMotion) ? 'none' : 'background-color 230ms ease',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        touchAction: 'none',
        overflow: 'hidden',
      }}
    >
      {/* WhatsApp Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          padding: 'max(10px, env(safe-area-inset-top, 10px)) 12px 22px 12px',
          background: 'linear-gradient(180deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.36) 65%, rgba(0,0,0,0) 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.6rem',
          zIndex: 120010,
          opacity: showChrome ? 1 : 0,
          transform: showChrome ? 'translateY(0)' : 'translateY(-14px)',
          pointerEvents: showChrome ? 'auto' : 'none',
          transition: reducedMotion ? 'none' : 'opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Sender Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Back"
            title="Back (Esc)"
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              border: 'none',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={20} strokeWidth={2} />
          </button>

          <div
            aria-hidden="true"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'rgba(0, 168, 132, 0.25)',
              border: '1px solid rgba(0, 168, 132, 0.5)',
              color: '#e2e8f0',
              fontSize: '0.88rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {senderInitial}
          </div>

          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1px' }}>
            <span
              style={{
                color: '#f8fafc',
                fontSize: '0.92rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {senderName}
            </span>
            {metaLine && (
              <span
                style={{
                  color: 'rgba(226, 232, 240, 0.78)',
                  fontSize: '0.73rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {metaLine}
              </span>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {scale > 1 && (
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Zoom out"
              title="Zoom out (-)"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                color: '#f8fafc',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <ZoomOut size={17} strokeWidth={2} />
            </button>
          )}
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in (+)"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              border: 'none',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ZoomIn size={17} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={handleRotate}
            aria-label="Rotate image"
            title="Rotate 90°"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              border: 'none',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <RotateCw size={17} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloadState === 'busy' || !activeSrc}
            aria-label="Download image"
            title="Download (D)"
            style={{
              height: '36px',
              padding: '0 12px',
              borderRadius: '999px',
              background: downloadState === 'done'
                ? '#00a884'
                : downloadState === 'error'
                  ? 'rgba(220,38,38,0.85)'
                  : 'rgba(255,255,255,0.14)',
              border: '1px solid rgba(255,255,255,0.18)',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              cursor: downloadState === 'busy' || !activeSrc ? 'not-allowed' : 'pointer',
              transition: 'background 180ms ease',
            }}
          >
            {downloadState === 'busy' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : downloadState === 'done' ? (
              <Check size={15} strokeWidth={2.5} />
            ) : (
              <Download size={15} strokeWidth={2} />
            )}
            <span>{downloadState === 'done' ? 'Saved' : 'Save'}</span>
          </button>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close viewer"
            title="Close (Esc)"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              border: 'none',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={19} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Desktop Prev / Next Chevrons */}
      {items.length > 1 && scale === 1 && (
        <>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); goPrev(); }}
            aria-label="Previous image"
            style={{
              position: 'fixed',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              background: 'rgba(17, 27, 33, 0.72)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              zIndex: 120008,
              opacity: showChrome ? 1 : 0,
              pointerEvents: showChrome ? 'auto' : 'none',
              transition: 'opacity 180ms ease',
            }}
          >
            <ChevronLeft size={24} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); goNext(); }}
            aria-label="Next image"
            style={{
              position: 'fixed',
              right: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              background: 'rgba(17, 27, 33, 0.72)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              zIndex: 120008,
              opacity: showChrome ? 1 : 0,
              pointerEvents: showChrome ? 'auto' : 'none',
              transition: 'opacity 180ms ease',
            }}
          >
            <ChevronRight size={24} strokeWidth={2} />
          </button>
        </>
      )}

      {/* Main FLIP-Animated Media Stage */}
      <div
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleImageClick}
        style={{
          maxWidth: '96vw',
          maxHeight: '84vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: stageTransform,
          borderRadius: stageRadius,
          opacity: stageOpacity,
          overflow: 'hidden',
          transition: stageTransition,
          cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
          willChange: 'transform, opacity',
        }}
      >
        {imageFailed ? (
          <div
            style={{
              padding: '1.5rem 2rem',
              borderRadius: '14px',
              background: 'rgba(17, 27, 33, 0.92)',
              border: '1px solid rgba(251, 113, 133, 0.35)',
              color: '#fda4af',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <AlertTriangle size={28} strokeWidth={1.8} />
            <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Unable to load image</span>
          </div>
        ) : activeSrc ? (
          <img
            key={activeKey}
            src={activeSrc}
            alt={activeItem.alt || captionText || senderName}
            onError={() => setImageFailed(true)}
            draggable={false}
            style={{
              display: 'block',
              maxWidth: '96vw',
              maxHeight: '82vh',
              width: 'auto',
              height: 'auto',
              objectFit: 'contain',
              borderRadius: stageRadius,
            }}
          />
        ) : (
          <div style={{ color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Loader2 size={24} className="animate-spin" />
          </div>
        )}
      </div>

      {/* WhatsApp Bottom Caption & Gallery Filmstrip */}
      {(captionText || items.length > 1) && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            padding: '28px 14px max(12px, env(safe-area-inset-bottom, 12px)) 14px',
            background: 'linear-gradient(0deg, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.48) 65%, rgba(0,0,0,0) 100%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.65rem',
            zIndex: 120010,
            opacity: showChrome ? 1 : 0,
            transform: showChrome ? 'translateY(0)' : 'translateY(14px)',
            pointerEvents: showChrome ? 'auto' : 'none',
            transition: reducedMotion ? 'none' : 'opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {captionText && (
            <div
              style={{
                color: '#f8fafc',
                fontSize: '0.9rem',
                lineHeight: 1.45,
                textAlign: 'center',
                maxWidth: '640px',
                wordBreak: 'break-word',
                textShadow: '0 1px 2px rgba(0,0,0,0.65)',
              }}
            >
              {captionText}
            </div>
          )}

          {items.length > 1 && (
            <div
              aria-label="Channel media filmstrip"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                maxWidth: '100%',
                overflowX: 'auto',
                padding: '4px 8px',
                scrollbarWidth: 'none',
              }}
            >
              {items.map((item, idx) => {
                const isActive = idx === currentIndex;
                const key = item.messageId || item.attachment || item.src || String(idx);
                const thumbSrc =
                  (idx === initialIndex && initialMedia.src) ||
                  resolvedMap[key] ||
                  (!String(item.src || item.attachment || '').startsWith('relay://') ? (item.src || item.attachment) : '') ||
                  item.blurThumbnail ||
                  '';
                return (
                  <button
                    key={key}
                    ref={isActive ? filmstripActiveRef : null}
                    type="button"
                    onClick={() => {
                      resetTransforms();
                      setCurrentIndex(idx);
                    }}
                    aria-label={`View image ${idx + 1}`}
                    style={{
                      width: '44px',
                      height: '44px',
                      padding: 0,
                      borderRadius: '7px',
                      overflow: 'hidden',
                      border: isActive ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.22)',
                      background: '#18181b',
                      transform: isActive ? 'scale(1.08)' : 'scale(1)',
                      opacity: isActive ? 1 : 0.62,
                      transition: 'transform 160ms ease, opacity 160ms ease, border-color 160ms ease',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {thumbSrc && isSafeMediaUrl(thumbSrc) ? (
                      <img
                        src={thumbSrc}
                        alt=""
                        draggable={false}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(node, document.body);
  }
  return node;
}

export default WhatsAppImageViewer;
