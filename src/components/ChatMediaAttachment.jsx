import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  FileText,
  ExternalLink,
  Download,
  RefreshCw,
  AlertTriangle,
  Hourglass,
  Loader2,
} from 'lucide-react';
import { useTheme } from './theme-provider';
import {
  extractMediaUrl,
  isChatGifAttachment,
  isChatDocumentAttachment,
  isSafeMediaUrl,
  resolveChatMediaSrc,
  evictLocalChatMedia,
  dataUrlToObjectUrl,
} from '../utils/chatMediaClient';

function useResolvedIsLight(isLightProp) {
  const { theme } = useTheme();
  return useMemo(() => {
    if (typeof isLightProp === 'boolean') return isLightProp;
    if (theme === 'light') return true;
    if (theme === 'dark') return false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }, [isLightProp, theme]);
}

function getFileExtensionLabel(fileName, contentType, url) {
  const candidates = [String(fileName || ''), String(url || '').split(/[?#]/)[0]];
  for (const candidate of candidates) {
    const match = candidate.match(/\.([a-z0-9]{2,5})$/i);
    if (match) return match[1].toUpperCase();
  }
  const mime = String(contentType || '').toLowerCase();
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'application/msword' || mime.includes('wordprocessingml')) return 'DOCX';
  if (mime.includes('presentationml') || mime.includes('powerpoint')) return 'PPTX';
  if (mime === 'text/plain') return 'TXT';
  return 'FILE';
}

function inferFileName(explicitName, attachment, message, url, fallbackLabel) {
  const candidate =
    explicitName ||
    (attachment && typeof attachment === 'object' ? attachment.fileName || attachment.name : '') ||
    (message && typeof message === 'object' ? message.fileName || message.attachment?.fileName || message.attachment?.name : '');
  if (candidate && typeof candidate === 'string' && candidate.trim()) {
    return candidate.trim();
  }
  if (typeof url === 'string' && !url.startsWith('relay://') && !url.startsWith('data:')) {
    try {
      const cleanPath = url.split(/[?#]/)[0];
      const lastSegment = cleanPath.split('/').filter(Boolean).pop();
      if (lastSegment && lastSegment.includes('.')) {
        return decodeURIComponent(lastSegment);
      }
    } catch {
      // Fallback below
    }
  }
  return fallbackLabel;
}

function ChatDocumentCard({
  url,
  fileName,
  contentType,
  token,
  isLight,
  style,
  className,
}) {
  const [busyAction, setBusyAction] = useState(null); // 'open' | 'download' | null
  const [docError, setDocError] = useState(null); // { expired: boolean, message: string } | null
  const objectUrlsRef = useRef([]);
  const timersRef = useRef([]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => clearTimeout(id));
      timers.length = 0;
      urls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // Ignore revoke failures
        }
      });
      urls.length = 0;
    };
  }, []);

  const scheduleRevoke = useCallback((objectUrl) => {
    objectUrlsRef.current.push(objectUrl);
    const timer = setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke failures
      }
      objectUrlsRef.current = objectUrlsRef.current.filter((u) => u !== objectUrl);
    }, 60_000);
    timersRef.current.push(timer);
  }, []);

  const extLabel = getFileExtensionLabel(fileName, contentType, url);
  const safeDirect = isSafeMediaUrl(url);

  const handleAction = useCallback(
    async (mode) => {
      if (!safeDirect) {
        setDocError({ expired: false, message: 'Unsafe document link blocked.' });
        return;
      }
      setDocError(null);
      setBusyAction(mode);

      try {
        const resolved = await resolveChatMediaSrc(url, { token });
        if (resolved.status === 'expired') {
          setDocError({ expired: true, message: 'Document is no longer available on the server.' });
          return;
        }
        if (resolved.status !== 'ok' || !resolved.src || !isSafeMediaUrl(resolved.src)) {
          setDocError({ expired: false, message: resolved.error || 'Could not load document.' });
          return;
        }

        const effectiveName = resolved.fileName || fileName;
        let targetUrl = resolved.src;
        if (resolved.src.startsWith('data:')) {
          const blobUrl = dataUrlToObjectUrl(resolved.src);
          if (!blobUrl) {
            setDocError({ expired: false, message: 'Unable to prepare document preview.' });
            return;
          }
          scheduleRevoke(blobUrl);
          targetUrl = blobUrl;
        }

        if (mode === 'open') {
          const popup = window.open(targetUrl, '_blank', 'noopener,noreferrer');
          if (!popup) {
            const link = document.createElement('a');
            link.href = targetUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        } else {
          const link = document.createElement('a');
          link.href = targetUrl;
          link.download = effectiveName || `document.${extLabel.toLowerCase()}`;
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      } catch (err) {
        setDocError({
          expired: false,
          message: err instanceof Error ? err.message : 'Unable to open document.',
        });
      } finally {
        setBusyAction(null);
      }
    },
    [extLabel, fileName, safeDirect, scheduleRevoke, token, url]
  );

  const surfaceBg = isLight ? '#f4f6f8' : '#232325';
  const borderCol = isLight ? '#d1d5db' : '#36363a';
  const primaryText = isLight ? '#18181b' : '#f1f3f5';
  const mutedText = isLight ? '#52525b' : '#a1a1aa';
  const iconBg = isLight ? '#e8edf2' : '#2f2f34';
  const btnBg = isLight ? '#ffffff' : '#2d2d31';
  const btnBorder = isLight ? '#d1d5db' : '#404046';

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
        padding: '0.65rem 0.75rem',
        borderRadius: '12px',
        background: surfaceBg,
        border: `1px solid ${borderCol}`,
        maxWidth: '300px',
        width: '100%',
        color: primaryText,
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
        <div
          style={{
            width: '38px',
            height: '38px',
            borderRadius: '10px',
            background: iconBg,
            border: `1px solid ${borderCol}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            color: isLight ? '#2563eb' : '#60a5fa',
          }}
        >
          <FileText size={19} strokeWidth={1.85} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            title={fileName}
            style={{
              fontSize: '0.84rem',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {fileName}
          </div>
          <div style={{ fontSize: '0.72rem', color: mutedText, marginTop: '1px' }}>
            {extLabel} Document{url.startsWith('relay://') ? ' · Persistent' : ''}
          </div>
        </div>
      </div>

      {docError ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.45rem',
            padding: '0.35rem 0.5rem',
            borderRadius: '8px',
            background: docError.expired
              ? (isLight ? '#f3f4f6' : 'rgba(255,255,255,0.05)')
              : (isLight ? '#fef2f2' : 'rgba(239,68,68,0.12)'),
            color: docError.expired ? mutedText : (isLight ? '#b91c1c' : '#fda4af'),
            fontSize: '0.72rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', minWidth: 0 }}>
            {docError.expired ? <Hourglass size={12} /> : <AlertTriangle size={12} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {docError.message}
            </span>
          </span>
          {!docError.expired && safeDirect && (
            <button
              type="button"
              onClick={() => handleAction('open')}
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.2rem',
                padding: '2px 4px',
                flexShrink: 0,
              }}
            >
              <RefreshCw size={11} /> Retry
            </button>
          )}
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
        <button
          type="button"
          onClick={() => handleAction('open')}
          disabled={Boolean(busyAction) || !safeDirect}
          aria-label={`Open ${fileName}`}
          style={{
            flex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.32rem',
            padding: '0.36rem 0.6rem',
            borderRadius: '8px',
            background: btnBg,
            border: `1px solid ${btnBorder}`,
            color: primaryText,
            fontSize: '0.76rem',
            fontWeight: 600,
            cursor: busyAction || !safeDirect ? 'not-allowed' : 'pointer',
            opacity: busyAction === 'download' ? 0.6 : 1,
          }}
        >
          {busyAction === 'open' ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <ExternalLink size={13} />
          )}
          Open
        </button>
        <button
          type="button"
          onClick={() => handleAction('download')}
          disabled={Boolean(busyAction) || !safeDirect}
          aria-label={`Download ${fileName}`}
          style={{
            flex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.32rem',
            padding: '0.36rem 0.6rem',
            borderRadius: '8px',
            background: btnBg,
            border: `1px solid ${btnBorder}`,
            color: primaryText,
            fontSize: '0.76rem',
            fontWeight: 600,
            cursor: busyAction || !safeDirect ? 'not-allowed' : 'pointer',
            opacity: busyAction === 'open' ? 0.6 : 1,
          }}
        >
          {busyAction === 'download' ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Download size={13} />
          )}
          Download
        </button>
      </div>
    </div>
  );
}

/**
 * Renders chat media attachments safely across Charcoal dark & Light modes:
 * - Documents (`relay://` PDFs and external/local doc URLs)
 * - GIFs (external Giphy/Tenor/Klipy GIFs and `relay://` uploaded/pasted GIFs)
 * - Raster images (`relay://`, Cloudinary https, `/uploads/`, `data:`)
 */
export function ChatMediaAttachment({
  src,
  attachment,
  message,
  blurThumbnail,
  alt,
  fileName,
  contentType,
  isGif,
  isDocument,
  token,
  onPreview,
  onPreviewImage,
  onClick,
  className,
  style,
  isLight: isLightProp,
  localPreviewUrl = null,
  isUploading = false,
  uploadFailed = false,
  overlayFooter = null,
  variant = 'whatsapp',
}) {
  const isLight = useResolvedIsLight(isLightProp);

  const rawUrl = useMemo(() => {
    if (typeof src === 'string' && src.trim()) return src.trim();
    const fromAttachment = extractMediaUrl(attachment);
    if (fromAttachment) return fromAttachment;
    if (message && typeof message === 'object') {
      return (
        extractMediaUrl(message.attachment) ||
        (typeof message.imageUrl === 'string' ? message.imageUrl.trim() : '') ||
        (typeof message.url === 'string' ? message.url.trim() : '')
      );
    }
    return '';
  }, [attachment, message, src]);

  const effectiveBlur =
    blurThumbnail ||
    message?.blurThumbnail ||
    (attachment && typeof attachment === 'object' ? attachment.blurThumbnail : null) ||
    null;

  const effectiveContentType =
    contentType ||
    message?.contentType ||
    (attachment && typeof attachment === 'object' ? attachment.contentType || attachment.mimeType : '') ||
    '';

  const metaForDetection = useMemo(
    () => ({
      isGif: isGif === true || message?.isGif === true,
      isDocument: isDocument === true || message?.isDocument === true,
      contentType: effectiveContentType,
      fileName: fileName || message?.fileName || '',
      attachment: attachment || message?.attachment || rawUrl,
      imageUrl: message?.imageUrl || '',
      url: rawUrl,
    }),
    [attachment, effectiveContentType, fileName, isDocument, isGif, message, rawUrl]
  );

  const detectedDocument = isDocument === true || isChatDocumentAttachment(metaForDetection);
  const detectedGif = !detectedDocument && (isGif === true || isChatGifAttachment(metaForDetection));

  const resolvedFileName = inferFileName(
    fileName,
    attachment,
    message,
    rawUrl,
    detectedDocument ? 'Document.pdf' : detectedGif ? 'animation.gif' : 'Chat image'
  );

  const effectiveAlt = alt || (detectedGif ? `GIF: ${resolvedFileName}` : resolvedFileName);

  const [retryCount, setRetryCount] = useState(0);
  const requestKey = `${rawUrl}|${retryCount}`;
  const refreshedUrlsRef = useRef(new Set());

  const [asyncState, setAsyncState] = useState({
    key: '',
    status: 'loading',
    src: '',
    contentType: null,
    fileName: null,
    blurThumbnail: null,
    error: '',
  });
  const [loadedKey, setLoadedKey] = useState('');
  const [imgErrorKey, setImgErrorKey] = useState('');

  const isRelay = rawUrl.startsWith('relay://');
  const isSafe = isSafeMediaUrl(rawUrl);
  const hasLocalPreview = typeof localPreviewUrl === 'string' && isSafeMediaUrl(localPreviewUrl);
  const previewHandler = typeof onPreview === 'function'
    ? onPreview
    : (typeof onPreviewImage === 'function' ? onPreviewImage : null);

  useEffect(() => {
    if (hasLocalPreview || detectedDocument || !rawUrl || !isSafe || !isRelay) return undefined;

    let cancelled = false;
    const forceRefresh = retryCount > 0;
    resolveChatMediaSrc(rawUrl, { token, forceRefresh }).then((result) => {
      if (cancelled) return;
      if (result.status === 'ok' && result.src) {
        setAsyncState({
          key: requestKey,
          status: 'ok',
          src: result.src,
          contentType: result.contentType || null,
          fileName: result.fileName || null,
          blurThumbnail: result.blurThumbnail || null,
          error: '',
        });
      } else if (result.status === 'expired') {
        setAsyncState({
          key: requestKey,
          status: 'expired',
          src: '',
          contentType: null,
          fileName: null,
          blurThumbnail: null,
          error: '',
        });
      } else {
        setAsyncState({
          key: requestKey,
          status: 'error',
          src: '',
          contentType: null,
          fileName: null,
          blurThumbnail: null,
          error: result.error || 'Could not load image.',
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [detectedDocument, hasLocalPreview, isRelay, isSafe, rawUrl, requestKey, retryCount, token]);

  const handleRetry = useCallback((e) => {
    e?.stopPropagation();
    if (isRelay) {
      const id = rawUrl.slice('relay://'.length).trim();
      evictLocalChatMedia(id).catch(() => {});
    }
    setRetryCount((n) => n + 1);
  }, [isRelay, rawUrl]);

  if (detectedDocument || (isRelay && asyncState.key === requestKey && asyncState.contentType === 'application/pdf')) {
    return (
      <ChatDocumentCard
        url={rawUrl}
        fileName={asyncState.key === requestKey && asyncState.fileName ? asyncState.fileName : resolvedFileName}
        contentType={asyncState.key === requestKey && asyncState.contentType ? asyncState.contentType : effectiveContentType}
        token={token}
        isLight={isLight}
        className={className}
        style={style}
      />
    );
  }

  let viewStatus = 'loading';
  let actualSrc = '';
  let viewError = '';
  let resolvedBlur = effectiveBlur;
  let resolvedIsGif = detectedGif;

  if (hasLocalPreview) {
    viewStatus = 'ok';
    actualSrc = localPreviewUrl;
  } else if (!rawUrl || !isSafe) {
    viewStatus = 'error';
    viewError = 'Unsafe or missing media source.';
  } else if (!isRelay) {
    viewStatus = 'ok';
    actualSrc = rawUrl;
  } else if (asyncState.key === requestKey) {
    viewStatus = asyncState.status;
    actualSrc = asyncState.src;
    viewError = asyncState.error;
    resolvedBlur = asyncState.blurThumbnail || effectiveBlur;
    if (asyncState.contentType === 'image/gif') {
      resolvedIsGif = true;
    }
  }

  const imageKey = `${requestKey}|${actualSrc}`;
  const isImageLoaded = loadedKey === imageKey;
  const hasImageError = imgErrorKey === imageKey;

  if (viewStatus === 'expired') {
    return (
      <div
        className={className}
        style={{
          padding: '0.65rem 0.85rem',
          background: isLight ? '#f3f4f6' : 'rgba(255,255,255,0.04)',
          border: `1px dashed ${isLight ? '#d1d5db' : 'rgba(255,255,255,0.16)'}`,
          borderRadius: '12px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.35rem',
          maxWidth: '240px',
          color: isLight ? '#6b7280' : '#a1a1aa',
          ...style,
        }}
      >
        {resolvedBlur && isSafeMediaUrl(resolvedBlur) && (
          <img
            src={resolvedBlur}
            alt="Expired preview"
            style={{
              width: '100%',
              height: '78px',
              objectFit: 'cover',
              borderRadius: '8px',
              filter: 'blur(8px)',
              opacity: 0.55,
            }}
          />
        )}
        <span
          style={{
            fontSize: '0.73rem',
            textAlign: 'center',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.32rem',
          }}
        >
          <Hourglass size={12} strokeWidth={1.8} />
          Media no longer available
        </span>
      </div>
    );
  }

  if (viewStatus === 'error' || hasImageError) {
    return (
      <div
        className={className}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.5rem 0.7rem',
          borderRadius: '10px',
          background: isLight ? '#fef2f2' : 'rgba(239,68,68,0.12)',
          border: `1px solid ${isLight ? '#fecaca' : 'rgba(248,113,113,0.28)'}`,
          color: isLight ? '#b91c1c' : '#fda4af',
          fontSize: '0.76rem',
          maxWidth: '280px',
          ...style,
        }}
      >
        <AlertTriangle size={14} strokeWidth={1.8} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          {viewError || (resolvedIsGif ? 'Could not load GIF' : 'Could not load image')}
        </span>
        {isSafe && rawUrl && (
          <button
            type="button"
            onClick={handleRetry}
            aria-label="Retry loading media"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: '0.24rem 0.5rem',
              borderRadius: '6px',
              background: isLight ? '#ffffff' : 'rgba(255,255,255,0.08)',
              border: `1px solid ${isLight ? '#fca5a5' : 'rgba(253,164,175,0.35)'}`,
              color: 'inherit',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <RefreshCw size={11} />
            Retry
          </button>
        )}
      </div>
    );
  }

  const handleOpenPreview = (e) => {
    if (viewStatus !== 'ok' || !actualSrc || isUploading) return;
    if (previewHandler) {
      let originRect = null;
      const targetEl = e?.currentTarget;
      if (targetEl && typeof targetEl.getBoundingClientRect === 'function') {
        const rect = targetEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          originRect = {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          };
        }
      }
      previewHandler({
        src: actualSrc,
        alt: effectiveAlt,
        isGif: resolvedIsGif,
        fileName: asyncState.fileName || resolvedFileName,
        originRect,
      });
    } else if (typeof onClick === 'function') {
      onClick(e);
    }
  };

  const handleImageError = () => {
    // Auto-refresh expiring signed URLs once silently before showing an error card
    if (
      !hasLocalPreview &&
      isRelay &&
      actualSrc.startsWith('https://') &&
      !refreshedUrlsRef.current.has(rawUrl)
    ) {
      refreshedUrlsRef.current.add(rawUrl);
      const id = rawUrl.slice('relay://'.length).trim();
      evictLocalChatMedia(id).catch(() => {});
      setRetryCount((n) => n + 1);
      return;
    }
    setImgErrorKey(imageKey);
  };

  const isWhatsApp = variant === 'whatsapp';
  const isInteractive = Boolean(previewHandler || typeof onClick === 'function') && !isUploading;
  const placeholderBg = isLight ? '#e9edf2' : '#202225';
  const borderCol = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.06)';

  return (
    <div
      className={className}
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      aria-label={isInteractive ? `View ${resolvedIsGif ? 'GIF' : 'image'}: ${effectiveAlt}` : undefined}
      onClick={isInteractive ? handleOpenPreview : undefined}
      onKeyDown={
        isInteractive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenPreview(e);
              }
            }
          : undefined
      }
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: isWhatsApp ? '10px' : '12px',
        background: placeholderBg,
        border: isWhatsApp ? 'none' : `1px solid ${borderCol}`,
        width: isWhatsApp ? '100%' : undefined,
        maxWidth: isWhatsApp ? '330px' : '300px',
        minWidth: isWhatsApp ? '180px' : '140px',
        minHeight: isImageLoaded ? undefined : (isWhatsApp ? '160px' : '110px'),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: isInteractive && viewStatus === 'ok' ? 'pointer' : 'default',
        ...style,
      }}
    >
      {/* Progressive blur placeholder */}
      {!isImageLoaded && resolvedBlur && isSafeMediaUrl(resolvedBlur) && (
        <img
          src={resolvedBlur}
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'blur(12px)',
            transform: 'scale(1.1)',
          }}
        />
      )}

      {!isImageLoaded && !resolvedBlur && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isLight ? '#6b7280' : '#9ca3af',
          }}
        >
          <Loader2 size={20} className="animate-spin" />
        </div>
      )}

      {viewStatus === 'ok' && actualSrc && (
        <img
          src={actualSrc}
          alt={effectiveAlt}
          loading={hasLocalPreview ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoadedKey(imageKey)}
          onError={handleImageError}
          style={{
            display: 'block',
            width: isWhatsApp ? '100%' : 'auto',
            maxWidth: '100%',
            maxHeight: isWhatsApp ? '340px' : '320px',
            height: 'auto',
            objectFit: 'cover',
            opacity: isImageLoaded ? 1 : 0,
            filter: isUploading ? 'brightness(0.76)' : undefined,
            transition: 'opacity 220ms ease, filter 220ms ease',
            position: 'relative',
          }}
        />
      )}

      {/* WhatsApp-style circular upload spinner overlay */}
      {isUploading && (
        <div
          aria-label="Uploading media"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 3,
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              background: 'rgba(11, 20, 26, 0.72)',
              backdropFilter: 'blur(6px)',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
            }}
          >
            <Loader2 size={20} strokeWidth={2.2} className="animate-spin" />
          </div>
        </div>
      )}

      {/* Upload failed indicator */}
      {uploadFailed && !isUploading && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(11, 20, 26, 0.56)',
            zIndex: 3,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.75rem',
              borderRadius: '999px',
              background: 'rgba(220, 38, 38, 0.92)',
              color: '#ffffff',
              fontSize: '0.72rem',
              fontWeight: 700,
              boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
            }}
          >
            <AlertTriangle size={13} strokeWidth={2.2} />
            Upload failed
          </div>
        </div>
      )}

      {/* Bottom gradient scrim + timestamp/read ticks overlay for captionless photos */}
      {overlayFooter && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            padding: '22px 8px 6px 8px',
            background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.62) 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '0.25rem',
            fontSize: '0.67rem',
            color: '#f8fafc',
            textShadow: '0 1px 2px rgba(0,0,0,0.55)',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          {overlayFooter}
        </div>
      )}

      {resolvedIsGif && (
        <span
          style={{
            position: 'absolute',
            bottom: '7px',
            left: '7px',
            background: 'rgba(0, 0, 0, 0.72)',
            color: '#ffffff',
            fontSize: '0.64rem',
            fontWeight: 700,
            letterSpacing: '0.04em',
            padding: '2px 6px',
            borderRadius: '5px',
            pointerEvents: 'none',
            backdropFilter: 'blur(4px)',
            zIndex: 2,
          }}
        >
          GIF
        </span>
      )}
    </div>
  );
}

export default ChatMediaAttachment;
