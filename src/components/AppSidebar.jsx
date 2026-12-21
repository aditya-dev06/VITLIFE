import { useState, useEffect, memo } from 'react';
import {
  LayoutDashboard,
  Target,
  CalendarDays,
  BookOpen,
  PartyPopper,
  Building2,
  MessageSquare,
  ShoppingBag,
  Info,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Settings,
  Download,
  Sun,
  Moon,
  Calculator,
  Search,
  FileText,
  Loader2,
} from 'lucide-react';
import { useTheme } from './theme-provider';
import './AppSidebar.css';

const GithubIcon = ({ size = 16, className = '' }) => (
  <svg height={size} width={size} viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

const NAV_ITEMS = [
  { id: 'dashboard',     label: 'Dashboard',          icon: LayoutDashboard, alwaysVisible: true },
  { id: 'community',     label: 'PYQ Papers',         icon: FileText,        alwaysVisible: true, badgeText: 'AI' },
  { id: 'toolkit',       label: 'Attendance & GPA',   icon: Calculator,      alwaysVisible: true },
  { id: 'timetable',     label: 'Schedule',           icon: CalendarDays,    requiresAuth: true  },
  { id: 'chats',         label: 'Student Chat',       icon: MessageSquare,   alwaysVisible: true },
  { id: 'faculty',       label: 'Faculty Cabins',     icon: Building2,       alwaysVisible: true },
  { id: 'opportunities', label: 'Opportunities Hub',  icon: Target,          alwaysVisible: true },
  { id: 'marketplace',   label: 'Buy & Sell',         icon: ShoppingBag,     alwaysVisible: true },
  { id: 'guide',         label: 'VIT Bhopal Guide',   icon: BookOpen,        requiresGuide: true },
  { id: 'campus',        label: 'College Life',       icon: PartyPopper,     requiresAuth: true  },
];

function AppSidebar({
  user,
  activeTab,
  onTabClick,
  guideVisible,
  profileSyncStatus,
  installPrompt,
  onInstallApp,
  onFeedback,
  onAboutUs,
  onLogout,
  onEditProfile,
  onOpenSecurity,
  activeDeviceCount = 1,
  onOpenSearch,
  unreadCount = 0,
}) {
  const { theme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  ));

  useEffect(() => {
    if (isMobile) {
      document.body.classList.remove('sidebar-collapsed', 'sidebar-open');
    } else {
      document.body.classList.toggle('sidebar-collapsed', collapsed);
      document.body.classList.toggle('sidebar-open', !collapsed);
    }
    return () => {
      document.body.classList.remove('sidebar-collapsed', 'sidebar-open');
    };
  }, [collapsed, isMobile]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const syncLabel = () => {
    if (user?.isGuest) return 'Local only';
    if (profileSyncStatus === 'synced') return 'Synced';
    if (profileSyncStatus === 'syncing') return 'Syncing...';
    return 'Offline';
  };

  const syncDotClass = () => {
    if (user?.isGuest) return 'is-muted';
    if (profileSyncStatus === 'synced') return 'is-live';
    if (profileSyncStatus === 'syncing') return 'is-syncing';
    return 'is-muted';
  };

  const getSubInfo = () => {
    if (!user) return 'VIT Bhopal Student';
    if (user.isGuest) return 'Guest · Not signed in';
    if (user.isVitBhopal) {
      let reg = user.registrationNumber || '';
      if (!reg && user.email) {
        const parts = user.email.split('@')[0].split('.');
        reg = parts[parts.length - 1] ? parts[parts.length - 1].toUpperCase() : '';
      }
      return `${reg ? reg + ' · ' : ''}Sem ${user.semester || 1}`;
    }
    if (user.semester && user.semester !== 0) return `Sem ${user.semester}`;
    return 'Global Member';
  };

  const isLight = theme === 'light' || (
    theme === 'system' &&
    typeof window !== 'undefined' &&
    window.matchMedia &&
    !window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  if (isMobile) {
    return null;
  }

  return (
    <aside className={`app-sidebar ${collapsed ? 'collapsed' : 'open'}`} aria-label="Sidebar Navigation">
      {/* Header */}
      <div className="sidebar-header">
        <button
          type="button"
          className="sidebar-brand"
          onClick={() => onTabClick('dashboard')}
          title={collapsed ? 'VIT Life · Bhopal' : undefined}
        >
          <span className="sidebar-brand-icon" aria-hidden="true">
            <span className="sidebar-brand-monogram">V</span>
          </span>
          <span className="sidebar-brand-text">
            <span className="sidebar-brand-vit">VIT LIFE</span>
            <span className="sidebar-brand-sub">BHOPAL</span>
          </span>
        </button>
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={15} strokeWidth={1.6} /> : <ChevronLeft size={15} strokeWidth={1.6} />}
        </button>
      </div>

      {/* Framed User Card */}
      {user && (
        <div className="sidebar-user-block">
          <div className="sidebar-user">
            <div className="sidebar-avatar">
              {user.name ? user.name.substring(0, 2).toUpperCase() : 'VL'}
            </div>
            <div className="sidebar-user-info">
              <span className="sidebar-user-name" title={user.name || 'Student'}>
                {user.name || 'Student'}
              </span>
              <span className="sidebar-user-role">{getSubInfo()}</span>
            </div>
          </div>

          {!user.isGuest && (
            <button
              type="button"
              className="sidebar-devices-pill"
              onClick={() => (onOpenSecurity ? onOpenSecurity() : onEditProfile?.())}
              title={`Active on ${activeDeviceCount} device(s). Click to review and manage.`}
            >
              <span className="sidebar-status-dot is-live" aria-hidden="true" />
              <span>{activeDeviceCount} {activeDeviceCount === 1 ? 'device active' : 'devices active'}</span>
            </button>
          )}

          <div className="sidebar-user-actions">
            {user.isGuest ? (
              <button
                type="button"
                className="sidebar-user-btn sidebar-user-btn--signup"
                onClick={onLogout}
                title="Sign In or Create Account"
                aria-label="Sign In or Create Account"
              >
                Sign In
              </button>
            ) : (
              onEditProfile && (
                <button
                  type="button"
                  className="sidebar-user-btn"
                  onClick={onEditProfile}
                  title="Profile, Security & Settings"
                  aria-label="Profile, Security & Settings"
                >
                  <Settings size={13} strokeWidth={1.5} />
                  <span>Settings</span>
                </button>
              )
            )}
            <button
              type="button"
              className="sidebar-user-btn"
              onClick={() => setTheme(isLight ? 'dark' : 'light')}
              title={`Switch to ${isLight ? 'Dark' : 'Light'} Mode`}
              aria-label={`Switch to ${isLight ? 'Dark' : 'Light'} Mode`}
            >
              {isLight ? <Moon size={13} strokeWidth={1.5} /> : <Sun size={13} strokeWidth={1.5} />}
              <span>{isLight ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Quick Global Search (Ctrl+K) */}
      {onOpenSearch && (
        <div className="sidebar-search-wrap">
          <button
            type="button"
            className="sidebar-search-btn"
            onClick={onOpenSearch}
            title="Quick Search (Ctrl+K)"
            aria-label="Open Global Search (Ctrl+K)"
          >
            <Search size={14} strokeWidth={1.6} />
            <span className="sidebar-search-label">Quick Search...</span>
            <kbd className="sidebar-search-kbd">Ctrl K</kbd>
          </button>
        </div>
      )}

      {/* Main Nav */}
      <nav className="sidebar-nav">
        <ul>
          {NAV_ITEMS.map(({ id, label, icon: Icon, requiresAuth, requiresGuide, badgeText }) => {
            if (requiresAuth && !user) return null;
            if (requiresGuide && !guideVisible && !(user?.role === 'admin')) return null;

            const isActive = activeTab === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => onTabClick(id)}
                  title={collapsed ? label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon size={17} strokeWidth={1.5} className="sidebar-nav-icon" />
                  <span className="sidebar-nav-label">{label}</span>
                  {badgeText && !collapsed && (
                    <span className="sidebar-meta-badge">{badgeText}</span>
                  )}
                  {id === 'chats' && unreadCount > 0 && (
                    <span className={`sidebar-unread-badge ${collapsed ? 'collapsed' : ''}`}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="sidebar-divider" />

      {/* Secondary Nav */}
      <nav className="sidebar-nav sidebar-nav--secondary">
        <ul>
          {onEditProfile && (
            <li>
              <button
                type="button"
                className="sidebar-nav-item"
                onClick={onEditProfile}
                title={collapsed ? 'Settings' : undefined}
              >
                <Settings size={16} strokeWidth={1.5} className="sidebar-nav-icon" />
                <span className="sidebar-nav-label">Settings</span>
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              className="sidebar-nav-item"
              onClick={onFeedback}
              title={collapsed ? 'Give Feedback' : undefined}
            >
              <MessageSquare size={16} strokeWidth={1.5} className="sidebar-nav-icon" />
              <span className="sidebar-nav-label">Give Feedback</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="sidebar-nav-item"
              onClick={onAboutUs}
              title={collapsed ? 'About Us' : undefined}
            >
              <Info size={16} strokeWidth={1.5} className="sidebar-nav-icon" />
              <span className="sidebar-nav-label">About Us</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="sidebar-nav-item"
              onClick={() => window.open('https://github.com/aditya-dev06', '_blank', 'noopener,noreferrer')}
              title={collapsed ? 'GitHub' : undefined}
            >
              <GithubIcon size={16} className="sidebar-nav-icon" />
              <span className="sidebar-nav-label">GitHub</span>
            </button>
          </li>
          {installPrompt && (
            <li>
              <button
                type="button"
                className="sidebar-nav-item sidebar-nav-item--install"
                onClick={onInstallApp}
                title={collapsed ? 'Install App' : undefined}
              >
                <Download size={16} strokeWidth={1.5} className="sidebar-nav-icon" />
                <span className="sidebar-nav-label">Install App</span>
              </button>
            </li>
          )}
        </ul>
      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        <div className="sidebar-sync" title={syncLabel()}>
          {profileSyncStatus === 'syncing' && !user?.isGuest ? (
            <Loader2 size={12} className="spin" />
          ) : (
            <span className={`sidebar-status-dot ${syncDotClass()}`} aria-hidden="true" />
          )}
          <span className="sidebar-sync-label">{syncLabel()}</span>
        </div>
        {user && !user.isGuest && (
          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={onLogout}
            title={collapsed ? 'Sign out' : undefined}
          >
            <LogOut size={14} strokeWidth={1.6} />
            <span className="sidebar-logout-label">Sign out</span>
          </button>
        )}
      </div>
    </aside>
  );
}

export default memo(AppSidebar);
