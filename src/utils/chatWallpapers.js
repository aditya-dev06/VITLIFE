// Original low-contrast monochrome SVG tile chat wallpapers (Dark + Light modes)
// Saved locally under `vitlife_chat_wallpaper` (zero external CDN requests)

export const CHAT_WALLPAPER_KEY = 'vitlife_chat_wallpaper';

const svgDataUri = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg.trim())}")`;

const buildEarsSvg = (stroke, fill) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <g fill="none" stroke="${stroke}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(26,28) rotate(-8)">
        <circle cx="-7" cy="-8" r="4.8"/>
        <circle cx="7" cy="-8" r="4.8"/>
        <circle cx="0" cy="0" r="7.5"/>
      </g>
      <g transform="translate(88,78) rotate(10)">
        <circle cx="-6" cy="-7" r="4.2"/>
        <circle cx="6" cy="-7" r="4.2"/>
        <circle cx="0" cy="0" r="6.6"/>
      </g>
      <path d="M84 26 c0-2.5 3.5-4 5-1.5 c1.5-2.5 5-1 5 1.5 c0 3.2-5 6.2-5 6.2 s-5-3-5-6.2 z"/>
      <path d="M24 88 l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4 z"/>
      <circle cx="58" cy="54" r="1.4" fill="${fill}" stroke="none"/>
      <circle cx="104" cy="48" r="1.2" fill="${fill}" stroke="none"/>
      <circle cx="12" cy="60" r="1.1" fill="${fill}" stroke="none"/>
      <circle cx="62" cy="104" r="1.4" fill="${fill}" stroke="none"/>
    </g>
  </svg>
`);

const buildCatsSvg = (stroke, fill) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
    <g fill="none" stroke="${stroke}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(30,30) rotate(-6)">
        <path d="M-8 0 L-7 -9 L-2 -5 L2 -5 L7 -9 L8 0 A8 7 0 0 1 -8 0 Z"/>
        <circle cx="-3" cy="-1" r="0.8" fill="${fill}" stroke="none"/>
        <circle cx="3" cy="-1" r="0.8" fill="${fill}" stroke="none"/>
      </g>
      <g transform="translate(94,88) rotate(8)">
        <ellipse cx="0" cy="2" rx="4.4" ry="3.4"/>
        <circle cx="-4.2" cy="-3" r="1.5"/>
        <circle cx="-1.3" cy="-4.6" r="1.5"/>
        <circle cx="1.8" cy="-4.6" r="1.5"/>
        <circle cx="4.4" cy="-3" r="1.5"/>
      </g>
      <path d="M90 28 a6.5 6.5 0 1 0 7 8 a5 5 0 1 1 -7 -8 z"/>
      <g transform="translate(34,94) rotate(-14)">
        <ellipse cx="0" cy="2" rx="3.8" ry="2.9"/>
        <circle cx="-3.6" cy="-2.5" r="1.3"/>
        <circle cx="0" cy="-4.1" r="1.3"/>
        <circle cx="3.6" cy="-2.5" r="1.3"/>
      </g>
      <path d="M64 60 l1.1 2.8 2.8 1.1-2.8 1.1-1.1 2.8-1.1-2.8-2.8-1.1 2.8-1.1 z"/>
    </g>
  </svg>
`);

const buildStarsSvg = (stroke, fill) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="110" height="110" viewBox="0 0 110 110">
    <g fill="none" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round">
      <path d="M22 18 l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6 z"/>
      <path d="M84 68 l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9 z"/>
      <path d="M74 18 a6 6 0 1 0 6.5 7.2 a4.5 4.5 0 1 1 -6.5 -7.2 z"/>
      <circle cx="48" cy="48" r="1.2" fill="${fill}" stroke="none"/>
      <circle cx="16" cy="78" r="1.4" fill="${fill}" stroke="none"/>
      <circle cx="52" cy="94" r="1.1" fill="${fill}" stroke="none"/>
      <circle cx="98" cy="36" r="1.2" fill="${fill}" stroke="none"/>
    </g>
  </svg>
`);

export const CHAT_WALLPAPERS = [
  {
    id: 'ears',
    label: 'Cute Mouse',
    swatch: '#121215',
    bgColor: '#0e0e11',
    bgImage: buildEarsSvg('rgba(255,255,255,0.085)', 'rgba(255,255,255,0.07)'),
    lightBgColor: '#f3f4f6',
    lightBgImage: buildEarsSvg('rgba(15,23,42,0.09)', 'rgba(15,23,42,0.07)'),
    bgSize: '120px 120px'
  },
  {
    id: 'cats',
    label: 'Cats & Paws',
    swatch: '#141416',
    bgColor: '#0f0f12',
    bgImage: buildCatsSvg('rgba(255,255,255,0.08)', 'rgba(255,255,255,0.09)'),
    lightBgColor: '#f4f5f7',
    lightBgImage: buildCatsSvg('rgba(15,23,42,0.085)', 'rgba(15,23,42,0.085)'),
    bgSize: '128px 128px'
  },
  {
    id: 'stars',
    label: 'Starlight',
    swatch: '#131418',
    bgColor: '#0c0d10',
    bgImage: buildStarsSvg('rgba(255,255,255,0.09)', 'rgba(255,255,255,0.08)'),
    lightBgColor: '#f2f4f7',
    lightBgImage: buildStarsSvg('rgba(15,23,42,0.085)', 'rgba(15,23,42,0.08)'),
    bgSize: '110px 110px'
  },
  {
    id: 'dots',
    label: 'Minimal Dots',
    swatch: '#191919',
    bgColor: '#141414',
    bgImage: 'radial-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 0)',
    lightBgColor: '#f5f6f8',
    lightBgImage: 'radial-gradient(rgba(15, 23, 42, 0.11) 1px, transparent 0)',
    bgSize: '22px 22px'
  },
  {
    id: 'charcoal',
    label: 'Charcoal',
    swatch: '#191919',
    bgColor: '#191919',
    bgImage: 'none',
    lightBgColor: '#f3f4f6',
    lightBgImage: 'none',
    bgSize: 'auto'
  },
  {
    id: 'oled',
    label: 'Pure Black',
    swatch: '#000000',
    bgColor: '#050506',
    bgImage: 'none',
    lightBgColor: '#ffffff',
    lightBgImage: 'none',
    bgSize: 'auto'
  }
];

export function readStoredChatWallpaper() {
  try {
    const id = localStorage.getItem(CHAT_WALLPAPER_KEY);
    return CHAT_WALLPAPERS.some((w) => w.id === id) ? id : 'ears';
  } catch {
    return 'ears';
  }
}

export function getChatWallpaperStyle(id, isLight = false) {
  const found = CHAT_WALLPAPERS.find((w) => w.id === id) || CHAT_WALLPAPERS[0];
  return {
    backgroundColor: isLight ? found.lightBgColor : found.bgColor,
    backgroundImage: isLight ? found.lightBgImage : found.bgImage,
    backgroundSize: found.bgSize,
    backgroundRepeat: 'repeat'
  };
}
