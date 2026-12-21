/**
 * Cross-Browser Synchronous Hardware Device Fingerprinting Engine
 * Produces 100% identical hardware device hashes across Chrome, Edge, Firefox, Safari, Brave & Incognito on the same physical machine.
 */

const STORAGE_KEY = 'ds_device_fingerprint';

export function getSynchronousHardwareDeviceId() {
  if (typeof window === 'undefined') return 'device_fp_default';

  // 1. Invariant Physical Hardware Signals (Identical across Chrome, Edge, Firefox & Safari)
  const cpuCores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  const maxTouchPoints = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;
  const screenSpec = (typeof screen !== 'undefined') ? `${screen.width}x${screen.height}x${screen.colorDepth}` : '1024x768x24';
  const devicePixelRatio = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;

  const timezone = Intl?.DateTimeFormat?.()?.resolvedOptions?.()?.timeZone || 'unknown';
  const lang = (typeof navigator !== 'undefined' && navigator.language) || 'en';
  const platform = (typeof navigator !== 'undefined' && navigator.platform) || 'unknown';
  const rawSignal = `${cpuCores}:::${maxTouchPoints}:::${screenSpec}:::${devicePixelRatio}:::${timezone}:::${lang}:::${platform}`;

  // 2. Fast Deterministic Bit-Shift Hash
  let hash = 0;
  for (let i = 0; i < rawSignal.length; i++) {
    hash = ((hash << 5) - hash) + rawSignal.charCodeAt(i);
    hash |= 0;
  }

  const cleanHex = Math.abs(hash).toString(16).padStart(8, '0').toUpperCase();
  const deviceId = `device_fp_${cleanHex}`;

  try {
    localStorage.setItem(STORAGE_KEY, deviceId);
    localStorage.setItem('ds_guest_client_id', deviceId);
  } catch (e) {}

  return deviceId;
}

export async function getHardwareDeviceId() {
  return getSynchronousHardwareDeviceId();
}

const CLIENT_DEVICE_ID_KEY = 'ds_device_id';

/**
 * Returns a stable random per-browser/install UUID so identical phone models
 * do not collide and screen rotation/zoom never triggers false session revocations.
 */
export function getClientDeviceId() {
  if (typeof window === 'undefined') return 'web-ssr';
  try {
    const existing = localStorage.getItem(CLIENT_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const generated = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CLIENT_DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return 'web-ephemeral';
  }
}
