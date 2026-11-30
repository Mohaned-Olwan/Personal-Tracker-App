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
    bg: '#000000', card: '#111214', cardAlt: '#1A1B1F', border: '#232529',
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
    text: '#1C1A16', muted: '#77705F', input: '#FDFBF6',
    accent: '#B45309', accentText: '#FFFFFF', accentSoft: 'rgba(180,83,9,0.10)',
    danger: '#C0392B', dangerSoft: 'rgba(192,57,43,0.10)', warn: '#B7791F', info: '#2563EB',
  },
  blush: {
    id: 'blush', name: 'Blush', dark: false,
    bg: '#FFF5F7', card: '#FFFFFF', cardAlt: '#FDE8EE', border: '#F6D3DD',
    text: '#2A1A20', muted: '#8A6B75', input: '#FFFAFB',
    accent: '#E84A7F', accentText: '#FFFFFF', accentSoft: 'rgba(232,74,127,0.12)',
    danger: '#D63B3B', dangerSoft: 'rgba(214,59,59,0.10)', warn: '#D9822B', info: '#7C5CDB',
  },
  // ---- glass presets (inspired by the dashboards you sent) ----
  lagoon: {
    id: 'lagoon', name: 'Lagoon', dark: true,
    gradient: ['#06222B', '#0B3A47', '#123D5C'],
    bg: '#082731', card: 'rgba(255,255,255,0.07)', cardAlt: 'rgba(255,255,255,0.10)', border: 'rgba(255,255,255,0.13)',
    text: '#EAF7FA', muted: '#93B8C2', input: 'rgba(0,0,0,0.22)',
    accent: '#5EEAD4', accentText: '#032722', accentSoft: 'rgba(94,234,212,0.16)',
    danger: '#FB7185', dangerSoft: 'rgba(251,113,133,0.16)', warn: '#FCD34D', info: '#93C5FD',
  },
  sage: {
    id: 'sage', name: 'Sage', dark: false,
    gradient: ['#EEF6F1', '#DDEFE6', '#F4EEE6'],
    bg: '#EAF4EE', card: 'rgba(255,255,255,0.72)', cardAlt: 'rgba(16,61,48,0.06)', border: 'rgba(16,61,48,0.10)',
    text: '#0F2A22', muted: '#5E7A70', input: 'rgba(255,255,255,0.85)',
    accent: '#0F5A45', accentText: '#FFFFFF', accentSoft: 'rgba(15,90,69,0.10)',
    danger: '#C2410C', dangerSoft: 'rgba(194,65,12,0.10)', warn: '#B45309', info: '#0E7490',
  },
  aurora: {
    id: 'aurora', name: 'Aurora', dark: true,
    gradient: ['#0D0B1E', '#1B1440', '#0F2A3A'],
    bg: '#120F2A', card: 'rgba(255,255,255,0.06)', cardAlt: 'rgba(255,255,255,0.09)', border: 'rgba(255,255,255,0.12)',
    text: '#F1EEFF', muted: '#A39CC7', input: 'rgba(0,0,0,0.25)',
    accent: '#A78BFA', accentText: '#140A33', accentSoft: 'rgba(167,139,250,0.17)',
    danger: '#F472B6', dangerSoft: 'rgba(244,114,182,0.16)', warn: '#FBBF24', info: '#67E8F9',
  },
  ember: {
    id: 'ember', name: 'Ember', dark: true,
    gradient: ['#140B07', '#2A140B', '#1A0F14'],
    bg: '#180D08', card: 'rgba(255,255,255,0.06)', cardAlt: 'rgba(255,255,255,0.09)', border: 'rgba(255,255,255,0.11)',
    text: '#FFF3EA', muted: '#BFA08E', input: 'rgba(0,0,0,0.28)',
    accent: '#FB923C', accentText: '#2A1003', accentSoft: 'rgba(251,146,60,0.16)',
    danger: '#F87171', dangerSoft: 'rgba(248,113,113,0.15)', warn: '#FACC15', info: '#7DD3FC',
  },
  forest: {
    id: 'forest', name: 'Forest', dark: true,
    gradient: ['#04140E', '#0A2419', '#0C1F1C'],
    bg: '#061A12', card: 'rgba(255,255,255,0.055)', cardAlt: 'rgba(255,255,255,0.085)', border: 'rgba(255,255,255,0.10)',
    text: '#E8F5EE', muted: '#8FB3A2', input: 'rgba(0,0,0,0.25)',
    accent: '#86EFAC', accentText: '#052012', accentSoft: 'rgba(134,239,172,0.15)',
    danger: '#FCA5A5', dangerSoft: 'rgba(252,165,165,0.14)', warn: '#FDE68A', info: '#A5B4FC',
  },
  mist: {
    id: 'mist', name: 'Mist', dark: false,
    gradient: ['#EEF2FB', '#E3EBF8', '#F3EEF8'],
    bg: '#EDF1FA', card: 'rgba(255,255,255,0.75)', cardAlt: 'rgba(30,41,82,0.05)', border: 'rgba(30,41,82,0.10)',
    text: '#141B33', muted: '#626C8A', input: 'rgba(255,255,255,0.9)',
    accent: '#4F46E5', accentText: '#FFFFFF', accentSoft: 'rgba(79,70,229,0.10)',
    danger: '#DC2626', dangerSoft: 'rgba(220,38,38,0.09)', warn: '#C2410C', info: '#0284C7',
  },
};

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
const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && v in THEMES;

type Ctx = { palette: Palette; themeId: ThemeId; setThemeId: (id: ThemeId) => void };
const ThemeCtx = createContext<Ctx>({ palette: THEMES.onyx, themeId: 'onyx', setThemeId: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setId] = useState<ThemeId>('onyx');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => isThemeId(v) && setId(v))
      .catch(() => {});
  }, []);

  const setThemeId = useCallback((id: ThemeId) => {
    if (!isThemeId(id)) return;
    setId(id);
    AsyncStorage.setItem(STORAGE_KEY, id).catch(() => {});
  }, []);

  const value = useMemo(() => ({ palette: THEMES[themeId], themeId, setThemeId }), [themeId, setThemeId]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Palette {
  return useContext(ThemeCtx).palette;
}

export function useThemeControl() {
  const { themeId, setThemeId } = useContext(ThemeCtx);
  return { themeId, setThemeId };
}

/** Screen background: transparent on gradient themes so the Backdrop shows through. */
export const screenBg = (c: Palette) => (c.gradient ? 'transparent' : c.bg);
/** Solid surface for sheets/panels (glass cards are see-through). */
export const solid = (c: Palette) => (c.gradient ? (c.dark ? '#14161A' : '#FFFFFF') : c.card);

export const radius = { sm: 8, md: 12, lg: 18, pill: 999 };
export const space = (n: number) => n * 4;
