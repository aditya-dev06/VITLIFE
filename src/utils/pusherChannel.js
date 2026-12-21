const BATCH_CHANNEL_REGEX = /(?:batch-(?:20)?(\d{2})|(\d{2})-batch-lounge)/i;

export function isRestrictedChatChannel(channel) {
  if (typeof channel !== 'string') return false;
  const normalized = channel.trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.startsWith('dm_') ||
    normalized.startsWith('user-') ||
    BATCH_CHANNEL_REGEX.test(normalized)
  );
}

/**
 * Maps a logical chat channel name to the matching server Pusher channel name.
 * Restricted channels (dm_, user-, batch-) require authenticated `private-chat-*` subscriptions.
 */
export function getPusherChannelName(channel) {
  const raw = String(channel || 'general').trim() || 'general';
  const prefix = isRestrictedChatChannel(raw) ? 'private-chat-' : 'chat-';
  return `${prefix}${raw}`.replace(/[^a-zA-Z0-9\-_]/g, '-').substring(0, 200);
}

export function buildPusherAuthConfig(token) {
  return {
    endpoint: '/api/pusher/auth',
    transport: 'ajax',
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  };
}
