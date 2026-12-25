import { useState, useEffect, useCallback } from 'react';
import { Shield, User, Sliders, Download, KeyRound, Check, Sun, Moon, Monitor, Zap } from 'lucide-react';
import AccessibleModal from './ui/AccessibleModal';
import { useTheme } from './theme-provider';
import { useToast } from '../hooks/useToast';

const MESS_OPTIONS = [
  { id: 'mayuri-boys', label: 'Mayuri Boys Mess' },
  { id: 'jmb-boys', label: 'JMB Boys Mess' },
  { id: 'crcl-boys', label: 'Rassense Mess' },
  { id: 'safal-boys', label: 'Safal Mess' },
  { id: 'suthra-mess', label: 'Suthra Mess' },
  { id: 'anchor-mess', label: 'Anchor Mess' },
  { id: 'ab-girls', label: 'AB Girls Mess' },
  { id: 'mayuri-girls', label: 'Mayuri Girls Mess' }
];

export default function EditProfileModal({ user, token, initialTab = 'profile', handleLogout, onClose, onSave, onTokenRefresh }) {
  const { theme, setTheme, reducedMotion, setReducedMotion } = useTheme();
  const { showToast } = useToast();

  const resolveTab = (tab) => {
    if (tab === 'security' && (!token || user?.isGuest)) return 'preferences';
    return tab || 'profile';
  };
  const [activeTab, setActiveTab] = useState(() => resolveTab(initialTab));
  useEffect(() => {
    setActiveTab(resolveTab(initialTab));
  }, [initialTab, token, user?.isGuest]);
  const [name, setName] = useState(user?.name || '');
  const [semester, setSemester] = useState(user?.semester || 1);
  const [hostelBlock, setHostelBlock] = useState(user?.hostelBlock || '');
  const [defaultMess, setDefaultMess] = useState(
    user?.defaultMess || localStorage.getItem('ds_selected_mess') || 'mayuri-boys'
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Security tab states
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  const [activities, setActivities] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOthersOnPw, setRevokeOthersOnPw] = useState(true);
  const [pwLoading, setPwLoading] = useState(false);

  // Privacy & Preferences states
  const [dmPolicy, setDmPolicy] = useState(user?.privacy?.dmPolicy || 'everyone');
  const [showOnlineStatus, setShowOnlineStatus] = useState(user?.privacy?.showOnlineStatus !== false);
  const [hideMarketplacePhone, setHideMarketplacePhone] = useState(Boolean(user?.privacy?.hideMarketplacePhone));
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const refreshSecurityLists = useCallback(async (authToken = token) => {
    if (!authToken) return;
    try {
      setSessionsLoading(true);
      setSessionsError('');
      setActivityLoading(true);
      const [sessRes, actRes] = await Promise.all([
        fetch('/api/user/sessions', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/user/activity', { headers: { Authorization: `Bearer ${authToken}` } })
      ]);
      if (sessRes.ok) {
        const data = await sessRes.json();
        setSessions(data.sessions || []);
      } else {
        const errData = await sessRes.json().catch(() => ({}));
        setSessionsError(errData.error || 'Failed to load sessions.');
      }
      if (actRes.ok) {
        const actData = await actRes.json();
        setActivities(actData.activities || []);
      }
    } catch {
      setSessionsError('Failed to fetch active sessions.');
    } finally {
      setSessionsLoading(false);
      setActivityLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (activeTab !== 'security' || !token || user?.isGuest) return;
    let cancelled = false;
    fetch('/api/user/sessions', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setSessions(data.sessions || []);
        } else {
          const errData = await res.json().catch(() => ({}));
          if (!cancelled) setSessionsError(errData.error || 'Failed to load sessions.');
        }
      })
      .catch(() => {
        if (!cancelled) setSessionsError('Failed to fetch active sessions.');
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });

    fetch('/api/user/activity', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setActivities(data.activities || []);
        }
      })
      .catch(() => { /* ignore activity fetch failure */ })
      .finally(() => {
        if (!cancelled) setActivityLoading(false);
      });

    return () => { cancelled = true; };
  }, [activeTab, token, user?.isGuest]);

  const handleRevokeSession = async (sessionId, isCurrent) => {
    if (isCurrent) {
      handleLogout();
      onClose();
      return;
    }
    try {
      const res = await fetch(`/api/user/sessions/${sessionId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSessions(prev => prev.filter(s => s.id !== sessionId));
        setConfirmRevokeId(null);
        showToast('Session revoked', 'success');
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || 'Failed to revoke session', 'error');
      }
    } catch {
      showToast('Network error revoking session', 'error');
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const res = await fetch('/api/user/sessions/revoke-others', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSessions(prev => prev.filter(s => s.isCurrent));
        setConfirmRevokeAll(false);
        showToast('Logged out all other devices', 'success');
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || 'Failed to revoke other sessions', 'error');
      }
    } catch {
      showToast('Network error revoking sessions', 'error');
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Name cannot be empty', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      localStorage.setItem('ds_selected_mess', defaultMess);
    } catch { /* ignore storage error */ }
    await onSave(name.trim(), parseInt(semester, 10) || 1, {
      hostelBlock: hostelBlock.trim(),
      defaultMess
    });
    setSavingProfile(false);
    showToast('Profile settings saved', 'success');
  };

  const pwChecks = {
    len: newPassword.length >= 8,
    upper: /[A-Z]/.test(newPassword),
    num: /\d/.test(newPassword),
    spec: /[@$!%*?&#^()_+\-=]/.test(newPassword)
  };
  const pwStrong = pwChecks.len && pwChecks.upper && pwChecks.num && pwChecks.spec && /[a-z]/.test(newPassword);

  const handleSendPasswordOtp = async () => {
    if (!user?.email || sendingOtp) return;
    setSendingOtp(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(data.message || 'Verification code sent to your email.', 'success');
      } else {
        showToast(data.error || 'Could not send verification code.', 'error');
      }
    } catch {
      showToast('Network error sending verification code.', 'error');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!pwStrong) {
      showToast('Password must meet all strength requirements', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }
    if (user?.authProvider === 'google' && !verificationCode.trim()) {
      showToast('Please request and enter the 6-digit email verification code.', 'error');
      return;
    }
    setPwLoading(true);
    try {
      const res = await fetch('/api/user/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          currentPassword,
          ...(user?.authProvider === 'google' ? { verificationCode: verificationCode.trim() } : {}),
          newPassword,
          revokeOtherSessions: revokeOthersOnPw
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.token && onTokenRefresh) {
          onTokenRefresh(data.token, data.user);
        }
        setCurrentPassword('');
        setVerificationCode('');
        setNewPassword('');
        setConfirmPassword('');
        showToast('Password updated successfully', 'success');
        refreshSecurityLists(data.token || token);
      } else {
        showToast(data.error || 'Failed to update password', 'error');
      }
    } catch {
      showToast('Network error updating password', 'error');
    } finally {
      setPwLoading(false);
    }
  };

  const handleSavePrivacy = async (nextPrivacy = null) => {
    if (!user || user.isGuest) return;
    setSavingPrivacy(true);
    const payload = nextPrivacy || { dmPolicy, showOnlineStatus, hideMarketplacePhone };
    await onSave(null, null, {
      privacy: payload,
      preferences: { reducedMotion }
    });
    setSavingPrivacy(false);
    showToast('Privacy & preferences updated', 'success');
  };

  const handleExportData = async () => {
    if (!token || user?.isGuest) return;
    setExporting(true);
    try {
      const res = await fetch('/api/user/export', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'vitlife-data-export.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('Account data downloaded', 'success');
    } catch {
      showToast('Failed to export account data', 'error');
    } finally {
      setExporting(false);
    }
  };

  const getDeviceIconAndName = (userAgent = '') => {
    const ua = String(userAgent).toLowerCase();
    let os = 'Unknown Device';
    let icon = '💻';
    if (ua.includes('windows')) { os = 'Windows'; icon = '🪟'; }
    else if (ua.includes('macintosh') || ua.includes('mac os')) { os = 'macOS'; icon = '🍎'; }
    else if (ua.includes('android')) { os = 'Android'; icon = '📱'; }
    else if (ua.includes('iphone') || ua.includes('ipad')) { os = 'iOS'; icon = '📱'; }
    else if (ua.includes('linux')) { os = 'Linux'; icon = '🐧'; }

    let browser = '';
    if (ua.includes('edg')) browser = 'Edge';
    else if (ua.includes('chrome')) browser = 'Chrome';
    else if (ua.includes('safari')) browser = 'Safari';
    else if (ua.includes('firefox')) browser = 'Firefox';
    return { os, browser, icon };
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    try {
      return new Date(dateStr).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return 'N/A';
    }
  };

  const isLight = theme === 'light';
  const surfaceBg = isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.04)';
  const borderCol = isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)';
  const mutedCol = isLight ? '#64748b' : '#94a3b8';
  const textCol = isLight ? '#0f172a' : '#f5f7fa';

  const inputStyle = {
    width: '100%',
    padding: '0.62rem 0.85rem',
    borderRadius: '10px',
    border: `1px solid ${borderCol}`,
    background: isLight ? '#ffffff' : 'rgba(15, 16, 22, 0.9)',
    color: isLight ? '#0f172a' : '#f5f7fa',
    fontSize: '0.88rem',
    boxSizing: 'border-box'
  };

  const tabBtnStyle = (active) => ({
    flex: 1,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.4rem',
    padding: '0.52rem 0.65rem',
    borderRadius: '10px',
    border: 'none',
    cursor: 'pointer',
    fontSize: '0.82rem',
    fontWeight: 600,
    background: active ? (isLight ? '#1f1f1f' : '#f1f3f5') : 'transparent',
    color: active ? (isLight ? '#ffffff' : '#141416') : mutedCol
  });

  return (
    <AccessibleModal isOpen={true} onClose={onClose} title="Account & Security Settings" maxWidth="540px" zIndex={10100}>
      {/* Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Settings sections"
        style={{
          display: 'flex',
          gap: '4px',
          padding: '4px',
          borderRadius: '12px',
          background: surfaceBg,
          border: `1px solid ${borderCol}`,
          marginBottom: '1.25rem'
        }}
      >
        <button type="button" role="tab" aria-selected={activeTab === 'profile'} style={tabBtnStyle(activeTab === 'profile')} onClick={() => setActiveTab('profile')}>
          <User size={14} /> Profile
        </button>
        {token && !user?.isGuest && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            style={tabBtnStyle(activeTab === 'security')}
            onClick={() => {
              setSessionsLoading(true);
              setSessionsError('');
              setActivityLoading(true);
              setActiveTab('security');
            }}
          >
            <Shield size={14} /> Security
          </button>
        )}
        <button type="button" role="tab" aria-selected={activeTab === 'preferences'} style={tabBtnStyle(activeTab === 'preferences')} onClick={() => setActiveTab('preferences')}>
          <Sliders size={14} /> Preferences
        </button>
      </div>

      {/* TAB 1: PROFILE */}
      {activeTab === 'profile' && (
        <form onSubmit={handleProfileSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
          <div>
            <label htmlFor="edit-profile-name" style={{ fontSize: '0.82rem', fontWeight: 600, color: mutedCol, marginBottom: '0.35rem', display: 'block' }}>
              Display Name
            </label>
            <input
              id="edit-profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              style={inputStyle}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label htmlFor="edit-profile-semester" style={{ fontSize: '0.82rem', fontWeight: 600, color: mutedCol, marginBottom: '0.35rem', display: 'block' }}>
                Semester (1 to 10)
              </label>
              <select
                id="edit-profile-semester"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                style={inputStyle}
                required
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((sem) => (
                  <option key={sem} value={sem}>Semester {sem}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-profile-hostel" style={{ fontSize: '0.82rem', fontWeight: 600, color: mutedCol, marginBottom: '0.35rem', display: 'block' }}>
                Hostel Block (Optional)
              </label>
              <input
                id="edit-profile-hostel"
                type="text"
                value={hostelBlock}
                onChange={(e) => setHostelBlock(e.target.value)}
                placeholder="e.g. Block 4"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-profile-mess" style={{ fontSize: '0.82rem', fontWeight: 600, color: mutedCol, marginBottom: '0.35rem', display: 'block' }}>
              Default Mess
            </label>
            <select
              id="edit-profile-mess"
              value={defaultMess}
              onChange={(e) => setDefaultMess(e.target.value)}
              style={inputStyle}
            >
              {MESS_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{ padding: '0.6rem 1.15rem', borderRadius: '10px', border: `1px solid ${borderCol}`, background: 'transparent', color: mutedCol, fontWeight: 600, cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProfile}
              style={{ padding: '0.6rem 1.25rem', borderRadius: '10px', border: 'none', background: isLight ? '#1f1f1f' : '#f1f3f5', color: isLight ? '#ffffff' : '#141416', fontWeight: 700, cursor: 'pointer' }}
            >
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: SECURITY */}
      {activeTab === 'security' && token && !user?.isGuest && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Change Password */}
          <form
            onSubmit={handleChangePassword}
            style={{ padding: '1rem', borderRadius: '16px', background: surfaceBg, border: `1px solid ${borderCol}`, display: 'flex', flexDirection: 'column', gap: '0.7rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.94rem' }}>
              <KeyRound size={16} /> Change Password
            </div>
            {user?.authProvider !== 'google' ? (
              <input
                type="password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                style={inputStyle}
                required
              />
            ) : (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit email verification code"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  style={{ ...inputStyle, flex: 1 }}
                  required
                />
                <button
                  type="button"
                  onClick={handleSendPasswordOtp}
                  disabled={sendingOtp}
                  style={{
                    padding: '0.6rem 0.85rem',
                    borderRadius: '10px',
                    border: `1px solid ${borderCol}`,
                    background: surfaceBg,
                    color: textCol,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: sendingOtp ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {sendingOtp ? 'Sending...' : 'Send code'}
                </button>
              </div>
            )}
            <input
              type="password"
              placeholder="New strong password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              style={inputStyle}
              required
            />
            <input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              style={inputStyle}
              required
            />

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.72rem' }}>
              {[
                { ok: pwChecks.len, label: '8+ chars' },
                { ok: pwChecks.upper, label: 'Uppercase' },
                { ok: pwChecks.num, label: 'Number' },
                { ok: pwChecks.spec, label: 'Symbol' }
              ].map((c) => (
                <span
                  key={c.label}
                  style={{
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    background: c.ok ? 'hsla(var(--success) / 0.16)' : surfaceBg,
                    color: c.ok ? 'hsl(var(--success))' : mutedCol,
                    border: `1px solid ${c.ok ? 'hsla(var(--success) / 0.35)' : borderCol}`
                  }}
                >
                  {c.ok ? '✓ ' : ''}{c.label}
                </span>
              ))}
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', color: mutedCol, cursor: 'pointer' }}>
              <input type="checkbox" checked={revokeOthersOnPw} onChange={(e) => setRevokeOthersOnPw(e.target.checked)} />
              Log out all other devices after changing password
            </label>

            <button
              type="submit"
              disabled={pwLoading}
              style={{ alignSelf: 'flex-start', padding: '0.5rem 1rem', borderRadius: '10px', border: 'none', background: isLight ? '#1f1f1f' : '#f1f3f5', color: isLight ? '#ffffff' : '#141416', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' }}
            >
              {pwLoading ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          {/* Active Sessions */}
          <div style={{ padding: '1rem', borderRadius: '16px', background: surfaceBg, border: `1px solid ${borderCol}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, margin: 0 }}>Active Login Sessions ({sessions.length})</h3>
              {sessions.length > 1 && (
                confirmRevokeAll ? (
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button type="button" onClick={handleRevokeOthers} style={{ padding: '3px 9px', borderRadius: '8px', border: 'none', background: 'hsl(var(--danger))', color: '#fff', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                      Confirm All
                    </button>
                    <button type="button" onClick={() => setConfirmRevokeAll(false)} style={{ padding: '3px 8px', borderRadius: '8px', border: `1px solid ${borderCol}`, background: 'transparent', color: mutedCol, fontSize: '0.75rem', cursor: 'pointer' }}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeAll(true)}
                    style={{ background: 'none', border: 'none', color: 'hsl(var(--danger))', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Log Out Other Devices
                  </button>
                )
              )}
            </div>

            {sessionsLoading ? (
              <div style={{ textAlign: 'center', color: mutedCol, padding: '0.75rem', fontSize: '0.85rem' }}>Loading active sessions...</div>
            ) : sessionsError ? (
              <div style={{ color: 'hsl(var(--danger))', fontSize: '0.84rem' }}>{sessionsError}</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: '190px', overflowY: 'auto' }}>
                {sessions.map((s) => {
                  const { os, browser, icon } = getDeviceIconAndName(s.userAgent);
                  return (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        padding: '0.65rem 0.75rem',
                        borderRadius: '10px',
                        background: isLight ? '#ffffff' : 'rgba(15, 16, 22, 0.85)',
                        border: s.isCurrent ? '1px solid hsla(var(--success) / 0.45)' : `1px solid ${borderCol}`
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                        <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>{icon}</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.84rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <span>{s.deviceLabel || `${os}${browser ? ` (${browser})` : ''}`}</span>
                            {s.isCurrent && (
                              <span style={{ fontSize: '0.68rem', padding: '1px 7px', borderRadius: '9999px', background: 'hsla(var(--success) / 0.16)', color: 'hsl(var(--success))', fontWeight: 700 }}>
                                Current Device
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: mutedCol }}>
                            IP: {s.ipAddress} · {formatDate(s.lastActiveAt)}
                          </div>
                        </div>
                      </div>

                      {!s.isCurrent && (
                        confirmRevokeId === s.id ? (
                          <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                            <button type="button" onClick={() => handleRevokeSession(s.id, false)} style={{ padding: '3px 8px', borderRadius: '8px', border: 'none', background: 'hsl(var(--danger))', color: '#fff', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>
                              Confirm
                            </button>
                            <button type="button" onClick={() => setConfirmRevokeId(null)} style={{ padding: '3px 6px', borderRadius: '8px', border: `1px solid ${borderCol}`, background: 'transparent', color: mutedCol, fontSize: '0.72rem', cursor: 'pointer' }}>
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(s.id)}
                            style={{ padding: '4px 9px', borderRadius: '8px', border: `1px solid ${borderCol}`, background: 'transparent', color: mutedCol, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
                          >
                            Revoke
                          </button>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Login & Security Activity */}
          <div style={{ padding: '1rem', borderRadius: '16px', background: surfaceBg, border: `1px solid ${borderCol}` }}>
            <h3 style={{ fontSize: '0.94rem', fontWeight: 700, margin: '0 0 0.65rem' }}>Recent Security Activity</h3>
            {activityLoading ? (
              <div style={{ fontSize: '0.82rem', color: mutedCol }}>Loading activity log...</div>
            ) : activities.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: mutedCol }}>No recent login or security events logged.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '150px', overflowY: 'auto' }}>
                {activities.slice(0, 10).map((act, idx) => {
                  const { os, browser } = getDeviceIconAndName(act.userAgent);
                  return (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.77rem', paddingBottom: '0.4rem', borderBottom: `1px solid ${borderCol}` }}>
                      <div>
                        <strong style={{ textTransform: 'capitalize' }}>{String(act.action || 'activity').replace(/_/g, ' ')}</strong>
                        <span style={{ color: mutedCol }}> · {os} {browser} · {act.ip || 'IP hidden'}</span>
                      </div>
                      <span style={{ color: mutedCol, flexShrink: 0 }}>{formatDate(act.timestamp)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PREFERENCES & PRIVACY */}
      {activeTab === 'preferences' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div style={{ padding: '1rem', borderRadius: '16px', background: surfaceBg, border: `1px solid ${borderCol}` }}>
            <div style={{ fontWeight: 700, fontSize: '0.92rem', marginBottom: '0.6rem' }}>Appearance Theme</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
              {[
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'system', label: 'System', icon: Monitor }
              ].map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTheme(opt.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                      padding: '0.6rem',
                      borderRadius: '10px',
                      border: active ? '1px solid hsl(var(--primary))' : `1px solid ${borderCol}`,
                      background: active ? 'hsla(var(--primary) / 0.16)' : (isLight ? '#ffffff' : 'transparent'),
                      color: active ? 'hsl(var(--primary))' : 'inherit',
                      fontWeight: 600,
                      fontSize: '0.84rem',
                      cursor: 'pointer'
                    }}
                  >
                    <Icon size={15} /> {opt.label}
                  </button>
                );
              })}
            </div>

            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.9rem', cursor: 'pointer', fontSize: '0.86rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Zap size={15} /> Lite / Reduced Motion Mode (saves battery)
              </span>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => {
                  const val = e.target.checked;
                  setReducedMotion(val);
                  if (user && !user.isGuest) {
                    onSave(null, null, { preferences: { reducedMotion: val } });
                  }
                }}
              />
            </label>
          </div>

          {token && !user?.isGuest && (
            <div style={{ padding: '1rem', borderRadius: '16px', background: surfaceBg, border: `1px solid ${borderCol}`, display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Privacy Controls</div>
              <div>
                <label htmlFor="dm-policy-select" style={{ display: 'block', fontSize: '0.8rem', color: mutedCol, marginBottom: '0.3rem' }}>
                  Who can send you private chat requests
                </label>
                <select
                  id="dm-policy-select"
                  value={dmPolicy}
                  onChange={(e) => setDmPolicy(e.target.value)}
                  style={inputStyle}
                >
                  <option value="everyone">Everyone on VIT Bhopal</option>
                  <option value="same_batch">Same Batch Only</option>
                  <option value="none">No New Chat Requests</option>
                </select>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.85rem', cursor: 'pointer' }}>
                <span>Show online status in Student Chat</span>
                <input type="checkbox" checked={showOnlineStatus} onChange={(e) => setShowOnlineStatus(e.target.checked)} />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.85rem', cursor: 'pointer' }}>
                <span>Mask phone number in Marketplace until inquiry</span>
                <input type="checkbox" checked={hideMarketplacePhone} onChange={(e) => setHideMarketplacePhone(e.target.checked)} />
              </label>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={handleExportData}
                  disabled={exporting}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.9rem', borderRadius: '10px', border: `1px solid ${borderCol}`, background: isLight ? '#ffffff' : 'transparent', color: 'inherit', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  <Download size={14} /> {exporting ? 'Preparing...' : 'Export My Data (JSON)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePrivacy()}
                  disabled={savingPrivacy}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.55rem 1rem', borderRadius: '10px', border: 'none', background: isLight ? '#1f1f1f' : '#f1f3f5', color: isLight ? '#ffffff' : '#141416', fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  <Check size={14} /> {savingPrivacy ? 'Saving...' : 'Save Privacy'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </AccessibleModal>
  );
}
