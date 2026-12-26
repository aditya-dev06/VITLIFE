import { useState, useEffect, useCallback, useMemo, useRef, memo, startTransition, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, Award, BarChart2, Bell, BellOff, BookOpen,
  Briefcase, Building2, Calendar, Check, CheckCheck, CheckCircle2, CheckSquare,
  Clock, CornerDownRight, Download, ExternalLink, FileText, FolderOpen,
  GraduationCap, Image as ImageIcon, Inbox, Info, Lock, LogIn, MessageSquare,
  Mic, MoreVertical, Palette, Pause, Pencil, Play, Plus, RefreshCw, RotateCcw,
  RotateCw, Search, Send, Shield, ShoppingBag, Sparkles, Star, ThumbsDown,
  Trash2, Upload, User, Volume2, VolumeX, X, ZoomIn, ZoomOut,
  CircleDashed, Copy, Forward, Hourglass, UserPlus, Users, Zap
} from 'lucide-react';
import Pusher from 'pusher-js';
import { getPusherChannelName, buildPusherAuthConfig } from '../utils/pusherChannel';
import { InputGroup, InputGroupAddon, InputGroupInput } from './ui/InputGroup';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator } from './ui/DropdownMenu';
import { Bubble, BubbleContent, BubbleReactions, BubbleGroup } from './ui/bubble';
import FacultyDirectory from './FacultyDirectory';
import { encryptText, decryptText } from '../utils/crypto.js';
import { getSynchronousHardwareDeviceId } from '../utils/deviceFingerprint.js';
import { WhatsAppPollModal } from './WhatsAppPollModal';
import { WhatsAppPollVotingCard } from './WhatsAppPollVotingCard';
import { WhatsAppVoterListDrawer } from './WhatsAppVoterListDrawer';
import { WhatsAppGifPicker } from './WhatsAppGifPicker';
import { ChatMediaAttachment } from './ChatMediaAttachment';
import { WhatsAppImageViewer } from './WhatsAppImageViewer';
import { uploadChatMedia, isChatDocumentAttachment } from '../utils/chatMediaClient';
import { resolveMessageDate, getLocalDayKey, formatChatDateDivider } from '../utils/chatDateLabels';
import { ForwardMessageModal } from './ForwardMessageModal';
import { useToast } from '../hooks/useToast';
import { useConfirm } from '../hooks/useConfirm';
import { useTheme } from './theme-provider';
import { StatusDot } from './ui/CampusIcons';
import { wsClient } from '../utils/wsClient';
import MarketplacePage from './MarketplacePage';
import { soundEffects } from '../utils/soundEffects';
import {
  CHAT_WALLPAPERS,
  CHAT_WALLPAPER_KEY,
  readStoredChatWallpaper,
  getChatWallpaperStyle
} from '../utils/chatWallpapers';
import {
  PYQ_RECENCY_EVENT,
  clearPyqRecency,
  getRecentCodeSet,
  readPyqRecency,
  recordPyqCourseOpen,
  recordPyqSearch,
  sortCourseGroupsByRecency
} from '../utils/pyqRecency';
import {
  compressImageToDataUrl,
  formatFileSize,
  computeCompressionPercent
} from '../utils/imageCompression';
import './WhatsAppPolls.css';

const PyqAiTutorModal = lazy(() => import('./PyqAiTutorModal'));

const CHANNEL_ICON_MAP = {
  graduation: GraduationCap,
  chat: MessageSquare,
  file: FileText,
  book: BookOpen,
  shop: ShoppingBag,
  briefcase: Briefcase,
  search: Search
};

function ChannelIcon({ iconKey, size = 16 }) {
  const Icon = CHANNEL_ICON_MAP[iconKey] || MessageSquare;
  return <Icon size={size} strokeWidth={1.75} />;
}


const EXAM_TYPES = ['MTE', 'TEE', 'CAT-1', 'CAT-2', 'FAT'];
const ACADEMIC_YEARS = ['2026-27', '2025-26', '2024-25', '2023-24'];

const getPaperUrls = (url) => {
  if (!url) return [];
  if (Array.isArray(url)) return url;
  if (typeof url !== 'string') return [];
  return url.split(',').map(u => u.trim()).filter(Boolean);
};

const isImageUrl = (url) => {
  if (!url) return false;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  if (trimmed.startsWith('data:image/')) return true;
  if (trimmed.startsWith('blob:')) return true;
  const urls = getPaperUrls(url);
  if (urls.length === 0) return false;
  const imageRegex = /\.(jpg|jpeg|png|webp|gif|svg)(\?|#|$)/i;
  return urls.every(u => imageRegex.test(u) || u.includes('/image/upload/') || u.startsWith('data:image/'));
};

const isDocumentUrl = (url) => {
  if (!url) return false;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  if (trimmed.startsWith('data:application/pdf') || trimmed.startsWith('data:application/msword') || trimmed.startsWith('data:application/vnd')) return true;
  const docRegex = /\.(pdf|doc|docx|ppt|pptx|txt)(\?|#|$)/i;
  return docRegex.test(trimmed);
};

const isGifUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  if (trimmed.includes('.gif') || trimmed.includes('image/gif') || trimmed.startsWith('data:image/gif')) return true;
  try {
    const u = new URL(trimmed);
    const host = u.hostname;
    return host === 'giphy.com' || host.endsWith('.giphy.com') ||
           host === 'tenor.com' || host.endsWith('.tenor.com') ||
           host === 'gifer.com' || host.endsWith('.gifer.com');
  } catch (e) {
    return false;
  }
};

const isOnlyEmojis = (str) => {
  if (!str || typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (!trimmed) return false;
  const emojiRegex = /^(\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Modifier}|\p{Emoji_Component}|\uFE0F|\u200D|\s)+$/u;
  if (!emojiRegex.test(trimmed)) return false;
  try {
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    const segments = [...segmenter.segment(trimmed)].filter(s => s.segment.trim().length > 0);
    return segments.length >= 1 && segments.length <= 3;
  } catch (e) {
    const chars = [...trimmed].filter(c => c.trim().length > 0);
    return chars.length >= 1 && chars.length <= 6;
  }
};

// --- WHATSAPP STYLE LOCAL FILE DB (Singleton + Memory Cache + LRU) ---
let fileDBPromise = null;
const mediaMemoryCache = new Map();

const initFileDB = () => {
  if (fileDBPromise) return fileDBPromise;
  fileDBPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open('VITLife_WhatsApp_Files', 1);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('chatMedia')) {
          db.createObjectStore('chatMedia');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        fileDBPromise = null;
        resolve(null);
      };
    } catch (e) {
      fileDBPromise = null;
      resolve(null);
    }
  });
  return fileDBPromise;
};

const storeLocalFile = async (id, base64Data) => {
  if (!id || !base64Data) return;
  mediaMemoryCache.set(id, base64Data);
  try {
    const db = await initFileDB();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('chatMedia', 'readwrite');
        tx.objectStore('chatMedia').put(base64Data, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (err) {
        resolve();
      }
    });
  } catch (e) {
    console.warn("Local DB store warning:", e);
  }
};

const getLocalFile = async (id) => {
  if (!id) return null;
  if (mediaMemoryCache.has(id)) return mediaMemoryCache.get(id);
  try {
    const db = await initFileDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('chatMedia', 'readonly');
        const req = tx.objectStore('chatMedia').get(id);
        req.onsuccess = () => {
          if (req.result) mediaMemoryCache.set(id, req.result);
          resolve(req.result || null);
        };
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  } catch (e) {
    return null;
  }
};

// Client-Side Canvas Compression (Max 1280px WebP + 16px Blur Preview)
const compressImageForRelay = async (file) => {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/') || file.type === 'image/gif') {
      const reader = new FileReader();
      reader.onload = () => resolve({ data: reader.result, blurThumbnail: null, contentType: file.type });
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      img.onload = () => {
        try {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const compressedBase64 = canvas.toDataURL('image/webp', 0.82);

          // 16px Blur Thumbnail for instantaneous placeholder rendering
          const blurCanvas = document.createElement('canvas');
          blurCanvas.width = 16;
          blurCanvas.height = Math.max(1, Math.round((height * 16) / width));
          const bCtx = blurCanvas.getContext('2d');
          bCtx.drawImage(canvas, 0, 0, blurCanvas.width, blurCanvas.height);
          const blurThumbnail = blurCanvas.toDataURL('image/jpeg', 0.45);

          resolve({
            data: compressedBase64,
            blurThumbnail,
            contentType: 'image/webp'
          });
        } catch (canvasErr) {
          resolve({ data: e.target.result, blurThumbnail: null, contentType: file.type });
        }
      };
      img.onerror = () => resolve({ data: e.target.result, blurThumbnail: null, contentType: file.type });
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};
// ------------------------------------

const RelayImage = ({ src, blurThumbnail, alt, onClick, style }) => {
  const [actualSrc, setActualSrc] = useState('');
  const [isExpired, setIsExpired] = useState(false);
  const [error, setError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    
    const resolveSrc = async () => {
      if (!src) return;
      if (!src.startsWith('relay://')) {
        if (isMounted) {
          setActualSrc(src);
          setIsLoading(false);
        }
        return;
      }
      
      const id = src.replace('relay://', '');
      
      // 1. Check local device storage (user as host)
      const cached = await getLocalFile(id);
      if (cached) {
        if (isMounted) {
          setActualSrc(cached);
          setIsLoading(false);
        }
        return;
      }
      
      // 2. Fetch from distributed 7-day ephemeral relay
      try {
        const token = localStorage.getItem('ds_ai_token');
        const res = await fetch(`/api/relay/${id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        const data = await res.json();
        if (data.success && data.data) {
          if (isMounted) {
            setActualSrc(data.data);
            setIsLoading(false);
          }
          // Save to local device storage permanently
          await storeLocalFile(id, data.data);
        } else if (res.status === 404) {
          if (isMounted) {
            setIsExpired(true);
            setIsLoading(false);
          }
        } else {
          if (isMounted) {
            setError(true);
            setIsLoading(false);
          }
        }
      } catch (e) {
        if (isMounted) {
          setError(true);
          setIsLoading(false);
        }
      }
    };
    
    resolveSrc();
    return () => { isMounted = false; };
  }, [src]);

  if (isExpired) {
    return (
      <div style={{
        padding: '0.6rem 0.8rem',
        background: 'rgba(255,255,255,0.04)',
        border: '1px dashed rgba(255,255,255,0.15)',
        borderRadius: '10px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '0.3rem',
        maxWidth: '220px',
        color: '#94a3b8'
      }}>
        {blurThumbnail && (
          <img 
            src={blurThumbnail} 
            alt="Expired thumbnail" 
            style={{ width: '100%', height: '80px', objectFit: 'cover', borderRadius: '6px', filter: 'blur(8px)', opacity: 0.6 }} 
          />
        )}
        <span style={{ fontSize: '0.72rem', textAlign: 'center', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Hourglass size={12} strokeWidth={1.75} /> File expired on server (7d retention)</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ fontSize: '0.75rem', color: '#fb7185', padding: '0.3rem 0.5rem', background: 'rgba(239,68,68,0.1)', borderRadius: '6px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><AlertTriangle size={12} strokeWidth={1.75} /> Preview Unavailable</span>
      </div>
    );
  }
  
  if (isLoading || !actualSrc) {
    return (
      <div style={{ position: 'relative', overflow: 'hidden', borderRadius: '12px', ...style }}>
        {blurThumbnail ? (
          <img 
            src={blurThumbnail} 
            alt="Blur preview" 
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(10px)', transform: 'scale(1.08)' }} 
          />
        ) : (
          <div style={{ width: '150px', height: '100px', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ opacity: 0.5, fontSize: '0.75rem' }}>Loading...</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <img 
      src={sanitizeImageSrc(actualSrc)} 
      alt={alt} 
      onClick={() => onClick && onClick(actualSrc)}
      style={{ ...style, transition: 'filter 0.3s ease' }}
    />
  );
};

const readAsArrayBuffer = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

const readAsDataURL = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};

// Tesseract.js has been removed — OCR is now handled server-side via Gemini Vision API
// See POST /api/ocr/vision in server.js


let jsPdfPromise = null;
const loadJsPDF = () => {
  if (window.jspdf?.jsPDF) {
    return Promise.resolve(window.jspdf);
  }
  if (!jsPdfPromise) {
    jsPdfPromise = import('jspdf')
      .then((mod) => {
        const jsPDF = mod.jsPDF || mod.default?.jsPDF || mod.default;
        if (typeof jsPDF !== 'function') {
          throw new Error('PDF engine module did not export jsPDF.');
        }
        const wrapper = { jsPDF };
        window.jspdf = wrapper;
        return wrapper;
      })
      .catch((err) => {
        jsPdfPromise = null;
        console.error('Failed to load bundled jsPDF:', err);
        throw new Error('Failed to load PDF engine.');
      });
  }
  return jsPdfPromise;
};

const sanitizeImageSrc = (url) => {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('//')) return '';
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:application/') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  return '';
};

const sanitizeUrl = (url) => {
  if (typeof url !== 'string') return '#';
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
    return '#';
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  return '#';
};

// preprocessCanvasForOCR removed — OCR is now server-side via Gemini Vision API


const getImageDimensions = (base64) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || img.width || 1200, height: img.naturalHeight || img.height || 1600 });
    };
    img.onerror = () => {
      resolve({ width: 1200, height: 1600 });
    };
    img.src = base64;
  });
};

export const getSafeAuthorName = (u) => {
  if (!u || u.isGuest) {
    const guestId = getGuestClientId();
    const shortCode = guestId ? guestId.replace('guest_', '').slice(-4).toUpperCase() : 'STUDENT';
    return `Guest #${shortCode}`;
  }
  if (u.name && typeof u.name === 'string' && u.name.trim()) return u.name.trim();
  if (u.email && typeof u.email === 'string' && u.email.includes('@')) return u.email.split('@')[0];
  if (u.username && typeof u.username === 'string' && u.username.trim()) return u.username.trim();
  return 'Student';
};

export const getUserBatchYear = (user) => {
  if (!user || user.isGuest) return null;

  // 1. Check explicit regNo / registrationNo / regNumber field on user
  const regNo = user.regNo || user.registrationNo || user.regNumber || user.studentId || '';
  if (regNo) {
    const match = String(regNo).trim().match(/^(\d{2})/);
    if (match) return match[1];
  }

  // 2. Parse Email prefix (e.g. 23bce10045@vitbhopal.ac.in or 25bse10012@vitbhopal.ac.in)
  const email = (user.email || '').trim().toLowerCase();
  
  // Starts directly with 2 digits (e.g. 25bce10045...)
  const directMatch = email.match(/^(\d{2})/);
  if (directMatch) return directMatch[1];

  // Regex pattern for VIT Registration number in email (e.g. 25bce10045)
  const regPatternMatch = email.match(/(\d{2})[a-z]{2,4}\d{4,5}/i);
  if (regPatternMatch) return regPatternMatch[1];

  // Any 2 digits after dot/underscore (e.g. aditya.24bse10012)
  const dotPatternMatch = email.split('@')[0].match(/(?:^|[._-])(\d{2})[a-z]+/i);
  if (dotPatternMatch) return dotPatternMatch[1];

  // 3. Check username / name if it starts with 2 digits
  const username = (user.username || user.name || '').trim();
  const unameMatch = username.match(/^(\d{2})/);
  if (unameMatch) return unameMatch[1];

  return null;
};

export const isFacultyOrOfficial = (user) => {
  if (!user || user.isGuest) return false;
  const role = (user.role || '').toLowerCase();
  const email = (user.email || '').toLowerCase();

  // Explicit faculty roles only
  if (role === 'faculty' || role === 'teacher' || role === 'professor' || role === 'staff') {
    return true;
  }

  // Explicit faculty email prefixes only
  if (email.startsWith('faculty.') || email.startsWith('prof.') || email.startsWith('dr.')) {
    return true;
  }

  return false;
};

const detectJsPdfFormat = (base64) => {
  if (typeof base64 !== 'string') return 'JPEG';
  if (base64.startsWith('data:image/png')) return 'PNG';
  if (base64.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
};

const recompressDataUrl = (dataUrl, maxDim = 1100, quality = 0.52) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

const convertImagesToPDF = async (base64Images) => {
  const { jsPDF } = await loadJsPDF();
  
  // Create a new PDF document. Default is A4 size.
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'px',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 0; i < base64Images.length; i++) {
    const base64 = base64Images[i];
    const fmt = detectJsPdfFormat(base64);
    
    // Add page if it is not the first one
    if (i > 0) {
      doc.addPage();
    }

    try {
      const dimensions = await getImageDimensions(base64);
      const ratio = dimensions.width / dimensions.height;
      
      let imgWidth = pageWidth;
      let imgHeight = pageWidth / ratio;
      
      if (imgHeight > pageHeight) {
        imgHeight = pageHeight;
        imgWidth = pageHeight * ratio;
      }
      
      // Center the image on the page
      const x = (pageWidth - imgWidth) / 2;
      const y = (pageHeight - imgHeight) / 2;
      
      doc.addImage(base64, fmt, x, y, imgWidth, imgHeight);
    } catch (err) {
      console.error('Failed to add image to PDF:', err);
      // Fallback: convert to JPEG and add at full page dimensions
      const fallbackImg = await recompressDataUrl(base64, 1000, 0.5);
      doc.addImage(fallbackImg, 'JPEG', 0, 0, pageWidth, pageHeight);
    }
  }

  // Generate standard base64 DataURL of the compiled PDF from blob to avoid extra filename parameter in header
  const pdfBlob = doc.output('blob');
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve({ dataUrl: reader.result, byteSize: pdfBlob.size });
    reader.readAsDataURL(pdfBlob);
  });
};

// Ensures multi-page image PDFs stay safely under Vercel's 4.5 MB serverless body limit (base64 is ~1.33x binary)
const compileImagesUnderLimit = async (imageDatas, maxBinaryBytes = 3_000_000) => {
  let current = imageDatas;
  let compiled = await convertImagesToPDF(current);
  const steps = [
    { maxDim: 1100, quality: 0.52 },
    { maxDim: 920, quality: 0.44 },
    { maxDim: 760, quality: 0.36 }
  ];
  for (const step of steps) {
    if (compiled.byteSize <= maxBinaryBytes) break;
    current = await Promise.all(current.map((img) => recompressDataUrl(img, step.maxDim, step.quality)));
    compiled = await convertImagesToPDF(current);
  }
  return compiled;
};

let pdfWorkerBlobUrl = null;
let pdfJsPromise = null;
const PDFJS_SOURCES = [
  {
    script: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.min.js',
    worker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js'
  },
  {
    script: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.4.120/build/pdf.min.js',
    worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.4.120/build/pdf.worker.min.js'
  }
];

const loadScriptWithTimeout = (src, timeoutMs = 15000) => {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.crossOrigin = 'anonymous';
    script.async = true;
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error(`Timed out loading ${src}`));
    }, timeoutMs);
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(script);
  });
};

const loadPdfJS = () => {
  if (window.pdfjsLib) {
    return Promise.resolve(window.pdfjsLib);
  }
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      let loadedSource = null;
      for (const source of PDFJS_SOURCES) {
        try {
          await loadScriptWithTimeout(source.script);
          if (window.pdfjsLib) {
            loadedSource = source;
            break;
          }
        } catch (err) {
          console.warn('PDF.js CDN attempt failed, trying fallback:', err?.message || err);
        }
      }
      if (!window.pdfjsLib || !loadedSource) {
        throw new Error('Failed to load PDF reader engine.');
      }
      try {
        if (window.pdfjsLib.GlobalWorkerOptions) {
          if (!pdfWorkerBlobUrl) {
            const workerRes = await fetch(loadedSource.worker);
            if (workerRes.ok) {
              const workerCode = await workerRes.text();
              pdfWorkerBlobUrl = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
            }
          }
          if (pdfWorkerBlobUrl) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerBlobUrl;
          }
        }
      } catch (e) {
        console.warn('PDF.js worker blob setup warning (will fall back to main thread):', e);
      }
      return window.pdfjsLib;
    })().catch((err) => {
      pdfJsPromise = null;
      throw err;
    });
  }
  return pdfJsPromise;
};

const openPdfDocumentSafe = async (pdfjsLib, arrayBuffer) => {
  const uint8Data = new Uint8Array(arrayBuffer.slice ? arrayBuffer.slice(0) : arrayBuffer);
  const workerOpts = pdfWorkerBlobUrl ? { data: uint8Data } : { data: uint8Data, disableWorker: true };
  try {
    return await pdfjsLib.getDocument(workerOpts).promise;
  } catch {
    return await pdfjsLib.getDocument({ data: uint8Data.slice(0), disableWorker: true }).promise;
  }
};

let pdfLibPromise = null;
const loadPdfLib = () => {
  if (window.PDFLib?.PDFDocument) {
    return Promise.resolve(window.PDFLib);
  }
  if (!pdfLibPromise) {
    pdfLibPromise = import('pdf-lib')
      .then((mod) => {
        if (!mod?.PDFDocument) {
          throw new Error('PDF compiler module did not export PDFDocument.');
        }
        window.PDFLib = mod;
        return mod;
      })
      .catch((err) => {
        pdfLibPromise = null;
        console.error('Failed to load bundled pdf-lib:', err);
        throw new Error('Failed to load PDF compiler engine.');
      });
  }
  return pdfLibPromise;
};

// extractTextFromPDF — lightweight PDF.js text layer extraction (no Tesseract)
const extractTextFromPDF = async (arrayBuffer) => {
  const pdfjsLib = await loadPdfJS();
  const pdf = await openPdfDocumentSafe(pdfjsLib, arrayBuffer);
  let combinedText = '';
  
  const maxPages = Math.min(pdf.numPages, 5);
  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i);
    try {
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');
      combinedText += pageText + '\n';
    } catch (tErr) {
      console.warn(`Text extraction failed for page ${i}:`, tErr);
    }
  }
  
  return combinedText.trim();
};

// Render page 1 of a scanned PDF into a compact JPEG so OCR runs fast and avoids sending multi-MB PDFs to Gemini
const renderPdfFirstPageToJpeg = async (arrayBuffer, maxDim = 1400, quality = 0.72) => {
  const pdfjsLib = await loadPdfJS();
  const pdf = await openPdfDocumentSafe(pdfjsLib, arrayBuffer);
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const longest = Math.max(baseViewport.width, baseViewport.height, 1);
  const scale = Math.min(2.0, Math.max(0.8, maxDim / longest));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', quality);
};

const mergePDFs = async (pdfArrayBuffers) => {
  const PDFLib = await loadPdfLib();
  const { PDFDocument } = PDFLib;
  
  const mergedPdf = await PDFDocument.create();
  
  for (const buffer of pdfArrayBuffers) {
    const srcPdf = await PDFDocument.load(buffer);
    const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
    copiedPages.forEach((page) => mergedPdf.addPage(page));
  }
  
  const pdfBytes = await mergedPdf.save();
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
};

const parsePaperText = (text, existingPapers) => {
  const result = {};
  if (!text) return result;
  
  // 1. Extract Course Code (e.g. MAT3002, CSE2001, BCSE204L, BSTS201P)
  const codeMatch = text.match(/\b([A-Z]{2,4}\d{3,4}[A-Z]?)\b/i);
  if (codeMatch) {
    const code = codeMatch[1].toUpperCase();
    result.courseCode = code;
    
    // Check if we can autofill the title from existing papers database
    const match = existingPapers.find(p => p.courseCode && p.courseCode.trim().toUpperCase() === code);
    if (match && match.courseTitle) {
      result.courseTitle = match.courseTitle;
    }
  }

  // 2. Extract Exam Type
  const lowerText = text.toLowerCase();
  if (lowerText.includes('mid term') || lowerText.includes('mte') || lowerText.includes('midterm')) {
    result.examType = 'MTE';
  } else if (lowerText.includes('term end') || lowerText.includes('tee') || lowerText.includes('fat') || lowerText.includes('final assessment')) {
    result.examType = 'TEE';
  } else if (lowerText.includes('cat 1') || lowerText.includes('cat-1')) {
    result.examType = 'CAT-1';
  } else if (lowerText.includes('cat 2') || lowerText.includes('cat-2')) {
    result.examType = 'CAT-2';
  }

  // 3. Extract Exam Month
  const monthRegex = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/i;
  const monthMatch = text.match(monthRegex);
  if (monthMatch) {
    const raw = monthMatch[1].toLowerCase();
    const monthMap = {
      jan: 'Jan', january: 'Jan',
      feb: 'Feb', february: 'Feb',
      mar: 'Mar', march: 'Mar',
      apr: 'Apr', april: 'Apr',
      may: 'May',
      jun: 'Jun', june: 'Jun',
      jul: 'Jul', july: 'Jul',
      aug: 'Aug', august: 'Aug',
      sep: 'Sept', sept: 'Sept', september: 'Sept',
      oct: 'Oct', october: 'Oct',
      nov: 'Nov', november: 'Nov',
      dec: 'Dec', december: 'Dec'
    };
    result.month = monthMap[raw] || (raw.charAt(0).toUpperCase() + raw.slice(1, 3));
  }

  // 4. Extract Academic Year (e.g., 2024-25, 2025-26)
  const yearMatch = text.match(/\b(202\d)[-/](2\d)\b/);
  if (yearMatch) {
    result.year = `${yearMatch[1]}-${yearMatch[2]}`;
  } else {
    const fullYearMatch = text.match(/\b(202\d)[-/](202\d)\b/);
    if (fullYearMatch) {
      result.year = `${fullYearMatch[1]}-${fullYearMatch[2].substring(2)}`;
    }
  }

  // 5. Extract Semester
  const semMatch = text.match(/\bsem(?:ester)?\s*([0-9IVX]+)\b/i);
  if (semMatch) {
    const semVal = semMatch[1].toUpperCase();
    if (semVal === 'I' || semVal === '1') result.semester = '1';
    else if (semVal === 'II' || semVal === '2') result.semester = '2';
    else if (semVal === 'III' || semVal === '3') result.semester = '3';
    else if (semVal === 'IV' || semVal === '4') result.semester = '4';
    else if (semVal === 'V' || semVal === '5') result.semester = '5';
    else if (semVal === 'VI' || semVal === '6') result.semester = '6';
  } else {
    const alternateSemMatch = text.match(/\b([1-9])(?:st|nd|rd|th)?\s*sem(?:ester)?\b/i);
    if (alternateSemMatch) {
      result.semester = alternateSemMatch[1];
    }
  }

  return result;
};

const compressImage = async (file, maxDim = 1400, quality = 0.65) => {
  const result = await compressImageToDataUrl(file, {
    maxDim,
    quality,
    minQuality: 0.38,
    targetBytes: 360_000,
    mimeType: 'image/jpeg'
  });
  return result;
};

/* ── MEMOIZED SUB-COMPONENTS FOR HIGH PERFORMANCE ── */

/**
 * FilterDropdown Component
 * Isolates open/close popover state & portal calculations to prevent main page re-renders.
 */
const FilterDropdown = memo(function FilterDropdown({ value, options, onChange, allLabel }) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const btnRef = useRef(null);
  const popoverRef = useRef(null);

  const toggleDropdown = useCallback(() => {
    if (!isOpen && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 6,
        left: Math.max(10, rect.left)
      });
    }
    setIsOpen(prev => !prev);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event) => {
      if (
        popoverRef.current && !popoverRef.current.contains(event.target) &&
        btnRef.current && !btnRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleSelect = useCallback((val) => {
    onChange(val);
    setIsOpen(false);
  }, [onChange]);

  return (
    <div style={{ position: 'relative', flex: 1 }}>
      <button
        ref={btnRef}
        onClick={toggleDropdown}
        style={{
          width: '100%',
          padding: '0.65rem 0.9rem',
          fontSize: '0.85rem',
          fontWeight: 600,
          background: 'hsla(var(--text-primary) / 0.05)',
          border: '1px solid hsla(var(--border-glass))',
          borderRadius: '12px',
          color: 'hsl(var(--text-primary))',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          transition: 'all 0.2s ease',
          backdropFilter: 'blur(8px)'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'hsla(var(--text-primary) / 0.09)';
          e.currentTarget.style.borderColor = 'hsla(var(--text-primary) / 0.25)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'hsla(var(--text-primary) / 0.05)';
          e.currentTarget.style.borderColor = 'hsla(var(--border-glass))';
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value ? value : allLabel}</span>
        <ArrowDown size={13} strokeWidth={1.9} style={{ opacity: 0.7, flexShrink: 0, transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }} />
      </button>

      {isOpen && createPortal(
        <div
          ref={popoverRef}
          className="base-nav-menu-popover"
          style={{
            position: 'fixed',
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            width: '175px',
            maxHeight: '260px',
            overflowY: 'auto',
            background: 'hsl(var(--bg-card))',
            color: 'hsl(var(--text-primary))',
            border: '1px solid hsla(var(--border-glass))',
            borderRadius: '14px',
            padding: '0.45rem',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(20px)',
            zIndex: 9999999,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.2rem'
          }}
        >
          <button
            onClick={() => handleSelect('')}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '0.42rem 0.65rem',
              fontSize: '0.78rem',
              fontWeight: value === '' ? 700 : 500,
              color: value === '' ? 'hsl(var(--primary))' : 'hsl(var(--text-secondary))',
              background: value === '' ? 'hsla(var(--primary) / 0.14)' : 'transparent',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <span>{allLabel}</span>
            {value === '' && <Check size={14} strokeWidth={2} style={{ color: 'hsl(var(--primary))' }} />}
          </button>
          {options.map(opt => {
            const isSelected = value === opt;
            return (
              <button
                key={opt}
                onClick={() => handleSelect(opt)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.42rem 0.65rem',
                  fontSize: '0.78rem',
                  fontWeight: isSelected ? 700 : 500,
                  color: isSelected ? 'hsl(var(--primary))' : 'hsl(var(--text-secondary))',
                  background: isSelected ? 'hsla(var(--primary) / 0.14)' : 'transparent',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}
              >
                <span>{opt}</span>
                {isSelected && <Check size={14} strokeWidth={2} style={{ color: 'hsl(var(--primary))' }} />}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
});

/**
 * CourseGroupCard Component
 * Memoized card item for PYQ Grid.
 */
const CourseGroupCard = memo(function CourseGroupCard({ group, onSelect, isRecent = false }) {
  const handleClick = useCallback(() => {
    onSelect(group.courseCode);
  }, [group.courseCode, onSelect]);

  return (
    <div
      className="pyq-paper-card"
      onClick={handleClick}
      style={{ cursor: 'pointer', gap: '0.8rem', display: 'flex', flexDirection: 'column' }}
    >
      <div className="paper-card-header">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <span className="paper-sem-badge" style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.25rem 0.6rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: '600', border: '1px solid hsla(var(--border-glass))', color: 'hsl(var(--text-secondary))' }}>
            Sem {group.semester}
          </span>
          {isRecent && (
            <span
              className="paper-recent-badge"
              style={{
                background: 'hsla(var(--text-primary) / 0.1)',
                color: 'hsl(var(--text-primary))',
                padding: '0.2rem 0.5rem',
                borderRadius: '6px',
                fontSize: '0.64rem',
                fontWeight: 700,
                border: '1px solid hsla(var(--border-glass))',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.22rem',
                letterSpacing: '0.02em'
              }}
            >
              <Clock size={10} strokeWidth={2} /> Recent
            </span>
          )}
        </div>
        <span className="paper-count-badge" style={{ background: 'hsla(var(--primary) / 0.12)', color: 'hsl(var(--primary))', padding: '0.25rem 0.6rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: '700', border: '1px solid hsla(var(--primary) / 0.25)', fontFamily: 'var(--font-accent)' }}>
          {group.papersList.length} {group.papersList.length === 1 ? 'Paper' : 'Papers'}
        </span>
      </div>
      
      <div className="paper-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flexGrow: 1 }}>
        <h4 className="paper-code">
          {group.courseCode}
        </h4>
        <p className="paper-title" title={group.courseTitle} style={{ margin: '0.25rem 0 0.5rem 0', height: '2.8rem' }}>
          {group.courseTitle}
        </p>
      </div>
      
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', fontSize: '0.8rem', fontWeight: '700', color: 'hsl(var(--primary))', gap: '0.3rem', marginTop: 'auto' }}>
        <span>View Papers</span>
        <ArrowRight size={14} strokeWidth={2} />
      </div>
    </div>
  );
});

/**
 * PaperFileItem Component
 * Memoized single paper item row in course sub-page view.
 */
const PaperFileItem = memo(function PaperFileItem({ paper, user, onDelete, onOpenAskAi }) {
  const badgeProps = useMemo(() => {
    const t = (paper.examType || '').toUpperCase();
    if (t.includes('MTE')) {
      return { bg: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#d4d4d4' };
    }
    if (t.includes('TEE') || t.includes('FAT')) {
      return { bg: 'rgba(255, 255, 255, 0.09)', border: '1px solid rgba(255, 255, 255, 0.2)', color: '#ececec' };
    }
    return { bg: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.12)', color: '#b4b4bc' };
  }, [paper.examType]);

  const urls = useMemo(() => getPaperUrls(paper.url), [paper.url]);

  const handleOpenPaper = useCallback((e) => {
    e.stopPropagation();
    for (let i = 1; i < urls.length; i++) {
      const safe = sanitizeUrl(urls[i]);
      if (safe !== '#') window.open(safe, '_blank', 'noopener,noreferrer');
    }
  }, [urls]);

  const handleDelete = useCallback((e) => {
    e.stopPropagation();
    onDelete(paper._id);
  }, [paper._id, onDelete]);

  return (
    <div 
      className="paper-file-item" 
      style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        gap: '1rem', 
        padding: '1.2rem 1.4rem', 
        background: 'hsla(var(--bg-card) / 0.55)', 
        backdropFilter: 'blur(12px)',
        border: '1px solid hsla(var(--border-glass))', 
        borderRadius: '16px', 
        boxShadow: '0 8px 32px -10px rgba(0,0,0,0.3)',
        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)' 
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.borderColor = 'hsla(var(--primary) / 0.35)';
        e.currentTarget.style.boxShadow = '0 12px 40px -10px rgba(0,0,0,0.45)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'none';
        e.currentTarget.style.borderColor = 'hsla(var(--border-glass))';
        e.currentTarget.style.boxShadow = '0 8px 32px -10px rgba(0,0,0,0.3)';
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <span style={{ padding: '0.2rem 0.65rem', fontSize: '0.68rem', borderRadius: '6px', background: badgeProps.bg, border: badgeProps.border, color: badgeProps.color, fontWeight: '700', letterSpacing: '0.02em' }}>
            {paper.examType}
          </span>
          {paper.status === 'pending' && (
            <span style={{ 
              padding: '0.2rem 0.65rem', 
              fontSize: '0.68rem', 
              borderRadius: '6px', 
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08), rgba(217, 119, 6, 0.08))', 
              border: '1px solid rgba(245, 158, 11, 0.35)', 
              color: '#f59e0b', 
              fontWeight: '700', 
              letterSpacing: '0.02em',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}>
              <Clock size={11} strokeWidth={1.85} /> In Process
            </span>
          )}
          <span style={{ fontSize: '0.8rem', color: 'hsl(var(--text-secondary))', fontWeight: '600' }}>
            Year {paper.year}
          </span>
          {paper.month && (
            <span style={{ fontSize: '0.72rem', color: 'hsl(var(--secondary))', fontWeight: '700', background: 'hsla(var(--secondary) / 0.08)', border: '1px solid hsla(var(--secondary) / 0.25)', padding: '0.15rem 0.55rem', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <Calendar size={11} strokeWidth={1.75} /> {paper.month}
            </span>
          )}
        </div>
        <span style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <User size={12} strokeWidth={1.75} /> Contributed by {(!paper.uploadedBy || paper.uploadedBy.includes('@') || paper.uploadedBy.toLowerCase().includes('pass')) ? 'Community' : paper.uploadedBy}
        </span>
      </div>
      
      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <a
          href={sanitizeUrl(urls[0])}
          target="_blank"
          rel="noopener noreferrer"
          className="paper-btn download"
          onClick={handleOpenPaper}
          style={{
            margin: 0,
            padding: '0.5rem 1.15rem',
            fontSize: '0.8rem',
            borderRadius: '10px',
            fontWeight: '700',
            background: 'hsl(var(--primary))',
            border: '1px solid hsla(var(--border-glass))',
            color: 'hsl(var(--text-inverse, 0 0% 4%))',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.28)',
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-1px)';
            e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 0, 0, 0.38)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'none';
            e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.28)';
          }}
        >
          <BookOpen size={14} strokeWidth={1.85} /> Open Paper {urls.length > 1 ? `(${urls.length} Pages)` : ''}
        </a>
        <button
          className="paper-btn ask-ai"
          onClick={() => onOpenAskAi && onOpenAskAi(paper)}
          title="Ask AI Tutor about this paper"
          style={{
            margin: 0,
            padding: '0.5rem 1rem',
            fontSize: '0.8rem',
            borderRadius: '10px',
            fontWeight: '700',
            background: 'hsla(var(--text-primary) / 0.06)',
            border: '1px solid hsla(var(--border-glass))',
            color: 'hsl(var(--text-primary))',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-1px)';
            e.currentTarget.style.background = 'hsla(var(--text-primary) / 0.12)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'none';
            e.currentTarget.style.background = 'hsla(var(--text-primary) / 0.06)';
          }}
        >
          <Sparkles size={14} strokeWidth={1.85} /> Ask AI
        </button>
        {user && user.role === 'admin' && (
          <button
            className="paper-btn delete"
            onClick={handleDelete}
            title="Delete Paper"
            style={{
              position: 'static',
              padding: '0.5rem 1.15rem',
              fontSize: '0.8rem',
              borderRadius: '10px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#ef4444',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              transition: 'all 0.2s'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#ef4444';
              e.currentTarget.style.color = '#ffffff';
              e.currentTarget.style.borderColor = '#ef4444';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
              e.currentTarget.style.color = '#ef4444';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.25)';
            }}
          >
            <Trash2 size={14} strokeWidth={1.75} /> Delete
          </button>
        )}
      </div>
    </div>
  );
});

/**
 * ModerationCard Component
 * Memoized card item for Admin Moderation Queue.
 */
const ModerationCard = memo(function ModerationCard({ paper, onApprove, onDelete }) {
  const urls = useMemo(() => getPaperUrls(paper.url), [paper.url]);

  const handleOpenDoc = useCallback((e) => {
    for (let i = 1; i < urls.length; i++) {
      const safe = sanitizeUrl(urls[i]);
      if (safe !== '#') window.open(safe, '_blank', 'noopener,noreferrer');
    }
  }, [urls]);

  const handleApprove = useCallback(() => {
    onApprove(paper._id);
  }, [paper._id, onApprove]);

  const handleDelete = useCallback(() => {
    onDelete(paper._id);
  }, [paper._id, onDelete]);

  return (
    <div className="moderation-card">
      <div className="moderation-card-header">
        <span className="mod-badge code">{paper.courseCode}</span>
        <span className="mod-badge dept">{paper.department}</span>
      </div>
      <h4>{paper.courseTitle}</h4>
      <p className="mod-meta">
        Type: <strong>{paper.examType}</strong> | Year: <strong>{paper.year}</strong> | Sem: <strong>{paper.semester}</strong>
      </p>
      <p className="mod-uploader">
        Uploaded by: {paper.uploadedBy}
        {paper.uploaderIp && (
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'hsl(var(--danger))', fontSize: '0.75rem', marginTop: '0.15rem', fontWeight: 600 }}>
            <Info size={12} strokeWidth={1.75} /> IP: {paper.uploaderIp}
          </span>
        )}
        {paper.month && (
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'hsl(var(--secondary))', fontSize: '0.75rem', marginTop: '0.15rem', fontWeight: 600 }}>
            <Calendar size={12} strokeWidth={1.75} /> Month: {paper.month}
          </span>
        )}
      </p>
      <div className="moderation-actions">
        <a
          href={urls[0] ? sanitizeUrl(urls[0]) : '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="mod-action-btn view"
          onClick={handleOpenDoc}
          style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
        >
          <Search size={13} strokeWidth={1.85} /> View Doc {urls.length > 1 ? `(${urls.length})` : ''}
        </a>
        <button onClick={handleApprove} className="mod-action-btn approve" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
          <CheckCircle2 size={13} strokeWidth={1.85} /> Approve
        </button>
        <button onClick={handleDelete} className="mod-action-btn reject" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
          <X size={13} strokeWidth={2} /> Reject
        </button>
      </div>
    </div>
  );
});

/**
 * Helper to get or create persistent guest client ID
 */
const generateSecureId = (prefix = '') => {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.randomUUID) {
    return prefix ? `${prefix}_${window.crypto.randomUUID()}` : window.crypto.randomUUID();
  }
  const array = new Uint8Array(12);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(array);
  }
  return prefix ? `${prefix}_${Date.now()}_${Array.from(array, b => b.toString(36)).join('')}` : `id_${Date.now()}_${Array.from(array, b => b.toString(36)).join('')}`;
};

const getGuestClientId = () => {
  return getSynchronousHardwareDeviceId();
};

export const isMessageOwner = (message, currentUser) => {
  if (!message) return false;

  const guestClientId = getGuestClientId();
  const isCurrentGuest = !currentUser || Boolean(currentUser.isGuest);
  const currentUserId = currentUser && !currentUser.isGuest 
    ? String(currentUser._id || currentUser.id || currentUser.email || '')
    : guestClientId;
  const currentAuthorName = getSafeAuthorName(currentUser);

  // 1. Match by explicit authorId or userId (unique ID for both registered users and guests)
  const msgAuthorId = (message.authorId !== undefined && message.authorId !== null && message.authorId !== '')
    ? message.authorId
    : ((message.userId !== undefined && message.userId !== null && message.userId !== '') ? message.userId : null);

  if (msgAuthorId !== null) {
    const strAuthorId = String(msgAuthorId);
    if (isCurrentGuest) {
      return strAuthorId === String(guestClientId);
    } else {
      return strAuthorId === currentUserId ||
        (currentUser._id && strAuthorId === String(currentUser._id)) ||
        (currentUser.id && strAuthorId === String(currentUser.id)) ||
        (currentUser.email && strAuthorId === String(currentUser.email));
    }
  }

  // 2. Fallback matching when authorId is NOT provided (e.g. legacy static messages):
  // For guests, NEVER match generic 'Guest Student', 'Guest User', or 'Guest' by display name alone
  if (isCurrentGuest) {
    return false;
  }

  // For logged-in users, match by name only if author name is not generic
  if (message.author) {
    const rawAuthor = String(message.author).trim().toLowerCase();
    const isGenericName = ['guest student', 'guest user', 'guest', 'student'].includes(rawAuthor);
    if (!isGenericName) {
      return message.author === currentAuthorName || (currentUser?.name && message.author === currentUser.name);
    }
  }

  return false;
};

/**
 * ChatMessageItem Component
 * 1:1 WhatsApp Web style message bubble with Reply Quotes, Voice Notes, Polls, Starred Messages, Edit, Delete, and Reactions.
 */
const ChatMessageItem = memo(function ChatMessageItem({ 
  message, 
  currentUser, 
  activeMenuMsgId,
  setActiveMenuMsgId,
  onReact, 
  onEdit, 
  onDelete, 
  onReply,
  onReplyPrivately,
  onDirectMessageUser,
  onAskvitchatAi,
  onReportMessage,
  onSelectMessage,
  isSelected,
  isSelectionMode,
  onStar, 
  onVotePoll, 
  onOpenVoterList,
  onForward, 
  onCopySuccess,
  onRequireAuth, 
  onPreviewImage,
  userTitlesMap
}) {
  if (!message) return null;
  const { theme } = useTheme();

  const currentAuthorName = getSafeAuthorName(currentUser);
  const guestClientId = getGuestClientId();
  const currentUserId = currentUser && !currentUser.isGuest 
    ? String(currentUser._id || currentUser.id || currentUser.email || '')
    : guestClientId;
  const isOwner = isMessageOwner(message, currentUser);
  const isAi = Boolean(message?.isAi || message?.authorId === 'vitchat_ai_bot' || message?.author === 'vitChat AI' || message?.author === '🤖 vitChat AI');

  const resolvedCustomTitle = (() => {
    if (isAi) return null;
    if (userTitlesMap && typeof userTitlesMap === 'object') {
      const lookupKeys = [message?.authorId, message?.authorRegNo, message?.authorEmail]
        .filter(Boolean)
        .map(k => String(k).trim().toLowerCase());
      for (const k of lookupKeys) {
        if (userTitlesMap[k]?.text) return userTitlesMap[k];
      }
    }
    return message?.authorTitle?.text ? message.authorTitle : null;
  })();

  const reactions = message.reactions || { '👍': [], '❤️': [], '😂': [], '😮': [], '😢': [], '🙏': [], '💡': [], '🔥': [], '🚀': [] };
  const activeReactions = ['👍', '❤️', '😂', '😮', '😢', '🙏', '💡', '🔥', '🚀']
    .map(emoji => ({
      emoji,
      count: (reactions[emoji] || []).length,
      hasReacted: (reactions[emoji] || []).includes(currentUserId)
    }))
    .filter(item => item.count > 0);

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.content || '');
  const [decryptedReplyContent, setDecryptedReplyContent] = useState(message?.replyTo?.content || '');

  useEffect(() => {
    let isMounted = true;
    if (message?.replyTo?.content && message.replyTo.content.startsWith('🔒e2ee:')) {
      decryptText(message.replyTo.content).then(res => {
        if (isMounted) setDecryptedReplyContent(res);
      });
    } else {
      setDecryptedReplyContent(message?.replyTo?.content || '');
    }
    return () => { isMounted = false; };
  }, [message?.replyTo?.content]);

  const showMenu = activeMenuMsgId === message.id;
  const setShowMenu = useCallback((val) => {
    if (val) {
      if (setActiveMenuMsgId) setActiveMenuMsgId(message.id);
    } else {
      if (setActiveMenuMsgId && activeMenuMsgId === message.id) setActiveMenuMsgId(null);
    }
  }, [activeMenuMsgId, message.id, setActiveMenuMsgId]);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  // Touch & Mouse Swipe-to-Reply & Long Press Gestures
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const isMouseDownRef = useRef(false);
  const longPressTimerRef = useRef(null);

  const handleGestureStart = (clientX, clientY) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    setIsSwiping(false);

    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      if (window.navigator?.vibrate) window.navigator.vibrate(50);
      setShowMenu(true);
    }, 450);
  };

  const handleGestureMove = (clientX, clientY) => {
    const deltaX = clientX - startXRef.current;
    const deltaY = Math.abs(clientY - startYRef.current);

    if (deltaY > 14 && !isSwiping) {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      setSwipeOffset(0);
      return;
    }

    if (Math.abs(deltaX) > 8 && longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }

    if (deltaX > 0) {
      setIsSwiping(true);
      const offset = Math.min(deltaX * 0.45, 70);
      setSwipeOffset(offset);
    }
  };

  const handleGestureEnd = () => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    if (swipeOffset >= 35) {
      if (window.navigator?.vibrate) window.navigator.vibrate(30);
      if (onReply) onReply(message);
    }
    setIsSwiping(false);
    setSwipeOffset(0);
  };

  const handleSaveEdit = () => {
    if (!editText.trim()) return;
    if (onEdit) onEdit(message.id, editText.trim());
    setIsEditing(false);
  };

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleCopyText = () => {
    if (message.content) {
      navigator.clipboard.writeText(message.content).then(() => {
        // Toast is shown from parent; no local alert needed
      }).catch(() => {});
    }
    if (onCopySuccess) onCopySuccess();
    setShowMenu(false);
  };

  return (
    <div
      className={`wa-msg-row ${isOwner ? 'sent' : 'received'} animate-fade-in`}
      style={{ 
        display: 'flex', 
        width: '100%', 
        justifyContent: isOwner ? 'flex-end' : 'flex-start', 
        alignItems: 'center',
        margin: '0.4rem 0', 
        position: 'relative',
        gap: '0.5rem',
        cursor: isSelectionMode ? 'pointer' : 'default'
      }}
      onClick={isSelectionMode ? () => onSelectMessage && onSelectMessage(message.id) : undefined}
    >
      {/* Checkbox when in Multi-Selection Mode */}
      {isSelectionMode && (
        <div
          className="wa-msg-checkbox-wrapper"
          onClick={(e) => {
            e.stopPropagation();
            onSelectMessage && onSelectMessage(message.id);
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 0.35rem',
            cursor: 'pointer',
            flexShrink: 0,
            order: -1
          }}
        >
          <div
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '5px',
              border: isSelected ? '2px solid #00a884' : '2px solid rgba(255, 255, 255, 0.4)',
              background: isSelected ? '#00a884' : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              fontSize: '0.75rem',
              fontWeight: 'bold',
              transition: 'all 0.15s ease',
              boxShadow: isSelected ? '0 0 8px rgba(0, 168, 132, 0.4)' : 'none'
            }}
          >
            {isSelected && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
          </div>
        </div>
      )}
      <Bubble
        variant={isOwner ? 'default' : 'secondary'}
        align={isOwner ? 'end' : 'start'}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          position: 'relative',
          transform: `translateX(${swipeOffset}px)`,
          transition: isSwiping ? 'none' : 'transform 0.22s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
          touchAction: 'pan-y',
          ...(isAi ? {
            background: theme === 'light' ? 'linear-gradient(135deg, #f5f3ff 0%, #e0f2fe 100%)' : 'linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%)',
            border: theme === 'light' ? '1px solid rgba(168, 85, 247, 0.3)' : '1px solid rgba(168, 85, 247, 0.4)',
            boxShadow: '0 4px 16px rgba(168, 85, 247, 0.12)'
          } : {})
        }}
        onTouchStart={(e) => handleGestureStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => handleGestureMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleGestureEnd}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          isMouseDownRef.current = true;
          handleGestureStart(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => {
          if (!isMouseDownRef.current) return;
          handleGestureMove(e.clientX, e.clientY);
        }}
        onMouseUp={(e) => {
          if (isMouseDownRef.current) {
            isMouseDownRef.current = false;
            handleGestureEnd();
          }
        }}
        onMouseLeave={() => {
          if (isMouseDownRef.current) {
            isMouseDownRef.current = false;
            handleGestureEnd();
          }
        }}
      >
          {/* Swipe-to-Reply Floating Trigger Icon */}
          {swipeOffset > 5 && (
            <div
              style={{
                position: 'absolute',
                left: '-34px',
                top: '50%',
                transform: `translateY(-50%) scale(${Math.min(swipeOffset / 35, 1.2)})`,
                opacity: Math.min(swipeOffset / 25, 1),
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: '#00a884',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.85rem',
                boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
                transition: isSwiping ? 'none' : 'all 0.2s ease',
                zIndex: 12
              }}
            >
              <CornerDownRight size={14} strokeWidth={2} />
            </div>
          )}

          {/* Header Name for Received Messages */}
          {!isOwner && (
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: isAi ? '#e4e4e7' : (theme === 'light' ? '#0284c7' : '#e4e4e7'), marginBottom: '0.15rem', padding: '0.5rem 0.85rem 0 0.85rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {isAi ? (
                <>
                  <span style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: 'hsl(var(--text-primary))' }}>
                    <Sparkles size={13} strokeWidth={2} /> vitChat AI
                  </span>
                  <span style={{ fontSize: '0.62rem', padding: '0.05rem 0.35rem', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', color: '#d4d4d8', border: '1px solid rgba(255,255,255,0.16)', fontWeight: 800, letterSpacing: '0.4px' }}>
                    BOT
                  </span>
                </>
              ) : (
                <>
                  {message.author}
                  {resolvedCustomTitle && (
                    <span
                      style={{
                        fontSize: '0.62rem',
                        marginLeft: '0.35rem',
                        padding: '0.08rem 0.42rem',
                        borderRadius: '999px',
                        background: `${resolvedCustomTitle.color}22`,
                        color: resolvedCustomTitle.color,
                        border: `1px solid ${resolvedCustomTitle.color}55`,
                        fontWeight: 800,
                        letterSpacing: '0.02em',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.2rem',
                        maxWidth: '140px',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      <Award size={10} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                      {resolvedCustomTitle.text}
                    </span>
                  )}
                  {message.role && (
                    <span style={{ fontSize: '0.65rem', marginLeft: '0.35rem', padding: '0.05rem 0.35rem', borderRadius: '4px', background: theme === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.1)', color: theme === 'light' ? '#475569' : '#aebac1', fontWeight: 400, display: 'inline-block', maxWidth: '100px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'bottom' }}>
                      {message.role}
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          {/* Custom Title Pill for Sender's Own Messages */}
          {isOwner && resolvedCustomTitle && (
            <div style={{ padding: '0.45rem 0.85rem 0 0.85rem', display: 'flex', justifyContent: 'flex-end' }}>
              <span
                style={{
                  fontSize: '0.6rem',
                  padding: '0.06rem 0.4rem',
                  borderRadius: '999px',
                  background: `${resolvedCustomTitle.color}24`,
                  color: resolvedCustomTitle.color,
                  border: `1px solid ${resolvedCustomTitle.color}55`,
                  fontWeight: 800,
                  letterSpacing: '0.02em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.2rem'
                }}
              >
                <Award size={9} strokeWidth={2.2} />
                {resolvedCustomTitle.text}
              </span>
            </div>
          )}


        {(() => {
          const hasVisualMedia = Boolean(
            (message.attachment || message.imageUrl || message.localPreviewUrl) &&
            !isChatDocumentAttachment(message)
          );
          const rawCaptionText = typeof message.content === 'string' ? message.content.trim() : '';
          const isAutoPlaceholder =
            !rawCaptionText ||
            rawCaptionText === 'GIF' ||
            rawCaptionText === '👾 GIF' ||
            (Boolean(message.fileName) && rawCaptionText === message.fileName);
          const hasUserCaption = !isAutoPlaceholder;
          const useWhatsAppPhotoFrame = hasVisualMedia && !message.poll && !message.isAudio && !isEditing;
          const overlayTimestampOnImage = useWhatsAppPhotoFrame && !hasUserCaption;

          const renderStatusTick = (isOverlay = false) => {
            if (!isOwner) return null;
            if (message.status === 'uploading' || message.status === 'sending') {
              return (
                <span style={{ color: isOverlay ? 'rgba(255,255,255,0.85)' : '#8696a0', display: 'inline-flex', alignItems: 'center' }}>
                  <Clock size={12} strokeWidth={1.85} />
                </span>
              );
            }
            if (message.status === 'failed') {
              return (
                <span style={{ color: '#fb7185', display: 'inline-flex', alignItems: 'center' }}>
                  <AlertTriangle size={12} strokeWidth={2} />
                </span>
              );
            }
            return (
              <span style={{ color: '#53bdeb', fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center' }}>
                <CheckCheck size={13} strokeWidth={2} />
              </span>
            );
          };

          const overlayFooterNode = overlayTimestampOnImage ? (
            <>
              {message.isStarred && <span style={{ color: '#eab308', display: 'inline-flex', alignItems: 'center' }}><Star size={10} strokeWidth={2} fill="currentColor" /></span>}
              {message.isEdited && <span style={{ fontStyle: 'italic' }}>(edited)</span>}
              <span>{message.timestamp}</span>
              {renderStatusTick(true)}
            </>
          ) : null;

          const captionNode = isEditing ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.2rem' }}>
              <input
                type="text"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                style={{
                  width: '100%',
                  background: theme === 'light' ? '#ffffff' : '#111b21',
                  border: '1px solid #00a884',
                  borderRadius: '6px',
                  color: theme === 'light' ? '#0f172a' : '#e9edef',
                  fontSize: '0.88rem',
                  padding: '0.4rem 0.6rem',
                  outline: 'none'
                }}
                autoFocus
              />
              <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => setIsEditing(false)}
                  style={{ background: theme === 'light' ? '#f1f5f9' : 'rgba(255,255,255,0.1)', border: 'none', color: theme === 'light' ? '#475569' : '#aebac1', borderRadius: '4px', padding: '0.2rem 0.6rem', fontSize: '0.75rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveEdit}
                  style={{ background: '#00a884', border: 'none', color: '#ffffff', borderRadius: '4px', padding: '0.2rem 0.6rem', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  Save
                </button>
              </div>
            </div>
          ) : (
            message.content && (!useWhatsAppPhotoFrame || hasUserCaption) && (
              isOnlyEmojis(message.content) ? (
                <div style={{ fontSize: '2.4rem', lineHeight: '2.8rem', padding: '0.15rem 0.3rem', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))' }}>
                  {message.content}
                </div>
              ) : (
                <div style={{
                  color: theme === 'light' ? '#0f172a' : (isOwner ? '#ffffff' : '#e9edef'),
                  fontSize: '0.9rem',
                  lineHeight: '1.45',
                  wordBreak: 'break-word',
                  padding: useWhatsAppPhotoFrame ? '5px 6px 1px 6px' : undefined
                }}>
                  {message.content}
                </div>
              )
            )
          );

          const attachmentNode = (message.attachment || message.imageUrl || message.localPreviewUrl) ? (
            <div style={{ marginTop: useWhatsAppPhotoFrame ? 0 : '0.35rem' }}>
              <ChatMediaAttachment
                message={message}
                isLight={theme === 'light'}
                localPreviewUrl={message.localPreviewUrl || null}
                isUploading={message.status === 'uploading'}
                uploadFailed={message.status === 'failed'}
                overlayFooter={overlayFooterNode}
                onPreview={(payload) => onPreviewImage && onPreviewImage({
                  ...payload,
                  author: message.author,
                  avatar: message.avatar,
                  timestamp: message.timestamp,
                  caption: hasUserCaption ? rawCaptionText : '',
                  messageId: message.id
                })}
              />
            </div>
          ) : null;

          return (
        <BubbleContent
          style={{
            padding: useWhatsAppPhotoFrame
              ? '4px 4px 5px 4px'
              : (!isOwner ? '0.2rem 0.85rem 0.4rem 0.85rem' : '0.55rem 0.85rem 0.4rem 0.85rem')
          }}
        >
          {/* Forwarded Badge */}
          {message.isForwarded && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontStyle: 'italic',
              color: theme === 'light' ? '#64748b' : '#8696a0',
              marginBottom: '0.35rem',
              marginLeft: useWhatsAppPhotoFrame ? '4px' : undefined,
              background: theme === 'light' ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.05)',
              border: theme === 'light' ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
              padding: '0.15rem 0.5rem',
              borderRadius: '6px'
            }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 17 20 12 15 7" />
                <path d="M4 18v-2a4 4 0 0 1 4-4h12" />
              </svg>
              <span style={{ fontWeight: 600, letterSpacing: '0.01em' }}>Forwarded</span>
            </div>
          )}

          {/* Quoted Reply Preview */}
          {message.replyTo && (
            <div style={{
              background: theme === 'light' ? 'rgba(0, 168, 132, 0.08)' : 'rgba(0, 0, 0, 0.25)',
              borderLeft: '3px solid #00a884',
              borderRadius: '4px',
              padding: '0.35rem 0.6rem',
              marginBottom: '0.4rem',
              fontSize: '0.78rem'
            }}>
              <div style={{ color: '#00a884', fontWeight: 700, fontSize: '0.72rem' }}>
                {message.replyTo.author}
              </div>
              <div style={{ color: theme === 'light' ? '#334155' : '#aebac1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {decryptedReplyContent || 'Photo attachment'}
              </div>
            </div>
          )}

          {/* Marketplace Item Reference Card */}
          {message.marketplaceItem && (
            <div style={{
              background: 'rgba(236, 72, 153, 0.08)',
              borderLeft: '4px solid #ec4899',
              borderRadius: '8px',
              padding: '0.6rem 0.75rem',
              marginBottom: '0.5rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem'
            }}>
              {message.marketplaceItem.imageUrl && (
                <img 
                  src={message.marketplaceItem.imageUrl} 
                  alt={message.marketplaceItem.title} 
                  style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '6px' }}
                />
              )}
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'hsl(var(--text-primary))', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <ShoppingBag size={12} strokeWidth={1.85} /> Marketplace Item Reference
                </div>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: theme === 'light' ? '#0f172a' : '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {message.marketplaceItem.title}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#10b981', fontWeight: 700 }}>
                  Price: ₹{message.marketplaceItem.price} • Seller: {message.marketplaceItem.sellerName}
                </div>
              </div>
            </div>
          )}

          {/* Poll Card or Voice Note / WhatsApp Photo Order (image above caption) */}
          {message.poll ? (
            <>
              <WhatsAppPollVotingCard
                poll={message.poll}
                currentUserId={currentUserId}
                currentUserName={currentAuthorName}
                currentUserAvatar={currentUser?.avatar}
                currentUserRole={currentUser?.role}
                onCastVote={(pollId, voteData) => onVotePoll && onVotePoll(message.id, voteData)}
                onOpenVoterList={(pollObj) => onOpenVoterList && onOpenVoterList(pollObj)}
              />
              {attachmentNode}
            </>
          ) : message.isAudio ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.3rem 0.2rem', minWidth: '180px' }}>
                <button
                  onClick={() => setIsPlayingAudio(!isPlayingAudio)}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    background: '#00a884',
                    border: 'none',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    fontSize: '0.9rem'
                  }}
                >
                  {isPlayingAudio ? <Pause size={14} strokeWidth={2} /> : <Play size={14} strokeWidth={2} />}
                </button>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                  <div style={{ height: '6px', background: theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.2)', borderRadius: '3px', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ width: isPlayingAudio ? '100%' : '35%', height: '100%', background: '#00a884', transition: isPlayingAudio ? 'width 3s linear' : 'none' }} />
                  </div>
                  <div style={{ fontSize: '0.68rem', color: theme === 'light' ? '#64748b' : '#8696a0', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <Mic size={11} strokeWidth={1.75} /> Voice Note · {message.audioDuration || '0:05'}
                  </div>
                </div>
              </div>
              {attachmentNode}
            </>
          ) : useWhatsAppPhotoFrame ? (
            <>
              {attachmentNode}
              {captionNode}
            </>
          ) : (
            <>
              {captionNode}
              {attachmentNode}
            </>
          )}

          {/* Timestamp & Read Receipt (hidden when overlaid inside captionless photo) */}
          {!overlayTimestampOnImage && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '0.25rem',
              marginTop: '0.25rem',
              paddingRight: useWhatsAppPhotoFrame ? '6px' : undefined,
              fontSize: '0.68rem',
              color: '#8696a0'
            }}>
              {message.isStarred && <span style={{ color: '#eab308', display: 'inline-flex', alignItems: 'center' }}><Star size={11} strokeWidth={2} fill="currentColor" /></span>}
              {message.isEdited && <span style={{ fontStyle: 'italic' }}>(edited)</span>}
              <span>{message.timestamp}</span>
              {renderStatusTick(false)}
            </div>
          )}
        </BubbleContent>
          );
        })()}

        {/* WhatsApp Real-Time Edge Reactions Pill (Only displayed when active votes exist!) */}
        {activeReactions.length > 0 && (
          <BubbleReactions side="bottom" align={isOwner ? 'end' : 'start'} role="img" aria-label="Reactions">
            {activeReactions.map(({ emoji, count, hasReacted }) => (
              <button
                key={emoji}
                onClick={(e) => { e.stopPropagation(); onReact && onReact(message.id, emoji); }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: hasReacted ? '#00a884' : '#e9edef',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.15rem'
                }}
              >
                <span>{emoji}</span>
                {count > 0 && <span style={{ fontWeight: 700, fontSize: '0.65rem' }}>{count}</span>}
              </button>
            ))}
          </BubbleReactions>
        )}
        {/* Base UI / Shadcn DropdownMenu for Message Actions */}
        <DropdownMenu open={showMenu} onOpenChange={setShowMenu}>
          <DropdownMenuTrigger
            className={`wa-msg-dropdown-trigger ${showMenu ? 'open' : ''}`}
            showChevron={false}
            title="Message options"
          >
            <svg
              style={{
                width: '12px',
                height: '12px',
                transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                transform: showMenu ? 'rotate(180deg)' : 'rotate(0deg)'
              }}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </DropdownMenuTrigger>

          <DropdownMenuContent align={isOwner ? 'end' : 'start'} side="bottom">
            {/* ── Quick Emoji Reactions Header (Authentic WhatsApp Pill Style) ── */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 8px',
              background: '#111b21',
              borderRadius: '24px',
              marginBottom: '6px',
              width: '100%',
              boxSizing: 'border-box',
              overflow: 'hidden'
            }}>
              {['👍', '❤️', '😂', '😮', '😢', '🙏'].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '1.2rem',
                    cursor: 'pointer',
                    padding: '2px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                    transition: 'transform 0.12s ease',
                    flexShrink: 0
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.28)'}
                  onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                  onClick={(e) => { e.stopPropagation(); onReact && onReact(message.id, emoji); setShowMenu(false); }}
                  title={emoji}
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '1rem',
                  fontWeight: 700,
                  color: '#8696a0',
                  cursor: 'pointer',
                  padding: '2px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  lineHeight: 1,
                  flexShrink: 0
                }}
                title="More reactions"
              >
                +
              </button>
            </div>

            <DropdownMenuSeparator />

            <DropdownMenuGroup>
              {/* 1. Reply */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>}
                onClick={() => onReply && onReply(message)}
              >
                Reply
              </DropdownMenuItem>

              {/* 2. Reply privately */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>}
                onClick={() => onReplyPrivately && onReplyPrivately(message)}
              >
                Reply privately
              </DropdownMenuItem>

              {/* 3. Message Author */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>}
                onClick={() => onDirectMessageUser && onDirectMessageUser(message)}
              >
                Message {message.author ? message.author : 'User'}
              </DropdownMenuItem>

              {/* 4. Copy */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>}
                onClick={handleCopyText}
              >
                Copy
              </DropdownMenuItem>

              {/* 5. Forward */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/></svg>}
                onClick={() => onForward && onForward(message)}
              >
                Forward
              </DropdownMenuItem>

              {/* 6. Ask vitChat AI */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/></svg>}
                onClick={() => onAskvitchatAi && onAskvitchatAi(message)}
              >
                Ask vitChat AI
              </DropdownMenuItem>

              {/* 7. Star */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>}
                onClick={() => onStar && onStar(message.id)}
              >
                {message.isStarred ? 'Unstar' : 'Star'}
              </DropdownMenuItem>

              {/* 8. Select */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>}
                onClick={() => {
                  setShowMenu(false);
                  onSelectMessage && onSelectMessage(message.id);
                }}
              >
                {isSelected ? 'Deselect' : 'Select'}
              </DropdownMenuItem>

              {isOwner && (
                <DropdownMenuItem
                  icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>}
                  onClick={() => { setIsEditing(true); setEditText(message.content || ''); }}
                >
                  Edit
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              {/* 9. Report */}
              <DropdownMenuItem
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4.3v7a2.31 2.31 0 0 1-2.33 2.3H17"/></svg>}
                onClick={() => onReportMessage && onReportMessage(message)}
              >
                Report
              </DropdownMenuItem>

              {/* 10. Delete */}
              <DropdownMenuItem
                variant="destructive"
                icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>}
                onClick={() => { onDelete && onDelete(message.id); }}
              >
                {isOwner ? 'Delete for everyone' : 'Delete for me'}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </Bubble>
    </div>
  );
});

/**
 * ImageZoomModal Component
 * Interactive Modal with Zoom In/Out, Reset, Rotation, Pan/Drag, Keyboard Shortcuts, and File Download.
 */
const ImageZoomModal = memo(function ImageZoomModal({ imageSrc, onClose }) {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [imageError, setImageError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const meta = useMemo(() => (
    imageSrc && typeof imageSrc === 'object'
      ? imageSrc
      : { src: typeof imageSrc === 'string' ? imageSrc : '' }
  ), [imageSrc]);
  const safeSrc = useMemo(() => sanitizeImageSrc(meta.src), [meta.src]);

  // Reset transforms
  const handleReset = useCallback(() => {
    setScale(1);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
  }, []);

  // Zoom handlers
  const handleZoomIn = useCallback(() => {
    setScale(prev => Math.min(prev + 0.25, 4));
  }, []);

  const handleZoomOut = useCallback(() => {
    setScale(prev => {
      const next = Math.max(prev - 0.25, 0.5);
      if (next <= 1) setPosition({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const handleRotate = useCallback(() => {
    setRotation(prev => (prev + 90) % 360);
  }, []);

  // Mouse wheel zoom
  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setScale(prev => {
      const next = Math.min(Math.max(prev + delta, 0.5), 4);
      if (next <= 1) setPosition({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Mouse drag to pan when scale > 1
  const handleMouseDown = useCallback((e) => {
    if (scale <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
  }, [scale, position]);

  const handleMouseMove = useCallback((e) => {
    if (!isDragging || scale <= 1) return;
    setPosition({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  }, [isDragging, scale, dragStart]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Double click zoom toggle
  const handleDoubleClick = useCallback(() => {
    if (scale > 1) {
      handleReset();
    } else {
      setScale(2);
    }
  }, [scale, handleReset]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        handleZoomOut();
      } else if (e.key.toLowerCase() === 'r') {
        handleReset();
      } else if (e.key === 'ArrowLeft') {
        setPosition(p => ({ ...p, x: p.x + 30 }));
      } else if (e.key === 'ArrowRight') {
        setPosition(p => ({ ...p, x: p.x - 30 }));
      } else if (e.key === 'ArrowUp') {
        setPosition(p => ({ ...p, y: p.y + 30 }));
      } else if (e.key === 'ArrowDown') {
        setPosition(p => ({ ...p, y: p.y - 30 }));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, handleZoomIn, handleZoomOut, handleReset]);

  // Download handler
  const handleDownload = useCallback(() => {
    if (!safeSrc) return;
    const a = document.createElement('a');
    a.href = safeSrc;
    a.download = meta.fileName || `image_attachment_${Date.now()}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [meta.fileName, safeSrc]);

  return (
    <div
      className="aurora-modal-overlay animate-fade-in"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.88)',
        backdropFilter: 'blur(10px)',
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none'
      }}
    >
      {/* WhatsApp-style Sender Header */}
      {(meta.author || meta.fileName || meta.timestamp) && (
        <div
          onClick={e => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: '20px',
            left: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '1px',
            maxWidth: '280px',
            padding: '0.4rem 0.75rem',
            borderRadius: '12px',
            background: 'rgba(17, 27, 33, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            color: '#f1f5f9',
            zIndex: 100000
          }}
        >
          <span style={{ fontSize: '0.84rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {meta.author || meta.fileName || 'Photo'}
          </span>
          {(meta.timestamp || meta.isGif) && (
            <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
              {[meta.isGif ? 'GIF' : null, meta.timestamp || null].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      )}

      {/* Top Toolbar */}
      <div
        onClick={e => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          background: 'rgba(17, 27, 33, 0.9)',
          border: '1px solid rgba(255, 255, 255, 0.15)',
          padding: '0.45rem 1rem',
          borderRadius: '30px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
          zIndex: 100000
        }}
      >
        <button
          onClick={handleZoomOut}
          title="Zoom Out (-)"
          aria-label="Zoom Out"
          disabled={scale <= 0.5}
          style={{ background: 'none', border: 'none', color: scale <= 0.5 ? '#555' : '#e9edef', cursor: scale <= 0.5 ? 'not-allowed' : 'pointer', padding: '0 0.3rem', display: 'inline-flex', alignItems: 'center' }}
        >
          <ZoomOut size={16} strokeWidth={1.85} />
        </button>
        <span style={{ color: '#f4f4f5', fontWeight: 700, fontSize: '0.85rem', minWidth: '45px', textAlign: 'center' }}>
          {Math.round(scale * 100)}%
        </span>
        <button
          onClick={handleZoomIn}
          title="Zoom In (+)"
          aria-label="Zoom In"
          disabled={scale >= 4}
          style={{ background: 'none', border: 'none', color: scale >= 4 ? '#555' : '#e9edef', cursor: scale >= 4 ? 'not-allowed' : 'pointer', padding: '0 0.3rem', display: 'inline-flex', alignItems: 'center' }}
        >
          <ZoomIn size={16} strokeWidth={1.85} />
        </button>

        <div style={{ width: '1px', height: '16px', background: 'rgba(255,255,255,0.2)' }} />

        <button
          onClick={handleReset}
          title="Reset View (R)"
          style={{ background: 'none', border: 'none', color: '#e9edef', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', padding: '0 0.3rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
        >
          <RotateCcw size={14} strokeWidth={1.85} /> Reset
        </button>
        <button
          onClick={handleRotate}
          title="Rotate 90°"
          aria-label="Rotate 90 degrees"
          style={{ background: 'none', border: 'none', color: '#e9edef', cursor: 'pointer', padding: '0 0.3rem', display: 'inline-flex', alignItems: 'center' }}
        >
          <RotateCw size={15} strokeWidth={1.85} />
        </button>

        <div style={{ width: '1px', height: '16px', background: 'rgba(255,255,255,0.2)' }} />

        <button
          onClick={handleDownload}
          title="Download Image"
          style={{ background: 'none', border: 'none', color: '#f4f4f5', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
        >
          <Download size={14} strokeWidth={1.85} /> Save
        </button>

        {safeSrc && (
          <a
            href={safeSrc}
            target="_blank"
            rel="noopener noreferrer"
            title="Open Original Image in New Tab"
            style={{ color: '#e9edef', textDecoration: 'none', fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}
          >
            <ExternalLink size={14} strokeWidth={1.85} /> Open
          </a>
        )}

        <div style={{ width: '1px', height: '16px', background: 'rgba(255,255,255,0.2)' }} />

        <button
          onClick={onClose}
          title="Close (Esc)"
          aria-label="Close image preview"
          style={{ background: 'rgba(244,63,94,0.2)', border: 'none', color: '#fb7185', borderRadius: '50%', width: '26px', height: '26px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <X size={14} strokeWidth={2.2} />
        </button>
      </div>

      {/* Main Image Container */}
      <div
        onClick={e => e.stopPropagation()}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        style={{
          width: '92vw',
          height: '82vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
          position: 'relative'
        }}
      >
        {isLoading && !imageError && (
          <div style={{ position: 'absolute', color: '#00a884', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
            <span className="aurora-spinner" style={{ width: '24px', height: '24px' }} />
            Loading preview...
          </div>
        )}

        {imageError ? (
          <div style={{ color: '#fb7185', textAlign: 'center', background: 'rgba(12, 12, 16, 0.94)', padding: '2rem', borderRadius: '16px', border: '1px solid rgba(251,113,133,0.3)' }}>
            <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'center' }}><AlertTriangle size={34} strokeWidth={1.6} /></div>
            <div style={{ fontWeight: 700, fontSize: '1rem' }}>Unable to display image preview</div>
            <div style={{ fontSize: '0.8rem', color: '#8696a0', marginTop: '0.25rem' }}>The image link may be broken or restricted.</div>
          </div>
        ) : (
          safeSrc && (
            <img
              src={safeSrc}
              alt="Preview Zoom"
              onLoad={() => setIsLoading(false)}
              onError={() => { setIsLoading(false); setImageError(true); }}
              style={{
                maxWidth: '90%',
                maxHeight: '90%',
                objectFit: 'contain',
                borderRadius: '8px',
                transform: `translate(${position.x}px, ${position.y}px) scale(${scale}) rotate(${rotation}deg)`,
                transition: isDragging ? 'none' : 'transform 0.15s ease-out',
                boxShadow: '0 20px 60px rgba(0,0,0,0.8)'
              }}
              draggable={false}
            />
          )
        )}
      </div>

      {/* Footer Hints */}
      <div style={{ position: 'absolute', bottom: '15px', color: '#8696a0', fontSize: '0.75rem', display: 'flex', gap: '1.2rem' }}>
        <span>Scroll to Zoom</span>
        <span>•</span>
        <span>Drag to Pan</span>
        <span>•</span>
        <span>Double-click to toggle 2x</span>
        <span>•</span>
        <span>Press ESC to close</span>
      </div>
    </div>
  );
});

/**
 * ReportMessageModal — multi-step report flow
 */
function ReportMessageModal({ message, currentUser, onClose, onSubmit }) {
  const REASONS = [
    'Spam or Promotional Content',
    'Harassment or Bullying',
    'Hate Speech or Discrimination',
    'Misinformation or False Information',
    'Inappropriate Content / NSFW',
    'Scam or Fraud',
    'Other'
  ];
  const [step, setStep] = useState(1);
  const [selectedReason, setSelectedReason] = useState('');
  const [details, setDetails] = useState('');

  if (!message) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(8px)' }} onClick={onClose}>
      <div style={{ background: 'rgba(14,14,18,0.95)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '16px', width: '400px', maxWidth: '94vw', padding: '1.5rem', boxShadow: '0 20px 60px rgba(0,0,0,0.78)', color: '#f4f4f5' }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '1rem', color: '#fb7185' }}>
            <ThumbsDown size={16} strokeWidth={1.85} /> Report Message
          </div>
          <button onClick={onClose} aria-label="Close report modal" style={{ background: 'none', border: 'none', color: '#a1a1aa', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><X size={16} strokeWidth={2} /></button>
        </div>

        {step === 1 && (
          <>
            <p style={{ fontSize: '0.84rem', color: '#8696a0', margin: '0 0 0.85rem 0' }}>
              Reporting message from <strong style={{ color: '#e9edef' }}>{message.author}</strong>. Select a reason:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '1rem' }}>
              {REASONS.map(r => (
                <label key={r} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.6rem 0.75rem', background: selectedReason === r ? 'rgba(0,168,132,0.12)' : '#182229', border: `1px solid ${selectedReason === r ? '#00a884' : 'rgba(255,255,255,0.08)'}`, borderRadius: '8px', cursor: 'pointer', fontSize: '0.84rem', color: '#e9edef', transition: 'all 0.15s' }}>
                  <input type="radio" name="report_reason" value={r} checked={selectedReason === r} onChange={() => setSelectedReason(r)} style={{ accentColor: '#00a884' }} />
                  {r}
                </label>
              ))}
            </div>
            <button
              onClick={() => { if (selectedReason) setStep(2); }}
              disabled={!selectedReason}
              style={{ width: '100%', padding: '0.65rem', background: selectedReason ? '#00a884' : '#2a3942', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 700, cursor: selectedReason ? 'pointer' : 'not-allowed', fontSize: '0.875rem', transition: 'background 0.15s' }}
            >
              Next →
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <p style={{ fontSize: '0.84rem', color: '#8696a0', margin: '0 0 0.65rem 0' }}>Reason: <strong style={{ color: '#00a884' }}>{selectedReason}</strong></p>
            <textarea
              value={details}
              onChange={e => setDetails(e.target.value)}
              placeholder="Add more details (optional)..."
              style={{ width: '100%', minHeight: '90px', background: '#182229', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#e9edef', fontSize: '0.84rem', padding: '0.65rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.85rem' }}>
              <button onClick={() => setStep(1)} style={{ flex: 1, padding: '0.6rem', background: '#182229', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', color: '#e9edef', cursor: 'pointer', fontWeight: 600 }}>← Back</button>
              <button
                onClick={() => { setStep(3); onSubmit(selectedReason, details); }}
                style={{ flex: 2, padding: '0.6rem', background: '#fb7185', border: 'none', borderRadius: '10px', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
              >
                Submit Report
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{ marginBottom: '0.6rem', display: 'flex', justifyContent: 'center', color: '#10b981' }}><CheckCircle2 size={36} strokeWidth={1.6} /></div>
            <h3 style={{ color: '#f4f4f5', margin: '0 0 0.5rem 0', fontWeight: 800 }}>Report Submitted!</h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.84rem', lineHeight: 1.5 }}>Our moderators will review this within 24 hours. Thank you for keeping the community safe.</p>
            <button onClick={onClose} className="btn-primary" style={{ marginTop: '1rem', padding: '0.6rem 1.5rem', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>Close</button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * StudentChatSection Component
 * WhatsApp Web Style Community Chat.
 */
const StudentChatSection = memo(function StudentChatSection({ user, onRequireAuth, onBackToApp, onLogout }) {
  const { theme } = useTheme();
  const isLightChat = theme === 'light';
  const isFaculty = useMemo(() => isFacultyOrOfficial(user), [user]);
  const { showToast } = useToast();
  const { confirm: confirmDialog } = useConfirm();
  const guestClientId = useMemo(() => getGuestClientId(), []);
  const [wsState, setWsState] = useState(() => wsClient.getSnapshot());

  const [activeChannel, setActiveChannel] = useState('general');
  const [showMobileChat, setShowMobileChat] = useState(true);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState(null);
  const [forwardModalMsg, setForwardModalMsg] = useState(null);
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem('ds_community_messages_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Clean out legacy preseeded mock message IDs ('1', '2', '3', '4')
          return parsed.filter(m => m.id !== '1' && m.id !== '2' && m.id !== '3' && m.id !== '4');
        }
      }
    } catch (e) {}
    return [];
  });

  const [deletedForMeIds, setDeletedForMeIds] = useState(() => {
    try {
      const saved = localStorage.getItem('ds_deleted_for_me_ids');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [onlineStats, setOnlineStats] = useState({ onlineCount: 0, totalMembers: 0 });

  useEffect(() => {
    let cancelled = false;
    const fetchStats = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const token = localStorage.getItem('ds_ai_token');
      const ch = encodeURIComponent(activeChannel || 'general');
      fetch(`/api/chat/online-users?channel=${ch}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      })
        .then(res => res.json())
        .then(data => {
          if (!cancelled && data && data.success) {
            setOnlineStats({
              onlineCount: Number.isFinite(Number(data.onlineCount)) ? Math.max(0, Number(data.onlineCount)) : 0,
              totalMembers: Number.isFinite(Number(data.totalMembers)) ? Math.max(1, Number(data.totalMembers)) : 1
            });
          }
        })
        .catch(() => {});
    };
    fetchStats();
    const interval = setInterval(fetchStats, 20000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) fetchStats();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      cancelled = true;
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [user, activeChannel]);

  const [chatSearch, setChatSearch] = useState('');
  const [debouncedChatSearch, setDebouncedChatSearch] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [selectedAttachment, setSelectedAttachment] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [previewImageModal, setPreviewImageModal] = useState(null);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [replyingToMessage, setReplyingToMessage] = useState(null);
  const [showPollModal, setShowPollModal] = useState(false);
  const [activeVoterDrawerPoll, setActiveVoterDrawerPoll] = useState(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpt1, setPollOpt1] = useState('');
  const [pollOpt2, setPollOpt2] = useState('');

  // Interactive Popup States for WhatsApp Buttons
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showChannelInfoModal, setShowChannelInfoModal] = useState(false);
  const [inHeaderSearch, setInHeaderSearch] = useState(false);
  const [chatWallpaper, setChatWallpaper] = useState(readStoredChatWallpaper);
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false);
  const wallpaperPickerRef = useRef(null);

  const wallpaperStyle = useMemo(
    () => getChatWallpaperStyle(chatWallpaper, isLightChat),
    [chatWallpaper, isLightChat]
  );

  useEffect(() => {
    if (!showWallpaperPicker) return;
    const handleOutside = (e) => {
      if (wallpaperPickerRef.current && !wallpaperPickerRef.current.contains(e.target)) {
        setShowWallpaperPicker(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showWallpaperPicker]);

  const handleSelectWallpaper = useCallback((id) => {
    setChatWallpaper(id);
    try {
      localStorage.setItem(CHAT_WALLPAPER_KEY, id);
    } catch {
      /* ignore storage error */
    }
    setShowWallpaperPicker(false);
  }, []);

  // States for Context Menu Actions (vitChat AI, Report, Select)
  const [vitchatAiModalMessage, setvitchatAiModalMessage] = useState(null);
  const [vitchatAiAnalysis, setvitchatAiAnalysis] = useState(null);
  const [isVitchatAiLoading, setIsVitchatAiLoading] = useState(false);
  const [reportModalMessage, setReportModalMessage] = useState(null);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState([]);
  const [sidebarTab, setSidebarTab] = useState('channels'); // 'channels' or 'dms'

  const [dmToast, setDmToast] = useState(null);
  const [dmChannels, setDmChannels] = useState([]);
  const [chatRequests, setChatRequests] = useState({ incoming: [], outgoing: [] });
  const [showNewDmModal, setShowNewDmModal] = useState(false);
  const [searchRegNo, setSearchRegNo] = useState('');
  const [searchedStudent, setSearchedStudent] = useState(null);
  const [isSearchingStudent, setIsSearchingStudent] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [dmInitialMessage, setDmInitialMessage] = useState('');
  const [isSendingDmRequest, setIsSendingDmRequest] = useState(false);
  const [showRequestsDrawer, setShowRequestsDrawer] = useState(false);

  // Admin-only Community Moderation, Watcher AI, Shadow Ban Notice & User Titles States
  const isAdmin = Boolean(user && !user.isGuest && user.role === 'admin');
  const [showAdminModModal, setShowAdminModModal] = useState(false);
  const [adminModTab, setAdminModTab] = useState('moderation'); // 'moderation' | 'titles'
  const [confirmClearScope, setConfirmClearScope] = useState(null); // null | 'channel' | 'all'
  const [watcherStatus, setWatcherStatus] = useState(null);
  const [isLoadingWatcher, setIsLoadingWatcher] = useState(false);
  const [isClearingChats, setIsClearingChats] = useState(false);
  const [banUserInput, setBanUserInput] = useState('');
  const [banDurationInput, setBanDurationInput] = useState('60');
  const [banReasonInput, setBanReasonInput] = useState('Spamming / formatted profanity');
  const [isSubmittingBan, setIsSubmittingBan] = useState(false);
  const [shadowBanNotice, setShadowBanNotice] = useState(null);
  const [userTitlesMap, setUserTitlesMap] = useState({});
  const [titledUsers, setTitledUsers] = useState([]);
  const [titleSearchQuery, setTitleSearchQuery] = useState('');
  const [titleSearchResults, setTitleSearchResults] = useState([]);
  const [titleTargetInput, setTitleTargetInput] = useState('');
  const [titleTextInput, setTitleTextInput] = useState('');
  const [titleColorInput, setTitleColorInput] = useState('#f59e0b');
  const [isSavingTitle, setIsSavingTitle] = useState(false);

  // WhatsApp-style notification and sound preferences
  const [pushPermState, setPushPermState] = useState(() => typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied');
  const [isChatMuted, setIsChatMuted] = useState(() => soundEffects.getIsMuted());

  const handleEnablePushNotifications = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setPushPermState(perm);
        if (perm === 'granted') {
          soundEffects.playMessageChime();
          showToast('Desktop notifications enabled.', 'success');
        } else {
          showToast('Notifications blocked in browser settings.', 'error');
        }
      } catch (e) {}
    }
  };

  const handleToggleSoundMute = () => {
    const nextMuted = soundEffects.toggleMute();
    setIsChatMuted(nextMuted);
    if (!nextMuted) {
      soundEffects.playMessageChime();
      showToast('App sounds unmuted.', 'info');
    } else {
      showToast('App sounds muted.', 'info');
    }
  };

  const [mutedChannels, setMutedChannels] = useState(() => {
    try {
      const stored = localStorage.getItem('vit_muted_channels');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });

  const handleToggleMuteChannel = (channelId) => {
    if (!channelId) return;
    const isCurrentlyMuted = mutedChannels.includes(channelId);
    let updated;
    if (isCurrentlyMuted) {
      updated = mutedChannels.filter(id => id !== channelId);
      showToast('Unmuted notifications for this chat.', 'success');
    } else {
      updated = [...mutedChannels, channelId];
      showToast('Muted notifications for this chat.', 'info');
    }
    setMutedChannels(updated);
    try {
      localStorage.setItem('vit_muted_channels', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('channel-mute-toggled', { detail: { channelId, isMuted: !isCurrentlyMuted } }));
    } catch (e) {}
  };

  const ALL_BATCH_CHANNELS = useMemo(() => [
    { id: 'batch-2023', label: '23-batch-lounge', iconKey: 'graduation', name: '23 Batch Lounge', desc: 'Exclusive community channel for 2023 Batch students', batchYear: '23', isPublic: false, isBatch: true },
    { id: 'batch-2024', label: '24-batch-lounge', iconKey: 'graduation', name: '24 Batch Lounge', desc: 'Exclusive community channel for 2024 Batch students', batchYear: '24', isPublic: false, isBatch: true },
    { id: 'batch-2025', label: '25-batch-lounge', iconKey: 'graduation', name: '25 Batch Lounge', desc: 'Exclusive community channel for 2025 Batch students', batchYear: '25', isPublic: false, isBatch: true },
    { id: 'batch-2026', label: '26-batch-lounge', iconKey: 'graduation', name: '26 Batch Lounge', desc: 'Exclusive community channel for 2026 Batch students', batchYear: '26', isPublic: false, isBatch: true }
  ], []);

  const userBatchYear = useMemo(() => getUserBatchYear(user), [user]);

  const CHANNELS = useMemo(() => {
    const baseChannels = [
      { id: 'general', label: 'general', iconKey: 'chat', name: 'General Campus', desc: 'General campus discussion & updates', isPublic: true },
      ...dmChannels,
      { id: 'pyq-doubts', label: 'pyq-doubt-solver', iconKey: 'file', name: 'PYQ Doubts', desc: 'Past year paper solutions & doubts', isPublic: false },
      { id: 'exam-prep', label: 'exam-prep-groups', iconKey: 'book', name: 'Exam Prep', desc: 'Study circles & CAT/TEE prep', isPublic: false },
      { id: 'buy-sell', label: 'campus-buy-sell', iconKey: 'shop', name: 'Buy & Sell', desc: 'Textbooks, bicycles & hostel gear', isPublic: false },
      { id: 'placements', label: 'placements-internships', iconKey: 'briefcase', name: 'Placements', desc: 'OA questions & placement prep', isPublic: false },
      { id: 'lost-found', label: 'lost-and-found', iconKey: 'search', name: 'Lost & Found', desc: 'Campus lost & found items', isPublic: false }
    ];

    if (!user || user.isGuest) {
      return [...baseChannels, ...ALL_BATCH_CHANNELS];
    }

    if (user.role === 'admin' || user.role === 'Faculty' || user.role === 'Teacher') {
      return [...baseChannels, ...ALL_BATCH_CHANNELS];
    }

    if (userBatchYear) {
      const matchBatch = ALL_BATCH_CHANNELS.find(b => b.batchYear === userBatchYear) || {
        id: `batch-20${userBatchYear}`,
        label: `${userBatchYear}-batch-lounge`,
        iconKey: 'graduation',
        name: `${userBatchYear} Batch Lounge`,
        desc: `Exclusive community channel for 20${userBatchYear} Batch students`,
        batchYear: userBatchYear,
        isPublic: false,
        isBatch: true
      };
      return [...baseChannels, matchBatch];
    }

    return [...baseChannels, ...ALL_BATCH_CHANNELS];
  }, [user, userBatchYear, ALL_BATCH_CHANNELS, dmChannels]);

  const activeChannelObj = CHANNELS.find(c => c.id === activeChannel) || CHANNELS[0];
  const isGuestUser = !user || user.isGuest;
  const isChannelLockedForGuest = isGuestUser && activeChannel !== 'general' && !activeChannelObj.isPublic;

  const fetchWatcherStatus = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingWatcher(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/admin/watcher/status?limit=30', {
        headers: {
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (data.success) {
        setWatcherStatus(data);
      } else {
        showToast(data.error || 'Failed to load Watcher AI status.', 'error');
      }
    } catch (err) {
      showToast('Failed to fetch Community Watcher status.', 'error');
    } finally {
      setIsLoadingWatcher(false);
    }
  }, [isAdmin, showToast]);

  const fetchChatTitles = useCallback(async () => {
    try {
      const token = localStorage.getItem('ds_ai_token');
      if (!token) return;
      const res = await fetch('/api/chat/titles', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.titles) {
        setUserTitlesMap(data.titles);
      }
    } catch { /* non-fatal */ }
  }, []);

  const fetchAdminTitles = useCallback(async (query = '') => {
    if (!isAdmin) return;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const qs = query && query.trim().length >= 2 ? `?q=${encodeURIComponent(query.trim())}` : '';
      const res = await fetch(`/api/admin/titles${qs}`, {
        headers: {
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (data.success) {
        setTitledUsers(Array.isArray(data.titledUsers) ? data.titledUsers : []);
        if (qs) {
          setTitleSearchResults(Array.isArray(data.searchResults) ? data.searchResults : []);
        } else {
          setTitleSearchResults([]);
        }
      }
    } catch { /* non-fatal */ }
  }, [isAdmin]);

  // Load live user custom titles & current user's shadow-ban status on mount
  useEffect(() => {
    if (!user || user.isGuest) return;
    fetchChatTitles();
    const token = localStorage.getItem('ds_ai_token');
    if (token && user.role !== 'admin') {
      fetch('/api/chat/my-status', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(r => r.json())
        .then(data => {
          if (data?.success) {
            setShadowBanNotice(data.shadowBanNotice || null);
          }
        })
        .catch(() => {});
    }
  }, [user, fetchChatTitles]);

  const openAdminModPanel = useCallback((initialTab = 'moderation') => {
    if (!isAdmin) return;
    setShowHeaderMenu(false);
    setAdminModTab(initialTab);
    setConfirmClearScope(null);
    setShowAdminModModal(true);
    fetchWatcherStatus();
    fetchAdminTitles('');
  }, [isAdmin, fetchWatcherStatus, fetchAdminTitles]);

  const handleAdminClearChats = useCallback(async (scope = 'all', { skipDialog = false } = {}) => {
    if (!isAdmin) return;
    const isChannelScope = scope === 'channel';
    const label = activeChannelObj.id.startsWith('dm_') ? activeChannelObj.name : `#${activeChannelObj.label}`;
    if (!skipDialog) {
      const ok = await confirmDialog({
        title: isChannelScope ? `Clear ${label} (Admin)` : 'Clear ALL Community Chats (Admin)',
        message: isChannelScope
          ? `Permanently delete all messages in ${label} from MongoDB, Redis, and all connected clients?`
          : 'Permanently delete ALL chat messages across every channel from MongoDB, Redis, and all connected clients?',
        confirmLabel: isChannelScope ? `Clear ${label}` : 'Clear All Chats',
        variant: 'danger'
      });
      if (!ok) return;
    }

    setIsClearingChats(true);
    setConfirmClearScope(null);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const url = isChannelScope
        ? `/api/chat/messages/clear?channel=${encodeURIComponent(activeChannel)}`
        : '/api/chat/messages/clear';
      const res = await fetch(url, {
        method: 'DELETE',
        headers: {
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (data.success) {
        try { localStorage.removeItem('ds_community_messages_v2'); } catch {}
        if (isChannelScope) {
          setMessages(prev => prev.filter(m => m.channel !== activeChannel));
        } else {
          setMessages([]);
        }
        setShowHeaderMenu(false);
        showToast(
          `Cleared! MongoDB: ${data.mongoDeleted ?? 0}, Redis keys: ${data.redisDeleted ?? 0}.`,
          'success'
        );
      } else {
        showToast(data.error || 'Failed to clear chats.', 'error');
      }
    } catch (err) {
      showToast('Network error while clearing chats.', 'error');
    } finally {
      setIsClearingChats(false);
    }
  }, [isAdmin, activeChannel, activeChannelObj, confirmDialog, showToast]);

  const handleAdminGrantTitle = useCallback(async (e) => {
    e.preventDefault();
    if (!isAdmin || !titleTargetInput.trim() || !titleTextInput.trim()) return;
    setIsSavingTitle(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/admin/titles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          identifier: titleTargetInput.trim(),
          title: titleTextInput.trim(),
          color: titleColorInput
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Title granted!', 'success');
        setTitleTargetInput('');
        setTitleTextInput('');
        fetchAdminTitles(titleSearchQuery);
        fetchChatTitles();
      } else {
        showToast(data.error || 'Failed to grant title.', 'error');
      }
    } catch {
      showToast('Error granting user title.', 'error');
    } finally {
      setIsSavingTitle(false);
    }
  }, [isAdmin, titleTargetInput, titleTextInput, titleColorInput, titleSearchQuery, showToast, fetchAdminTitles, fetchChatTitles]);

  const handleAdminRemoveTitle = useCallback(async (identifier) => {
    if (!isAdmin || !identifier) return;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/admin/titles?identifier=${encodeURIComponent(identifier)}`, {
        method: 'DELETE',
        headers: {
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Title removed.', 'success');
        fetchAdminTitles(titleSearchQuery);
        fetchChatTitles();
      } else {
        showToast(data.error || 'Failed to remove title.', 'error');
      }
    } catch {
      showToast('Error removing user title.', 'error');
    }
  }, [isAdmin, titleSearchQuery, showToast, fetchAdminTitles, fetchChatTitles]);

  const handleAdminManualShadowBan = useCallback(async (e) => {
    e.preventDefault();
    if (!isAdmin || !banUserInput.trim()) return;
    setIsSubmittingBan(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/admin/watcher/shadow-ban', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          userId: banUserInput.trim(),
          durationMinutes: Number(banDurationInput) || 60,
          reason: banReasonInput.trim() || 'Manual shadow ban by admin'
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Shadow-banned "${banUserInput.trim()}" for ${Number(banDurationInput) || 60} mins.`, 'success');
        setBanUserInput('');
        fetchWatcherStatus();
      } else {
        showToast(data.error || 'Failed to shadow ban user.', 'error');
      }
    } catch (err) {
      showToast('Error applying shadow ban.', 'error');
    } finally {
      setIsSubmittingBan(false);
    }
  }, [isAdmin, banUserInput, banDurationInput, banReasonInput, showToast, fetchWatcherStatus]);

  const handleAdminUnban = useCallback(async (targetUserId) => {
    if (!isAdmin || !targetUserId) return;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/admin/watcher/unban', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-fingerprint': getSynchronousHardwareDeviceId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ userId: targetUserId })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Shadow ban lifted for ${targetUserId}.`, 'success');
        fetchWatcherStatus();
      } else {
        showToast(data.error || 'Failed to lift shadow ban.', 'error');
      }
    } catch (err) {
      showToast('Error lifting shadow ban.', 'error');
    }
  }, [isAdmin, showToast, fetchWatcherStatus]);

  const fetchChatRequests = useCallback(async () => {
    if (!user || user.isGuest) return;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/chat/requests', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setChatRequests({ incoming: data.incoming || [], outgoing: data.outgoing || [] });
      }
    } catch (err) {
      console.error('Failed to fetch chat requests:', err);
    }
  }, [user]);

  const fetchDmChannels = useCallback(async () => {
    if (!user || user.isGuest) return;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/chat/dm-channels', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.channels) {
        setDmChannels(data.channels);
      }
    } catch (err) {
      console.error('Failed to fetch DM channels:', err);
    }
  }, [user]);

  useEffect(() => {
    fetchDmChannels();
    fetchChatRequests();
    const interval = setInterval(() => {
      fetchChatRequests();
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchDmChannels, fetchChatRequests]);

  const handleSearchStudent = async (reg) => {
    const cleanReg = (reg || '').trim();
    if (!cleanReg) {
      setSearchedStudent(null);
      setSearchError('');
      return;
    }
    setIsSearchingStudent(true);
    setSearchError('');
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/users/lookup-by-regno?regNo=${encodeURIComponent(cleanReg)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.user) {
        setSearchedStudent(data.user);
        setSearchError('');
      } else {
        setSearchedStudent(null);
        setSearchError(data.error || `User with registration number "${cleanReg.toUpperCase()}" is not a user of our app now.`);
      }
    } catch (err) {
      setSearchedStudent(null);
      setSearchError('Unable to verify student. Please check your connection and try again.');
    } finally {
      setIsSearchingStudent(false);
    }
  };

  const handleSendChatRequest = async () => {
    if (!searchedStudent) return;
    setIsSendingDmRequest(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/chat/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          toRegNo: searchedStudent.regNo,
          initialMessage: dmInitialMessage
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || `Chat request sent to ${searchedStudent.name}.`, 'success');
        setShowNewDmModal(false);
        setSearchRegNo('');
        setSearchedStudent(null);
        setDmInitialMessage('');
        fetchChatRequests();
        fetchDmChannels();
      } else {
        showToast(data.error || 'Failed to send chat request', 'error');
      }
    } catch (err) {
      showToast('Network error sending chat request', 'error');
    } finally {
      setIsSendingDmRequest(false);
    }
  };

  const handleRespondChatRequest = async (reqId, action) => {
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/chat/requests/${reqId}/respond`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Chat request ${action === 'accept' ? 'accepted' : 'declined'}.`, action === 'accept' ? 'success' : 'info');
        fetchChatRequests();
        fetchDmChannels();
        if (action === 'accept' && data.request && data.request.channelId) {
          setActiveChannel(data.request.channelId);
          setSidebarTab('dms');
          setShowRequestsDrawer(false);
        }
      } else {
        showToast(data.error || 'Failed to process response', 'error');
      }
    } catch (err) {
      showToast('Network error responding to request', 'error');
    }
  };

  const handleReplyPrivately = useCallback(async (msg) => {
    if (!user || user.isGuest) {
      if (onRequireAuth) onRequireAuth();
      else showToast('Please log in to send private messages.', 'error');
      return;
    }
    const myReg = (user.regNo || user.registrationNumber || user.email?.split('@')[0] || '').toUpperCase();
    if (!myReg) {
      showToast('Please update your Registration Number in your profile.', 'error');
      return;
    }

    const theirIdentifier = msg.authorRegNo || msg.authorId || msg.author;
    if (theirIdentifier === 'vitchat_ai_bot' || msg.isAi) {
      showToast('To chat with vitChat AI, tag @ai (or /ai) in any channel.', 'info');
      return;
    }

    let student = null;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/users/lookup-by-regno?regNo=${encodeURIComponent(theirIdentifier)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.user) {
        student = data.user;
      }
    } catch (e) {}

    if (student) {
      const expectedChannelId = `dm_${[myReg.toLowerCase(), student.regNo.toLowerCase()].sort().join('_')}`;
      const existingChannel = dmChannels.find(c => c.id === expectedChannelId);
      if (existingChannel) {
        setSidebarTab('dms');
        setActiveChannel(expectedChannelId);
        setReplyingToMessage(msg);
        return;
      }

      setSearchRegNo(student.regNo);
      setSearchedStudent(student);
      setDmInitialMessage(msg.content ? `Replying to: "${msg.content.slice(0, 100)}..."` : 'Hi!');
      setShowNewDmModal(true);
    } else {
      setSearchRegNo(theirIdentifier);
      setDmInitialMessage(msg.content ? `Replying to: "${msg.content.slice(0, 100)}..."` : 'Hi!');
      setShowNewDmModal(true);
    }
  }, [user, dmChannels, onRequireAuth, showToast]);

  const handleDirectMessageUser = useCallback(async (msg) => {
    if (!user || user.isGuest) {
      if (onRequireAuth) onRequireAuth();
      else showToast('Please log in to send private messages.', 'error');
      return;
    }
    const myReg = (user.regNo || user.registrationNumber || user.email?.split('@')[0] || '').toUpperCase();
    if (!myReg) {
      showToast('Please update your Registration Number in your profile.', 'error');
      return;
    }

    const theirIdentifier = msg.authorRegNo || msg.authorId || msg.author;
    if (theirIdentifier === 'vitchat_ai_bot' || msg.isAi) {
      showToast('To chat with vitChat AI, tag @ai (or /ai) in any channel.', 'info');
      return;
    }

    let student = null;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/users/lookup-by-regno?regNo=${encodeURIComponent(theirIdentifier)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.user) {
        student = data.user;
      }
    } catch (e) {}

    if (student) {
      const expectedChannelId = `dm_${[myReg.toLowerCase(), student.regNo.toLowerCase()].sort().join('_')}`;
      const existingChannel = dmChannels.find(c => c.id === expectedChannelId);
      if (existingChannel) {
        setSidebarTab('dms');
        setActiveChannel(expectedChannelId);
        return;
      }

      setSearchRegNo(student.regNo);
      setSearchedStudent(student);
      setDmInitialMessage('Hi, let\'s connect on vitLife!');
      setShowNewDmModal(true);
    } else {
      setSearchRegNo(theirIdentifier);
      setDmInitialMessage('Hi, let\'s connect on vitLife!');
      setShowNewDmModal(true);
    }
  }, [user, dmChannels, onRequireAuth, showToast]);

  const handleAskvitchatAi = useCallback(async (msg) => {
    if (!msg) return;
    const token = localStorage.getItem('ds_ai_token');
    if (!token) {
      if (showToast) showToast('Please sign in to use vitChat AI.', 'warning');
      if (onRequireAuth) onRequireAuth();
      return;
    }
    if (showToast) showToast('vitChat AI is thinking and replying in chat...', 'info');
    try {
      const res = await fetch('/api/chat/ask-ai-in-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          messageId: msg.id,
          channel: activeChannel,
          prompt: msg.content || 'React to this message'
        })
      });
      if (res.status === 401) {
        if (showToast) showToast('Please sign in to use vitChat AI.', 'warning');
        if (onRequireAuth) onRequireAuth();
      }
    } catch (err) {
      console.error('vitChat AI ask error:', err);
    }
  }, [activeChannel, showToast, onRequireAuth]);

  const handleReportMessage = useCallback((msg) => {
    setReportModalMessage(msg);
  }, []);

  const handleSelectMessage = useCallback((msgId) => {
    setIsSelectionMode(true);
    setSelectedMsgIds(prev => prev.includes(msgId) ? prev.filter(id => id !== msgId) : [...prev, msgId]);
  }, []);

  const handleExitSelectionMode = useCallback(() => {
    setIsSelectionMode(false);
    setSelectedMsgIds([]);
  }, []);

  const handleSelectAll = useCallback(() => {
    const visibleIds = (Array.isArray(messages) ? messages : [])
      .filter(m => m && m.channel === activeChannel)
      .map(m => m.id);
    if (selectedMsgIds.length === visibleIds.length && visibleIds.length > 0) {
      setSelectedMsgIds([]);
    } else {
      setSelectedMsgIds(visibleIds);
    }
  }, [messages, activeChannel, selectedMsgIds.length]);

  const handleBulkCopy = useCallback(() => {
    if (selectedMsgIds.length === 0) return;
    const selectedMsgs = messages.filter(m => selectedMsgIds.includes(m.id));
    const text = selectedMsgs.map(m => {
      const textContent = m.content || (m.poll ? `[Poll: ${m.poll.question}]` : m.attachment ? '[Image Attachment]' : '[Voice Note]');
      return `[${m.author} - ${m.timestamp}]: ${textContent}`;
    }).join('\n');
    navigator.clipboard.writeText(text);
    showToast(`${selectedMsgIds.length} message(s) copied.`, 'success');
  }, [messages, selectedMsgIds, showToast]);

  const handleBulkForward = useCallback(() => {
    if (selectedMsgIds.length === 0) return;
    const selectedMsgs = messages.filter(m => selectedMsgIds.includes(m.id));
    if (selectedMsgs.length > 0) {
      setForwardModalMsg({ _bulk: true, _msgs: selectedMsgs, author: 'Selected Messages', content: `${selectedMsgs.length} messages` });
    }
  }, [messages, selectedMsgIds]);

  // Delete Message Handler (Delete for everyone if author/admin, Delete for me if recipient)
  const handleDeleteMessage = useCallback((messageId) => {
    const targetMsg = messages.find(m => m && (m.id === messageId || m.tempId === messageId));
    const isMsgOwner = Boolean(
      user?.role === 'admin' ||
      isMessageOwner(targetMsg, user)
    );

    const idsToDelete = [messageId];
    if (targetMsg?.id) idsToDelete.push(targetMsg.id);
    if (targetMsg?.tempId) idsToDelete.push(targetMsg.tempId);

    if (isMsgOwner) {
      // Deleting OUR message completely for everyone
      setMessages(prev => prev.filter(m => !idsToDelete.includes(m.id) && !idsToDelete.includes(m.tempId)));
      showToast('Message deleted for everyone', 'info');

      // Send WS real-time deletion stanza to all connected users
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'delete_message',
          channel: activeChannel,
          id: targetMsg?.id || messageId
        }));
      }

      const token = localStorage.getItem('ds_ai_token');
      const targetId = targetMsg?.id || messageId;
      fetch(`/api/chat/messages/${targetId}?channel=${encodeURIComponent(activeChannel)}`, {
        method: 'DELETE',
        headers: {
          'x-guest-user-id': guestClientId,
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      }).catch(err => console.error('Delete sync failed:', err));
    } else {
      // Deleting OTHER user's message ONLY from my view
      setDeletedForMeIds(prev => {
        const next = Array.from(new Set([...prev, ...idsToDelete]));
        try { localStorage.setItem('ds_deleted_for_me_ids', JSON.stringify(next)); } catch (e) {}
        return next;
      });
      setMessages(prev => prev.filter(m => !idsToDelete.includes(m.id) && !idsToDelete.includes(m.tempId)));
      showToast('Message deleted for you', 'info');
    }
  }, [messages, user, showToast, activeChannel, guestClientId]);

  const handleBulkDelete = useCallback(() => {
    if (selectedMsgIds.length === 0) return;
    const count = selectedMsgIds.length;
    selectedMsgIds.forEach(id => {
      handleDeleteMessage(id);
    });
    showToast(`${count} message(s) deleted`, 'info');
    handleExitSelectionMode();
  }, [selectedMsgIds, handleDeleteMessage, handleExitSelectionMode, showToast]);



  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const chatScrollRef = useRef(null);

  // Sync messages to localStorage whenever modified
  useEffect(() => {
    try {
      localStorage.setItem('ds_community_messages_v2', JSON.stringify(messages));
    } catch (e) {}
  }, [messages]);

  // Peer Typing Engine State, Refs, and Helpers
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [typingPeerName, setTypingPeerName] = useState('Rahul Sharma');
  const peerTypingTimerRef = useRef(null);
  const lastPeerTypingTimeRef = useRef(0);

  const cancelPeerTyping = useCallback(() => {
    if (peerTypingTimerRef.current) {
      clearTimeout(peerTypingTimerRef.current);
      peerTypingTimerRef.current = null;
    }
    setIsPeerTyping(false);
  }, []);

  const triggerPeerTyping = useCallback((peerName) => {
    if (!peerName) return;
    setTypingPeerName(peerName);
    setIsPeerTyping(true);
    lastPeerTypingTimeRef.current = Date.now();

    if (peerTypingTimerRef.current) {
      clearTimeout(peerTypingTimerRef.current);
    }
    peerTypingTimerRef.current = setTimeout(() => {
      setIsPeerTyping(false);
      peerTypingTimerRef.current = null;
    }, 3500);
  }, []);

  // --- PUSHER REAL-TIME ENGINE ---
  // Replaces the broken WebSocket. Works on Vercel serverless + localhost.
  // Pusher delivers events instantly to ALL connected browser tabs.
  const wsRef = useRef(null); // kept for local-dev WS typing stanza only
  const wsReconnectTimerRef = useRef(null);
  const wsReconnectAttemptsRef = useRef(0);
  const pusherRef = useRef(null);

  useEffect(() => {
    // Pusher public key loaded from env (VITE_ prefix exposes it to the browser)
    const pusherKey = import.meta.env.VITE_PUSHER_KEY || 'ad35a515130550297260';
    const pusherCluster = import.meta.env.VITE_PUSHER_CLUSTER || 'ap2';
    const token = localStorage.getItem('ds_ai_token');
    const safeChannelName = getPusherChannelName(activeChannel);

    // Guests cannot subscribe to private DM, batch, or personal notification channels
    if (safeChannelName.startsWith('private-') && !token) {
      return undefined;
    }

    const pusher = new Pusher(pusherKey, {
      cluster: pusherCluster,
      forceTLS: true,
      channelAuthorization: buildPusherAuthConfig(token)
    });
    pusherRef.current = pusher;

    // Subscribe to this channel's Pusher channel (private-chat-* for restricted channels)
    const pusherChannel = pusher.subscribe(safeChannelName);

    // New message from another user
    pusherChannel.bind('new_message', async (data) => {
      if (!data || !data.message) return;
      const msgAuthor = data.message.author || data.message.authorName;
      if (msgAuthor && msgAuthor !== getSafeAuthorName(user)) {
        cancelPeerTyping();
      }
      const rawContent = await decryptText(data.message.content);
      const tsFormatted = data.message.timestamp
        ? (data.message.timestamp.includes('T') ? new Date(data.message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : data.message.timestamp)
        : 'Just now';
      const serverMsg = { ...data.message, content: rawContent, timestamp: tsFormatted, rawTimestamp: data.message.rawTimestamp || data.message.timestamp, status: 'sent' };
      setMessages(prev => {
        const exists = prev.some(m => m.id === serverMsg.id || (serverMsg.tempId && m.tempId === serverMsg.tempId));
        if (exists) return prev.map(m => (m.id === serverMsg.id || (serverMsg.tempId && m.tempId === serverMsg.tempId)) ? serverMsg : m);
        return [...prev, serverMsg];
      });
    });

    // Message deleted for everyone
    pusherChannel.bind('delete_message', (data) => {
      if (data && data.id) {
        setMessages(prev => prev.filter(m => m.id !== data.id));
      }
    });

    // Admin cleared chat history in real time
    pusherChannel.bind('clear_all_messages', (data) => {
      try { localStorage.removeItem('ds_community_messages_v2'); } catch {}
      if (data?.scope === 'all') {
        setMessages([]);
      } else if (data?.channel) {
        setMessages(prev => prev.filter(m => m.channel !== data.channel));
      }
    });

    // Live user custom title update
    pusherChannel.bind('user_title_updated', (data) => {
      if (!data) return;
      const keys = [data.userId, data.email, data.regNo].filter(Boolean).map(k => String(k).trim().toLowerCase());
      setUserTitlesMap(prev => {
        const next = { ...prev };
        for (const k of keys) {
          if (data.customTitle?.text) next[k] = data.customTitle;
          else delete next[k];
        }
        return next;
      });
    });

    // Message edited
    pusherChannel.bind('edit_message', async (data) => {
      if (data && data.id) {
        const rawContent = await decryptText(data.content);
        setMessages(prev => prev.map(m =>
          m.id === data.id
            ? { ...m, content: rawContent, isEdited: true, editedAt: data.editedAt, editHistory: data.editHistory }
            : m
        ));
      }
    });

    // Emoji reaction updated
    pusherChannel.bind('reaction_update', (data) => {
      if (data && data.messageId) {
        setMessages(prev => prev.map(m =>
          m.id === data.messageId ? { ...m, reactions: data.reactions } : m
        ));
      }
    });

    // Poll vote updated
    pusherChannel.bind('poll_vote', (data) => {
      if (data && data.messageId && data.poll) {
        setMessages(prev => prev.map(m =>
          m.id === data.messageId ? { ...m, poll: data.poll } : m
        ));
      }
    });

    // Peer typing indicator
    pusherChannel.bind('peer_typing', (data) => {
      const currentAuthor = getSafeAuthorName(user);
      if (data && data.username && data.username !== currentAuthor) {
        if (data.isTyping) triggerPeerTyping(data.username);
        else cancelPeerTyping();
      }
    });

    // Personal User Channel for DM notifications (matches server private-chat-user-* prefix)
    const userRegOrId = user && !user.isGuest ? (user.regNo || user.registrationNumber || user.email?.split('@')[0]) : null;
    let pusherUserChannel = null;
    const safeUserChannel = userRegOrId ? getPusherChannelName(`user-${userRegOrId}`) : null;
    if (safeUserChannel && localStorage.getItem('ds_ai_token')) {
      pusherUserChannel = pusher.subscribe(safeUserChannel);
      pusherUserChannel.bind('new_dm', (data) => {
        if (data && data.channel) {
          // Show toast
          setDmToast(`New message from ${data.senderName || 'someone'}!`);
          setTimeout(() => setDmToast(null), 4000);
          
          // Refresh DM channels to reflect new DM
          const token = localStorage.getItem('ds_ai_token');
          fetch('/api/chat/dm-channels', { headers: { 'Authorization': `Bearer ${token}` } })
            .then(res => res.json())
            .then(resData => {
              if (resData.success && resData.channels) {
                setDmChannels(resData.channels);
              }
            }).catch(() => {});
            
          // Try native notification if allowed
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("New Direct Message", { body: `From ${data.senderName}` });
          }
        }
      });

      pusherUserChannel.bind('new_chat_request', (data) => {
        if (data) {
          setDmToast(`New chat request from ${data.fromName || 'a student'} (${data.fromRegNo || ''})`);
          setTimeout(() => setDmToast(null), 5000);
          fetchChatRequests();
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("New Chat Request", { body: `From ${data.fromName} (${data.fromRegNo})` });
          }
        }
      });

      pusherUserChannel.bind('chat_request_accepted', (data) => {
        if (data) {
          if (showToast) showToast(`${data.acceptedBy || 'Student'} accepted your chat request.`, 'success');
          fetchChatRequests();
          fetchDmChannels();
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("Chat Request Accepted", { body: `${data.acceptedBy} accepted your chat request!` });
          }
        }
      });
    }

    return () => {
      cancelPeerTyping();
      try {
        pusherChannel.unbind_all();
        pusher.unsubscribe(safeChannelName);
        if (safeUserChannel) {
          pusherUserChannel?.unbind_all();
          pusher.unsubscribe(safeUserChannel);
        }
        const connState = pusher.connection?.state;
        if (connState && !['disconnected', 'disconnecting', 'failed', 'unavailable'].includes(connState)) {
          pusher.disconnect();
        }
      } catch (e) {}
      pusherRef.current = null;
    };
  }, [activeChannel, user, cancelPeerTyping, triggerPeerTyping]);

  // Authenticated WebSocket gateway (/ws) real-time sync alongside Pusher
  useEffect(() => {
    if (isFaculty) return undefined;
    const token = localStorage.getItem('ds_ai_token');
    const userId = (user && !user.isGuest) ? (user.regNo || user.id || user.email) : guestClientId;
    const username = getSafeAuthorName(user);
    wsClient.connect({ channel: activeChannel, token, userId, username });

    const unsubs = [
      wsClient.onStatusChange((snap) => setWsState(snap)),
      wsClient.subscribe('new_message', async (data) => {
        if (!data?.message || data.message.channel !== activeChannel) return;
        const msgAuthor = data.message.author || data.message.authorName;
        if (msgAuthor && msgAuthor !== username) cancelPeerTyping();
        const rawContent = await decryptText(data.message.content);
        const tsFormatted = data.message.timestamp
          ? (data.message.timestamp.includes('T') ? new Date(data.message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : data.message.timestamp)
          : 'Just now';
        const serverMsg = { ...data.message, content: rawContent, timestamp: tsFormatted, rawTimestamp: data.message.rawTimestamp || data.message.timestamp, status: 'sent' };
        setMessages(prev => {
          const exists = prev.some(m => m.id === serverMsg.id || (serverMsg.tempId && m.tempId === serverMsg.tempId));
          if (exists) return prev.map(m => (m.id === serverMsg.id || (serverMsg.tempId && m.tempId === serverMsg.tempId)) ? serverMsg : m);
          return [...prev, serverMsg];
        });
      }),
      wsClient.subscribe('delete_message', (data) => {
        if (data?.id) setMessages(prev => prev.filter(m => m.id !== data.id));
      }),
      wsClient.subscribe('clear_all_messages', (data) => {
        try { localStorage.removeItem('ds_community_messages_v2'); } catch {}
        if (data?.scope === 'all') {
          setMessages([]);
        } else if (data?.channel) {
          setMessages(prev => prev.filter(m => m.channel !== data.channel));
        }
      }),
      wsClient.subscribe('shadow_ban_notice', (data) => {
        if (data?.shadowBanNotice) {
          setShadowBanNotice(data.shadowBanNotice);
          showToast(`You have been shadow-banned: ${data.shadowBanNotice.reason || 'Community violation'}`, 'error');
        }
      }),
      wsClient.subscribe('shadow_ban_lifted', () => {
        setShadowBanNotice(null);
        showToast('Your shadow ban has been lifted by an admin.', 'success');
      }),
      wsClient.subscribe('user_title_updated', (data) => {
        if (!data) return;
        const keys = [data.userId, data.email, data.regNo].filter(Boolean).map(k => String(k).trim().toLowerCase());
        setUserTitlesMap(prev => {
          const next = { ...prev };
          for (const k of keys) {
            if (data.customTitle?.text) next[k] = data.customTitle;
            else delete next[k];
          }
          return next;
        });
      }),
      wsClient.subscribe('edit_message', async (data) => {
        if (data?.id) {
          const rawContent = await decryptText(data.content);
          setMessages(prev => prev.map(m => m.id === data.id ? { ...m, content: rawContent, isEdited: true, editedAt: data.editedAt, editHistory: data.editHistory } : m));
        }
      }),
      wsClient.subscribe('reaction_update', (data) => {
        if (data?.messageId) {
          setMessages(prev => prev.map(m => m.id === data.messageId ? { ...m, reactions: data.reactions } : m));
        }
      }),
      wsClient.subscribe('poll_vote', (data) => {
        if (data?.messageId && data?.poll) {
          setMessages(prev => prev.map(m => m.id === data.messageId ? { ...m, poll: data.poll } : m));
        }
      }),
      wsClient.subscribe('peer_typing', (data) => {
        if (data?.channel && data.channel !== activeChannel) return;
        if (data?.username && data.username !== username) {
          if (data.isTyping) triggerPeerTyping(data.username);
          else cancelPeerTyping();
        }
      })
    ];

    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [activeChannel, user, guestClientId, isFaculty, cancelPeerTyping, triggerPeerTyping]);

  // Auto-switch to general if active channel is not visible to current user
  useEffect(() => {
    const isChannelAvailable = CHANNELS.some(c => c.id === activeChannel);
    if (!isChannelAvailable) {
      setActiveChannel('general');
    }
  }, [CHANNELS, activeChannel]);

  // Polling Loop — 10s interval, catch-up backup only (Pusher handles real-time delivery)
  useEffect(() => {
    let isMounted = true;
    let currentController = null;

    const syncMessages = async () => {
      if (!isMounted) return;
      const token = localStorage.getItem('ds_ai_token');
      if (!token) return;
      if (currentController) currentController.abort();
      currentController = new AbortController();
      try {
        const res = await fetch(`/api/chat/messages?channel=${encodeURIComponent(activeChannel)}`, {
          signal: currentController.signal,
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (!isMounted) return;
        if (data.success && 'shadowBanNotice' in data) {
          setShadowBanNotice(data.shadowBanNotice || null);
        }
        if (data.success && Array.isArray(data.messages)) {
          const validServerMsgs = data.messages.filter(m => m && !deletedForMeIds.includes(m.id));
          const decryptedMsgs = await Promise.all(validServerMsgs.map(async (m) => {
            const rawContent = await decryptText(m.content);
            const tsFormatted = m.timestamp
              ? (m.timestamp.includes('T') ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : m.timestamp)
              : 'Just now';
            return { ...m, content: rawContent, timestamp: tsFormatted, rawTimestamp: m.rawTimestamp || m.timestamp };
          }));

          setMessages(prev => {
            let hasChanges = false;
            let merged = [...prev];

            for (const serverMsg of decryptedMsgs) {
              if (!serverMsg || !serverMsg.id) continue;
              const idx = merged.findIndex(m =>
                m.id === serverMsg.id ||
                (serverMsg.tempId && m.tempId === serverMsg.tempId) ||
                (m.tempId && serverMsg.id === m.tempId)
              );

              if (idx !== -1) {
                const existing = merged[idx];
                const needsUpdate =
                  existing.status === 'sending' ||
                  existing.id !== serverMsg.id ||
                  existing.content !== serverMsg.content ||
                  existing.isEdited !== serverMsg.isEdited ||
                  JSON.stringify(existing.reactions) !== JSON.stringify(serverMsg.reactions) ||
                  JSON.stringify(existing.poll) !== JSON.stringify(serverMsg.poll);

                if (needsUpdate) {
                  merged[idx] = { ...serverMsg, status: 'sent' };
                  hasChanges = true;
                }
              } else {
                const optMatchIdx = merged.findIndex(m =>
                  m.status === 'sending' &&
                  m.channel === serverMsg.channel &&
                  m.authorId === serverMsg.authorId &&
                  m.content === serverMsg.content
                );
                if (optMatchIdx !== -1) {
                  merged[optMatchIdx] = { ...serverMsg, status: 'sent' };
                  hasChanges = true;
                } else {
                  merged.push({ ...serverMsg, status: 'sent' });
                  hasChanges = true;
                }
              }
            }

            return hasChanges ? merged : prev;
          });
        }
      } catch (err) {
        if (err.name !== 'AbortError') {} // Network error — retry next cycle
      }
    };

    syncMessages(); // fetch immediately on mount / channel switch
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      syncMessages();
    }, 15000); // 15s catch-up — Pusher handles real-time, prevents 429 rate-limit storms

    return () => {
      isMounted = false;
      clearInterval(interval);
      if (currentController) currentController.abort();
    };
  }, [activeChannel, deletedForMeIds]);

  // Clear unread count when switching channel & push history state
  const handleChannelSelect = (chId) => {
    setActiveChannel(chId);
    setUnreadCounts(prev => ({ ...prev, [chId]: 0 }));
    setShowMobileChat(true);
    if (typeof window !== 'undefined') {
      window.__currentActiveChatChannel = chId;
      window.dispatchEvent(new CustomEvent('active-chat-channel-changed', { detail: { channel: chId } }));
    }
    // Clear stale localStorage message cache so we don't show old channel's messages
    try {
      localStorage.removeItem('ds_community_messages_v2');
    } catch (e) {}
    try {
      window.history.pushState({ view: 'chat-channel', channel: chId }, '', `#channel-${chId}`);
    } catch (e) {}
  };

  // Sync initial and dynamic active channel to window.__currentActiveChatChannel
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__currentActiveChatChannel = activeChannel;
      window.dispatchEvent(new CustomEvent('active-chat-channel-changed', { detail: { channel: activeChannel } }));
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.__currentActiveChatChannel = null;
      }
    };
  }, [activeChannel]);

  // Handle external channel navigation from WhatsApp notifications
  useEffect(() => {
    if (window.__targetChatChannel) {
      handleChannelSelect(window.__targetChatChannel);
      window.__targetChatChannel = null;
    }

    const handleSwitchEvent = (e) => {
      if (e.detail && e.detail.channel) {
        handleChannelSelect(e.detail.channel);
      }
    };

    window.addEventListener('switch-chat-channel', handleSwitchEvent);
    return () => window.removeEventListener('switch-chat-channel', handleSwitchEvent);
  }, []);

  // Phone Gesture & Hardware Back Button (popstate) Listener
  useEffect(() => {
    const handleCommunityPopState = (e) => {
      // 1. High Priority: Close any open modals/drawers first
      if (previewImageModal) {
        setPreviewImageModal(null);
        return;
      }
      if (activeVoterDrawerPoll) {
        setActiveVoterDrawerPoll(null);
        return;
      }
      if (showPollModal) {
        setShowPollModal(false);
        return;
      }
      if (showStatusModal) {
        setShowStatusModal(false);
        return;
      }

      // 2. Medium Priority: If user is inside an active chat channel on mobile (showMobileChat === true)
      if (showMobileChat) {
        setShowMobileChat(false);
        return;
      }

      // 3. Low Priority: Only return to dashboard if popped to dashboard state
      const state = e.state;
      if (state && state.tab === 'dashboard' && onBackToApp) {
        onBackToApp();
      }
    };

    window.addEventListener('popstate', handleCommunityPopState);
    return () => window.removeEventListener('popstate', handleCommunityPopState);
  }, [showMobileChat, previewImageModal, activeVoterDrawerPoll, showPollModal, showStatusModal, onBackToApp]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedChatSearch(chatSearch), 150);
    return () => clearTimeout(timer);
  }, [chatSearch]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, activeChannel]);

  // Clean up object URL when attachmentPreview changes or unmounts to avoid memory leaks
  useEffect(() => {
    return () => {
      if (attachmentPreview && attachmentPreview.startsWith('blob:')) {
        URL.revokeObjectURL(attachmentPreview);
      }
    };
  }, [attachmentPreview]);

  const clearAttachment = useCallback(() => {
    if (attachmentPreview && attachmentPreview.startsWith('blob:')) {
      URL.revokeObjectURL(attachmentPreview);
    }
    setSelectedAttachment(null);
    setAttachmentPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [attachmentPreview]);

  // Handle Attachment Selection
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('File must be smaller than 5MB', 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (attachmentPreview && attachmentPreview.startsWith('blob:')) {
      URL.revokeObjectURL(attachmentPreview);
    }
    setSelectedAttachment(file);
    setAttachmentPreview(URL.createObjectURL(file));
  };

  // Handle Clipboard Pasting of Images & GIFs (enables keyboard GIFs too)
  const handleInputPaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        if (file.size > 5 * 1024 * 1024) {
          showToast('Pasted image must be smaller than 5MB', 'error');
          continue;
        }
        if (attachmentPreview && attachmentPreview.startsWith('blob:')) {
          URL.revokeObjectURL(attachmentPreview);
        }
        setSelectedAttachment(file);
        setAttachmentPreview(URL.createObjectURL(file));
        showToast(file.type === 'image/gif' ? 'GIF attached from clipboard.' : 'Image attached from clipboard.', 'success');
        e.preventDefault();
        break;
      }
    }
  };

  // React to Message
  const handleReactMessage = useCallback((messageId, emoji) => {
    const token = localStorage.getItem('ds_ai_token');
    const isGuest = !user || user.isGuest;
    if (isGuest || !token) {
      if (onRequireAuth) onRequireAuth();
      return;
    }

    const userId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();

    setMessages(prev => prev.map(m => {
      if (m.id !== messageId) return m;
      const reactions = m.reactions || { '👍': [], '❤️': [], '💡': [], '🔥': [], '🚀': [] };
      const currentList = reactions[emoji] || [];
      const hasReacted = currentList.includes(userId);
      const updatedList = hasReacted ? currentList.filter(id => id !== userId) : [...currentList, userId];
      return { ...m, reactions: { ...reactions, [emoji]: updatedList } };
    }));

    fetch('/api/chat/react', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      // Pass channel so server finds message in Redis directly
      body: JSON.stringify({ messageId, emoji, guestUserId: userId, channel: activeChannel })
    }).catch(err => console.error("Reaction sync failed:", err));
  }, [user, activeChannel, onRequireAuth]);

  // Connect to Redis Presence & Typing Engine
  // Presence & typing polling (throttled for performance)
  useEffect(() => {
    const token = localStorage.getItem('ds_ai_token');
    if (!token || !user || user.isGuest) return undefined;
    const userId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
    const username = user && !user.isGuest ? (user.name || user.email) : 'Guest Student';

    const sendPresence = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetch('/api/chat/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ userId, username })
      }).catch(() => {});
    };

    // Slight delay so mount doesn't collide with /api/chat/online-users (which already records presence)
    const initTimer = setTimeout(sendPresence, 4000);

    // Presence heartbeat every 25s (well within 90s server TTL)
    const presenceInterval = setInterval(sendPresence, 25000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) sendPresence();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    // Lightweight typing poll (skips when tab hidden or Pusher is connected live)
    const typingPollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const pState = pusherRef.current?.connection?.state;
      if (pState === 'connected') return;
      fetch(`/api/chat/typing-status?channel=${activeChannel}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.success && Array.isArray(data.typers)) {
            const activeTypers = data.typers.filter(name => name !== username && name !== getSafeAuthorName(user));
            if (activeTypers.length > 0) {
              triggerPeerTyping(activeTypers[0]);
            } else {
              // Only cancel if 3.5s have passed since the last confirmed typing signal
              const elapsedSinceTyping = Date.now() - lastPeerTypingTimeRef.current;
              if (elapsedSinceTyping > 3500) {
                cancelPeerTyping();
              }
            }
          }
        }).catch(() => {});
    }, 6000);

    return () => {
      clearTimeout(initTimer);
      clearInterval(presenceInterval);
      clearInterval(typingPollInterval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [activeChannel, user, triggerPeerTyping, cancelPeerTyping]);

  // Typing notifier (fires instant HTTP + WS stanzas with 400ms throttle)
  const lastTypingNotify = useRef(0);
  const handleInputChange = (e) => {
    const val = e.target.value;
    setNewMessage(val);

    const token = localStorage.getItem('ds_ai_token');
    if (!token || !user || user.isGuest) return;

    const userId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
    const authorName = getSafeAuthorName(user);

    if (val.length > 0) {
      const now = Date.now();
      if (now - lastTypingNotify.current > 400) {
        lastTypingNotify.current = now;
        wsClient.sendTyping(activeChannel, authorName, true);
        fetch('/api/chat/typing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ channel: activeChannel, username: authorName, userId, isTyping: true })
        }).catch(() => {});
      }
    } else {
      lastTypingNotify.current = 0;
      wsClient.sendTyping(activeChannel, authorName, false);
      fetch('/api/chat/typing', {
        method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ channel: activeChannel, username: authorName, userId, isTyping: false })
      }).catch(() => {});
    }
  };

  // Star / Unstar Message Handler
  const handleStarMessage = useCallback((messageId) => {
    setMessages(prev => {
      const msg = prev.find(m => m.id === messageId);
      const willStar = msg ? !msg.isStarred : true;
      showToast(willStar ? 'Message starred ⭐' : 'Removed from starred', willStar ? 'success' : 'info');
      return prev.map(m => m.id === messageId ? { ...m, isStarred: !m.isStarred } : m);
    });
  }, [showToast]);

  // Poll Vote Handler
  const handleVotePoll = useCallback(async (messageId, voteData) => {
    const isGuest = !user || user.isGuest;
    const token = localStorage.getItem('ds_ai_token');
    if (isGuest || !token) {
      if (onRequireAuth) onRequireAuth();
      return;
    }

    setMessages(prev => prev.map(m => {
      if (m.id !== messageId || !m.poll) return m;
      if (typeof voteData === 'number') {
        const votes = Array.isArray(m.poll.votes) ? [...m.poll.votes] : [0, 0];
        votes[voteData] = (votes[voteData] || 0) + 1;
        return { ...m, poll: { ...m.poll, votes } };
      }
      const existingVotes = (Array.isArray(m.poll.votes) ? m.poll.votes : []).filter(v => typeof v === 'object' && String(v.userId) !== String(voteData.userId));
      const updatedVotes = voteData.selectedOptionIndexes.length > 0
        ? [...existingVotes, voteData]
        : existingVotes;
      return {
        ...m,
        poll: { ...m.poll, votes: updatedVotes }
      };
    }));

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      await fetch('/api/chat/poll-vote', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messageId,
          channel: activeChannel,
          voteData
        })
      });
    } catch (err) {
      console.error('Failed to submit poll vote:', err);
    }
  }, [user, activeChannel, onRequireAuth]);

  // Forward Message Handler — opens modal
  const handleForwardMessage = useCallback((msgToForward) => {
    setForwardModalMsg(msgToForward);
  }, []);

  // Actual forward after user picks channels in modal (persisted to server!)
  const handleDoForward = useCallback(async (msgToForward, targetChannels) => {
    const token = localStorage.getItem('ds_ai_token');
    const currentAuthorId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
    const rawContent = msgToForward.content || '';
    const encryptedContent = rawContent ? await encryptText(rawContent) : '';
    const attach = msgToForward.attachment || msgToForward.imageUrl || null;
    const isGifFwd = Boolean(msgToForward.isGif);
    let sentCount = 0;

    for (const ch of targetChannels) {
      const tempId = generateSecureId('temp');
      const optimistic = {
        ...msgToForward,
        id: tempId,
        tempId,
        channel: ch,
        author: getSafeAuthorName(user),
        authorId: currentAuthorId,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        rawTimestamp: new Date().toISOString(),
        status: 'sending',
        isForwarded: true,
        replyTo: null
      };
      setMessages(prev => [...prev, optimistic]);
      try {
        const res = await fetch('/api/chat/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            tempId,
            channel: ch,
            content: encryptedContent,
            attachment: attach,
            imageUrl: attach,
            blurThumbnail: msgToForward.blurThumbnail || null,
            isGif: isGifFwd,
            authorName: optimistic.author,
            authorRole: user?.role || 'student'
          })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.message) {
          sentCount++;
          setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? {
            ...data.message,
            tempId,
            content: rawContent,
            attachment: data.message.attachment || attach,
            imageUrl: data.message.imageUrl || data.message.attachment || attach,
            isForwarded: true,
            timestamp: new Date(data.message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            rawTimestamp: data.message.rawTimestamp || data.message.timestamp || new Date().toISOString(),
            status: 'sent'
          } : m));
        } else {
          setMessages(prev => prev.filter(m => m.id !== tempId && m.tempId !== tempId));
        }
      } catch {
        setMessages(prev => prev.filter(m => m.id !== tempId && m.tempId !== tempId));
      }
    }
    if (sentCount > 0) {
      showToast(`Forwarded to ${sentCount} channel${sentCount > 1 ? 's' : ''}`, 'success');
    } else {
      showToast('Failed to forward message.', 'error');
    }
  }, [user, showToast]);

  // Voice Note Handler
  const handleSendVoiceNote = () => {
    const isGuest = !user || user.isGuest;
    if (isGuest && activeChannel !== 'general') {
      if (onRequireAuth) onRequireAuth();
      return;
    }
    setIsRecordingVoice(true);
    setTimeout(() => {
      setIsRecordingVoice(false);
      const currentAuthorId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
      const voiceMsg = {
        id: generateSecureId('voice'),
        channel: activeChannel,
        author: getSafeAuthorName(user),
        authorId: currentAuthorId,
        avatar: user && user.name ? user.name.charAt(0).toUpperCase() : 'G',
        role: user && !user.isGuest ? (user.role === 'admin' ? 'Admin' : (user.program || 'Student')) : 'Guest User',
        isAudio: true,
        audioDuration: '0:05',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        rawTimestamp: new Date().toISOString(),
        reactions: { '👍': [], '❤️': [], '💡': [], '🔥': [], '🚀': [] }
      };
      setMessages(prev => [...prev, voiceMsg]);
    }, 1800);
  };

  // Submit Poll Creator
  const handleCreatePollSubmit = async (e) => {
    e.preventDefault();
    if (!pollQuestion.trim() || !pollOpt1.trim() || !pollOpt2.trim()) return;
    const currentAuthorId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
    const tempId = generateSecureId('poll_temp');
    const pollObj = {
      id: generateSecureId('poll'),
      question: pollQuestion.trim(),
      options: [pollOpt1.trim(), pollOpt2.trim()],
      votes: [],
      allowMultipleAnswers: false
    };

    const pollMsg = {
      id: tempId,
      tempId: tempId,
      channel: activeChannel,
      author: getSafeAuthorName(user),
      authorId: currentAuthorId,
      avatar: user && user.name ? user.name.charAt(0).toUpperCase() : 'G',
      role: user && !user.isGuest ? (user.role === 'admin' ? 'Admin' : (user.program || 'Student')) : 'Guest User',
      content: `📊 Poll: ${pollQuestion.trim()}`,
      poll: pollObj,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      rawTimestamp: new Date().toISOString(),
      status: 'sending',
      reactions: { '👍': [], '❤️': [], '💡': [], '🔥': [], '🚀': [] }
    };

    setMessages(prev => [...prev, pollMsg]);
    setPollQuestion('');
    setPollOpt1('');
    setPollOpt2('');
    setShowPollModal(false);

    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-user-id': getGuestClientId(),
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          tempId: tempId,
          channel: activeChannel,
          content: `📊 Poll: ${pollObj.question}`,
          poll: pollObj,
          authorName: pollMsg.author,
          authorRole: pollMsg.role,
          userId: currentAuthorId
        })
      });
      const data = await res.json();
      if (data.success && data.message) {
        setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? { ...data.message, status: 'sent' } : m));
      }
    } catch (err) {
      console.error("Failed to post poll:", err);
    }
  };

  // Send Message
  const handleSendMessage = async (e) => {
    e.preventDefault();
    const isGuest = !user || user.isGuest;

    if (isGuest) {
      if (onRequireAuth) onRequireAuth();
      return;
    }

    if (!newMessage.trim() && !selectedAttachment) return;

    const fileToUpload = selectedAttachment;
    const rawText = newMessage.trim();
    const replySnapshot = replyingToMessage;
    const tempId = generateSecureId('temp');
    const currentAuthorId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
    const isSelectedDoc = Boolean(fileToUpload && isChatDocumentAttachment({
      fileName: fileToUpload.name,
      contentType: fileToUpload.type
    }));
    const isSelectedGif = Boolean(fileToUpload && (fileToUpload.type === 'image/gif' || fileToUpload.name?.toLowerCase().endsWith('.gif')));
    let optimisticPreviewUrl = null;

    if (fileToUpload && !isSelectedDoc && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        optimisticPreviewUrl = URL.createObjectURL(fileToUpload);
      } catch {
        optimisticPreviewUrl = null;
      }
    }

    // Show WhatsApp-style instant optimistic photo bubble immediately on Send
    const baseMsg = {
      id: tempId,
      tempId: tempId,
      channel: activeChannel,
      author: getSafeAuthorName(user),
      authorId: currentAuthorId,
      avatar: user && user.name ? user.name.charAt(0).toUpperCase() : 'G',
      role: user && !user.isGuest ? (user.role === 'admin' ? 'Admin' : (user.program || 'Student')) : 'Guest User',
      content: rawText || (isSelectedGif ? 'GIF' : (fileToUpload?.name || '')),
      attachment: null,
      imageUrl: null,
      localPreviewUrl: optimisticPreviewUrl,
      fileName: fileToUpload?.name || undefined,
      blurThumbnail: null,
      isGif: isSelectedGif,
      replyTo: replySnapshot ? { author: replySnapshot.author, content: replySnapshot.content } : null,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      rawTimestamp: new Date().toISOString(),
      status: fileToUpload ? 'uploading' : 'sending',
      reactions: { '👍': [], '❤️': [], '💡': [], '🔥': [], '🚀': [] }
    };

    if (optimisticPreviewUrl) {
      setMessages(prev => [...prev, baseMsg]);
      soundEffects.playSentSound();
      setNewMessage('');
      setSelectedAttachment(null);
      setAttachmentPreview(null);
      setReplyingToMessage(null);
    }

    setUploading(true);
    let attachmentUrl = null;
    let blurThumbnail = null;
    let uploadedIsGif = isSelectedGif;
    let uploadedFileName = fileToUpload?.name || '';

    if (fileToUpload) {
      const token = localStorage.getItem('ds_ai_token');
      try {
        // Compress raster images, preserve animated GIFs/PDFs, persist to Supabase/Cloudinary/MongoDB via /api/relay
        const uploaded = await uploadChatMedia({
          file: fileToUpload,
          channel: activeChannel,
          token
        });
        attachmentUrl = uploaded.attachmentUrl;
        blurThumbnail = uploaded.blurThumbnail || null;
        uploadedIsGif = Boolean(uploaded.isGif);
        uploadedFileName = uploaded.fileName || fileToUpload.name || '';
        if (uploaded.savedPercent > 0 && !uploaded.isGif && !uploaded.isDocument) {
          showToast(`Compressed ${formatFileSize(uploaded.originalSize)} → ${formatFileSize(uploaded.compressedSize)} (${uploaded.savedPercent}% saved)`, 'info', 2600);
        }
      } catch (uploadErr) {
        setUploading(false);
        if (optimisticPreviewUrl) {
          setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? { ...m, status: 'failed' } : m));
        }
        showToast(uploadErr?.message || 'Could not upload attachment. Please try again.', 'error');
        return;
      }
    }

    const encryptedContent = await encryptText(rawText);
    const encryptedReplyTo = replySnapshot ? {
      author: replySnapshot.author,
      content: await encryptText(replySnapshot.content)
    } : null;

    const isGif = uploadedIsGif || isSelectedGif;

    const msg = {
      ...baseMsg,
      content: rawText || (isGif ? 'GIF' : (uploadedFileName || '')),
      attachment: attachmentUrl,
      imageUrl: attachmentUrl,
      localPreviewUrl: null,
      fileName: uploadedFileName || undefined,
      blurThumbnail: blurThumbnail,
      isGif: isGif,
      status: 'sending'
    };

    if (optimisticPreviewUrl) {
      setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? msg : m));
      // Defer revoking local blob URL briefly so ChatMediaAttachment swaps cleanly with zero flicker
      const revokeTarget = optimisticPreviewUrl;
      setTimeout(() => {
        try {
          URL.revokeObjectURL(revokeTarget);
        } catch {
          // Ignore revoke error
        }
      }, 1500);
    } else {
      setMessages(prev => [...prev, msg]);
      soundEffects.playSentSound();
      setNewMessage('');
      setSelectedAttachment(null);
      setAttachmentPreview(null);
      setReplyingToMessage(null);
    }
    setUploading(false);

    // Instant WebSocket stanza transmission (0ms latency!)
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'typing',
        channel: activeChannel,
        username: getSafeAuthorName(user),
        isTyping: false
      }));
      wsRef.current.send(JSON.stringify({
        type: 'message',
        tempId: tempId,
        channel: activeChannel,
        content: encryptedContent || (isGif ? '👾 GIF' : ''),
        attachment: attachmentUrl,
        imageUrl: attachmentUrl,
        fileName: msg.fileName || undefined,
        blurThumbnail: blurThumbnail,
        isGif: isGif,
        authorName: msg.author,
        authorRole: msg.role,
        userId: currentAuthorId,
        replyTo: encryptedReplyTo
      }));
    } else {
      // Fallback to HTTP POST if WebSocket is disconnected
      const token = localStorage.getItem('ds_ai_token');
      fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-guest-user-id': guestClientId,
          'x-device-fingerprint': guestClientId,
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ 
          tempId: tempId,
          channel: activeChannel, 
          content: encryptedContent || (isGif ? '👾 GIF' : ''), 
          attachment: attachmentUrl,
          imageUrl: attachmentUrl,
          fileName: msg.fileName || undefined,
          blurThumbnail: blurThumbnail,
          isGif: isGif,
          authorName: msg.author,
          authorRole: msg.role,
          userId: currentAuthorId,
          replyTo: encryptedReplyTo
        })
      })
      .then(res => res.json())
      .then(data => {
        if (data.success && data.message) {
          if (data.shadowBanned && data.shadowBanNotice) {
            setShadowBanNotice(data.shadowBanNotice);
            showToast(`You have been shadow-banned: ${data.shadowBanNotice.reason || 'Community violation'}`, 'error');
          }
          const confirmedMsg = {
            ...data.message,
            tempId: tempId,
            content: rawText,
            attachment: data.message.attachment || msg.attachment,
            imageUrl: data.message.attachment || msg.imageUrl,
            fileName: data.message.fileName || msg.fileName,
            blurThumbnail: data.message.blurThumbnail || msg.blurThumbnail,
            isGif: Boolean(data.message.isGif ?? msg.isGif),
            timestamp: new Date(data.message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            rawTimestamp: data.message.rawTimestamp || data.message.timestamp || msg.rawTimestamp || new Date().toISOString(),
            status: 'sent'
          };
          setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? confirmedMsg : m));
        }
      })
      .catch(err => console.error("Server message fallback POST failed:", err));
    }
  };

  // Edit Message Handler
  const handleEditMessage = useCallback(async (messageId, newContent) => {
    setMessages(prev => prev.map(m => m.id === messageId ? { ...m, content: newContent, isEdited: true } : m));
    showToast('Message updated.', 'success');
    const encrypted = await encryptText(newContent);
    const token = localStorage.getItem('ds_ai_token');
    const guestUserId = getGuestClientId();
    fetch(`/api/chat/messages/${messageId}`, {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        'x-guest-user-id': guestUserId,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      // Pass channel so server can find the message in Redis directly
      body: JSON.stringify({ content: encrypted, guestUserId, channel: activeChannel })
    }).catch(err => console.error('Edit sync failed:', err));
  }, [showToast, activeChannel]);

  // Send Animated GIF Handler
  const handleSendGif = useCallback(async (gifUrl) => {
    const isGuest = !user || user.isGuest;
    if (isGuest) {
      if (onRequireAuth) onRequireAuth();
      return;
    }
    if (!gifUrl) return;

    const tempId = generateSecureId('temp');
    const currentAuthorId = user._id || user.id || user.email;
    const encryptedContent = await encryptText('👾 GIF');

    const optimisticMsg = {
      id: tempId,
      tempId,
      channel: activeChannel,
      author: getSafeAuthorName(user),
      authorId: currentAuthorId,
      avatar: user && user.name ? user.name.charAt(0).toUpperCase() : 'U',
      role: user ? user.role : 'student',
      content: '👾 GIF',
      attachment: gifUrl,
      imageUrl: gifUrl,
      isGif: true,
      reactions: { '👍': [], '❤️': [], '💡': [], '🔥': [], '🚀': [] },
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      rawTimestamp: new Date().toISOString(),
      status: 'sending'
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setShowGifPicker(false);
    setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 50);

    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          tempId,
          channel: activeChannel,
          content: encryptedContent,
          attachment: gifUrl,
          imageUrl: gifUrl,
          isGif: true,
          authorName: optimisticMsg.author,
          authorRole: optimisticMsg.role,
          userId: currentAuthorId
        })
      });
      const data = await res.json();
      if (res.ok && data.success && data.message) {
        setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? {
          ...data.message,
          tempId,
          content: 'GIF',
          attachment: data.message.attachment || gifUrl,
          imageUrl: data.message.imageUrl || data.message.attachment || gifUrl,
          isGif: true,
          timestamp: new Date(data.message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          rawTimestamp: data.message.rawTimestamp || data.message.timestamp || optimisticMsg.rawTimestamp || new Date().toISOString(),
          status: 'sent'
        } : m));
      } else {
        setMessages(prev => prev.filter(m => m.id !== tempId && m.tempId !== tempId));
        showToast(data.error || 'Failed to send GIF.', 'error');
      }
    } catch (err) {
      console.error('Failed to send GIF:', err);
      setMessages(prev => prev.filter(m => m.id !== tempId && m.tempId !== tempId));
      showToast('Network error sending GIF.', 'error');
    }
  }, [user, activeChannel, onRequireAuth, showToast]);



  const filteredMessages = useMemo(() => {
    let list = (Array.isArray(messages) ? messages : []).filter(m => m && m.channel === activeChannel && !deletedForMeIds.includes(m.id));
    
    // Strict Deduplication: Ensure each message id and tempId only appears once
    const seenIds = new Set();
    const seenTempIds = new Set();
    const uniqueList = [];
    for (const m of list) {
      if (!m) continue;
      const keyId = m.id;
      const keyTemp = m.tempId;
      if (keyId && seenIds.has(keyId)) continue;
      if (keyTemp && seenTempIds.has(keyTemp)) continue;
      if (keyId) seenIds.add(keyId);
      if (keyTemp) seenTempIds.add(keyTemp);
      uniqueList.push(m);
    }
    list = uniqueList;

    // Sort chronologically (oldest first, newest last) to guarantee chat order
    list.sort((a, b) => {
      const aTs = resolveMessageDate(a)?.getTime() || 0;
      const bTs = resolveMessageDate(b)?.getTime() || 0;
      return aTs - bTs;
    });

    const q = debouncedChatSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(m => m && ((m.content && m.content.toLowerCase().includes(q)) || (m.author && m.author.toLowerCase().includes(q))));
    }
    return list;
  }, [messages, activeChannel, debouncedChatSearch, deletedForMeIds]);

  const channelMediaGallery = useMemo(() => {
    return filteredMessages
      .filter((m) => m && (m.attachment || m.imageUrl || m.localPreviewUrl) && !isChatDocumentAttachment(m))
      .map((m) => {
        const rawCap = typeof m.content === 'string' ? m.content.trim() : '';
        const isAutoCap = !rawCap || rawCap === 'GIF' || rawCap === '👾 GIF' || (Boolean(m.fileName) && rawCap === m.fileName);
        return {
          messageId: m.id,
          src: m.localPreviewUrl || m.imageUrl || m.attachment || '',
          attachment: m.attachment || m.imageUrl || '',
          blurThumbnail: m.blurThumbnail || null,
          alt: m.fileName || m.author || 'Chat image',
          fileName: m.fileName || '',
          author: m.author || '',
          avatar: m.avatar || '',
          timestamp: m.timestamp || '',
          caption: isAutoCap ? '' : rawCap,
          isGif: Boolean(m.isGif),
        };
      });
  }, [filteredMessages]);

  const EMOJI_LIST = [
    // Smiley & People
    '😊', '😂', '🤣', '😅', '😆', '😉', '😍', '😘', '😋', '😜', '😎', '😏',
    '😔', '😢', '😭', '😡', '🤬', '😱', '😰', '🤔', '🙄', '😴', '😷', '🤢',
    // Hands & Gestures
    '👍', '👎', '👌', '✌️', '🤞', '🤟', '🤙', '👊', '✊', '🤛', '🤜', '👋',
    '👏', '🙌', '🙏', '🤝', '💪', '🤳', '✍️', '💅', '👀', '👅', '👄', '🧠',
    // Hearts & Symbols
    '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💘', '💝', '💔',
    '🔥', '✨', '🌟', '💥', '🚀', '💡', '🎉', '💯', '✅', '❌', '⚠️', '📌',
    // College, Tech & Activities
    '🏫', '🎒', '📚', '📝', '✏️', '🎓', '💻', '💾', '📱', '🔋', '🔌', '📡',
    '🔬', '🔭', '🩺', '🎨', '🎬', '🎧', '🎮', '⚽', '🍕', '🍿', '☕', '🍺'
  ];

  const handleInsertEmoji = (emoji) => {
    setNewMessage(prev => prev + emoji);
    setShowEmojiPicker(false);
  };

  const handleClearHistory = async () => {
    const label = activeChannelObj.id.startsWith('dm_') ? activeChannelObj.name : `#${activeChannelObj.label}`;
    const ok = await confirmDialog({
      title: 'Clear Channel History',
      message: `Clear all locally cached messages in ${label}?`,
      confirmLabel: 'Clear Messages',
      variant: 'danger'
    });
    if (ok) {
      setMessages(prev => prev.filter(m => m.channel !== activeChannel));
      setShowHeaderMenu(false);
    }
  };

  if (isFaculty) {
    return (
      <div style={{ padding: '3rem 2rem', textAlign: 'center', background: isLightChat ? '#ffffff' : '#1f1f1f', color: isLightChat ? '#1f1f1f' : '#ececec', borderRadius: '16px', border: isLightChat ? '1px solid #e5e7eb' : '1px solid #333333', maxWidth: '640px', margin: '4rem auto', boxShadow: isLightChat ? '0 12px 32px rgba(15,23,42,0.08)' : '0 12px 32px rgba(0,0,0,0.45)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem', color: isLightChat ? '#1f1f1f' : '#ececec' }}><Shield size={46} strokeWidth={1.5} /></div>
        <h2 style={{ color: isLightChat ? '#111315' : '#ffffff', fontSize: '1.45rem', fontWeight: 800, marginBottom: '0.8rem', letterSpacing: '-0.02em' }}>
          Student-Only Encrypted Zone
        </h2>
        <p style={{ color: '#a1a1aa', fontSize: '0.95rem', lineHeight: 1.65, maxWidth: '480px', margin: '0 auto 1.5rem auto' }}>
          The Community Chat section is strictly restricted to <strong>VIT Bhopal Students</strong> to maintain peer privacy and end-to-end encrypted discussions.
        </p>
        <div style={{ padding: '0.75rem 1.25rem', background: 'rgba(255,255,255,0.04)', borderRadius: '50px', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#fb7185', border: '1px solid rgba(251,113,133,0.22)' }}>
          <Lock size={14} strokeWidth={1.85} /> Faculty &amp; Official Accounts Are Restricted From Accessing Chat
        </div>
      </div>
    );
  }

  return (
    <div className="wa-container animate-fade-in" onClick={() => { setShowHeaderMenu(false); setShowAttachMenu(false); setShowEmojiPicker(false); }}>
      {dmToast && (
        <div style={{ position: 'fixed', top: '20px', left: '50%', transform: 'translateX(-50%)', backgroundColor: '#00a884', color: 'white', padding: '12px 24px', borderRadius: '8px', zIndex: 999999, boxShadow: '0 4px 12px rgba(0,0,0,0.3)', fontWeight: 600, animation: 'fadeInDown 0.3s ease-out' }}>
          {dmToast}
        </div>
      )}
      {/* WhatsApp Left Sidebar */}
      <div className={`wa-sidebar ${showMobileChat ? 'mobile-hidden' : ''}`}>
        {/* Sidebar Header */}
        <div className="wa-sidebar-header">
          <div 
            style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}
            onClick={(e) => { e.stopPropagation(); setShowProfileDrawer(true); }}
            title="Click to view profile"
          >
            <div className="wa-user-avatar">
              {user && user.name ? user.name.charAt(0).toUpperCase() : 'G'}
            </div>
            <div>
              <div style={{ color: 'hsl(var(--text-primary))', fontWeight: 700, fontSize: '0.9rem' }}>
                {getSafeAuthorName(user)}
              </div>
              <div style={{ color: '#10b981', fontSize: '0.7rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <StatusDot tone="live" size={6} /> Online
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button
              onClick={(e) => { e.stopPropagation(); if (onBackToApp) onBackToApp(); }}
              title="Return to Main App"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                background: 'hsla(var(--text-primary) / 0.08)',
                border: '1px solid hsla(var(--border-glass))',
                borderRadius: '20px',
                color: 'hsl(var(--text-primary))',
                padding: '0.35rem 0.75rem',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                whiteSpace: 'nowrap'
              }}
            >
              <ArrowLeft size={13} strokeWidth={2} /> Back to App
            </button>
            <span 
              title="Campus Status Stories" 
              onClick={(e) => { e.stopPropagation(); setShowStatusModal(true); }}
              style={{ cursor: 'pointer', color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center' }}
            >
              <CircleDashed size={18} strokeWidth={1.75} />
            </span>
          </div>
        </div>

        {/* Search Bar */}
        <div className="wa-search-box" style={{ padding: '0.45rem 0.75rem', borderBottom: '1px solid hsla(var(--border-glass))' }}>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <Search size={15} />
            </InputGroupAddon>
            <InputGroupInput
              type="text"
              placeholder="Search or start new chat"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
            />
            {chatSearch && (
              <InputGroupAddon align="inline-end">
                <button type="button" onClick={() => setChatSearch('')} title="Clear search">
                  <X size={14} />
                </button>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>

        {/* Sidebar Filter Tabs */}
        <div style={{ display: 'flex', padding: '0.35rem 0.75rem 0.5rem', gap: '0.5rem', borderBottom: '1px solid hsla(var(--border-glass))' }}>
          <button 
            onClick={() => setSidebarTab('channels')} 
            style={{ flex: 1, padding: '0.38rem', borderRadius: '10px', background: sidebarTab === 'channels' ? 'hsla(var(--primary) / 0.15)' : 'transparent', color: sidebarTab === 'channels' ? 'hsl(var(--primary))' : 'hsl(var(--text-muted))', border: sidebarTab === 'channels' ? '1px solid hsla(var(--primary) / 0.35)' : '1px solid transparent', cursor: 'pointer', fontWeight: 700, fontSize: '0.84rem', transition: 'all 0.2s' }}
          >
            Channels
          </button>
          <button 
            onClick={() => setSidebarTab('dms')} 
            style={{ flex: 1, padding: '0.38rem', borderRadius: '10px', background: sidebarTab === 'dms' ? 'hsla(var(--primary) / 0.15)' : 'transparent', color: sidebarTab === 'dms' ? 'hsl(var(--primary))' : 'hsl(var(--text-muted))', border: sidebarTab === 'dms' ? '1px solid hsla(var(--primary) / 0.35)' : '1px solid transparent', cursor: 'pointer', fontWeight: 700, fontSize: '0.84rem', transition: 'all 0.2s', position: 'relative' }}
          >
            Private
            {chatRequests.incoming && chatRequests.incoming.length > 0 && (
              <span style={{ position: 'absolute', top: '4px', right: '12px', width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }} />
            )}
          </button>
        </div>

        {/* Private DMs Action Bar */}
        {sidebarTab === 'dms' && (
          <div style={{ padding: '0.4rem 0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid hsla(var(--border-glass))' }}>
            <span style={{ fontSize: '0.78rem', color: '#8696a0', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Direct Messages
            </span>
            <button
              onClick={() => {
                if (!user || user.isGuest) {
                  if (onRequireAuth) onRequireAuth();
                  else showToast('Please log in to start private chats.', 'error');
                  return;
                }
                setShowNewDmModal(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                background: 'rgba(255,255,255,0.08)',
                color: '#f4f4f5',
                border: '1px solid rgba(255,255,255,0.16)',
                borderRadius: '8px',
                padding: '0.25rem 0.6rem',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Plus size={13} strokeWidth={2} /> New Chat
            </button>
          </div>
        )}

        {/* Incoming Chat Requests Banner */}
        {sidebarTab === 'dms' && chatRequests.incoming && chatRequests.incoming.length > 0 && (
          <div 
            onClick={() => setShowRequestsDrawer(true)}
            style={{
              margin: '0.45rem 0.75rem',
              padding: '0.55rem 0.75rem',
              borderRadius: '10px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.16)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Inbox size={16} strokeWidth={1.75} />
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#f4f4f5' }}>
                  {chatRequests.incoming.length} Chat Request{chatRequests.incoming.length > 1 ? 's' : ''}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#a1a1aa' }}>
                  Click to review &amp; accept
                </div>
              </div>
            </div>
            <span style={{ fontSize: '0.78rem', color: '#09090b', fontWeight: 700, background: '#ffffff', padding: '0.2rem 0.55rem', borderRadius: '6px' }}>
              Review
            </span>
          </div>
        )}

        {/* Web Push Notification Permission Prompt */}
        {pushPermState === 'default' && (
          <div 
            style={{
              margin: '0.35rem 0.75rem 0.55rem 0.75rem',
              padding: '0.55rem 0.75rem',
              borderRadius: '10px',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <Bell size={15} strokeWidth={1.75} />
              <div style={{ fontSize: '0.74rem', color: '#d4d4d8', lineHeight: 1.25 }}>
                <strong style={{ color: '#ffffff' }}>Enable Push Alerts</strong>
                <div style={{ color: '#a1a1aa', fontSize: '0.68rem' }}>Get notified for DMs &amp; mentions</div>
              </div>
            </div>
            <button
              onClick={handleEnablePushNotifications}
              style={{
                flexShrink: 0,
                padding: '4px 9px',
                borderRadius: '8px',
                background: '#ffffff',
                color: '#09090b',
                border: 'none',
                fontSize: '0.72rem',
                fontWeight: '800',
                cursor: 'pointer'
              }}
            >
              Turn On
            </button>
          </div>
        )}

        {/* Rooms List */}
        <div className="wa-chat-list">
          {sidebarTab === 'dms' && CHANNELS.filter(ch => ch.id.startsWith('dm_')).length === 0 && (
            <div style={{ padding: '2rem 1.2rem', textAlign: 'center', color: '#a1a1aa', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.6rem', opacity: 0.7 }}><MessageSquare size={32} strokeWidth={1.5} /></div>
              <div style={{ fontWeight: 700, color: '#f4f4f5', marginBottom: '0.35rem', fontSize: '0.95rem' }}>No private chats yet</div>
              <div style={{ marginBottom: '1.2rem', lineHeight: 1.4, fontSize: '0.8rem', color: '#a1a1aa' }}>
                Search any student by their <strong>Registration Number</strong> (e.g. <code>23BCE10001</code>) to start a chat!
              </div>
              <button
                onClick={() => {
                  if (!user || user.isGuest) {
                    if (onRequireAuth) onRequireAuth();
                    else showToast('Please log in to start private chats.', 'error');
                    return;
                  }
                  setShowNewDmModal(true);
                }}
                style={{
                  padding: '0.5rem 1.1rem',
                  background: '#ffffff',
                  color: '#09090b',
                  border: 'none',
                  borderRadius: '10px',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <Plus size={14} strokeWidth={2} /> Start New Chat
              </button>
            </div>
          )}

          {CHANNELS.filter(ch => {
            if (sidebarTab === 'dms') return ch.id.startsWith('dm_');
            return !ch.id.startsWith('dm_');
          }).map(ch => {
            const isLocked = isGuestUser && !ch.isPublic;
            const channelMsgs = messages.filter(m => m.channel === ch.id);
            const lastMsg = channelMsgs[channelMsgs.length - 1];
            const isDm = ch.id.startsWith('dm_');

            return (
              <div
                key={ch.id}
                onClick={() => handleChannelSelect(ch.id)}
                className={`wa-chat-item ${activeChannel === ch.id ? 'active' : ''}`}
              >
                <div className="wa-chat-item-avatar" style={isDm ? { background: 'rgba(255,255,255,0.08)', color: '#f4f4f5', fontWeight: 800 } : {}}>
                  {isDm ? (ch.name ? ch.name.charAt(0).toUpperCase() : <User size={16} strokeWidth={1.75} />) : <ChannelIcon iconKey={ch.iconKey} size={16} />}
                </div>
                <div className="wa-chat-item-info">
                  <div className="wa-chat-item-name">
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      {isDm ? ch.name : `#${ch.label}`}
                      {isDm && ch.regNo && (
                        <span style={{ fontSize: '0.65rem', padding: '0.05rem 0.35rem', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', color: '#d4d4d8', fontWeight: 700 }}>
                          {ch.regNo}
                        </span>
                      )}
                      {mutedChannels.includes(ch.id) && (
                        <span title="Notifications Muted" style={{ opacity: 0.65, display: 'inline-flex', alignItems: 'center' }}><BellOff size={12} strokeWidth={1.75} /></span>
                      )}
                    </span>
                    <span className="wa-chat-item-time">{lastMsg ? lastMsg.timestamp : ''}</span>
                  </div>
                  <div className="wa-chat-item-preview">
                    {isLocked ? (
                      <span style={{ color: '#fb7185', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Lock size={11} strokeWidth={1.85} /> Locked for Guest
                      </span>
                    ) : (
                      <span>{lastMsg ? `${(lastMsg.author || 'Student').split(' ')[0]}: ${lastMsg.content || 'Photo attachment'}` : ch.desc}</span>
                    )}
                  </div>
                </div>
                {!isLocked && unreadCounts[ch.id] > 0 && activeChannel !== ch.id && (
                  <div style={{ background: '#ffffff', color: '#09090b', borderRadius: '50%', width: '18px', height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.68rem', fontWeight: 800 }}>
                    {unreadCounts[ch.id]}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* WhatsApp Right Chat Panel */}
      <div className={`wa-chat-panel ${!showMobileChat ? 'mobile-hidden' : ''}`} style={wallpaperStyle}>
        {/* Header */}
        <div className="wa-chat-header">
          {/* Mobile Back Button */}
          <button 
            className="wa-mobile-back-btn" 
            onClick={(e) => { 
              e.stopPropagation(); 
              setShowMobileChat(false); 
              try {
                if (window.history.state && window.history.state.view === 'chat-channel') {
                  window.history.back();
                }
              } catch (err) {}
            }}
            title="Back to Chats"
            aria-label="Back to Chats"
          >
            <ArrowLeft size={18} strokeWidth={1.9} />
          </button>
          <div 
            style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer', flex: 1, minWidth: 0, overflow: 'hidden' }}
            onClick={(e) => { e.stopPropagation(); setShowChannelInfoModal(true); }}
            title="Click for Channel Details"
          >
            <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: activeChannelObj.id.startsWith('dm_') ? (isLightChat ? '#1f1f1f' : '#ffffff') : (isLightChat ? '#e8eaed' : 'rgba(255,255,255,0.08)'), color: activeChannelObj.id.startsWith('dm_') ? (isLightChat ? '#ffffff' : '#09090b') : (isLightChat ? '#1f1f1f' : '#ffffff'), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', fontWeight: 800, flexShrink: 0, border: isLightChat ? '1px solid #d1d5db' : '1px solid rgba(255,255,255,0.12)' }}>
              {activeChannelObj.id.startsWith('dm_') ? (activeChannelObj.name ? activeChannelObj.name.charAt(0).toUpperCase() : <User size={16} strokeWidth={1.75} />) : <ChannelIcon iconKey={activeChannelObj.iconKey} size={17} />}
            </div>
            <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
              <div style={{ color: isLightChat ? '#111315' : '#f4f4f5', fontWeight: 700, fontSize: '0.92rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: '1.2', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>{activeChannelObj.id.startsWith('dm_') ? activeChannelObj.name : `#${activeChannelObj.label}`}</span>
                {mutedChannels.includes(activeChannelObj.id) && (
                  <span title="Notifications Muted" style={{ opacity: 0.7, display: 'inline-flex', alignItems: 'center' }}><BellOff size={13} strokeWidth={1.75} /></span>
                )}
              </div>
              <div style={{ color: isPeerTyping ? '#10b981' : (isLightChat ? '#5f6368' : '#a1a1aa'), fontSize: '0.7rem', fontWeight: isPeerTyping ? 700 : 400, transition: 'color 0.2s ease', display: 'flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {isPeerTyping ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><StatusDot tone="live" size={6} /> {typingPeerName} is typing...</span>
                ) : activeChannelObj.id.startsWith('dm_') ? (
                  <span>Direct Message · {activeChannelObj.program || 'Student'}</span>
                ) : (
                  <>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {onlineStats.onlineCount} online · {onlineStats.totalMembers} {onlineStats.totalMembers === 1 ? 'member' : 'members'}
                    </span>
                    <span className="wa-header-verified-pill" style={{ color: isLightChat ? '#374151' : '#e4e4e7', background: isLightChat ? '#f1f3f4' : 'rgba(255,255,255,0.08)', border: isLightChat ? '1px solid #d1d5db' : '1px solid rgba(255,255,255,0.12)', padding: '1px 5px', borderRadius: '4px', fontSize: '0.62rem', fontWeight: 600, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}><Lock size={9} strokeWidth={2} /> Verified</span>
                    {wsState.status === 'connected' && (
                      <span title="WebSocket Live" style={{ color: '#10b981', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.22)', padding: '1px 5px', borderRadius: '4px', fontSize: '0.62rem', fontWeight: 700, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <StatusDot tone="live" size={5} /><span className="wa-header-ws-label"> WS{wsState.onlineCount > 0 ? ` · ${wsState.onlineCount}` : ''}</span>
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', color: isLightChat ? '#4b5563' : '#a1a1aa', position: 'relative' }}>
            {/* Inline Header Search Bar */}
            {inHeaderSearch ? (
              <div style={{ width: '220px' }} onClick={(e) => e.stopPropagation()}>
                <InputGroup style={{ borderRadius: '20px' }}>
                  <InputGroupAddon align="inline-start">
                    <Search size={14} />
                  </InputGroupAddon>
                  <InputGroupInput
                    type="text"
                    placeholder="Search messages..."
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    autoFocus
                  />
                  <InputGroupAddon align="inline-end">
                    <button type="button" onClick={() => { setChatSearch(''); setInHeaderSearch(false); }} title="Close search">
                      <X size={14} />
                    </button>
                  </InputGroupAddon>
                </InputGroup>
              </div>
            ) : (
              <span 
                title="Search Messages" 
                onClick={(e) => { e.stopPropagation(); setInHeaderSearch(true); }} 
                style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <Search size={18} />
              </span>
            )}

            {/* Chat Background / Wallpaper Picker */}
            <div ref={wallpaperPickerRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                title="Chat Wallpaper"
                aria-label="Choose chat background"
                onClick={() => setShowWallpaperPicker((v) => !v)}
                style={{
                  background: showWallpaperPicker ? (isLightChat ? '#e8eaed' : '#252525') : 'transparent',
                  border: showWallpaperPicker ? (isLightChat ? '1px solid #d1d5db' : '1px solid #383838') : '1px solid transparent',
                  color: isLightChat ? '#374151' : '#d4d4d4',
                  borderRadius: '8px',
                  padding: '0.28rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Palette size={17} strokeWidth={1.7} />
              </button>
              {showWallpaperPicker && (
                <div
                  role="menu"
                  aria-label="Chat background themes"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: '244px',
                    background: isLightChat ? '#ffffff' : '#1f1f1f',
                    border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333',
                    borderRadius: '12px',
                    padding: '0.6rem',
                    boxShadow: isLightChat ? '0 14px 34px rgba(15, 23, 42, 0.16)' : '0 18px 40px rgba(0, 0, 0, 0.72)',
                    zIndex: 1400
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.7rem', fontWeight: 600, color: isLightChat ? '#5f6368' : '#8c8c8c', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.45rem', padding: '0 0.2rem' }}>
                    <span>Chat Background</span>
                    <span style={{ opacity: 0.75 }}>{CHAT_WALLPAPERS.length}</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.4rem', maxHeight: '280px', overflowY: 'auto', paddingRight: '2px' }}>
                    {CHAT_WALLPAPERS.map((wp) => {
                      const active = chatWallpaper === wp.id;
                      const previewBg = isLightChat ? wp.lightBgColor : wp.bgColor;
                      const previewImg = isLightChat ? wp.lightBgImage : wp.bgImage;
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectWallpaper(wp.id);
                          }}
                          style={{
                            position: 'relative',
                            border: active ? (isLightChat ? '1.5px solid #1f1f1f' : '1.5px solid #ececec') : (isLightChat ? '1px solid #d1d5db' : '1px solid #333333'),
                            borderRadius: '8px',
                            padding: '0.35rem 0.45rem',
                            backgroundColor: previewBg,
                            backgroundImage: previewImg,
                            backgroundSize: wp.bgSize,
                            color: isLightChat ? '#1f1f1f' : '#ececec',
                            fontSize: '0.7rem',
                            fontWeight: active ? 600 : 500,
                            cursor: 'pointer',
                            textAlign: 'left',
                            minHeight: '42px',
                            display: 'flex',
                            alignItems: 'flex-end'
                          }}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              style={{
                                position: 'absolute',
                                top: '4px',
                                right: '4px',
                                width: '15px',
                                height: '15px',
                                borderRadius: '999px',
                                background: isLightChat ? '#1f1f1f' : '#f1f3f5',
                                color: isLightChat ? '#ffffff' : '#141416',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              <Check size={10} strokeWidth={2.6} />
                            </span>
                          )}
                          <span style={{ background: isLightChat ? 'rgba(255, 255, 255, 0.88)' : 'rgba(18, 18, 20, 0.84)', padding: '1px 5px', borderRadius: '4px' }}>
                            {wp.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Admin-Only Moderation Shield Button */}
            {isAdmin && (
              <button
                type="button"
                title="Admin Moderation & Clear Chat"
                aria-label="Admin Moderation & Clear Chat"
                onClick={(e) => { e.stopPropagation(); openAdminModPanel(); }}
                style={{
                  background: isLightChat ? '#f1f3f4' : '#252525',
                  border: isLightChat ? '1px solid #d1d5db' : '1px solid #383838',
                  color: isLightChat ? '#1f1f1f' : '#ececec',
                  borderRadius: '8px',
                  padding: '0.28rem 0.5rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontSize: '0.74rem',
                  fontWeight: 600
                }}
              >
                <Shield size={14} strokeWidth={1.8} />
                <span className="hide-on-xs">Mod</span>
              </button>
            )}

            {/* Header Options Menu Button */}
            <DropdownMenu open={showHeaderMenu} onOpenChange={setShowHeaderMenu}>
              <DropdownMenuTrigger showChevron={false} title="Channel Options" aria-label="Channel Options" style={{ padding: '0.2rem 0.4rem', color: '#a1a1aa', display: 'inline-flex', alignItems: 'center' }}>
                <MoreVertical size={18} strokeWidth={1.85} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="bottom" style={{ width: '215px' }}>
                <DropdownMenuGroup>
                  <DropdownMenuItem icon={<CheckSquare size={14} strokeWidth={1.75} />} onClick={() => { setIsSelectionMode(true); setShowHeaderMenu(false); }}>
                    Select Messages
                  </DropdownMenuItem>
                  <DropdownMenuItem icon={<Info size={14} strokeWidth={1.75} />} onClick={() => setShowChannelInfoModal(true)}>
                    Channel Info
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    icon={mutedChannels.includes(activeChannel) ? <Bell size={14} strokeWidth={1.75} /> : <BellOff size={14} strokeWidth={1.75} />} 
                    onClick={() => handleToggleMuteChannel(activeChannel)}
                  >
                    {mutedChannels.includes(activeChannel) ? "Unmute This Chat" : "Mute This Chat"}
                  </DropdownMenuItem>
                  <DropdownMenuItem icon={isChatMuted ? <VolumeX size={14} strokeWidth={1.75} /> : <Volume2 size={14} strokeWidth={1.75} />} onClick={handleToggleSoundMute}>
                    {isChatMuted ? "Unmute App Sounds" : "Mute App Sounds"}
                  </DropdownMenuItem>
                  <DropdownMenuItem icon={<Bell size={14} strokeWidth={1.75} />} onClick={handleEnablePushNotifications}>
                    Enable Push Alerts
                  </DropdownMenuItem>
                  {isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem icon={<Shield size={14} strokeWidth={1.75} />} onClick={() => openAdminModPanel('moderation')}>
                        Admin Moderation
                      </DropdownMenuItem>
                      <DropdownMenuItem icon={<Award size={14} strokeWidth={1.75} color="#f59e0b" />} onClick={() => openAdminModPanel('titles')}>
                        User Titles (Admin)
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon={<Trash2 size={14} strokeWidth={1.75} color="#fb7185" />}
                        onClick={() => handleAdminClearChats('all')}
                      >
                        <span style={{ color: '#fb7185', fontWeight: 700 }}>Clear All Chats (Admin)</span>
                      </DropdownMenuItem>
                    </>
                  )}
                  {isGuestUser && (
                    <DropdownMenuItem icon={<Lock size={14} strokeWidth={1.75} />} onClick={() => { if (onRequireAuth) onRequireAuth(); }}>
                      Log In Account
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Locked Screen for Guest Accounts on non-general channels */}
        {isChannelLockedForGuest ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
            <div style={{ background: 'rgba(14,14,18,0.88)', backdropFilter: 'blur(18px)', padding: '2.5rem 2rem', borderRadius: '16px', maxWidth: '400px', textAlign: 'center', border: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.8rem', color: '#f4f4f5' }}><Lock size={38} strokeWidth={1.5} /></div>
              <h3 style={{ color: '#f4f4f5', margin: '0 0 0.5rem 0', fontSize: '1.25rem', fontWeight: 800 }}>
                {activeChannelObj.id.startsWith('dm_') ? activeChannelObj.name : `#${activeChannelObj.label}`} is Locked
              </h3>
              <p style={{ color: '#a1a1aa', fontSize: '0.85rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                Only <strong>#general</strong> is open for guest previews. Please log in to unlock PYQ doubt solvers, study groups, placement QAs, and campus trading.
              </p>
              <button 
                onClick={() => { if (onRequireAuth) onRequireAuth(); }}
                className="btn-primary"
                style={{
                  width: '100%',
                  borderRadius: '10px',
                  padding: '0.75rem 1.5rem',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Log In / Create Account
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Messages Area */}
            <div className="wa-chat-messages-area" ref={chatScrollRef} style={wallpaperStyle}>
              {filteredMessages.length === 0 ? (
                <>
                  <div className="wa-date-divider">Today</div>
                  <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#a1a1aa' }}>
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.5rem', opacity: 0.7 }}><MessageSquare size={32} strokeWidth={1.5} /></div>
                    <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.88rem' }}>No messages yet in {activeChannelObj.id.startsWith('dm_') ? activeChannelObj.name : `#${activeChannelObj.label}`}. Send a message to get started!</p>
                  </div>
                </>
              ) : (
                (() => {
                  const nowRef = new Date();
                  let lastDayKey = null;
                  return filteredMessages.map(msg => {
                    const msgDate = resolveMessageDate(msg);
                    const dayKey = getLocalDayKey(msgDate);
                    let dateLabel = null;
                    if (dayKey && dayKey !== lastDayKey) {
                      dateLabel = formatChatDateDivider(msgDate, nowRef);
                      lastDayKey = dayKey;
                    }
                    return (
                      <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                        {dateLabel && (
                          <div className="wa-date-divider">{dateLabel}</div>
                        )}
                        <ChatMessageItem
                          message={msg}
                          currentUser={user}
                          activeMenuMsgId={activeMenuMsgId}
                          setActiveMenuMsgId={setActiveMenuMsgId}
                          onReact={handleReactMessage}
                          onEdit={handleEditMessage}
                          onDelete={handleDeleteMessage}
                          onReply={(m) => setReplyingToMessage(m)}
                          onReplyPrivately={handleReplyPrivately}
                          onDirectMessageUser={handleDirectMessageUser}
                          onAskvitchatAi={handleAskvitchatAi}
                          onReportMessage={handleReportMessage}
                          onSelectMessage={handleSelectMessage}
                          isSelected={selectedMsgIds.includes(msg.id)}
                          isSelectionMode={isSelectionMode}
                          onStar={handleStarMessage}
                          onVotePoll={handleVotePoll}
                          onOpenVoterList={(pollObj) => setActiveVoterDrawerPoll(pollObj)}
                          onForward={handleForwardMessage}
                          onCopySuccess={() => showToast('Message copied.', 'success')}
                          onRequireAuth={onRequireAuth}
                          onPreviewImage={(url) => setPreviewImageModal(url)}
                          userTitlesMap={userTitlesMap}
                        />
                      </div>
                    );
                  });
                })()
              )}

              {/* Animated WhatsApp Typing Bubble */}
              {isPeerTyping && (
                <div className="wa-msg-row received animate-fade-in" style={{ display: 'flex', width: '100%', justifyContent: 'flex-start', margin: '0.4rem 0' }}>
                  <Bubble variant="secondary" align="start" style={{ padding: '0.45rem 0.85rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38bdf8', marginBottom: '0.2rem' }}>
                      {typingPeerName} <span style={{ fontSize: '0.68rem', color: '#8696a0', fontWeight: 400 }}>is typing...</span>
                    </div>
                    <div className="wa-typing-indicator-dots">
                      <span className="wa-typing-dot"></span>
                      <span className="wa-typing-dot delay-1"></span>
                      <span className="wa-typing-dot delay-2"></span>
                    </div>
                  </Bubble>
                </div>
              )}
            </div>

            {/* Replying To Message Banner */}
            {replyingToMessage && (
              <div style={{ padding: '0.4rem 1rem', background: isLightChat ? '#f8f9fa' : '#1f1f1f', borderLeft: isLightChat ? '4px solid #1f1f1f' : '4px solid #ececec', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: isLightChat ? '1px solid #e5e7eb' : '1px solid #2c2c2c' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: isLightChat ? '#111315' : '#ececec', fontWeight: 700 }}>Replying to {replyingToMessage.author}</div>
                  <div style={{ fontSize: '0.8rem', color: isLightChat ? '#5f6368' : '#a1a1aa', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '300px' }}>{replyingToMessage.content || 'Attachment'}</div>
                </div>
                <button onClick={() => setReplyingToMessage(null)} aria-label="Cancel reply" style={{ background: 'none', border: 'none', color: '#fb7185', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><X size={16} strokeWidth={2} /></button>
              </div>
            )}

            {/* Attachment Preview Bar */}
            {attachmentPreview && (
              <div style={{ padding: '0.5rem 1.25rem', background: isLightChat ? '#f8f9fa' : '#1f1f1f', display: 'flex', alignItems: 'center', gap: '0.75rem', borderTop: isLightChat ? '1px solid #e5e7eb' : '1px solid #2c2c2c' }}>
                {selectedAttachment && selectedAttachment.type.startsWith('image/') ? (
                  <img src={attachmentPreview} alt="Preview" style={{ width: '44px', height: '44px', borderRadius: '6px', objectFit: 'cover' }} />
                ) : (
                  <div style={{ width: '44px', height: '44px', borderRadius: '6px', background: isLightChat ? '#e8eaed' : 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <FileText size={18} strokeWidth={1.75} />
                  </div>
                )}
                <span style={{ fontSize: '0.82rem', color: isLightChat ? '#1f1f1f' : '#ececec', flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {selectedAttachment ? selectedAttachment.name : 'Attached File'}
                </span>
                <button 
                  type="button"
                  onClick={clearAttachment}
                  aria-label="Remove attachment"
                  style={{ background: 'none', border: 'none', color: '#f43f5e', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                >
                  <X size={16} strokeWidth={2.2} />
                </button>
              </div>
            )}

            {/* Shadow Ban Notice Banner (Shown ONLY to the shadow-banned user) */}
            {shadowBanNotice && !isAdmin && (
              <div
                style={{
                  margin: '0.35rem 0.75rem 0.25rem 0.75rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '12px',
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(248, 113, 113, 0.42)',
                  color: '#fecaca',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.6rem',
                  fontSize: '0.78rem',
                  lineHeight: 1.4
                }}
              >
                <AlertTriangle size={16} strokeWidth={2.1} color="#f87171" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800, color: '#fca5a5', marginBottom: '2px' }}>
                    You have been shadow-banned by Community Watcher AI
                  </div>
                  <div>
                    <strong>Reason:</strong> {shadowBanNotice.reason || 'Spamming or formatted bad words'}
                    {shadowBanNotice.expiresAt && (
                      <> · <strong>Expires:</strong> {new Date(shadowBanNotice.expiresAt).toLocaleString()}</>
                    )}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#fda4af', marginTop: '2px', opacity: 0.9 }}>
                    Messages you send right now are only visible to you until the ban expires or an Admin lifts it.
                  </div>
                </div>
              </div>
            )}

            {/* Input Bar with Emojis & Attachment Popup */}
            <form onSubmit={handleSendMessage} className="wa-input-bar" style={{ position: 'relative' }}>
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                accept="image/*,.pdf,.doc,.docx,application/pdf" 
                style={{ display: 'none' }} 
              />
              <input
                type="file"
                ref={imageInputRef}
                onChange={handleFileChange}
                accept="image/*"
                style={{ display: 'none' }}
              />

              {/* Floating Emoji Picker Palette (portaled so zero ancestor clipping/occlusion on mobile) */}
              {showEmojiPicker && createPortal(
                <div 
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'fixed',
                    bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
                    left: '10px',
                    background: isLightChat ? '#ffffff' : '#1f1f1f',
                    border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333',
                    borderRadius: '16px',
                    padding: '0.65rem',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(6, 1fr)',
                    gap: '0.4rem',
                    boxShadow: isLightChat ? '0 10px 28px rgba(15,23,42,0.14)' : '0 8px 24px rgba(0,0,0,0.5)',
                    zIndex: 100500,
                    maxHeight: '190px',
                    overflowY: 'auto',
                    width: '235px',
                    maxWidth: 'calc(100vw - 20px)'
                  }}
                >
                  {EMOJI_LIST.map(em => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => handleInsertEmoji(em)}
                      style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', padding: '0.2rem' }}
                    >
                      {em}
                    </button>
                  ))}
                </div>,
                document.body
              )}

              {/* Floating Attachment Menu Popup (portaled so zero ancestor clipping/occlusion on mobile) */}
              {showAttachMenu && createPortal(
                <div 
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'fixed',
                    bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
                    right: '10px',
                    background: isLightChat ? '#ffffff' : '#1f1f1f',
                    border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333',
                    borderRadius: '16px',
                    padding: '0.4rem 0',
                    boxShadow: isLightChat ? '0 10px 28px rgba(15,23,42,0.14)' : '0 8px 24px rgba(0,0,0,0.5)',
                    zIndex: 100500,
                    minWidth: '185px',
                    maxWidth: 'calc(100vw - 20px)'
                  }}
                >
                  <div
                    className="wa-dropdown-item"
                    onClick={() => {
                      if (imageInputRef.current) imageInputRef.current.click();
                      setShowAttachMenu(false);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}
                  >
                    <ImageIcon size={15} strokeWidth={1.75} /> <span>Photos &amp; Videos</span>
                  </div>
                  <div
                    className="wa-dropdown-item"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowGifPicker(true);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}
                  >
                    <Sparkles size={15} strokeWidth={1.75} /> <span>GIFs &amp; Reactions</span>
                  </div>
                  <div
                    className="wa-dropdown-item"
                    onClick={() => {
                      if (fileInputRef.current) fileInputRef.current.click();
                      setShowAttachMenu(false);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}
                  >
                    <FileText size={15} strokeWidth={1.75} /> <span>PYQ Document</span>
                  </div>
                  <div
                    className="wa-dropdown-item"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowPollModal(true);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}
                  >
                    <BarChart2 size={15} strokeWidth={1.75} /> <span>Create Poll</span>
                  </div>
                </div>,
                document.body
              )}

              {/* WhatsApp GIF Picker */}
              <WhatsAppGifPicker
                isOpen={showGifPicker}
                onClose={() => setShowGifPicker(false)}
                onSelectGif={handleSendGif}
                onPickLocalGif={(file) => {
                  if (attachmentPreview && attachmentPreview.startsWith('blob:')) {
                    URL.revokeObjectURL(attachmentPreview);
                  }
                  setSelectedAttachment(file);
                  setAttachmentPreview(URL.createObjectURL(file));
                  setShowGifPicker(false);
                }}
              />

              {/* Input pill container */}
              <div className="wa-input-container">
                {/* Emoji Picker Trigger */}
                <button
                  type="button"
                  className="wa-composer-icon-btn"
                  title="Emojis"
                  aria-label="Emojis"
                  onClick={(e) => { e.stopPropagation(); setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); setShowAttachMenu(false); }}
                  style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0, padding: '8px' }}
                >
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8696a0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <path d="M8 14s1.5 2 4 2 4-2 4-2"></path>
                    <line x1="9" y1="9" x2="9.01" y2="9"></line>
                    <line x1="15" y1="9" x2="15.01" y2="9"></line>
                  </svg>
                </button>

                {/* GIF Picker Trigger Button */}
                <button
                  type="button"
                  className="wa-composer-icon-btn"
                  title="GIFs"
                  aria-label="GIFs"
                  onClick={(e) => { e.stopPropagation(); setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); setShowAttachMenu(false); }}
                  style={{
                    background: showGifPicker ? '#f1f3f5' : 'rgba(255,255,255,0.08)',
                    border: 'none',
                    color: showGifPicker ? '#141416' : '#a1a1aa',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    touchAction: 'manipulation',
                    minHeight: '30px',
                    padding: '3px 7px',
                    marginRight: '2px',
                    borderRadius: '6px',
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    letterSpacing: '0.5px'
                  }}
                >
                  GIF
                </button>

                {/* AI Mention & Command Suggestions Popup (@ai or /ai) */}
                {(() => {
                  const trimmed = newMessage.trimStart();
                  const mentionMatch = newMessage.match(/(?:^|\s)(@(?:a(?:i(?:\s+\w*)?)?)?|\/a(?:i(?:\s+\w*)?)?)$/i);
                  if (!mentionMatch) return null;
                  const tokenTyped = mentionMatch[1].toLowerCase();
                  const useSlash = tokenTyped.startsWith('/');
                  const prefix = useSlash ? '/ai' : '@ai';
                  const commands = [
                    { cmd: `${prefix}`, desc: 'Ask vitChat AI anything (matches your tone)' },
                    { cmd: `${prefix} roast`, desc: 'Behavior-aware witty roast in chat' },
                    { cmd: `${prefix} summarize`, desc: 'Summarize the recent conversation' }
                  ].filter(c => tokenTyped === '@' || tokenTyped === '@a' || tokenTyped === '/a' || c.cmd.startsWith(tokenTyped) || tokenTyped.startsWith(c.cmd));
                  if (commands.length === 0 || (trimmed.split(/\s+/).length >= 3 && !tokenTyped.startsWith('@a'))) return null;
                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        bottom: '100%',
                        left: '60px',
                        background: isLightChat ? '#ffffff' : '#1f1f1f',
                        border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333',
                        borderRadius: '12px',
                        padding: '0.5rem',
                        marginBottom: '10px',
                        boxShadow: isLightChat ? '0 12px 28px rgba(15,23,42,0.14)' : '0 10px 28px rgba(0,0,0,0.6)',
                        zIndex: 200,
                        width: '295px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}
                    >
                      <div style={{ fontSize: '0.73rem', color: isLightChat ? '#1f1f1f' : '#ececec', fontWeight: 800, padding: '4px 8px', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Sparkles size={13} strokeWidth={2} /> Invoke vitChat AI (@ai)
                      </div>
                      {commands.map((c, i) => (
                        <div
                          key={i}
                          onClick={() => {
                            const replaced = newMessage.replace(/(?:^|\s)(@(?:a(?:i(?:\s+\w*)?)?)?|\/a(?:i(?:\s+\w*)?)?)$/i, (full) => {
                              const leadSpace = full.startsWith(' ') ? ' ' : '';
                              return `${leadSpace}${c.cmd} `;
                            });
                            setNewMessage(replaced);
                          }}
                          style={{
                            padding: '8px 10px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            background: isLightChat ? '#f8f9fa' : 'rgba(255,255,255,0.04)',
                            color: isLightChat ? '#1f1f1f' : '#ececec',
                            display: 'flex',
                            flexDirection: 'column',
                            transition: 'background 0.2s'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.background = isLightChat ? '#e8eaed' : '#2a2a2a'}
                          onMouseLeave={(e) => e.currentTarget.style.background = isLightChat ? '#f8f9fa' : 'rgba(255,255,255,0.04)'}
                        >
                          <span style={{ fontWeight: 'bold', fontSize: '0.85rem', color: isLightChat ? '#111315' : '#f1f3f5' }}>{c.cmd}</span>
                          <span style={{ fontSize: '0.74rem', color: isLightChat ? '#5f6368' : '#8c8c8c', marginTop: '2px' }}>{c.desc}</span>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* WhatsApp Message Field */}
                <input
                  type="text"
                  placeholder={isRecordingVoice ? "Recording..." : "Message or @ai"}
                  value={newMessage}
                  onChange={handleInputChange}
                  onFocus={() => setActiveMenuMsgId(null)}
                  onPaste={handleInputPaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  className="wa-input-field"
                  disabled={isRecordingVoice}
                />


                {/* Right side icons container */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '2px', paddingRight: '2px', flexShrink: 0 }}>
                  {/* Attachment Menu Paperclip Button */}
                  <button
                    type="button"
                    className="wa-composer-icon-btn"
                    title="Attach"
                    aria-label="Attach file"
                    onClick={(e) => { e.stopPropagation(); setShowAttachMenu(!showAttachMenu); setShowEmojiPicker(false); setShowGifPicker(false); }}
                    style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px', flexShrink: 0, position: 'relative' }}
                  >
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8696a0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
                    </svg>
                  </button>

                  <div className={`wa-dynamic-icon wa-pay-btn-wrap ${newMessage || selectedAttachment ? 'hidden' : ''}`}>
                    <button
                      type="button"
                      title="Pay"
                      onClick={(e) => { e.preventDefault(); showToast('UPI Pay feature coming soon.', 'info'); }}
                      style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px', flexShrink: 0 }}
                    >
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8696a0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6 3h12"></path>
                        <path d="M6 8h12"></path>
                        <path d="M6 13h8.5l-5 8"></path>
                        <path d="M6 13h3"></path>
                        <path d="M9 13c6.667 0 6.667-10 0-10"></path>
                      </svg>
                    </button>
                  </div>

                  <div className={`wa-dynamic-icon ${newMessage || selectedAttachment ? 'hidden' : ''}`}>
                    <button
                      type="button"
                      className="wa-composer-icon-btn"
                      title="Camera"
                      aria-label="Send image"
                      onClick={(e) => { e.preventDefault(); if (imageInputRef.current) { imageInputRef.current.click(); } }}
                      style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px', flexShrink: 0 }}
                    >
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8696a0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"></path>
                        <circle cx="12" cy="13" r="3"></circle>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>

              {/* WhatsApp Voice Mic or Send Button */}
              {(!newMessage.trim() && !selectedAttachment) ? (
                <button
                  type="button"
                  onClick={handleSendVoiceNote}
                  className={`wa-send-btn ${isRecordingVoice ? 'is-recording' : ''}`}
                  title="Send Voice Note"
                  style={isRecordingVoice ? { background: '#f43f5e', color: '#ffffff' } : undefined}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
                  </svg>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={uploading}
                  className="wa-send-btn"
                  title="Send Message"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                  </svg>
                </button>
              )}
            </form>
          </>
        )}
      </div>

      {/* WhatsApp Interactive Poll Creator Modal & Voter List Drawer */}
      <WhatsAppPollModal
        isOpen={showPollModal}
        onClose={() => setShowPollModal(false)}
        onSubmitPoll={async ({ question, options, allowMultipleAnswers }) => {
          const isGuest = !user || user.isGuest;
          if (isGuest) {
            setShowPollModal(false);
            if (onRequireAuth) onRequireAuth();
            return;
          }

          const currentAuthorId = user._id || user.id || user.email;
          const tempId = generateSecureId('poll_temp');
          const pollObj = {
            id: generateSecureId('poll'),
            question,
            options,
            allowMultipleAnswers,
            votes: [],
            createdById: currentAuthorId,
            createdByName: getSafeAuthorName(user),
            createdAt: new Date().toISOString(),
          };

          const token = localStorage.getItem('ds_ai_token');
          const headers = { 'Content-Type': 'application/json' };
          if (token) headers['Authorization'] = `Bearer ${token}`;

          const guestClientId = getGuestClientId();
          if (guestClientId) headers['X-Guest-User-Id'] = guestClientId;

          // Optimistic local state
          const optimisticPollMsg = {
            id: tempId,
            tempId: tempId,
            channel: activeChannel,
            author: getSafeAuthorName(user),
            authorId: currentAuthorId,
            avatar: user && user.name ? user.name.charAt(0).toUpperCase() : 'G',
            role: user && !user.isGuest ? (user.role === 'admin' ? 'Admin' : (user.program || 'Student')) : 'Guest User',
            content: `📊 Poll: ${question}`,
            poll: pollObj,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            rawTimestamp: new Date().toISOString(),
            status: 'sending',
            reactions: { '👍': [], '❤️': [], '😂': [], '😮': [], '😢': [], '🙏': [], '💡': [], '🔥': [], '🚀': [] }
          };
          setMessages(prev => [...prev, optimisticPollMsg]);

          try {
            const res = await fetch('/api/chat/messages', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                tempId: tempId,
                channel: activeChannel,
                content: `📊 Poll: ${question}`,
                poll: pollObj,
                authorName: getSafeAuthorName(user),
                authorId: currentAuthorId
              })
            });

            if (res.ok) {
              const data = await res.json();
              if (data.success && data.message) {
                setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId || m.id === data.message.id) ? { ...data.message, status: 'sent' } : m));
              }
            }
          } catch (e) {
            console.error('Failed to post poll message:', e);
          }
        }}
      />

      <WhatsAppVoterListDrawer
        isOpen={Boolean(activeVoterDrawerPoll)}
        onClose={() => setActiveVoterDrawerPoll(null)}
        poll={activeVoterDrawerPoll}
      />

      {/* Forward Message Modal */}
      <ForwardMessageModal
        isOpen={Boolean(forwardModalMsg)}
        message={forwardModalMsg}
        onClose={() => setForwardModalMsg(null)}
        onForward={(msg, channels) => {
          if (msg && msg._bulk && msg._msgs) {
            // Bulk forward
            const currentAuthorId = user && !user.isGuest ? (user._id || user.id || user.email) : getGuestClientId();
            const now = Date.now();
            const allForwarded = [];
            msg._msgs.forEach((m, mi) => {
              channels.forEach((ch, ci) => {
                allForwarded.push({
                  ...m,
                  id: String(now + mi * 100 + ci),
                  channel: ch,
                  author: getSafeAuthorName(user),
                  authorId: currentAuthorId,
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  isForwarded: true,
                  replyTo: null
                });
              });
            });
            setMessages(prev => [...prev, ...allForwarded]);
            showToast(`${msg._msgs.length} message(s) forwarded to ${channels.length} channel(s)`, 'success');
            handleExitSelectionMode();
          } else {
            handleDoForward(msg, channels);
          }
          setForwardModalMsg(null);
        }}
      />


      {/* Ask vitChat AI Assistant Modal */}
      {vitchatAiModalMessage && (
        <div className="aurora-modal-overlay" onClick={() => setvitchatAiModalMessage(null)} style={{ zIndex: 99999 }}>
          <div className="aurora-modal-card glass-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px', padding: '1.6rem', borderRadius: '16px', background: 'rgba(14,14,18,0.95)', backdropFilter: 'blur(20px)', color: '#f4f4f5', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles size={17} strokeWidth={1.85} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#ffffff' }}>vitChat AI Assistant Analysis</h3>
              </div>
              <button onClick={() => setvitchatAiModalMessage(null)} aria-label="Close AI assistant modal" style={{ background: 'none', border: 'none', color: '#a1a1aa', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><X size={16} strokeWidth={2} /></button>
            </div>
            
            <div style={{ background: 'rgba(255,255,255,0.04)', padding: '0.85rem 1rem', borderRadius: '10px', fontSize: '0.85rem', color: '#a1a1aa', marginBottom: '1rem', borderLeft: '3px solid rgba(255,255,255,0.4)' }}>
              <div style={{ fontWeight: 700, color: '#f4f4f5', marginBottom: '0.2rem' }}>Target Message ({vitchatAiModalMessage.author}):</div>
              "{vitchatAiModalMessage.content || 'Attachment / Media'}"
            </div>

            <div style={{ fontSize: '0.88rem', color: '#f4f4f5', lineHeight: 1.6, background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }}>
              {isVitchatAiLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#e4e4e7' }}>
                  <Sparkles size={15} strokeWidth={1.85} /> Analyzing message...
                </div>
              ) : vitchatAiAnalysis?.error ? (
                <div style={{ color: '#fb7185', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><AlertTriangle size={15} strokeWidth={1.85} /> {vitchatAiAnalysis.error}</div>
              ) : vitchatAiAnalysis ? (
                <>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}><Sparkles size={14} strokeWidth={1.85} /> {vitchatAiAnalysis.summary || 'Smart Insights'}:</strong>
                  <div style={{ margin: '0.5rem 0 0 0', color: '#aebac1' }}>
                    {vitchatAiAnalysis.aiResponse}
                    <br /><br />
                    {vitchatAiAnalysis.quickReplies && vitchatAiAnalysis.quickReplies.length > 0 && (
                      <>
                        <strong>Suggested Quick Replies:</strong>
                        <ul style={{ margin: '0.25rem 0 0 0', paddingLeft: '1.2rem' }}>
                          {vitchatAiAnalysis.quickReplies.map((reply, idx) => (
                            <li key={idx} style={{ cursor: 'pointer', color: '#00a884', textDecoration: 'underline' }} onClick={() => {
                                setNewMessage(`Replying to ${vitchatAiModalMessage.author}: ${reply}`);
                                setvitchatAiModalMessage(null);
                            }}>
                                "{reply}"
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ color: '#8696a0' }}>Waiting for AI...</div>
              )}
            </div>

            <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              {vitchatAiAnalysis?.quickReplies && vitchatAiAnalysis.quickReplies.length > 0 && (
                <button
                  disabled={isVitchatAiLoading}
                  onClick={() => {
                    setNewMessage(`Replying to ${vitchatAiModalMessage.author}: ${vitchatAiAnalysis.quickReplies[0]}`);
                    setvitchatAiModalMessage(null);
                  }}
                  style={{ padding: '0.5rem 1rem', background: '#00a884', color: '#ffffff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: isVitchatAiLoading ? 'not-allowed' : 'pointer', fontSize: '0.84rem', opacity: isVitchatAiLoading ? 0.7 : 1 }}
                >
                  Use First Quick Reply
                </button>
              )}
              <button
                onClick={() => setvitchatAiModalMessage(null)}
                style={{ padding: '0.5rem 1rem', background: 'rgba(255,255,255,0.08)', color: '#e9edef', border: 'none', borderRadius: '8px', fontWeight: 600, cursor: 'pointer', fontSize: '0.84rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Message Modal */}
      {reportModalMessage && (
        <ReportMessageModal
          message={reportModalMessage}
          currentUser={user}
          onClose={() => setReportModalMessage(null)}
          onSubmit={async (reason, details) => {
            const token = localStorage.getItem('ds_ai_token');
            try {
              const res = await fetch('/api/chat/report', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                  messageId: reportModalMessage.id,
                  reason,
                  details,
                  channel: activeChannel,
                  reportedUser: reportModalMessage.author,
                  reportedUserId: reportModalMessage.authorId,
                  messageContent: reportModalMessage.content || ''
                })
              });
              if (res.ok) {
                showToast('Report submitted to moderators', 'success', 3500);
              } else {
                const err = await res.json().catch(() => ({}));
                showToast(err.error || 'Could not submit report.', 'error');
              }
            } catch {
              showToast('Network error submitting report.', 'error');
            }
            setReportModalMessage(null);
          }}
        />
      )}



      {/* Multi-Select Messages Floating Bar */}
      {(isSelectionMode || selectedMsgIds.length > 0) && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 99999,
          background: 'rgba(10, 11, 14, 0.88)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '30px',
          padding: '0.6rem 1.2rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.85rem',
          boxShadow: '0 12px 35px rgba(0,0,0,0.75)',
          backdropFilter: 'blur(20px) saturate(140%)',
          color: '#e9edef',
          maxWidth: '92vw',
          flexWrap: 'wrap',
          justifyContent: 'center'
        }}>
          {/* Selected Count */}
          <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#ffffff', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ background: 'rgba(255, 255, 255, 0.08)', padding: '0.15rem 0.55rem', borderRadius: '12px' }}>
              {selectedMsgIds.length} selected
            </span>
          </span>

          <div style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.15)' }} />

          {/* Select All / Deselect All Button */}
          <button
            type="button"
            onClick={handleSelectAll}
            style={{
              background: selectedMsgIds.length === filteredMessages.length && filteredMessages.length > 0 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '18px',
              color: '#e9edef',
              padding: '0.4rem 0.8rem',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.8rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              transition: 'all 0.15s ease'
            }}
            title="Select or deselect all visible messages"
          >
            {selectedMsgIds.length === filteredMessages.length && filteredMessages.length > 0 ? <Check size={14} strokeWidth={1.75} /> : <CheckSquare size={14} strokeWidth={1.75} />}
            <span>{selectedMsgIds.length === filteredMessages.length && filteredMessages.length > 0 ? 'Deselect All' : 'Select All'}</span>
          </button>

          {/* Bulk Copy Button */}
          <button
            type="button"
            onClick={handleBulkCopy}
            disabled={selectedMsgIds.length === 0}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '18px',
              color: selectedMsgIds.length > 0 ? '#e9edef' : '#667781',
              padding: '0.4rem 0.8rem',
              cursor: selectedMsgIds.length > 0 ? 'pointer' : 'not-allowed',
              fontWeight: 600,
              fontSize: '0.8rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              opacity: selectedMsgIds.length > 0 ? 1 : 0.5,
              transition: 'all 0.15s ease'
            }}
            title="Copy selected messages to clipboard"
          >
            <Copy size={14} strokeWidth={1.75} />
            <span>Bulk Copy</span>
          </button>

          {/* Bulk Forward Button */}
          <button
            type="button"
            onClick={handleBulkForward}
            disabled={selectedMsgIds.length === 0}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '18px',
              color: selectedMsgIds.length > 0 ? '#e9edef' : '#667781',
              padding: '0.4rem 0.8rem',
              cursor: selectedMsgIds.length > 0 ? 'pointer' : 'not-allowed',
              fontWeight: 600,
              fontSize: '0.8rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              opacity: selectedMsgIds.length > 0 ? 1 : 0.5,
              transition: 'all 0.15s ease'
            }}
            title="Forward selected messages to another channel"
          >
            <Forward size={14} strokeWidth={1.75} />
            <span>Bulk Forward</span>
          </button>

          {/* Bulk Delete Button */}
          <button
            type="button"
            onClick={handleBulkDelete}
            disabled={selectedMsgIds.length === 0}
            style={{
              background: 'rgba(244, 63, 94, 0.15)',
              border: '1px solid rgba(244, 63, 94, 0.3)',
              borderRadius: '18px',
              color: selectedMsgIds.length > 0 ? '#fb7185' : '#667781',
              padding: '0.4rem 0.8rem',
              cursor: selectedMsgIds.length > 0 ? 'pointer' : 'not-allowed',
              fontWeight: 600,
              fontSize: '0.8rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              opacity: selectedMsgIds.length > 0 ? 1 : 0.5,
              transition: 'all 0.15s ease'
            }}
            title="Delete selected messages"
          >
            <Trash2 size={14} strokeWidth={1.75} />
            <span>Bulk Delete</span>
          </button>

          <div style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.15)' }} />

          {/* Close / Exit Selection Mode Button */}
          <button
            type="button"
            onClick={handleExitSelectionMode}
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: 'none',
              color: '#8696a0',
              borderRadius: '50%',
              width: '24px',
              height: '24px',
              cursor: 'pointer',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease'
            }}
            title="Exit selection mode"
            aria-label="Exit selection mode"
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Campus Status Modal */}
      {showStatusModal && (
        <div className="aurora-modal-overlay" onClick={() => setShowStatusModal(false)} style={{ zIndex: 99999 }}>
          <div className="aurora-modal-card glass-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px', padding: '1.5rem', borderRadius: '16px', background: 'rgba(10, 11, 14, 0.92)', border: '1px solid rgba(255,255,255,0.1)', backdropFilter: 'blur(24px) saturate(140%)', color: '#e9edef' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><CircleDashed size={18} strokeWidth={1.75} /> Campus Stories & Status</h3>
              <button type="button" aria-label="Close" onClick={() => setShowStatusModal(false)} style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', display: 'flex' }}><X size={18} strokeWidth={1.75} /></button>
            </div>
            <div style={{ textAlign: 'center', padding: '1.5rem', color: '#8696a0', fontSize: '0.88rem' }}>
              <span>No active campus stories at the moment.</span>
            </div>
          </div>
        </div>
      )}

      {/* User Profile Drawer */}
      {showProfileDrawer && (
        <div className="aurora-modal-overlay" onClick={() => setShowProfileDrawer(false)} style={{ zIndex: 99999 }}>
          <div className="aurora-modal-card glass-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '380px', padding: '1.5rem', borderRadius: '16px', background: '#111b21', color: '#e9edef', textAlign: 'center' }}>
            <div className="wa-user-avatar" style={{ width: '64px', height: '64px', fontSize: '1.8rem', margin: '0 auto 0.75rem auto' }}>
              {user && user.name ? user.name.charAt(0).toUpperCase() : 'G'}
            </div>
            <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.2rem', fontWeight: 800 }}>
              {getSafeAuthorName(user)}
            </h3>
            <span style={{ fontSize: '0.78rem', background: 'rgba(0,168,132,0.2)', color: '#00a884', padding: '0.2rem 0.6rem', borderRadius: '12px', fontWeight: 700 }}>
              {user && !user.isGuest ? (user.program || 'Verified Student') : 'Guest Account Mode'}
            </span>
            <p style={{ fontSize: '0.82rem', color: '#8696a0', marginTop: '1rem', lineHeight: 1.4 }}>
              {user && !user.isGuest ? 'Access to all student community channels unlocked.' : 'Guest accounts can send messages in #general. Log in to unlock specialized doubt solvers and trade markets.'}
            </p>
            {isGuestUser ? (
              <button 
                onClick={() => { setShowProfileDrawer(false); if (onRequireAuth) onRequireAuth(); }}
                style={{ width: '100%', marginTop: '0.75rem', padding: '0.65rem', borderRadius: '10px', background: '#00a884', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}
              >
                Log In / Create Account
              </button>
            ) : (
              <button 
                onClick={() => {
                  setShowProfileDrawer(false);
                  if (onLogout) {
                    onLogout();
                  } else {
                    localStorage.removeItem('ds_ai_token');
                    window.location.reload();
                  }
                }}
                style={{ width: '100%', marginTop: '0.75rem', padding: '0.65rem', borderRadius: '10px', background: 'rgba(244,63,94,0.2)', color: '#fb7185', border: '1px solid rgba(244,63,94,0.3)', fontWeight: 700, cursor: 'pointer' }}
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      )}

      {/* Channel Info Modal */}
      {showChannelInfoModal && (
        <div className="aurora-modal-overlay" onClick={() => setShowChannelInfoModal(false)} style={{ zIndex: 99999 }}>
          <div className="aurora-modal-card glass-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px', padding: '1.5rem', borderRadius: '16px', background: '#111b21', color: '#e9edef', textAlign: 'center' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#2a3942', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', margin: '0 auto 0.75rem auto', color: '#f1f3f5' }}>
              {activeChannelObj.id?.startsWith('dm_')
                ? (activeChannelObj.name?.charAt(0)?.toUpperCase() || 'D')
                : <ChannelIcon iconKey={activeChannelObj.iconKey} size={24} />}
            </div>
            <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.25rem', fontWeight: 800 }}>
              {activeChannelObj.id.startsWith('dm_') ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
                  <span>{activeChannelObj.name}</span>
                  <span style={{ fontSize: '0.9rem', padding: '0.2rem 0.6rem', borderRadius: '6px', background: 'rgba(0,168,132,0.18)', color: '#00a884', fontWeight: 700 }}>
                    {activeChannelObj.regNo}
                  </span>
                </div>
              ) : `#${activeChannelObj.label}`}
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#8696a0', margin: '0 0 1rem 0' }}>
              {activeChannelObj.id.startsWith('dm_') ? 'Private chat' : activeChannelObj.desc}
            </p>
            <div style={{ background: '#202c33', borderRadius: '10px', padding: '0.85rem', textAlign: 'left', fontSize: '0.82rem', color: '#aebac1' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}><Users size={14} strokeWidth={1.75} /> {onlineStats.totalMembers} {onlineStats.totalMembers === 1 ? 'Member' : 'Members'} ({onlineStats.onlineCount} Active Online)</div>
              <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}><Zap size={14} strokeWidth={1.75} /> Real-time Peer Discussion</div>
              <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}><FileText size={14} strokeWidth={1.75} /> PYQ & Notes attachments supported</div>
              <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#00a884' }}><Lock size={14} strokeWidth={1.75} /> AES-256-GCM encrypted at rest · TLS in transit</div>
            </div>
            <button 
              onClick={() => setShowChannelInfoModal(false)}
              style={{ width: '100%', marginTop: '1rem', padding: '0.6rem', borderRadius: '10px', background: '#2a3942', color: '#e9edef', border: 'none', fontWeight: 700, cursor: 'pointer' }}
            >
              Close Info
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen WhatsApp Image & GIF Viewer */}
      {previewImageModal && (
        <WhatsAppImageViewer
          media={previewImageModal}
          galleryItems={channelMediaGallery}
          token={(() => {
            try { return localStorage.getItem('ds_ai_token') || ''; } catch { return ''; }
          })()}
          onClose={() => setPreviewImageModal(null)}
          onNotify={(msg, type) => showToast(msg, type)}
        />
      )}

      {/* Start New Private Chat Modal */}
      {showNewDmModal && (
        <div className="aurora-modal-overlay" onClick={() => setShowNewDmModal(false)} style={{ zIndex: 99999, padding: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="aurora-modal-card glass-panel" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '440px', padding: '1.25rem 1.1rem', borderRadius: '18px', background: 'rgba(10, 11, 14, 0.9)', backdropFilter: 'blur(28px) saturate(140%)', WebkitBackdropFilter: 'blur(28px) saturate(140%)', color: '#e9edef', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 25px 60px rgba(0,0,0,0.85)', boxSizing: 'border-box', maxHeight: '90dvh', overflowY: 'auto', overflowX: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><UserPlus size={17} strokeWidth={1.75} /></span>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#e9edef' }}>Start Private Chat</h3>
                  <p style={{ margin: 0, fontSize: '0.73rem', color: '#8696a0' }}>Enter student's Registration Number</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setShowNewDmModal(false);
                  setSearchedStudent(null);
                  setSearchRegNo('');
                  setSearchError('');
                }} 
                type="button"
                aria-label="Close"
                style={{ background: 'rgba(255,255,255,0.06)', border: 'none', color: '#8696a0', width: '28px', height: '28px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
              >
                <X size={15} strokeWidth={1.75} />
              </button>
            </div>

            {/* Registration Number Search Input */}
            <div style={{ marginBottom: '1.1rem' }}>
              <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#8696a0', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Student Registration Number
              </label>
              <div style={{ display: 'flex', gap: '0.5rem', width: '100%', minWidth: 0 }}>
                <input
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  placeholder="e.g. 23BCE10001"
                  value={searchRegNo}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setSearchRegNo(val);
                    if (val.length >= 8) {
                      handleSearchStudent(val);
                    } else {
                      setSearchedStudent(null);
                      setSearchError('');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchStudent(searchRegNo);
                    }
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '0.65rem 0.8rem',
                    background: 'rgba(255,255,255,0.04)',
                    border: searchError ? '1px solid rgba(239, 68, 68, 0.5)' : searchedStudent ? '1px solid rgba(255, 255, 255, 0.45)' : '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    color: '#e9edef',
                    fontSize: '0.9rem',
                    fontWeight: 700,
                    letterSpacing: '1px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => handleSearchStudent(searchRegNo)}
                  disabled={isSearchingStudent || !searchRegNo.trim()}
                  style={{
                    padding: '0.65rem 0.85rem',
                    background: '#ffffff',
                    color: '#050507',
                    border: 'none',
                    borderRadius: '10px',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: searchRegNo.trim() && !isSearchingStudent ? 'pointer' : 'not-allowed',
                    opacity: searchRegNo.trim() && !isSearchingStudent ? 1 : 0.6,
                    whiteSpace: 'nowrap',
                    flexShrink: 0
                  }}
                >
                  {isSearchingStudent ? 'Verifying...' : 'Verify'}
                </button>
              </div>
              {searchError && (
                <div style={{
                  marginTop: '0.65rem',
                  padding: '0.7rem 0.85rem',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  borderRadius: '10px',
                  color: '#fca5a5',
                  fontSize: '0.8rem',
                  lineHeight: 1.4,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.5rem'
                }}>
                  <AlertTriangle size={16} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: '1px' }} />
                  <div>
                    <div style={{ fontWeight: 800, color: '#f87171', fontSize: '0.82rem' }}>User Not Found</div>
                    <div style={{ fontSize: '0.76rem', color: '#fecaca', marginTop: '0.15rem' }}>
                      {searchError}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Verified Student Preview Card */}
            {searchedStudent && (
              <div style={{
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.16)',
                borderRadius: '12px',
                padding: '0.85rem 0.95rem',
                marginBottom: '1.1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem'
              }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.12)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  flexShrink: 0
                }}>
                  {searchedStudent.avatar || searchedStudent.name?.charAt(0) || <User size={18} strokeWidth={1.75} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#e9edef', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{searchedStudent.name}</span>
                    <span style={{ fontSize: '0.66rem', color: '#ffffff', background: 'rgba(255,255,255,0.1)', padding: '1px 6px', borderRadius: '4px', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}><Check size={10} strokeWidth={2.25} /> Verified</span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#8696a0', marginTop: '0.1rem' }}>
                    <span style={{ fontWeight: 700, color: '#e9edef' }}>{searchedStudent.regNo}</span> • {searchedStudent.program}
                  </div>
                </div>
              </div>
            )}

            {/* Initial Message Input */}
            {searchedStudent && (
              <div style={{ marginBottom: '1.1rem' }}>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#8696a0', marginBottom: '0.35rem' }}>
                  Initial Greeting / Reason to Connect (Optional)
                </label>
                <textarea
                  placeholder="e.g. Hey! Saw your post in #exam-prep, let's discuss CAT-2..."
                  value={dmInitialMessage}
                  onChange={(e) => setDmInitialMessage(e.target.value)}
                  rows={2}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    color: '#e9edef',
                    fontSize: '0.84rem',
                    outline: 'none',
                    resize: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => {
                  setShowNewDmModal(false);
                  setSearchedStudent(null);
                  setSearchRegNo('');
                  setSearchError('');
                }}
                style={{
                  padding: '0.6rem 1.1rem',
                  borderRadius: '10px',
                  background: 'transparent',
                  color: '#8696a0',
                  border: '1px solid rgba(255,255,255,0.12)',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendChatRequest}
                disabled={!searchedStudent || isSendingDmRequest}
                style={{
                  padding: '0.6rem 1.1rem',
                  borderRadius: '10px',
                  background: '#ffffff',
                  color: '#050507',
                  border: 'none',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  cursor: searchedStudent && !isSendingDmRequest ? 'pointer' : 'not-allowed',
                  opacity: searchedStudent && !isSendingDmRequest ? 1 : 0.6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                {isSendingDmRequest ? 'Sending...' : <><Send size={14} strokeWidth={1.75} /> Send Request</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin-Only Community Moderation, Clear Chat & User Titles Modal */}
      {isAdmin && showAdminModModal && (
        <div className="aurora-modal-overlay" onClick={() => setShowAdminModModal(false)} style={{ zIndex: 99999 }}>
          <div
            className="aurora-modal-card glass-panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '580px',
              maxHeight: '86dvh',
              overflowY: 'auto',
              padding: '1.4rem',
              borderRadius: '18px',
              background: 'rgba(10, 12, 18, 0.96)',
              backdropFilter: 'blur(28px) saturate(140%)',
              WebkitBackdropFilter: 'blur(28px) saturate(140%)',
              color: '#f1f5f9',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.85)',
              boxSizing: 'border-box'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span style={{ width: '36px', height: '36px', borderRadius: '10px', background: isLightChat ? '#f1f3f4' : '#252525', border: isLightChat ? '1px solid #d1d5db' : '1px solid #383838', color: isLightChat ? '#1f1f1f' : '#ececec', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Shield size={18} strokeWidth={2} />
                </span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: isLightChat ? '#111315' : '#ececec' }}>Admin Moderation &amp; Titles</h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: isLightChat ? '#5f6368' : '#8c8c8c' }}>Chat wipe, Watcher AI shadow bans, and custom user title badges</p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  title="Refresh"
                  onClick={() => { fetchWatcherStatus(); fetchAdminTitles(titleSearchQuery); }}
                  disabled={isLoadingWatcher}
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#cbd5e1', padding: '0.35rem', cursor: 'pointer', display: 'inline-flex' }}
                >
                  <RefreshCw size={15} strokeWidth={1.85} />
                </button>
                <button type="button" aria-label="Close" onClick={() => setShowAdminModModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'flex' }}>
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
            </div>

            {/* Tab Switcher */}
            <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '1rem', background: 'rgba(255,255,255,0.03)', padding: '0.3rem', borderRadius: '11px', border: '1px solid rgba(255,255,255,0.07)' }}>
              <button
                type="button"
                onClick={() => setAdminModTab('moderation')}
                style={{
                  flex: 1,
                  padding: '0.48rem 0.7rem',
                  borderRadius: '8px',
                  border: adminModTab === 'moderation' ? (isLightChat ? '1px solid #d1d5db' : '1px solid #3d3d3d') : '1px solid transparent',
                  background: adminModTab === 'moderation' ? (isLightChat ? '#ffffff' : '#2a2a2a') : 'transparent',
                  color: adminModTab === 'moderation' ? (isLightChat ? '#111315' : '#ececec') : (isLightChat ? '#5f6368' : '#8c8c8c'),
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.38rem'
                }}
              >
                <Shield size={14} strokeWidth={2} /> Moderation &amp; Clear Chat
              </button>
              <button
                type="button"
                onClick={() => { setAdminModTab('titles'); fetchAdminTitles(titleSearchQuery); }}
                style={{
                  flex: 1,
                  padding: '0.48rem 0.7rem',
                  borderRadius: '8px',
                  border: adminModTab === 'titles' ? (isLightChat ? '1px solid #d1d5db' : '1px solid #3d3d3d') : '1px solid transparent',
                  background: adminModTab === 'titles' ? (isLightChat ? '#ffffff' : '#2a2a2a') : 'transparent',
                  color: adminModTab === 'titles' ? (isLightChat ? '#111315' : '#ececec') : (isLightChat ? '#5f6368' : '#8c8c8c'),
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.38rem'
                }}
              >
                <Award size={14} strokeWidth={2} /> User Titles ({titledUsers.length})
              </button>
            </div>

            {adminModTab === 'moderation' ? (
              <>
                {/* Section 1: Admin Chat Wipe Controls with reliable inline 2-click confirm */}
                <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.28)', borderRadius: '12px', padding: '0.95rem 1rem', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.4rem', color: '#fda4af', fontWeight: 700, fontSize: '0.86rem' }}>
                    <Trash2 size={15} strokeWidth={2} /> Global Chat Cleanup (Admin Only)
                  </div>
                  <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.76rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                    Permanently deletes messages from MongoDB, Redis, server memory, and all live connected browsers.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                    {confirmClearScope === 'channel' ? (
                      <div style={{ flex: '1 1 180px', display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          disabled={isClearingChats}
                          onClick={() => handleAdminClearChats('channel', { skipDialog: true })}
                          style={{ flex: 1, padding: '0.55rem 0.7rem', borderRadius: '10px', background: '#dc2626', border: '1px solid #f87171', color: '#fff', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          {isClearingChats ? 'Clearing...' : `Confirm Clear #${activeChannelObj.label}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearScope(null)}
                          style={{ padding: '0.55rem 0.65rem', borderRadius: '10px', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#cbd5e1', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isClearingChats}
                        onClick={() => setConfirmClearScope('channel')}
                        style={{
                          flex: '1 1 170px',
                          padding: '0.55rem 0.8rem',
                          borderRadius: '10px',
                          background: 'rgba(255,255,255,0.06)',
                          border: '1px solid rgba(255,255,255,0.14)',
                          color: '#f1f5f9',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: isClearingChats ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.85} />
                        Clear #{activeChannelObj.label}
                      </button>
                    )}

                    {confirmClearScope === 'all' ? (
                      <div style={{ flex: '1 1 200px', display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          disabled={isClearingChats}
                          onClick={() => handleAdminClearChats('all', { skipDialog: true })}
                          style={{ flex: 1, padding: '0.55rem 0.7rem', borderRadius: '10px', background: '#b91c1c', border: '1px solid #fca5a5', color: '#fff', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          {isClearingChats ? 'Wiping...' : 'Yes, Wipe ALL Chats Now'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearScope(null)}
                          style={{ padding: '0.55rem 0.65rem', borderRadius: '10px', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#cbd5e1', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isClearingChats}
                        onClick={() => setConfirmClearScope('all')}
                        style={{
                          flex: '1 1 190px',
                          padding: '0.55rem 0.8rem',
                          borderRadius: '10px',
                          background: 'linear-gradient(135deg, #dc2626, #b91c1c)',
                          border: '1px solid rgba(248, 113, 113, 0.45)',
                          color: '#ffffff',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: isClearingChats ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <AlertTriangle size={14} strokeWidth={2} />
                        Clear ALL Channels &amp; Redis
                      </button>
                    )}
                  </div>
                </div>

                {/* Section 2: Manual Shadow Ban Form */}
                <form onSubmit={handleAdminManualShadowBan} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.9rem 1rem', marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#e2e8f0', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Lock size={14} strokeWidth={2} /> Apply Shadow Ban (Notifies User)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 95px', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <input
                      type="text"
                      placeholder="RegNo, Email, or User ID"
                      value={banUserInput}
                      onChange={(e) => setBanUserInput(e.target.value)}
                      style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', background: isLightChat ? '#ffffff' : '#141414', border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333', color: isLightChat ? '#1f1f1f' : '#ececec', fontSize: '0.8rem' }}
                    />
                    <input
                      type="number"
                      min="5"
                      max="43200"
                      placeholder="Mins"
                      value={banDurationInput}
                      onChange={(e) => setBanDurationInput(e.target.value)}
                      title="Duration in minutes"
                      style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', background: isLightChat ? '#ffffff' : '#141414', border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333', color: isLightChat ? '#1f1f1f' : '#ececec', fontSize: '0.8rem' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <input
                      type="text"
                      placeholder="Reason (e.g. Spamming or formatted profanity)"
                      value={banReasonInput}
                      onChange={(e) => setBanReasonInput(e.target.value)}
                      style={{ flex: 1, padding: '0.5rem 0.65rem', borderRadius: '8px', background: isLightChat ? '#ffffff' : '#141414', border: isLightChat ? '1px solid #d1d5db' : '1px solid #333333', color: isLightChat ? '#1f1f1f' : '#ececec', fontSize: '0.8rem' }}
                    />
                    <button
                      type="submit"
                      disabled={isSubmittingBan || !banUserInput.trim()}
                      style={{ padding: '0.5rem 0.85rem', borderRadius: '8px', background: isLightChat ? '#1f1f1f' : '#f1f3f5', border: 'none', color: isLightChat ? '#ffffff' : '#141416', fontWeight: 700, fontSize: '0.8rem', cursor: isSubmittingBan ? 'not-allowed' : 'pointer' }}
                    >
                      {isSubmittingBan ? 'Banning...' : 'Shadow Ban'}
                    </button>
                  </div>
                </form>

                {/* Section 3: Active Shadow Bans */}
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#93c5fd', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Active Shadow Bans ({watcherStatus?.activeShadowBans?.length || 0})</span>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>
                      Watcher AI: {watcherStatus?.aiModelReady ? 'Hybrid + LLM Ready' : 'Deterministic Active'}
                    </span>
                  </div>
                  {isLoadingWatcher && !watcherStatus ? (
                    <div style={{ padding: '0.9rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>Loading Watcher AI telemetry...</div>
                  ) : (!watcherStatus?.activeShadowBans || watcherStatus.activeShadowBans.length === 0) ? (
                    <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)', color: '#94a3b8', fontSize: '0.78rem', textAlign: 'center' }}>
                      No users are currently shadow-banned.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {watcherStatus.activeShadowBans.map((ban) => (
                        <div key={ban.userId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', padding: '0.65rem 0.8rem', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f8fafc' }}>
                              {ban.username || ban.userId} <span style={{ fontSize: '0.7rem', color: '#fca5a5', fontWeight: 600 }}>({ban.violationType})</span>
                            </div>
                            <div style={{ fontSize: '0.73rem', color: '#94a3b8', marginTop: '2px' }}>
                              {ban.reason} • Offense #{ban.offenseCount || 1} • Expires {ban.expiresAt ? new Date(ban.expiresAt).toLocaleString() : 'Never'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAdminUnban(ban.userId)}
                            style={{ padding: '0.35rem 0.65rem', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(16, 185, 129, 0.35)', color: '#6ee7b7', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                          >
                            Unban
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Section 4: Recent Community Watcher Logs */}
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '0.45rem' }}>
                    Recent Watcher AI Logs ({watcherStatus?.recentLogs?.length || 0})
                  </div>
                  {(!watcherStatus?.recentLogs || watcherStatus.recentLogs.length === 0) ? (
                    <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', color: '#64748b', fontSize: '0.76rem', textAlign: 'center' }}>
                      No moderation events logged yet.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '180px', overflowY: 'auto' }}>
                      {watcherStatus.recentLogs.slice(0, 15).map((log, idx) => (
                        <div key={log.id || idx} style={{ padding: '0.55rem 0.7rem', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', fontSize: '0.74rem', color: '#cbd5e1' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <strong style={{ color: log.action === 'shadow_ban_lifted' ? '#6ee7b7' : '#fda4af' }}>
                              {log.action} · {log.username || log.userId}
                            </strong>
                            <span style={{ color: '#64748b', fontSize: '0.68rem' }}>
                              {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ''}
                            </span>
                          </div>
                          <div style={{ color: '#94a3b8', marginTop: '2px' }}>{log.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Tab 2: Admin Custom User Titles Manager */
              <div>
                {/* Quick Student Search */}
                <div style={{ marginBottom: '0.85rem' }}>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', marginBottom: '0.35rem' }}>
                    Search Student (Name, RegNo, or Email)
                  </label>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <input
                      type="text"
                      placeholder="e.g. 25MIP10104 or Aditya"
                      value={titleSearchQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTitleSearchQuery(val);
                        if (val.trim().length >= 2) fetchAdminTitles(val);
                        else setTitleSearchResults([]);
                      }}
                      style={{ flex: 1, padding: '0.5rem 0.7rem', borderRadius: '8px', background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(255,255,255,0.12)', color: '#f8fafc', fontSize: '0.8rem' }}
                    />
                  </div>
                  {titleSearchResults.length > 0 && (
                    <div style={{ marginTop: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', maxHeight: '140px', overflowY: 'auto' }}>
                      {titleSearchResults.map((u) => (
                        <button
                          key={u.userId}
                          type="button"
                          onClick={() => {
                            setTitleTargetInput(u.regNo || u.email || u.userId);
                            if (u.customTitle?.text) setTitleTextInput(u.customTitle.text);
                            if (u.customTitle?.color) setTitleColorInput(u.customTitle.color);
                            setTitleSearchResults([]);
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '0.45rem 0.65rem',
                            borderRadius: '8px',
                            background: 'rgba(59,130,246,0.08)',
                            border: '1px solid rgba(59,130,246,0.22)',
                            color: '#f1f5f9',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: '0.77rem'
                          }}
                        >
                          <span><strong>{u.name}</strong> · {u.regNo || u.email}</span>
                          {u.customTitle?.text && (
                            <span style={{ fontSize: '0.66rem', padding: '0.08rem 0.4rem', borderRadius: '999px', background: `${u.customTitle.color}22`, color: u.customTitle.color, border: `1px solid ${u.customTitle.color}55`, fontWeight: 700 }}>
                              {u.customTitle.text}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Grant Title Form */}
                <form onSubmit={handleAdminGrantTitle} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.95rem 1rem', marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fcd34d', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Award size={15} strokeWidth={2} /> Assign Custom Title Badge
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.55rem' }}>
                    <input
                      type="text"
                      placeholder="Target RegNo / Email / ID"
                      value={titleTargetInput}
                      onChange={(e) => setTitleTargetInput(e.target.value)}
                      style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(255,255,255,0.12)', color: '#f8fafc', fontSize: '0.8rem' }}
                    />
                    <input
                      type="text"
                      maxLength={28}
                      placeholder="Title (e.g. Campus Legend)"
                      value={titleTextInput}
                      onChange={(e) => setTitleTextInput(e.target.value)}
                      style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(255,255,255,0.12)', color: '#f8fafc', fontSize: '0.8rem' }}
                    />
                  </div>

                  {/* Quick Title Presets */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.65rem' }}>
                    {['Campus Legend', 'OG Member', 'PYQ Hero', 'Moderator', 'Top Helper', 'Roast King'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTitleTextInput(preset)}
                        style={{
                          padding: '0.22rem 0.55rem',
                          borderRadius: '999px',
                          background: titleTextInput === preset ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.05)',
                          border: titleTextInput === preset ? '1px solid rgba(245,158,11,0.5)' : '1px solid rgba(255,255,255,0.1)',
                          color: titleTextInput === preset ? '#fcd34d' : '#cbd5e1',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  {/* Color Swatches + Live Preview + Submit */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      {['#f59e0b', '#3b82f6', '#10b981', '#f43f5e', '#a855f7', '#06b6d4'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setTitleColorInput(hex)}
                          aria-label={`Color ${hex}`}
                          style={{
                            width: '20px',
                            height: '20px',
                            borderRadius: '50%',
                            background: hex,
                            border: titleColorInput === hex ? '2px solid #ffffff' : '2px solid transparent',
                            cursor: 'pointer',
                            padding: 0
                          }}
                        />
                      ))}
                      {titleTextInput.trim() && (
                        <span
                          style={{
                            marginLeft: '0.4rem',
                            fontSize: '0.66rem',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '999px',
                            background: `${titleColorInput}22`,
                            color: titleColorInput,
                            border: `1px solid ${titleColorInput}55`,
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.22rem'
                          }}
                        >
                          <Award size={10} strokeWidth={2.2} />
                          {titleTextInput.trim()}
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={isSavingTitle || !titleTargetInput.trim() || !titleTextInput.trim()}
                      style={{
                        padding: '0.5rem 0.9rem',
                        borderRadius: '8px',
                        background: '#d97706',
                        border: 'none',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: isSavingTitle ? 'not-allowed' : 'pointer'
                      }}
                    >
                      {isSavingTitle ? 'Saving...' : 'Grant Title'}
                    </button>
                  </div>
                </form>

                {/* Active Titled Users List */}
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '0.45rem' }}>
                    Users With Custom Titles ({titledUsers.length})
                  </div>
                  {titledUsers.length === 0 ? (
                    <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(255,255,255,0.025)', color: '#64748b', fontSize: '0.78rem', textAlign: 'center' }}>
                      No custom titles assigned yet.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '220px', overflowY: 'auto' }}>
                      {titledUsers.map((u) => (
                        <div key={u.userId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', padding: '0.6rem 0.8rem', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.82rem', color: '#f8fafc' }}>{u.name}</strong>
                              {u.customTitle?.text && (
                                <span
                                  style={{
                                    fontSize: '0.64rem',
                                    padding: '0.08rem 0.42rem',
                                    borderRadius: '999px',
                                    background: `${u.customTitle.color || '#f59e0b'}22`,
                                    color: u.customTitle.color || '#f59e0b',
                                    border: `1px solid ${u.customTitle.color || '#f59e0b'}55`,
                                    fontWeight: 800,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.2rem'
                                  }}
                                >
                                  <Award size={10} strokeWidth={2.2} />
                                  {u.customTitle.text}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '2px' }}>
                              {u.regNo || u.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAdminRemoveTitle(u.userId || u.email)}
                            style={{ padding: '0.32rem 0.6rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.32)', color: '#fda4af', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Incoming Chat Requests Modal */}
      {showRequestsDrawer && (
        <div className="aurora-modal-overlay" onClick={() => setShowRequestsDrawer(false)} style={{ zIndex: 99999 }}>
          <div className="aurora-modal-card glass-panel" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '460px', maxHeight: '80dvh', overflowY: 'auto', padding: '1.4rem', borderRadius: '18px', background: 'rgba(10, 11, 14, 0.9)', backdropFilter: 'blur(28px) saturate(140%)', WebkitBackdropFilter: 'blur(28px) saturate(140%)', color: '#e9edef', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 20px 40px rgba(0,0,0,0.8)', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Inbox size={17} strokeWidth={1.75} /></span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#e9edef' }}>Incoming Chat Requests</h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: '#8696a0' }}>Accept to unlock private messaging</p>
                </div>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowRequestsDrawer(false)} style={{ background: 'none', border: 'none', color: '#8696a0', cursor: 'pointer', display: 'flex' }}><X size={18} strokeWidth={1.75} /></button>
            </div>

            {(!chatRequests.incoming || chatRequests.incoming.length === 0) ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#8696a0', fontSize: '0.88rem' }}>
                <span>No pending chat requests at the moment.</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {chatRequests.incoming.map((req) => (
                  <div key={req.id} style={{
                    background: 'rgba(255,255,255,0.04)',
                    borderRadius: '12px',
                    padding: '0.9rem 1rem',
                    border: '1px solid rgba(255,255,255,0.08)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.6rem' }}>
                      <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: 'rgba(255,255,255,0.12)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.1rem',
                        fontWeight: 800,
                        flexShrink: 0
                      }}>
                        {req.fromAvatar || req.fromName?.charAt(0) || <User size={18} strokeWidth={1.75} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#e9edef', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>{req.fromName}</span>
                          <span style={{ fontSize: '0.68rem', padding: '0.05rem 0.35rem', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', color: '#e9edef', fontWeight: 700 }}>
                            {req.fromRegNo}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#8696a0' }}>
                          {req.fromProgram || 'Student'} • {new Date(req.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                    </div>

                    {req.initialMessage && (
                      <div style={{
                        background: 'rgba(0,0,0,0.25)',
                        padding: '0.6rem 0.8rem',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        color: '#d1d7db',
                        marginBottom: '0.75rem',
                        borderLeft: '2px solid rgba(255,255,255,0.4)',
                        lineHeight: 1.4
                      }}>
                        "{req.initialMessage}"
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                      <button
                        onClick={() => handleRespondChatRequest(req.id, 'decline')}
                        style={{
                          padding: '0.45rem 0.9rem',
                          borderRadius: '8px',
                          background: 'rgba(244,63,94,0.15)',
                          color: '#fb7185',
                          border: '1px solid rgba(244,63,94,0.3)',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          cursor: 'pointer'
                        }}
                      >
                        Decline
                      </button>
                      <button
                        onClick={() => handleRespondChatRequest(req.id, 'accept')}
                        style={{
                          padding: '0.45rem 1.1rem',
                          borderRadius: '8px',
                          background: '#ffffff',
                          color: '#050507',
                          border: 'none',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <MessageSquare size={14} strokeWidth={1.75} /> Accept &amp; Chat
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

/* ── MAIN COMMUNITY PAGE COMPONENT ── */

function CommunityPage({ user, onRequireAuth, onLogout, initialSubTab = 'pyq', onBackToApp }) {
  const { confirm: confirmDialog } = useConfirm();
  const [activeSubTab, setActiveSubTab] = useState(initialSubTab); // 'pyq' | 'chats' | 'marketplace'
  const [screenshotWarning, setScreenshotWarning] = useState(false);

  // Anti-Screenshot & Anti-Copy System (Only active when in Chat mode)
  useEffect(() => {
    if (activeSubTab !== 'chats') {
      setScreenshotWarning(false);
      return;
    }

    const handleKeyDown = (e) => {
      if (e.key === 'PrintScreen') {
        e.preventDefault();
        triggerWarning();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        triggerWarning();
      }
      if (e.metaKey && e.shiftKey && ['3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        triggerWarning();
      }
      if (e.metaKey && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        triggerWarning();
      }
    };

    const handleBlur = () => {
      setScreenshotWarning(true);
    };

    const handleFocus = () => {
      setScreenshotWarning(false);
    };

    const triggerWarning = () => {
      setScreenshotWarning(true);
      setTimeout(() => setScreenshotWarning(false), 3000);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    
    const handleContextMenu = (e) => {
      if (e.target.closest('.wa-chat-panel') || e.target.closest('.wa-chat-sidebar')) {
        e.preventDefault();
      }
    };
    window.addEventListener('contextmenu', handleContextMenu);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [activeSubTab]);

  const watermarkSvg = useMemo(() => {
    if (!user || user.role !== 'admin') return '';
    const identifier = user.regNo || user.registrationNo || user.studentId || user.id || user.email;
    const encoded = encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150">
        <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="currentColor" opacity="0.03" transform="rotate(-30 150 75)">
          ${identifier}
        </text>
      </svg>
    `.trim());
    return `url("data:image/svg+xml,${encoded}")`;
  }, [user]);

  useEffect(() => {
    if (initialSubTab) setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  const [papers, setPapers] = useState([]);
  const [pendingPapers, setPendingPapers] = useState([]);

  // Ask Me PYQ AI Tutor Session State (handled inside PyqAiTutorModal)
  const [aiSessionPaper, setAiSessionPaper] = useState(null);

  // Search input state (immediate for input field) and debounced search state (for heavy filtering index)
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filterExamType, setFilterExamType] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [pyqRecency, setPyqRecency] = useState(() => readPyqRecency());
  const recentCodeSet = useMemo(() => getRecentCodeSet(pyqRecency), [pyqRecency]);

  useEffect(() => {
    const syncRecency = () => setPyqRecency(readPyqRecency());
    window.addEventListener(PYQ_RECENCY_EVENT, syncRecency);
    return () => window.removeEventListener(PYQ_RECENCY_EVENT, syncRecency);
  }, []);

  // 50ms search debounce handler
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 50);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Consume prefill query / upload intent dispatched from Dashboard FrozenPromptBar or CommandPalette
  useEffect(() => {
    const applyPrefill = (overrideQuery) => {
      try {
        const prefill = typeof overrideQuery === 'string'
          ? overrideQuery
          : sessionStorage.getItem('vitlife_pyq_prefill');
        if (prefill && prefill.trim()) {
          sessionStorage.removeItem('vitlife_pyq_prefill');
          const next = prefill.trim();
          setActiveSubTab('pyq');
          setSelectedCourseCode(null);
          setSearchQuery(next);
          setDebouncedQuery(next);
          recordPyqSearch(next);
        }
        const shouldOpenUpload = sessionStorage.getItem('vitlife_open_pyq_upload');
        if (shouldOpenUpload) {
          sessionStorage.removeItem('vitlife_open_pyq_upload');
          setActiveSubTab('pyq');
          setShowUploadModal(true);
        }
      } catch {
        /* ignore storage error */
      }
    };

    applyPrefill();
    const onPrefillEvent = (e) => applyPrefill(e?.detail);
    window.addEventListener('vitlife-pyq-prefill', onPrefillEvent);
    return () => window.removeEventListener('vitlife-pyq-prefill', onPrefillEvent);
  }, []);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Upload Modal State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [showManualFields, setShowManualFields] = useState(false);
  const [manualMeta, setManualMeta] = useState({
    courseCode: '',
    courseTitle: '',
    examType: 'MTE',
    year: '',
    semester: ''
  });

  const [selectedCourseCode, setSelectedCourseCode] = useState(null);

  // Chunked loading / progressive rendering state (20 courses per chunk)
  const [visibleChunkCount, setVisibleChunkCount] = useState(20);
  const sentinelRef = useRef(null);
  const uploadSuccessTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (uploadSuccessTimerRef.current) clearTimeout(uploadSuccessTimerRef.current);
    };
  }, []);

  // Reset chunk count whenever search query or filters change
  useEffect(() => {
    setVisibleChunkCount(20);
  }, [debouncedQuery, filterExamType, filterYear, activeSubTab]);

  // Fetch ALL papers with stale-while-revalidate localStorage cache so cards paint instantaneously
  const fetchPapers = useCallback(async () => {
    const CACHE_KEY = 'vitlife_papers_cache_v1';
    let hadCached = false;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached) && cached.length > 0) {
          setPapers(cached);
          setLoading(false);
          hadCached = true;
        }
      }
    } catch { /* ignore stale/corrupt cache */ }

    if (!hadCached) setLoading(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/papers?limit=2000', { headers });
      if (!res.ok) {
        if (!hadCached) setPapers([]);
        return;
      }
      const data = await res.json();
      const nextPapers = data.papers || [];
      setPapers(nextPapers);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(nextPapers.slice(0, 1500)));
      } catch { /* ignore storage quota */ }
    } catch (err) {
      console.error('Failed to fetch papers:', err);
      if (!hadCached) setPapers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPendingPapers = useCallback(async () => {
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/papers/moderation', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setPendingPapers(data.papers || []);
      }
    } catch (err) {
      console.error('Failed to fetch pending papers:', err);
    }
  }, []);

  // Pre-indexed Course Groups (built once whenever papers array changes)
  const indexedCourseGroups = useMemo(() => {
    const groupMap = new Map();
    for (let i = 0; i < papers.length; i++) {
      const paper = papers[i];
      const code = (paper.courseCode || '').trim().toUpperCase();
      if (!code) continue;

      let group = groupMap.get(code);
      if (!group) {
        group = {
          courseCode: code,
          courseTitle: paper.courseTitle || code,
          department: paper.department,
          semester: paper.semester,
          searchText: `${code} ${paper.courseTitle || ''} ${paper.department || ''}`.toLowerCase(),
          papersList: []
        };
        groupMap.set(code, group);
      }
      group.papersList.push(paper);
    }
    return Array.from(groupMap.values());
  }, [papers]);

  // High-performance search list indexing & filter calculation
  const filteredCourseGroups = useMemo(() => {
    let groups = indexedCourseGroups;
    const q = debouncedQuery.trim().toLowerCase();

    if (q) {
      groups = groups.filter(group => group.searchText.includes(q));
    }

    if (filterExamType || filterYear) {
      groups = groups.map(group => {
        let matchingPapers = group.papersList;
        if (filterExamType) {
          matchingPapers = matchingPapers.filter(p => p.examType === filterExamType);
        }
        if (filterYear) {
          matchingPapers = matchingPapers.filter(p => p.year === filterYear);
        }
        if (matchingPapers.length === 0) return null;
        return {
          ...group,
          papersList: matchingPapers
        };
      }).filter(Boolean);
    }

    return sortCourseGroupsByRecency(groups, pyqRecency);
  }, [indexedCourseGroups, debouncedQuery, filterExamType, filterYear, pyqRecency]);

  // Persist settled PYQ searches once results match so future visits surface them first
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (q.length < 2 || filteredCourseGroups.length === 0) return;
    const timer = setTimeout(() => {
      recordPyqSearch(q);
    }, 650);
    return () => clearTimeout(timer);
  }, [debouncedQuery, filteredCourseGroups.length]);

  // Total matching papers count across filtered groups
  const totalFilteredPapersCount = useMemo(() => {
    return filteredCourseGroups.reduce((sum, g) => sum + g.papersList.length, 0);
  }, [filteredCourseGroups]);

  const visibleCourseGroups = useMemo(() => {
    return filteredCourseGroups.slice(0, visibleChunkCount);
  }, [filteredCourseGroups, visibleChunkCount]);

  // Derived selected course group
  const selectedCourseGroup = useMemo(() => {
    if (!selectedCourseCode) return null;
    const coursePapers = papers.filter(p => (p.courseCode || '').trim().toUpperCase() === selectedCourseCode);
    if (coursePapers.length === 0) return null;
    return {
      courseCode: selectedCourseCode,
      courseTitle: coursePapers[0].courseTitle || selectedCourseCode,
      semester: coursePapers[0].semester,
      papersList: coursePapers
    };
  }, [selectedCourseCode, papers]);

  // IntersectionObserver to auto-load next chunk when scrolling near end
  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && visibleChunkCount < filteredCourseGroups.length) {
        setVisibleChunkCount(prev => prev + 20);
      }
    }, { threshold: 0.1 });

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleChunkCount, filteredCourseGroups.length]);

  // Network fetch on initial mount and when admin status changes
  useEffect(() => {
    fetchPapers();
    if (user && user.role === 'admin') fetchPendingPapers();
  }, [fetchPapers, fetchPendingPapers, user]);

  useEffect(() => {
    if (showUploadModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showUploadModal]);

  const readAsArrayBuffer = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (err) => reject(err);
      reader.readAsArrayBuffer(file);
    });
  };

  const readAsDataURL = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setUploadError('');
    setSuccess('');

    if (!selectedFiles || selectedFiles.length === 0) {
      setUploadError('Please select at least one file to upload.');
      return;
    }

    setUploadLoading(true);
    setUploadStatus('Preparing file(s)...');
    try {
      const token = localStorage.getItem('ds_ai_token');
      if (!token) {
        setUploadError('Please sign in to upload question papers.');
        if (onRequireAuth) onRequireAuth();
        setUploadLoading(false);
        setUploadStatus('');
        return;
      }
      const fingerprint = getSynchronousHardwareDeviceId();
      const getCurrentAcademicYear = () => {
        const now = new Date();
        const y = now.getFullYear();
        const m = now.getMonth() + 1;
        return m >= 8 ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : `${y - 1}-${String(y % 100).padStart(2, '0')}`;
      };
      const defaultAcademicYear = getCurrentAcademicYear();

      const parseResponseSafe = async (res, fallbackMsg) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          return await res.json().catch(() => ({ error: fallbackMsg }));
        }
        if (res.status === 413) {
          return { error: 'File is too large for upload (max 3.0 MB PDF). Please compress the file and try again.' };
        }
        if (res.status === 504 || res.status === 408) {
          return { error: 'Server timed out while processing this paper. Please try a smaller file or retry.' };
        }
        const text = await res.text().catch(() => '');
        return { error: text && text.length < 180 && !text.trim().startsWith('<') ? text.trim() : `${fallbackMsg} (HTTP ${res.status})` };
      };

      const manualCourseCode = manualMeta.courseCode.trim().toUpperCase().replace(/[\s\-_]+/g, '');
      const manualTitle = manualMeta.courseTitle.trim();
      const manualExamType = manualMeta.examType || '';
      const manualYear = manualMeta.year.trim();
      const manualSemester = manualMeta.semester.trim();

      const imageFiles = selectedFiles.filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(f.name || ''));
      const pdfFiles = selectedFiles.filter(f => f.type === 'application/pdf' || (f.name || '').toLowerCase().endsWith('.pdf'));

      if (imageFiles.length === 0 && pdfFiles.length === 0) {
        throw new Error('Please select PDF or image files (.pdf, .jpg, .jpeg, .png, .webp).');
      }

      const uploadTasks = [];
      let detectedFallbackMeta = null;

      // Helper: Call server Gemini Vision OCR endpoint
      const scanWithServerOCR = async (base64Data, filename = '') => {
        const headers = {
          'Content-Type': 'application/json',
          'x-device-fingerprint': fingerprint
        };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
          const ocrRes = await fetch('/api/ocr/vision', {
            method: 'POST',
            headers,
            body: JSON.stringify({ imageBase64: base64Data })
          });

          if (ocrRes.status === 401) {
            if (onRequireAuth) onRequireAuth();
            throw new Error('Your session expired. Please sign in again to upload question papers.');
          }

          if (!ocrRes.ok) {
            const errData = await parseResponseSafe(ocrRes, 'OCR scan failed');
            // If server reports API key missing (503), attempt filename-based extraction fallback
            if (ocrRes.status === 503 || (errData.error && errData.error.includes('API key'))) {
              console.warn('AI Vision API Key missing on server — using filename fallback parser');
              const nameMatch = filename.match(/\b([A-Z]{2,4}\d{3,4}[A-Z]?)\b/i);
              const courseCode = nameMatch ? nameMatch[1].toUpperCase() : 'UNKNOWN';
              return {
                success: true,
                validation: { valid: true },
                metadata: {
                  courseCode,
                  courseTitle: filename ? filename.replace(/\.[^/.]+$/, "") : 'Scanned Paper',
                  examType: filename.toUpperCase().includes('TEE') ? 'TEE' : (filename.toUpperCase().includes('CAT-2') || filename.toUpperCase().includes('CAT 2') ? 'CAT-2' : (filename.toUpperCase().includes('CAT') ? 'CAT-1' : 'MTE')),
                  year: defaultAcademicYear,
                  semester: 1,
                  fullText: ''
                }
              };
            }
            throw new Error(errData.error || `OCR scan failed (${ocrRes.status})`);
          }

          return await parseResponseSafe(ocrRes, 'OCR scan failed');
        } catch (fetchErr) {
          if (fetchErr.message && fetchErr.message.includes('API key')) {
            const nameMatch = filename.match(/\b([A-Z]{2,4}\d{3,4}[A-Z]?)\b/i);
            const courseCode = nameMatch ? nameMatch[1].toUpperCase() : 'UNKNOWN';
            return {
              success: true,
              validation: { valid: true },
              metadata: {
                courseCode,
                courseTitle: filename ? filename.replace(/\.[^/.]+$/, "") : 'Scanned Paper',
                examType: 'MTE',
                year: defaultAcademicYear,
                semester: 1,
                fullText: ''
              }
            };
          }
          throw fetchErr;
        }
      };

      // 1. Process Images — compress all, OCR page 1 first (and up to 2 extra pages only if needed)
      if (imageFiles.length > 0) {
        const imageDatas = [];
        let fullTextCombined = '';
        let detectedMeta = {};
        let hasValidatedPage = false;

        setUploadStatus(`Compressing ${imageFiles.length} image(s)...`);
        let totalOriginalImgBytes = 0;
        let totalCompressedImgBytes = 0;
        for (let idx = 0; idx < imageFiles.length; idx++) {
          const compressed = await compressImage(imageFiles[idx]);
          imageDatas.push(compressed.dataUrl);
          totalOriginalImgBytes += compressed.originalSize;
          totalCompressedImgBytes += compressed.compressedSize;
        }
        const savedPct = computeCompressionPercent(totalOriginalImgBytes, totalCompressedImgBytes);
        setUploadStatus(
          savedPct > 0
            ? `Compressed ${imageFiles.length} image(s): ${formatFileSize(totalOriginalImgBytes)} → ${formatFileSize(totalCompressedImgBytes)} (${savedPct}% smaller)`
            : `Prepared ${imageFiles.length} image(s) (${formatFileSize(totalCompressedImgBytes)})`
        );

        const maxPagesToScan = Math.min(imageFiles.length, 3);
        for (let idx = 0; idx < maxPagesToScan; idx++) {
          // Stop scanning once we already have a validated exam page and course code (saves quota & time)
          if (idx > 0 && hasValidatedPage && (detectedMeta.courseCode || manualCourseCode)) {
            break;
          }
          const file = imageFiles[idx];
          setUploadStatus(`Scanning page ${idx + 1} of ${imageFiles.length} with AI Vision OCR...`);

          const ocrResult = await scanWithServerOCR(imageDatas[idx], file.name);

          if (ocrResult.validation && !ocrResult.validation.valid) {
            const isSpam = /social media/i.test(ocrResult.validation.reason || '');
            if (isSpam || !hasValidatedPage) {
              if (imageFiles.length === 1 || isSpam) {
                throw new Error(ocrResult.validation.reason);
              }
            }
          } else if (ocrResult.validation?.valid) {
            hasValidatedPage = true;
          }

          if (ocrResult.metadata) {
            const m = ocrResult.metadata;
            if (m.fullText) fullTextCombined += m.fullText + '\n';
            if (!detectedMeta.courseCode && m.courseCode && m.courseCode !== 'UNKNOWN') {
              detectedMeta = { ...detectedMeta, ...m };
            }
          }
        }

        if (manualCourseCode) detectedMeta.courseCode = manualCourseCode;
        if (manualTitle) detectedMeta.courseTitle = manualTitle;
        if (showManualFields && manualExamType) detectedMeta.examType = manualExamType;
        if (manualYear) detectedMeta.year = manualYear;
        if (manualSemester) detectedMeta.semester = manualSemester;

        // Validate that we got a valid course code
        if (!detectedMeta.courseCode || detectedMeta.courseCode === 'UNKNOWN') {
          const nameCodeMatch = imageFiles[0]?.name?.match(/\b([A-Z]{2,4}\d{3,4}[A-Z]?)\b/i);
          if (nameCodeMatch) {
            detectedMeta.courseCode = nameCodeMatch[1].toUpperCase();
          } else {
            detectedFallbackMeta = {
              courseCode: '',
              courseTitle: detectedMeta.courseTitle && detectedMeta.courseTitle !== 'Unknown' ? detectedMeta.courseTitle : '',
              examType: detectedMeta.examType && detectedMeta.examType !== 'UNKNOWN' ? detectedMeta.examType : 'MTE',
              year: detectedMeta.year && detectedMeta.year !== 'UNKNOWN' ? detectedMeta.year : defaultAcademicYear,
              semester: detectedMeta.semester && detectedMeta.semester !== 0 ? String(detectedMeta.semester) : '1'
            };
            setManualMeta(detectedFallbackMeta);
            setShowManualFields(true);
            throw new Error('Could not auto-detect the course code. Please enter it in the Paper Details fields below and submit again.');
          }
        }

        if (!detectedMeta.examType || detectedMeta.examType === 'UNKNOWN') {
          const parsed = parsePaperText(fullTextCombined, papers);
          detectedMeta.examType = parsed.examType || 'MTE';
        }

        const cleanCode = detectedMeta.courseCode.trim().toUpperCase().replace(/[\s\-_]+/g, '');
        uploadTasks.push({
          type: 'images',
          fileName: `${(cleanCode || 'paper').toLowerCase()}_scanned_${Date.now()}.pdf`,
          courseCode: cleanCode,
          courseTitle: detectedMeta.courseTitle && detectedMeta.courseTitle !== 'Unknown' ? detectedMeta.courseTitle : `${cleanCode} Question Paper`,
          examType: detectedMeta.examType,
          year: detectedMeta.year && detectedMeta.year !== 'UNKNOWN' ? detectedMeta.year : defaultAcademicYear,
          month: detectedMeta.month || null,
          semester: detectedMeta.semester && detectedMeta.semester !== 0 ? String(detectedMeta.semester) : '1',
          fullText: fullTextCombined,
          compileFileData: async () => {
            setUploadStatus('Compiling image(s) into PDF...');
            const compiled = await compileImagesUnderLimit(imageDatas, 3_000_000);
            if (compiled.byteSize > 3_150_000) {
              throw new Error('Compiled PDF is still over 3.0 MB. Please upload fewer photos per paper or crop tightly.');
            }
            return compiled.dataUrl;
          }
        });
      }

      // 2. Process PDFs — extract text with PDF.js, else render page 1 to compact JPEG for fast server OCR
      for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];
        setUploadStatus(`Analyzing PDF ${i + 1} of ${pdfFiles.length}: ${file.name}...`);

        if (file.size > 3.0 * 1024 * 1024) {
          throw new Error(`PDF file "${file.name}" is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB — max 3.0 MB). Please compress the PDF first.`);
        }

        const arrayBuffer = await readAsArrayBuffer(file);
        let fullTextCombined = '';
        let detectedMeta = {};

        // Try PDF.js text extraction first (fast, no API call)
        try {
          const extractedText = await extractTextFromPDF(arrayBuffer);
          if (extractedText) {
            fullTextCombined = extractedText;
          }
        } catch (pdfReadErr) {
          console.warn('Failed to extract text from PDF:', pdfReadErr);
        }

        // If PDF text extraction got enough text, parse it locally
        const pdfTextSufficient = fullTextCombined.trim().length > 200 && /\b[A-Z]{2,4}\d{3,4}[A-Z]?\b/i.test(fullTextCombined);

        if (pdfTextSufficient) {
          detectedMeta = parsePaperText(fullTextCombined, papers);
        } else {
          // Sparse or scanned PDF — render page 1 to compact JPEG (~150 KB) for fast Gemini Vision OCR
          setUploadStatus(`AI scanning PDF ${i + 1} of ${pdfFiles.length}: ${file.name}...`);
          let ocrPayload = null;
          try {
            ocrPayload = await renderPdfFirstPageToJpeg(arrayBuffer, 1400, 0.72);
          } catch (renderErr) {
            console.warn('PDF page render fallback to raw PDF OCR:', renderErr);
            ocrPayload = await readAsDataURL(file);
          }

          const ocrResult = await scanWithServerOCR(ocrPayload, file.name);

          if (ocrResult.validation && !ocrResult.validation.valid) {
            throw new Error(ocrResult.validation.reason);
          }

          if (ocrResult.metadata) {
            detectedMeta = ocrResult.metadata;
            if (detectedMeta.fullText) {
              fullTextCombined = detectedMeta.fullText;
            }
          }
        }

        if (manualCourseCode) detectedMeta.courseCode = manualCourseCode;
        if (manualTitle) detectedMeta.courseTitle = manualTitle;
        if (showManualFields && manualExamType) detectedMeta.examType = manualExamType;
        if (manualYear) detectedMeta.year = manualYear;
        if (manualSemester) detectedMeta.semester = manualSemester;

        // Validate course code
        let courseCodeVal = detectedMeta.courseCode;
        if (!courseCodeVal || courseCodeVal === 'UNKNOWN') {
          const nameCodeMatch = file.name.match(/\b([A-Z]{2,4}\d{3,4}[A-Z]?)\b/i);
          courseCodeVal = nameCodeMatch ? nameCodeMatch[1].toUpperCase() : null;
        }

        if (!courseCodeVal) {
          detectedFallbackMeta = {
            courseCode: '',
            courseTitle: detectedMeta.courseTitle && detectedMeta.courseTitle !== 'Unknown' ? detectedMeta.courseTitle : file.name.replace(/\.[^/.]+$/, ''),
            examType: detectedMeta.examType && detectedMeta.examType !== 'UNKNOWN' ? detectedMeta.examType : 'MTE',
            year: detectedMeta.year && detectedMeta.year !== 'UNKNOWN' ? detectedMeta.year : defaultAcademicYear,
            semester: detectedMeta.semester && detectedMeta.semester !== 0 ? String(detectedMeta.semester) : '1'
          };
          setManualMeta(detectedFallbackMeta);
          setShowManualFields(true);
          throw new Error(`Could not auto-detect the course code from "${file.name}". Please enter it in the Paper Details fields below and submit again.`);
        }

        const cleanCode = courseCodeVal.trim().toUpperCase().replace(/[\s\-_]+/g, '');
        const examTypeVal = detectedMeta.examType && detectedMeta.examType !== 'UNKNOWN' ? detectedMeta.examType : 'MTE';

        uploadTasks.push({
          type: 'pdf',
          fileName: file.name,
          courseCode: cleanCode,
          courseTitle: detectedMeta.courseTitle && detectedMeta.courseTitle !== 'Unknown' ? detectedMeta.courseTitle : file.name.replace(/\.[^/.]+$/, ""),
          examType: examTypeVal,
          year: detectedMeta.year && detectedMeta.year !== 'UNKNOWN' ? detectedMeta.year : defaultAcademicYear,
          month: detectedMeta.month || null,
          semester: detectedMeta.semester && detectedMeta.semester !== 0 ? String(detectedMeta.semester) : '1',
          fullText: fullTextCombined,
          compileFileData: async () => {
            return await readAsDataURL(file);
          }
        });
      }

      // 4. Run all upload tasks
      let successCount = 0;
      let lastErrorMsg = '';
      const uploadedPapers = [];
      for (let i = 0; i < uploadTasks.length; i++) {
        const task = uploadTasks[i];
        setUploadStatus(`Uploading paper ${i + 1} of ${uploadTasks.length}: ${task.fileName}...`);

        const fileData = await task.compileFileData();
        const payload = {
          courseCode: task.courseCode,
          courseTitle: task.courseTitle,
          examType: task.examType,
          year: task.year,
          month: task.month,
          semester: task.semester,
          fileData,
          fileName: task.fileName,
          fullText: task.fullText
        };

        const headers = {
          'Content-Type': 'application/json',
          'x-device-fingerprint': fingerprint
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const res = await fetch('/api/papers', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });

        if (res.status === 401) {
          if (onRequireAuth) onRequireAuth();
          throw new Error('Your session expired. Please sign in again to upload question papers.');
        }

        const data = await parseResponseSafe(res, 'Failed to submit paper');
        if (res.ok && data.success !== false) {
          successCount++;
          if (data.paper) uploadedPapers.push(data.paper);
        } else {
          lastErrorMsg = data.error || 'Failed to submit paper.';
          console.warn(`Failed to submit ${task.fileName}:`, lastErrorMsg);
          if (uploadTasks.length === 1) {
            throw new Error(lastErrorMsg);
          }
        }
      }

      if (successCount === 0) {
        throw new Error(lastErrorMsg || 'No papers could be uploaded. Please try again.');
      }

      if (uploadedPapers.length > 0) {
        setPapers((prev) => {
          const existingIds = new Set(prev.map((p) => p._id));
          const fresh = uploadedPapers.filter((p) => p._id && !existingIds.has(p._id));
          return fresh.length > 0 ? [...fresh, ...prev] : prev;
        });
      }

      setSelectedFiles([]);
      setShowManualFields(false);
      setManualMeta({ courseCode: '', courseTitle: '', examType: 'MTE', year: '', semester: '' });
      setShowUploadModal(false);
      const isPendingSubmission = uploadedPapers.some((p) => p.status === 'pending');
      setSuccess(
        isPendingSubmission
          ? `Uploaded ${successCount} paper(s)! It is visible to you now with an "In Process" badge while awaiting admin approval.`
          : `Successfully uploaded and published ${successCount} paper(s)!`
      );
      
      if (uploadSuccessTimerRef.current) clearTimeout(uploadSuccessTimerRef.current);
      uploadSuccessTimerRef.current = setTimeout(() => {
        setSuccess('');
      }, 8000);

      fetchPapers();
      if (user && user.role === 'admin') {
        fetchPendingPapers();
      }
    } catch (err) {
      console.error(err);
      setUploadError(err.message || 'Failed to process uploads. Please try again.');
    } finally {
      setUploadLoading(false);
      setUploadStatus('');
    }
  };

  const handleApprovePaper = useCallback(async (id) => {
    setError('');
    setSuccess('');
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/papers/${id}/approve`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to approve paper.');

      setSuccess('Paper approved successfully!');
      fetchPapers();
      fetchPendingPapers();
    } catch (err) {
      setError(err.message);
    }
  }, [fetchPapers, fetchPendingPapers]);

  const handleDeletePaper = useCallback(async (id) => {
    if (!user || user.role !== 'admin') {
      setError('Unauthorized: Only administrators can delete papers.');
      return;
    }
    const ok = await confirmDialog({
      title: 'Delete Exam Paper',
      message: 'Are you sure you want to delete this paper?',
      confirmLabel: 'Delete Paper',
      variant: 'danger'
    });
    if (!ok) return;
    setError('');
    setSuccess('');
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/papers/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete paper.');

      setSuccess('Paper deleted successfully.');
      fetchPapers();
      fetchPendingPapers();
    } catch (err) {
      setError(err.message);
    }
  }, [user, confirmDialog, fetchPapers, fetchPendingPapers]);

  const openCourseView = useCallback((code) => {
    setSelectedCourseCode(code);
    if (code) {
      try {
        window.history.pushState({ tab: 'community', pyqCourse: code }, '');
      } catch {
        /* ignore history errors */
      }
    }
  }, []);

  const openAiTutor = useCallback((paperObj) => {
    setAiSessionPaper(paperObj);
    try {
      window.history.pushState({ tab: 'community', pyqModal: 'ai' }, '');
    } catch {
      /* ignore history errors */
    }
  }, []);

  const openUploadModal = useCallback(() => {
    setUploadError('');
    setShowUploadModal(true);
    try {
      window.history.pushState({ tab: 'community', pyqModal: 'upload' }, '');
    } catch {
      /* ignore history errors */
    }
  }, []);

  useEffect(() => {
    if (!showUploadModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !uploadLoading) {
        setShowUploadModal(false);
        setUploadError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showUploadModal, uploadLoading]);

  useEffect(() => {
    if (activeSubTab === 'chats') return undefined;
    const handlePopState = () => {
      if (aiSessionPaper) {
        setAiSessionPaper(null);
        return;
      }
      if (showUploadModal) {
        setShowUploadModal(false);
        setUploadError('');
        return;
      }
      if (selectedCourseCode) {
        setSelectedCourseCode(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeSubTab, aiSessionPaper, showUploadModal, selectedCourseCode]);

  const handleSelectCourse = useCallback((code) => {
    recordPyqCourseOpen(code);
    openCourseView(code);
  }, [openCourseView]);

  return (
    <div className={`community-container ${activeSubTab === 'chats' ? 'chats-mode-active' : ''} ${screenshotWarning ? 'screenshot-blocked' : ''}`}>
      {/* Identity Watermark Overlay */}
      {activeSubTab === 'chats' && user && (
        <div 
          className="drm-watermark-overlay"
          style={{ backgroundImage: watermarkSvg }}
        ></div>
      )}
      {/* Upper Navigation Tabs */}
      <div className="community-tabs">
        <button
          className={`community-tab-btn ${activeSubTab === 'pyq' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('pyq')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <FileText size={15} strokeWidth={1.85} /> PYQ Hub
        </button>
        <button
          className={`community-tab-btn ${activeSubTab === 'chats' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('chats')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <MessageSquare size={15} strokeWidth={1.85} /> Student Chats
        </button>
        <button
          className={`community-tab-btn ${activeSubTab === 'cabins' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('cabins')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <Building2 size={15} strokeWidth={1.85} /> Faculty Cabins
        </button>
        <button
          className={`community-tab-btn ${activeSubTab === 'marketplace' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('marketplace')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <ShoppingBag size={15} strokeWidth={1.85} /> Buy &amp; Sell
        </button>
      </div>

      {activeSubTab === 'pyq' && (
        <div className="pyq-workspace animate-fade-in">
          {/* Top Info Banner (Shown only on main PYQ listing page, hidden inside course view) */}
          {!selectedCourseGroup && (
            <div className="pyq-header-banner">
              <div className="pyq-banner-content">
                <h2>Previous Year Questions (PYQ) Hub</h2>
                <p>Browse, view, and share semester exam papers contributed by the student community.</p>
              </div>
              <button
                className="pyq-upload-trigger-btn"
                onClick={openUploadModal}
              >
                <Plus size={16} strokeWidth={2.2} /> Share a Paper
              </button>
            </div>
          )}

          {/* Banner Messages */}
          {error && <div className="aurora-error-banner" style={{ margin: '1rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><AlertTriangle size={16} strokeWidth={1.85} /> {error}</div>}
          {success && <div className="aurora-success-banner" style={{ margin: '1rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><CheckCircle2 size={16} strokeWidth={1.85} /> {success}</div>}

          {selectedCourseGroup ? (
            /* Sub-page view for the selected course's papers */
            <div className="pyq-subpage-container animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginTop: '1rem', width: '100%' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', borderBottom: '1px solid hsla(var(--border-glass))', paddingBottom: '1.25rem' }}>
                {/* Back Button Row */}
                <div>
                  <button 
                    onClick={() => setSelectedCourseCode(null)}
                    style={{
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid hsla(var(--border-glass))',
                      color: 'hsl(var(--text-secondary))',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.5rem 1.1rem',
                      borderRadius: '30px',
                      fontWeight: '600',
                      transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                      backdropFilter: 'blur(10px)',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                      e.currentTarget.style.color = 'hsl(var(--text-primary))';
                      e.currentTarget.style.borderColor = 'hsla(var(--primary) / 0.4)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                      e.currentTarget.style.color = 'hsl(var(--text-secondary))';
                      e.currentTarget.style.borderColor = 'hsla(var(--border-glass))';
                    }}
                  >
                    <ArrowLeft size={14} strokeWidth={2} /> Back to Courses
                  </button>
                </div>

                {/* Course Header & AI Button Row */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', alignItems: 'center', textAlign: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: '1.75rem', fontWeight: 800, color: 'hsl(var(--text-primary))', fontFamily: 'var(--font-heading)', letterSpacing: '-0.02em' }}>
                      {selectedCourseGroup.courseCode}
                    </h3>
                    <button
                      onClick={() => openAiTutor({
                        courseCode: selectedCourseGroup.courseCode,
                        courseTitle: selectedCourseGroup.courseTitle,
                        examType: 'Full Course Context',
                        year: ''
                      })}
                      style={{ 
                        padding: '0.4rem 0.9rem', 
                        fontSize: '0.78rem', 
                        borderRadius: '12px', 
                        background: 'hsla(var(--text-primary) / 0.08)', 
                        border: '1px solid hsla(var(--border-glass))', 
                        color: 'hsl(var(--text-primary))', 
                        fontWeight: 800, 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '0.4rem',
                        cursor: 'pointer'
                      }}
                    >
                      <Sparkles size={14} /> Ask AI (All Papers)
                    </button>
                  </div>
                  <span style={{ fontSize: '1.05rem', color: 'hsl(var(--text-secondary))', fontWeight: '500' }}>
                    {selectedCourseGroup.courseTitle}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ margin: 0, fontSize: '1rem', color: 'hsl(var(--text-muted))', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Available Papers 
                    <span style={{ background: 'hsla(var(--primary) / 0.12)', color: 'hsl(var(--primary))', padding: '0.15rem 0.6rem', borderRadius: '30px', fontSize: '0.75rem', fontWeight: '700', border: '1px solid hsla(var(--primary) / 0.25)' }}>
                      {selectedCourseGroup.papersList.length}
                    </span>
                  </h4>
                </div>
                
                <div className="paper-files-list scroll-fade-y" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '60vh', overflowY: 'auto', padding: '0.5rem 0.25rem' }}>
                  {selectedCourseGroup.papersList.map(paper => (
                    <PaperFileItem
                      key={paper._id}
                      paper={paper}
                      user={user}
                      onDelete={handleDeletePaper}
                      onOpenAskAi={openAiTutor}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* Otherwise show search, filter dropdowns, moderation queue, and course grid */
            <>
              {/* Search and Filters Bento Grid */}
              <div className="pyq-filters-container">
                <InputGroup className="pyq-search-input-group">
                  <InputGroupAddon align="inline-start">
                    <Search size={16} />
                  </InputGroupAddon>
                  <InputGroupInput
                    type="text"
                    placeholder="Search code (CSE2003) or title..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {searchQuery && (
                    <InputGroupAddon align="inline-end">
                      <button
                        type="button"
                        aria-label="Clear search"
                        title="Clear search"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setSearchQuery('')}
                      >
                        <X size={14} />
                      </button>
                    </InputGroupAddon>
                  )}
                  <InputGroupAddon align="inline-end">
                    {totalFilteredPapersCount} result{totalFilteredPapersCount !== 1 ? 's' : ''}
                  </InputGroupAddon>
                </InputGroup>
                
                <div className="pyq-filter-dropdowns" style={{ display: 'flex', gap: '0.75rem', width: '100%' }}>
                  <FilterDropdown
                    value={filterExamType}
                    options={EXAM_TYPES}
                    onChange={setFilterExamType}
                    allLabel="All Exam Types"
                  />
                  <FilterDropdown
                    value={filterYear}
                    options={ACADEMIC_YEARS}
                    onChange={setFilterYear}
                    allLabel="All Years"
                  />
                </div>
              </div>

              {(pyqRecency.codes.length > 0 || pyqRecency.queries.length > 0) && (
                <div
                  className="pyq-recent-strip"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.4rem',
                    marginTop: '0.65rem',
                    marginBottom: '0.25rem'
                  }}
                >
                  <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', marginRight: '0.15rem' }}>
                    <Clock size={12} strokeWidth={1.85} /> Recent:
                  </span>
                  {pyqRecency.codes.slice(0, 5).map((item) => (
                    <button
                      key={`rc-${item.code}`}
                      type="button"
                      onClick={() => handleSelectCourse(item.code)}
                      style={{
                        fontFamily: 'var(--font-mono, ui-monospace, Consolas, monospace)',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        padding: '0.22rem 0.6rem',
                        borderRadius: '999px',
                        border: '1px solid hsla(var(--border-glass))',
                        background: 'hsla(var(--text-primary) / 0.08)',
                        color: 'hsl(var(--text-primary))',
                        cursor: 'pointer'
                      }}
                    >
                      {item.code}
                    </button>
                  ))}
                  {pyqRecency.queries.slice(0, 4).map((item) => (
                    <button
                      key={`rq-${item.q}`}
                      type="button"
                      onClick={() => setSearchQuery(item.q)}
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 500,
                        padding: '0.22rem 0.6rem',
                        borderRadius: '999px',
                        border: '1px solid hsla(var(--border-glass))',
                        background: 'transparent',
                        color: 'hsl(var(--text-secondary))',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem'
                      }}
                    >
                      <Search size={10} strokeWidth={2} /> {item.q}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => clearPyqRecency()}
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      padding: '0.2rem 0.5rem',
                      borderRadius: '999px',
                      border: 'none',
                      background: 'transparent',
                      color: 'hsl(var(--text-muted))',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      marginLeft: '0.15rem'
                    }}
                  >
                    Clear
                  </button>
                </div>
              )}

              {/* Admin Moderation Queue */}
              {user && user.role === 'admin' && pendingPapers.length > 0 && (
                <div className="moderation-panel">
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}><Shield size={18} strokeWidth={1.75} /> Pending Paper Submissions ({pendingPapers.length})</h3>
                  <div className="moderation-grid">
                    {pendingPapers.map(paper => (
                      <ModerationCard
                        key={paper._id}
                        paper={paper}
                        onApprove={handleApprovePaper}
                        onDelete={handleDeletePaper}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Public Papers List */}
              <div className="pyq-list-section scroll-fade-b">
                <h3>Available Question Papers ({totalFilteredPapersCount})</h3>
                {loading ? (
                  <div className="pyq-loading-state">
                    <div className="aurora-spinner" />
                    <p>Loading papers...</p>
                  </div>
                ) : filteredCourseGroups.length === 0 ? (
                  <div className="pyq-empty-state">
                    <div style={{ display: 'flex', justifyContent: 'center', opacity: 0.7 }}><FolderOpen size={36} strokeWidth={1.5} /></div>
                    <p>{searchQuery ? `No papers match "${searchQuery}".` : 'No papers found matching the selected criteria.'}</p>
                    <p className="subtitle">{searchQuery ? 'Try a different search term.' : 'Be the first to share one!'}</p>
                    <button 
                      className="btn-primary" 
                      style={{ marginTop: '1rem' }}
                      onClick={() => {
                        window.__targetChatChannel = 'pyq-doubts';
                        setActiveSubTab('chats');
                        window.dispatchEvent(new CustomEvent('switch-chat-channel', { detail: { channel: 'pyq-doubts' } }));
                      }}
                    >
                      Request in #pyq-doubt-solver
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="pyq-papers-grid">
                      {visibleCourseGroups.map(group => (
                        <CourseGroupCard
                          key={group.courseCode}
                          group={group}
                          onSelect={handleSelectCourse}
                          isRecent={recentCodeSet.has(group.courseCode)}
                        />
                      ))}
                    </div>

                    {/* Infinite Scroll Sentinel & Chunk Load Trigger */}
                    {visibleChunkCount < filteredCourseGroups.length && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', marginTop: '2rem', marginBottom: '1.5rem' }}>
                        <div ref={sentinelRef} style={{ height: '20px', width: '100%' }} />
                        <button
                          className="pyq-load-more-btn"
                          onClick={() => setVisibleChunkCount(prev => prev + 20)}
                          style={{
                            padding: '0.65rem 1.6rem',
                            borderRadius: '12px',
                            background: 'rgba(255, 255, 255, 0.05)',
                            backdropFilter: 'blur(10px)',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            color: '#f8fafc',
                            fontWeight: '700',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            transition: 'all 0.2s ease',
                            boxShadow: '0 4px 16px hsla(var(--primary) / 0.12)'
                          }}
                        >
                          <span>Show More Courses ({filteredCourseGroups.length - visibleChunkCount} remaining)</span>
                          <span>↓</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {activeSubTab === 'chats' && (
        <StudentChatSection user={user} onRequireAuth={onRequireAuth} onBackToApp={onBackToApp} onLogout={onLogout} />
      )}

      {activeSubTab === 'cabins' && (
        <div className="pyq-workspace animate-fade-in" style={{ paddingBottom: '95px' }}>
          <FacultyDirectory user={user} onRequireAuth={onRequireAuth} />
        </div>
      )}

      {activeSubTab === 'marketplace' && (
        <MarketplacePage 
          user={user} 
          onRequireAuth={onRequireAuth} 
          onBackToApp={onBackToApp} 
        />
      )}

      {/* ── SHARE A PAPER MODAL ── */}
      {showUploadModal && (
        <div className="aurora-modal-overlay" onClick={() => { if (!uploadLoading) { setShowUploadModal(false); setUploadError(''); } }} style={{ padding: 0, zIndex: 'var(--z-modal, 1000)' }}>
          <div 
            className="aurora-modal-card" 
            role="dialog"
            aria-modal="true"
            aria-label="Share Exam Paper"
            onClick={(e) => e.stopPropagation()} 
            style={{ 
              maxWidth: '100vw', 
              width: '100vw', 
              height: '100dvh', 
              maxHeight: '100dvh', 
              display: 'flex', 
              flexDirection: 'column', 
              borderRadius: '0px', 
              border: 'none', 
              background: 'hsl(var(--bg-card))', 
              position: 'relative',
              overflowY: 'auto'
            }}
          >
            <div className="aurora-modal-header" style={{ padding: '1.5rem 2rem', borderBottom: '1px solid hsla(var(--border-glass))' }}>
              <h3 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: 'hsl(var(--text-primary))' }}>Share Exam Paper</h3>
              <button 
                className="aurora-modal-close" 
                aria-label="Close Share Exam Paper dialog"
                onClick={() => { if (!uploadLoading) { setShowUploadModal(false); setUploadError(''); } }}
                disabled={uploadLoading}
                style={{
                  fontSize: '2.5rem',
                  color: '#ef4444',
                  background: 'transparent',
                  border: 'none',
                  cursor: uploadLoading ? 'not-allowed' : 'pointer',
                  opacity: uploadLoading ? 0.45 : 1,
                  margin: 0
                }}
              >
                ×
              </button>
            </div>
            
            <form onSubmit={handleUploadSubmit} className="aurora-form" style={{ padding: '2rem', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '600px', margin: '0 auto', width: '100%', position: 'relative' }}>
              {uploadLoading && (
                <div style={{ position: 'absolute', inset: 0, background: 'hsla(var(--bg-card) / 0.96)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', zIndex: 100, borderRadius: '8px' }}>
                  <span className="aurora-spinner" style={{ width: '40px', height: '40px', borderTopColor: 'hsl(var(--primary))' }} />
                  <span style={{ fontSize: '1rem', color: 'hsl(var(--primary))', fontWeight: 700, letterSpacing: '0.5px', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}><Search size={16} strokeWidth={1.85} /> {uploadStatus || 'SCANNING PAPER DETAILS...'}</span>
                  <span style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', textAlign: 'center', maxWidth: '80%', lineHeight: '1.4' }}>
                    Reading full question paper and cross-checking against database to prevent duplicates. Please wait a moment.
                  </span>
                </div>
              )}

              {uploadError && <div className="aurora-error" style={{ animation: 'shake 0.3s', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><AlertTriangle size={15} strokeWidth={1.85} /> {uploadError}</div>}

              <div className="floating-field active" style={{ border: '1px dashed hsla(var(--border-glass))', padding: '2rem 1.5rem', borderRadius: '12px', background: 'hsla(var(--text-primary) / 0.02)', textAlign: 'center' }}>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    setSelectedFiles(files);
                    setUploadError('');
                    e.target.value = '';
                  }}
                  style={{ display: 'none' }}
                  id="paper-file-upload-input"
                />
                <label htmlFor="paper-file-upload-input" style={{ cursor: 'pointer', display: 'block' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.8rem', color: 'hsl(var(--primary))' }}><Upload size={34} strokeWidth={1.5} /></div>
                  <span style={{ fontSize: '0.95rem', fontWeight: '700', color: 'hsl(var(--primary))', display: 'block' }}>
                    {selectedFiles.length > 0 
                      ? (selectedFiles.length === 1 ? selectedFiles[0].name : `${selectedFiles.length} files selected`) 
                      : 'Upload Question Paper'}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', display: 'block', marginTop: '0.4rem' }}>
                    Supports PDF (max 3.0 MB) and multiple Images (JPG, PNG, WebP — auto-compressed on upload)
                  </span>
                </label>
              </div>

              {selectedFiles.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {selectedFiles.map((file, idx) => (
                    <div key={`${file.name}-${idx}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.55rem 0.8rem', borderRadius: '8px', border: '1px solid hsla(var(--border-glass))', background: 'hsla(var(--text-primary) / 0.03)', fontSize: '0.8rem', color: 'hsl(var(--text-primary))' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                        <span style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))' }}>
                          {file.size >= 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${file.name}`}
                          onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1rem', lineHeight: 1, padding: '0 0.2rem' }}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setShowManualFields((v) => !v)}
                  style={{ alignSelf: 'flex-start', background: 'transparent', border: '1px solid hsla(var(--border-glass))', borderRadius: '8px', color: 'hsl(var(--text-secondary))', fontSize: '0.78rem', fontWeight: 600, padding: '0.4rem 0.75rem', cursor: 'pointer' }}
                >
                  {showManualFields ? 'Hide Manual Details' : 'Edit Paper Details Manually (Optional)'}
                </button>

                {showManualFields && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', padding: '1rem', borderRadius: '10px', border: '1px solid hsla(var(--border-glass))', background: 'hsla(var(--text-primary) / 0.02)' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: 'hsl(var(--text-secondary))' }}>
                      Course Code
                      <input
                        type="text"
                        placeholder="e.g. CSE2001 or BCSE204L"
                        value={manualMeta.courseCode}
                        onChange={(e) => setManualMeta((m) => ({ ...m, courseCode: e.target.value }))}
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid hsla(var(--border-glass))', background: 'hsl(var(--bg-card))', color: 'hsl(var(--text-primary))', fontSize: '0.82rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: 'hsl(var(--text-secondary))' }}>
                      Exam Type
                      <select
                        value={manualMeta.examType}
                        onChange={(e) => setManualMeta((m) => ({ ...m, examType: e.target.value }))}
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid hsla(var(--border-glass))', background: 'hsl(var(--bg-card))', color: 'hsl(var(--text-primary))', fontSize: '0.82rem' }}
                      >
                        <option value="CAT-1">CAT-1</option>
                        <option value="CAT-2">CAT-2</option>
                        <option value="MTE">MTE</option>
                        <option value="TEE">TEE</option>
                      </select>
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: 'hsl(var(--text-secondary))', gridColumn: '1 / -1' }}>
                      Course Title
                      <input
                        type="text"
                        placeholder="e.g. Data Structures and Algorithms"
                        value={manualMeta.courseTitle}
                        onChange={(e) => setManualMeta((m) => ({ ...m, courseTitle: e.target.value }))}
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid hsla(var(--border-glass))', background: 'hsl(var(--bg-card))', color: 'hsl(var(--text-primary))', fontSize: '0.82rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: 'hsl(var(--text-secondary))' }}>
                      Academic Year
                      <input
                        type="text"
                        placeholder="e.g. 2026-27"
                        value={manualMeta.year}
                        onChange={(e) => setManualMeta((m) => ({ ...m, year: e.target.value }))}
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid hsla(var(--border-glass))', background: 'hsl(var(--bg-card))', color: 'hsl(var(--text-primary))', fontSize: '0.82rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: 'hsl(var(--text-secondary))' }}>
                      Semester
                      <input
                        type="number"
                        min="1"
                        max="10"
                        placeholder="e.g. 3"
                        value={manualMeta.semester}
                        onChange={(e) => setManualMeta((m) => ({ ...m, semester: e.target.value }))}
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid hsla(var(--border-glass))', background: 'hsl(var(--bg-card))', color: 'hsl(var(--text-primary))', fontSize: '0.82rem' }}
                      />
                    </label>
                  </div>
                )}
              </div>

              <button type="submit" className="aurora-submit-btn" disabled={uploadLoading} style={{ marginTop: '0.5rem', padding: '0.75rem 1rem' }}>
                {uploadLoading ? 'Scanning & Submitting...' : 'Upload & Auto-Fill'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── ASK ME PYQ AI TUTOR SESSION MODAL (STREAMING MONOCHROME BLACK FROST) ── */}
      <Suspense fallback={aiSessionPaper ? (
        <div style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-tutor, 1200)', background: '#0d0e12', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f4f3ef', fontSize: '0.9rem', fontWeight: 600 }}>
          Loading Ask Me PYQ...
        </div>
      ) : null}>
        {aiSessionPaper && (
          <PyqAiTutorModal
            paper={aiSessionPaper}
            user={user}
            onClose={() => setAiSessionPaper(null)}
            onRequireAuth={onRequireAuth}
          />
        )}
      </Suspense>
    </div>
  );
}

export default memo(CommunityPage);
