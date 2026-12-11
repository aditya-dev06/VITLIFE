import {
  Layers,
  Cpu,
  Music,
  Mic,
  Lightbulb,
  Clapperboard,
  Theater,
  Bot,
  Trophy
} from 'lucide-react';

const CATEGORY_ICON_MAP = {
  all: Layers,
  tech: Cpu,
  music: Music,
  speakers: Mic,
  motivation: Lightbulb,
  anime: Clapperboard,
  cultural: Theater,
  robotics: Bot,
  sports: Trophy
};

export function CategoryIcon({ category = 'all', size = 14, className = '' }) {
  const Icon = CATEGORY_ICON_MAP[category] || Layers;
  return <Icon size={size} strokeWidth={1.75} className={className} aria-hidden="true" />;
}

const DOT_COLOR_MAP = {
  live: '#10b981',
  safe: '#10b981',
  upcoming: '#38bdf8',
  warn: '#f59e0b',
  closed: '#94a3b8',
  ended: '#64748b',
  danger: '#ef4444'
};

export function StatusDot({ tone = 'live', size = 6 }) {
  const color = DOT_COLOR_MAP[tone] || DOT_COLOR_MAP.live;
  return (
    <span
      aria-hidden="true"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '9999px',
        backgroundColor: color,
        display: 'inline-block',
        flexShrink: 0
      }}
    />
  );
}
