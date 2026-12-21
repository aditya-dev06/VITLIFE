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

const buildCampusSvg = (stroke) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140">
    <g fill="none" stroke="${stroke}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(26,30) rotate(-10)">
        <path d="M-9 -5 h7 a2 2 0 0 1 2 2 v10 a2 2 0 0 0 -2 -2 h-7 z"/>
        <path d="M9 -5 h-7 a2 2 0 0 0 -2 2 v10 a2 2 0 0 1 2 -2 h7 z"/>
      </g>
      <g transform="translate(98,28) rotate(8)">
        <path d="M-6 -4 h10 v7 a4 4 0 0 1 -4 4 h-2 a4 4 0 0 1 -4 -4 z"/>
        <path d="M4 -2 h2.5 a2 2 0 0 1 0 4 h-2.5"/>
        <path d="M-3 -8 v-2 M1 -8 v-2"/>
      </g>
      <g transform="translate(102,98) rotate(-8)">
        <rect x="-9" y="-6" width="18" height="11" rx="1.6"/>
        <path d="M-12 7 h24"/>
      </g>
      <g transform="translate(34,102) rotate(32)">
        <path d="M-2 -8 h4 v13 l-2 4 -2 -4 z"/>
        <path d="M-2 -5 h4"/>
      </g>
      <circle cx="68" cy="64" r="1.4"/>
      <path d="M62 20 l4 0 M64 18 l0 4"/>
    </g>
  </svg>
`);

const buildCloudsSvg = (stroke) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="150" height="120" viewBox="0 0 150 120">
    <g fill="none" stroke="${stroke}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">
      <path d="M18 42 h26 a7 7 0 0 0 -1 -14 a10 10 0 0 0 -18 -3 a6.5 6.5 0 0 0 -7 17 z"/>
      <path d="M88 86 h28 a6.5 6.5 0 0 0 -1 -13 a9 9 0 0 0 -17 -2.5 a6 6 0 0 0 -10 15.5 z"/>
      <path d="M98 28 c6 -3 12 -3 18 0"/>
      <path d="M104 34 c5 -2 10 -2 15 0"/>
      <path d="M22 92 c6 -3 14 -3 20 0"/>
      <path d="M60 58 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2 z"/>
    </g>
  </svg>
`);

const buildBotanicalSvg = (stroke) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="132" height="132" viewBox="0 0 132 132">
    <g fill="none" stroke="${stroke}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(32,38) rotate(-24)">
        <path d="M0 14 c0 -12 0 -22 0 -30"/>
        <path d="M0 4 c-7 -1 -10 -5 -9 -8 c5 0 8 3 9 8 z"/>
        <path d="M0 -3 c7 -1 10 -5 9 -8 c-5 0 -8 3 -9 8 z"/>
        <path d="M0 -9 c-6 -1 -8 -4 -7 -7 c4 0 6 3 7 7 z"/>
      </g>
      <g transform="translate(96,92) rotate(18)">
        <path d="M0 14 c0 -12 0 -20 0 -28"/>
        <path d="M0 3 c7 -1 10 -5 9 -8 c-5 0 -8 3 -9 8 z"/>
        <path d="M0 -4 c-7 -1 -10 -5 -9 -8 c5 0 8 3 9 8 z"/>
      </g>
      <path d="M96 26 c4 -5 9 -6 12 -3 c-2 5 -7 7 -12 3 z"/>
      <path d="M28 98 c-4 -5 -9 -6 -12 -3 c2 5 7 7 12 3 z"/>
      <circle cx="64" cy="64" r="1.2"/>
    </g>
  </svg>
`);

const buildMusicSvg = (stroke, fill) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="132" height="132" viewBox="0 0 132 132">
    <g fill="none" stroke="${stroke}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">
      <g transform="translate(32,34) rotate(-8)">
        <path d="M-8 3 v-4 a8 8 0 0 1 16 0 v4"/>
        <rect x="-10" y="1" width="4" height="8" rx="1.6"/>
        <rect x="6" y="1" width="4" height="8" rx="1.6"/>
      </g>
      <g transform="translate(98,32) rotate(8)">
        <path d="M-3 8 v-13 l8 -2 v12"/>
        <circle cx="-5.5" cy="8.5" r="2.5"/>
        <circle cx="2.5" cy="6" r="2.5"/>
      </g>
      <g transform="translate(88,96) rotate(-10)">
        <path d="M0 8 v-14 l6 2"/>
        <circle cx="-2.8" cy="8.5" r="2.8"/>
      </g>
      <path d="M22 96 q6 -6 12 0 t12 0"/>
      <circle cx="64" cy="62" r="1.3" fill="${fill}" stroke="none"/>
    </g>
  </svg>
`);

const buildGridSvg = (stroke, cross) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
    <path d="M44 0 H0 V44" fill="none" stroke="${stroke}" stroke-width="0.9"/>
    <path d="M0 0 h3 M0 0 v3" fill="none" stroke="${cross}" stroke-width="1.1"/>
  </svg>
`);

const buildHexSvg = (stroke) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="56" height="48" viewBox="0 0 56 48">
    <g fill="none" stroke="${stroke}" stroke-width="0.95">
      <path d="M14 0 L28 8 L28 24 L14 32 L0 24 L0 8 Z"/>
      <path d="M42 0 L56 8 L56 24 L42 32 L28 24 L28 8 Z"/>
      <path d="M28 24 L42 32 L42 48 L28 56 L14 48 L14 32 Z"/>
    </g>
  </svg>
`);

const buildWavesSvg = (stroke) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="80" height="44" viewBox="0 0 80 44">
    <g fill="none" stroke="${stroke}" stroke-width="1.0">
      <path d="M0 22 a20 20 0 0 1 40 0"/>
      <path d="M8 22 a12 12 0 0 1 24 0"/>
      <path d="M40 22 a20 20 0 0 1 40 0"/>
      <path d="M48 22 a12 12 0 0 1 24 0"/>
      <path d="M-20 44 a20 20 0 0 1 40 0"/>
      <path d="M20 44 a20 20 0 0 1 40 0"/>
      <path d="M60 44 a20 20 0 0 1 40 0"/>
    </g>
  </svg>
`);

const buildRainSvg = (stroke) => svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <g fill="none" stroke="${stroke}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">
      <path d="M18 14 l-6 14"/>
      <path d="M52 10 l-5 12"/>
      <path d="M88 22 l-6 15"/>
      <path d="M36 58 l-5 13"/>
      <path d="M104 68 l-6 14"/>
      <path d="M20 96 l-5 12"/>
      <path d="M68 94 l-5 11"/>
      <g transform="translate(76,58) rotate(-14)">
        <path d="M-10 0 a10 9 0 0 1 20 0 z"/>
        <path d="M0 0 v9 a2.5 2.5 0 0 1 -5 0"/>
      </g>
    </g>
  </svg>
`);

export const CHAT_WALLPAPERS = [
  {
    id: 'ears',
    label: 'Cute Mouse',
    swatch: '#121215',
    bgColor: '#0e0e11',
    bgImage: buildEarsSvg('rgba(255,255,255,0.17)', 'rgba(255,255,255,0.15)'),
    lightBgColor: '#f3f4f6',
    lightBgImage: buildEarsSvg('rgba(15,23,42,0.14)', 'rgba(15,23,42,0.12)'),
    bgSize: '120px 120px'
  },
  {
    id: 'cats',
    label: 'Cats & Paws',
    swatch: '#141416',
    bgColor: '#0f0f12',
    bgImage: buildCatsSvg('rgba(255,255,255,0.17)', 'rgba(255,255,255,0.18)'),
    lightBgColor: '#f4f5f7',
    lightBgImage: buildCatsSvg('rgba(15,23,42,0.14)', 'rgba(15,23,42,0.14)'),
    bgSize: '128px 128px'
  },
  {
    id: 'stars',
    label: 'Starlight',
    swatch: '#131418',
    bgColor: '#0d0e12',
    bgImage: buildStarsSvg('rgba(255,255,255,0.19)', 'rgba(255,255,255,0.16)'),
    lightBgColor: '#f2f4f7',
    lightBgImage: buildStarsSvg('rgba(15,23,42,0.15)', 'rgba(15,23,42,0.13)'),
    bgSize: '110px 110px'
  },
  {
    id: 'campus',
    label: 'Campus Study',
    swatch: '#141416',
    bgColor: '#101114',
    bgImage: buildCampusSvg('rgba(255,255,255,0.17)'),
    lightBgColor: '#f4f5f7',
    lightBgImage: buildCampusSvg('rgba(15,23,42,0.14)'),
    bgSize: '140px 140px'
  },
  {
    id: 'anime_clouds',
    label: 'Sky Clouds',
    swatch: '#15161a',
    bgColor: '#111216',
    bgImage: buildCloudsSvg('rgba(255,255,255,0.18)'),
    lightBgColor: '#f3f5f8',
    lightBgImage: buildCloudsSvg('rgba(15,23,42,0.14)'),
    bgSize: '150px 120px'
  },
  {
    id: 'botanical',
    label: 'Botanical',
    swatch: '#131514',
    bgColor: '#0f1210',
    bgImage: buildBotanicalSvg('rgba(255,255,255,0.17)'),
    lightBgColor: '#f3f5f4',
    lightBgImage: buildBotanicalSvg('rgba(15,23,42,0.14)'),
    bgSize: '132px 132px'
  },
  {
    id: 'music',
    label: 'Lo-Fi Notes',
    swatch: '#141418',
    bgColor: '#101014',
    bgImage: buildMusicSvg('rgba(255,255,255,0.18)', 'rgba(255,255,255,0.16)'),
    lightBgColor: '#f4f4f7',
    lightBgImage: buildMusicSvg('rgba(15,23,42,0.14)', 'rgba(15,23,42,0.13)'),
    bgSize: '132px 132px'
  },
  {
    id: 'rain',
    label: 'Midnight Rain',
    swatch: '#111216',
    bgColor: '#0d0e13',
    bgImage: buildRainSvg('rgba(255,255,255,0.18)'),
    lightBgColor: '#f2f4f7',
    lightBgImage: buildRainSvg('rgba(15,23,42,0.15)'),
    bgSize: '120px 120px'
  },
  {
    id: 'waves',
    label: 'Zen Waves',
    swatch: '#141416',
    bgColor: '#111114',
    bgImage: buildWavesSvg('rgba(255,255,255,0.12)'),
    lightBgColor: '#f4f5f6',
    lightBgImage: buildWavesSvg('rgba(15,23,42,0.12)'),
    bgSize: '80px 44px'
  },
  {
    id: 'hex',
    label: 'Hex Lattice',
    swatch: '#141416',
    bgColor: '#111113',
    bgImage: buildHexSvg('rgba(255,255,255,0.11)'),
    lightBgColor: '#f5f6f7',
    lightBgImage: buildHexSvg('rgba(15,23,42,0.12)'),
    bgSize: '56px 48px'
  },
  {
    id: 'grid',
    label: 'Studio Grid',
    swatch: '#161616',
    bgColor: '#131315',
    bgImage: buildGridSvg('rgba(255,255,255,0.11)', 'rgba(255,255,255,0.18)'),
    lightBgColor: '#f6f7f8',
    lightBgImage: buildGridSvg('rgba(15,23,42,0.12)', 'rgba(15,23,42,0.18)'),
    bgSize: '44px 44px'
  },
  {
    id: 'dots',
    label: 'Minimal Dots',
    swatch: '#191919',
    bgColor: '#141518',
    bgImage: 'radial-gradient(rgba(255, 255, 255, 0.14) 1px, transparent 0)',
    lightBgColor: '#f5f6f8',
    lightBgImage: 'radial-gradient(rgba(15, 23, 42, 0.16) 1px, transparent 0)',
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
    backgroundRepeat: 'repeat',
    backgroundPosition: 'top left'
  };
}
