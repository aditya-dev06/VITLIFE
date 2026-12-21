import { createContext, useContext, useEffect, useState } from 'react';

const initialState = {
  theme: 'dark',
  setTheme: () => null,
  reducedMotion: false,
  setReducedMotion: () => null,
};

const ThemeProviderContext = createContext(initialState);

export function ThemeProvider({
  children,
  defaultTheme = 'dark',
  storageKey = 'vite-ui-theme',
  ...props
}) {
  const [theme, setThemeState] = useState(() => {
    try {
      return localStorage.getItem(storageKey) || localStorage.getItem('ds_ai_theme') || defaultTheme;
    } catch {
      return defaultTheme;
    }
  });

  const [reducedMotion, setReducedMotionState] = useState(() => {
    try {
      const stored = localStorage.getItem('vit_reduced_motion');
      if (stored !== null) return stored === 'true';
      return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = window.document.documentElement;
    const body = window.document.body;

    const applyTheme = () => {
      root.classList.remove('light', 'dark', 'light-theme');
      body.classList.remove('light', 'dark', 'light-theme');

      let effectiveTheme = (typeof theme === 'string' && ['light', 'dark', 'system'].includes(theme)) ? theme : 'dark';
      if (effectiveTheme === 'system') {
        effectiveTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }

      if (effectiveTheme === 'light' || effectiveTheme === 'dark') {
        root.classList.add(effectiveTheme);
        body.classList.add(effectiveTheme);
      }

      if (effectiveTheme === 'light') {
        root.classList.add('light-theme');
        body.classList.add('light-theme');
      }

      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', effectiveTheme === 'light' ? '#f8f9fa' : '#141414');
      }
    };

    applyTheme();

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme();
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', listener);
        return () => mediaQuery.removeEventListener('change', listener);
      } else if (mediaQuery.addListener) {
        mediaQuery.addListener(listener);
        return () => mediaQuery.removeListener(listener);
      }
    }
  }, [theme]);

  useEffect(() => {
    const root = window.document.documentElement;
    const body = window.document.body;
    root.classList.toggle('reduced-motion', Boolean(reducedMotion));
    body.classList.toggle('reduced-motion', Boolean(reducedMotion));
  }, [reducedMotion]);

  const value = {
    theme,
    setTheme: (newTheme) => {
      setThemeState((prevTheme) => {
        const resolvedTheme = typeof newTheme === 'function' ? newTheme(prevTheme) : newTheme;
        const validTheme = (typeof resolvedTheme === 'string' && ['light', 'dark', 'system'].includes(resolvedTheme)) ? resolvedTheme : 'dark';
        try {
          localStorage.setItem(storageKey, validTheme);
          localStorage.setItem('ds_ai_theme', validTheme);
        } catch { /* ignore storage error */ }
        return validTheme;
      });
    },
    reducedMotion,
    setReducedMotion: (nextVal) => {
      setReducedMotionState((prev) => {
        const resolved = typeof nextVal === 'function' ? nextVal(prev) : Boolean(nextVal);
        try {
          localStorage.setItem('vit_reduced_motion', String(resolved));
        } catch { /* ignore storage error */ }
        return resolved;
      });
    },
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => {
  const context = useContext(ThemeProviderContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
