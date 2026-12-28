import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import {
  Calculator,
  GraduationCap,
  CalendarDays,
  Building2,
  ShoppingBag,
  BookOpen,
  Search,
  MessageSquare,
  User,
  Pencil,
  Shield,
  Info,
  Code2,
  LogOut,
  X
} from 'lucide-react';
import { useProfileSync } from './hooks/useTimetableSync';
import Dock from './components/Dock';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';

import AppSidebar from './components/AppSidebar';
import FullPageLoader from './components/FullPageLoader';
import { SkeletonGrid } from './components/SkeletonLoader';
import { useTheme } from './components/theme-provider';
import { useToast } from './hooks/useToast';
import ErrorBoundary from './components/ErrorBoundary';
import ConsentBanner from './components/ConsentBanner';
import { cachedFetch, clearApiCache } from './utils/apiClient';
import { getSynchronousHardwareDeviceId, getClientDeviceId } from './utils/deviceFingerprint';
import {
  getSeoRouteByPath,
  getSeoRouteByTab,
  isPublicContentPath,
  applyClientSeoMeta
} from './utils/seoRoutes';

const safeLazy = (importFn) =>
  lazy(() =>
    importFn().catch((err) => {
      console.warn('[Auto-Recovery] Dynamic chunk failed to load after update, auto-refreshing assets:', err);
      const lastReload = sessionStorage.getItem('ds_chunk_reload_time');
      const now = Date.now();
      if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
        sessionStorage.setItem('ds_chunk_reload_time', String(now));
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    })
  );

const Dashboard = safeLazy(() => import('./components/Dashboard'));
const Opportunities = safeLazy(() => import('./components/Opportunities'));
const CampusLife = safeLazy(() => import('./components/CampusLife'));
const TimetablePage = safeLazy(() => import('./components/TimetablePage'));
const VITBhopalGuide = safeLazy(() => import('./components/VITBhopalGuide'));
const Auth = safeLazy(() => import('./components/Auth'));
const TermsAndConditions = safeLazy(() => import('./components/TermsAndConditions'));
const PrivacyPolicy = safeLazy(() => import('./components/PrivacyPolicy'));
const CommunityPage = safeLazy(() => import('./components/CommunityPage'));
const MarketplacePage = safeLazy(() => import('./components/MarketplacePage'));
const FacultyDirectory = safeLazy(() => import('./components/FacultyDirectory'));
const AcademicToolkit = safeLazy(() => import('./components/AcademicToolkit'));
const CommandPalette = safeLazy(() => import('./components/CommandPalette'));
const FeedbackModal = safeLazy(() => import('./components/FeedbackModal'));
const EditProfileModal = safeLazy(() => import('./components/EditProfileModal'));
import { useChatNotifications } from './hooks/useChatNotifications';
import WhatsAppNotificationBanner from './components/WhatsAppNotificationBanner';

// Global fetch interceptor to catch 401 responses and trigger verified logouts (HMR-safe)
if (!window.fetch.__isWrapped) {
  const originalFetch = window.fetch;
  let verifySessionInFlight = null;

  const confirmSessionRevoked = (candidateToken) => {
    if (verifySessionInFlight) return verifySessionInFlight;
    const fp = getSynchronousHardwareDeviceId();
    const deviceId = getClientDeviceId();
    verifySessionInFlight = originalFetch('/api/user/profile', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${candidateToken}`,
        'x-device-fingerprint': fp,
        'x-device-id': deviceId
      }
    })
      .then(async (verifyRes) => {
        if (verifyRes.status === 401) {
          const verifyData = await verifyRes.json().catch(() => ({}));
          return Boolean(
            verifyData?.sessionRevoked ||
            verifyData?.invalidToken ||
            verifyData?.code === 'SESSION_REVOKED'
          );
        }
        // Any 200, 429, 5xx, or transient status means do NOT force-logout the user
        return false;
      })
      .catch(() => false)
      .finally(() => {
        verifySessionInFlight = null;
      });
    return verifySessionInFlight;
  };

  window.fetch = async function (...args) {
    let requestToken = null;
    
    // Inject x-device-fingerprint and stable per-install x-device-id into all API requests
    const urlStr = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
    if (urlStr.includes('/api/')) {
      const fp = getSynchronousHardwareDeviceId();
      const deviceId = getClientDeviceId();
      if (!args[1]) args[1] = {};
      if (!args[1].headers) args[1].headers = {};
      
      if (args[1].headers instanceof Headers) {
        args[1].headers.set('x-device-fingerprint', fp);
        args[1].headers.set('x-device-id', deviceId);
      } else {
        args[1].headers['x-device-fingerprint'] = fp;
        args[1].headers['x-device-id'] = deviceId;
      }
    }

    if (args[1] && args[1].headers) {
      const headers = args[1].headers;
      let authHeader = null;
      if (typeof headers.get === 'function') {
        authHeader = headers.get('Authorization') || headers.get('authorization');
      } else {
        authHeader = headers['Authorization'] || headers['authorization'];
      }
      if (authHeader && authHeader.startsWith('Bearer ')) {
        requestToken = authHeader.split(' ')[1];
      }
    }

    const response = await originalFetch(...args);
    if (response.status === 401) {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;
      const isPublicRoute = url && (
        url.includes('/api/auth/login') ||
        url.includes('/api/auth/verify') ||
        url.includes('/api/auth/resend-code') ||
        url.includes('/api/auth/forgot-password') ||
        url.includes('/api/auth/reset-password') ||
        url.includes('/api/auth/logout') ||
        url.includes('/api/health/smtp')
      );
      if (!isPublicRoute) {
        const currentToken = localStorage.getItem('ds_ai_token');
        if (requestToken && requestToken === currentToken) {
          response.clone().json().then(async (data) => {
            if (data?.sessionRevoked || data?.invalidToken || data?.code === 'SESSION_REVOKED') {
              const isDirectProfileCheck = Boolean(url && url.includes('/api/user/profile'));
              const confirmed = isDirectProfileCheck
                ? true
                : await confirmSessionRevoked(currentToken);
              // Re-check token wasn't replaced while confirmation request was in flight
              if (confirmed && localStorage.getItem('ds_ai_token') === currentToken) {
                window.dispatchEvent(new CustomEvent('session-expired', {
                  detail: { revoked: true, code: data.code || 'SESSION_REVOKED', message: data.error }
                }));
              } else if (!confirmed) {
                console.warn('[Auth] Ignored unconfirmed transient 401 from:', url);
              }
            }
          }).catch(() => {});
        }
      }
    }
    return response;
  };
  window.fetch.__isWrapped = true;
}

// Default Initial Skills Database
const INITIAL_SKILLS = [];

const VALID_TABS = new Set([
  'dashboard',
  'faculty',
  'opportunities',
  'timetable',
  'chats',
  'community',
  'marketplace',
  'campus',
  'guide',
  'toolkit'
]);

function resolveInitialUser() {
  try {
    const storedToken = localStorage.getItem('ds_ai_token');
    if (storedToken) {
      const cachedUser = localStorage.getItem('ds_ai_user');
      return cachedUser ? JSON.parse(cachedUser) : null;
    }
    const savedGuest = localStorage.getItem('ds_guest_user');
    const hasGuestSession = sessionStorage.getItem('ds_guest_session') === '1';
    if (savedGuest && hasGuestSession) {
      return JSON.parse(savedGuest);
    }
    // Allow direct deep-linked public SEO pages (e.g. /pyq-hub, /mess-menu, /faculty-directory)
    // to render real content for visitors and search crawlers while `/` stays on Login.
    if (typeof window !== 'undefined' && isPublicContentPath(window.location.pathname)) {
      return {
        name: 'Guest Student',
        email: 'guest@vitbhopal.ac.in',
        isGuest: true,
        isVitBhopal: true,
        role: 'guest',
        semester: 1,
        courses: []
      };
    }
    return null;
  } catch {
    return null;
  }
}

function resolveInitialTab(initialUser) {
  try {
    const pathname = window.location.pathname || '/';
    if (isPublicContentPath(pathname)) {
      const route = getSeoRouteByPath(pathname);
      if (route?.tab && VALID_TABS.has(route.tab)) return route.tab;
    }
    const params = new URLSearchParams(window.location.search);
    const qTab = params.get('tab');
    if (qTab && VALID_TABS.has(qTab)) return qTab;
    const hash = window.location.hash.replace(/^#/, '');
    if (hash && VALID_TABS.has(hash)) return hash;
    const storedToken = localStorage.getItem('ds_ai_token');
    if (storedToken || initialUser?.isGuest) return 'dashboard';
    return 'auth';
  } catch {
    return 'auth';
  }
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('ds_ai_token'));
  const [user, setUser] = useState(() => resolveInitialUser());
  const [activeTab, setActiveTab] = useState(() => resolveInitialTab(resolveInitialUser()));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Offline-first profile sync
  const { syncStatus: profileSyncStatus, saveProfileUpdate } = useProfileSync(token);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState('profile');
  const [sessionSummary, setSessionSummary] = useState({ activeCount: 1, currentSessionId: null, privateChannel: null, otherDevicesPreview: [] });
  const [xpPoints, setXpPoints] = useState(() => user?.xpPoints || 0);
  const [skills, setSkills] = useState([]);
  const [opportunities, setOpportunities] = useState([]);
  const [lastUpdated, setLastUpdated] = useState('');
  const [clubs, setClubs] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(() => !user && !!token);
  const [scrolled, setScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const headerRef = useRef(null);
  const mainContentRef = useRef(null);
  const loggedOutRef = useRef(false);
  const [showAboutUs, setShowAboutUs] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showMobileProfileSheet, setShowMobileProfileSheet] = useState(false);
  const [showMobileToolsSheet, setShowMobileToolsSheet] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const { theme, setTheme, reducedMotion } = useTheme();
  const { showToast } = useToast();
  const [installPrompt, setInstallPrompt] = useState(null); // PWA install prompt
  const [highlightedEventId, setHighlightedEventId] = useState(null);
  const [guideVisible, setGuideVisible] = useState(false);
  const [eventsLocked, setEventsLocked] = useState(true);
  const lastScrollY = useRef(0);

  // Global WhatsApp-style Chat Notification System
  const [activeChatChannel, setActiveChatChannel] = useState('general');
  const {
    unreadCount,
    activeNotification,
    permissionStatus,
    requestPermission,
    dismissBanner,
    clearChannelUnread
  } = useChatNotifications({ user, activeTab, activeChatChannel });

  const handleOpenNotificationChat = useCallback((notif) => {
    dismissBanner();
    setActiveTab('chats');
    try {
      const chatRoute = getSeoRouteByTab('chats');
      window.history.pushState({ tab: 'chats' }, '', chatRoute.canonicalPath);
    } catch { /* ignore history error */ }
    if (notif?.channel) {
      setActiveChatChannel(notif.channel);
      window.__targetChatChannel = notif.channel;
      window.dispatchEvent(new CustomEvent('switch-chat-channel', { detail: { channel: notif.channel } }));
    }
  }, [dismissBanner]);

  // Global Ctrl+K / Cmd+K quick search palette and Escape-to-close shortcut
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette(prev => !prev);
      } else if (e.key === 'Escape') {
        if (showMobileToolsSheet) setShowMobileToolsSheet(false);
        else if (showMobileProfileSheet) setShowMobileProfileSheet(false);
        else if (showAboutUs) setShowAboutUs(false);
        else if (showFeedback) setShowFeedback(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showMobileToolsSheet, showMobileProfileSheet, showAboutUs, showFeedback]);

  // Sync activeChatChannel with CommunityPage and clear unread
  useEffect(() => {
    const handleActiveChannelChange = (e) => {
      if (e.detail && e.detail.channel) {
        setActiveChatChannel(e.detail.channel);
        window.__currentActiveChatChannel = e.detail.channel;
        clearChannelUnread(e.detail.channel);
      }
    };
    window.addEventListener('active-chat-channel-changed', handleActiveChannelChange);
    return () => window.removeEventListener('active-chat-channel-changed', handleActiveChannelChange);
  }, [clearChannelUnread]);

  // Clear unread when user opens the chat tab
  useEffect(() => {
    if (activeTab === 'chats' || activeTab === 'community') {
      clearChannelUnread(window.__currentActiveChatChannel || activeChatChannel);
    }
  }, [activeTab, activeChatChannel, clearChannelUnread]);

  useEffect(() => {
    cachedFetch('/api/settings/guide-visible')
      .then(res => res.json())
      .then(data => {
        if (data && typeof data.visible === 'boolean') {
          setGuideVisible(data.visible);
        }
      })
      .catch(err => console.error('Failed to load guide visibility:', err));

    cachedFetch('/api/settings/events-locked')
      .then(res => res.json())
      .then(data => {
        if (data && typeof data.locked === 'boolean') {
          setEventsLocked(data.locked);
        }
      })
      .catch(err => console.error('Failed to load events lock status:', err));
  }, []);

  const handleToggleGuideVisibility = async () => {
    try {
      const nextVisible = !guideVisible;
      const res = await fetch('/api/settings/guide-visible', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ visible: nextVisible })
      });
      const data = await res.json();
      if (res.ok) {
        setGuideVisible(nextVisible);
      } else {
        showToast(data.error || 'Failed to update visibility', 'error');
      }
    } catch (err) {
      console.error('Failed to update guide visibility:', err);
      showToast('Network error updating guide visibility.', 'error');
    }
  };

  const handleToggleEventsLock = async () => {
    const nextLocked = !eventsLocked;
    // Optimistic UI update
    setEventsLocked(nextLocked);
    try {
      const res = await fetch('/api/settings/events-locked', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ locked: nextLocked })
      });
      const data = await res.json();
      if (!res.ok) {
        // Revert on failure
        setEventsLocked(!nextLocked);
        showToast(data.error || 'Failed to update lock status', 'error');
      }
    } catch (err) {
      console.error('Failed to update events lock:', err);
      // Revert on error
      setEventsLocked(!nextLocked);
      showToast('Network error updating lock status.', 'error');
    }
  };

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const handleAppInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallApp = useCallback(async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') setInstallPrompt(null);
  }, [installPrompt]);


  useEffect(() => {
    let ticking = false;
    let rafId = null;
    const handleScroll = () => {
      if (!ticking) {
        rafId = window.requestAnimationFrame(() => {
          const el = mainContentRef.current;
          const currentY = (el && el.scrollTop) ? el.scrollTop : window.scrollY;
          const isScrolled = currentY > 20;
          setScrolled(prev => prev !== isScrolled ? isScrolled : prev);

          if (currentY <= 20) {
            setNavHidden(prev => prev ? false : prev);
          } else if (currentY > lastScrollY.current + 8 && currentY > 60) {
            setNavHidden(prev => !prev ? true : prev);
          } else if (currentY < lastScrollY.current - 8) {
            setNavHidden(prev => prev ? false : prev);
          }
          lastScrollY.current = currentY;

          // Update scroll progress via DOM ref (no React re-render)
          if (headerRef.current) {
            const maxScroll = el
              ? (el.scrollHeight - el.clientHeight)
              : (document.body.scrollHeight - window.innerHeight);
            const progress = maxScroll > 0 ? Math.min(currentY / maxScroll, 1) : 0;
            headerRef.current.style.setProperty('--scroll-progress', progress);
          }
          ticking = false;
          rafId = null;
        });
        ticking = true;
      }
    };
    const el = mainContentRef.current;
    window.addEventListener('scroll', handleScroll, { passive: true });
    if (el) el.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (el) el.removeEventListener('scroll', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  const handleTouchStart = (e) => {
    const target = e.target;
    const tagName = target.tagName.toLowerCase();
    const activeTag = document.activeElement?.tagName?.toLowerCase();

    // Never hijack swipes on inputs, active form controls, modals, PYQ workspace, chat, or timetable
    if (
      activeTab === 'community' ||
      activeTab === 'chats' ||
      activeTab === 'timetable' ||
      activeTab === 'marketplace' ||
      showCommandPalette ||
      showEditProfile ||
      showFeedback ||
      showAboutUs ||
      showMobileProfileSheet ||
      showMobileToolsSheet ||
      tagName === 'input' ||
      tagName === 'textarea' ||
      tagName === 'select' ||
      tagName === 'button' ||
      activeTag === 'input' ||
      activeTag === 'textarea' ||
      activeTag === 'select' ||
      target.closest('[role="dialog"]') ||
      target.closest('.modal-overlay') ||
      target.closest('.pyq-workspace') ||
      target.closest('.pyq-filters-container') ||
      target.closest('.pyq-papers-grid') ||
      target.closest('.paper-files-list') ||
      target.closest('.ai-tutor-overlay') ||
      target.closest('.course-grid') ||
      target.closest('.segmented-control') ||
      target.closest('.filter-sheet-categories') ||
      target.closest('.quick-list')
    ) {
      touchStartX.current = 0;
      touchStartY.current = 0;
      return;
    }
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === 0 || touchStartY.current === 0) return;

    const diffX = touchStartX.current - e.changedTouches[0].clientX;
    const diffY = touchStartY.current - e.changedTouches[0].clientY;

    if (Math.abs(diffX) > Math.abs(diffY) * 2.2 && Math.abs(diffX) > 110) {
      const tabs = [];
      if (user) {
        tabs.push('dashboard', 'timetable', 'community', 'opportunities');
        if (guideVisible || user.role === 'admin') {
          tabs.push('guide');
        }
        tabs.push('campus');
      } else {
        tabs.push('dashboard', 'community', 'opportunities');
        if (guideVisible) {
          tabs.push('guide');
        }
      }

      const currentIndex = tabs.indexOf(activeTab);
      if (currentIndex !== -1) {
        if (diffX > 0 && currentIndex < tabs.length - 1) {
          handleTabClick(tabs[currentIndex + 1]);
        } else if (diffX < 0 && currentIndex > 0) {
          handleTabClick(tabs[currentIndex - 1]);
        }
      }
    }

    touchStartX.current = 0;
    touchStartY.current = 0;
  };



  // Reset scroll offset on tab switch
  useEffect(() => {
    try {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      window.scrollTo(0, 0);
    }
    if (mainContentRef.current) {
      mainContentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Global History, Hash Deep-Link & Phone Back Gesture Manager
  useEffect(() => {
    if (!window.history.state && activeTab && activeTab !== 'auth') {
      try {
        const cleanPath = isPublicContentPath(window.location.pathname)
          ? window.location.pathname
          : getSeoRouteByTab(activeTab).canonicalPath;
        window.history.replaceState({ tab: activeTab }, '', `${cleanPath}${window.location.search || ''}`);
      } catch (e) {}
    }

    const handleHashChange = () => {
      const hashTab = (window.location.hash || '').replace(/^#/, '').split('?')[0].toLowerCase();
      if (VALID_TABS.has(hashTab) && hashTab !== activeTab) {
        setActiveTab(hashTab);
      }
    };

    const handleGlobalPopState = (e) => {
      // 1. Close global modals if open
      if (showCommandPalette) {
        setShowCommandPalette(false);
        return;
      }
      if (showMobileToolsSheet) {
        setShowMobileToolsSheet(false);
        return;
      }
      if (showEditProfile) {
        setShowEditProfile(false);
        return;
      }
      if (showFeedback) {
        setShowFeedback(false);
        return;
      }
      if (showAboutUs) {
        setShowAboutUs(false);
        return;
      }
      if (showMobileProfileSheet) {
        setShowMobileProfileSheet(false);
        return;
      }

      // 2. Tab history pop navigation (only if not on community/chats where CommunityPage handles its own view stack)
      if (activeTab !== 'community' && activeTab !== 'chats') {
        const state = e.state;
        const pathRoute = getSeoRouteByPath(window.location.pathname);
        const hashTab = (window.location.hash || '').replace(/^#/, '').split('?')[0].toLowerCase();
        if (state && state.tab && VALID_TABS.has(state.tab)) {
          setActiveTab(state.tab);
        } else if (isPublicContentPath(window.location.pathname) && pathRoute?.tab && VALID_TABS.has(pathRoute.tab)) {
          setActiveTab(pathRoute.tab);
        } else if (VALID_TABS.has(hashTab)) {
          setActiveTab(hashTab);
        } else if (activeTab !== 'dashboard') {
          setActiveTab('dashboard');
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleGlobalPopState);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleGlobalPopState);
    };
  }, [showCommandPalette, showMobileToolsSheet, showEditProfile, showFeedback, showAboutUs, showMobileProfileSheet, activeTab]);

  // Keep document title, meta tags, canonical link, and JSON-LD synchronized with active route/tab
  useEffect(() => {
    const pathname = window.location.pathname;
    if (pathname === '/terms' || pathname === '/privacy') {
      applyClientSeoMeta(getSeoRouteByPath(pathname));
      return;
    }
    if (!token && !user?.isGuest) {
      applyClientSeoMeta(getSeoRouteByPath('/'));
      return;
    }
    const route = isPublicContentPath(pathname) && getSeoRouteByPath(pathname).tab === activeTab
      ? getSeoRouteByPath(pathname)
      : getSeoRouteByTab(activeTab);
    applyClientSeoMeta(route);
  }, [activeTab, token, user?.isGuest]);

  const handleTabClick = useCallback((tab) => {
    if (tab !== activeTab) {
      try {
        const route = getSeoRouteByTab(tab);
        window.history.pushState({ tab }, '', route.canonicalPath);
      } catch (e) {}
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setShowMobileProfileSheet(false);
    setShowMobileToolsSheet(false);
  }, [activeTab]);

  const handleRequireAuth = useCallback(() => {
    loggedOutRef.current = true;
    localStorage.removeItem('ds_guest_user');
    localStorage.removeItem('ds_ai_token');
    localStorage.removeItem('ds_ai_user');
    setToken(null);
    setUser(null);
    setActiveTab('auth');
  }, []);

  const handleLogout = useCallback((options) => {
    const skipServerRevoke = Boolean(options && typeof options === 'object' && options.skipServerRevoke === true);
    loggedOutRef.current = true;
    // Never delete the server session on automatic revocation events — only on explicit user sign-out
    if (token && !skipServerRevoke) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      }).catch(err => console.error("Logout session revocation failed:", err));
    }
    localStorage.removeItem('ds_ai_token');
    localStorage.removeItem('ds_ai_user');
    localStorage.removeItem('ds_guest_user');
    sessionStorage.removeItem('ds_guest_session');
    localStorage.removeItem('profile_pending_sync');
    localStorage.removeItem('ds_selected_mess');
    localStorage.removeItem('ds_swipe_hint_seen');
    clearApiCache();
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('vitlife_session');
        bc.postMessage({ type: 'logout' });
        bc.close();
      }
    } catch { /* ignore */ }
    setSessionSummary({ activeCount: 1, currentSessionId: null, privateChannel: null, otherDevicesPreview: [] });
    // Purge service worker API cache to prevent stale sensitive data
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'PURGE_API_CACHE' });
    }
    // Explicitly delete all caches from the main thread for maximum security
    if ('caches' in window) {
      caches.keys().then((names) => {
        names.forEach(name => caches.delete(name));
      });
    }
    setToken(null);
    setUser(null);
    setSkills(INITIAL_SKILLS);
    setXpPoints(0);
    setActiveTab('auth');
    setMobileMenuOpen(false);
    setShowEditProfile(false);
    setShowMobileProfileSheet(false);
    setShowMobileToolsSheet(false);
  }, [token]);

  useEffect(() => {
    const handleSessionExpired = (e) => {
      if (e?.detail?.revoked) {
        showToast(e.detail.message || 'You were signed out from another device.', 'error');
        handleLogout({ skipServerRevoke: true });
      }
    };
    window.addEventListener('session-expired', handleSessionExpired);
    return () => window.removeEventListener('session-expired', handleSessionExpired);
  }, [handleLogout, showToast]);

  // Cross-tab session synchronization (storage events + BroadcastChannel)
  useEffect(() => {
    const handleStorageSync = (e) => {
      if (e.key === 'ds_ai_token' && !e.newValue && token) {
        clearApiCache();
        setToken(null);
        setUser(null);
        setActiveTab('auth');
      } else if (e.key === 'ds_ai_token' && e.newValue && e.newValue !== token) {
        setToken(e.newValue);
      } else if (e.key === 'ds_ai_user' && e.newValue) {
        try {
          setUser(JSON.parse(e.newValue));
        } catch { /* ignore */ }
      }
    };
    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('vitlife_session');
        bc.onmessage = (evt) => {
          if (evt?.data?.type === 'logout') {
            clearApiCache();
            setToken(null);
            setUser(null);
            setActiveTab('auth');
          } else if (evt?.data?.type === 'profile_updated' && evt.data.user) {
            setUser(evt.data.user);
          }
        };
      }
    } catch { /* ignore */ }
    window.addEventListener('storage', handleStorageSync);
    return () => {
      window.removeEventListener('storage', handleStorageSync);
      if (bc) bc.close();
    };
  }, [token]);

  // Multi-device session summary + real-time private Pusher login/revoke notifications
  useEffect(() => {
    if (!token || user?.isGuest) {
      setSessionSummary({ activeCount: 1, currentSessionId: null, privateChannel: null, otherDevicesPreview: [] });
      return;
    }

    let cancelled = false;
    let pusherClient = null;
    let privChannel = null;
    let mySessionId = null;

    const fetchSummary = async () => {
      try {
        const res = await fetch('/api/user/sessions/summary', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (cancelled) return null;
        mySessionId = data.currentSessionId || mySessionId;
        setSessionSummary({
          activeCount: data.activeCount || 1,
          currentSessionId: data.currentSessionId || null,
          privateChannel: data.privateChannel || null,
          otherDevicesPreview: data.otherDevicesPreview || []
        });
        return data;
      } catch {
        return null;
      }
    };

    (async () => {
      const summary = await fetchSummary();
      if (cancelled || !summary?.privateChannel) return;
      const pusherKey = import.meta.env.VITE_PUSHER_KEY;
      const pusherCluster = import.meta.env.VITE_PUSHER_CLUSTER || 'ap2';
      if (!pusherKey) return;

      try {
        const { default: Pusher } = await import('pusher-js');
        if (cancelled) return;
        pusherClient = new Pusher(pusherKey, {
          cluster: pusherCluster,
          forceTLS: true,
          authEndpoint: '/api/pusher/auth',
          auth: {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        });
        privChannel = pusherClient.subscribe(summary.privateChannel);

        privChannel.bind('session:created', (evt) => {
          if (cancelled) return;
          if (evt?.sessionId && evt.sessionId === mySessionId) return;
          setSessionSummary(prev => ({
            ...prev,
            activeCount: evt?.activeCount || (prev.activeCount + 1)
          }));
          showToast(
            `New sign-in detected on ${evt?.deviceLabel || 'another device'}. Open Security to review.`,
            'info'
          );
          fetchSummary();
        });

        privChannel.bind('session:revoked', (evt) => {
          if (cancelled) return;
          if (evt?.sessionId && mySessionId && evt.sessionId === mySessionId) {
            showToast('This session was signed out from another device.', 'error');
            handleLogout({ skipServerRevoke: true });
          } else {
            fetchSummary();
          }
        });

        privChannel.bind('session:revoked_others', (evt) => {
          if (cancelled) return;
          if (!evt?.keptSessionId || (mySessionId && evt.keptSessionId !== mySessionId)) {
            showToast('You were signed out because all other devices were revoked.', 'error');
            handleLogout({ skipServerRevoke: true });
          } else {
            fetchSummary();
          }
        });

        privChannel.bind('user:updated', () => {
          if (cancelled) return;
          fetchUserProfile();
        });
      } catch {
        // Fallback polling still keeps activeCount fresh
      }
    })();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchSummary();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchSummary();
    }, 90000);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
      if (pusherClient) {
        try {
          if (privChannel) {
            privChannel.unbind_all();
            pusherClient.unsubscribe(privChannel.name);
          }
          const st = pusherClient.connection?.state;
          if (st && !['disconnected', 'disconnecting', 'failed', 'unavailable'].includes(st)) {
            pusherClient.disconnect();
          }
        } catch { /* ignore closing WS teardown */ }
      }
    };
  }, [token, user?.isGuest, handleLogout, showToast]);


  const fetchUserProfile = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/user/profile', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const profile = await res.json();
        setUser(profile);
        localStorage.setItem('ds_ai_user', JSON.stringify(profile));
        setXpPoints(profile.xpPoints || 0);

        // Map skills with their progress stored on server
        const mappedSkills = INITIAL_SKILLS.map(skill => ({
          ...skill,
          status: profile.skillsProgress?.[skill.id] || 'To Do'
        }));
        setSkills(mappedSkills);
      } else if (res.status === 401 || res.status === 403) {
        const data = await res.json().catch(() => ({}));
        if (data.sessionRevoked || data.invalidToken) {
          handleLogout({ skipServerRevoke: true });
        } else {
          // Cold start or transient auth error - keep cached user profile
          const cachedUser = localStorage.getItem('ds_ai_user');
          if (cachedUser) {
            try {
              const profile = JSON.parse(cachedUser);
              setUser(profile);
              setXpPoints(profile.xpPoints || 0);
            } catch (e) {}
          }
        }
      } else {
        // Temporary server/network error - try fallback to cached profile
        const cachedUser = localStorage.getItem('ds_ai_user');
        if (cachedUser) {
          const profile = JSON.parse(cachedUser);
          setUser(profile);
          setXpPoints(profile.xpPoints || 0);
          const mappedSkills = INITIAL_SKILLS.map(skill => ({
            ...skill,
            status: profile.skillsProgress?.[skill.id] || 'To Do'
          }));
          setSkills(mappedSkills);
        }
      }
    } catch (err) {
      console.error("Failed to load user profile: ", err);
      // Offline fallback: try reading cached profile if exists
      const cachedUser = localStorage.getItem('ds_ai_user');
      if (cachedUser) {
        const profile = JSON.parse(cachedUser);
        setUser(profile);
        setXpPoints(profile.xpPoints || 0);
        const mappedSkills = INITIAL_SKILLS.map(skill => ({
          ...skill,
          status: profile.skillsProgress?.[skill.id] || 'To Do'
        }));
        setSkills(mappedSkills);
      }
    } finally {
      setLoading(false);
    }
  }, [token, handleLogout]);

  const fetchOpportunities = useCallback(async () => {
    try {
      const headers = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await cachedFetch('/api/opportunities', { headers });
      if (res.ok) {
        const data = await res.json();
        setOpportunities(data.opportunities || []);
        setLastUpdated(data.lastUpdated || '');
      } else {
        console.error("Failed to fetch opportunities from Express API");
      }
    } catch (error) {
      console.error("Error communicating with backend: ", error);
    }
  }, [token]);

  const fetchClubs = useCallback(async () => {
    try {
      const res = await cachedFetch('/api/clubs');
      if (res.ok) {
        const data = await res.json();
        setClubs(data.clubs || []);
      } else {
        console.error("Failed to fetch clubs from Express API");
      }
    } catch (error) {
      console.error("Error communicating with backend: ", error);
    }
  }, []);

  const fetchEvents = useCallback(async () => {
    try {
      const res = await cachedFetch('/api/events');
      if (res.ok) {
        const data = await res.json();
        setEvents(data.events || []);
      } else {
        console.error("Failed to fetch events from Express API");
      }
    } catch (error) {
      console.error("Error communicating with backend: ", error);
    }
  }, []);

  // Initialize and load user profile on token change or startup
  useEffect(() => {
    if (token) {
      loggedOutRef.current = false;
      Promise.resolve().then(() => {
        fetchUserProfile();
      });
    } else {
      Promise.resolve().then(() => {
        if (!loggedOutRef.current) {
          // Check for a saved guest session first
          const savedGuest = localStorage.getItem('ds_guest_user');
          if (savedGuest) {
            try {
              const guestUser = JSON.parse(savedGuest);
              setUser(guestUser);
            } catch {
              localStorage.removeItem('ds_guest_user');
            }
          } else {
            // Default new visitors to Guest User mode on Home/Dashboard page
            const defaultGuestUser = {
              name: 'VITian',
              email: 'guest@vitbhopal.ac.in',
              isGuest: true,
              role: 'student',
              isVitBhopal: true,
              semester: 1,
              courses: ['DBMS', 'DSA'],
              registrationNumber: '25GUEST0001'
            };
            localStorage.setItem('ds_guest_user', JSON.stringify(defaultGuestUser));
            setUser(defaultGuestUser);
          }
        }
        setLoading(false);
      });
    }
  }, [token, fetchUserProfile]);

  // Load opportunities on token load
  useEffect(() => {
    Promise.resolve().then(() => {
      fetchOpportunities();
      fetchClubs();
      fetchEvents();
    });
  }, [token, fetchOpportunities, fetchClubs, fetchEvents]);

  const handleLoginSuccess = (newToken, newUser) => {
    loggedOutRef.current = false;
    if (newUser?.isGuest) {
      // Guest: session-scoped so fresh browser visits default to Login
      sessionStorage.setItem('ds_guest_session', '1');
      localStorage.setItem('ds_guest_user', JSON.stringify(newUser));
      setToken(null);
      setUser(newUser);
    } else {
      sessionStorage.removeItem('ds_guest_session');
      localStorage.removeItem('ds_guest_user');
      localStorage.setItem('ds_ai_token', newToken);
      localStorage.setItem('ds_ai_user', JSON.stringify(newUser));
      setToken(newToken);
      setUser(newUser);
    }
    if (typeof window !== 'undefined' && isPublicContentPath(window.location.pathname)) {
      const target = getSeoRouteByPath(window.location.pathname);
      if (target?.tab && VALID_TABS.has(target.tab)) {
        setActiveTab(target.tab);
        return;
      }
    }
    setActiveTab('dashboard');
  };

  // Sync skill status changes to the Express server
  const handleUpdateSkillStatus = async (skillId, newStatus) => {
    const updated = skills.map(skill => {
      if (skill.id === skillId) {
        return { ...skill, status: newStatus };
      }
      return skill;
    });
    setSkills(updated);

    const newProgress = {};
    updated.forEach(s => {
      if (s.status !== 'To Do') {
        newProgress[s.id] = s.status;
      }
    });

    await saveProfileUpdate({ skillsProgress: newProgress }, user, setUser);
  };

  const handleUpdateSemester = async (newSemester) => {
    const semNum = parseInt(newSemester, 10) || 1;
    await saveProfileUpdate({ semester: semNum }, user, setUser);
  };

  const handleUpdateProfile = async (newName, newSemester, extraFields = {}) => {
    const payload = { ...(extraFields || {}) };
    if (typeof newName === 'string' && newName.trim()) {
      payload.name = newName.trim();
    }
    if (newSemester !== undefined && newSemester !== null) {
      payload.semester = parseInt(newSemester, 10) || 1;
    }
    if (Object.keys(payload).length === 0) return;
    await saveProfileUpdate(payload, user, setUser);
    setShowEditProfile(false);
    showToast('Profile settings updated', 'success');
  };

  const handleTokenRefresh = useCallback((newToken, updatedUser) => {
    if (newToken) {
      localStorage.setItem('ds_ai_token', newToken);
      setToken(newToken);
    }
    if (updatedUser) {
      localStorage.setItem('ds_ai_user', JSON.stringify(updatedUser));
      setUser(updatedUser);
    }
  }, []);

  const handleSaveProfileData = useCallback(async (patch) => {
    if (!patch || typeof patch !== 'object') return;
    if (user?.isGuest || !token) {
      const nextUser = { ...(user || {}), ...patch };
      setUser(nextUser);
      try {
        localStorage.setItem('ds_guest_user', JSON.stringify(nextUser));
      } catch { /* ignore storage error */ }
      return;
    }
    await saveProfileUpdate(patch, user, setUser);
  }, [user, token, saveProfileUpdate]);

  const handleUpdateTimetable = async (newTimetable) => {
    await saveProfileUpdate({ timetable: newTimetable }, user, setUser);
  };

  // Extract student registration number from college email (firstname.regnumber@vitbhopal.ac.in)
  const getRegNumber = () => {
    if (!user || !user.isVitBhopal || !user.email) return '';
    const parts = user.email.split('@')[0].split('.');
    if (parts.length >= 2) {
      return parts[1].toUpperCase();
    }
    return '';
  };

  // Statistics calculation
  const totalSkills = skills.length;
  const completedSkills = skills.filter(s => s.status === 'Completed').length;
  const inProgressSkills = skills.filter(s => s.status === 'In Progress').length;
  const inProgressSkillsList = skills.filter(s => s.status === 'In Progress');

  const stats = {
    totalSkills,
    completedSkills,
    inProgressSkills,
    inProgressSkillsList,
    xpPoints
  };

  const renderActiveComponent = () => {
    switch (activeTab) {
      case 'faculty':
        return <FacultyDirectory user={user} onRequireAuth={handleRequireAuth} onBackToApp={() => handleTabClick('dashboard')} />;
      case 'toolkit':
        return (
          <ErrorBoundary>
            <AcademicToolkit
              user={user}
              onSaveProfileData={handleSaveProfileData}
              onNavigate={handleTabClick}
            />
          </ErrorBoundary>
        );
      case 'opportunities':
        return (
          <Opportunities 
            user={user}
            initialOpportunities={opportunities} 
            lastUpdated={lastUpdated} 
            onRefreshData={fetchOpportunities}
          />
        );
      case 'guide':
        return (
          <VITBhopalGuide 
            isVitBhopal={user ? user.isVitBhopal : false} 
            userSemester={user ? user.semester : 1}
            userProgram={user ? user.program : ''}
            isAdmin={user && user.role === 'admin'}
            guideVisible={guideVisible}
            onToggleGuideVisibility={handleToggleGuideVisibility}
          />
        );
      case 'timetable':
        if (!user) {
          return (
            <ErrorBoundary>
              <Dashboard
                user={user}
                skills={skills}
                xpPoints={xpPoints}
                opportunities={opportunities}
                clubs={clubs}
                events={events}
                eventsLocked={eventsLocked}
                onToggleEventsLock={handleToggleEventsLock}
                onEventClick={(event) => {
                  setHighlightedEventId(event.id);
                  handleTabClick('campus');
                }}
                onNavigate={handleTabClick}
                onUpdateSemester={handleUpdateSemester}
                onUpdateDefaultMess={(messId) => handleSaveProfileData({ defaultMess: messId })}
                onRefreshEvents={fetchEvents}
              />
            </ErrorBoundary>
          );
        }
        return (
          <TimetablePage 
            user={user}
            onUpdateTimetable={handleUpdateTimetable}
            onSaveProfileData={handleSaveProfileData}
            onNavigate={handleTabClick}
            syncStatus={profileSyncStatus}
          />
        );
      case 'chats':
        return (
          <ErrorBoundary>
            <CommunityPage 
              key="chats"
              user={user}
              onRequireAuth={handleRequireAuth}
              onLogout={handleLogout}
              initialSubTab="chats"
              onBackToApp={() => handleTabClick('dashboard')}
            />
          </ErrorBoundary>
        );
      case 'community':
        return (
          <ErrorBoundary>
            <CommunityPage 
              key="community"
              user={user}
              onRequireAuth={handleRequireAuth}
              onLogout={handleLogout}
              initialSubTab="pyq"
              onBackToApp={() => handleTabClick('dashboard')}
            />
          </ErrorBoundary>
        );
      case 'marketplace':
        return (
          <ErrorBoundary>
            <MarketplacePage 
              key="marketplace"
              user={user}
              onRequireAuth={handleRequireAuth}
              onBackToApp={() => handleTabClick('dashboard')}
            />
          </ErrorBoundary>
        );
      case 'campus':
        if (!user) {
          return (
            <ErrorBoundary>
              <Dashboard
                user={user}
                skills={skills}
                xpPoints={xpPoints}
                opportunities={opportunities}
                clubs={clubs}
                events={events}
                eventsLocked={eventsLocked}
                onToggleEventsLock={handleToggleEventsLock}
                onEventClick={(event) => {
                  setHighlightedEventId(event.id);
                  handleTabClick('campus');
                }}
                onNavigate={handleTabClick}
                onUpdateSemester={handleUpdateSemester}
                onUpdateDefaultMess={(messId) => handleSaveProfileData({ defaultMess: messId })}
                onRefreshEvents={fetchEvents}
              />
            </ErrorBoundary>
          );
        }
        return (
          <ErrorBoundary>
            <CampusLife 
              user={user} 
              token={token} 
              clubs={clubs}
              events={events}
              fetchClubs={fetchClubs}
              fetchEvents={fetchEvents}
              initialSelectedEventId={highlightedEventId}
              clearInitialSelectedEvent={() => setHighlightedEventId(null)}
              eventsLocked={eventsLocked}
              onToggleEventsLock={handleToggleEventsLock}
            />
          </ErrorBoundary>
        );
      default:
        return (
          <ErrorBoundary>
            <Dashboard 
              stats={stats} 
              user={user}
              opportunities={opportunities} 
              onNavigate={handleTabClick}
              onOpenSearch={() => setShowCommandPalette(true)}
              onOpenSettings={() => {
                setProfileInitialTab(user?.isGuest ? 'preferences' : 'security');
                setShowEditProfile(true);
              }}
              onToggleTheme={(targetTheme) =>
                setTheme(
                  targetTheme === 'light' || targetTheme === 'dark'
                    ? targetTheme
                    : theme === 'dark'
                      ? 'light'
                      : 'dark'
                )
              }
              onUpdateSemester={handleUpdateSemester}
              clubs={clubs}
              events={events}
              fetchEvents={fetchEvents}
              token={token}
              theme={theme}
              eventsLocked={eventsLocked}
              onToggleEventsLock={handleToggleEventsLock}
              isAdmin={user && user.role === 'admin'}
              onNavigateToEvent={(eventId) => {
                setHighlightedEventId(eventId);
                handleTabClick('campus');
              }}
            />
          </ErrorBoundary>
        );
    }
  };

  // Handle client-side routing for legal compliance documents
  if (window.location.pathname === '/terms') {
    return (
      <Suspense fallback={<FullPageLoader text="Loading Terms & Conditions..." />}>
        <TermsAndConditions />
      </Suspense>
    );
  }
  if (window.location.pathname === '/privacy') {
    return (
      <Suspense fallback={<FullPageLoader text="Loading Privacy Policy..." />}>
        <PrivacyPolicy />
      </Suspense>
    );
  }

  // Render Login/Signup if not authenticated (guests bypass this with user.isGuest)
  if (!token && !user?.isGuest) {
    return (
      <Suspense fallback={null}>
        <Auth onLoginSuccess={handleLoginSuccess} theme={theme} setTheme={setTheme} onShowFeedback={() => setShowFeedback(true)} />
      </Suspense>
    );
  }

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
    <div className="app-container">
      {/* WhatsApp-Style In-App Real-Time Notification Banner */}
      <WhatsAppNotificationBanner 
        notification={activeNotification}
        onOpenChat={handleOpenNotificationChat}
        onClose={dismissBanner}
      />

      {/* Sidebar Navigation */}
      <AppSidebar
        user={user}
        activeTab={activeTab}
        onTabClick={handleTabClick}
        guideVisible={guideVisible}
        profileSyncStatus={profileSyncStatus}
        installPrompt={installPrompt}
        onInstallApp={handleInstallApp}
        onFeedback={() => setShowFeedback(true)}
        onAboutUs={() => setShowAboutUs(true)}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={() => setTheme(prev => prev === 'dark' ? 'light' : 'dark')}
        onEditProfile={() => { setProfileInitialTab(user?.isGuest ? 'preferences' : 'profile'); setShowEditProfile(true); }}
        onOpenSecurity={() => { setProfileInitialTab(user?.isGuest ? 'preferences' : 'security'); setShowEditProfile(true); }}
        activeDeviceCount={sessionSummary.activeCount}
        onOpenSearch={() => setShowCommandPalette(true)}
        unreadCount={unreadCount}
      />

      {/* Main Panel View */}
      <main 
        ref={mainContentRef}
        className="main-content"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Floating Top Navigation Bar */}
        <header ref={headerRef} className={`top-bar ${scrolled ? 'scrolled' : ''} ${navHidden ? 'nav-hidden' : ''}`}>
          {/* Scroll progress bar */}
          <div className="top-bar-progress" />
          {/* Animated shimmer line */}
          <div className="top-bar-shimmer" />

          {/* Mobile website branding & profile row: visible initially, collapses/disappears on scroll down */}
          <div className="top-bar-mobile-header-row">
            <div className="top-bar-mobile-brand" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span style={{ fontWeight: 800, letterSpacing: '-0.02em', color: 'hsl(var(--text-primary))' }}>VIT LIFE</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.12em', color: 'hsl(var(--text-muted))', fontFamily: 'var(--font-mono)' }}>BHOPAL</span>
            </div>

            {/* Mobile Header Actions (Profile & Theme togglers) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              {/* PWA Install button — mobile */}
              {installPrompt && (
                <button
                  className="top-bar-mobile-theme-btn pwa-install-btn-mobile"
                  onClick={handleInstallApp}
                  title="Install App"
                  aria-label="Install VIT Life Progressive Web App"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: 'hsl(var(--primary))',
                    width: 'auto',
                    borderRadius: '20px',
                    padding: '0 0.75rem'
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  Install
                </button>
              )}
              <button 
                className="top-bar-mobile-theme-btn"
                onClick={() => setShowCommandPalette(true)}
                title="Quick Search (Ctrl+K)"
                aria-label="Open quick search"
                style={{ display: 'flex' }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="17" height="17" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </button>
              <button 
                className="top-bar-mobile-theme-btn"
                onClick={() => setTheme(prev => prev === 'dark' ? 'light' : 'dark')}
                title="Toggle Light/Dark Theme"
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                style={{ display: 'flex' }}
              >
                {theme === 'dark' ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="18" height="18" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" />
                    <line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" />
                    <line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="18" height="18" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                )}
              </button>

              <button 
                className="top-bar-mobile-profile-btn"
                onClick={() => setShowMobileProfileSheet(true)}
                title="Profile & Settings"
                aria-label="Open Profile and Account Settings"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="18" height="18" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx="12" cy="7" r="4" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            </div>
          </div>

          <nav className="top-bar-nav" aria-label="Main Navigation">
            <button className="top-bar-link" onClick={() => handleTabClick('dashboard')} aria-label="Go to Dashboard Home">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                <polyline points="9 22 9 12 15 12 15 22"/>
              </svg>
              Home
            </button>
            <button className="top-bar-link" onClick={() => setShowAboutUs(true)} aria-label="About VIT Life">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              About Us
            </button>
            <a 
              href="https://github.com/aditya-dev06" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="top-bar-link"
              aria-label="Visit GitHub repository"
            >
              <svg height="14" width="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
              </svg>
              GitHub
            </a>
          </nav>
        </header>

        <Suspense fallback={<SkeletonGrid count={6} />}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}
            >
              {renderActiveComponent()}
            </motion.div>
          </AnimatePresence>
        </Suspense>
      </main>
      {showEditProfile && (
        <Suspense fallback={null}>
          <EditProfileModal
            user={user}
            token={token}
            initialTab={profileInitialTab}
            handleLogout={handleLogout}
            onClose={() => { setShowEditProfile(false); setProfileInitialTab('profile'); }}
            onSave={handleUpdateProfile}
            onTokenRefresh={handleTokenRefresh}
          />
        </Suspense>
      )}
      {showCommandPalette && (
        <Suspense fallback={null}>
          <CommandPalette
            isOpen={showCommandPalette}
            onClose={() => setShowCommandPalette(false)}
            onNavigate={handleTabClick}
            onOpenSettings={() => { setShowCommandPalette(false); setProfileInitialTab(user?.isGuest ? 'preferences' : 'profile'); setShowEditProfile(true); }}
            onOpenFeedback={() => { setShowCommandPalette(false); setShowFeedback(true); }}
            user={user}
            guideVisible={guideVisible}
            clubs={clubs}
            events={events}
            opportunities={opportunities}
          />
        </Suspense>
      )}
      {showAboutUs && (
        <div className="modal-overlay" onClick={() => setShowAboutUs(false)} style={{ zIndex: 1000 }}>
          <div className="modal-content" role="dialog" aria-modal="true" aria-labelledby="about-us-heading" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h2 id="about-us-heading" style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: 'hsl(var(--text-primary))', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Info size={18} strokeWidth={1.75} aria-hidden="true" /> About VIT Life
              </h2>
              <button 
                onClick={() => setShowAboutUs(false)} 
                aria-label="Close About Us dialog"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'hsl(var(--text-secondary))',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            <div style={{ color: 'hsl(var(--text-secondary))', fontSize: '0.95rem', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p>
                 Welcome to <strong>VIT Life</strong>, a premium, centralized ecosystem designed for student developers and tech enthusiasts. Our goal is to connect you with the latest events, hackathons, and club recruitment.
              </p>
              <p>
                Built by a dedicated team at the <strong>VIT Life Developer Network</strong>. We focus on modern interactions, premium aesthetics, and responsive performance.
              </p>
              <div style={{ borderTop: '1px solid hsla(var(--border-glass))', paddingTop: '1rem', marginTop: '0.5rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'hsl(var(--text-primary))', marginBottom: '0.5rem' }}>Core Mission</h3>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <li>Promote collaborative peer learning and mentorship</li>
                  <li>Provide real-time visibility into club activities</li>
                  <li>Enable interactive project showreels and skill maps</li>
                </ul>
              </div>
              <div style={{ borderTop: '1px solid hsla(var(--border-glass))', paddingTop: '1rem', fontSize: '0.85rem', color: 'hsl(var(--text-muted))', display: 'flex', justifyContent: 'space-between' }}>
                <span>Version 2.1.0</span>
                <span>VIT Life Devs {new Date().getFullYear()}</span>
              </div>
            </div>
          </div>
        </div>
      )}
      {showFeedback && (
        <Suspense fallback={null}>
          <FeedbackModal
            user={user}
            onClose={() => setShowFeedback(false)}
          />
        </Suspense>
      )}
      {/* Mobile Bottom Navigation (Dock) — 5 ergonomic items so it never overflows */}
      {(() => {
        const isMoreActive = ['toolkit', 'campus', 'timetable', 'faculty', 'marketplace', 'guide'].includes(activeTab);
        const dockItems = [
          {
            icon: (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="20" height="20">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
                <polyline points="9 22 9 12 15 12 15 22" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            ),
            label: 'Home',
            onClick: () => handleTabClick('dashboard'),
            className: activeTab === 'dashboard' ? 'active' : ''
          },
          {
            icon: (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="20" height="20" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                <polyline points="14 2 14 8 20 8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                <line x1="8" y1="13" x2="16" y2="13" strokeWidth="2.2" strokeLinecap="round"/>
                <line x1="8" y1="17" x2="13" y2="17" strokeWidth="2.2" strokeLinecap="round"/>
              </svg>
            ),
            label: 'PYQs',
            onClick: () => handleTabClick('community'),
            className: activeTab === 'community' ? 'active' : ''
          },
          {
            icon: (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="20" height="20">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            ),
            label: 'Chat',
            badge: unreadCount,
            onClick: () => handleTabClick('chats'),
            className: activeTab === 'chats' ? 'active' : ''
          },
          {
            icon: (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="20" height="20">
                <circle cx="12" cy="12" r="10" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
                <circle cx="12" cy="12" r="6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
                <circle cx="12" cy="12" r="2" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            ),
            label: 'Opps',
            onClick: () => handleTabClick('opportunities'),
            className: activeTab === 'opportunities' ? 'active' : ''
          },
          {
            icon: (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="20" height="20">
                <rect x="3" y="3" width="7" height="7" rx="1.5" strokeWidth="2.3"/>
                <rect x="14" y="3" width="7" height="7" rx="1.5" strokeWidth="2.3"/>
                <rect x="3" y="14" width="7" height="7" rx="1.5" strokeWidth="2.3"/>
                <rect x="14" y="14" width="7" height="7" rx="1.5" strokeWidth="2.3"/>
              </svg>
            ),
            label: 'More',
            onClick: () => setShowMobileToolsSheet(true),
            className: (isMoreActive || showMobileToolsSheet) ? 'active' : ''
          }
        ];

        return (
          <Dock
            items={dockItems}
            panelHeight={54}
            baseItemSize={44}
            magnification={54}
            outerClassName={`${navHidden || activeTab === 'chats' ? 'nav-hidden' : ''}`}
          />
        );
      })()}

      {/* Mobile Tools Quick Sheet */}
      {showMobileToolsSheet && (
        <div className="modal-overlay" onClick={() => setShowMobileToolsSheet(false)} style={{ zIndex: 1100 }}>
          <div className="modal-content" role="dialog" aria-modal="true" aria-labelledby="mobile-tools-heading" onClick={e => e.stopPropagation()} style={{ borderRadius: '20px', maxWidth: '420px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 id="mobile-tools-heading" style={{ fontSize: '1.08rem', fontWeight: 700, margin: 0, color: 'hsl(var(--text-primary))' }}>
                Campus Tools & Pages
              </h2>
              <button
                onClick={() => setShowMobileToolsSheet(false)}
                aria-label="Close Campus Tools menu"
                style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-secondary))', cursor: 'pointer', padding: '4px', display: 'inline-flex' }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              {[
                { tab: 'toolkit', label: 'Attendance & GPA', Icon: Calculator },
                { tab: 'campus', label: 'College Life', Icon: GraduationCap },
                { tab: 'timetable', label: 'Timetable', Icon: CalendarDays },
                { tab: 'faculty', label: 'Faculty Cabins', Icon: Building2 },
                { tab: 'marketplace', label: 'Marketplace', Icon: ShoppingBag },
                ...((guideVisible || user?.role === 'admin') ? [{ tab: 'guide', label: 'Campus Guide', Icon: BookOpen }] : []),
              ].map(item => {
                const NavIcon = item.Icon;
                return (
                  <button
                    key={item.tab}
                    onClick={() => handleTabClick(item.tab)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                      padding: '0.8rem 0.85rem',
                      borderRadius: '10px',
                      border: activeTab === item.tab ? '1px solid hsl(var(--primary))' : '1px solid hsla(var(--border-glass))',
                      background: activeTab === item.tab ? 'hsla(var(--primary) / 0.12)' : 'hsla(var(--text-primary) / 0.03)',
                      color: 'hsl(var(--text-primary))',
                      fontWeight: 600,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <NavIcon size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                onClick={() => { setShowMobileToolsSheet(false); setShowCommandPalette(true); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.8rem 0.85rem',
                  borderRadius: '10px',
                  border: '1px solid hsla(var(--border-glass))',
                  background: 'hsla(var(--text-primary) / 0.03)',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 600,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <Search size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Quick Search</span>
              </button>
              <button
                onClick={() => { setShowMobileToolsSheet(false); setShowFeedback(true); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.8rem 0.85rem',
                  borderRadius: '10px',
                  border: '1px solid hsla(var(--border-glass))',
                  background: 'hsla(var(--text-primary) / 0.03)',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 600,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Feedback</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Profile Settings Bottom Sheet */}
      {showMobileProfileSheet && (
        <div className="modal-overlay" onClick={() => setShowMobileProfileSheet(false)} style={{ zIndex: 1100 }}>
          <div className="modal-content" role="dialog" aria-modal="true" aria-labelledby="mobile-profile-heading" onClick={e => e.stopPropagation()} style={{ borderTopLeftRadius: '20px', borderTopRightRadius: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h2 id="mobile-profile-heading" style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: 'hsl(var(--text-primary))', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <User size={18} strokeWidth={1.75} aria-hidden="true" /> Account & Settings
              </h2>
              <button 
                onClick={() => setShowMobileProfileSheet(false)} 
                aria-label="Close Account & Settings"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'hsl(var(--text-secondary))',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'inline-flex'
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            
            {/* User Info Block */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
              padding: '1rem',
              background: 'hsla(var(--text-primary) / 0.03)',
              border: '1px solid hsla(var(--border-glass))',
              borderRadius: '16px',
              marginBottom: '1.25rem'
            }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'hsla(var(--text-primary) / 0.12)',
                border: '1px solid hsla(var(--border-glass))',
                color: 'hsl(var(--text-primary))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '1.1rem'
              }}>
                {user && user.name ? user.name.substring(0, 2).toUpperCase() : 'DS'}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '1rem', color: 'hsl(var(--text-primary))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user ? user.name : 'CDS Student'}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'hsl(var(--text-muted))', marginTop: '2px' }}>
                  {user && user.isVitBhopal 
                    ? `${getRegNumber()} · Sem ${user.semester || 1}` 
                    : (user && user.semester && user.semester !== 0 ? `Sem ${user.semester}` : 'Global User')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'hsl(var(--success))', display: 'inline-block' }}></span>
                <span style={{ fontSize: '0.7rem', color: 'hsl(var(--success))', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>ONLINE</span>
              </div>
            </div>

            {/* Settings Actions List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <button 
                onClick={() => { setShowEditProfile(true); setShowMobileProfileSheet(false); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  width: '100%',
                  padding: '0.85rem 1rem',
                  background: 'hsla(var(--text-primary) / 0.03)',
                  border: '1px solid hsla(var(--border-glass))',
                  borderRadius: '10px',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.2s ease'
                }}
              >
                <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Profile, Security & Preferences</span>
              </button>
              <button 
                onClick={() => {
                  setShowMobileProfileSheet(false);
                  if (user?.isGuest) {
                    showToast('You are currently in a Guest Session. Sign in to manage sessions.', 'info');
                  } else {
                    setProfileInitialTab('security');
                    setShowEditProfile(true);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  width: '100%',
                  padding: '0.85rem 1rem',
                  background: 'hsla(var(--text-primary) / 0.03)',
                  border: '1px solid hsla(var(--border-glass))',
                  borderRadius: '10px',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.2s ease'
                }}
              >
                <Shield size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Manage Active Sessions</span>
              </button>
              <button 
                onClick={() => { setShowAboutUs(true); setShowMobileProfileSheet(false); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  width: '100%',
                  padding: '0.85rem 1rem',
                  background: 'hsla(var(--text-primary) / 0.03)',
                  border: '1px solid hsla(var(--border-glass))',
                  borderRadius: '10px',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.2s ease'
                }}
              >
                <Info size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>About Platform</span>
              </button>
              <a 
                href="https://github.com/aditya-dev06" 
                target="_blank" 
                rel="noopener noreferrer"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  width: '100%',
                  padding: '0.85rem 1rem',
                  background: 'hsla(var(--text-primary) / 0.03)',
                  border: '1px solid hsla(var(--border-glass))',
                  borderRadius: '10px',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  textDecoration: 'none',
                  boxSizing: 'border-box'
                }}
              >
                <Code2 size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Visit GitHub</span>
              </a>
            </div>

            {/* Logout Action */}
            <button 
              onClick={() => { handleLogout(); setShowMobileProfileSheet(false); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                width: '100%',
                padding: '0.9rem',
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.15)',
                borderRadius: '10px',
                color: '#ef4444',
                fontWeight: 700,
                fontSize: '0.92rem',
                cursor: 'pointer',
                transition: 'background 0.2s ease'
              }}
            >
              <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
      <ConsentBanner />
    </div>
    </MotionConfig>
  );
}

export default App;
