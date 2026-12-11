import { getSynchronousHardwareDeviceId } from './deviceFingerprint.js';

const MAX_RECONNECT_ATTEMPTS = 4;

class VitRealtimeClient {
  constructor() {
    this.ws = null;
    this.status = 'connecting'; // 'connecting' | 'connected' | 'fallback'
    this.onlineCount = 0;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.desiredChannel = 'general';
    this.authMeta = { token: null, userId: null, username: null };
    this.eventListeners = new Map();
    this.statusListeners = new Set();
    this.aiStreams = new Map();
  }

  _emitStatus() {
    const snapshot = { status: this.status, onlineCount: this.onlineCount };
    for (const cb of this.statusListeners) {
      try {
        cb(snapshot);
      } catch {
        /* ignore listener error */
      }
    }
  }

  _emitEvent(type, data) {
    const set = this.eventListeners.get(type);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(data);
      } catch {
        /* ignore listener error */
      }
    }
  }

  _getWsUrl() {
    if (typeof window === 'undefined') return '';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  isConnected() {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  getSnapshot() {
    return { status: this.status, onlineCount: this.onlineCount };
  }

  onStatusChange(cb) {
    this.statusListeners.add(cb);
    cb(this.getSnapshot());
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  subscribe(type, cb) {
    if (!this.eventListeners.has(type)) {
      this.eventListeners.set(type, new Set());
    }
    this.eventListeners.get(type).add(cb);
    return () => {
      this.eventListeners.get(type)?.delete(cb);
    };
  }

  _sendFrame(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  _sendAuthAndSubscribe() {
    const fingerprint = getSynchronousHardwareDeviceId();
    this._sendFrame({
      type: 'auth',
      token: this.authMeta.token || null,
      fingerprint,
      userId: this.authMeta.userId || null,
      username: this.authMeta.username || null,
      channel: this.desiredChannel || 'general'
    });
    if (this.desiredChannel) {
      this._sendFrame({
        type: 'subscribe',
        channel: this.desiredChannel,
        userId: this.authMeta.userId || null,
        username: this.authMeta.username || null
      });
    }
  }

  connect({ channel, token, userId, username } = {}) {
    if (channel) this.desiredChannel = channel;
    const authChanged = (token || null) !== this.authMeta.token;
    if (token !== undefined) this.authMeta.token = token;
    if (userId !== undefined) this.authMeta.userId = userId;
    if (username !== undefined) this.authMeta.username = username;

    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      this.status = 'fallback';
      this._emitStatus();
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (authChanged) {
        this._sendAuthAndSubscribe();
      } else if (channel) {
        this._sendFrame({
          type: 'subscribe',
          channel,
          userId: this.authMeta.userId || null,
          username: this.authMeta.username || null
        });
      }
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }

    if (this.status === 'fallback' && this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS && !authChanged) {
      return;
    }

    if (authChanged && this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.reconnectAttempts = 0;
    }

    const url = this._getWsUrl();
    if (!url) return;

    this.status = 'connecting';
    this._emitStatus();

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempts = 0;
        this.status = 'connected';
        this._sendAuthAndSubscribe();
        this._emitStatus();
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data || typeof data.type !== 'string') return;

          if (data.type === 'presence') {
            if (typeof data.onlineCount === 'number') {
              this.onlineCount = data.onlineCount;
              this._emitStatus();
            }
          } else if (data.type === 'ai_chunk' || data.type === 'ai_done' || data.type === 'ai_error' || data.type === 'ai_auth_required') {
            const stream = this.aiStreams.get(data.requestId);
            if (!stream) return;
            if (data.type === 'ai_chunk') {
              stream.onChunk?.(data.delta || '');
            } else if (data.type === 'ai_done') {
              this.aiStreams.delete(data.requestId);
              stream.resolve(data.fullText || '');
            } else if (data.type === 'ai_auth_required') {
              this.aiStreams.delete(data.requestId);
              const err = new Error(data.error || 'Authentication required');
              err.authRequired = true;
              stream.reject(err);
            } else {
              this.aiStreams.delete(data.requestId);
              stream.reject(new Error(data.error || 'WebSocket AI Tutor error'));
            }
            return;
          }

          this._emitEvent(data.type, data);
        } catch {
          /* ignore malformed frame */
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;

        // Fail any pending AI streams gracefully
        for (const [reqId, stream] of this.aiStreams.entries()) {
          stream.reject(new Error('Connection interrupted while streaming'));
          this.aiStreams.delete(reqId);
        }

        if (this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          this.reconnectAttempts += 1;
          this.status = 'connecting';
          this._emitStatus();
          const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 15000);
          if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => this.connect(), delay);
        } else {
          // Host (e.g. serverless Vercel) does not upgrade /ws; stay in Pusher/SSE fallback silently
          this.status = 'fallback';
          this._emitStatus();
        }
      };

      socket.onerror = () => {
        /* onclose handles fallback cleanly */
      };
    } catch {
      this.status = 'fallback';
      this._emitStatus();
    }
  }

  sendTyping(channel, username, isTyping = true) {
    return this._sendFrame({ type: 'typing', channel, username, isTyping });
  }

  streamAiTutor({ paperId, courseCode, userQuery, mode = 'explain', examTarget = 'Auto', token, signal, onChunk }) {
    if (!this.isConnected()) {
      return Promise.reject(new Error('WS_NOT_CONNECTED'));
    }

    const requestId = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        this.aiStreams.delete(requestId);
        if (signal && abortHandler) {
          signal.removeEventListener('abort', abortHandler);
        }
      };

      const abortHandler = () => {
        this._sendFrame({ type: 'ai_tutor_cancel', requestId });
        cleanup();
        const err = new Error('Generation stopped by user');
        err.name = 'AbortError';
        reject(err);
      };

      if (signal?.aborted) {
        abortHandler();
        return;
      }
      if (signal) {
        signal.addEventListener('abort', abortHandler, { once: true });
      }

      this.aiStreams.set(requestId, {
        onChunk,
        resolve: (val) => {
          cleanup();
          resolve(val);
        },
        reject: (err) => {
          cleanup();
          reject(err);
        }
      });

      this._sendFrame({
        type: 'ai_tutor_ask',
        requestId,
        paperId,
        courseCode,
        userQuery,
        mode,
        examTarget,
        token: token || this.authMeta.token || null,
        fingerprint: getSynchronousHardwareDeviceId()
      });
    });
  }
}

export const wsClient = new VitRealtimeClient();

export async function streamAiTutorQuery({
  paperId,
  courseCode,
  userQuery,
  mode = 'explain',
  examTarget = 'Auto',
  token,
  signal,
  onChunk,
  onTransport
}) {
  // 1. Primary: Bidirectional WebSocket streaming when active
  if (wsClient.isConnected() && token) {
    try {
      onTransport?.('ws');
      const fullText = await wsClient.streamAiTutor({
        paperId,
        courseCode,
        userQuery,
        mode,
        examTarget,
        token,
        signal,
        onChunk
      });
      return fullText;
    } catch (err) {
      if (err?.name === 'AbortError' || err?.authRequired) throw err;
      // Fall through cleanly to SSE if socket dropped mid-flight
    }
  }

  // 2. Secondary: SSE Streaming over HTTP POST (works on both localhost and serverless edge)
  onTransport?.('sse');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch('/api/papers/ask-pyq/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({ paperId, courseCode, userQuery, mode, examTarget }),
    signal
  });

  if (res.status === 401 || res.status === 403) {
    const authErr = new Error('Please sign in to use the Ask-Me-PYQ AI Tutor.');
    authErr.authRequired = true;
    throw authErr;
  }

  if (res.ok && res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const evt = JSON.parse(jsonStr);
          if (evt.type === 'chunk' && evt.delta) {
            accumulated += evt.delta;
            onChunk?.(evt.delta);
          } else if (evt.type === 'done') {
            return evt.answer || accumulated;
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'Failed to generate answer.');
          }
        } catch (parseErr) {
          if (parseErr?.message && !parseErr.message.includes('JSON')) throw parseErr;
        }
      }
    }
    return accumulated;
  }

  // 3. Fallback: Classic JSON endpoint
  const fallbackRes = await fetch('/api/papers/ask-pyq', {
    method: 'POST',
    headers,
    body: JSON.stringify({ paperId, courseCode, userQuery, mode, examTarget }),
    signal
  });
  if (fallbackRes.status === 401 || fallbackRes.status === 403) {
    const authErr = new Error('Please sign in to use the Ask-Me-PYQ AI Tutor.');
    authErr.authRequired = true;
    throw authErr;
  }
  const data = await fallbackRes.json().catch(() => ({}));
  if (!fallbackRes.ok || !data.answer) {
    throw new Error(data.error || 'Failed to generate answer. Please try again.');
  }
  onChunk?.(data.answer);
  return data.answer;
}
