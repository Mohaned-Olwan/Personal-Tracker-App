import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * THEMES
 * Every screen reads colours through useTheme(), so switching a preset
 * re-colours the whole app instantly. The choice is saved on-device
 * (instant on next launch) and on the profile (follows you across devices).
 */
export type Palette = {
  id: ThemeId;
  name: string;
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  warn: string;
  info: string;
  input: string;
  dark: boolean;
  /** Optional soft background gradient (top-left → bottom-right). Cards go glassy on these. */
  gradient?: [string, string, string];
};

export type ThemeId =
  | 'onyx' | 'midnight' | 'graphite' | 'ocean' | 'paper' | 'blush'
  | 'lagoon' | 'sage' | 'aurora' | 'ember' | 'forest' | 'mist';

export const THEMES: Record<ThemeId, Palette> = {
  onyx: {
    id: 'onyx', name: 'Onyx', dark: true,
    bg: '#08080A', card: '#111214', cardAlt: '#1A1B1F', border: '#232529',
    text: '#F5F5F7', muted: '#8A8D94', input: '#0B0C0E',
    accent: '#FFD60A', accentText: '#141200', accentSoft: 'rgba(255,214,10,0.14)',
    danger: '#FF5A5F', dangerSoft: 'rgba(255,90,95,0.14)', warn: '#FF9F0A', info: '#4CC9F0',
  },
  midnight: {
    id: 'midnight', name: 'Midnight', dark: true,
    bg: '#0A0E13', card: '#121821', cardAlt: '#18202B', border: '#222C38',
    text: '#E9EEF4', muted: '#8794A3', input: '#0E141C',
    accent: '#2DD4A3', accentText: '#04130E', accentSoft: 'rgba(45,212,163,0.14)',
    danger: '#F2665E', dangerSoft: 'rgba(242,102,94,0.14)', warn: '#F5B84A', info: '#6AA8FF',
  },
  graphite: {
    id: 'graphite', name: 'Graphite', dark: true,
    bg: '#0E0E10', card: '#17171A', cardAlt: '#1F1F23', border: '#2A2A2F',
    text: '#EDEDED', muted: '#8C8C94', input: '#121214',
    accent: '#F2F2F2', accentText: '#0E0E10', accentSoft: 'rgba(255,255,255,0.10)',
    danger: '#FF6B6B', dangerSoft: 'rgba(255,107,107,0.13)', warn: '#E8B04A', info: '#9AB8FF',
  },
  ocean: {
    id: 'ocean', name: 'Ocean', dark: true,
    bg: '#07111C', card: '#0D1B2A', cardAlt: '#13263A', border: '#1C3550',
    text: '#E6F1FA', muted: '#7F9AB3', input: '#0A1624',
    accent: '#38BDF8', accentText: '#04121D', accentSoft: 'rgba(56,189,248,0.15)',
    danger: '#F87171', dangerSoft: 'rgba(248,113,113,0.14)', warn: '#FBBF24', info: '#A78BFA',
  },
  paper: {
    id: 'paper', name: 'Paper', dark: false,
    bg: '#FBF8F1', card: '#FFFFFF', cardAlt: '#F3EEE3', border: '#E6DFD0',
    text: '#1C1A16', muted: '#6B6455', input: '#FDFBF6',
    accent: '#B45309', accentText: '#FFFFFF', accentSoft: 'rgba(180,83,9,0.10)',
    danger: '#C0392B', dangerSoft: 'rgba(192,57,43,0.10)', warn: '#B7791F', info: '#2563EB',
  },
  blush: {
    id: 'blush', name: 'Blush', dark: false,
    bg: '#FFF5F7', card: '#FFFFFF', cardAlt: '#FDE8EE', border: '#F6D3DD',
    text: '#2A1A20', muted: '#7A5C66', input: '#FFFAFB',
    accent: '#C93468', accentText: '#FFFFFF', accentSoft: 'rgba(201,52,104,0.12)',
    danger: '#D63B3B', dangerSoft: 'rgba(214,59,59,0.10)', warn: '#D9822B', info: '#7C5CDB',
  },
  // ---- tinted presets (solid by default; the Glass switch in Settings adds the glass look) ----
  lagoon: {
    id: 'lagoon', name: 'Lagoon', dark: true,
    bg: '#0A1619', card: '#0F1F23', cardAlt: '#15292E', border: 'rgba(234,247,250,0.08)',
    text: '#EAF7FA', muted: '#93B8C2', input: '#0C1A1E',
    accent: '#5EEAD4', accentText: '#032722', accentSoft: 'rgba(94,234,212,0.14)',
    danger: '#FB7185', dangerSoft: 'rgba(251,113,133,0.14)', warn: '#FCD34D', info: '#93C5FD',
  },
  aurora: {
    id: 'aurora', name: 'Aurora', dark: true,
    bg: '#0E0D16', card: '#15131F', cardAlt: '#1C1A28', border: 'rgba(241,238,255,0.08)',
    text: '#F1EEFF', muted: '#A39CC7', input: '#110F1A',
    accent: '#A78BFA', accentText: '#140A33', accentSoft: 'rgba(167,139,250,0.14)',
    danger: '#F472B6', dangerSoft: 'rgba(244,114,182,0.14)', warn: '#FBBF24', info: '#67E8F9',
  },
  ember: {
    id: 'ember', name: 'Ember', dark: true,
    bg: '#14100D', card: '#1B1512', cardAlt: '#241C17', border: 'rgba(255,243,234,0.08)',
    text: '#FFF3EA', muted: '#BFA08E', input: '#17120F',
    accent: '#FB923C', accentText: '#2A1003', accentSoft: 'rgba(251,146,60,0.14)',
    danger: '#F87171', dangerSoft: 'rgba(248,113,113,0.14)', warn: '#FACC15', info: '#7DD3FC',
  },
  forest: {
    id: 'forest', name: 'Forest', dark: true,
    bg: '#0A120E', card: '#101A15', cardAlt: '#16221C', border: 'rgba(232,245,238,0.08)',
    text: '#E8F5EE', muted: '#8FB3A2', input: '#0C1611',
    accent: '#86EFAC', accentText: '#052012', accentSoft: 'rgba(134,239,172,0.14)',
    danger: '#FCA5A5', dangerSoft: 'rgba(252,165,165,0.14)', warn: '#FDE68A', info: '#A5B4FC',
  },
  sage: {
    id: 'sage', name: 'Sage', dark: false,
    bg: '#F2F5F2', card: '#FFFFFF', cardAlt: '#E9EFEA', border: 'rgba(15,42,34,0.08)',
    text: '#0F2A22', muted: '#52695F', input: '#FFFFFF',
    accent: '#0F5A45', accentText: '#FFFFFF', accentSoft: 'rgba(15,90,69,0.10)',
    danger: '#C2410C', dangerSoft: 'rgba(194,65,12,0.10)', warn: '#B45309', info: '#0E7490',
  },
  mist: {
    id: 'mist', name: 'Mist', dark: false,
    bg: '#F4F6FA', card: '#FFFFFF', cardAlt: '#ECEFF5', border: 'rgba(20,27,51,0.08)',
    text: '#141B33', muted: '#626C8A', input: '#FFFFFF',
    accent: '#4F46E5', accentText: '#FFFFFF', accentSoft: 'rgba(79,70,229,0.10)',
    danger: '#DC2626', dangerSoft: 'rgba(220,38,38,0.09)', warn: '#C2410C', info: '#0284C7',
  },
};

/** Mix two #RRGGBB colours (t = share of b). */
function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/**
 * Glass: a soft tone shift in the background (bg → a hint of the accent → bg) with see-through
 * cards on top. No glows, no blobs. Works with any theme.
 */
export function withGlass(p: Palette): Palette {
  const hint = mix(p.bg, p.accent, p.dark ? 0.09 : 0.06);
  return {
    ...p,
    gradient: [p.bg, hint, p.bg],
    card: p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.62)',
    cardAlt: p.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
    border: p.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
    input: p.dark ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.8)',
  };
}

export const THEME_ORDER: ThemeId[] = ['onyx', 'midnight', 'graphite', 'ocean', 'lagoon', 'aurora', 'ember', 'forest', 'paper', 'blush', 'sage', 'mist'];

/** Vivid colours for habits — readable on both dark and light themes. */
export const HABIT_COLORS = [
  '#FFD60A', '#FF9F0A', '#FF5A5F', '#F472B6', '#C084FC', '#818CF8',
  '#38BDF8', '#22D3EE', '#2DD4A3', '#4ADE80', '#A3E635', '#94A3B8',
];

/** Same colour at low opacity, for "not done" cells and soft backgrounds. */
export function tint(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const STORAGE_KEY = 'theme-id';
const GLASS_KEY = 'theme-glass';
const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && v in THEMES;

type Ctx = { palette: Palette; themeId: ThemeId; setThemeId: (id: ThemeId) => void; glass: boolean; setGlass: (on: boolean) => void };
const ThemeCtx = createContext<Ctx>({ palette: THEMES.onyx, themeId: 'onyx', setThemeId: () => {}, glass: false, setGlass: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setId] = useState<ThemeId>('onyx');
  const [glass, setGlassState] = useState(false);

  useEffect(() => {
    AsyncStorage.multiGet([STORAGE_KEY, GLASS_KEY])
      .then(([[, v], [, g]]) => {
        if (isThemeId(v)) setId(v);
        setGlassState(g === '1');
      })
      .catch(() => {});
  }, []);

  const setThemeId = useCallback((id: ThemeId) => {
    if (!isThemeId(id)) return;
    setId(id);
    AsyncStorage.setItem(STORAGE_KEY, id).catch(() => {});
  }, []);
  const setGlass = useCallback((on: boolean) => {
    setGlassState(on);
    AsyncStorage.setItem(GLASS_KEY, on ? '1' : '0').catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ palette: glass ? withGlass(THEMES[themeId]) : THEMES[themeId], themeId, setThemeId, glass, setGlass }),
    [themeId, setThemeId, glass, setGlass],
  );
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Palette {
  return useContext(ThemeCtx).palette;
}

export function useThemeControl() {
  const { themeId, setThemeId, glass, setGlass } = useContext(ThemeCtx);
  return { themeId, setThemeId, glass, setGlass };
}

/** Screen background: transparent on gradient themes so the Backdrop shows through. */
export const screenBg = (c: Palette) => (c.gradient ? 'transparent' : c.bg);
/** Solid surface for sheets/panels (glass cards are see-through). */
export const solid = (c: Palette) => (c.gradient ? (c.dark ? '#14161A' : '#FFFFFF') : c.card);

export const radius = { sm: 6, md: 10, lg: 16, pill: 999 };
export const space = (n: number) => n * 4;
/* ---------- design tokens (use these instead of raw numbers) ---------- */
/** 4/8 spacing scale: SPACE.md = 16. */
export const SPACE = { xxs: 2, xs: 4, sm: 8, smd: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 48 } as const;
/** Type scale (px). Nothing smaller than 12. */
export const TYPE = {
  caption: 12, // labels, meta
  small: 13, // secondary text
  body: 15,
  title: 17, // card titles
  heading: 22, // screen titles
  display: 28, // key numbers
  hero: 36, // the one big figure on a screen
} as const;
export const LINE = { tight: 1.2, body: 1.45, relaxed: 1.6 } as const;
/** Soft depth: dark themes lean on surface steps + hairlines, light themes on a small neutral shadow. */
export function shadow(dark: boolean, level: 1 | 2 = 1) {
  if (dark) return level === 1 ? {} : { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 };
  return level === 1
    ? { shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 }
    : { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 4 };
}
