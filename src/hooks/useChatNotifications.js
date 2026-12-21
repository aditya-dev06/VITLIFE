import { useState, useEffect, useRef, useCallback } from 'react';
import { soundEffects } from '../utils/soundEffects';
import { getPusherChannelName, buildPusherAuthConfig } from '../utils/pusherChannel';

export function useChatNotifications({ user, activeTab, activeChatChannel }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadByChannel, setUnreadByChannel] = useState({});
  const [activeNotification, setActiveNotification] = useState(null);
  const [permissionStatus, setPermissionStatus] = useState(() => (
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default'
  ));
  const bannerTimeoutRef = useRef(null);
  const pusherInstanceRef = useRef(null);

  // Per-channel mute preferences
  const [mutedChannels, setMutedChannels] = useState(() => {
    try {
      const stored = localStorage.getItem('vit_muted_channels');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Refs avoid tearing down & reconnecting WebSockets whenever activeTab/channel/mute changes
  const activeTabRef = useRef(activeTab);
  const activeChatChannelRef = useRef(activeChatChannel);
  const mutedChannelsRef = useRef(mutedChannels);
  const userRef = useRef(user);

  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { activeChatChannelRef.current = activeChatChannel; }, [activeChatChannel]);
  useEffect(() => { mutedChannelsRef.current = mutedChannels; }, [mutedChannels]);
  useEffect(() => { userRef.current = user; }, [user]);

  // Listen for channel mute toggles across components
  useEffect(() => {
    const handleMuteToggle = () => {
      try {
        const stored = localStorage.getItem('vit_muted_channels');
        const nextMuted = stored ? JSON.parse(stored) : [];
        mutedChannelsRef.current = nextMuted;
        setMutedChannels(nextMuted);
      } catch { /* ignore storage error */ }
    };
    window.addEventListener('channel-mute-toggled', handleMuteToggle);
    return () => window.removeEventListener('channel-mute-toggled', handleMuteToggle);
  }, []);

  // Update browser tab title based on unread count
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const baseTitle = 'VIT Life | Student Hub';
    document.title = unreadCount > 0 ? `(${unreadCount}) ${baseTitle}` : baseTitle;
  }, [unreadCount]);

  // Request browser desktop notification permission
  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    try {
      const perm = await Notification.requestPermission();
      setPermissionStatus(perm);
      return perm === 'granted';
    } catch {
      return false;
    }
  }, []);

  // Dismiss current floating notification banner
  const dismissBanner = useCallback(() => {
    setActiveNotification(null);
    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
      bannerTimeoutRef.current = null;
    }
  }, []);

  // Clear unread count for a specific channel or all
  const clearChannelUnread = useCallback((channelId) => {
    if (!channelId) {
      setUnreadCount(0);
      setUnreadByChannel({});
      return;
    }
    setUnreadByChannel(prev => {
      const prevCount = prev[channelId] || 0;
      if (prevCount === 0) return prev;
      const next = { ...prev };
      delete next[channelId];
      setUnreadCount(c => Math.max(0, c - prevCount));
      return next;
    });
  }, []);

  // Handle incoming notification dispatch
  const handleIncomingNotification = useCallback((notif) => {
    if (!notif) return;

    const currentUser = userRef.current;
    const currentUserName = currentUser?.name || currentUser?.email?.split('@')[0] || '';
    const currentUserReg = (currentUser?.regNo || currentUser?.registrationNumber || currentUser?.email?.split('@')[0] || '').toLowerCase();

    // Ignore messages sent by oneself
    if (notif.author === currentUserName || (notif.authorRegNo && notif.authorRegNo.toLowerCase() === currentUserReg)) {
      return;
    }

    // If channel is muted by user, suppress all sound, banners, and OS push alerts
    if (mutedChannelsRef.current.includes(notif.channel)) {
      return;
    }

    // Check if user currently has the app chat opened on this specific channel
    const currentTab = activeTabRef.current;
    const isChatOpen = (currentTab === 'chats' || currentTab === 'community');
    const currentOpenChannel = (typeof window !== 'undefined' && window.__currentActiveChatChannel) || activeChatChannelRef.current || 'general';
    const isCurrentActiveView = isChatOpen && currentOpenChannel === notif.channel;

    // Suppress sound/banner/unread when actively viewing that visible channel
    if (isCurrentActiveView && !document.hidden) {
      return;
    }

    // 1. Play chime
    soundEffects.playMessageChime();

    // 2. Increment unread counter
    setUnreadByChannel(prev => ({
      ...prev,
      [notif.channel]: (prev[notif.channel] || 0) + 1
    }));
    setUnreadCount(c => c + 1);

    // 3. Show In-App Floating Top Banner
    setActiveNotification(notif);
    if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current);
    bannerTimeoutRef.current = setTimeout(() => {
      setActiveNotification(null);
    }, 6000);

    // 4. Fire OS Web Push Notification when granted
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const title = notif.isDm
          ? `DM from ${notif.author}`
          : `#${notif.channel} - ${notif.author}`;
        const body = notif.content || 'Sent an attachment';

        const nativeNotif = new Notification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: `vitchat-${notif.channel}`,
          renotify: true
        });

        nativeNotif.onclick = () => {
          window.focus();
          nativeNotif.close();
        };
      } catch { /* ignore notification error */ }
    }
  }, []);

  const userKey = user && !user.isGuest ? (user.email || user.regNo || user.registrationNumber || user.id || '') : '';

  // Lazy-load Pusher ONLY for signed-in non-guest users; never reconnect on tab changes
  useEffect(() => {
    if (!userKey) return;
    const pusherKey = import.meta.env.VITE_PUSHER_KEY || 'ad35a515130550297260';
    const pusherCluster = import.meta.env.VITE_PUSHER_CLUSTER || 'ap2';
    if (!pusherKey) return;

    let cancelled = false;
    let pusher = null;
    let userChannel = null;
    let generalChannel = null;
    let safeUserChannelName = '';

    (async () => {
      try {
        const { default: Pusher } = await import('pusher-js');
        if (cancelled) return;

        const token = localStorage.getItem('ds_ai_token');
        pusher = new Pusher(pusherKey, {
          cluster: pusherCluster,
          forceTLS: true,
          channelAuthorization: buildPusherAuthConfig(token)
        });
        pusherInstanceRef.current = pusher;

        const currentUser = userRef.current;
        const userRegOrId = (currentUser?.regNo || currentUser?.registrationNumber || currentUser?.email?.split('@')[0] || '').toLowerCase();

        // 1. User Personal Direct Notification Channel (private-chat-user-<reg>, requires auth)
        if (userRegOrId && token) {
          safeUserChannelName = getPusherChannelName(`user-${userRegOrId}`);
          userChannel = pusher.subscribe(safeUserChannelName);

          userChannel.bind('new_dm', (data) => {
            if (data && data.message) {
              handleIncomingNotification({
                id: data.message.id || 'dm_' + Date.now(),
                author: data.senderName || data.message.author || 'Student',
                authorRegNo: data.senderRegNo || data.message.authorRegNo,
                avatar: (data.senderName || 'S').charAt(0).toUpperCase(),
                content: data.message.content || 'New direct message',
                channel: data.channel,
                isDm: true,
                timestamp: 'Just now'
              });
            }
          });

          userChannel.bind('new_chat_request', (data) => {
            if (data) {
              handleIncomingNotification({
                id: 'req_' + Date.now(),
                author: data.fromName || 'Student',
                authorRegNo: data.fromRegNo,
                avatar: (data.fromName || 'S').charAt(0).toUpperCase(),
                content: `Sent you a private chat request (${data.fromRegNo || ''})`,
                channel: data.channelId || 'requests',
                isDm: true,
                timestamp: 'Just now'
              });
            }
          });

          userChannel.bind('chat_request_accepted', (data) => {
            if (data) {
              handleIncomingNotification({
                id: 'acc_' + Date.now(),
                author: data.acceptedBy || 'Student',
                avatar: (data.acceptedBy || 'S').charAt(0).toUpperCase(),
                content: 'Accepted your private chat request! You can now message privately.',
                channel: data.channelId,
                isDm: true,
                timestamp: 'Just now'
              });
            }
          });
        }

        // 2. Public General Announcements & Mentions
        generalChannel = pusher.subscribe('chat-general');
        generalChannel.bind('new_message', (data) => {
          if (data && data.message) {
            const latestUser = userRef.current;
            const latestTab = activeTabRef.current;
            const isMentioned = userRegOrId && (
              (data.message.content || '').toLowerCase().includes(`@${userRegOrId}`) ||
              (latestUser?.name && (data.message.content || '').toLowerCase().includes(`@${latestUser.name.toLowerCase()}`))
            );
            const isAiResponse = data.message.isAi;

            if (isMentioned || isAiResponse || (latestTab !== 'community' && latestTab !== 'chats')) {
              handleIncomingNotification({
                id: data.message.id,
                author: data.message.author || 'Student',
                authorRegNo: data.message.authorRegNo,
                avatar: data.message.avatar || (data.message.author || 'S').charAt(0).toUpperCase(),
                content: data.message.content,
                channel: 'general',
                isDm: false,
                isAi: Boolean(data.message.isAi),
                timestamp: 'Just now'
              });
            }
          }
        });
      } catch (err) {
        console.warn('[Notifications] Lazy Pusher init notice:', err?.message || err);
      }
    })();

    return () => {
      cancelled = true;
      if (pusher) {
        try {
          if (userChannel) {
            userChannel.unbind_all();
            if (safeUserChannelName) pusher.unsubscribe(safeUserChannelName);
          }
          if (generalChannel) {
            generalChannel.unbind_all();
            pusher.unsubscribe('chat-general');
          }
          const connState = pusher.connection?.state;
          if (connState && !['disconnected', 'disconnecting', 'failed', 'unavailable'].includes(connState)) {
            pusher.disconnect();
          }
        } catch {
          // Ignore closing WebSocket teardown warnings
        }
        pusherInstanceRef.current = null;
      }
    };
  }, [userKey, handleIncomingNotification]);

  return {
    unreadCount,
    unreadByChannel,
    activeNotification,
    permissionStatus,
    requestPermission,
    dismissBanner,
    clearChannelUnread
  };
}
