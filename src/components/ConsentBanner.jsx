import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck } from 'lucide-react';
import { useTheme } from './theme-provider';

export default function ConsentBanner() {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const consent = localStorage.getItem('vitlife_consent_accepted');
    if (!consent) {
      // Show consent banner after a short smooth delay
      const timer = setTimeout(() => setVisible(true), 800);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleAccept = () => {
    localStorage.setItem('vitlife_consent_accepted', 'true');
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="region"
          aria-label="Privacy & Cookie Consent Banner"
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          style={{
            position: 'fixed',
            bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
            left: '12px',
            right: '12px',
            margin: '0 auto',
            zIndex: 9999,
            width: 'auto',
            maxWidth: '500px',
            backgroundColor: isLight ? '#ffffff' : '#1f1f1f',
            border: isLight ? '1px solid #d1d5db' : '1px solid #333333',
            borderRadius: '14px',
            padding: '1rem 1.15rem',
            boxShadow: isLight ? '0 16px 36px -10px rgba(15, 23, 42, 0.16)' : '0 20px 44px -10px rgba(0, 0, 0, 0.72)',
            color: isLight ? '#1f1f1f' : '#ececec',
            fontFamily: 'Inter, system-ui, sans-serif'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
            <div
              style={{
                padding: '0.45rem',
                backgroundColor: isLight ? '#f1f3f4' : 'rgba(255, 255, 255, 0.06)',
                borderRadius: '10px',
                border: isLight ? '1px solid #e5e7eb' : '1px solid rgba(255, 255, 255, 0.14)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isLight ? '#1f1f1f' : '#ffffff',
                flexShrink: 0
              }}
              aria-hidden="true"
            >
              <ShieldCheck size={18} strokeWidth={1.75} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, letterSpacing: '0.01em', marginBottom: '0.25rem', color: isLight ? '#111315' : '#ffffff' }}>
                VIT Life Privacy & Local Storage
              </div>
              <p style={{ fontSize: '0.78rem', color: isLight ? '#4b5563' : 'rgba(255, 255, 255, 0.88)', lineHeight: 1.45, margin: '0 0 0.85rem 0' }}>
                We use local storage and essential cookies to save your timetable, mess menu preferences, and active session data directly on your device.
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button
                  onClick={handleAccept}
                  aria-label="Accept and continue with essential local storage"
                  style={{
                    backgroundColor: isLight ? '#1f1f1f' : '#ffffff',
                    color: isLight ? '#ffffff' : '#000000',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.45rem 1.1rem',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'transform 0.15s, background-color 0.15s'
                  }}
                >
                  Accept & Continue
                </button>
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    window.history.pushState({}, '', '/privacy');
                    window.location.assign('/privacy');
                  }}
                  aria-label="Learn more about our privacy policy"
                  style={{
                    color: isLight ? '#374151' : 'rgba(255, 255, 255, 0.85)',
                    fontSize: '0.78rem',
                    textDecoration: 'underline',
                    cursor: 'pointer'
                  }}
                >
                  Learn More
                </a>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
